#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');

const DEFAULT_NAMES = new Set(['.DS_Store', 'node_modules', 'dist', 'build', '.cache', 'coverage', '__pycache__', '.pytest_cache', '.next']);
const ALWAYS_SKIP = new Set(['.git']);

function parseArgs(argv) {
  const opts = { dir: process.cwd(), dryRun: true, yes: false, maxSizeMB: 50, help: false, version: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--version' || arg === '-v') opts.version = true;
    else if (arg === '--dir') opts.dir = requireValue(argv, ++i, '--dir');
    else if (arg.startsWith('--dir=')) opts.dir = arg.slice('--dir='.length);
    else if (arg === '--yes' || arg === '-y') { opts.yes = true; opts.dryRun = false; }
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--max-size-mb') opts.maxSizeMB = parseSize(requireValue(argv, ++i, '--max-size-mb'));
    else if (arg.startsWith('--max-size-mb=')) opts.maxSizeMB = parseSize(arg.slice('--max-size-mb='.length));
    else throw new Error(`Unknown option: ${arg}`);
  }
  opts.dir = path.resolve(opts.dir);
  return opts;
}

function requireValue(argv, index, flag) {
  const value = argv[index];
  if (!value || value.startsWith('--')) throw new Error(`${flag} requires a value.`);
  return value;
}

function parseSize(value) {
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0) throw new Error(`Invalid size: ${value}`);
  return size;
}

function help() {
  return `repo-cleaner\n\nSafely scan and remove common project junk files.\n\nUsage:\n  repo-cleaner [--dir path] [--dry-run] [--yes] [--max-size-mb 50] [--json]\n\nBy default, this is a dry run. Use --yes to delete.\n`;
}

function shouldFlag(name, stat, maxBytes) {
  if (DEFAULT_NAMES.has(name)) return 'known junk/cache';
  if (name.endsWith('.log')) return 'log file';
  if (stat.isFile() && stat.size > maxBytes) return `large file > ${Math.round(maxBytes / 1024 / 1024)}MB`;
  return '';
}

function scan(dir, opts = {}) {
  const root = path.resolve(dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`Directory not found: ${root}`);
  const maxBytes = (opts.maxSizeMB || 50) * 1024 * 1024;
  const results = [];
  function walk(current) {
    let entries;
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (ALWAYS_SKIP.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      let stat;
      try { stat = fs.lstatSync(full); } catch { continue; }
      const reason = shouldFlag(entry.name, stat, maxBytes);
      if (reason) {
        results.push({ path: full, relativePath: path.relative(root, full), type: stat.isDirectory() ? 'dir' : 'file', size: stat.size, reason });
        if (stat.isDirectory()) continue;
      }
      if (entry.isDirectory() && !entry.isSymbolicLink()) walk(full);
    }
  }
  walk(root);
  return results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function removeItem(item) {
  fs.rmSync(item.path, { recursive: item.type === 'dir', force: true });
}

async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) { console.log(help()); return 0; }
  if (opts.version) { console.log(require('../package.json').version); return 0; }
  const items = scan(opts.dir, opts);
  if (opts.json) { console.log(JSON.stringify(items, null, 2)); return 0; }
  if (!items.length) { console.log('Nothing to clean.'); return 0; }
  console.log(`Found ${items.length} cleanable item(s):`);
  items.forEach((item, index) => console.log(`${index + 1}. [${item.type}] ${item.relativePath} - ${item.reason}`));
  if (opts.dryRun && !opts.yes) { console.log('\nDry run only. Re-run with --yes to delete.'); return 0; }
  if (!opts.yes) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Delete these items? type yes: ');
    rl.close();
    if (answer !== 'yes') { console.log('Cancelled.'); return 0; }
  }
  items.forEach(removeItem);
  console.log(`Deleted ${items.length} item(s).`);
  return 0;
}

if (require.main === module) {
  main().then(code => { process.exitCode = code; }).catch(error => { console.error(`Error: ${error.message}`); process.exitCode = 1; });
}

module.exports = { parseArgs, parseSize, scan, shouldFlag, main };
