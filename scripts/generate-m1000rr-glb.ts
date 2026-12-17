import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// ============================================================================
// Minimal Node PNG Encoder + OffscreenCanvas Shim for Three.js GLTFExporter
// ============================================================================
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const len = data.length;
  const out = Buffer.allocUnsafe(12 + len);
  out.writeUInt32BE(len, 0);
  out.write(type, 4, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  const crc = crc32(out.subarray(4, 8 + len));
  out.writeUInt32BE(crc, 8 + len);
  return out;
}

function encodeRgbaToPng(width: number, height: number, rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // filter type None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), dst + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function installNodeGlbShims(): void {
  if (typeof (globalThis as Record<string, unknown>).ImageData === 'undefined') {
    (globalThis as Record<string, unknown>).ImageData = class NodeImageData {
      data: Uint8ClampedArray;
      width: number;
      height: number;
      constructor(data: Uint8ClampedArray, width: number, height: number) {
        this.data = data;
        this.width = width;
        this.height = height;
      }
    };
  }
  if (typeof (globalThis as Record<string, unknown>).OffscreenCanvas === 'undefined') {
    (globalThis as Record<string, unknown>).OffscreenCanvas = class NodeOffscreenCanvas {
      width: number;
      height: number;
      private flipY = false;
      private pixels: Uint8ClampedArray | null = null;

      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }

      getContext() {
        return {
          translate: (_x: number, y: number) => {
            if (y > 0) this.flipY = true;
          },
          scale: (_sx: number, sy: number) => {
            if (sy < 0) this.flipY = true;
          },
          putImageData: (imgData: { data: Uint8ClampedArray; width: number; height: number }) => {
            this.width = imgData.width;
            this.height = imgData.height;
            if (!this.flipY) {
              this.pixels = imgData.data;
            } else {
              const out = new Uint8ClampedArray(imgData.data.length);
              const row = imgData.width * 4;
              for (let y = 0; y < imgData.height; y += 1) {
                const srcRow = (imgData.height - 1 - y) * row;
                out.set(imgData.data.subarray(srcRow, srcRow + row), y * row);
              }
              this.pixels = out;
            }
          },
        };
      }

      async convertToBlob(): Promise<Blob> {
        const rgba = this.pixels ?? new Uint8ClampedArray(this.width * this.height * 4);
        const png = encodeRgbaToPng(this.width, this.height, rgba);
        return new Blob([new Uint8Array(png)], { type: 'image/png' });
      }
    };
  }
  if (typeof (globalThis as Record<string, unknown>).FileReader === 'undefined') {
    (globalThis as Record<string, unknown>).FileReader = class NodeFileReader {
      result: ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      readAsArrayBuffer(blob: Blob): void {
        blob.arrayBuffer().then((buf) => {
          this.result = buf;
          this.onloadend?.();
        });
      }
    };
  }
}

// ============================================================================
// Pure-TS 2D Rasterizer for Crisp Embedded M Motorsport Livery PNGs
// ============================================================================
class PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;

  constructor(width: number, height: number, fill: [number, number, number, number] = [18, 21, 27, 255]) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      const o = i * 4;
      this.data[o] = fill[0];
      this.data[o + 1] = fill[1];
      this.data[o + 2] = fill[2];
      this.data[o + 3] = fill[3];
    }
  }

  setPx(x: number, y: number, r: number, g: number, b: number, a = 255): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const o = (y * this.width + x) * 4;
    if (a >= 255) {
      this.data[o] = r;
      this.data[o + 1] = g;
      this.data[o + 2] = b;
      this.data[o + 3] = 255;
    } else if (a > 0) {
      const t = a / 255;
      const inv = 1 - t;
      this.data[o] = Math.round(this.data[o] * inv + r * t);
      this.data[o + 1] = Math.round(this.data[o + 1] * inv + g * t);
      this.data[o + 2] = Math.round(this.data[o + 2] * inv + b * t);
    }
  }

  fillCarbonWeave(baseRgb: [number, number, number] = [19, 22, 28]): void {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const tx = Math.floor(x / 4);
        const ty = Math.floor(y / 4);
        const cell = (tx + ty) & 3;
        const lum = cell === 0 ? 11 : cell === 1 ? 5 : cell === 2 ? -3 : -8;
        this.setPx(
          x,
          y,
          Math.max(0, Math.min(255, baseRgb[0] + lum)),
          Math.max(0, Math.min(255, baseRgb[1] + lum)),
          Math.max(0, Math.min(255, baseRgb[2] + lum + 1)),
        );
      }
    }
  }

  fillRect(x0: number, y0: number, w: number, h: number, rgb: [number, number, number]): void {
    const sx = Math.max(0, Math.floor(x0));
    const sy = Math.max(0, Math.floor(y0));
    const ex = Math.min(this.width - 1, Math.ceil(x0 + w));
    const ey = Math.min(this.height - 1, Math.ceil(y0 + h));
    for (let y = sy; y <= ey; y += 1) {
      for (let x = sx; x <= ex; x += 1) {
        this.setPx(x, y, rgb[0], rgb[1], rgb[2]);
      }
    }
  }

  fillPolygon(pts: [number, number][], rgb: [number, number, number]): void {
    let minX = this.width;
    let maxX = 0;
    let minY = this.height;
    let maxY = 0;
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const sx = Math.max(0, Math.floor(minX));
    const ex = Math.min(this.width - 1, Math.ceil(maxX));
    const sy = Math.max(0, Math.floor(minY));
    const ey = Math.min(this.height - 1, Math.ceil(maxY));

    for (let y = sy; y <= ey; y += 1) {
      const py = y + 0.5;
      for (let x = sx; x <= ex; x += 1) {
        const px = x + 0.5;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
          const [xi, yi] = pts[i];
          const [xj, yj] = pts[j];
          const intersect =
            yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
          if (intersect) inside = !inside;
        }
        if (inside) this.setPx(x, y, rgb[0], rgb[1], rgb[2]);
      }
    }
  }

  drawThickSegment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    thickness: number,
    rgb: [number, number, number],
  ): void {
    const r = thickness * 0.5;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(x0, x1) + r + 1));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(y0, y1) + r + 1));
    const vx = x1 - x0;
    const vy = y1 - y0;
    const lenSq = vx * vx + vy * vy + 1e-8;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / lenSq));
        const dx = x - (x0 + t * vx);
        const dy = y - (y0 + t * vy);
        const d = Math.hypot(dx, dy);
        if (d <= r - 0.5) {
          this.setPx(x, y, rgb[0], rgb[1], rgb[2]);
        } else if (d < r + 0.5) {
          this.setPx(x, y, rgb[0], rgb[1], rgb[2], Math.round((r + 0.5 - d) * 255));
        }
      }
    }
  }

  drawDiagonalRibbon(
    pts: [number, number][],
    colors: [number, number, number][],
    stripeWidth: number,
  ): void {
    for (let i = 0; i < colors.length; i += 1) {
      const off = (i - (colors.length - 1) * 0.5) * stripeWidth * 0.96;
      for (let p = 0; p < pts.length - 1; p += 1) {
        this.drawThickSegment(
          pts[p][0] + off,
          pts[p][1],
          pts[p + 1][0] + off,
          pts[p + 1][1],
          stripeWidth,
          colors[i],
        );
      }
    }
  }

  drawMLogo(ox: number, oy: number, scale: number): void {
    const tr = (pts: [number, number][]): [number, number][] =>
      pts.map(([x, y]) => [ox + x * scale, oy + y * scale]);

    const sCols: [number, number, number][] = [
      [0, 158, 224],
      [18, 52, 138],
      [225, 29, 36],
    ];
    for (let i = 0; i < 3; i += 1) {
      const sx = i * 24;
      this.fillPolygon(
        tr([
          [sx, 48],
          [sx + 22, 0],
          [sx + 40, 0],
          [sx + 18, 48],
        ]),
        sCols[i],
      );
    }

    this.fillPolygon(
      tr([
        [64, 48],
        [86, 0],
        [108, 0],
        [106, 26],
        [126, 0],
        [148, 0],
        [142, 48],
        [124, 48],
        [128, 19],
        [106, 48],
        [94, 48],
        [96, 19],
        [82, 48],
      ]),
      [246, 248, 252],
    );
  }

  toDataTexture(aniso = 4, srgb = true): THREE.DataTexture {
    const tex = new THREE.DataTexture(
      new Uint8Array(this.data),
      this.width,
      this.height,
      THREE.RGBAFormat,
    );
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    return tex;
  }
}

function buildEmbeddedTextures() {
  const M_LBLUE: [number, number, number] = [0, 158, 224];
  const M_DBLUE: [number, number, number] = [16, 46, 122];
  const M_RED: [number, number, number] = [225, 29, 36];
  const M_WHITE: [number, number, number] = [245, 248, 252];

  // 1. 3K Carbon Weave (256x256, repeating)
  const carbonBuf = new PixelBuffer(256, 256);
  carbonBuf.fillCarbonWeave([26, 30, 38]);
  const carbonTex = carbonBuf.toDataTexture();
  carbonTex.wrapS = THREE.RepeatWrapping;
  carbonTex.wrapT = THREE.RepeatWrapping;
  carbonTex.repeat.set(4, 4);

  const makeTankTex = (frontOnLeft: boolean) => {
    const buf = new PixelBuffer(1024, 512);
    buf.fillCarbonWeave([20, 23, 30]);
    const xStart = frontOnLeft ? 944 : 80;
    const xMid = frontOnLeft ? 544 : 480;
    const xEnd = frontOnLeft ? 64 : 960;
    buf.drawDiagonalRibbon(
      [
        [xStart, 420],
        [xMid, 210],
        [xEnd, 75],
      ],
      [M_RED, M_DBLUE, M_LBLUE, M_WHITE],
      48,
    );
    buf.fillPolygon(
      frontOnLeft
        ? [
            [1024, 345],
            [444, 295],
            [0, 390],
            [0, 512],
            [1024, 512],
          ]
        : [
            [0, 345],
            [580, 295],
            [1024, 390],
            [1024, 512],
            [0, 512],
          ],
      [13, 15, 20],
    );
    // Upright forward-reading ///M logo on both left and right sides
    buf.drawMLogo(330, 205, 2.05);
    return buf.toDataTexture();
  };
  const tankTexLeft = makeTankTex(true);
  const tankTexRight = makeTankTex(false);

  const makeFairingTex = (frontOnLeft: boolean) => {
    const buf = new PixelBuffer(1024, 512);
    buf.fillCarbonWeave([18, 21, 27]);
    buf.drawDiagonalRibbon(
      frontOnLeft
        ? [
            [949, 430],
            [514, 215],
            [44, 75],
          ]
        : [
            [75, 430],
            [510, 215],
            [980, 75],
          ],
      [M_WHITE, M_LBLUE, M_DBLUE, M_RED],
      44,
    );
    for (let g = 0; g < 4; g += 1) {
      const gx = frontOnLeft ? 734 - g * 46 : 290 + g * 46;
      const gy = 250 + g * 28;
      const dx1 = frontOnLeft ? 22 : -22;
      const dx2 = frontOnLeft ? -18 : 18;
      buf.drawThickSegment(gx + dx1, gy + 48, gx + dx2, gy - 44, 16, [7, 9, 12]);
    }
    return buf.toDataTexture();
  };
  const fairingTexLeft = makeFairingTex(true);
  const fairingTexRight = makeFairingTex(false);

  const makeBellyTex = (frontOnLeft: boolean) => {
    const buf = new PixelBuffer(1024, 256);
    buf.fillCarbonWeave([17, 20, 26]);
    buf.drawDiagonalRibbon(
      frontOnLeft
        ? [
            [964, 235],
            [544, 125],
            [64, 22],
          ]
        : [
            [60, 235],
            [480, 125],
            [960, 22],
          ],
      [M_LBLUE, M_WHITE, M_RED, M_DBLUE],
      36,
    );
    return buf.toDataTexture();
  };
  const bellyTexLeft = makeBellyTex(true);
  const bellyTexRight = makeBellyTex(false);

  const makeTailTex = (frontOnLeft: boolean) => {
    const buf = new PixelBuffer(512, 256);
    buf.fillCarbonWeave([19, 22, 29]);
    buf.drawDiagonalRibbon(
      frontOnLeft
        ? [
            [472, 225],
            [242, 100],
            [27, 24],
          ]
        : [
            [40, 225],
            [270, 100],
            [485, 24],
          ],
      [M_WHITE, M_LBLUE, M_RED, M_DBLUE],
      28,
    );
    return buf.toDataTexture();
  };
  const tailTexLeft = makeTailTex(true);
  const tailTexRight = makeTailTex(false);

  const makeFenderTex = (frontOnLeft: boolean) => {
    const buf = new PixelBuffer(512, 256);
    buf.fillCarbonWeave([18, 21, 28]);
    buf.drawDiagonalRibbon(
      frontOnLeft
        ? [
            [477, 220],
            [262, 110],
            [32, 25],
          ]
        : [
            [35, 220],
            [250, 110],
            [480, 25],
          ],
      [M_RED, M_WHITE, M_LBLUE, M_DBLUE],
      34,
    );
    return buf.toDataTexture();
  };
  const fenderTexLeft = makeFenderTex(true);
  const fenderTexRight = makeFenderTex(false);

  // 7. Nose Fairing M Stripes (512x512)
  const noseBuf = new PixelBuffer(512, 512);
  noseBuf.fillCarbonWeave([19, 22, 29]);
  noseBuf.drawDiagonalRibbon(
    [
      [40, 440],
      [260, 220],
      [475, 50],
    ],
    [M_WHITE, M_LBLUE, M_DBLUE, M_RED],
    44,
  );
  const noseTex = noseBuf.toDataTexture();

  // 8. BMW Roundel Emblem (256x256)
  const rBuf = new PixelBuffer(256, 256, [12, 15, 20, 255]);
  for (let y = 0; y < 256; y += 1) {
    for (let x = 0; x < 256; x += 1) {
      const dx = x - 128;
      const dy = y - 128;
      const r = Math.hypot(dx, dy);
      if (r > 124) {
        rBuf.setPx(x, y, 22, 25, 32);
      } else if (r > 114) {
        rBuf.setPx(x, y, 218, 224, 232);
      } else if (r > 82) {
        rBuf.setPx(x, y, 14, 17, 22);
      } else if (r > 76) {
        rBuf.setPx(x, y, 175, 184, 198);
      } else {
        const isBlue = (dx < 0 && dy < 0) || (dx >= 0 && dy >= 0);
        if (isBlue) rBuf.setPx(x, y, 11, 120, 207);
        else rBuf.setPx(x, y, 246, 249, 252);
      }
    }
  }
  const roundelTex = rBuf.toDataTexture();

  // 9. Hypersport Tire Tread (512x256, horizontal tiling along tire circumference)
  const tireBuf = new PixelBuffer(512, 256, [24, 26, 31, 255]);
  tireBuf.fillRect(0, 0, 512, 48, [18, 20, 24]);
  tireBuf.fillRect(0, 208, 512, 48, [18, 20, 24]);
  const stepX = 512 / 18;
  for (let i = -1; i <= 19; i += 1) {
    const x0 = i * stepX;
    tireBuf.drawThickSegment(x0, 122, x0 + stepX * 0.56, 70, 5.5, [9, 11, 13]);
    tireBuf.drawThickSegment(x0 + stepX * 0.45, 134, x0 + stepX * 1.02, 186, 5.5, [9, 11, 13]);
  }
  const tireTex = tireBuf.toDataTexture();
  tireTex.wrapS = THREE.RepeatWrapping;

  return {
    carbonTex,
    tankTexLeft,
    tankTexRight,
    fairingTexLeft,
    fairingTexRight,
    bellyTexLeft,
    bellyTexRight,
    tailTexLeft,
    tailTexRight,
    fenderTexLeft,
    fenderTexRight,
    noseTex,
    roundelTex,
    tireTex,
  };
}

// ============================================================================
// Smooth Parametric Geometry Builders (Zero Blocky Rectangles!)
// ============================================================================

/**
 * Generates a smooth, Catmull-Rom interpolated 3D lofted surface from cross-section stations.
 * Each station is a 2D/3D closed or open ring of points of identical point count.
 * Smooth normals and clean cylindrical/longitudinal UVs are automatically generated.
 */
function buildCatmullLoftGeometry(
  stations: THREE.Vector3[][],
  longitudinalSteps = 28,
  closedCrossSection = true,
  capEnds = true,
  flipWinding = false,
): THREE.BufferGeometry {
  const numStations = stations.length;
  const ringPts = stations[0].length;
  const curves: THREE.CatmullRomCurve3[] = [];

  for (let r = 0; r < ringPts; r += 1) {
    const col: THREE.Vector3[] = [];
    for (let s = 0; s < numStations; s += 1) {
      col.push(stations[s][r]);
    }
    curves.push(new THREE.CatmullRomCurve3(col, false, 'centripetal', 0.5));
  }

  const cols = longitudinalSteps + 1;
  const ringCols = closedCrossSection ? ringPts + 1 : ringPts;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= longitudinalSteps; i += 1) {
    const u = i / longitudinalSteps;
    for (let j = 0; j < ringCols; j += 1) {
      const rIdx = j % ringPts;
      const p = curves[rIdx].getPoint(u);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, j / (ringCols - 1));
    }
  }

  for (let i = 0; i < longitudinalSteps; i += 1) {
    for (let j = 0; j < ringCols - 1; j += 1) {
      const a = i * ringCols + j;
      const b = (i + 1) * ringCols + j;
      const c = (i + 1) * ringCols + (j + 1);
      const d = i * ringCols + (j + 1);
      if (flipWinding) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  if (capEnds && closedCrossSection) {
    // Cap u=0
    const startCenter = new THREE.Vector3();
    for (let j = 0; j < ringPts; j += 1) {
      startCenter.add(curves[j].getPoint(0));
    }
    startCenter.divideScalar(ringPts);
    const scIdx = positions.length / 3;
    positions.push(startCenter.x, startCenter.y, startCenter.z);
    uvs.push(0, 0.5);
    for (let j = 0; j < ringPts; j += 1) {
      const n1 = j;
      const n2 = (j + 1) % ringPts;
      if (flipWinding) indices.push(scIdx, n1, n2);
      else indices.push(scIdx, n2, n1);
    }

    // Cap u=1
    const endCenter = new THREE.Vector3();
    for (let j = 0; j < ringPts; j += 1) {
      endCenter.add(curves[j].getPoint(1));
    }
    endCenter.divideScalar(ringPts);
    const ecIdx = positions.length / 3;
    positions.push(endCenter.x, endCenter.y, endCenter.z);
    uvs.push(1, 0.5);
    const lastRow = longitudinalSteps * ringCols;
    for (let j = 0; j < ringPts; j += 1) {
      const n1 = lastRow + j;
      const n2 = lastRow + ((j + 1) % ringPts);
      if (flipWinding) indices.push(ecIdx, n2, n1);
      else indices.push(ecIdx, n1, n2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Mirrors a BufferGeometry across X=0 and flips triangle winding so outward normals are preserved. */
function mirrorGeometryX(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.clone();
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    pos.setX(i, -pos.getX(i));
  }
  const idx = g.getIndex();
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/**
 * Re-maps BufferGeometry UVs planar from side YZ profile for crisp decal stripe alignment.
 * Remember GLTF PNGs have v=0 at TOP (max Y) and v=1 at BOTTOM (min Y).
 * viewerSide=+1 (+X left side of bike): front (+Z) is viewer-left (u=0), rear (-Z) is viewer-right (u=1).
 * viewerSide=-1 (-X right side of bike): rear (-Z) is viewer-left (u=0), front (+Z) is viewer-right (u=1).
 */
function projectSidePlanarUVs(
  geo: THREE.BufferGeometry,
  zMin: number,
  zMax: number,
  yMin: number,
  yMax: number,
  viewerSide: 1 | -1 = 1,
): void {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const dz = Math.max(1e-5, zMax - zMin);
  const dy = Math.max(1e-5, yMax - yMin);
  for (let i = 0; i < pos.count; i += 1) {
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const zNorm = Math.max(0, Math.min(1, (pz - zMin) / dz));
    const yNorm = Math.max(0, Math.min(1, (py - yMin) / dy));
    uv[i * 2] = viewerSide > 0 ? 1 - zNorm : zNorm;
    uv[i * 2 + 1] = 1 - yNorm;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function makeRoundedLoop(
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  segments = 16,
  pinchTop = 1.0,
  pinchBottom = 1.0,
  kneeScoop = 0.0,
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    let xScale = sa >= 0 ? rx * (1 - (1 - pinchTop) * sa) : rx * (1 - (1 - pinchBottom) * (-sa));
    if (kneeScoop > 0 && sa < 0.2 && sa > -0.6) {
      xScale *= 1 - kneeScoop * Math.cos(((sa + 0.2) / 0.4) * (Math.PI * 0.5));
    }
    pts.push(new THREE.Vector3(cx + ca * xScale, cy + sa * ry, cz));
  }
  return pts;
}

// ============================================================================
// Assemble the Complete Sculpted BMW M 1000 RR M Competition Hierarchy
// ============================================================================
function buildM1000RRScene(): THREE.Group {
  const tex = buildEmbeddedTextures();

  const root = new THREE.Group();
  root.name = 'M1000RR_Root';

  const chassis = new THREE.Group();
  chassis.name = 'Chassis';
  root.add(chassis);

  // Materials (named cleanly for runtime material binding & reflections)
  const matCarbon = new THREE.MeshStandardMaterial({
    name: 'Mat_Carbon',
    color: 0xffffff,
    map: tex.carbonTex,
    roughness: 0.24,
    metalness: 0.22,
  });
  const matTankLiveryLeft = new THREE.MeshStandardMaterial({
    name: 'Mat_TankLiveryLeft',
    color: 0xffffff,
    map: tex.tankTexLeft,
    roughness: 0.16,
    metalness: 0.16,
  });
  const matTankLiveryRight = new THREE.MeshStandardMaterial({
    name: 'Mat_TankLiveryRight',
    color: 0xffffff,
    map: tex.tankTexRight,
    roughness: 0.16,
    metalness: 0.16,
  });
  const matFairingLiveryLeft = new THREE.MeshStandardMaterial({
    name: 'Mat_FairingLiveryLeft',
    color: 0xffffff,
    map: tex.fairingTexLeft,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matFairingLiveryRight = new THREE.MeshStandardMaterial({
    name: 'Mat_FairingLiveryRight',
    color: 0xffffff,
    map: tex.fairingTexRight,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matBellyLiveryLeft = new THREE.MeshStandardMaterial({
    name: 'Mat_BellyLiveryLeft',
    color: 0xffffff,
    map: tex.bellyTexLeft,
    roughness: 0.2,
    metalness: 0.16,
  });
  const matBellyLiveryRight = new THREE.MeshStandardMaterial({
    name: 'Mat_BellyLiveryRight',
    color: 0xffffff,
    map: tex.bellyTexRight,
    roughness: 0.2,
    metalness: 0.16,
  });
  const matTailLiveryLeft = new THREE.MeshStandardMaterial({
    name: 'Mat_TailLiveryLeft',
    color: 0xffffff,
    map: tex.tailTexLeft,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matTailLiveryRight = new THREE.MeshStandardMaterial({
    name: 'Mat_TailLiveryRight',
    color: 0xffffff,
    map: tex.tailTexRight,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matFenderLiveryLeft = new THREE.MeshStandardMaterial({
    name: 'Mat_FenderLiveryLeft',
    color: 0xffffff,
    map: tex.fenderTexLeft,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matFenderLiveryRight = new THREE.MeshStandardMaterial({
    name: 'Mat_FenderLiveryRight',
    color: 0xffffff,
    map: tex.fenderTexRight,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matNoseLivery = new THREE.MeshStandardMaterial({
    name: 'Mat_NoseLivery',
    color: 0xffffff,
    map: tex.noseTex,
    roughness: 0.18,
    metalness: 0.18,
  });
  const matCastFrame = new THREE.MeshStandardMaterial({
    name: 'Mat_CastFrame',
    color: 0x191d24,
    roughness: 0.34,
    metalness: 0.78,
  });
  const matEngine = new THREE.MeshStandardMaterial({
    name: 'Mat_Engine',
    color: 0x262a33,
    roughness: 0.44,
    metalness: 0.72,
  });
  const matClutchBronze = new THREE.MeshStandardMaterial({
    name: 'Mat_ClutchBronze',
    color: 0x423a32,
    roughness: 0.34,
    metalness: 0.78,
  });
  const matTitaniumExhaust = new THREE.MeshStandardMaterial({
    name: 'Mat_TitaniumExhaust',
    color: 0xc2b29b,
    roughness: 0.25,
    metalness: 0.88,
  });
  const matSilverBillet = new THREE.MeshStandardMaterial({
    name: 'Mat_SilverBillet',
    color: 0xd0d7e2,
    roughness: 0.18,
    metalness: 0.92,
  });
  const matGoldFork = new THREE.MeshStandardMaterial({
    name: 'Mat_GoldFork',
    color: 0xd9a83b,
    roughness: 0.18,
    metalness: 0.9,
  });
  const matBlueCaliper = new THREE.MeshStandardMaterial({
    name: 'Mat_BlueCaliper',
    color: 0x0b5ed7,
    roughness: 0.24,
    metalness: 0.82,
  });
  const matBrakeDisc = new THREE.MeshStandardMaterial({
    name: 'Mat_BrakeDisc',
    color: 0xc8cfd8,
    roughness: 0.22,
    metalness: 0.92,
  });
  const matRimCarbon = new THREE.MeshStandardMaterial({
    name: 'Mat_RimCarbon',
    color: 0x14171d,
    roughness: 0.2,
    metalness: 0.36,
  });
  const matTire = new THREE.MeshStandardMaterial({
    name: 'Mat_TireTread',
    color: 0xffffff,
    map: tex.tireTex,
    roughness: 0.84,
    metalness: 0.04,
  });
  const matAlcantara = new THREE.MeshStandardMaterial({
    name: 'Mat_Alcantara',
    color: 0x15171c,
    roughness: 0.88,
    metalness: 0.04,
  });
  const matWindscreen = new THREE.MeshStandardMaterial({
    name: 'Mat_Windscreen',
    color: 0xcad8e6,
    roughness: 0.06,
    metalness: 0.12,
    transparent: true,
    opacity: 0.32,
  });
  const matHeadlight = new THREE.MeshStandardMaterial({
    name: 'Mat_Headlight',
    color: 0x1c222c,
    emissive: 0xdbeafe,
    emissiveIntensity: 0.45,
    roughness: 0.1,
    metalness: 0.82,
  });
  const matDRL = new THREE.MeshStandardMaterial({
    name: 'Mat_DRL',
    color: 0xf8fafc,
    emissive: 0xf0f9ff,
    emissiveIntensity: 2.2,
    roughness: 0.12,
  });
  const matStopLamp = new THREE.MeshStandardMaterial({
    name: 'Mat_StopLamp',
    color: 0x6b0d0d,
    emissive: 0xff1818,
    emissiveIntensity: 0.72,
    roughness: 0.15,
  });
  const matLeftBlinker = new THREE.MeshStandardMaterial({
    name: 'Mat_LeftBlinker',
    color: 0x3b2608,
    emissive: 0xff9800,
    emissiveIntensity: 0.0,
    roughness: 0.18,
  });
  const matRightBlinker = new THREE.MeshStandardMaterial({
    name: 'Mat_RightBlinker',
    color: 0x3b2608,
    emissive: 0xff9800,
    emissiveIntensity: 0.0,
    roughness: 0.18,
  });
  const matMirrorGlass = new THREE.MeshStandardMaterial({
    name: 'Mat_MirrorGlass',
    color: 0xd9e8f5,
    roughness: 0.05,
    metalness: 0.94,
  });
  const matRoundel = new THREE.MeshStandardMaterial({
    name: 'Mat_Roundel',
    color: 0xffffff,
    map: tex.roundelTex,
    roughness: 0.16,
    metalness: 0.32,
  });
  const matMBlue = new THREE.MeshStandardMaterial({ name: 'Mat_MBlue', color: 0x009ee0, roughness: 0.2 });
  const matMDarkBlue = new THREE.MeshStandardMaterial({ name: 'Mat_MDarkBlue', color: 0x102e7a, roughness: 0.2 });
  const matMRed = new THREE.MeshStandardMaterial({ name: 'Mat_MRed', color: 0xe11d24, roughness: 0.2 });

  const wheelbase = 1.457;
  const frontZ = wheelbase * 0.5; // +0.7285
  const rearZ = -wheelbase * 0.5; // -0.7285
  const frontWheelR = 0.305;
  const rearWheelR = 0.322;

  // ========================================================================
  // 1. Cast-Aluminum Twin-Spar Perimeter Bridge Frame & Tubular Subframe
  // ========================================================================
  const frameGroup = new THREE.Group();
  frameGroup.name = 'CastFrame';
  chassis.add(frameGroup);

  // Outer perimeter spar silhouette in YZ plane (Extrude along X with bevel)
  const sparShape = new THREE.Shape();
  sparShape.moveTo(0.47, 0.92); // steering head top
  sparShape.quadraticCurveTo(0.32, 0.88, 0.08, 0.77);
  sparShape.quadraticCurveTo(-0.08, 0.70, -0.175, 0.54);
  sparShape.lineTo(-0.18, 0.38); // swingarm pivot bottom
  sparShape.lineTo(-0.115, 0.38);
  sparShape.quadraticCurveTo(-0.08, 0.57, 0.08, 0.67);
  sparShape.quadraticCurveTo(0.28, 0.77, 0.43, 0.82);
  sparShape.closePath();

  // Lightening pocket window inside main spar (true BMW twin-spar frame truss cutout!)
  const sparHole = new THREE.Path();
  sparHole.moveTo(0.34, 0.855);
  sparHole.lineTo(0.14, 0.76);
  sparHole.lineTo(0.14, 0.715);
  sparHole.lineTo(0.34, 0.805);
  sparHole.closePath();
  sparShape.holes.push(sparHole);

  const sparGeo = new THREE.ExtrudeGeometry(sparShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 20,
  });
  // Map Shape(x -> Z, y -> Y), Extrude depth along +X
  sparGeo.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const spar = new THREE.Mesh(sparGeo, matCastFrame);
    // Curve slightly outward in front to clear tank airbox, pinch at swingarm pivot
    spar.position.set(side * 0.165, 0, 0);
    spar.rotation.y = side * 0.06;
    frameGroup.add(spar);

    // CNC Silver Swingarm Pivot Boss Collar
    const pivotBoss = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.048, 20),
      matSilverBillet,
    );
    pivotBoss.rotation.z = Math.PI / 2;
    pivotBoss.position.set(side * 0.168, 0.41, -0.18);
    frameGroup.add(pivotBoss);
  }

  // Sculpted Steering Head Collar & Cross-Bridge Gusset
  const headTube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.21, 20), matCastFrame);
  headTube.position.set(0, 0.88, 0.468);
  headTube.rotation.x = -0.415;
  frameGroup.add(headTube);

  // Open Tubular Aluminum Rear Subframe Truss (4 angled struts per side!)
  const subframeGroup = new THREE.Group();
  subframeGroup.name = 'Subframe';
  chassis.add(subframeGroup);

  const addStrut = (p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, mat: THREE.Material) => {
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 12), mat);
    cyl.position.copy(p0).addScaledVector(dir, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    subframeGroup.add(cyl);
  };

  for (const s of [-1, 1]) {
    const pTopFront = new THREE.Vector3(s * 0.145, 0.72, -0.14);
    const pBotFront = new THREE.Vector3(s * 0.155, 0.53, -0.16);
    const pMidUpper = new THREE.Vector3(s * 0.115, 0.81, -0.47);
    const pMidLower = new THREE.Vector3(s * 0.125, 0.75, -0.48);
    const pRearTip = new THREE.Vector3(s * 0.088, 0.94, -0.89);

    addStrut(pTopFront, pMidUpper, 0.015, 0.014, matCastFrame);
    addStrut(pMidUpper, pRearTip, 0.014, 0.011, matCastFrame);
    addStrut(pBotFront, pMidLower, 0.014, 0.012, matCastFrame);
    addStrut(pMidLower, pRearTip, 0.012, 0.010, matCastFrame);
    // Internal triangular cross-brace
    addStrut(pBotFront, pMidUpper, 0.010, 0.010, matCastFrame);
  }

  // CNC Silver Sculpted Rearsets & Footpegs
  const rearsetGroup = new THREE.Group();
  rearsetGroup.name = 'Rearsets';
  chassis.add(rearsetGroup);

  const rearsetShape = new THREE.Shape();
  rearsetShape.moveTo(-0.14, 0.50);
  rearsetShape.quadraticCurveTo(-0.19, 0.44, -0.26, 0.40);
  rearsetShape.lineTo(-0.30, 0.42);
  rearsetShape.quadraticCurveTo(-0.23, 0.48, -0.17, 0.54);
  rearsetShape.closePath();
  const rearsetGeo = new THREE.ExtrudeGeometry(rearsetShape, {
    depth: 0.010,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  rearsetGeo.rotateY(-Math.PI / 2);

  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(rearsetGeo, matSilverBillet);
    plate.position.set(s * 0.178, 0, 0);
    rearsetGroup.add(plate);

    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.088, 12), matSilverBillet);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(s * 0.222, 0.41, -0.27);
    rearsetGroup.add(peg);

    // Pillion passenger footpeg hanger loop
    const pTop = new THREE.Vector3(s * 0.125, 0.77, -0.45);
    const pPeg = new THREE.Vector3(s * 0.195, 0.59, -0.56);
    const pBack = new THREE.Vector3(s * 0.115, 0.80, -0.57);
    const addHanger = (a: THREE.Vector3, b: THREE.Vector3) => {
      const d = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, d.length(), 10), matCastFrame);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      rearsetGroup.add(m);
    };
    addHanger(pTop, pPeg);
    addHanger(pBack, pPeg);

    const pFoldPeg = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.009, 0.068, 10), matSilverBillet);
    pFoldPeg.rotation.z = Math.PI / 2;
    pFoldPeg.position.set(s * 0.225, 0.59, -0.56);
    rearsetGroup.add(pFoldPeg);
  }

  // ========================================================================
  // 2. Sculpted 999cc ShiftCam Engine, Magnesium Covers & Curved Radiator
  // ========================================================================
  const engineGroup = new THREE.Group();
  engineGroup.name = 'Engine';
  chassis.add(engineGroup);

  const engineSideShape = new THREE.Shape();
  engineSideShape.moveTo(-0.12, 0.30);
  engineSideShape.lineTo(0.15, 0.30);
  engineSideShape.quadraticCurveTo(0.24, 0.38, 0.25, 0.56);
  engineSideShape.lineTo(0.19, 0.70);
  engineSideShape.lineTo(0.02, 0.68);
  engineSideShape.quadraticCurveTo(-0.14, 0.60, -0.14, 0.38);
  engineSideShape.closePath();

  const crankcaseGeo = new THREE.ExtrudeGeometry(engineSideShape, {
    depth: 0.29,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 16,
  });
  crankcaseGeo.rotateY(-Math.PI / 2);
  crankcaseGeo.translate(0.145, 0, 0);
  engineGroup.add(new THREE.Mesh(crankcaseGeo, matEngine));

  // Stepped Cylinder Head Cover
  const headCover = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 0.30, 16),
    matCastFrame,
  );
  headCover.rotation.z = Math.PI / 2;
  headCover.scale.set(0.75, 1, 1.35);
  headCover.position.set(0, 0.68, 0.14);
  engineGroup.add(headCover);

  // Sculpted Magnesium Clutch Cover (-X right) + Stator Cover (+X left) with flange bolts
  const clutchHousing = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.042),
        new THREE.Vector2(0.055, 0.042),
        new THREE.Vector2(0.075, 0.032),
        new THREE.Vector2(0.095, 0.032),
        new THREE.Vector2(0.105, 0.008),
        new THREE.Vector2(0.105, 0.0),
      ],
      28,
    ),
    matClutchBronze,
  );
  clutchHousing.rotation.z = Math.PI / 2;
  clutchHousing.position.set(-0.155, 0.42, 0.01);
  engineGroup.add(clutchHousing);

  for (let b = 0; b < 9; b += 1) {
    const ba = (b / 9) * Math.PI * 2;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.014, 6), matSilverBillet);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(-0.195, 0.42 + Math.sin(ba) * 0.088, 0.01 + Math.cos(ba) * 0.088);
    engineGroup.add(bolt);
  }

  const statorHousing = clutchHousing.clone();
  statorHousing.material = matEngine;
  statorHousing.rotation.z = -Math.PI / 2;
  statorHousing.scale.set(0.88, 0.85, 0.88);
  statorHousing.position.set(0.155, 0.43, 0.03);
  engineGroup.add(statorHousing);

  // Curved Upper Radiator & Lower Oil Cooler behind Front Wheel
  const radGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.25, 20, 1, true, -0.34, 0.68);
  const radiatorCore = new THREE.Mesh(radGeo, matCastFrame);
  radiatorCore.position.set(0, 0.51, -0.04);
  radiatorCore.rotation.x = 0.28;
  engineGroup.add(radiatorCore);

  // ========================================================================
  // 3. 4-into-2-into-1 Titanium Headers + Collector + Conical M Muffler (-X)
  // ========================================================================
  const exhaustGroup = new THREE.Group();
  exhaustGroup.name = 'TitaniumExhaust';
  chassis.add(exhaustGroup);

  for (const hx of [-0.102, -0.036, 0.036, 0.102]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx, 0.57, 0.24),
      new THREE.Vector3(hx * 0.92, 0.40, 0.31),
      new THREE.Vector3(hx * 0.82, 0.23, 0.21),
      new THREE.Vector3(hx * 0.45, 0.205, 0.03),
      new THREE.Vector3(-0.06, 0.215, -0.10),
    ]);
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.0185, 10, false), matTitaniumExhaust);
    exhaustGroup.add(pipe);
  }

  // Sculpted Underbelly Pre-Silencer Collector Chamber
  const collectorPts = [
    makeRoundedLoop(-0.04, 0.215, -0.06, 0.085, 0.042, 12),
    makeRoundedLoop(-0.06, 0.215, -0.16, 0.095, 0.048, 12),
    makeRoundedLoop(-0.11, 0.225, -0.25, 0.062, 0.040, 12),
  ];
  exhaustGroup.add(new THREE.Mesh(buildCatmullLoftGeometry(collectorPts, 12), matTitaniumExhaust));

  // Curved Link Pipe into Conical Hex-Oval Titanium M Muffler on Right Side (-X)
  const linkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.11, 0.225, -0.24),
    new THREE.Vector3(-0.16, 0.245, -0.29),
    new THREE.Vector3(-0.185, 0.285, -0.35),
  ]);
  exhaustGroup.add(new THREE.Mesh(new THREE.TubeGeometry(linkCurve, 12, 0.028, 12, false), matTitaniumExhaust));

  const mufflerStations = [
    makeRoundedLoop(-0.185, 0.285, -0.34, 0.036, 0.044, 16),
    makeRoundedLoop(-0.190, 0.320, -0.43, 0.048, 0.062, 16),
    makeRoundedLoop(-0.192, 0.352, -0.54, 0.050, 0.066, 16),
  ];
  exhaustGroup.add(new THREE.Mesh(buildCatmullLoftGeometry(mufflerStations, 16), matTitaniumExhaust));

  const carbonCapStations = [
    makeRoundedLoop(-0.192, 0.352, -0.54, 0.051, 0.067, 16),
    makeRoundedLoop(-0.193, 0.372, -0.60, 0.040, 0.052, 16),
  ];
  exhaustGroup.add(new THREE.Mesh(buildCatmullLoftGeometry(carbonCapStations, 10), matCarbon));

  // ========================================================================
  // 4. Multi-Station Sculpted Fuel Tank & Carbon Airbox Cover (UV-Mapped ///M)
  // ========================================================================
  const makeHalfLoop = (
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    steps = 12,
    pinchTop = 1.0,
    pinchBottom = 1.0,
    kneeScoop = 0.0,
  ): THREE.Vector3[] => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const a = -Math.PI * 0.5 + (i / steps) * Math.PI; // bottom x=0 -> outer +X -> top x=0
      const ca = Math.max(0, Math.cos(a));
      const sa = Math.sin(a);
      let xScale = sa >= 0 ? rx * (1 - (1 - pinchTop) * sa) : rx * (1 - (1 - pinchBottom) * (-sa));
      if (kneeScoop > 0 && sa < 0.2 && sa > -0.6) {
        xScale *= 1 - kneeScoop * Math.cos(((sa + 0.2) / 0.4) * (Math.PI * 0.5));
      }
      pts.push(new THREE.Vector3(ca * xScale, cy + sa * ry, cz));
    }
    return pts;
  };

  const tankHalfStations: THREE.Vector3[][] = [
    makeHalfLoop(0.835, -0.14, 0.105, 0.055, 14, 0.9, 0.8),
    makeHalfLoop(0.915, -0.02, 0.155, 0.105, 14, 0.78, 0.85, 0.22),
    makeHalfLoop(0.955, 0.10, 0.205, 0.135, 14, 0.72, 0.85, 0.18),
    makeHalfLoop(0.985, 0.23, 0.215, 0.138, 14, 0.74, 0.88, 0.08),
    makeHalfLoop(0.965, 0.36, 0.175, 0.105, 14, 0.82, 0.92),
    makeHalfLoop(0.935, 0.45, 0.115, 0.068, 14, 0.88, 0.95),
  ];
  const tankLeftGeo = buildCatmullLoftGeometry(tankHalfStations, 34, false, false);
  projectSidePlanarUVs(tankLeftGeo, -0.14, 0.45, 0.80, 1.12, 1);
  const tankRightGeo = mirrorGeometryX(tankLeftGeo);
  projectSidePlanarUVs(tankRightGeo, -0.14, 0.45, 0.80, 1.12, -1);

  const tankLeftMesh = new THREE.Mesh(tankLeftGeo, matTankLiveryLeft);
  tankLeftMesh.name = 'TankLeft';
  const tankRightMesh = new THREE.Mesh(tankRightGeo, matTankLiveryRight);
  tankRightMesh.name = 'TankRight';
  chassis.add(tankLeftMesh, tankRightMesh);

  // Center Carbon Airbox Spine Pad + CNC Billet Fuel Cap
  const airboxCurveStations = [
    makeRoundedLoop(0, 0.995, 0.14, 0.075, 0.016, 14),
    makeRoundedLoop(0, 1.072, 0.26, 0.095, 0.022, 14),
    makeRoundedLoop(0, 1.032, 0.38, 0.088, 0.020, 14),
    makeRoundedLoop(0, 0.968, 0.46, 0.062, 0.014, 14),
  ];
  const airboxMesh = new THREE.Mesh(buildCatmullLoftGeometry(airboxCurveStations, 16), matCarbon);
  airboxMesh.name = 'AirboxCarbon';
  chassis.add(airboxMesh);

  const fuelCapGroup = new THREE.Group();
  fuelCapGroup.name = 'FuelCap';
  fuelCapGroup.position.set(0, 1.076, 0.16);
  fuelCapGroup.rotation.x = -0.14;
  fuelCapGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.012, 24), matCastFrame));
  const capInner = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.016, 20), matSilverBillet);
  capInner.position.y = 0.002;
  fuelCapGroup.add(capInner);
  chassis.add(fuelCapGroup);

  // ========================================================================
  // 5. Curved Aerodynamic Side Fairings, Shark Gills & Tri-Color Belly Pan
  // ========================================================================
  const buildHalfFairing = (isRightMirror: boolean): THREE.Mesh => {
    const st: THREE.Vector3[][] = [
      [
        new THREE.Vector3(0.185, 0.82, 0.00),
        new THREE.Vector3(0.205, 0.72, -0.02),
        new THREE.Vector3(0.195, 0.58, 0.02),
        new THREE.Vector3(0.175, 0.50, 0.07),
        new THREE.Vector3(0.155, 0.62, 0.04),
      ],
      [
        new THREE.Vector3(0.200, 0.87, 0.22),
        new THREE.Vector3(0.238, 0.72, 0.20),
        new THREE.Vector3(0.225, 0.54, 0.22),
        new THREE.Vector3(0.192, 0.41, 0.24),
        new THREE.Vector3(0.168, 0.64, 0.22),
      ],
      [
        new THREE.Vector3(0.195, 0.90, 0.45),
        new THREE.Vector3(0.252, 0.74, 0.44),
        new THREE.Vector3(0.232, 0.54, 0.45),
        new THREE.Vector3(0.188, 0.34, 0.45),
        new THREE.Vector3(0.155, 0.64, 0.44),
      ],
      [
        new THREE.Vector3(0.165, 0.89, 0.66),
        new THREE.Vector3(0.225, 0.74, 0.65),
        new THREE.Vector3(0.205, 0.58, 0.63),
        new THREE.Vector3(0.158, 0.42, 0.58),
        new THREE.Vector3(0.130, 0.66, 0.62),
      ],
      [
        new THREE.Vector3(0.125, 0.87, 0.79),
        new THREE.Vector3(0.175, 0.76, 0.77),
        new THREE.Vector3(0.158, 0.64, 0.74),
        new THREE.Vector3(0.118, 0.54, 0.69),
        new THREE.Vector3(0.105, 0.72, 0.75),
      ],
    ];

    const geo = buildCatmullLoftGeometry(st, 28, true, true);
    const finalGeo = isRightMirror ? mirrorGeometryX(geo) : geo;
    if (isRightMirror) geo.dispose();
    projectSidePlanarUVs(finalGeo, 0.0, 0.78, 0.34, 0.90, isRightMirror ? -1 : 1);

    const mesh = new THREE.Mesh(
      finalGeo,
      isRightMirror ? matFairingLiveryRight : matFairingLiveryLeft,
    );
    mesh.name = isRightMirror ? 'FairingRight' : 'FairingLeft';
    return mesh;
  };

  chassis.add(buildHalfFairing(false));
  chassis.add(buildHalfFairing(true));

  // BMW Roundel Emblems mounted flush facing outward on sculpted upper cheek shoulders
  for (const s of [-1, 1]) {
    const rBez = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.005, 24), matSilverBillet);
    rBez.rotation.z = Math.PI / 2;
    rBez.rotation.y = s * -0.10;
    rBez.position.set(s * 0.240, 0.785, 0.48);
    const rFace = new THREE.Mesh(new THREE.CircleGeometry(0.026, 24), matRoundel);
    rFace.position.set(s * 0.244, 0.785, 0.48);
    rFace.rotation.y = s > 0 ? Math.PI / 2 - 0.10 : -Math.PI / 2 + 0.10;
    rFace.name = s > 0 ? 'RoundelLeft' : 'RoundelRight';
    chassis.add(rBez, rFace);
  }

  // Sculpted Boat-Keel Aerodynamic Belly Pan (split halves so stripes sweep symmetrically)
  const bellyHalfStations: THREE.Vector3[][] = [
    makeHalfLoop(0.245, -0.15, 0.135, 0.075, 10, 0.95, 0.7),
    makeHalfLoop(0.245, 0.08, 0.172, 0.105, 10, 1.0, 0.65),
    makeHalfLoop(0.295, 0.34, 0.168, 0.115, 10, 0.95, 0.62),
    makeHalfLoop(0.395, 0.52, 0.118, 0.088, 10, 0.9, 0.65),
  ];
  const bellyLeftGeo = buildCatmullLoftGeometry(bellyHalfStations, 24, false, false);
  projectSidePlanarUVs(bellyLeftGeo, -0.15, 0.52, 0.16, 0.46, 1);
  const bellyRightGeo = mirrorGeometryX(bellyLeftGeo);
  projectSidePlanarUVs(bellyRightGeo, -0.15, 0.52, 0.16, 0.46, -1);

  const bellyLeft = new THREE.Mesh(bellyLeftGeo, matBellyLiveryLeft);
  bellyLeft.name = 'BellyPanLeft';
  const bellyRight = new THREE.Mesh(bellyRightGeo, matBellyLiveryRight);
  bellyRight.name = 'BellyPanRight';
  chassis.add(bellyLeft, bellyRight);

  // ========================================================================
  // 6. Aggressive M1000RR Nose Fairing, Ram-Air Duct, DRL Brows, Windscreen & Swept Carbon Winglets
  // ========================================================================
  const noseGroup = new THREE.Group();
  noseGroup.name = 'NoseFairing';
  chassis.add(noseGroup);

  const noseShellStations: THREE.Vector3[][] = [
    // Rear base connecting fairing cheeks & windscreen cowl (z = +0.55)
    makeRoundedLoop(0, 0.90, 0.55, 0.215, 0.115, 24, 0.72, 1.0),
    // Mid nose cowl tapering over headlights (z = +0.72)
    makeRoundedLoop(0, 0.885, 0.72, 0.198, 0.105, 24, 0.68, 0.95),
    // Sharp forward brow above Ram-Air mouth (z = +0.86)
    makeRoundedLoop(0, 0.855, 0.86, 0.155, 0.082, 24, 0.65, 0.90),
    // Shark-nose tip bevel (z = +0.93)
    makeRoundedLoop(0, 0.835, 0.93, 0.082, 0.048, 24, 0.70, 0.85),
  ];
  const noseGeo = buildCatmullLoftGeometry(noseShellStations, 26, true, true);
  projectSidePlanarUVs(noseGeo, 0.55, 0.93, 0.75, 1.02);
  noseGroup.add(new THREE.Mesh(noseGeo, matNoseLivery));

  // Deep Central Vertical Carbon Ram-Air Intake Scoop
  const ramOuter = new THREE.Shape();
  ramOuter.moveTo(-0.048, -0.055);
  ramOuter.quadraticCurveTo(-0.062, 0.02, -0.042, 0.062);
  ramOuter.quadraticCurveTo(0, 0.072, 0.042, 0.062);
  ramOuter.quadraticCurveTo(0.062, 0.02, 0.048, -0.055);
  ramOuter.closePath();

  const ramInner = new THREE.Path();
  ramInner.moveTo(-0.034, -0.042);
  ramInner.quadraticCurveTo(-0.044, 0.015, -0.028, 0.048);
  ramInner.quadraticCurveTo(0, 0.055, 0.028, 0.048);
  ramInner.quadraticCurveTo(0.044, 0.015, 0.034, -0.042);
  ramInner.closePath();
  ramOuter.holes.push(ramInner);

  const ramDuctGeo = new THREE.ExtrudeGeometry(ramOuter, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  const ramDuct = new THREE.Mesh(ramDuctGeo, matCarbon);
  ramDuct.name = 'RamAirDuct';
  ramDuct.position.set(0, 0.828, 0.815);
  ramDuct.rotation.x = 0.24;
  noseGroup.add(ramDuct);

  const ramBack = new THREE.Mesh(new THREE.CircleGeometry(0.052, 16), matAlcantara);
  ramBack.position.set(0, 0.835, 0.845);
  noseGroup.add(ramBack);

  // Twin Recessed Projector Headlights + Sharp Inverted-L White LED DRL Brows
  const hlGroup = new THREE.Group();
  hlGroup.name = 'HeadlightLenses';
  chassis.add(hlGroup);

  const drlGroup = new THREE.Group();
  drlGroup.name = 'DrlBlades';
  chassis.add(drlGroup);

  for (const s of [-1, 1]) {
    const hlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.062, 0.805, 0.89),
      new THREE.Vector3(s * 0.115, 0.815, 0.865),
      new THREE.Vector3(s * 0.168, 0.832, 0.82),
    ]);
    hlGroup.add(new THREE.Mesh(new THREE.TubeGeometry(hlCurve, 12, 0.018, 10, false), matHeadlight));

    const drlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.058, 0.785, 0.90),
      new THREE.Vector3(s * 0.115, 0.794, 0.878),
      new THREE.Vector3(s * 0.175, 0.816, 0.832),
    ]);
    drlGroup.add(new THREE.Mesh(new THREE.TubeGeometry(drlCurve, 14, 0.006, 8, false), matDRL));
  }

  // Tall Curved Double-Bubble Clear Racing Windscreen
  const wsPts: THREE.Vector3[][] = [];
  const wsCols = 16;
  const wsRows = 12;
  for (let r = 0; r <= wsRows; r += 1) {
    const t = r / wsRows; // 0 = front nose base, 1 = tall rear bubble tip
    const zPos = 0.84 - t * 0.34;
    const yBase = 0.935 + Math.sin(t * Math.PI * 0.56) * 0.27;
    const halfW = 0.155 + Math.sin(t * Math.PI) * 0.025 - t * 0.025;
    const ring: THREE.Vector3[] = [];
    for (let c = 0; c <= wsCols; c += 1) {
      const u = (c / wsCols) * 2 - 1; // -1..1 across screen width
      const x = u * halfW;
      // Double-bubble arch profile across X
      const arch = (1 - u * u) * (0.048 + Math.sin(t * Math.PI) * 0.035);
      ring.push(new THREE.Vector3(x, yBase + arch, zPos));
    }
    wsPts.push(ring);
  }
  const wsGeo = buildCatmullLoftGeometry(wsPts, 16, false, false, true);
  // Make windscreen visible from both inside cockpit and outside
  matWindscreen.side = THREE.DoubleSide;
  const windscreen = new THREE.Mesh(wsGeo, matWindscreen);
  windscreen.name = 'Windscreen';
  chassis.add(windscreen);

  // ========================================================================
  // 7. Signature BMW M 1000 RR Curved Dual-Element Carbon Aero Winglets
  // ========================================================================
  const wingletsGroup = new THREE.Group();
  wingletsGroup.name = 'Winglets';
  chassis.add(wingletsGroup);

  const buildWingPlane = (
    spanOut: number,
    sweepBack: number,
    yBase: number,
    zLead: number,
    chord: number,
    isUpper: boolean,
  ): THREE.Mesh => {
    const stations: THREE.Vector3[][] = [];
    for (let k = 0; k <= 5; k += 1) {
      const t = k / 5;
      const x = 0.175 + t * spanOut;
      const z = zLead - t * sweepBack;
      const y = yBase + Math.pow(t, 1.7) * (isUpper ? 0.022 : 0.015);
      const c = chord * (1 - t * 0.28);
      const th = 0.008 * (1 - t * 0.25);
      stations.push([
        new THREE.Vector3(x, y + th * 0.3, z),
        new THREE.Vector3(x, y + th, z - c * 0.3),
        new THREE.Vector3(x, y + th * 0.2, z - c),
        new THREE.Vector3(x, y - th * 0.7, z - c * 0.35),
      ]);
    }
    return new THREE.Mesh(buildCatmullLoftGeometry(stations, 12, true, true), matCarbon);
  };

  for (const s of [-1, 1]) {
    const mainWing = buildWingPlane(0.165, 0.085, 0.768, 0.745, 0.145, false);
    const upperWing = buildWingPlane(0.145, 0.075, 0.795, 0.765, 0.105, true);

    // Sculpted upturned outer carbon wingtip endplate
    const epShape = new THREE.Shape();
    epShape.moveTo(0.55, 0.755);
    epShape.quadraticCurveTo(0.62, 0.745, 0.70, 0.765);
    epShape.lineTo(0.71, 0.815);
    epShape.quadraticCurveTo(0.64, 0.822, 0.56, 0.798);
    epShape.closePath();
    const epGeo = new THREE.ExtrudeGeometry(epShape, {
      depth: 0.010,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    epGeo.rotateY(-Math.PI / 2);

    const endplate = new THREE.Mesh(epGeo, matCarbon);
    endplate.position.set(0.342, 0, 0);
    endplate.rotation.z = -0.16;

    const sideWingGroup = new THREE.Group();
    sideWingGroup.add(mainWing, upperWing, endplate);
    if (s < 0) {
      sideWingGroup.children.forEach((ch) => {
        const mesh = ch as THREE.Mesh;
        mesh.geometry = mirrorGeometryX(mesh.geometry);
      });
    }
    wingletsGroup.add(sideWingGroup);
  }

  // ========================================================================
  // 8. Sleek Stalk Mirrors + Integrated Amber Front Turn Signals + Live Mirror Surfaces
  // ========================================================================
  for (const s of [-1, 1]) {
    const mGrp = new THREE.Group();
    mGrp.name = s > 0 ? 'MirrorsLeft' : 'MirrorsRight';
    chassis.add(mGrp);

    const stalkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.165, 0.96, 0.64),
      new THREE.Vector3(s * 0.225, 1.03, 0.61),
      new THREE.Vector3(s * 0.295, 1.085, 0.585),
    ]);
    mGrp.add(new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 12, 0.009, 8, false), matCastFrame));

    // Teardrop mirror pod
    const podStations = [
      makeRoundedLoop(s * 0.255, 1.085, 0.585, 0.018, 0.022, 14),
      makeRoundedLoop(s * 0.305, 1.092, 0.582, 0.022, 0.032, 14),
      makeRoundedLoop(s * 0.362, 1.090, 0.575, 0.012, 0.020, 14),
    ];
    const podMesh = new THREE.Mesh(buildCatmullLoftGeometry(podStations, 12), matCastFrame);
    mGrp.add(podMesh);

    const fBlink = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(s * 0.268, 1.090, 0.602),
          new THREE.Vector3(s * 0.312, 1.093, 0.603),
          new THREE.Vector3(s * 0.352, 1.091, 0.594),
        ]),
        8,
        0.0055,
        8,
        false,
      ),
      s > 0 ? matLeftBlinker : matRightBlinker,
    );
    fBlink.name = s > 0 ? 'FrontLeftBlinker' : 'FrontRightBlinker';
    mGrp.add(fBlink);

    // Flush rear-facing mirror glass plane
    const mGlassGeo = new THREE.PlaneGeometry(0.095, 0.044);
    const uvA = mGlassGeo.attributes.uv;
    for (let i = 0; i < uvA.count; i += 1) uvA.setX(i, 1 - uvA.getX(i));
    uvA.needsUpdate = true;
    const mGlass = new THREE.Mesh(mGlassGeo, matMirrorGlass);
    mGlass.name = s > 0 ? 'MirrorGlassLeft' : 'MirrorGlassRight';
    mGlass.position.set(s * 0.308, 1.092, 0.558);
    mGlass.rotation.y = Math.PI + s * -0.18;
    mGrp.add(mGlass);
  }

  // Angled 6.5" BMW M TFT Bezel Housing (screen mounted dynamically by builder)
  const tftHousingShape = new THREE.Shape();
  tftHousingShape.moveTo(-0.095, -0.048);
  tftHousingShape.lineTo(0.095, -0.048);
  tftHousingShape.quadraticCurveTo(0.104, 0, 0.095, 0.048);
  tftHousingShape.lineTo(-0.095, 0.048);
  tftHousingShape.quadraticCurveTo(-0.104, 0, -0.095, -0.048);
  const tftHousingGeo = new THREE.ExtrudeGeometry(tftHousingShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  tftHousingGeo.translate(0, 0, -0.009);
  const tftHousing = new THREE.Mesh(tftHousingGeo, matCastFrame);
  tftHousing.name = 'TftHousing';
  tftHousing.position.set(0, 1.005, 0.60);
  tftHousing.rotation.x = 0.56;
  chassis.add(tftHousing);

  // ========================================================================
  // 9. Ergonomic Stepped Alcantara Seat & Split V-Channeled M Tail Cowl
  // ========================================================================
  const seatStations = [
    makeRoundedLoop(0, 0.825, -0.13, 0.088, 0.025, 16),
    makeRoundedLoop(0, 0.805, -0.26, 0.138, 0.032, 16),
    makeRoundedLoop(0, 0.825, -0.39, 0.132, 0.036, 16),
    makeRoundedLoop(0, 0.875, -0.47, 0.095, 0.028, 16),
  ];
  const riderSeat = new THREE.Mesh(buildCatmullLoftGeometry(seatStations, 16), matAlcantara);
  riderSeat.name = 'RiderSeat';
  chassis.add(riderSeat);

  // Split V-Channeled M Tail Cowling (Center Carbon Spine + Flared Left/Right Aero Wings!)
  const tailSpineStations = [
    makeRoundedLoop(0, 0.855, -0.45, 0.092, 0.038, 16),
    makeRoundedLoop(0, 0.925, -0.66, 0.082, 0.044, 16),
    makeRoundedLoop(0, 0.975, -0.87, 0.055, 0.032, 16),
    makeRoundedLoop(0, 0.992, -0.96, 0.024, 0.016, 16),
  ];
  const tailSpine = new THREE.Mesh(buildCatmullLoftGeometry(tailSpineStations, 18), matCarbon);
  tailSpine.name = 'TailCowl';
  chassis.add(tailSpine);

  const pPadStations = [
    makeRoundedLoop(0, 0.925, -0.51, 0.082, 0.024, 14),
    makeRoundedLoop(0, 0.958, -0.64, 0.088, 0.026, 14),
    makeRoundedLoop(0, 0.975, -0.76, 0.068, 0.020, 14),
  ];
  const passSeat = new THREE.Mesh(buildCatmullLoftGeometry(pPadStations, 12), matAlcantara);
  passSeat.name = 'PassengerSeat';
  chassis.add(passSeat);

  for (const s of [-1, 1]) {
    // Swept aerodynamic tail wing with real open vent gap from center spine!
    const wingPts: THREE.Vector3[][] = [
      makeRoundedLoop(0.115, 0.845, -0.44, 0.022, 0.044, 14),
      makeRoundedLoop(0.132, 0.915, -0.66, 0.028, 0.052, 14),
      makeRoundedLoop(0.112, 0.968, -0.87, 0.022, 0.038, 14),
      makeRoundedLoop(0.082, 0.992, -0.97, 0.010, 0.016, 14),
    ];
    let twGeo = buildCatmullLoftGeometry(wingPts, 18, true, true);
    if (s < 0) {
      const mirrored = mirrorGeometryX(twGeo);
      twGeo.dispose();
      twGeo = mirrored;
    }
    projectSidePlanarUVs(twGeo, -0.97, -0.44, 0.80, 1.02, s > 0 ? 1 : -1);
    const twMesh = new THREE.Mesh(twGeo, s > 0 ? matTailLiveryLeft : matTailLiveryRight);
    twMesh.name = s > 0 ? 'TailWingLeft' : 'TailWingRight';
    chassis.add(twMesh);
  }

  // Tail-Tidy Stalk + Contoured Stop Lamp + Rear Clignotants
  const tailTidy = new THREE.Group();
  tailTidy.name = 'TailTidy';
  chassis.add(tailTidy);

  const tidyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.935, -0.91),
    new THREE.Vector3(0, 0.855, -0.97),
    new THREE.Vector3(0, 0.745, -1.03),
  ]);
  tailTidy.add(new THREE.Mesh(new THREE.TubeGeometry(tidyCurve, 10, 0.015, 8, false), matCastFrame));

  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.072, -0.048);
  plateShape.lineTo(0.072, -0.048);
  plateShape.lineTo(0.072, 0.048);
  plateShape.lineTo(-0.072, 0.048);
  plateShape.closePath();
  const plateMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(plateShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002 }),
    matCastFrame,
  );
  plateMesh.position.set(0, 0.72, -1.035);
  plateMesh.rotation.x = 0.48;
  tailTidy.add(plateMesh);

  // Curved LED Stop Lamp ("Feu de stop")
  const stopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.048, 0.965, -0.945),
    new THREE.Vector3(0, 0.972, -0.955),
    new THREE.Vector3(0.048, 0.965, -0.945),
  ]);
  const stopLampMesh = new THREE.Mesh(new THREE.TubeGeometry(stopCurve, 12, 0.011, 10, false), matStopLamp);
  stopLampMesh.name = 'StopLamp';
  chassis.add(stopLampMesh);

  // Rear Clignotants
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.045, 8), matCastFrame);
    stalk.rotation.z = Math.PI / 2;
    stalk.position.set(s * 0.078, 0.785, -1.005);
    tailTidy.add(stalk);

    const blinker = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.008, 0.022, 6, 10),
      s > 0 ? matLeftBlinker : matRightBlinker,
    );
    blinker.rotation.z = Math.PI / 2;
    blinker.position.set(s * 0.105, 0.785, -1.008);
    blinker.name = s > 0 ? 'RearLeftBlinker' : 'RearRightBlinker';
    chassis.add(blinker);
  }

  // ========================================================================
  // 10. Sculpted 7-Spoke Y-Split M Carbon Wheel Builder (Front & Rear)
  // ========================================================================
  const createMCarbonWheel = (outerR: number, tireW: number, dualDisc: boolean): THREE.Group => {
    const wg = new THREE.Group();
    const rimR = 0.216;
    const hw = tireW * 0.5;
    const rimHW = hw * 0.85;

    // 1. Hypersport Lathe Tire Profile
    const tirePts = [
      new THREE.Vector2(rimR - 0.006, -rimHW),
      new THREE.Vector2(rimR + (outerR - rimR) * 0.45, -hw * 0.96),
      new THREE.Vector2(rimR + (outerR - rimR) * 0.76, -hw),
      new THREE.Vector2(outerR - 0.018, -hw * 0.66),
      new THREE.Vector2(outerR - 0.004, -hw * 0.28),
      new THREE.Vector2(outerR, 0),
      new THREE.Vector2(outerR - 0.004, hw * 0.28),
      new THREE.Vector2(outerR - 0.018, hw * 0.66),
      new THREE.Vector2(rimR + (outerR - rimR) * 0.76, hw),
      new THREE.Vector2(rimR + (outerR - rimR) * 0.45, hw * 0.96),
      new THREE.Vector2(rimR - 0.006, rimHW),
    ];
    const tireGeo = new THREE.LatheGeometry(tirePts, 52);
    tireGeo.rotateZ(Math.PI / 2);
    wg.add(new THREE.Mesh(tireGeo, matTire));

    // 2. Stepped 3K M Carbon Rim Barrel
    const rimPts = [
      new THREE.Vector2(rimR - 0.022, -rimHW * 0.55),
      new THREE.Vector2(rimR - 0.014, -rimHW * 0.96),
      new THREE.Vector2(rimR + 0.004, -rimHW),
      new THREE.Vector2(rimR + 0.004, rimHW),
      new THREE.Vector2(rimR - 0.014, rimHW * 0.96),
      new THREE.Vector2(rimR - 0.022, rimHW * 0.55),
    ];
    const rimGeo = new THREE.LatheGeometry(rimPts, 48);
    rimGeo.rotateZ(Math.PI / 2);
    wg.add(new THREE.Mesh(rimGeo, matRimCarbon));

    // Signature M Motorsport Tri-Color Rim Pinstripes (3 curved arcs around outer lip!)
    const arcLen = Math.PI * 0.28;
    const stripeSpecs: [number, THREE.Material][] = [
      [0.2, matMBlue],
      [0.2 + arcLen + 0.04, matMDarkBlue],
      [0.2 + (arcLen + 0.04) * 2, matMRed],
    ];
    for (const side of [-1, 1]) {
      for (const [startA, mat] of stripeSpecs) {
        for (const offsetAng of [0, Math.PI]) {
          const stGeo = new THREE.TorusGeometry(rimR + 0.001, 0.0032, 8, 22, arcLen);
          const stMesh = new THREE.Mesh(stGeo, mat);
          stMesh.rotation.y = Math.PI / 2;
          stMesh.rotation.z = startA + offsetAng;
          stMesh.position.x = side * (rimHW * 0.95);
          wg.add(stMesh);
        }
      }
    }

    // 3. Forged Center Hub + Hollow Axle
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, tireW * 0.72, 24), matRimCarbon);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);

    const axleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, tireW * 0.76, 16), matSilverBillet);
    axleCap.rotation.z = Math.PI / 2;
    wg.add(axleCap);

    // 4. 7 Curved Y-Split Forged M Carbon Spoke Pairs (Zero flat sticks!)
    const rHub = 0.048;
    const rRim = rimR - 0.014;
    for (let i = 0; i < 7; i += 1) {
      const baseAng = (i / 7) * Math.PI * 2;
      for (const branch of [-1, 1]) {
        const spPivot = new THREE.Group();
        spPivot.rotation.x = baseAng;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, rHub, branch * 0.006),
          new THREE.Vector3(branch * 0.006, (rHub + rRim) * 0.45, branch * 0.022),
          new THREE.Vector3(branch * 0.012, rRim, branch * 0.044),
        ]);
        const spMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0085, 8, false), matRimCarbon);
        spMesh.scale.set(1.25, 1.0, 0.85);
        spPivot.add(spMesh);
        wg.add(spPivot);
      }
    }

    // 5. Perforated Floating Brake Disc(s) with Machined Carriers & 10 Floating Bobbins
    const discOuterR = dualDisc ? 0.160 : 0.112;
    const discInnerR = dualDisc ? 0.118 : 0.075;
    const rotorPts = [
      new THREE.Vector2(discInnerR, -0.0026),
      new THREE.Vector2(discOuterR, -0.0026),
      new THREE.Vector2(discOuterR, 0.0026),
      new THREE.Vector2(discInnerR, 0.0026),
    ];
    const rotorLatheGeo = new THREE.LatheGeometry(rotorPts, 36);
    rotorLatheGeo.rotateZ(Math.PI / 2);

    const carrierPts = [
      new THREE.Vector2(0.052, -0.003),
      new THREE.Vector2(discInnerR + 0.003, -0.003),
      new THREE.Vector2(discInnerR + 0.003, 0.003),
      new THREE.Vector2(0.052, 0.003),
    ];
    const carrierLatheGeo = new THREE.LatheGeometry(carrierPts, 24);
    carrierLatheGeo.rotateZ(Math.PI / 2);

    const addDisc = (xPos: number) => {
      const rMesh = new THREE.Mesh(rotorLatheGeo, matBrakeDisc);
      rMesh.position.x = xPos;
      const cMesh = new THREE.Mesh(carrierLatheGeo, matCastFrame);
      cMesh.position.x = xPos;
      wg.add(rMesh, cMesh);

      const bobCount = dualDisc ? 10 : 6;
      for (let b = 0; b < bobCount; b += 1) {
        const ba = (b / bobCount) * Math.PI * 2;
        const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.009, 10), matSilverBillet);
        bob.rotation.z = Math.PI / 2;
        bob.position.set(xPos, Math.sin(ba) * discInnerR, Math.cos(ba) * discInnerR);
        wg.add(bob);
      }
    };

    if (dualDisc) {
      addDisc(tireW * 0.44);
      addDisc(-tireW * 0.44);
    } else {
      addDisc(-tireW * 0.44); // Right (-X)
      // Rear Sprocket on Left (+X)
      const spkPts = [
        new THREE.Vector2(0.050, -0.004),
        new THREE.Vector2(0.118, -0.004),
        new THREE.Vector2(0.118, 0.004),
        new THREE.Vector2(0.050, 0.004),
      ];
      const spkGeo = new THREE.LatheGeometry(spkPts, 32);
      spkGeo.rotateZ(Math.PI / 2);
      const spkMesh = new THREE.Mesh(spkGeo, matSilverBillet);
      spkMesh.position.x = tireW * 0.44;
      wg.add(spkMesh);
    }

    return wg;
  };

  // ========================================================================
  // 11. Articulated Steering, Gold USD Forks, Front Fender + Fork Guards, Blue M Calipers & Front Wheel
  // ========================================================================
  const steering = new THREE.Group();
  steering.name = 'Steering';
  steering.position.set(0, 0.92, 0.456);
  root.add(steering);

  const forkAssembly = new THREE.Group();
  forkAssembly.name = 'ForkAssembly';
  forkAssembly.rotation.x = -0.415; // 23.8 deg rake -> axle at (0, 0.305, +0.7285)
  steering.add(forkAssembly);

  const axleLocalY = -0.672;
  const frontForks = new THREE.Group();
  frontForks.name = 'FrontForks';
  forkAssembly.add(frontForks);

  // Blue M Monobloc Caliper Shape
  const calShape = new THREE.Shape();
  calShape.moveTo(0, -0.048);
  calShape.quadraticCurveTo(0.055, -0.045, 0.060, 0.0);
  calShape.quadraticCurveTo(0.055, 0.045, 0, 0.048);
  calShape.lineTo(-0.015, 0.032);
  calShape.lineTo(-0.015, -0.032);
  calShape.closePath();
  const calGeo = new THREE.ExtrudeGeometry(calShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  calGeo.rotateY(-Math.PI / 2);

  for (const s of [-1, 1]) {
    const upperFork = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.025, 0.48, 18), matGoldFork);
    upperFork.position.set(s * 0.108, -0.18, 0);
    frontForks.add(upperFork);

    const lowerFork = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.36, 16), matCastFrame);
    lowerFork.position.set(s * 0.108, -0.49, 0);
    frontForks.add(lowerFork);

    const forkCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14), matGoldFork);
    forkCap.position.set(s * 0.108, 0.066, 0);
    frontForks.add(forkCap);

    const preload = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.016, 6), matBlueCaliper);
    preload.position.set(s * 0.108, 0.072, 0);
    frontForks.add(preload);

    // Radial Billet Caliper Mount + Blue M Monobloc 4-Piston Caliper straddling 320mm rotor
    const cal = new THREE.Mesh(calGeo, matBlueCaliper);
    cal.position.set(s * 0.056, axleLocalY + 0.068, -0.122);
    frontForks.add(cal);
  }

  // Sculpted Carbon Front Fender Hugging Tire + Integrated Tri-Color Fork Shields
  const fenderGroup = new THREE.Group();
  fenderGroup.name = 'FrontFender';
  forkAssembly.add(fenderGroup);

  const fendStations: THREE.Vector3[][] = [];
  for (let k = 0; k <= 8; k += 1) {
    const ang = -0.35 + (k / 8) * 1.45; // wrap smoothly from rear-top to front-tip over tire
    const r = frontWheelR + 0.018;
    const cy = axleLocalY + Math.cos(ang) * r;
    const cz = Math.sin(ang) * r;
    const w = 0.076 - (k / 8) * 0.014;
    const drop = 0.032;
    fendStations.push([
      new THREE.Vector3(-w, cy - Math.cos(ang) * drop, cz - Math.sin(ang) * drop),
      new THREE.Vector3(-w * 0.65, cy + Math.cos(ang) * 0.008, cz + Math.sin(ang) * 0.008),
      new THREE.Vector3(0, cy + Math.cos(ang) * 0.014, cz + Math.sin(ang) * 0.014),
      new THREE.Vector3(w * 0.65, cy + Math.cos(ang) * 0.008, cz + Math.sin(ang) * 0.008),
      new THREE.Vector3(w, cy - Math.cos(ang) * drop, cz - Math.sin(ang) * drop),
    ]);
  }
  const fenderArcGeo = buildCatmullLoftGeometry(fendStations, 20, false, false);
  matCarbon.side = THREE.DoubleSide;
  fenderGroup.add(new THREE.Mesh(fenderArcGeo, matCarbon));

  // Fork Guard Blades (M tri-color diagonal stripes covering lower fork sliders)
  const fgStations = [
    [
      new THREE.Vector3(0.080, axleLocalY + 0.06, -0.02),
      new THREE.Vector3(0.095, axleLocalY + 0.08, 0.045),
      new THREE.Vector3(0.080, axleLocalY + 0.11, 0.075),
    ],
    [
      new THREE.Vector3(0.078, axleLocalY + 0.25, -0.02),
      new THREE.Vector3(0.092, axleLocalY + 0.25, 0.045),
      new THREE.Vector3(0.078, axleLocalY + 0.26, 0.080),
    ],
  ];
  const fgLeftGeo = buildCatmullLoftGeometry(fgStations, 10, true, true);
  projectSidePlanarUVs(fgLeftGeo, -0.02, 0.08, axleLocalY + 0.06, axleLocalY + 0.26, 1);
  const fgRightGeo = mirrorGeometryX(fgLeftGeo);
  projectSidePlanarUVs(fgRightGeo, -0.02, 0.08, axleLocalY + 0.06, axleLocalY + 0.26, -1);
  fenderGroup.add(
    new THREE.Mesh(fgLeftGeo, matFenderLiveryLeft),
    new THREE.Mesh(fgRightGeo, matFenderLiveryRight),
  );

  // CNC Triple Clamps & Clip-On Handlebars (grips aligned at exact world (±0.254, 0.935, 0.435))
  const tcShape = new THREE.Shape();
  tcShape.moveTo(-0.135, -0.028);
  tcShape.quadraticCurveTo(0, 0.048, 0.135, -0.028);
  tcShape.quadraticCurveTo(0.125, -0.048, 0.090, -0.028);
  tcShape.quadraticCurveTo(0, -0.015, -0.090, -0.028);
  tcShape.quadraticCurveTo(-0.125, -0.048, -0.135, -0.028);
  const tcGeo = new THREE.ExtrudeGeometry(tcShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  tcGeo.rotateX(Math.PI / 2);

  const tripleClamps = new THREE.Group();
  tripleClamps.name = 'TripleClamps';
  tripleClamps.add(new THREE.Mesh(tcGeo, matCastFrame));
  tripleClamps.children[0].position.set(0, 0.044, 0.005);
  const stemNut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 16), matSilverBillet);
  stemNut.position.set(0, 0.056, 0.005);
  tripleClamps.add(stemNut);
  steering.add(tripleClamps);

  const clipOns = new THREE.Group();
  clipOns.name = 'ClipOnBars';
  steering.add(clipOns);

  for (const s of [-1, 1]) {
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.105, 0.028, 0.004),
      new THREE.Vector3(s * 0.185, 0.022, -0.008),
      new THREE.Vector3(s * 0.305, 0.006, -0.030),
    ]);
    clipOns.add(new THREE.Mesh(new THREE.TubeGeometry(barCurve, 10, 0.0115, 10, false), matCastFrame));

    // Exact grip centered at local (±0.254, +0.015, -0.021) => world (±0.254, 0.935, 0.435)!
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.124, 14), matAlcantara);
    grip.rotation.z = Math.PI / 2 - s * 0.12;
    grip.rotation.y = s * 0.16;
    grip.position.set(s * 0.254, 0.015, -0.021);
    clipOns.add(grip);

    // Sculpted Curved CNC Brake/Clutch Lever
    const levCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.195, 0.014, 0.018),
      new THREE.Vector3(s * 0.255, 0.010, 0.028),
      new THREE.Vector3(s * 0.305, 0.004, 0.012),
    ]);
    clipOns.add(new THREE.Mesh(new THREE.TubeGeometry(levCurve, 10, 0.0055, 8, false), matSilverBillet));
  }

  const fluidCup = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.016, 0.032, 16), matWindscreen);
  fluidCup.name = 'BrakeFluidCup';
  fluidCup.position.set(-0.175, 0.072, 0.016);
  clipOns.add(fluidCup);

  const frontWheel = createMCarbonWheel(frontWheelR, 0.126, true);
  frontWheel.name = 'FrontWheel';
  frontWheel.position.set(0, axleLocalY, 0);
  forkAssembly.add(frontWheel);

  // ========================================================================
  // 12. MotoGP Underslung Braced Swingarm, Gold DDC Shock, Chain & Rear Wheel
  // ========================================================================
  const swingarm = new THREE.Group();
  swingarm.name = 'Swingarm';
  swingarm.position.set(0, 0.41, -0.18);
  root.add(swingarm);

  // Sculpted Underslung Trussed Swingarm Profile (main curved box beam + deep under-brace triangle)
  const swShape = new THREE.Shape();
  swShape.moveTo(0.02, 0.045);
  swShape.lineTo(-0.58, -0.055);
  swShape.lineTo(-0.58, -0.115);
  swShape.quadraticCurveTo(-0.34, -0.165, -0.14, -0.135);
  swShape.quadraticCurveTo(-0.04, -0.090, 0.02, -0.045);
  swShape.closePath();

  const swHole = new THREE.Path();
  swHole.moveTo(-0.10, -0.035);
  swHole.lineTo(-0.44, -0.068);
  swHole.quadraticCurveTo(-0.29, -0.122, -0.15, -0.105);
  swHole.closePath();
  swShape.holes.push(swHole);

  const swGeo = new THREE.ExtrudeGeometry(swShape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 16,
  });
  swGeo.rotateY(-Math.PI / 2);

  for (const s of [-1, 1]) {
    const swArm = new THREE.Mesh(swGeo, matCastFrame);
    swArm.name = 'SwingarmBeam';
    swArm.position.set(s * 0.158, 0, 0);
    swingarm.add(swArm);
  }

  // Gold DDC Rear Monoshock + Red Coil Spring
  const shockPivot = new THREE.Group();
  shockPivot.name = 'RearShock';
  shockPivot.position.set(0, 0.14, -0.09);
  shockPivot.rotation.x = 0.44;
  shockPivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 14), matGoldFork));
  // Helical shock spring
  const coilPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i += 1) {
    const t = i / 40;
    const a = t * Math.PI * 2 * 6;
    coilPts.push(new THREE.Vector3(Math.cos(a) * 0.034, -0.08 + t * 0.16, Math.sin(a) * 0.034));
  }
  shockPivot.add(
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 64, 0.0058, 8, false), matMRed),
  );
  swingarm.add(shockPivot);

  // Curved Carbon Rear Tire Hugger
  const rearHugger = new THREE.Mesh(
    new THREE.CylinderGeometry(rearWheelR + 0.020, rearWheelR + 0.020, 0.195, 22, 1, true, -0.75, 1.35),
    matCarbon,
  );
  rearHugger.name = 'RearHugger';
  rearHugger.rotation.z = Math.PI / 2;
  rearHugger.position.set(0, rearWheelR - 0.41, rearZ + 0.18);
  swingarm.add(rearHugger);

  // Curved O-Ring Drive Chain Loop (+X left)
  const chainCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.088, 0.04, -0.01),
      new THREE.Vector3(0.088, 0.025, -0.32),
      new THREE.Vector3(0.088, 0.025, -0.56),
      new THREE.Vector3(0.088, -0.09, -0.66),
      new THREE.Vector3(0.088, -0.195, -0.56),
      new THREE.Vector3(0.088, -0.12, -0.28),
      new THREE.Vector3(0.088, -0.04, -0.01),
    ],
    true,
  );
  const chainMesh = new THREE.Mesh(new THREE.TubeGeometry(chainCurve, 44, 0.008, 8, true), matSilverBillet);
  chainMesh.name = 'DriveChain';
  swingarm.add(chainMesh);

  // Rear Blue M Caliper (-X right, straddling 220mm rear rotor)
  const rearCal = new THREE.Mesh(calGeo, matBlueCaliper);
  rearCal.scale.setScalar(0.68);
  rearCal.position.set(-0.089, rearWheelR - 0.41 + 0.068, rearZ + 0.18 + 0.065);
  rearCal.name = 'RearCaliper';
  swingarm.add(rearCal);

  // Rear Wheel (200/55 ZR17)
  const rearWheel = createMCarbonWheel(rearWheelR, 0.202, false);
  rearWheel.name = 'RearWheel';
  rearWheel.position.set(0, rearWheelR - 0.41, rearZ + 0.18);
  swingarm.add(rearWheel);

  return root;
}

async function main(): Promise<void> {
  installNodeGlbShims();
  const root = buildM1000RRScene();
  const exporter = new GLTFExporter();

  let meshCount = 0;
  let triCount = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount += 1;
      const geo = obj.geometry;
      triCount += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    }
  });

  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err),
      { binary: true },
    );
  });

  const outPath = path.resolve(process.cwd(), 'public/models/m1000rr.glb');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(glbBuffer));

  const kb = (glbBuffer.byteLength / 1024).toFixed(1);
  console.log(`Generated ${outPath}: ${kb} KB, ${meshCount} meshes, ${Math.round(triCount)} triangles.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
