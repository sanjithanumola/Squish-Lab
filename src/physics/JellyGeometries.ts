import * as THREE from 'three';
import { JellyShapeType } from '../types/squish';

export interface JellyGeometryTemplate {
  restPositions: Float32Array;
  indices: Uint16Array | Uint32Array;
  uvs: Float32Array;
  vertexCount: number;
  // Precomputed 3x3x3 FFD trilinear cage bindings (8 node indices + 8 weights per vertex)
  ffdNodeIndices: Uint8Array;
  ffdWeights: Float32Array;
  // Approximate bounding half-extents for collision radius calibration
  baseRadius: number;
}

const FFD_BOUND = 1.06;

/**
 * Precomputes trilinear interpolation bindings from each vertex's rest position
 * to the 27-node (3x3x3) local soft-body spring cage.
 */
function buildFfdBinding(restPositions: Float32Array): {
  ffdNodeIndices: Uint8Array;
  ffdWeights: Float32Array;
} {
  const vertexCount = restPositions.length / 3;
  const ffdNodeIndices = new Uint8Array(vertexCount * 8);
  const ffdWeights = new Float32Array(vertexCount * 8);

  for (let v = 0; v < vertexCount; v++) {
    const x = restPositions[v * 3];
    const y = restPositions[v * 3 + 1];
    const z = restPositions[v * 3 + 2];

    const gx = Math.min(1.9999, Math.max(0, ((x + FFD_BOUND) / (2 * FFD_BOUND)) * 2));
    const gy = Math.min(1.9999, Math.max(0, ((y + FFD_BOUND) / (2 * FFD_BOUND)) * 2));
    const gz = Math.min(1.9999, Math.max(0, ((z + FFD_BOUND) / (2 * FFD_BOUND)) * 2));

    const ix = gx < 1 ? 0 : 1;
    const iy = gy < 1 ? 0 : 1;
    const iz = gz < 1 ? 0 : 1;

    const fx = gx - ix;
    const fy = gy - iy;
    const fz = gz - iz;

    const wx0 = 1 - fx;
    const wy0 = 1 - fy;
    const wz0 = 1 - fz;

    const base = v * 8;
    let k = 0;
    for (let dz = 0; dz <= 1; dz++) {
      const wz = dz === 0 ? wz0 : fz;
      for (let dy = 0; dy <= 1; dy++) {
        const wy = dy === 0 ? wy0 : fy;
        for (let dx = 0; dx <= 1; dx++) {
          const wx = dx === 0 ? wx0 : fx;
          ffdNodeIndices[base + k] = ix + dx + (iy + dy) * 3 + (iz + dz) * 9;
          ffdWeights[base + k] = wx * wy * wz;
          k++;
        }
      }
    }
  }

  return { ffdNodeIndices, ffdWeights };
}

function finalizeGeometry(geo: THREE.BufferGeometry, baseRadius: number): JellyGeometryTemplate {
  geo.computeVertexNormals();
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const indexAttr = geo.index;

  const restPositions = new Float32Array(posAttr.array);
  const uvs = uvAttr ? new Float32Array(uvAttr.array) : new Float32Array((restPositions.length / 3) * 2);
  const indices = indexAttr
    ? indexAttr.array instanceof Uint32Array
      ? new Uint32Array(indexAttr.array)
      : new Uint16Array(indexAttr.array)
    : new Uint16Array(0);

  const { ffdNodeIndices, ffdWeights } = buildFfdBinding(restPositions);
  geo.dispose();

  return {
    restPositions,
    indices,
    uvs,
    vertexCount: restPositions.length / 3,
    ffdNodeIndices,
    ffdWeights,
    baseRadius,
  };
}

/**
 * Generates watertight, smoothly bevelled, plump sculpted jelly geometries
 * in two LOD tiers (high detail for <= 26 objects, medium detail for up to 100).
 */
function buildSculptedTemplate(shape: JellyShapeType, lowDetail: boolean): JellyGeometryTemplate {
  const segW = lowDetail ? 16 : 28;
  const segH = lowDetail ? 12 : 22;

  if (shape === 'ball') {
    const geo = new THREE.SphereGeometry(0.92, segW, segH);
    return finalizeGeometry(geo, 0.92);
  }

  if (shape === 'cube') {
    // Watertight plump Minkowski superellipsoid gummy cube (n = 5.2)
    const geo = new THREE.SphereGeometry(1, segW, segH);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const p = 5.2;
    const scale = 0.84;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const lp = Math.pow(
        Math.pow(Math.abs(x), p) + Math.pow(Math.abs(y), p) + Math.pow(Math.abs(z), p),
        1 / p,
      );
      const inv = lp > 1e-5 ? scale / lp : scale;
      pos.setXYZ(i, x * inv, y * inv, z * inv);
    }
    return finalizeGeometry(geo, 0.9);
  }

  if (shape === 'ring') {
    const radialSeg = lowDetail ? 12 : 20;
    const tubularSeg = lowDetail ? 24 : 42;
    const geo = new THREE.TorusGeometry(0.62, 0.31, radialSeg, tubularSeg);
    return finalizeGeometry(geo, 0.92);
  }

  if (shape === 'blob') {
    // Organic sculpted multi-lobed slime droplet
    const geo = new THREE.SphereGeometry(0.86, segW, segH);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const len = Math.hypot(x, y, z) || 1;
      const nx = x / len;
      const ny = y / len;
      const nz = z / len;

      const lobe1 = Math.sin(nx * 3.1 + 0.5) * Math.cos(nz * 2.8) * 0.12;
      const lobe2 = Math.cos(ny * 3.4 - nx * 2.0) * 0.08;
      const baseBulge = ny < 0 ? -ny * 0.16 : -ny * 0.05;
      const r = 0.84 + lobe1 + lobe2 + baseBulge;
      // Slightly wider squat droplet silhouette
      const squashY = ny < -0.35 ? 0.82 : 0.94;
      pos.setXYZ(i, nx * r * 1.06, ny * r * squashY, nz * r * 1.06);
    }
    return finalizeGeometry(geo, 0.92);
  }

  if (shape === 'star') {
    // Plump watertight 5-pointed Haribo-style gummy star
    const geo = new THREE.SphereGeometry(1, lowDetail ? 24 : 40, lowDetail ? 12 : 20);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);

      // Map star in XY plane, pillowy thickness along Z
      const angle = Math.atan2(y, x);
      const xyLen = Math.hypot(x, y);
      const starWave = 0.5 + 0.5 * Math.cos(5 * angle - Math.PI / 2);
      // Smooth rounded star peaks
      const radialFactor = 0.56 + 0.44 * Math.pow(starWave, 1.35);

      const outX = x * radialFactor;
      const outY = y * radialFactor;
      // Pillowy cushion thickness in Z
      const zSign = z >= 0 ? 1 : -1;
      const pillowZ = zSign * Math.pow(Math.abs(z), 0.72) * (0.42 + 0.12 * (1 - xyLen));

      pos.setXYZ(i, outX, outY, pillowZ);
    }
    return finalizeGeometry(geo, 0.9);
  }

  // 'pyramid' — Watertight plump rounded square-base gummy pyramid
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // 5 half-space planes defining a balanced square pyramid (4 sloped faces + flat base)
  const slope = 0.92;
  const invNorm = 1 / Math.hypot(slope, 0.46);
  const planes: [number, number, number, number][] = [
    [0, -1, 0, 0.72], // base
    [slope * invNorm, 0.46 * invNorm, 0, 0.52],
    [-slope * invNorm, 0.46 * invNorm, 0, 0.52],
    [0, 0.46 * invNorm, slope * invNorm, 0.52],
    [0, 0.46 * invNorm, -slope * invNorm, 0.52],
  ];
  const kSmooth = 7.5; // Smooth-max bevel radius factor
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i);
    const dy = pos.getY(i);
    const dz = pos.getZ(i);

    // Binary search ray distance along unit direction (dx, dy, dz) to smooth-max SDF = 0
    let lo = 0.1;
    let hi = 1.45;
    for (let iter = 0; iter < 11; iter++) {
      const mid = (lo + hi) * 0.5;
      const px = dx * mid;
      const py = dy * mid;
      const pz = dz * mid;
      // Smooth-max of signed distances to all 5 pyramid planes
      let maxD = -Infinity;
      for (let j = 0; j < 5; j++) {
        const pl = planes[j];
        const d = px * pl[0] + py * pl[1] + pz * pl[2] - pl[3];
        if (d > maxD) maxD = d;
      }
      let sumExp = 0;
      for (let j = 0; j < 5; j++) {
        const pl = planes[j];
        const d = px * pl[0] + py * pl[1] + pz * pl[2] - pl[3];
        sumExp += Math.exp(kSmooth * (d - maxD));
      }
      const sdf = maxD + Math.log(sumExp) / kSmooth;
      if (sdf > 0) hi = mid;
      else lo = mid;
    }
    const r = (lo + hi) * 0.5;
    // Shift slightly down so center of mass sits at Y = 0
    pos.setXYZ(i, dx * r, dy * r - 0.1, dz * r);
  }
  return finalizeGeometry(geo, 0.88);
}

const templateCache = new Map<string, JellyGeometryTemplate>();

export function getJellyTemplate(shape: JellyShapeType, lowDetail: boolean): JellyGeometryTemplate {
  const key = `${shape}_${lowDetail ? 'lo' : 'hi'}`;
  let tpl = templateCache.get(key);
  if (!tpl) {
    tpl = buildSculptedTemplate(shape, lowDetail);
    templateCache.set(key, tpl);
  }
  return tpl;
}

export function createLiveGeometryFromTemplate(tpl: JellyGeometryTemplate): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(tpl.restPositions);
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tpl.uvs), 2));
  if (tpl.indices.length > 0) {
    geo.setIndex(new THREE.BufferAttribute(tpl.indices, 1));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural fine crystalline sugar grain bump map for the Sugar Coated finish.
 */
export function createSugarBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Deterministic pseudo-random sparkling sugar crystals
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < data.length; i += 4) {
    const r = rand();
    // Sharp micro-crystal facets
    const v = r > 0.72 ? Math.floor(175 + rand() * 80) : Math.floor(65 + r * 95);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural dark architectural slate floor with precision studio calibration grid.
 */
export function createStudioFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Matte obsidian-slate gradient base
  const grad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size * 0.56);
  grad.addColorStop(0, '#181C26');
  grad.addColorStop(0.6, '#12151E');
  grad.addColorStop(1, '#0B0D13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle fine sub-grid
  const cells = 16;
  const step = size / cells;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= cells; i++) {
    const p = i * step + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
  }
  ctx.stroke();

  // Primary major calibration lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= cells; i += 4) {
    const p = i * step + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
  }
  ctx.stroke();

  // Precision crosshair registration ticks at major intersections
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y <= cells; y += 4) {
    for (let x = 0; x <= cells; x += 4) {
      const cx = x * step + 0.5;
      const cy = y * step + 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy);
      ctx.lineTo(cx + 7, cy);
      ctx.moveTo(cx, cy - 7);
      ctx.lineTo(cx, cy + 7);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural soft radial contact shadow disc texture.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(0.8, 'rgba(0, 0, 0, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
