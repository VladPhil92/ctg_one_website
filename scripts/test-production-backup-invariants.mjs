import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { exportStorage } from './backup-storage-export.mjs';

const workflow = await readFile(new URL('../.github/workflows/production-backup.yml', import.meta.url), 'utf8');

assert.match(workflow, /\n\s*schedule:\s*\n\s*- cron:/, 'Backup must run on a schedule.');
assert.doesNotMatch(workflow, /\n\s*(push|pull_request|pull_request_target|workflow_run):/, 'Production secrets must not be reachable from code events.');
assert.match(workflow, /if:\s*github\.ref == 'refs\/heads\/main'/, 'Backup runs only from main.');
assert.doesNotMatch(workflow, /upload-artifact/, 'This repository is public: backups must never become artifacts.');
assert.match(workflow, /age -r "\$BACKUP_AGE_RECIPIENT"/, 'The backup set must be encrypted to a public key.');
assert.doesNotMatch(workflow, /AGE-SECRET-KEY|age -d\b|--identity/, 'The runner must never hold the decryption key.');
assert.ok(workflow.indexOf('age -r') < workflow.indexOf('aws s3 cp'), 'Encryption must happen before upload.');
assert.doesNotMatch(workflow, /aws s3 cp (?!\.backup-work\/backup\.tar\.gz\.age)/, 'Only the encrypted archive may be uploaded.');
assert.match(workflow, /if: always\(\)\s*\n\s*run: rm -rf \.backup-work/, 'Local material must be destroyed even on failure.');

assert.doesNotMatch(workflow, /apt-get install[^\n]*\bage\b/, 'The distribution age cannot encrypt to post-quantum recipients.');
assert.match(workflow, /AGE_SHA256: [0-9a-f]{64}[\s\S]*sha256sum --check/, 'The downloaded age release must be checksum-pinned.');
assert.ok(workflow.indexOf('echo probe |') < workflow.indexOf('supabase db dump'), 'A bad recipient must fail before production is read.');

const files = { 'docs/a.pdf': 'alpha', 'b.txt': 'beta' };
const client = {
  storage: {
    listBuckets: async () => ({ data: [{ id: 'kyc', public: false }], error: null }),
    from: () => ({
      list: async (prefix) => ({
        data: prefix === ''
          ? [{ name: 'docs', id: null, metadata: null }, { name: 'b.txt', id: '2', metadata: {} }]
          : [{ name: 'a.pdf', id: '1', metadata: { mimetype: 'application/pdf' } }],
        error: null,
      }),
      download: async (objectPath) => ({ data: new Blob([files[objectPath]]), error: null }),
    }),
  },
};

const outputDir = await mkdtemp(path.join(os.tmpdir(), 'ctg-backup-test-'));
try {
  const summary = await exportStorage({ client, outputDir, maxObjects: 10, maxBytes: 100 });
  assert.deepEqual(summary, { buckets: 1, objects: 2, bytes: 9 });
  const manifest = JSON.parse(await readFile(path.join(outputDir, 'manifest.json'), 'utf8'));
  for (const object of manifest.objects) {
    assert.equal(await readFile(path.join(outputDir, 'objects', object.fileName), 'utf8'), files[object.objectPath]);
  }
  await assert.rejects(exportStorage({ client, outputDir, maxObjects: 1, maxBytes: 100 }), /exceeds 1 objects/);
  await assert.rejects(exportStorage({ client, outputDir, maxObjects: 10, maxBytes: 3 }), /exceeds 3 bytes/);
} finally {
  await rm(outputDir, { recursive: true, force: true });
}

console.log('Production backup invariants: PASS');
