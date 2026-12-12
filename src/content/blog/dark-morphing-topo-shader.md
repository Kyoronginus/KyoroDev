---
title: "Building dark-mode MorphingTopo with WebGL fwidth() contours"
date: "2026-06-02"
summary: "How the animated topographic contour canvas from kyoronginus.com runs at constant 1.4px stroke width with zero Three.js overhead."
tags: ["WebGL", "GLSL", "Shaders"]
readTime: "4 min"
---

The background of both [kyoronginus.com](https://www.kyoronginus.com/) and `dev.kyoronginus.com` is a full-viewport WebGL fragment shader (`MorphingTopo`) that evaluates two octaves of 2D simplex noise and slices the heightfield into crisp contour bands.

## Constant-width lines with `fwidth()`

Naive contour thresholds produce jagged, uneven band widths wherever the noise gradient is flat versus steep. Using `OES_standard_derivatives` (`fwidth`), we measure how fast the scaled noise field changes across adjacent pixels and lock the contour edge to `1.4px`:

```glsl
float bands = 6.0;
float n_scaled = n * bands;
float fw = max(fwidth(n_scaled), 0.0001);
float edge = 1.4 * fw;
float line = 1.0 - step(edge, fract(n_scaled));
```

## Dark mode calibration

Inverting `#fafafa` / `#f2f2f2` straight to pure black and bright white makes the background fight foreground text. Keeping the dark ground at `#0f0f10` and contour lines at `#1b1b1e` preserves the same subtle visual texture while keeping text and sharp `1px` borders readable.


test
