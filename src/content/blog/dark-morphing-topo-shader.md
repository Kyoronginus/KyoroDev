---
title: "GLSLで色収差つきのうねる等高線を作ってみた"
date: "2026-12-13"
summary: "背景用のWebGLフラグメントシェーダ1枚だけで、うねる等高線と画面端のレンズっぽい色収差を作ってみたメモです。"
cover: "/assets/blog/dark-morphing-topo-shader-illustration-20261212-rect.png"
tags: ["GLSL", "WebGL", "Shaders"]
readTime: "5 min"
---

ポートフォリオサイトの背景用に、うねうね動く等高線シェーダを書いてみました。

もともとはイラスト用の白い個人サイトで使っていた背景をダークモード（`#0f0f10`）向けに持ってきたのですが、色を反転しただけだとのっぺりして少し寂しかったんですよね。そこで、**画面の端っこだけ少しレンズっぽく歪ませて、等高線に RGB の色収差（色ズレ）が出るように**してみました。

Three.js などの重いポストプロセスは使わず、画面いっぱいの四角形に生 WebGL のフラグメントシェーダを 1 枚貼っているだけです。

## やってみたこと

大まかにやっていることは 3 つです。

1. **うねる模様を作る**: 2 種類のスピードで流れる 2D Simplex Noise を足して、等高線っぽく 6 段で輪切りにしています。普通に `step()` だけで線を切ると場所によって太さがガタつくので、`fwidth()` と `smoothstep()` を使って、どこでも大体同じくらいの柔らかい線幅になるようにしました。
2. **端っこだけ歪ませる**: 画面の中央までぐにゃぐにゃさせると手前の文字が読みにくくなるので、`viewportEdgeMask()` で画面の四辺付近だけ効くマスクを作っています。さらにマウスの位置やスクロールの勢い（`u_pointer`、`u_scrollVel`）をちょっとだけ足して、動かしたときに縁が反応するようにしました。
3. **白いガラス縁を避けて色だけズラす**: 最初は画面の周りにガラス板みたいな縁取りハイライトを載せようとしたのですが、試してみると端が白っぽく濁ってカードみたいになり微妙だったのでやめました。代わりに R・G・B で UV 座標を少しずつズラして 3 回サンプリングし、**3色が重なる真ん中の芯（`sharedLine`）はモノクロのまま、ズレてはみ出た部分（`splitRgb`）だけほんのり色を残す**ようにしています。

これで、背景の暗さは `#0f0f10` のまま濁らせずに、端の線だけうっすら色が滲む感じに落ち着きました。

## GLSL ソースコード

実際に動かしているフラグメントシェーダのコード全文です。WebGL1 環境で動かしていて、`OES_standard_derivatives` 拡張（`fwidth`）が取れない端末では固定幅にフォールバックするようにしています。

```glsl
#extension GL_OES_standard_derivatives : enable
#define USE_DERIVATIVES 1
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dpr;
uniform vec2 u_pointer;
uniform float u_scroll;
uniform float u_scrollVel;

// Ashima's WebGL-noise
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
   -0.577350269189626,
    0.024390243902439
  );
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float topoField(vec2 p, float t) {
  float n = snoise(p + vec2(t, t * 0.5)) * 0.5 + 0.5;
  n += snoise(p * 2.0 - vec2(t * 0.2, t * 0.3)) * 0.25;
  return n;
}

float contourMask(float fieldVal, float bands) {
  float nScaled = fieldVal * bands;
  #ifdef USE_DERIVATIVES
  float fw = clamp(fwidth(nScaled), 0.008, 0.14);
  #else
  float fw = 0.032;
  #endif
  float band = abs(fract(nScaled - 0.5) - 0.5);
  float halfW = 0.68 * fw;
  return 1.0 - smoothstep(halfW * 0.35, halfW * 1.45, band);
}

float safePow(float x, float y) {
  return x > 0.0001 ? pow(x, y) : 0.0;
}

float viewportEdgeMask(vec2 pCss, vec2 halfSize, vec2 marginPx, float t, float scroll) {
  vec2 distFromEdge = max(halfSize - abs(pCss), vec2(0.0));
  float wave = sin(pCss.y * 0.0055 + t * 0.22 + scroll * 0.001) * 0.08
             + cos(pCss.x * 0.0048 - t * 0.18) * 0.08;
  vec2 span = marginPx * (1.0 + wave);
  vec2 m = vec2(
    smoothstep(span.x, 0.0, distFromEdge.x),
    smoothstep(span.y, 0.0, distFromEdge.y)
  );
  float combined = 1.0 - (1.0 - m.x) * (1.0 - m.y);
  return safePow(combined, 1.6);
}

void main() {
  float dpr = max(u_dpr, 1.0);
  vec2 res = max(u_resolution, vec2(1.0));
  float aspect = res.x / res.y;

  // ベースになる等高線の座標
  vec2 baseSt = gl_FragCoord.xy / res;
  baseSt.x *= aspect;
  baseSt *= 1.5;

  float tTopo = u_time * 0.011;
  float tEdge = u_time;

  vec2 halfSize = (0.5 * res) / dpr;
  vec2 pCss = (gl_FragCoord.xy - 0.5 * res) / dpr;
  vec2 marginPx = vec2(
    clamp(halfSize.x * 0.19, 44.0, 120.0),
    clamp(halfSize.y * 0.20, 44.0, 120.0)
  );

  float edgeT = viewportEdgeMask(pCss, halfSize, marginPx, tEdge, u_scroll);

  // 画面端の外側を向くベクトルを計算
  float eps = 4.0;
  float pR = viewportEdgeMask(pCss + vec2(eps, 0.0), halfSize, marginPx, tEdge, u_scroll);
  float pL = viewportEdgeMask(pCss - vec2(eps, 0.0), halfSize, marginPx, tEdge, u_scroll);
  float pT = viewportEdgeMask(pCss + vec2(0.0, eps), halfSize, marginPx, tEdge, u_scroll);
  float pB = viewportEdgeMask(pCss - vec2(0.0, eps), halfSize, marginPx, tEdge, u_scroll);

  vec2 slope = vec2(pR - pL, pT - pB);
  float slopeLen = length(slope);
  vec2 edgeDir = slopeLen > 0.0001 ? slope / slopeLen : vec2(0.0);

  // カーソルが近づいた側の端だけ少し色ズレを強める
  vec2 normPos = pCss / max(halfSize, vec2(1.0));
  float normLen = length(normPos);
  vec2 normDir = normLen > 0.0001 ? normPos / normLen : vec2(0.0);
  float ptrEdgeBoost = max(dot(normDir, u_pointer), 0.0);

  float scrollBoost = clamp(u_scrollVel, 0.0, 1.2);
  float refractAmt = (0.038 + 0.015 * scrollBoost) * edgeT;
  float disp = (0.0056 + 0.0028 * scrollBoost + 0.0018 * ptrEdgeBoost) * safePow(edgeT, 1.35);

  vec2 uvG = baseSt - edgeDir * refractAmt;
  vec2 uvR = baseSt - edgeDir * (refractAmt + disp);
  vec2 uvB = baseSt - edgeDir * (refractAmt - disp);

  float bands = 6.0;
  float lineR = contourMask(topoField(uvR, tTopo), bands);
  float lineG = contourMask(topoField(uvG, tTopo), bands);
  float lineB = contourMask(topoField(uvB, tTopo), bands);

  // 重なっているモノクロの芯と、ズレて色が出た部分を分ける
  float sharedLine = min(lineR, min(lineG, lineB));
  vec3 splitRgb = max(vec3(lineR, lineG, lineB) - sharedLine, 0.0);

  // #0f0f10 ベースに控えめな線と色収差を足す
  vec3 bgColor = vec3(0.059, 0.059, 0.063);
  vec3 baseLineDelta = vec3(0.054, 0.055, 0.062);

  vec3 color = bgColor;
  color += sharedLine * mix(baseLineDelta, vec3(0.068, 0.071, 0.080), edgeT);
  color += splitRgb * vec3(0.165, 0.155, 0.195) * smoothstep(0.10, 0.98, edgeT);

  gl_FragColor = vec4(color, 1.0);
}
```

## 使ってみての感想

Gemini Neonさまさますぎる

画面全体のコントラストはかなり落としているので、普段はただの静かな背景に見えるのですが、スクロールした瞬間や端っこをじっと見たときだけちょっと色ズレして動くのが気に入っています。

あとはタブがバックグラウンドに行ったときや、`prefers-reduced-motion` がオンのときはアニメーションを止めるようにしているので、バッテリー周りも一応大人しいはずです。また別の模様やエフェクトを思いついたら試してみようと思います。
