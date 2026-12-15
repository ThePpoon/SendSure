/**
 * Which ONNX Runtime Web build the offscreen document loads.
 * WebGPU uses the asyncify build. The CPU (wasm) path must use the plain build: the asyncify wasm has no CPU
 * kernel for GatherBlockQuantized, which the q4 model needs ("Could not find an implementation for
 * GatherBlockQuantized(1)"). scripts/copy-ort.mjs ships both.
 */
export type OrtDevice = 'webgpu' | 'wasm';

export const ORT_BUILD_FILES = ['ort-wasm-simd-threaded.asyncify', 'ort-wasm-simd-threaded'] as const;

export function ortBuildName(device: OrtDevice): (typeof ORT_BUILD_FILES)[number] {
  return device === 'webgpu' ? 'ort-wasm-simd-threaded.asyncify' : 'ort-wasm-simd-threaded';
}
