const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs, parseSize, scan, shouldFlag } = require('../src');

test('parse args validates size', () => {
  assert.equal(parseArgs(['--max-size-mb', '10']).maxSizeMB, 10);
  assert.throws(() => parseArgs(['--max-size-mb', '0']), /Invalid size/);
  assert.throws(() => parseSize('abc'), /Invalid size/);
});

test('flags logs and large files', () => {
  assert.equal(shouldFlag('x.log', { isFile: () => true, size: 1 }, 100), 'log file');
  assert.match(shouldFlag('big.bin', { isFile: () => true, size: 101 }, 100), /large file/);
});

test('scan detects junk and skips .git', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-'));
  fs.writeFileSync(path.join(dir, '.DS_Store'), 'x');
  fs.mkdirSync(path.join(dir, 'node_modules'));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'ignored.log'), 'x');
  const results = scan(dir, { maxSizeMB: 50 });
  assert.deepEqual(results.map(r => r.relativePath).sort(), ['.DS_Store', 'node_modules']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scan validates directory', () => {
  assert.throws(() => scan('/definitely/not/here'), /Directory not found/);
});
