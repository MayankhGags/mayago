// Lazy-loaded on-device AI engine for MAYAGO (never fetched until tapped).
const MP_MOD = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MP_PERSON_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";
const MP_SUBJECT_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite";
const TF_MOD = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const DEPTH_MODEL = "onnx-community/depth-anything-v2-small";

let visionProm = null;
let personSeg = null;
let personDel = null;
let subjectSeg = null;
let subjectDel = null;
let depthPipe = null;
let depthDev = null;

export function getAIStatus() {
  return {
    person: personSeg ? personDel : null,
    subject: subjectSeg ? subjectDel : null,
    depth: depthPipe ? depthDev : null,
  };
}

export function disposeAI() {
  try { personSeg?.close?.(); } catch {}
  try { subjectSeg?.close?.(); } catch {}
  try { depthPipe?.dispose?.(); } catch {}
  personSeg = null; personDel = null;
  subjectSeg = null; subjectDel = null;
  depthPipe = null; depthDev = null;
  visionProm = null;
}

// Bilinear resampling eliminates blocky stair-step edges on masks and depth maps.
export function resampleFloat(src, sw, sh, dw = 256, dh = 256) {
  if (sw === dw && sh === dh) return Float32Array.from(src);
  const out = new Float32Array(dw * dh);
  const xScale = sw > 1 ? (sw - 1) / Math.max(1, dw - 1) : 0;
  const yScale = sh > 1 ? (sh - 1) / Math.max(1, dh - 1) : 0;
  for (let y = 0; y < dh; y++) {
    const fy = y * yScale;
    const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    const row0 = y0 * sw, row1 = y1 * sw;
    for (let x = 0; x < dw; x++) {
      const fx = x * xScale;
      const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const top = src[row0 + x0] * (1 - tx) + src[row0 + x1] * tx;
      const bot = src[row1 + x0] * (1 - tx) + src[row1 + x1] * tx;
      out[y * dw + x] = top * (1 - ty) + bot * ty;
    }
  }
  return out;
}

// Joint bilateral edge refinement: snaps mask edges tightly to RGB boundaries.
// Skips flat interior/exterior pixels and far color distances for ~6-10x faster mobile inference.
export function refineMaskEdges(mask, px, w = 256, h = 256, radius = 2, sigmaColor = 26) {
  const out = new Float32Array(w * h);
  const twoSigma2 = 2 * sigmaColor * sigmaColor;
  const inv2c = 1 / twoSigma2;
  const maxD2 = twoSigma2 * 3.5;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h - 1, y + radius);
    const rowC = y * w;
    for (let x = 0; x < w; x++) {
      const i = rowC + x, mc = mask[i];
      // Fast path: skip smoothing when center matches all 4 immediate neighbors
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        if (
          Math.abs(mask[i - 1] - mc) < 0.02 &&
          Math.abs(mask[i + 1] - mc) < 0.02 &&
          Math.abs(mask[i - w] - mc) < 0.02 &&
          Math.abs(mask[i + w] - mc) < 0.02
        ) {
          out[i] = mc;
          continue;
        }
      }
      const p0 = i * 4, r0 = px[p0], g0 = px[p0 + 1], b0 = px[p0 + 2];
      let sum = mc, wsum = 1;
      const x0 = Math.max(0, x - radius), x1 = Math.min(w - 1, x + radius);
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * w;
        for (let xx = x0; xx <= x1; xx++) {
          if (xx === x && yy === y) continue;
          const j = row + xx, pj = j * 4;
          const dr = px[pj] - r0, dg = px[pj + 1] - g0, db = px[pj + 2] - b0;
          const d2 = dr * dr + dg * dg + db * db;
          if (d2 > maxD2) continue;
          const wt = Math.exp(-d2 * inv2c);
          sum += mask[j] * wt;
          wsum += wt;
        }
      }
      out[i] = sum / wsum;
    }
  }
  return out;
}

let pxCanvas = null;
function getPixels(sourceCanvas) {
  const c = sourceCanvas.width === 256 && sourceCanvas.height === 256
    ? sourceCanvas
    : (() => {
        if (!pxCanvas) { pxCanvas = document.createElement("canvas"); pxCanvas.width = pxCanvas.height = 256; }
        pxCanvas.getContext("2d", { willReadFrequently: true }).drawImage(sourceCanvas, 0, 0, 256, 256);
        return pxCanvas;
      })();
  return c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, 256, 256).data;
}

const withTimeout = (prom, ms, msg) => {
  let id;
  return Promise.race([
    prom.finally(() => clearTimeout(id)),
    new Promise((_, rej) => { id = setTimeout(() => rej(new Error(msg)), ms); }),
  ]);
};
async function createSegmenter(modelPath, preferredDelegate, onStatus, label) {
  onStatus?.(`Loading AI ${label} model once…`);
  const { FilesetResolver, ImageSegmenter } = await withTimeout(import(MP_MOD), 20000, `AI ${label} script timed out`);
  visionProm ??= withTimeout(FilesetResolver.forVisionTasks(MP_WASM), 20000, `AI ${label} runtime timed out`).catch((e) => { visionProm = null; throw e; });
  const vision = await visionProm;
  const order = preferredDelegate === "CPU" ? ["CPU"] : ["GPU", "CPU"];
  let lastErr;
  for (const delegate of order) {
    try {
      const inst = await withTimeout(ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelPath, delegate },
        runningMode: "IMAGE",
        outputConfidenceMasks: true,
        outputCategoryMask: true,
      }), 45000, `AI ${label} model timed out`);
      return { inst, delegate };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error(`Failed to initialize AI ${label}`);
}

export async function segmentPerson(sourceCanvas, onStatus, opts = {}) {
  const want = opts.delegate === "CPU" ? "CPU" : "GPU";
  if (!personSeg || personDel !== want) {
    try { personSeg?.close?.(); } catch {}
    const created = await createSegmenter(MP_PERSON_MODEL, want, onStatus, "Person");
    personSeg = created.inst;
    personDel = created.delegate;
  }
  onStatus?.("Detecting person…");
  const res = personSeg.segment(sourceCanvas);
  const masks = res?.confidenceMasks || [];
  try {
    if (!masks.length) throw new Error("No confidence mask returned");
    const target = masks.length > 1 ? masks[masks.length - 1] : masks[0];
    const raw = target.getAsFloat32Array();
    let out = resampleFloat(raw, target.width, target.height, 256, 256);
    if (opts.edgeRefine !== false) {
      out = refineMaskEdges(out, getPixels(sourceCanvas), 256, 256, 2, 24);
    }
    return out;
  } finally {
    masks.forEach((m) => m.close?.());
    res?.categoryMask?.close?.();
  }
}

export async function segmentSubject(sourceCanvas, onStatus, opts = {}) {
  const want = opts.delegate === "CPU" ? "CPU" : "GPU";
  if (!subjectSeg || subjectDel !== want) {
    try { subjectSeg?.close?.(); } catch {}
    const created = await createSegmenter(MP_SUBJECT_MODEL, want, onStatus, "Subject");
    subjectSeg = created.inst;
    subjectDel = created.delegate;
  }
  onStatus?.("Detecting subject…");
  const res = subjectSeg.segment(sourceCanvas);
  const masks = res?.confidenceMasks || [];
  const cat = res?.categoryMask;
  try {
    let fg = null, sw = 0, sh = 0;
    if (masks.length > 1) {
      const bg = masks[0];
      const raw = bg.getAsFloat32Array();
      fg = new Float32Array(raw.length);
      let cov = 0;
      for (let i = 0; i < raw.length; i++) {
        const v = Math.max(0, Math.min(1, 1 - raw[i]));
        fg[i] = v;
        if (v > 0.35) cov++;
      }
      if (cov < raw.length * 0.008) return null;
      sw = bg.width; sh = bg.height;
    } else if (cat) {
      const raw = cat.getAsUint8Array();
      fg = new Float32Array(raw.length);
      let cov = 0;
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] > 0) { fg[i] = 1; cov++; }
      }
      if (cov < raw.length * 0.008) return null;
      sw = cat.width; sh = cat.height;
    }
    if (!fg) return null;
    let out = resampleFloat(fg, sw, sh, 256, 256);
    if (opts.edgeRefine !== false) {
      out = refineMaskEdges(out, getPixels(sourceCanvas), 256, 256, 2, 26);
    }
    return out;
  } finally {
    masks.forEach((m) => m.close?.());
    cat?.close?.();
  }
}

// Smart horizon + color + optional AI Depth sky detector (instant, no extra download).
export function segmentSky(sourceCanvas, depthData = null, opts = {}) {
  const N = 65536, px = getPixels(sourceCanvas);
  const hasDepth = !!(depthData && depthData.length === N && opts.useDepth !== false);
  const d2 = (i, j) => {
    const a = i * 4, b = j * 4;
    const dr = px[a] - px[b], dg = px[a + 1] - px[b + 1], db = px[a + 2] - px[b + 2];
    return dr * dr + dg * dg + db * db;
  };
  const near = (i, fn) => {
    const x = i & 255, y = i >> 8;
    if (x > 0) fn(i - 1);
    if (x < 255) fn(i + 1);
    if (y > 0) fn(i - 256);
    if (y < 255) fn(i + 256);
  };
  const isSkyPx = (i) => {
    const y = (i >> 8) / 255;
    if (y > 0.78) return false;
    const p = i * 4, R = px[p], G = px[p + 1], B = px[p + 2];
    const max = Math.max(R, G, B), min = Math.min(R, G, B), sat = max - min, l = (R + G + B) / 3;
    if (hasDepth && depthData[i] > 0.36) return false; // reject foreground pillars, people & trees
    const blueSky = B >= R + 6 && B >= G - 14 && l > 62;
    const overcast = l > 158 && sat < 52;
    const sunset = R > B + 18 && R > 115 && G > 60 && y < 0.58; // warm golden-hour skies
    return blueSky || overcast || sunset;
  };
  // Seed across the top 4 rows (captures clouds/poles splitting the very top edge)
  const seen = new Uint8Array(N), hit = new Uint8Array(N), queue = new Int32Array(N);
  let qt = 0;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 256; x += 2) {
      const s = y * 256 + x;
      if (!seen[s] && isSkyPx(s)) { seen[s] = 1; hit[s] = 1; queue[qt++] = s; }
    }
  }
  const tol2 = hasDepth ? 900 : 576;
  for (let k = 0; k < qt; k++) {
    const cur = queue[k];
    near(cur, (j) => {
      if (seen[j] || !isSkyPx(j)) return;
      const dDepth = hasDepth ? Math.abs(depthData[j] - depthData[cur]) : 0;
      if (d2(j, cur) < tol2 && dDepth < 0.14) {
        seen[j] = 1; hit[j] = 1; queue[qt++] = j;
      }
    });
  }
  let out = Float32Array.from(hit);
  if (hasDepth) {
    // Softly attenuate distant hazy mountain ridges slightly closer than true sky
    for (let i = 0; i < N; i++) {
      if (out[i] > 0) {
        const df = 1 - Math.max(0, Math.min(1, (depthData[i] - 0.16) / 0.2));
        out[i] *= df;
      }
    }
  }
  if (opts.edgeRefine !== false) {
    out = refineMaskEdges(out, px, 256, 256, 2, 22);
  }
  return out;
}

export async function estimateDepth(sourceCanvas, onStatus, opts = {}) {
  const want = opts.device === "wasm" ? "wasm" : "webgpu";
  if (!depthPipe || depthDev !== want) {
    const { pipeline } = await withTimeout(import(TF_MOD), 25000, "AI Depth script timed out");
    const order = want === "wasm" ? ["wasm"] : ["webgpu", "wasm"];
    let lastErr;
    for (const device of order) {
      try {
        onStatus?.(`Loading AI Depth (${device.toUpperCase()}) once (~25 MB)…`);
        depthPipe = await withTimeout(pipeline("depth-estimation", DEPTH_MODEL, { dtype: "q8", device }), 90000, "AI Depth model timed out");
        depthDev = device;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!depthPipe) throw lastErr || new Error("Failed to load AI Depth");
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
  let norm = resampleFloat(raw, sw, sh, 256, 256);
  if (opts.edgeRefine !== false) {
    norm = refineMaskEdges(norm, getPixels(sourceCanvas), 256, 256, 2, 20);
  }
  const bytes = new Uint8ClampedArray(65536);
  for (let i = 0; i < 65536; i++) bytes[i] = Math.round(Math.max(0, Math.min(1, norm[i])) * 255);
  return { norm, bytes };
}

// Smart histogram + tone + gentle white-balance auto-enhance (instant, offline).
export function analyzeAutoEnhance(sourceCanvas) {
  const px = getPixels(sourceCanvas), N = 65536;
  const hist = new Uint32Array(256);
  let sr = 0, sg = 0, sb = 0, satSum = 0;
  for (let i = 0; i < N * 4; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const l = Math.min(255, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b));
    hist[l]++;
    sr += r; sg += g; sb += b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    satSum += mx > 0 ? (mx - mn) / mx : 0;
  }
  const pct = (p) => {
    let acc = 0, target = N * p;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i / 255; }
    return 1;
  };
  const p05 = pct(0.05), p50 = pct(0.5), p95 = pct(0.95);
  const meanSat = satSum / N;
  const e = Math.round(Math.max(-35, Math.min(40, (0.48 - p50) * 95)));
  const h = p95 > 0.88 ? Math.round(-Math.min(45, (p95 - 0.84) * 260)) : 0;
  const d = p05 < 0.08 && p50 < 0.45 ? Math.round(Math.min(45, (0.45 - p50) * 110)) : 0;
  const c = p95 - p05 < 0.62 ? 16 : 8;
  const u = Math.round(Math.max(5, Math.min(28, (0.34 - meanSat) * 80)));
  // Subtle WB cast correction (capped gently so sunsets/neon stay natural)
  const ar = sr / N, ag = sg / N, ab = sb / N, avg = (ar + ag + ab) / 3 || 1;
  const t = Math.round(Math.max(-14, Math.min(14, ((ab - ar) / avg) * 28)));
  const n = Math.round(Math.max(-10, Math.min(10, ((ag - (ar + ab) / 2) / avg) * 22)));
  return { e, c, h, d, u, t, n };
}

// Compute tonal & color statistics for on-device Color Match (zero downloads, ~2ms).
function imageColorStats(canvas) {
  const px = getPixels(canvas), N = 65536;
  const hist = new Uint32Array(256);
  let midR = 0, midG = 0, midB = 0, midN = 0;
  let shR = 0, shG = 0, shB = 0, shN = 0;
  let hiR = 0, hiG = 0, hiB = 0, hiN = 0;
  let satSum = 0;
  for (let i = 0; i < N * 4; i += 4) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    hist[Math.min(255, Math.round(l * 255))]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    satSum += mx > 0.02 ? (mx - mn) / mx : 0;
    if (l > 0.06 && l < 0.36) { shR += r; shG += g; shB += b; shN++; }
    if (l > 0.16 && l < 0.86) { midR += r; midG += g; midB += b; midN++; }
    if (l > 0.64 && l < 0.96) { hiR += r; hiG += g; hiB += b; hiN++; }
  }
  const pct = (p) => {
    let acc = 0, target = N * p;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i / 255; }
    return 1;
  };
  const norm = (r, g, b, n) => {
    if (!n) return [1, 1, 1];
    const mr = r / n, mg = g / n, mb = b / n, avg = (mr + mg + mb) / 3 || 1;
    return [mr / avg, mg / avg, mb / avg];
  };
  return {
    p10: pct(0.1),
    p50: pct(0.5),
    p90: pct(0.9),
    sat: satSum / N,
    sh: norm(shR, shG, shB, shN),
    mid: norm(midR, midG, midB, midN),
    hi: norm(hiR, hiG, hiB, hiN),
  };
}

function rgbCastToWheel(dr, dg, db, maxSat = 38) {
  const mx = Math.max(dr, dg, db), mn = Math.min(dr, dg, db), d = mx - mn;
  if (d < 0.03) return [0, 0, 0];
  let h = mx === dr ? (dg - db) / d : mx === dg ? (db - dr) / d + 2 : (dr - dg) / d + 4;
  h = ((h * 60) % 360 + 360) % 360;
  return [Math.round(h), Math.round(Math.min(maxSat, d * 95)), 0];
}

export function analyzeColorMatch(srcCanvas, refCanvas) {
  const a = imageColorStats(srcCanvas);
  const b = imageColorStats(refCanvas);
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  const e = clamp((b.p50 - a.p50) * 110, -45, 45);
  const spreadA = Math.max(0.12, a.p90 - a.p10), spreadB = Math.max(0.12, b.p90 - b.p10);
  const c = clamp((spreadB / spreadA - 1) * 58, -40, 50);
  const h = clamp((b.p90 - a.p90) * 95, -55, 55);
  const d = clamp((b.p10 - a.p10) * 95, -55, 55);
  const t = clamp(((b.mid[0] - b.mid[2]) - (a.mid[0] - a.mid[2])) * 105, -60, 60);
  const n = clamp(((b.mid[1] - (b.mid[0] + b.mid[2]) / 2) - (a.mid[1] - (a.mid[0] + a.mid[2]) / 2)) * 90, -45, 45);
  const isMono = b.sat < 0.045;
  const s = isMono ? -100 : clamp((b.sat - a.sat) * 175, -75, 55);
  const shWheel = isMono ? [0, 0, 0] : rgbCastToWheel(b.sh[0] - a.sh[0], b.sh[1] - a.sh[1], b.sh[2] - a.sh[2], 36);
  const hiWheel = isMono ? [0, 0, 0] : rgbCastToWheel(b.hi[0] - a.hi[0], b.hi[1] - a.hi[1], b.hi[2] - a.hi[2], 34);
  return {
    e, c, h, d, t, n, s, u: isMono ? 0 : Math.max(0, Math.round(s * 0.25)),
    CG: { s: shWheel, m: [0, 0, 0], h: hiWheel, g: [0, 0, 0], bl: 50, ba: 0 },
  };
}
