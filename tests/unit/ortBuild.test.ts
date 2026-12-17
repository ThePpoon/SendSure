import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { ORT_BUILD_FILES, ortBuildName } from '../../src/detectors/ortBuild';

describe('ONNX Runtime build choice', () => {
  it('CPU (wasm) uses the plain build; WebGPU keeps asyncify', () => {
    expect(ortBuildName('wasm')).toBe('ort-wasm-simd-threaded');
    expect(ortBuildName('webgpu')).toBe('ort-wasm-simd-threaded.asyncify');
  });

  it('the offscreen document picks the build from the device it is about to load', () => {
    const src = readFileSync('entrypoints/offscreen/main.ts', 'utf8');
    expect(src).toMatch(/const device = hasGpu \? 'webgpu' : 'wasm';[\s\S]*setOrtBuild\(device\)/);
  });

  it('both builds exist in onnxruntime-web, and copy-ort.mjs ships both', () => {
    let dist = dirname(createRequire(import.meta.url).resolve('onnxruntime-web'));
    while (!dist.endsWith('dist')) dist = dirname(dist);
    const script = readFileSync('scripts/copy-ort.mjs', 'utf8');
    const re = new RegExp(script.match(/\/(\^ort-wasm[^\n]*\$)\/\.test/)![1]);
    for (const f of ORT_BUILD_FILES) {
      for (const ext of ['mjs', 'wasm']) {
        expect(existsSync(join(dist, `${f}.${ext}`)), `${f}.${ext} in onnxruntime-web`).toBe(true);
        expect(re.test(`${f}.${ext}`), `${f}.${ext} copied by copy-ort.mjs`).toBe(true);
      }
    }
  });
});
