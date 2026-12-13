// Twin-file sync guard: .js/.mjs pairs and hosted/source copies must not
// drift. Import specifier extensions (.js vs .mjs) are normalized away;
// everything else must be byte-identical. This caught scanner-lab-r17-
// worker.mjs missing the smart-crop detect path (13 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const norm = s => s.replace(/(\.m?js)(['"])/g, '.EXT$2');
const pairs = [
  ['labs/combined/src/core/experimental/bounded-runtime.js', 'labs/combined/src/core/experimental/bounded-runtime.mjs'],
  ['labs/combined/src/core/experimental/execution-policy.js', 'labs/combined/src/core/experimental/execution-policy.mjs'],
  ['labs/combined/src/core/experimental/p32-driver.js', 'labs/combined/src/core/experimental/p32-driver.mjs'],
  ['labs/combined/src/core/experimental/scanner/document-geometry.js', 'labs/combined/src/core/experimental/scanner/document-geometry.mjs'],
  ['labs/combined/src/core/experimental/scanner/scan-filters.js', 'labs/combined/src/core/experimental/scanner/scan-filters.mjs'],
  ['labs/combined/src/core/experimental/scanner/scanner-lab-r17-worker.js', 'labs/combined/src/core/experimental/scanner/scanner-lab-r17-worker.mjs'],
  ['labs/combined/src/core/experimental/scanner/scanner-low-memory.js', 'labs/combined/src/core/experimental/scanner/scanner-low-memory.mjs'],
  ['labs/combined/src/core/experimental/scanner/scanner-pipeline.js', 'labs/combined/src/core/experimental/scanner/scanner-pipeline.mjs'],
  ['labs/android-engine-b7/worker.mjs', 'labs/android-engine-b7/source/worker.mjs'],
  ['labs/android-engine-b7/index.html', 'labs/android-engine-b7/source/hosted-index.html'],
];

for (const [a, b] of pairs) {
  test(`twin sync: ${a} == ${b}`, () => {
    assert.ok(existsSync(join(root, a)), `missing ${a}`);
    assert.ok(existsSync(join(root, b)), `missing ${b}`);
    assert.equal(
      norm(readFileSync(join(root, a), 'utf8')),
      norm(readFileSync(join(root, b), 'utf8')),
      `${a} and ${b} have drifted apart`,
    );
  });
}
