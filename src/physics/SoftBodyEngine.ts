import * as THREE from 'three';
import { JellyShapeType, MaterialConfig, PhysicsConfig } from '../types/squish';
import {
  JellyGeometryTemplate,
  createLiveGeometryFromTemplate,
  getJellyTemplate,
} from './JellyGeometries';

export interface ArenaBounds {
  halfX: number;
  halfZ: number;
  ceilingY: number;
}

export const ARENA_BOUNDS: ArenaBounds = {
  halfX: 6.2,
  halfZ: 5.0,
  ceilingY: 9.8,
};

interface FfdSpringEdge {
  a: number;
  b: number;
  stiffnessWeight: number;
}

// Precompute static 27-node (3x3x3) volumetric lattice rest coords & spring topology
const FFD_NODE_COUNT = 27;
const FFD_REST = new Float32Array(FFD_NODE_COUNT * 3);
const FFD_EDGES: FfdSpringEdge[] = [];

(function initFfdTopology() {
  let idx = 0;
  for (let z = 0; z < 3; z++) {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        FFD_REST[idx * 3] = x - 1;
        FFD_REST[idx * 3 + 1] = y - 1;
        FFD_REST[idx * 3 + 2] = z - 1;
        idx++;
      }
    }
  }

  for (let i = 0; i < FFD_NODE_COUNT; i++) {
    const x1 = FFD_REST[i * 3];
    const y1 = FFD_REST[i * 3 + 1];
    const z1 = FFD_REST[i * 3 + 2];
    for (let j = i + 1; j < FFD_NODE_COUNT; j++) {
      const dx = Math.abs(x1 - FFD_REST[j * 3]);
      const dy = Math.abs(y1 - FFD_REST[j * 3 + 1]);
      const dz = Math.abs(z1 - FFD_REST[j * 3 + 2]);
      const manhattan = dx + dy + dz;
      if (manhattan === 1) {
        // Direct structural neighbor
        FFD_EDGES.push({ a: i, b: j, stiffnessWeight: 1.0 });
      } else if (manhattan === 2 && dx <= 1 && dy <= 1 && dz <= 1) {
        // Face-diagonal shear neighbor
        FFD_EDGES.push({ a: i, b: j, stiffnessWeight: 0.45 });
      }
    }
  }
})();

export interface JellyBody {
  id: number;
  shape: JellyShapeType;
  radius: number;
  scale: number;
  mass: number;

  pos: THREE.Vector3;
  vel: THREE.Vector3;
  prevVel: THREE.Vector3;
  rot: THREE.Quaternion;
  angVel: THREE.Vector3;

  // 27-node Volumetric FFD Soft-Body Lattice in local object space
  nodeDisp: Float32Array;
  nodeVel: Float32Array;

  // Localized rubber stretch / poke deformer state (local space)
  stretchActive: boolean;
  stretchAnchorLocal: THREE.Vector3;
  stretchTargetLocal: THREE.Vector3;
  stretchCurrentLocal: THREE.Vector3;
  stretchVelLocal: THREE.Vector3;

  pokeAmount: number;
  pokeVel: number;
  pokePointLocal: THREE.Vector3;
  pokeNormalLocal: THREE.Vector3;

  // Three.js scene graph elements
  group: THREE.Group;
  mesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  material: THREE.MeshPhysicalMaterial;
  coreMaterial: THREE.MeshStandardMaterial;
  template: JellyGeometryTemplate;

  // Individual material properties
  colorHex: string;
  materialConfig: MaterialConfig;

  // Inner nucleus secondary lag spring
  coreOffset: THREE.Vector3;
  coreVel: THREE.Vector3;
}

export interface JellyDroplet {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

export interface ShockwaveEffect {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxRadius: number;
}

// Reusable zero-GC math temporaries
const _invQuat = new THREE.Quaternion();
const _localDir = new THREE.Vector3();
const _localAccel = new THREE.Vector3();
const _relVel = new THREE.Vector3();
const _diff = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _zeroVec = new THREE.Vector3(0, 0, 0);

const CORE_GEO = new THREE.IcosahedronGeometry(0.32, 2);
const SHADOW_GEO = new THREE.PlaneGeometry(2.4, 2.4);
SHADOW_GEO.rotateX(-Math.PI / 2);

export function applyMaterialStyle(
  mat: THREE.MeshPhysicalMaterial,
  coreMat: THREE.MeshStandardMaterial,
  cfg: MaterialConfig,
  sugarBumpTex: THREE.Texture,
  isSoftwareGl: boolean,
): void {
  const baseColor = new THREE.Color(cfg.color);
  mat.color.copy(baseColor);
  mat.attenuationColor.copy(baseColor).multiplyScalar(0.88);
  mat.attenuationDistance = 1.6;

  // Map shininess (0..1) to roughness & clearcoat
  const baseRough = Math.max(0.04, 0.72 * (1 - cfg.shininess));
  const trans = cfg.transparency;

  // Reset finish-specific properties before applying
  mat.bumpMap = null;
  mat.bumpScale = 0;
  mat.iridescence = 0;
  mat.sheen = 0;
  mat.emissive.setHex(0x000000);
  mat.emissiveIntensity = 0;

  if (cfg.finish === 'glossy') {
    mat.roughness = baseRough * 0.65;
    mat.metalness = 0.0;
    mat.clearcoat = 0.45 + cfg.shininess * 0.55;
    mat.clearcoatRoughness = 0.06;
    mat.ior = 1.46;
    mat.thickness = 1.4;
  } else if (cfg.finish === 'sugar') {
    mat.roughness = Math.max(0.38, baseRough + 0.34);
    mat.metalness = 0.0;
    mat.clearcoat = 0.25;
    mat.clearcoatRoughness = 0.4;
    mat.bumpMap = sugarBumpTex;
    mat.bumpScale = 0.028;
    mat.sheen = 0.75;
    mat.sheenRoughness = 0.55;
    mat.sheenColor.setHex(0xffffff);
    mat.ior = 1.38;
    mat.thickness = 1.1;
  } else if (cfg.finish === 'frosted') {
    mat.roughness = Math.max(0.35, 0.48 * (1 - cfg.shininess * 0.35));
    mat.metalness = 0.02;
    mat.clearcoat = 0.12;
    mat.clearcoatRoughness = 0.45;
    mat.sheen = 0.5;
    mat.sheenRoughness = 0.65;
    mat.sheenColor.copy(baseColor).lerp(new THREE.Color(0xffffff), 0.55);
    mat.ior = 1.36;
    mat.thickness = 1.8;
  } else if (cfg.finish === 'iridescent') {
    mat.roughness = Math.max(0.06, baseRough * 0.6);
    mat.metalness = 0.14;
    mat.clearcoat = 1.0;
    mat.clearcoatRoughness = 0.08;
    mat.iridescence = 1.0;
    mat.iridescenceIOR = 1.42;
    mat.iridescenceThicknessRange = [180, 560];
    mat.ior = 1.52;
    mat.thickness = 1.3;
  } else if (cfg.finish === 'glow') {
    mat.roughness = Math.max(0.08, baseRough * 0.7);
    mat.metalness = 0.0;
    mat.clearcoat = 0.9;
    mat.clearcoatRoughness = 0.1;
    mat.emissive.copy(baseColor);
    mat.emissiveIntensity = 0.42;
    mat.ior = 1.44;
    mat.thickness = 1.2;
  }

  // Software WebGL guard: avoid multi-pass transmission bottleneck, use glossy translucent alpha
  if (isSoftwareGl) {
    mat.transmission = 0;
    mat.transparent = trans > 0.08;
    mat.opacity = 1 - trans * 0.38;
  } else {
    mat.transmission = trans * 0.82;
    mat.transparent = trans > 0.05;
    mat.opacity = trans > 0.05 ? 0.96 - trans * 0.18 : 1.0;
  }

  mat.envMapIntensity = 1.25;
  mat.needsUpdate = true;

  // Subsurface inner core gives every jelly optical depth and tactile richness
  coreMat.color.copy(baseColor).lerp(new THREE.Color(0xffffff), 0.35);
  coreMat.emissive.copy(baseColor);
  coreMat.emissiveIntensity = cfg.finish === 'glow' ? 0.95 : 0.32;
  coreMat.roughness = 0.55;
  coreMat.transparent = true;
  coreMat.opacity = Math.min(0.68, 0.25 + trans * 0.55);
}

export class SoftBodyEngine {
  public bodies: JellyBody[] = [];
  public droplets: JellyDroplet[] = [];
  public shockwaves: ShockwaveEffect[] = [];

  private nextId = 1;
  private scene: THREE.Scene;
  private sugarBumpTex: THREE.Texture;
  private contactShadowTex: THREE.Texture;
  private isSoftwareGl: boolean;
  private onImpact?: (strength: number) => void;

  // Instanced droplet particle pool for Explosion Mode
  private dropletMesh: THREE.InstancedMesh;
  private readonly MAX_DROPLETS = 180;

  // Spatial hash buckets reused across frames (zero allocations)
  private spatialBuckets = new Map<number, JellyBody[]>();

  constructor(
    scene: THREE.Scene,
    sugarBumpTex: THREE.Texture,
    contactShadowTex: THREE.Texture,
    isSoftwareGl: boolean,
    onImpact?: (strength: number) => void,
  ) {
    this.scene = scene;
    this.sugarBumpTex = sugarBumpTex;
    this.contactShadowTex = contactShadowTex;
    this.isSoftwareGl = isSoftwareGl;
    this.onImpact = onImpact;

    const dropGeo = new THREE.IcosahedronGeometry(0.14, 1);
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.0,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    this.dropletMesh = new THREE.InstancedMesh(dropGeo, dropMat, this.MAX_DROPLETS);
    this.dropletMesh.frustumCulled = false;
    this.dropletMesh.count = 0;
    this.scene.add(this.dropletMesh);
  }

  public spawnBody(
    shape: JellyShapeType,
    pos: THREE.Vector3,
    materialCfg: MaterialConfig,
    scale = 1.0,
    initialVel?: THREE.Vector3,
  ): JellyBody {
    // Automatically use medium LOD geometry when scene has > 24 bodies so 100 jellies stay 60fps
    const useLowDetail = this.bodies.length >= 24;
    const template = getJellyTemplate(shape, useLowDetail);
    const geometry = createLiveGeometryFromTemplate(template);

    const material = new THREE.MeshPhysicalMaterial();
    const coreMaterial = new THREE.MeshStandardMaterial();
    const cfgCopy: MaterialConfig = { ...materialCfg };
    applyMaterialStyle(material, coreMaterial, cfgCopy, this.sugarBumpTex, this.isSoftwareGl);

    const group = new THREE.Group();
    group.position.copy(pos);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = !this.isSoftwareGl;
    mesh.scale.setScalar(scale);
    mesh.layers.enable(1); // Raycast interactive layer
    group.add(mesh);

    // Subtle suspended inner core (skip on torus ring where center is hollow)
    const coreMesh = new THREE.Mesh(CORE_GEO, coreMaterial);
    coreMesh.visible = shape !== 'ring';
    coreMesh.scale.setScalar(scale * (shape === 'star' ? 0.65 : 0.85));
    group.add(coreMesh);

    // Grounded radial contact shadow disc
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    const shadowMesh = new THREE.Mesh(SHADOW_GEO, shadowMat);
    shadowMesh.position.set(pos.x, 0.014, pos.z);
    shadowMesh.scale.setScalar(scale * template.baseRadius);
    this.scene.add(shadowMesh);

    this.scene.add(group);

    const id = this.nextId++;
    const body: JellyBody = {
      id,
      shape,
      radius: template.baseRadius * scale,
      scale,
      mass: Math.pow(scale, 3),
      pos: pos.clone(),
      vel: initialVel ? initialVel.clone() : new THREE.Vector3(),
      prevVel: initialVel ? initialVel.clone() : new THREE.Vector3(),
      rot: new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          (Math.random() - 0.5) * 0.6,
          Math.random() * Math.PI * 2,
          (Math.random() - 0.5) * 0.6,
        ),
      ),
      angVel: new THREE.Vector3(
        (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.5) * 1.4,
      ),
      nodeDisp: new Float32Array(FFD_NODE_COUNT * 3),
      nodeVel: new Float32Array(FFD_NODE_COUNT * 3),
      stretchActive: false,
      stretchAnchorLocal: new THREE.Vector3(),
      stretchTargetLocal: new THREE.Vector3(),
      stretchCurrentLocal: new THREE.Vector3(),
      stretchVelLocal: new THREE.Vector3(),
      pokeAmount: 0,
      pokeVel: 0,
      pokePointLocal: new THREE.Vector3(0, 1, 0),
      pokeNormalLocal: new THREE.Vector3(0, 1, 0),
      group,
      mesh,
      coreMesh,
      shadowMesh,
      material,
      coreMaterial,
      template,
      colorHex: cfgCopy.color,
      materialConfig: cfgCopy,
      coreOffset: new THREE.Vector3(),
      coreVel: new THREE.Vector3(),
    };

    mesh.userData.bodyId = id;
    group.quaternion.copy(body.rot);

    // Give a lively spawn squish impulse so new jellies arrive bouncing!
    this.injectDirectionalSquish(body, new THREE.Vector3(0, -1, 0), 0.32, 0.7);
    this.bodies.push(body);
    return body;
  }

  public removeBody(body: JellyBody): void {
    this.scene.remove(body.group);
    this.scene.remove(body.shadowMesh);
    body.mesh.geometry.dispose();
    body.material.dispose();
    body.coreMaterial.dispose();
    (body.shadowMesh.material as THREE.Material).dispose();
  }

  public clearAll(): void {
    for (const b of this.bodies) {
      this.removeBody(b);
    }
    this.bodies = [];
    this.droplets = [];
    this.dropletMesh.count = 0;
  }

  public getBodyById(id: number): JellyBody | undefined {
    return this.bodies.find((b) => b.id === id);
  }

  public updateMaterialForAll(cfg: MaterialConfig): void {
    for (const b of this.bodies) {
      b.materialConfig = { ...cfg };
      b.colorHex = cfg.color;
      applyMaterialStyle(b.material, b.coreMaterial, b.materialConfig, this.sugarBumpTex, this.isSoftwareGl);
    }
  }

  public updateMaterialForBody(body: JellyBody, cfg: MaterialConfig): void {
    body.materialConfig = { ...cfg };
    body.colorHex = cfg.color;
    applyMaterialStyle(body.material, body.coreMaterial, body.materialConfig, this.sugarBumpTex, this.isSoftwareGl);
  }

  /**
   * Injects a volume-preserving soft-body squash impulse along a world-space impact direction.
   * Nodes on the impacted side push inward while perpendicular nodes bulge outward (Poisson effect).
   */
  public injectDirectionalSquish(
    body: JellyBody,
    worldDir: THREE.Vector3,
    intensity: number,
    softness: number,
  ): void {
    const clamped = Math.min(1.45, intensity) * (0.55 + softness * 0.95);
    if (clamped < 0.015) return;

    _invQuat.copy(body.rot).invert();
    _localDir.copy(worldDir).normalize().applyQuaternion(_invQuat);

    const lx = _localDir.x;
    const ly = _localDir.y;
    const lz = _localDir.z;

    for (let i = 0; i < FFD_NODE_COUNT; i++) {
      const rx = FFD_REST[i * 3];
      const ry = FFD_REST[i * 3 + 1];
      const rz = FFD_REST[i * 3 + 2];

      const proj = rx * lx + ry * ly + rz * lz;
      // Perpendicular radial component (bulges outward when compressed!)
      const px = rx - proj * lx;
      const py = ry - proj * ly;
      const pz = rz - proj * lz;

      // Stronger compression on the impacted hemisphere (proj > 0)
      const sideBias = proj > 0 ? 1.25 : 0.62;
      const compress = -proj * clamped * 5.2 * sideBias;
      const bulge = clamped * 2.75;

      body.nodeVel[i * 3] += lx * compress + px * bulge;
      body.nodeVel[i * 3 + 1] += ly * compress + py * bulge;
      body.nodeVel[i * 3 + 2] += lz * compress + pz * bulge;
    }

    // Inner nucleus inertial lag
    body.coreVel.x -= lx * clamped * 1.8;
    body.coreVel.y -= ly * clamped * 1.8;
    body.coreVel.z -= lz * clamped * 1.8;
  }

  /**
   * Injects a localized poke indentation at a world point on the jelly surface.
   */
  public applySurfacePoke(
    body: JellyBody,
    worldPoint: THREE.Vector3,
    worldPushDir: THREE.Vector3,
    strength: number,
    softness: number,
  ): void {
    _invQuat.copy(body.rot).invert();
    const localPt = _tmpVec.copy(worldPoint).sub(body.pos).divideScalar(body.scale).applyQuaternion(_invQuat);
    const localDir = _localDir.copy(worldPushDir).normalize().applyQuaternion(_invQuat);

    body.pokePointLocal.copy(localPt);
    body.pokeNormalLocal.copy(localDir);
    body.pokeVel += strength * (6.5 + softness * 6.0);

    // Also excite nearby FFD lattice nodes for whole-body wobble
    for (let i = 0; i < FFD_NODE_COUNT; i++) {
      const dx = FFD_REST[i * 3] - localPt.x;
      const dy = FFD_REST[i * 3 + 1] - localPt.y;
      const dz = FFD_REST[i * 3 + 2] - localPt.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const w = Math.exp(-distSq * 1.25) * strength * (4.5 + softness * 4.5);
      body.nodeVel[i * 3] += localDir.x * w;
      body.nodeVel[i * 3 + 1] += localDir.y * w;
      body.nodeVel[i * 3 + 2] += localDir.z * w;
    }
  }

  /**
   * Detonates an elastic shockwave at `origin`, launching all nearby jelly bodies
   * and spawning a splash of translucent jelly droplets.
   */
  public triggerExplosion(origin: THREE.Vector3, softness: number, power = 16): void {
    for (const b of this.bodies) {
      _diff.copy(b.pos).sub(origin);
      const dist = Math.max(0.65, _diff.length());
      _normal.copy(_diff).divideScalar(dist);

      const falloff = Math.max(0.25, 1 / (0.45 + dist * 0.24));
      const impulse = power * falloff;

      b.vel.addScaledVector(_normal, impulse);
      b.vel.y += 4.2 * falloff;

      // Wild spin + dramatic wobble
      b.angVel.x += (Math.random() - 0.5) * 9 * falloff;
      b.angVel.y += (Math.random() - 0.5) * 9 * falloff;
      b.angVel.z += (Math.random() - 0.5) * 9 * falloff;

      this.injectDirectionalSquish(b, _normal.clone().negate(), 1.25 * falloff, softness);
    }

    // Spawn expanding shockwave ring mesh
    const ringGeo = new THREE.RingGeometry(0.25, 0.42, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(origin.x, Math.max(0.08, origin.y), origin.z);
    this.scene.add(ringMesh);
    this.shockwaves.push({
      mesh: ringMesh,
      material: ringMat,
      age: 0,
      maxAge: 0.65,
      maxRadius: 9.5,
    });

    // Spawn 48 vibrant bouncy jelly droplets sampled from active jelly colors
    const palette =
      this.bodies.length > 0
        ? this.bodies.map((b) => new THREE.Color(b.colorHex))
        : [new THREE.Color('#FF3B6B'), new THREE.Color('#1AD1E8'), new THREE.Color('#FFB82E')];

    for (let i = 0; i < 48; i++) {
      if (this.droplets.length >= this.MAX_DROPLETS) {
        this.droplets.shift();
      }
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.7;
      const speed = 5.5 + Math.random() * 11;
      const vx = Math.sin(phi) * Math.cos(theta) * speed;
      const vy = Math.cos(phi) * speed * 0.85 + 3.5;
      const vz = Math.sin(phi) * Math.sin(theta) * speed;

      this.droplets.push({
        pos: new THREE.Vector3(
          origin.x + (Math.random() - 0.5) * 0.6,
          Math.max(0.25, origin.y + (Math.random() - 0.5) * 0.6),
          origin.z + (Math.random() - 0.5) * 0.6,
        ),
        vel: new THREE.Vector3(vx, vy, vz),
        scale: 0.55 + Math.random() * 1.15,
        life: 0,
        maxLife: 1.5 + Math.random() * 1.4,
        color: palette[i % palette.length].clone(),
      });
    }
  }

  public step(rawDt: number, cfg: PhysicsConfig, grabbedBodyId: number | null): void {
    if (cfg.paused) return;

    const dt = Math.min(0.032, rawDt) * cfg.timeScale;
    if (dt <= 0.0001) return;

    // Use 2 substeps for crisp, stable collisions and elastic springs
    const subSteps = 2;
    const subDt = dt / subSteps;

    const gravY =
      cfg.gravityMode === 'normal' ? -15.5 : cfg.gravityMode === 'reverse' ? 12.2 : 0;

    for (let s = 0; s < subSteps; s++) {
      this.stepBodies(subDt, gravY, cfg, grabbedBodyId);
      this.solveCollisions(cfg);
      this.stepSoftBodyLattices(subDt, cfg);
    }

    this.stepDropletsAndEffects(dt, gravY);
    this.syncMeshesAndDeform(cfg);
  }

  private stepBodies(
    dt: number,
    gravY: number,
    cfg: PhysicsConfig,
    grabbedBodyId: number | null,
  ): void {
    const airDrag = cfg.gravityMode === 'zero' ? 0.996 : 0.994;
    const angDrag = 0.985;
    const bounce = cfg.bounce;
    const weightScale = 0.55 + cfg.weight * 0.55;

    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      b.prevVel.copy(b.vel);

      if (b.id !== grabbedBodyId) {
        b.vel.y += gravY * weightScale * dt;

        // Gentle organic float in Zero-G mode
        if (cfg.gravityMode === 'zero') {
          b.vel.y += Math.sin(b.id * 1.7 + performance.now() * 0.0012) * 0.35 * dt;
        }
      }

      b.vel.multiplyScalar(Math.pow(airDrag, dt * 60));
      b.angVel.multiplyScalar(Math.pow(angDrag, dt * 60));

      b.pos.addScaledVector(b.vel, dt);

      // Integrate rotation smoothly from angular velocity
      const angSpeed = b.angVel.length();
      if (angSpeed > 0.0005) {
        _axis.copy(b.angVel).divideScalar(angSpeed);
        _dq.setFromAxisAngle(_axis, angSpeed * dt);
        b.rot.premultiply(_dq).normalize();
      }

      // Arena floor / ceiling / glass wall containment with soft-body impact squish!
      const r = b.radius;

      // Floor (y = 0)
      if (b.pos.y < r) {
        const impactVel = -b.vel.y;
        b.pos.y = r;
        if (impactVel > 0.35) {
          b.vel.y = impactVel * bounce;
          // Tangential rolling grip
          b.vel.x *= 0.88;
          b.vel.z *= 0.88;
          b.angVel.z -= b.vel.x * 0.25;
          b.angVel.x += b.vel.z * 0.25;
          this.injectDirectionalSquish(b, _tmpVec2.set(0, -1, 0), impactVel * 0.085, cfg.softness);
          if (impactVel > 1.8 && this.onImpact) {
            this.onImpact(Math.min(1, impactVel / 14));
          }
        } else {
          b.vel.y = 0;
          b.vel.x *= 0.94;
          b.vel.z *= 0.94;
        }
      }

      // Ceiling
      if (b.pos.y > ARENA_BOUNDS.ceilingY - r) {
        const impactVel = b.vel.y;
        b.pos.y = ARENA_BOUNDS.ceilingY - r;
        if (impactVel > 0.35) {
          b.vel.y = -impactVel * bounce;
          this.injectDirectionalSquish(b, _tmpVec2.set(0, 1, 0), impactVel * 0.085, cfg.softness);
          if (impactVel > 2.0 && this.onImpact) {
            this.onImpact(Math.min(1, impactVel / 14));
          }
        } else {
          b.vel.y = 0;
        }
      }

      // Left / Right invisible glass walls
      if (b.pos.x < -ARENA_BOUNDS.halfX + r) {
        const impactVel = -b.vel.x;
        b.pos.x = -ARENA_BOUNDS.halfX + r;
        if (impactVel > 0.35) {
          b.vel.x = impactVel * bounce;
          this.injectDirectionalSquish(b, _tmpVec2.set(-1, 0, 0), impactVel * 0.085, cfg.softness);
          if (impactVel > 2.2 && this.onImpact) this.onImpact(Math.min(1, impactVel / 14));
        } else {
          b.vel.x = 0;
        }
      } else if (b.pos.x > ARENA_BOUNDS.halfX - r) {
        const impactVel = b.vel.x;
        b.pos.x = ARENA_BOUNDS.halfX - r;
        if (impactVel > 0.35) {
          b.vel.x = -impactVel * bounce;
          this.injectDirectionalSquish(b, _tmpVec2.set(1, 0, 0), impactVel * 0.085, cfg.softness);
          if (impactVel > 2.2 && this.onImpact) this.onImpact(Math.min(1, impactVel / 14));
        } else {
          b.vel.x = 0;
        }
      }

      // Front / Back invisible glass walls
      if (b.pos.z < -ARENA_BOUNDS.halfZ + r) {
        const impactVel = -b.vel.z;
        b.pos.z = -ARENA_BOUNDS.halfZ + r;
        if (impactVel > 0.35) {
          b.vel.z = impactVel * bounce;
          this.injectDirectionalSquish(b, _tmpVec2.set(0, 0, -1), impactVel * 0.085, cfg.softness);
          if (impactVel > 2.2 && this.onImpact) this.onImpact(Math.min(1, impactVel / 14));
        } else {
          b.vel.z = 0;
        }
      } else if (b.pos.z > ARENA_BOUNDS.halfZ - r) {
        const impactVel = b.vel.z;
        b.pos.z = ARENA_BOUNDS.halfZ - r;
        if (impactVel > 0.35) {
          b.vel.z = -impactVel * bounce;
          this.injectDirectionalSquish(b, _tmpVec2.set(0, 0, 1), impactVel * 0.085, cfg.softness);
          if (impactVel > 2.2 && this.onImpact) this.onImpact(Math.min(1, impactVel / 14));
        } else {
          b.vel.z = 0;
        }
      }

      // Inertial acceleration feed into FFD cage (creates subtle follow-through lag)
      const ax = (b.vel.x - b.prevVel.x) / dt;
      const ay = (b.vel.y - b.prevVel.y) / dt;
      const az = (b.vel.z - b.prevVel.z) / dt;
      const accelMag = Math.hypot(ax, ay, az);
      if (accelMag > 2.5 && accelMag < 180) {
        _invQuat.copy(b.rot).invert();
        _localAccel.set(ax, ay, az).applyQuaternion(_invQuat);
        const factor = Math.min(0.018, 0.0022 * cfg.softness) * dt * 60;
        for (let n = 0; n < FFD_NODE_COUNT; n++) {
          const rx = FFD_REST[n * 3];
          const ry = FFD_REST[n * 3 + 1];
          const rz = FFD_REST[n * 3 + 2];
          // Outer nodes lag slightly more than center node
          const edgeW = (Math.abs(rx) + Math.abs(ry) + Math.abs(rz)) * 0.35;
          b.nodeVel[n * 3] -= _localAccel.x * factor * edgeW;
          b.nodeVel[n * 3 + 1] -= _localAccel.y * factor * edgeW;
          b.nodeVel[n * 3 + 2] -= _localAccel.z * factor * edgeW;
        }
      }
    }
  }

  private solveCollisions(cfg: PhysicsConfig): void {
    const count = this.bodies.length;
    if (count < 2) return;

    const bounce = cfg.bounce;
    const cellSize = 2.1;

    // Clear bucket arrays without GC churn
    for (const bucket of this.spatialBuckets.values()) {
      bucket.length = 0;
    }

    const hashKey = (cx: number, cy: number, cz: number) =>
      ((cx + 64) << 16) | ((cy + 64) << 8) | (cz + 64);

    for (let i = 0; i < count; i++) {
      const b = this.bodies[i];
      const cx = Math.floor(b.pos.x / cellSize);
      const cy = Math.floor(b.pos.y / cellSize);
      const cz = Math.floor(b.pos.z / cellSize);
      const key = hashKey(cx, cy, cz);
      let bucket = this.spatialBuckets.get(key);
      if (!bucket) {
        bucket = [];
        this.spatialBuckets.set(key, bucket);
      }
      bucket.push(b);
    }

    for (let i = 0; i < count; i++) {
      const a = this.bodies[i];
      const cx = Math.floor(a.pos.x / cellSize);
      const cy = Math.floor(a.pos.y / cellSize);
      const cz = Math.floor(a.pos.z / cellSize);

      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const bucket = this.spatialBuckets.get(hashKey(cx + dx, cy + dy, cz + dz));
            if (!bucket) continue;

            for (let k = 0; k < bucket.length; k++) {
              const b = bucket[k];
              if (b.id <= a.id) continue;

              _diff.copy(b.pos).sub(a.pos);
              const distSq = _diff.lengthSq();
              // Allow slightly closer soft contact overlap so jellies visibly smoosh into each other
              const minDist = (a.radius + b.radius) * 0.94;
              if (distSq >= minDist * minDist || distSq < 1e-8) continue;

              const dist = Math.sqrt(distSq);
              _normal.copy(_diff).divideScalar(dist);
              const overlap = minDist - dist;

              const totalMass = a.mass + b.mass;
              const ratioA = b.mass / totalMass;
              const ratioB = a.mass / totalMass;

              // Positional separation
              const corr = overlap * 0.78;
              a.pos.addScaledVector(_normal, -corr * ratioA);
              b.pos.addScaledVector(_normal, corr * ratioB);

              // Relative velocity along collision normal
              _relVel.copy(b.vel).sub(a.vel);
              const velAlongNormal = _relVel.dot(_normal);

              if (velAlongNormal < 0) {
                const jImpulse = (-(1 + bounce) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
                a.vel.addScaledVector(_normal, -jImpulse / a.mass);
                b.vel.addScaledVector(_normal, jImpulse / b.mass);

                // Tangential friction + spin transfer
                const impactSpeed = -velAlongNormal;
                if (impactSpeed > 0.45) {
                  const squishAmt = Math.min(1.15, impactSpeed * 0.085);
                  this.injectDirectionalSquish(a, _normal, squishAmt, cfg.softness);
                  this.injectDirectionalSquish(b, _tmpVec.copy(_normal).negate(), squishAmt, cfg.softness);

                  // Spin nudge from glancing collision
                  a.angVel.x += (_relVel.z * 0.06);
                  a.angVel.z -= (_relVel.x * 0.06);
                  b.angVel.x -= (_relVel.z * 0.06);
                  b.angVel.z += (_relVel.x * 0.06);

                  if (impactSpeed > 2.1 && this.onImpact) {
                    this.onImpact(Math.min(1, impactSpeed / 14));
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  private stepSoftBodyLattices(dt: number, cfg: PhysicsConfig): void {
    // Higher softness = softer spring stiffness (more deformable, slower lush wobble)
    const kRestore = 52 + (1 - cfg.softness) * 145;
    const kNeighbor = 36 + (1 - cfg.softness) * 85;
    // Higher elasticity = lower damping (longer, livelier harmonic jelly oscillation)
    const damping = 1.9 + (1 - cfg.elasticity) * 9.5;
    const maxDisp = 0.42 + cfg.softness * 0.42;

    for (let bi = 0; bi < this.bodies.length; bi++) {
      const b = this.bodies[bi];
      const disp = b.nodeDisp;
      const vel = b.nodeVel;

      // 1. Restoring springs toward rest shape (disp = 0)
      for (let i = 0; i < FFD_NODE_COUNT * 3; i++) {
        const f = -kRestore * disp[i] - damping * vel[i];
        vel[i] += f * dt;
      }

      // 2. Coupled neighbor shear/structural springs (propagates ripples across the jelly!)
      for (let e = 0; e < FFD_EDGES.length; e++) {
        const edge = FFD_EDGES[e];
        const ia = edge.a * 3;
        const ib = edge.b * 3;
        const k = kNeighbor * edge.stiffnessWeight;

        const dx = disp[ib] - disp[ia];
        const dy = disp[ib + 1] - disp[ia + 1];
        const dz = disp[ib + 2] - disp[ia + 2];

        const fx = dx * k * dt;
        const fy = dy * k * dt;
        const fz = dz * k * dt;

        vel[ia] += fx;
        vel[ia + 1] += fy;
        vel[ia + 2] += fz;

        vel[ib] -= fx;
        vel[ib + 1] -= fy;
        vel[ib + 2] -= fz;
      }

      // 3. Integrate lattice node displacements with safety clamping
      for (let i = 0; i < FFD_NODE_COUNT; i++) {
        const ix = i * 3;
        disp[ix] += vel[ix] * dt;
        disp[ix + 1] += vel[ix + 1] * dt;
        disp[ix + 2] += vel[ix + 2] * dt;

        const magSq =
          disp[ix] * disp[ix] + disp[ix + 1] * disp[ix + 1] + disp[ix + 2] * disp[ix + 2];
        if (magSq > maxDisp * maxDisp) {
          const s = maxDisp / Math.sqrt(magSq);
          disp[ix] *= s;
          disp[ix + 1] *= s;
          disp[ix + 2] *= s;
          vel[ix] *= 0.65;
          vel[ix + 1] *= 0.65;
          vel[ix + 2] *= 0.65;
        }
      }

      // 4. Step localized elastic Stretch Mode handle spring
      if (b.stretchActive) {
        const pullK = 180;
        const pullDamp = 18;
        b.stretchVelLocal.x +=
          ((b.stretchTargetLocal.x - b.stretchCurrentLocal.x) * pullK -
            b.stretchVelLocal.x * pullDamp) *
          dt;
        b.stretchVelLocal.y +=
          ((b.stretchTargetLocal.y - b.stretchCurrentLocal.y) * pullK -
            b.stretchVelLocal.y * pullDamp) *
          dt;
        b.stretchVelLocal.z +=
          ((b.stretchTargetLocal.z - b.stretchCurrentLocal.z) * pullK -
            b.stretchVelLocal.z * pullDamp) *
          dt;
        b.stretchCurrentLocal.addScaledVector(b.stretchVelLocal, dt);
      } else if (
        b.stretchCurrentLocal.lengthSq() > 0.0001 ||
        b.stretchVelLocal.lengthSq() > 0.0001
      ) {
        // Snap-back harmonic jelly oscillation after releasing stretch!
        const snapK = 95 + (1 - cfg.softness) * 90;
        const snapDamp = 3.2 + (1 - cfg.elasticity) * 8.0;
        b.stretchVelLocal.x += (-b.stretchCurrentLocal.x * snapK - b.stretchVelLocal.x * snapDamp) * dt;
        b.stretchVelLocal.y += (-b.stretchCurrentLocal.y * snapK - b.stretchVelLocal.y * snapDamp) * dt;
        b.stretchVelLocal.z += (-b.stretchCurrentLocal.z * snapK - b.stretchVelLocal.z * snapDamp) * dt;
        b.stretchCurrentLocal.addScaledVector(b.stretchVelLocal, dt);
      } else {
        b.stretchCurrentLocal.set(0, 0, 0);
        b.stretchVelLocal.set(0, 0, 0);
      }

      // 5. Step localized Squash poke dimple spring
      if (Math.abs(b.pokeAmount) > 0.0004 || Math.abs(b.pokeVel) > 0.0004) {
        const pokeK = 80 + (1 - cfg.softness) * 90;
        const pokeDamp = 4.0 + (1 - cfg.elasticity) * 8.5;
        b.pokeVel += (-b.pokeAmount * pokeK - b.pokeVel * pokeDamp) * dt;
        b.pokeAmount += b.pokeVel * dt;
        b.pokeAmount = Math.max(-0.55, Math.min(0.65, b.pokeAmount));
      } else {
        b.pokeAmount = 0;
        b.pokeVel = 0;
      }

      // 6. Inner subsurface nucleus spring
      const coreK = 75;
      const coreDamp = 6.5;
      b.coreVel.x += (-b.coreOffset.x * coreK - b.coreVel.x * coreDamp) * dt;
      b.coreVel.y += (-b.coreOffset.y * coreK - b.coreVel.y * coreDamp) * dt;
      b.coreVel.z += (-b.coreOffset.z * coreK - b.coreVel.z * coreDamp) * dt;
      b.coreOffset.addScaledVector(b.coreVel, dt);
      if (b.coreOffset.lengthSq() > 0.09) {
        b.coreOffset.setLength(0.3);
      }
    }
  }

  private stepDropletsAndEffects(dt: number, gravY: number): void {
    // Update explosion jelly droplets
    let aliveCount = 0;
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.droplets.splice(i, 1);
        continue;
      }

      d.vel.y += gravY * dt;
      d.pos.addScaledVector(d.vel, dt);

      if (d.pos.y < 0.12) {
        d.pos.y = 0.12;
        d.vel.y = Math.abs(d.vel.y) * 0.52;
        d.vel.x *= 0.84;
        d.vel.z *= 0.84;
      }

      const fade = 1 - Math.pow(d.life / d.maxLife, 2);
      const s = d.scale * fade;
      // Stretch droplet along velocity vector
      const spd = d.vel.length();
      const stretch = 1 + Math.min(0.75, spd * 0.045);

      _matrix.makeScale(s / Math.sqrt(stretch), s * stretch, s / Math.sqrt(stretch));
      _matrix.setPosition(d.pos);
      this.dropletMesh.setMatrixAt(aliveCount, _matrix);
      this.dropletMesh.setColorAt(aliveCount, d.color);
      aliveCount++;
    }

    this.dropletMesh.count = aliveCount;
    if (aliveCount > 0) {
      this.dropletMesh.instanceMatrix.needsUpdate = true;
      if (this.dropletMesh.instanceColor) {
        this.dropletMesh.instanceColor.needsUpdate = true;
      }
    }

    // Update shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.age / sw.maxAge;
      const eased = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(1 + eased * sw.maxRadius);
      sw.material.opacity = (1 - t) * 0.72;
    }
  }

  private syncMeshesAndDeform(cfg: PhysicsConfig): void {
    const bodyCount = this.bodies.length;

    for (let bi = 0; bi < bodyCount; bi++) {
      const b = this.bodies[bi];
      b.group.position.copy(b.pos);
      b.group.quaternion.copy(b.rot);
      b.coreMesh.position.copy(b.coreOffset);

      // Update grounded contact shadow directly under body on floor
      const heightAboveFloor = Math.max(0, b.pos.y - b.radius);
      const heightFactor = Math.max(0.06, 1 - heightAboveFloor / 8.5);
      b.shadowMesh.position.set(b.pos.x, 0.014, b.pos.z);
      b.shadowMesh.scale.setScalar(b.radius * (0.95 + heightAboveFloor * 0.14));
      (b.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * heightFactor;

      // Deform live geometry vertices via 27-node FFD cage + stretch + poke!
      const posAttr = b.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const out = posAttr.array as Float32Array;
      const rest = b.template.restPositions;
      const indices = b.template.ffdNodeIndices;
      const weights = b.template.ffdWeights;
      const disp = b.nodeDisp;
      const vCount = b.template.vertexCount;

      const hasStretch = b.stretchCurrentLocal.lengthSq() > 0.0002;
      const sx = b.stretchCurrentLocal.x;
      const sy = b.stretchCurrentLocal.y;
      const sz = b.stretchCurrentLocal.z;
      const sLen = hasStretch ? Math.hypot(sx, sy, sz) : 0;
      const sDirX = sLen > 1e-4 ? sx / sLen : 0;
      const sDirY = sLen > 1e-4 ? sy / sLen : 0;
      const sDirZ = sLen > 1e-4 ? sz / sLen : 0;
      const ax = b.stretchAnchorLocal.x;
      const ay = b.stretchAnchorLocal.y;
      const az = b.stretchAnchorLocal.z;

      const hasPoke = Math.abs(b.pokeAmount) > 0.001;
      const px = b.pokePointLocal.x;
      const py = b.pokePointLocal.y;
      const pz = b.pokePointLocal.z;
      const pnx = b.pokeNormalLocal.x;
      const pny = b.pokeNormalLocal.y;
      const pnz = b.pokeNormalLocal.z;
      const pokeAmt = b.pokeAmount;

      // Subtle volume-preserving floor contact flattening when resting/pressing near floor
      const floorCompression = Math.max(0, 0.16 * cfg.softness * (1 - heightAboveFloor / 0.28));

      for (let v = 0; v < vCount; v++) {
        const v3 = v * 3;
        const rx = rest[v3];
        const ry = rest[v3 + 1];
        const rz = rest[v3 + 2];

        // Trilinear FFD interpolation from 8 surrounding lattice nodes
        const base = v * 8;
        let dx = 0;
        let dy = 0;
        let dz = 0;
        for (let k = 0; k < 8; k++) {
          const w = weights[base + k];
          const n3 = indices[base + k] * 3;
          dx += disp[n3] * w;
          dy += disp[n3 + 1] * w;
          dz += disp[n3 + 2] * w;
        }

        let vx = rx + dx;
        let vy = ry + dy;
        let vz = rz + dz;

        // Localized rubber taffy stretch + radial necking (volume preservation)
        if (hasStretch) {
          const dAx = rx - ax;
          const dAy = ry - ay;
          const dAz = rz - az;
          const distSq = dAx * dAx + dAy * dAy + dAz * dAz;
          const pullW = Math.exp(-distSq * 0.82);

          vx += sx * pullW;
          vy += sy * pullW;
          vz += sz * pullW;

          // Thin the stretched neck perpendicularly for real rubber realism
          const neckFactor = Math.min(0.42, sLen * 0.16) * pullW * (1 - pullW * 0.35);
          const proj = vx * sDirX + vy * sDirY + vz * sDirZ;
          const perpX = vx - proj * sDirX;
          const perpY = vy - proj * sDirY;
          const perpZ = vz - proj * sDirZ;
          vx -= perpX * neckFactor;
          vy -= perpY * neckFactor;
          vz -= perpZ * neckFactor;
        }

        // Localized finger-poke dimple + surrounding rim bulge
        if (hasPoke) {
          const dPx = rx - px;
          const dPy = ry - py;
          const dPz = rz - pz;
          const dSq = dPx * dPx + dPy * dPy + dPz * dPz;
          const dimple = Math.exp(-dSq * 2.4) * pokeAmt;
          vx += pnx * dimple;
          vy += pny * dimple;
          vz += pnz * dimple;
        }

        out[v3] = vx;
        out[v3 + 1] = vy;
        out[v3 + 2] = vz;
      }

      // Gentle gravity-sag bulge when resting on the floor
      if (floorCompression > 0.005) {
        const bulge = 1 + floorCompression * 0.35;
        const squash = 1 - floorCompression * 0.45;
        b.mesh.scale.set(b.scale * bulge, b.scale * squash, b.scale * bulge);
      } else {
        b.mesh.scale.setScalar(b.scale);
      }

      posAttr.needsUpdate = true;
      b.mesh.geometry.computeVertexNormals();
    }
  }

  public dispose(): void {
    this.clearAll();
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      sw.material.dispose();
    }
    this.shockwaves = [];
    this.scene.remove(this.dropletMesh);
    this.dropletMesh.geometry.dispose();
    (this.dropletMesh.material as THREE.Material).dispose();
  }
}

export { _zeroVec };
