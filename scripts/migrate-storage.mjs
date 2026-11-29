#!/usr/bin/env node
/**
 * Migrates all objects in `songs` and `avatars` Storage buckets from a source
 * Supabase project to a target Supabase project via the Storage API.
 *
 * Reads SOURCE_URL, SOURCE_SECRET_KEY, TARGET_URL, TARGET_SECRET_KEY from
 * `.env.migration` at the repository root. Never logs secret keys.
 *
 * Usage:
 *   node scripts/migrate-storage.mjs --dry-run
 *   node scripts/migrate-storage.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const BUCKETS = ['songs', 'avatars'];
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const ENV_FILE = path.join(REPO_ROOT, '.env.migration');

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Missing ${path.basename(filePath)} at repository root. Fill in SOURCE_URL, SOURCE_SECRET_KEY, TARGET_URL, TARGET_SECRET_KEY.`
    );
  }
  const env = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function guessContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };
  return map[ext] || 'application/octet-stream';
}

/**
 * Recursively lists every file object inside a bucket (including nested folders).
 */
async function listAllObjects(client, bucket, prefix = '') {
  const results = [];
  const PAGE_SIZE = 100;
  let offset = 0;

  while (true) {
    const { data, error } = await client.storage.from(bucket).list(prefix, {
      limit: PAGE_SIZE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });

    if (error) {
      throw new Error(
        `Failed to list ${bucket}/${prefix || ''}: ${error.message}`
      );
    }

    const entries = data ?? [];
    for (const entry of entries) {
      if (!entry.name || entry.name === '.emptyFolderPlaceholder') continue;
      const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      // Folders returned by Supabase Storage list have `id === null`
      if (entry.id === null) {
        const nested = await listAllObjects(client, bucket, fullPath);
        results.push(...nested);
      } else {
        const size = Number(entry.metadata?.size ?? 0);
        const contentType =
          entry.metadata?.mimetype || guessContentType(fullPath);
        results.push({ path: fullPath, size, contentType });
      }
    }

    if (entries.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return results;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const env = parseEnvFile(ENV_FILE);

  const required = [
    'SOURCE_URL',
    'SOURCE_SECRET_KEY',
    'TARGET_URL',
    'TARGET_SECRET_KEY',
  ];
  const missing = required.filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required values in .env.migration: ${missing.join(', ')}`
    );
  }

  const source = createClient(env.SOURCE_URL, env.SOURCE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const target = createClient(env.TARGET_URL, env.TARGET_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(
    dryRun
      ? '=== Storage Migration (DRY RUN — no files will be uploaded) ==='
      : '=== Storage Migration ==='
  );
  console.log(`Source: ${env.SOURCE_URL}`);
  console.log(`Target: ${env.TARGET_URL}`);
  console.log('');

  let grandSourceCount = 0;
  let grandSourceBytes = 0;
  let grandTargetCount = 0;
  let grandTargetBytes = 0;
  let totalErrors = 0;

  for (const bucket of BUCKETS) {
    console.log(`--- Bucket: ${bucket} ---`);
    const sourceObjects = await listAllObjects(source, bucket);
    const targetObjectsBefore = await listAllObjects(target, bucket);
    const targetMap = new Map(targetObjectsBefore.map((o) => [o.path, o]));

    let uploaded = 0;
    let skipped = 0;
    let failed = 0;

    for (const obj of sourceObjects) {
      const existing = targetMap.get(obj.path);
      if (existing && existing.size === obj.size) {
        skipped += 1;
        console.log(`  [SKIP]   ${obj.path} (${formatBytes(obj.size)})`);
        continue;
      }

      if (dryRun) {
        uploaded += 1;
        console.log(
          `  [WOULD]  ${obj.path} (${formatBytes(obj.size)}, ${obj.contentType})`
        );
        continue;
      }

      try {
        const { data: blob, error: dlError } = await source.storage
          .from(bucket)
          .download(obj.path);
        if (dlError || !blob) {
          throw new Error(dlError?.message || 'Empty download response');
        }

        const buffer = Buffer.from(await blob.arrayBuffer());
        const { error: ulError } = await target.storage
          .from(bucket)
          .upload(obj.path, buffer, {
            contentType: obj.contentType,
            upsert: true,
          });
        if (ulError) {
          throw new Error(ulError.message);
        }

        uploaded += 1;
        console.log(
          `  [OK]     ${obj.path} (${formatBytes(buffer.length)}, ${obj.contentType})`
        );
      } catch (err) {
        failed += 1;
        totalErrors += 1;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`  [ERROR]  ${obj.path}: ${msg}`);
      }
    }

    const targetObjectsAfter = dryRun
      ? targetObjectsBefore
      : await listAllObjects(target, bucket);

    const srcBytes = sourceObjects.reduce((s, o) => s + o.size, 0);
    const tgtBytes = targetObjectsAfter.reduce((s, o) => s + o.size, 0);
    grandSourceCount += sourceObjects.length;
    grandSourceBytes += srcBytes;
    grandTargetCount += targetObjectsAfter.length;
    grandTargetBytes += tgtBytes;

    console.log(
      `Summary (${bucket}): ${dryRun ? 'would upload' : 'uploaded'}=${uploaded}, skipped=${skipped}, failed=${failed}`
    );
    console.log(
      `  Source: ${sourceObjects.length} objects (${formatBytes(srcBytes)}) | Target: ${targetObjectsAfter.length} objects (${formatBytes(tgtBytes)})`
    );
    console.log('');
  }

  console.log('=== Total Comparison ===');
  console.log(
    `Source: ${grandSourceCount} objects (${formatBytes(grandSourceBytes)})`
  );
  console.log(
    `Target: ${grandTargetCount} objects (${formatBytes(grandTargetBytes)})`
  );

  if (totalErrors > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`Migration failed: ${msg}`);
  process.exit(1);
});
