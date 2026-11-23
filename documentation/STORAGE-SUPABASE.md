# STORAGE — making sure a licence survives Monday

Until now `STORAGE_DRIVER=S3` was accepted and ignored: files went to the container's
own disk, which a hosted platform throws away on the next deploy. That is fixed — there
is a real S3 driver now — but it does nothing until you point it at a bucket.

Supabase Storage speaks the S3 protocol, and you already have the project, so this uses
it. Anything S3-compatible (R2, Wasabi, Backblaze, MinIO) works the same way; only the
endpoint and region change.

---

## 1. The bucket (Supabase dashboard, five minutes)

1. **Storage → New bucket.** Name it `documents`. Leave **Private** on — files are served
   only through the API, which checks who is asking. A public bucket would put every
   rider's ID at a URL anyone could guess.
2. **Project Settings → Storage → S3 access keys → Create access key.** You get an
   access key id and a secret. The secret is shown once; copy it to Notepad, not to chat.
3. Your endpoint is `https://<project-ref>.supabase.co/storage/v1/s3`. The project ref is
   in **Project Settings → General → Reference ID**. Region can stay `auto`.

## 2. The four values, on the API service only

```dotenv
STORAGE_DRIVER=S3
S3_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3
S3_REGION=auto
S3_BUCKET=documents
S3_ACCESS_KEY_ID=<from step 2>
S3_SECRET_ACCESS_KEY=<from step 2>
# S3_FORCE_PATH_STYLE=true is already the default; Supabase needs it
```

Restart the API. The boot log answers the question in one line:

```
Uploads: S3 bucket documents
```

If it says **`LOCAL DISK … files are lost on redeploy`**, one of the four values is
missing and the line names which — `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` or
`S3_SECRET_ACCESS_KEY`. Nothing is silently downgraded any more.

## 3. Prove it

```bash
curl -s https://traderswelfarelogistics.online/api/v1/health | grep -o '"storage":"[^"]*"'
# → "storage":"S3"
```

Then the real test, which a curl cannot do: sign in as a rider, **Documents → upload a
photo**, restart the API service (or redeploy it), and open the same document again. If
it still renders, storage is solved. Before this change the second step returned a 404
and nobody could explain why.

## 4. What about the files already uploaded?

Files uploaded while the driver was local are gone — they were on a container that has
since been replaced. Anyone who uploaded a document before now needs to upload it again;
the review screens will show a missing-file error for the old keys, which is the honest
outcome rather than a blank image.

## 5. The local driver still exists, deliberately

`STORAGE_DRIVER=LOCAL` is correct for a laptop, and for a server with a real mounted
volume (`STORAGE_LOCAL_DIR=/data/storage`). It is wrong on any platform whose containers
are replaced — including Northflank without a volume — and the boot log now says so in
production. One API replica only in that case: two replicas each see half the files.
