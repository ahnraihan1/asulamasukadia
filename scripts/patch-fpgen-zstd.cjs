#!/usr/bin/env node
'use strict';

/**
 * Menambahkan fallback pure-JS `fzstd` ke `node_modules/fpgen-js/dist/model.js`
 * apabila Node.js di VPS belum memiliki `zlib.zstdDecompressSync` / `zlib.createZstdDecompress`
 * (Node.js < v22.15.0 seperti v22.13 / v22.14).
 *
 * Aman & idempoten: pada Node.js >= v22.15 / v24+, tetap memakai `zlib.zstdDecompressSync` native.
 */
const fs = require('node:fs');
const path = require('node:path');

const MARKER = '__rageZstdDecompressSync';

function patchFpgenModelFile(targetPath) {
  if (!fs.existsSync(targetPath)) {
    return { status: 'missing', targetPath };
  }
  const src = fs.readFileSync(targetPath, 'utf8');
  if (src.includes(MARKER)) {
    return { status: 'already_patched', targetPath };
  }
  const zlibImportLine = 'import * as zlib from "node:zlib";';
  if (!src.includes(zlibImportLine)) {
    return { status: 'unexpected_format', targetPath };
  }

  const helperBlock = [
    zlibImportLine,
    'import { createRequire as __rageCreateRequire } from "node:module";',
    'import { Transform as __rageTransform } from "node:stream";',
    'const __rageReq = __rageCreateRequire(import.meta.url);',
    'function __rageZstdDecompressSync(buf) {',
    '    if (typeof zlib.zstdDecompressSync === "function") return zlib.zstdDecompressSync(buf);',
    '    const { decompress } = __rageReq("fzstd");',
    '    return Buffer.from(decompress(buf instanceof Uint8Array ? buf : new Uint8Array(buf)));',
    '}',
    'function __rageCreateZstdDecompress() {',
    '    if (typeof zlib.createZstdDecompress === "function") return zlib.createZstdDecompress();',
    '    const chunks = [];',
    '    return new __rageTransform({',
    '        transform(chunk, _enc, cb) { chunks.push(chunk); cb(); },',
    '        flush(cb) {',
    '            try { this.push(__rageZstdDecompressSync(Buffer.concat(chunks))); cb(); }',
    '            catch (err) { cb(err); }',
    '        }',
    '    });',
    '}',
  ].join('\n');

  const replacedCalls = src
    .replace(/zlib\.zstdDecompressSync\(/g, '__rageZstdDecompressSync(')
    .replace(/zlib\.createZstdDecompress\(\)/g, '__rageCreateZstdDecompress()');
  const patched = replacedCalls.replace(zlibImportLine, helperBlock);

  fs.writeFileSync(targetPath, patched, 'utf8');
  return { status: 'patched', targetPath };
}

if (require.main === module) {
  const defaultPath = path.resolve(__dirname, '..', 'node_modules', 'fpgen-js', 'dist', 'model.js');
  const target = process.argv[2] ? path.resolve(process.argv[2]) : defaultPath;
  try {
    const res = patchFpgenModelFile(target);
    if (res.status === 'patched') {
      console.log('[RAGE] Patch kompatibilitas zstd (fzstd fallback) diterapkan pada fpgen-js.');
    }
  } catch (err) {
    console.warn('[RAGE] Peringatan patch fpgen-js zstd:', err && err.message ? err.message : err);
  }
}

module.exports = { patchFpgenModelFile };
