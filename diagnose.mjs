/**
 * diagnose.mjs  —  GLB File Analyser
 * ====================================
 * Run this FIRST before compressing.
 * It tells you EXACTLY what is making your file large:
 *   - Each texture: format, resolution, size in MB
 *   - Each mesh: vertex count, triangle count, size in MB
 *   - What % of the file is textures vs geometry
 *
 * Usage:  node diagnose.mjs
 */

import { NodeIO }         from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { inspect, listTextureSlots } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const C = {
  reset:'\x1b[0m', green:'\x1b[32m', yellow:'\x1b[33m',
  cyan:'\x1b[36m', red:'\x1b[31m', dim:'\x1b[2m',
  bold:'\x1b[1m',  blue:'\x1b[34m', magenta:'\x1b[35m',
};
const log = (c, m) => console.log(c + m + C.reset);
const mb  = b => (b / 1024 / 1024).toFixed(2) + ' MB';
const kb  = b => (b / 1024).toFixed(1) + ' KB';

function bar(pct, width = 30) {
  const filled = Math.round((pct / 100) * width);
  return '[' + '█'.repeat(filled) + '░'.repeat(width - filled) + ']';
}

async function analyseFile(filePath, io) {
  const filename   = path.basename(filePath);
  const fileSize   = fs.statSync(filePath).size;

  log(C.bold + C.cyan, `\n${'═'.repeat(60)}`);
  log(C.bold + C.cyan, `  FILE: ${filename}`);
  log(C.bold + C.cyan, `${'═'.repeat(60)}` + C.reset);
  log(C.dim, `  Total file size: ${mb(fileSize)} (${(fileSize/1024).toFixed(0)} KB)`);

  let doc;
  try {
    doc = await io.read(filePath);
  } catch (err) {
    log(C.red, `  ✗ Cannot read: ${err.message}`);
    return;
  }

  const report = await inspect(doc);

  // ── TEXTURES ──────────────────────────────────────────
  const textures = doc.getRoot().listTextures();
  let totalTexBytes = 0;

  log(C.bold, `\n  TEXTURES (${textures.length} total)`);
  log(C.dim, '  ' + '─'.repeat(56));

  if (textures.length === 0) {
    log(C.yellow, '  No textures found.');
  }

  for (let i = 0; i < textures.length; i++) {
    const tex     = textures[i];
    const imgData = tex.getImage();
    const mime    = tex.getMimeType();
    const slots   = listTextureSlots(tex);
    const name    = tex.getName() || `texture_${i}`;
    const sizeBytes = imgData ? imgData.length : 0;
    totalTexBytes += sizeBytes;

    let resolution = '?';
    let hasAlpha   = false;
    let channels   = '?';
    if (imgData) {
      try {
        const meta = await sharp(imgData).metadata();
        resolution = `${meta.width}×${meta.height}`;
        hasAlpha   = meta.hasAlpha || false;
        channels   = meta.channels || '?';
      } catch {}
    }

    const pctOfFile = fileSize > 0 ? ((sizeBytes / fileSize) * 100).toFixed(1) : '0';
    const formatShort = mime === 'image/jpeg' ? 'JPEG' : mime === 'image/png' ? 'PNG' : mime || '?';

    log(C.cyan,  `\n  [${i + 1}] ${name}`);
    log(C.dim,   `      Slots     : ${slots.length > 0 ? slots.join(', ') : '(unknown)'}`);
    log(C.dim,   `      Format    : ${formatShort}  |  Resolution: ${resolution}  |  Channels: ${channels}  |  Alpha: ${hasAlpha}`);
    log(C.dim,   `      Size      : ${mb(sizeBytes)} (${pctOfFile}% of total file)`);

    // Warn if PNG and could be JPEG
    if (mime === 'image/png' && !hasAlpha) {
      log(C.yellow, `      ⚠  PNG without alpha — converting to JPEG could save 60-80%`);
    }
    if (mime === 'image/png' && hasAlpha) {
      log(C.dim,    `      ✓  PNG with alpha — must stay PNG`);
    }
    if (mime === 'image/jpeg') {
      log(C.green,  `      ✓  Already JPEG — limited additional savings`);
    }
  }

  // ── MESHES ────────────────────────────────────────────
  log(C.bold, `\n\n  MESHES`);
  log(C.dim, '  ' + '─'.repeat(56));
  let totalMeshBytes = 0;
  let totalVertices  = 0;
  let totalPrims     = 0;

  for (const mesh of report.meshes.properties) {
    const sizeBytes = mesh.size || 0;
    totalMeshBytes += sizeBytes;
    totalVertices  += mesh.vertices || 0;
    totalPrims     += mesh.primitives || 0;
    log(C.dim, `  ${mesh.name || '(unnamed)'}  |  ${(mesh.vertices||0).toLocaleString()} verts  |  ${mesh.primitives||0} prims  |  ${mb(sizeBytes)}`);
  }

  log(C.dim, `\n  Total geometry : ${mb(totalMeshBytes)}  (${(totalVertices).toLocaleString()} vertices)`);

  // ── SUMMARY ───────────────────────────────────────────
  const otherBytes = Math.max(0, fileSize - totalTexBytes - totalMeshBytes);
  const texPct  = ((totalTexBytes  / fileSize) * 100).toFixed(1);
  const meshPct = ((totalMeshBytes / fileSize) * 100).toFixed(1);
  const otherPct= ((otherBytes     / fileSize) * 100).toFixed(1);

  log(C.bold, `\n\n  SIZE BREAKDOWN`);
  log(C.dim, '  ' + '─'.repeat(56));
  log(C.cyan,    `  Textures  ${bar(parseFloat(texPct), 25)}  ${texPct}%  (${mb(totalTexBytes)})`);
  log(C.magenta, `  Geometry  ${bar(parseFloat(meshPct), 25)}  ${meshPct}%  (${mb(totalMeshBytes)})`);
  log(C.dim,     `  Other     ${bar(parseFloat(otherPct), 25)}  ${otherPct}%  (${mb(otherBytes)})`);

  // ── RECOMMENDATION ────────────────────────────────────
  log(C.bold, `\n\n  DIAGNOSIS & RECOMMENDED ACTION`);
  log(C.dim, '  ' + '─'.repeat(56));

  const pngWithoutAlpha = textures.filter(t => {
    const img = t.getImage();
    return t.getMimeType() === 'image/png';
  });

  if (parseFloat(texPct) > 60) {
    log(C.yellow, `  ⚡ Textures dominate (${texPct}%) — texture compression is the key fix`);
    if (pngWithoutAlpha.length > 0) {
      log(C.yellow, `  ⚡ ${pngWithoutAlpha.length} PNG texture(s) found — converting to JPEG will save the most`);
    }
    log(C.dim,    `  → Run: node ue5_compress_v5.mjs`);
  } else if (parseFloat(meshPct) > 50) {
    log(C.yellow,  `  ⚡ Geometry dominates (${meshPct}%) — high vertex count is the main issue`);
    log(C.dim,     `  → Use Meshy's polycount slider to reduce mesh complexity before exporting`);
    log(C.dim,     `  → Or use Blender Decimate modifier to reduce triangles`);
  } else {
    log(C.green,   `  ✓ Both textures and geometry contribute — compress both`);
  }

  console.log();
}

async function main() {
  log(C.bold,
    '\n╔══════════════════════════════════════════════════════╗\n' +
    '║   GLB File Analyser — What is making it so large?    ║\n' +
    '╚══════════════════════════════════════════════════════╝');

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const files = fs.readdirSync(__dirname).filter(f =>
    f.toLowerCase().endsWith('.glb') &&
    !f.includes('compressed')
  );

  if (files.length === 0) {
    log(C.yellow, '\n  ⚠  No .glb files found. Put this script in the same folder as your .glb files.\n');
    return;
  }

  for (const file of files) {
    await analyseFile(path.join(__dirname, file), io);
  }

  log(C.dim, '\n' + '─'.repeat(60));
  log(C.blue, '  Share the output above so we can see exactly what to fix.\n');
}

main().catch(err => {
  log(C.red, `\n  Fatal error: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
});
