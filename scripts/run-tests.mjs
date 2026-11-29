import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const utilsDir = path.resolve('src', 'utils');

function collectTests(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTests(fullPath, results);
    } else if (entry.name.endsWith('.test.mjs')) {
      results.push(fullPath);
    }
  }
  return results;
}

const testFiles = collectTests(utilsDir).sort();

if (testFiles.length === 0) {
  console.error('No *.test.mjs files found under src/utils');
  process.exit(1);
}

const res = spawnSync(process.execPath, ['--test', ...testFiles], {
  stdio: 'inherit',
});

process.exit(res.status ?? 1);
