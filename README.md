# MAYAGO

A free, open-source, mobile-first, non-destructive photo editor for **iPhone, Android, and desktop browsers**. Every photo is processed privately on your device — zero uploads, zero servers, zero dependencies.

**Live app:** [https://mayankhgags.github.io/mayago/](https://mayankhgags.github.io/mayago/)

## Install as an App
- **iPhone (Safari):** Open the live link → **Share → Add to Home Screen**.
- **Android (Chrome / Brave / Edge):** Open the live link → **⋮ → Install app** *(or Add to Home screen)*. Works offline with native haptic ticks and WebGPU acceleration where supported.

## Features
- **Light & Color:** Exposure, contrast, highlights, shadows, whites, blacks, midtones, warmth, tint, saturation, vibrance, **WB eyedropper**, highlight/shadow clipping warnings, RGB area histogram.
- **Looks, Presets & Color Match:** **45 Lightroom, Snapseed, Dazz Cam & FlashCam-style presets** with **live WebGL photo thumbnails** across 10 categories (`Essential`, `Snapseed`, `Dazz`, `Flash`, `Film`, `Cinema`, `Portrait`, `B&W`, `Moody`, `Travel`) + `Saved` looks, **Intensity (0–100%)** slider, **Share look (`#look=...`)** links, **JSON import/export**, smart histogram **Auto Enhance**, copy/paste settings, save versions, and **◎ Color match** to transfer the tonal mood & grading of any reference photo on-device.
- **Curves & Grading:** Point curves (RGB / R / G / B / Luminance), 7-hue Color Mixer with adjust-on-photo, 3-way + global Color Grading wheels.
- **Masking (up to 3 layers):** Separate layer cards with Add / Subtract / Intersect combining, **interactive on-photo Linear & Radial handles**, **Brush with Erase** + live size/softness preview ring, Color, Brightness, **AI Person** (MediaPipe Selfie Segmenter), **AI Subject** (MediaPipe DeepLab-v3), and depth- & horizon-aware **Sky** with joint bilateral edge refinement.
- **On-device AI & Effects:** Optional **AI Depth** (Depth Anything V2 Small, WebGPU → WASM) with tap-to-focus bokeh, **`⚙ AI Settings`** (Edge refine, Depth fusion, GPU/CPU & WebGPU/WASM toggles, Free AI memory), **Retrolux**, **Drama**, **Motion Blur + Angle**, **G7X Flash**, grain, vignette, sharpen, clarity, texture, dehaze, glow, creative filters, frames (including **EXIF Gallery Frame**), double exposure, and spot heal.
- **Crop & Geometry:** Aspect ratios, rotate, flip, straighten, **Vertical/Horizontal perspective** correction with pixel-accurate touch mapping.
- **Workflow & Export:** Before/After split curtain, press-and-hold compare, undo/redo, **IndexedDB autosave** with up to **6 recent drafts**, zero-dependency **EXIF reader**, **Watermark / Signature** overlay, and **JPEG / PNG / WebP** export up to 2560 px with custom filenames.

## Project Structure
- `index.html` — App shell & PWA metadata
- `style.css` — Mobile-first darkroom UI & desktop split layout
- `app.js` — WebGL shader pipeline, masking, gestures, drafts, export
- `ai.js` — Lazy-loaded on-device AI segmentation, depth, sky, auto-enhance & color match
- `sw.js` — Network-first Service Worker for instant updates + offline use
- `manifest.webmanifest`, `icon-180.png`, `icon-512.jpg` — PWA manifest & icons

## Limitations
- Optional **AI Person**, **AI Subject**, and **AI Depth** models download from CDN on first use (never precached in `sw.js`).
- No RAW editing tools. Exports up to 2560 px on the long edge.

Not affiliated with Adobe. MIT License — Copyright (c) 2026 MAYANKH GOGOI.
