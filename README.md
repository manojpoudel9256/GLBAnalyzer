# GLB Analyzer

This repository contains tools for analyzing and compressing GLB 3D model files.

## Files
- `diagnose.mjs` — analyzes `.glb` models and reports texture, mesh, and size information
- `ue5_compress_v6.mjs` — UE5-safe compressor pipeline for `.glb` models and textures
- `glb-analyzer-jp (12).html` — HTML interface / documentation for the analyzer tool
- `package.json` / `package-lock.json` — Node dependencies and project metadata

## Usage
1. Install dependencies:
   ```powershell
   npm install
   ```
2. Run the analyzer:
   ```powershell
   node diagnose.mjs
   ```
3. Run the compressor pipeline:
   ```powershell
   node ue5_compress_v6.mjs
   ```

## Notes
- Keep your `.glb` files in the same folder when running the scripts.
- This repository is for GLB model analysis and compression only.
