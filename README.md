# MAYAGO

A free, open-source, mobile-first, non-destructive photo editor for iPhone and desktop browsers. All photos are processed privately on your device.

## Features
- **Light & Color**: Exposure, contrast, highlights, shadows, whites, blacks, midtones, warmth, tint, saturation, vibrance, WB picker, clipping warnings, RGB histogram.
- **Curves & Grading**: Point curves (RGB/R/G/B/Luminance), color mixer (7 hues), 3-way + global color grading wheels.
- **Effects & Creative**: Grain, vignette, sharpen, clarity, texture, dehaze, glow, duotone, glitch, light leak, tilt blur, pixelate, frames, double exposure, spot heal.
- **Masking**: Up to 3 layered masks (Linear, Radial, Brush with **Erase**, Color, Brightness, Subject, Sky, and lazy-loaded **AI Person** segmentation).
- **AI Depth Blur**: Optional on-device depth estimation (`ai.js`) with tap-to-focus bokeh.
- **Crop & Geometry**: Aspect ratios, rotate, flip, straighten, plus **Vertical/Horizontal perspective** correction.
- **Workflow**: Before/After split curtain, press-and-hold compare, looks with intensity slider, undo/redo, **IndexedDB autosave**, JPEG export up to 2560 px.
- **Offline PWA**: Add to Home Screen on iPhone; cached via `sw.js`.

## Put it online (GitHub Pages)
1. Upload every file in this folder to a public GitHub repository.
2. **Settings → Pages → Deploy from a branch → `main` → `/(root)` → Save.**
3. Open the Pages link in Safari on your iPhone, then **Share → Add to Home Screen**.

## Limitations
- Optional **AI Person** and **AI Depth** models download from CDN on first use (never precached in `sw.js`).
- No RAW editing tools. Exports are JPEG, up to 2560 px on the long side.

Not affiliated with Adobe. MIT License — Copyright (c) 2026 MAYANKH GOGOI.
