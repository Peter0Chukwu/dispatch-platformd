import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { AppConfig } from '../config/app.config';
import { AppError } from '../common/errors/app-error';

/** 5 MB. A rider photographing a licence does not need more, and it caps abuse. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Only formats we can actually render in the review screens later. */
export const ALLOWED_UPLOAD_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;

/**
 * Private file storage.
 *
 * Files never get a public URL. The database stores a *key* (`riders/<id>/licence-….jpg`)
 * and the only way to read it back is an authenticated endpoint that checks who is
 * asking.
 *
 * Two drivers, one interface:
 *
 *   LOCAL — bytes on this machine's disk. Right on a laptop, wrong on any host whose
 *           containers are replaced on deploy: the next release deletes every rider's
 *           licence, ID and vehicle papers, along with every report PDF, silently.
 *   S3    — any S3-compatible bucket, including Supabase Storage. Survives deploys,
 *           survives multiple replicas, and is what production should use.
 *
 * The driver is chosen once, from configuration, in the constructor. Nothing above this
 * class knows which one is in play — callers still speak in keys and buffers.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client: S3Client | null = null;

  constructor(private readonly config: AppConfig) {
    if (this.usesS3) {
      this.client = new S3Client({
        region: this.config.s3Region,
        endpoint: this.config.s3Endpoint,
        forcePathStyle: this.config.s3ForcePathStyle,
        credentials: {
          accessKeyId: this.config.s3AccessKeyId,
          secretAccessKey: this.config.s3SecretAccessKey,
        },
      });
      this.logger.log(`Storage driver: S3 (${this.config.s3Bucket} at ${this.config.s3Endpoint})`);
    } else {
      this.logger.log(`Storage driver: local disk (${this.config.storageLocalDir})`);
    }
  }

  /**
   * True when files go to a bucket.
   *
   * A misconfigured S3 driver — `STORAGE_DRIVER=S3` with no endpoint or keys — is
   * treated as local rather than as a half-working bucket, but it is warned about at
   * boot and reported by `/api/v1/health` as `S3_NO_KEYS`, so it cannot pass unnoticed
   * the way the old enum did.
   */
  get usesS3(): boolean {
    return this.config.storageDriver === 'S3' && this.config.s3Missing === null;
  }

  /** One sentence for the boot log: where a rider's licence will actually be in an hour. */
  describe(): string {
    if (this.usesS3) return `S3 bucket ${this.config.s3Bucket}`;
    if (this.config.storageDriver !== 'LOCAL') {
      return `LOCAL DISK at ${this.config.storageLocalDir} (STORAGE_DRIVER=${this.config.storageDriver} is not usable: ${this.config.s3Missing ?? 'unsupported driver'}) — files are lost on redeploy`;
    }
    return `local disk at ${this.config.storageLocalDir} — files are lost on redeploy unless this directory is a mounted volume`;
  }

  /**
   * Persist a base64-encoded upload and return its storage key.
   * JSON + base64 keeps the upload path dependency-free and identical in tests;
   * a multipart endpoint can wrap this method later without touching callers.
   */
  async saveBase64(params: {
    keyPrefix: string;
    fileName: string;
    mimeType: string;
    base64: string;
  }): Promise<{ key: string; sizeBytes: number }> {
    if (!ALLOWED_UPLOAD_MIME.includes(params.mimeType as (typeof ALLOWED_UPLOAD_MIME)[number])) {
      throw AppError.validation([
        { field: 'file', message: 'Upload a JPEG, PNG, WebP image or a PDF' },
      ]);
    }

    // Strip a data-URL prefix if the client sent one ("data:image/png;base64,....").
    const base64 = params.base64.includes(',') ? params.base64.split(',').pop()! : params.base64;
    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64, 'base64');
    } catch {
      throw AppError.validation([{ field: 'file', message: 'The file could not be read' }]);
    }
    if (buffer.length === 0) {
      throw AppError.validation([{ field: 'file', message: 'The file is empty' }]);
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw AppError.validation([
        { field: 'file', message: `Files must be smaller than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB` },
      ]);
    }

    const extension = params.mimeType === 'application/pdf' ? 'pdf' : params.mimeType.split('/')[1];
    const key = `${params.keyPrefix}/${randomUUID()}.${extension}`;

    if (this.usesS3) {
      await this.put(key, buffer, params.mimeType);
    } else {
      const absolutePath = this.absolutePath(key);
      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, buffer);
    }
    this.logger.log(`Stored ${buffer.length} bytes at ${key} (${this.usesS3 ? 'S3' : 'local'})`);

    return { key, sizeBytes: buffer.length };
  }

  /**
   * Persist generated bytes (a report, an export) under an exact key.
   *
   * Deliberately separate from `saveBase64`: uploads are validated and capped at
   * 5 MB because a stranger sent them, while this writes a file the server itself
   * produced — a month of deliveries can legitimately be larger than that.
   */
  async saveBuffer(key: string, buffer: Buffer, mimeType = 'application/octet-stream') {
    if (this.usesS3) {
      await this.put(key, buffer, mimeType);
    } else {
      const absolutePath = this.absolutePath(key);
      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, buffer);
    }
    this.logger.log(`Stored ${buffer.length} bytes at ${key} (${this.usesS3 ? 'S3' : 'local'})`);
    return { key, sizeBytes: buffer.length };
  }

  /** Read a stored file back. Throws if the key escapes the storage root (local driver). */
  async readBuffer(key: string): Promise<Buffer> {
    if (!this.usesS3) return readFile(this.absolutePath(key));

    const response = await this.client!.send(
      new GetObjectCommand({ Bucket: this.config.s3Bucket, Key: key }),
    );
    if (!response.Body) throw AppError.notFound('File');
    // The SDK hands back a stream in Node; `transformToByteArray` is its portable reader.
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  /**
   * Delete a stored file, ignoring "already gone".
   *
   * Replacing an avatar must not accumulate orphans: the old bytes are removed
   * after the new key is written, and a missing file is not an error because the
   * database row is the source of truth, not the disk.
   */
  async remove(key: string): Promise<void> {
    try {
      if (this.usesS3) {
        await this.client!.send(new DeleteObjectCommand({ Bucket: this.config.s3Bucket, Key: key }));
        return;
      }
      const { unlink } = await import('node:fs/promises');
      await unlink(this.absolutePath(key));
    } catch {
      this.logger.warn(`Could not delete ${key} (already gone?)`);
    }
  }

  /**
   * Local-driver only: the path a key maps to on this machine.
   *
   * Kept public because a mounted volume is a legitimate deployment and the operator
   * deserves to see the real path in a log. Never call it on the S3 driver.
   */
  absolutePath(key: string): string {
    const root = resolve(this.config.storageLocalDir);
    const target = resolve(join(root, key));
    // Defence in depth: a key containing ../ must never escape the storage root.
    if (!target.startsWith(root)) throw AppError.forbidden('Invalid storage key');
    return target;
  }

  /** One place that talks to the bucket, so the error message can name the bucket. */
  private async put(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    try {
      await this.client!.send(
        new PutObjectCommand({
          Bucket: this.config.s3Bucket,
          Key: key,
          Body: buffer,
          ContentType: mimeType,
        }),
      );
    } catch (error) {
      this.logger.error(`S3 upload of ${key} failed: ${(error as Error).message}`);
      // The rider is told something true and useful; the bucket name is not a secret,
      // the keys are, and they are never in this message.
      throw AppError.conflict(
        `The file could not be stored in the ${this.config.s3Bucket} bucket. Nothing was saved — try again, and tell an administrator if it keeps happening.`,
        'PROVIDER_ERROR',
      );
    }
  }
}
