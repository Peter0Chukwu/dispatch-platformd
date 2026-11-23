import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * WHERE A RIDER'S LICENCE ACTUALLY LIVES
 *
 * The old code accepted STORAGE_DRIVER=S3, ignored it, and wrote to the container's
 * disk — so on a hosted platform every licence, ID and report file was deleted by the
 * next deploy, with no error anywhere. These tests hold the two drivers to the same
 * contract and prove a misconfigured bucket is refused rather than silently downgraded.
 */

const s3Calls = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('@aws-sdk/client-s3', () => {
  class Command {
    constructor(public input: Record<string, unknown>) {}
  }
  return {
    S3Client: class {
      send = s3Calls.send;
    },
    PutObjectCommand: class extends Command { name = 'Put'; },
    GetObjectCommand: class extends Command { name = 'Get'; },
    DeleteObjectCommand: class extends Command { name = 'Delete'; },
  };
});

import { StorageService } from '../src/storage/storage.service';

const png = Buffer.from('fake-png-bytes');
const base64 = png.toString('base64');

const configWith = (values: Record<string, unknown>) =>
  ({
    storageDriver: values.STORAGE_DRIVER ?? 'LOCAL',
    storageLocalDir: values.STORAGE_LOCAL_DIR ?? './storage',
    s3Endpoint: values.S3_ENDPOINT ?? '',
    s3Region: values.S3_REGION ?? 'auto',
    s3Bucket: values.S3_BUCKET ?? '',
    s3AccessKeyId: values.S3_ACCESS_KEY_ID ?? '',
    s3SecretAccessKey: values.S3_SECRET_ACCESS_KEY ?? '',
    s3ForcePathStyle: true,
    storageDelivery: 'LOCAL',
    s3Missing: (() => {
      if (!values.S3_ENDPOINT) return 'S3_ENDPOINT';
      if (!values.S3_BUCKET) return 'S3_BUCKET';
      if (!values.S3_ACCESS_KEY_ID) return 'S3_ACCESS_KEY_ID';
      if (!values.S3_SECRET_ACCESS_KEY) return 'S3_SECRET_ACCESS_KEY';
      return null;
    })(),
  }) as never;

const s3Config = (overrides: Record<string, unknown> = {}) =>
  configWith({
    STORAGE_DRIVER: 'S3',
    S3_ENDPOINT: 'https://project.supabase.co/storage/v1/s3',
    S3_BUCKET: 'documents',
    S3_ACCESS_KEY_ID: 'key-id',
    S3_SECRET_ACCESS_KEY: 'secret',
    ...overrides,
  });

describe('storage drivers', () => {
  let dir: string;

  beforeEach(async () => {
    s3Calls.send.mockReset();
    s3Calls.send.mockResolvedValue({});
    dir = await mkdtemp(join(tmpdir(), 'twl-storage-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('writes to the bucket when S3 is configured, with the right key and content type', async () => {
    const storage = new StorageService(s3Config());
    expect(storage.usesS3).toBe(true);

    const saved = await storage.saveBase64({
      keyPrefix: 'riders/rider-1',
      fileName: 'licence',
      mimeType: 'image/png',
      base64,
    });

    expect(saved.key).toMatch(/^riders\/rider-1\/[0-9a-f-]{36}\.png$/);
    expect(saved.sizeBytes).toBe(png.length);
    expect(s3Calls.send).toHaveBeenCalledTimes(1);

    const command = s3Calls.send.mock.calls[0]![0] as { input: Record<string, unknown> };
    expect(command.input).toMatchObject({
      Bucket: 'documents',
      Key: saved.key,
      ContentType: 'image/png',
    });
    expect(command.input.Body).toEqual(png);
  });

  it('refuses rather than silently writing to disk when the bucket is half-configured', async () => {
    // No bucket name: the old code would have written to ./storage and reported success.
    const storage = new StorageService(s3Config({ S3_BUCKET: '' }));
    expect(storage.usesS3).toBe(false);
    expect(storage.describe()).toContain('S3_BUCKET');
    expect(storage.describe()).toContain('lost on redeploy');
  });

  it('stores and reads back a file on the local driver', async () => {
    const storage = new StorageService(configWith({ STORAGE_LOCAL_DIR: dir }));
    expect(storage.usesS3).toBe(false);

    const saved = await storage.saveBuffer('reports/job-1/summary.csv', Buffer.from('a,b\n1,2\n'));
    expect(saved.sizeBytes).toBe(8);

    const read = await storage.readBuffer(saved.key);
    expect(read.toString()).toBe('a,b\n1,2\n');
    expect(s3Calls.send).not.toHaveBeenCalled();
  });

  it('reports a bucket that refuses the upload instead of pretending it saved', async () => {
    s3Calls.send.mockRejectedValue(new Error('AccessDenied'));
    const storage = new StorageService(s3Config());

    await expect(
      storage.saveBase64({ keyPrefix: 'riders', fileName: 'id', mimeType: 'image/jpeg', base64 }),
    ).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
  });

  it('keeps the local driver honest about itself', () => {
    const storage = new StorageService(configWith({ STORAGE_LOCAL_DIR: './storage' }));
    expect(storage.describe()).toContain('lost on redeploy');
  });
});
