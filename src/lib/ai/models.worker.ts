/// <reference lib="webworker" />
// On-device models for the AI tools. One worker instance per model family, so a
// failure in one never affects the others. Models download once and are cached.
//
//   sam      SlimSAM 77 (Apache-2.0), point prompts to object masks
//   depth    Depth Anything V2 Small (Apache-2.0), relative depth
//   inpaint  LaMa (Apache-2.0, Carve export), fills a masked hole at 512 x 512

import { AutoProcessor, RawImage, SamModel, Tensor, env, pipeline, type Processor } from '@huggingface/transformers';
import * as ort from 'onnxruntime-web';

env.allowLocalModels = false;

export const SAM_MODEL = 'Xenova/slimsam-77-uniform';
export const DEPTH_MODEL = 'onnx-community/depth-anything-v2-small';
/** Swin2SR lightweight 2x (Apache-2.0 upstream, caidas/swin2SR), for AI upscaling. */
export const UPSCALE_MODEL = 'Xenova/swin2SR-lightweight-x2-64';
export const LAMA_URL = 'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx';

export type AiRequest =
  | { id: number; task: 'sam-embed'; key: string; data: Uint8ClampedArray; width: number; height: number }
  | { id: number; task: 'sam-decode'; key: string; points: { x: number; y: number; label: 0 | 1 }[] }
  | { id: number; task: 'depth'; data: Uint8ClampedArray; width: number; height: number }
  | { id: number; task: 'inpaint'; image: Float32Array; mask: Float32Array }
  | { id: number; task: 'upscale'; data: Uint8ClampedArray; width: number; height: number };

export type AiReply =
  | { id: number; kind: 'progress'; progress: number }
  | { id: number; kind: 'done'; data?: Uint8Array | Float32Array; width?: number; height?: number; score?: number }
  | { id: number; kind: 'error'; message: string };

const post = (m: AiReply, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);
let current = 0;
const progress_callback = (p: { status: string; progress?: number }) => {
  if (p.status === 'progress_total' && typeof p.progress === 'number') post({ id: current, kind: 'progress', progress: p.progress });
};

// ---------------------------------------------------------------------------
// SAM: image embeddings are computed once per image, then each hover or click decodes in a few ms

type SamPrep = { emb: Record<string, Tensor>; inputs: { original_sizes: number[][]; reshaped_input_sizes: number[][] } };
let sam: Promise<{ model: SamModel; processor: Processor }> | null = null;
const embeddings = new Map<string, SamPrep>();

function loadSam() {
  sam ??= (async () => ({
    model: await SamModel.from_pretrained(SAM_MODEL, { dtype: 'q8', device: 'wasm', progress_callback }) as SamModel,
    processor: await AutoProcessor.from_pretrained(SAM_MODEL, {}),
  }))().catch((e) => { sam = null; throw e; });
  return sam;
}

async function samEmbed(key: string, data: Uint8ClampedArray, width: number, height: number) {
  if (embeddings.has(key)) return;
  const { model, processor } = await loadSam();
  const inputs = await processor(new RawImage(data, width, height, 4).rgb());
  const emb = await model.get_image_embeddings(inputs) as Record<string, Tensor>;
  embeddings.set(key, { emb, inputs });
  // keep the two most recent images
  while (embeddings.size > 2) embeddings.delete(embeddings.keys().next().value!);
}

async function samDecode(key: string, points: { x: number; y: number; label: 0 | 1 }[]) {
  const prep = embeddings.get(key);
  if (!prep) throw new Error('The image was not prepared for AI selection.');
  const { model, processor } = await loadSam();
  const [rh, rw] = prep.inputs.reshaped_input_sizes[0];
  const flat = new Float32Array(points.length * 2);
  points.forEach((p, i) => { flat[i * 2] = p.x * rw; flat[i * 2 + 1] = p.y * rh; });
  const input_points = new Tensor('float32', flat, [1, 1, points.length, 2]);
  const input_labels = new Tensor('int64', BigInt64Array.from(points.map((p) => BigInt(p.label))), [1, 1, points.length]);
  const out = await model({ ...prep.emb, input_points, input_labels }) as { pred_masks: Tensor; iou_scores: Tensor };
  const masks = await (processor as unknown as { post_process_masks: (m: Tensor, o: number[][], r: number[][]) => Promise<Tensor[]> })
    .post_process_masks(out.pred_masks, prep.inputs.original_sizes, prep.inputs.reshaped_input_sizes);
  const scores = out.iou_scores.data as Float32Array;
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  const m = masks[0], [, , h, w] = m.dims as number[];
  const all = m.data as Uint8Array, plane = w * h;
  const data = new Uint8Array(plane);
  for (let i = 0; i < plane; i++) data[i] = all[best * plane + i] ? 255 : 0;
  return { data, width: w, height: h, score: scores[best] };
}

// ---------------------------------------------------------------------------
// depth

let depth: Promise<(img: RawImage) => Promise<unknown>> | null = null;
async function runDepth(data: Uint8ClampedArray, width: number, height: number) {
  depth ??= (pipeline('depth-estimation', DEPTH_MODEL, { dtype: 'q8', device: 'wasm', progress_callback }) as Promise<(img: RawImage) => Promise<unknown>>)
    .catch((e) => { depth = null; throw e; });
  const estimate = await depth;
  const result = await estimate(new RawImage(data, width, height, 4).rgb()) as { depth: RawImage } | { depth: RawImage }[];
  const d = Array.isArray(result) ? result[0].depth : result.depth;
  const out = new Uint8Array(d.width * d.height);
  for (let i = 0; i < out.length; i++) out[i] = d.data[i * d.channels];
  return { data: out, width: d.width, height: d.height };
}

// ---------------------------------------------------------------------------
// upscale (Swin2SR 2x)

let upscaler: Promise<(img: RawImage) => Promise<unknown>> | null = null;
async function runUpscale(data: Uint8ClampedArray, width: number, height: number) {
  upscaler ??= (pipeline('image-to-image', UPSCALE_MODEL, { dtype: 'q8', device: 'wasm', progress_callback }) as Promise<(img: RawImage) => Promise<unknown>>)
    .catch((e) => { upscaler = null; throw e; });
  const up = await upscaler;
  const out = await up(new RawImage(data, width, height, 4).rgb()) as RawImage | RawImage[];
  const r = Array.isArray(out) ? out[0] : out;
  const rgba = new Uint8Array(r.width * r.height * 4);
  for (let i = 0; i < r.width * r.height; i++) {
    rgba[i * 4] = r.data[i * r.channels]; rgba[i * 4 + 1] = r.data[i * r.channels + 1]; rgba[i * 4 + 2] = r.data[i * r.channels + 2]; rgba[i * 4 + 3] = 255;
  }
  return { data: rgba, width: r.width, height: r.height };
}

// ---------------------------------------------------------------------------
// LaMa inpainting through ONNX Runtime directly (transformers.js has no LaMa class)

ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/`;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;

async function fetchModel(url: string): Promise<Uint8Array> {
  const cache = await caches.open('chromalab-ai-models');
  const hit = await cache.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not download the model (${res.status}).`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (total) post({ id: current, kind: 'progress', progress: (got / total) * 100 });
  }
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  await cache.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => undefined);
  return bytes;
}

let lama: { session: ort.InferenceSession; device: string } | null = null;
let lamaBytes: Uint8Array | null = null;
async function lamaSession(device: 'webgpu' | 'wasm') {
  if (lama?.device === device) return lama.session;
  lamaBytes ??= await fetchModel(LAMA_URL);
  const session = await ort.InferenceSession.create(lamaBytes, { executionProviders: [device] });
  lama = { session, device };
  return session;
}

async function runLama(image: Float32Array, mask: Float32Array) {
  const hasGpu = !!(navigator as Navigator & { gpu?: unknown }).gpu;
  let last: unknown = null;
  for (const device of (hasGpu ? ['webgpu', 'wasm'] : ['wasm']) as ('webgpu' | 'wasm')[]) {
    try {
      const session = await lamaSession(device);
      const feeds: Record<string, ort.Tensor> = {};
      for (const name of session.inputNames) {
        feeds[name] = /mask/i.test(name) ? new ort.Tensor('float32', mask, [1, 1, 512, 512]) : new ort.Tensor('float32', image, [1, 3, 512, 512]);
      }
      const out = await session.run(feeds);
      const t = out[session.outputNames[0]];
      const px = t.data as Float32Array;
      // some exports return 0..1, others 0..255
      let max = 0;
      for (let i = 0; i < px.length; i += 97) max = Math.max(max, px[i]);
      const k = max <= 2 ? 255 : 1;
      const rgb = new Float32Array(px.length);
      for (let i = 0; i < px.length; i++) rgb[i] = Math.max(0, Math.min(255, px[i] * k));
      return { data: rgb, width: 512, height: 512 };
    } catch (e) {
      last = e;
      lama = null;
    }
  }
  throw last;
}

// ---------------------------------------------------------------------------

self.onmessage = async (event: MessageEvent<AiRequest>) => {
  const req = event.data;
  current = req.id;
  try {
    if (req.task === 'sam-embed') { await samEmbed(req.key, req.data, req.width, req.height); post({ id: req.id, kind: 'done' }); return; }
    const r = req.task === 'sam-decode' ? await samDecode(req.key, req.points)
      : req.task === 'depth' ? await runDepth(req.data, req.width, req.height)
      : req.task === 'upscale' ? await runUpscale(req.data, req.width, req.height)
      : await runLama(req.image, req.mask);
    post({ id: req.id, kind: 'done', ...r }, [r.data.buffer]);
  } catch (e) {
    post({ id: req.id, kind: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
