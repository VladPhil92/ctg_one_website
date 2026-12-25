// Read-only export of production Storage object bytes for the daily encrypted backup.
// Workflow logs of this repository are public: never print object paths, names or bytes.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PAGE_SIZE = 1000;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function listObjects(client, bucketId, prefix = '') {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await client.storage.from(bucketId).list(prefix, {
      limit: PAGE_SIZE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw new Error(`Unable to list Storage bucket ${bucketId}.`);
    for (const item of data ?? []) {
      const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id == null && item.metadata == null) {
        rows.push(...(await listObjects(client, bucketId, objectPath)));
      } else {
        rows.push({ path: objectPath, contentType: item.metadata?.mimetype ?? 'application/octet-stream' });
      }
    }
    if ((data ?? []).length < PAGE_SIZE) return rows;
  }
}

export async function exportStorage({ client, outputDir, maxObjects, maxBytes }) {
  for (const limit of [maxObjects, maxBytes]) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Storage backup limits must be positive integers.');
  }
  await mkdir(path.join(outputDir, 'objects'), { recursive: true, mode: 0o700 });

  const { data: buckets, error } = await client.storage.listBuckets();
  if (error) throw new Error('Unable to list source Storage buckets.');

  const manifest = { version: 1, createdAt: new Date().toISOString(), buckets: [], objects: [] };
  let totalBytes = 0;

  for (const bucket of buckets ?? []) {
    manifest.buckets.push({
      id: bucket.id,
      public: Boolean(bucket.public),
      fileSizeLimit: bucket.file_size_limit ?? null,
      allowedMimeTypes: bucket.allowed_mime_types ?? null,
    });
    for (const object of await listObjects(client, bucket.id)) {
      if (manifest.objects.length >= maxObjects) throw new Error(`Storage backup exceeds ${maxObjects} objects.`);
      const { data: blob, error: downloadError } = await client.storage.from(bucket.id).download(object.path);
      if (downloadError || !blob) throw new Error(`Unable to download an object from bucket ${bucket.id}.`);
      const bytes = Buffer.from(await blob.arrayBuffer());
      totalBytes += bytes.byteLength;
      if (totalBytes > maxBytes) throw new Error(`Storage backup exceeds ${maxBytes} bytes.`);

      const fileName = sha256(`${bucket.id}\0${object.path}`);
      await writeFile(path.join(outputDir, 'objects', fileName), bytes, { mode: 0o600 });
      manifest.objects.push({
        bucketId: bucket.id,
        objectPath: object.path,
        fileName,
        bytes: bytes.byteLength,
        sha256: sha256(bytes),
        contentType: object.contentType,
      });
    }
  }

  await writeFile(path.join(outputDir, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 });
  return { buckets: manifest.buckets.length, objects: manifest.objects.length, bytes: totalBytes };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { createClient } = await import('@supabase/supabase-js');
  const { classifyRecoveryAdminKey } = await import('./validate-recovery-storage-source.mjs');
  const required = (name) => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Missing required environment variable: ${name}`);
    return value;
  };
  const key = required('SOURCE_SUPABASE_SECRET_KEY');
  classifyRecoveryAdminKey(key);
  const client = createClient(required('SOURCE_SUPABASE_URL'), key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const summary = await exportStorage({
    client,
    outputDir: required('BACKUP_STORAGE_DIR'),
    maxObjects: Number(process.env.BACKUP_STORAGE_MAX_OBJECTS ?? '5000'),
    maxBytes: Number(process.env.BACKUP_STORAGE_MAX_BYTES ?? String(512 * 1024 * 1024)),
  });
  console.log(`Storage export: ${summary.buckets} bucket(s), ${summary.objects} object(s), ${summary.bytes} byte(s).`);
}
