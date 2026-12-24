// Lazy-loaded on-device AI helpers for MAYAGO (never fetched until tapped).
const MP_MOD = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs";
const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm";
const MP_PERSON_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const MP_SUBJECT_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite";
const TF_MOD = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";
const DEPTH_MODEL = "onnx-community/depth-anything-v2-small";

let visionProm = null;
let personSeg = null;
let subjectSeg = null;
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

async function getSegmenter(modelPath, cached, onStatus, label) {
  if (cached) return cached;
  onStatus?.(`Loading AI ${label} model once…`);
  const { FilesetResolver, ImageSegmenter } = await import(MP_MOD);
  visionProm ??= FilesetResolver.forVisionTasks(MP_WASM);
  const vision = await visionProm;
  try {
    return await ImageSegmenter.createFromOptions(vision, {
      baseOptions: { modelAssetPath: modelPath, delegate: "GPU" },
      runningMode: "IMAGE",
      outputConfidenceMasks: true,
      outputCategoryMask: true,
    });
  } catch {
    return await ImageSegmenter.createFromOptions(vision, {
      baseOptions: { modelAssetPath: modelPath, delegate: "CPU" },
      runningMode: "IMAGE",
      outputConfidenceMasks: true,
      outputCategoryMask: true,
    });
  }
}

export async function segmentPerson(sourceCanvas, onStatus) {
  personSeg = await getSegmenter(MP_PERSON_MODEL, personSeg, onStatus, "Person");
  onStatus?.("Detecting person…");
  const res = personSeg.segment(sourceCanvas);
  const masks = res?.confidenceMasks || [];
  try {
    if (!masks.length) throw new Error("No confidence mask returned");
    // selfie_segmenter returns 1 foreground person mask (or [bg, fg] if 2)
    const target = masks.length > 1 ? masks[masks.length - 1] : masks[0];
    const raw = target.getAsFloat32Array();
    return resampleFloat(raw, target.width, target.height, 256, 256);
  } finally {
    masks.forEach((m) => m.close?.());
    res?.categoryMask?.close?.();
  }
}

export async function segmentSubject(sourceCanvas, onStatus) {
  subjectSeg = await getSegmenter(MP_SUBJECT_MODEL, subjectSeg, onStatus, "Subject");
  onStatus?.("Detecting subject…");
  const res = subjectSeg.segment(sourceCanvas);
  const masks = res?.confidenceMasks || [];
  const cat = res?.categoryMask;
  try {
    if (masks.length > 1) {
      // DeepLab v3 class 0 is background — invert for smooth multi-class foreground subject
      const bg = masks[0];
      const raw = bg.getAsFloat32Array();
      const fg = new Float32Array(raw.length);
      let cov = 0;
      for (let i = 0; i < raw.length; i++) {
        const v = Math.max(0, Math.min(1, 1 - raw[i]));
        fg[i] = v;
        if (v > 0.35) cov++;
      }
      if (cov < raw.length * 0.008) return null;
      return resampleFloat(fg, bg.width, bg.height, 256, 256);
    }
    if (cat) {
      const raw = cat.getAsUint8Array();
      const fg = new Float32Array(raw.length);
      let cov = 0;
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] > 0) {
          fg[i] = 1;
          cov++;
        }
      }
      if (cov < raw.length * 0.008) return null;
      return resampleFloat(fg, cat.width, cat.height, 256, 256);
    }
    return null;
  } finally {
    masks.forEach((m) => m.close?.());
    cat?.close?.();
  }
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
