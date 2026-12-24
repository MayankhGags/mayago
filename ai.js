// Lazy-loaded on-device AI helpers for MAYAGO (never fetched until tapped).
const MP_MOD = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs";
const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm";
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const TF_MOD = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";
const DEPTH_MODEL = "onnx-community/depth-anything-v2-small";

let seg = null;
let depthPipe = null;

function resampleFloat(src, sw, sh, dw = 256, dh = 256) {
  if (sw === dw && sh === dh) return Float32Array.from(src);
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(sh - 1, Math.floor((y / dh) * sh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(sw - 1, Math.floor((x / dw) * sw));
      out[y * dw + x] = src[sy * sw + sx];
    }
  }
  return out;
}

export async function segmentPerson(sourceCanvas, onStatus) {
  if (!seg) {
    onStatus?.("Loading AI Person model once…");
    const { FilesetResolver, ImageSegmenter } = await import(MP_MOD);
    const vision = await FilesetResolver.forVisionTasks(MP_WASM);
    try {
      seg = await ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: "GPU" },
        runningMode: "IMAGE",
        outputConfidenceMasks: true,
      });
    } catch {
      seg = await ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: "CPU" },
        runningMode: "IMAGE",
        outputConfidenceMasks: true,
      });
    }
  }
  onStatus?.("Detecting person…");
  const res = seg.segment(sourceCanvas);
  const masks = res?.confidenceMasks || [];
  if (!masks.length) {
    masks.forEach((m) => m.close?.());
    res?.categoryMask?.close?.();
    throw new Error("No confidence mask returned");
  }
  // selfie_segmenter returns 1 foreground person mask (or [bg, fg] if 2)
  const target = masks.length > 1 ? masks[masks.length - 1] : masks[0];
  const raw = target.getAsFloat32Array();
  const out = resampleFloat(raw, target.width, target.height, 256, 256);
  masks.forEach((m) => m.close?.());
  res?.categoryMask?.close?.();
  return out;
}

export async function estimateDepth(sourceCanvas, onStatus) {
  if (!depthPipe) {
    onStatus?.("Loading AI Depth model once (~25 MB)…");
    const { pipeline } = await import(TF_MOD);
    try {
      depthPipe = await pipeline("depth-estimation", DEPTH_MODEL, {
        dtype: "q8",
        device: "webgpu",
      });
    } catch {
      depthPipe = await pipeline("depth-estimation", DEPTH_MODEL, {
        dtype: "q8",
        device: "wasm",
      });
    }
  }
  onStatus?.("Estimating depth…");
  const dataUrl = sourceCanvas.toDataURL("image/jpeg", 0.92);
  const result = await depthPipe(dataUrl);
  const dep = result?.depth;
  if (!dep?.data || !dep.width || !dep.height) {
    throw new Error("Depth estimation returned empty output");
  }
  const ch = dep.channels || Math.max(1, Math.floor(dep.data.length / (dep.width * dep.height)));
  const sw = dep.width, sh = dep.height;
  const raw = new Float32Array(sw * sh);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < sw * sh; i++) {
    const v = dep.data[i * ch];
    raw[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = Math.max(1e-5, hi - lo);
  for (let i = 0; i < raw.length; i++) raw[i] = (raw[i] - lo) / span;
  const norm = resampleFloat(raw, sw, sh, 256, 256);
  const bytes = new Uint8ClampedArray(65536);
  for (let i = 0; i < 65536; i++) bytes[i] = Math.round(Math.max(0, Math.min(1, norm[i])) * 255);
  return { norm, bytes };
}
