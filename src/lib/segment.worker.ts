/// <reference lib="webworker" />
// Foreground segmentation with BiRefNet lite (MIT), run entirely on this device.
// The model downloads once from Hugging Face and the browser caches it.

import { AutoModel, AutoProcessor, RawImage, env, pipeline, type PreTrainedModel, type Processor } from '@huggingface/transformers';

/** BiRefNet lite (MIT): the most accurate, needs a graphics card at its fixed 1024 px input. */
export const GPU_MODEL = 'onnx-community/BiRefNet_lite-ONNX';
/** ORMBG (Apache-2.0), IS-Net based: 44 MB in 8-bit and light enough for the CPU. */
export const CPU_MODEL = 'onnx-community/ormbg-ONNX';

export type SegmentRequest = { id: number; data: Uint8ClampedArray; width: number; height: number; cpuOnly?: boolean };
export type SegmentReply =
  | { id: number; kind: 'progress'; stage: 'download' | 'load' | 'run'; progress: number }
  | { id: number; kind: 'done'; mask: Uint8Array; width: number; height: number; device: string }
  | { id: number; kind: 'error'; message: string; gpu?: boolean };

env.allowLocalModels = false;

const post = (m: SegmentReply, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

type Runner = (image: RawImage) => Promise<RawImage>;
type Loaded = { run: Runner; device: string };
let loaded: Loaded | null = null;

type Choice = { device: 'webgpu' | 'wasm'; dtype: 'fp16' | 'fp32' | 'q8' };

/** Configurations to try, fastest first. The first one that loads and runs is kept. */
async function candidates(cpuOnly: boolean): Promise<Choice[]> {
  const cpu: Choice[] = [{ device: 'wasm', dtype: 'q8' }];
  if (cpuOnly) return cpu;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null;
  const list: Choice[] = [];
  if (adapter?.features.has('shader-f16')) list.push({ device: 'webgpu', dtype: 'fp16' });
  if (adapter) list.push({ device: 'webgpu', dtype: 'fp32' });
  // after a GPU failure the page starts a fresh CPU-only worker, because a failed GPU session poisons this one
  return list.length ? list : cpu;
}

type Progress = (p: { status: string; progress?: number }) => void;

async function load(c: Choice, progress_callback: Progress): Promise<Loaded> {
  if (c.device === 'webgpu') {
    const model: PreTrainedModel = await AutoModel.from_pretrained(GPU_MODEL, { dtype: c.dtype, device: 'webgpu', progress_callback });
    const processor: Processor = await AutoProcessor.from_pretrained(GPU_MODEL, {});
    return { device: `webgpu ${c.dtype}`, run: async (image) => {
      const { pixel_values } = await processor(image);
      const { output_image } = await model({ input_image: pixel_values });
      return RawImage.fromTensor(output_image[0].sigmoid().mul(255).to('uint8'));
    } };
  }
  const remove = await pipeline('background-removal', CPU_MODEL, { dtype: c.dtype, device: 'wasm', progress_callback });
  return { device: `wasm ${c.dtype}`, run: async (image) => {
    const result: RawImage | RawImage[] = await remove(image);
    const out = Array.isArray(result) ? result[0] : result;
    // the pipeline returns the photo with the matte as its alpha channel
    const alpha = new Uint8ClampedArray(out.width * out.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = out.data[i * out.channels + out.channels - 1];
    return new RawImage(alpha, out.width, out.height, 1);
  } };
}

self.onmessage = async (event: MessageEvent<SegmentRequest>) => {
  const { id, data, width, height, cpuOnly = false } = event.data;
  const image = new RawImage(data, width, height, 4).rgb();
  const progress_callback: Progress = (p) => {
    if (p.status === 'progress_total' && typeof p.progress === 'number') post({ id, kind: 'progress', stage: 'download', progress: p.progress });
  };
  let lastError: unknown = null;
  const tries = loaded ? [null] : await candidates(cpuOnly);
  for (const c of tries) {
    try {
      if (c) loaded = await load(c, progress_callback);
      post({ id, kind: 'progress', stage: 'run', progress: 0 });
      const matte = await loaded!.run(image);
      const mask = new Uint8Array(matte.data);
      post({ id, kind: 'done', mask, width: matte.width, height: matte.height, device: loaded!.device }, [mask.buffer]);
      return;
    } catch (e) {
      lastError = e;
      loaded = null;
    }
  }
  post({ id, kind: 'error', message: lastError instanceof Error ? lastError.message : String(lastError), gpu: !cpuOnly && tries.some((t) => t?.device === 'webgpu') });
};
