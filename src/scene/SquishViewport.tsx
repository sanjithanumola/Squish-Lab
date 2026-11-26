import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { SquishAudio } from '../audio/SquishAudio';
import {
  createContactShadowTexture,
  createStudioFloorTexture,
  createSugarBumpTexture,
} from '../physics/JellyGeometries';
import { ARENA_BOUNDS, JellyBody, SoftBodyEngine } from '../physics/SoftBodyEngine';
import {
  InteractionMode,
  JELLY_SHAPES,
  JellyShapeType,
  MaterialConfig,
  PhysicsConfig,
} from '../types/squish';

export interface SquishViewportHandle {
  spawnObjects: (shape: JellyShapeType | 'mix', count: number) => void;
  dropCollisionCluster: () => void;
  detonateCenter: () => void;
  resetScene: () => void;
  applyMaterial: (cfg: MaterialConfig) => void;
  resetCamera: () => void;
}

interface SquishViewportProps {
  mode: InteractionMode;
  physics: PhysicsConfig;
  material: MaterialConfig;
  soundEnabled: boolean;
  onBodyCountChange: (count: number) => void;
  onSelectShape?: (shape: JellyShapeType, color: string) => void;
}

const DEFAULT_CAM_POS = new THREE.Vector3(0, 6.2, 12.2);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 1.5, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const SquishViewport = forwardRef<SquishViewportHandle, SquishViewportProps>(
  function SquishViewport(
    { mode, physics, material, soundEnabled, onBodyCountChange, onSelectShape },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    // Keep latest props accessible inside imperative animation/pointer handlers without recreating WebGL
    const modeRef = useRef(mode);
    const physicsRef = useRef(physics);
    const materialRef = useRef(material);
    const onBodyCountChangeRef = useRef(onBodyCountChange);
    const onSelectShapeRef = useRef(onSelectShape);

    modeRef.current = mode;
    physicsRef.current = physics;
    materialRef.current = material;
    onBodyCountChangeRef.current = onBodyCountChange;
    onSelectShapeRef.current = onSelectShape;

    const engineRef = useRef<SoftBodyEngine | null>(null);
    const audioRef = useRef<SquishAudio | null>(null);
    const selectedBodyIdRef = useRef<number | null>(null);
    const camResettingRef = useRef(false);
    const gravityVisualRef = useRef<THREE.MeshBasicMaterial[]>([]);

    // Update sound state cleanly
    useEffect(() => {
      audioRef.current?.setEnabled(soundEnabled);
    }, [soundEnabled]);

    // Update gravity chamber accent tint whenever gravityMode changes
    useEffect(() => {
      const hex =
        physics.gravityMode === 'normal'
          ? 0x38bdf8
          : physics.gravityMode === 'zero'
            ? 0xa78bfa
            : 0xf59e0b;
      for (const mat of gravityVisualRef.current) {
        mat.color.setHex(hex);
      }
    }, [physics.gravityMode]);

    // Helper to spawn the curated 6-object hero showcase
    const spawnHeroShowcase = (engine: SoftBodyEngine, matCfg: MaterialConfig) => {
      engine.clearAll();
      const layout: { shape: JellyShapeType; pos: [number, number, number]; color: string; scale: number }[] = [
        { shape: 'ball', pos: [-2.4, 2.8, 0.5], color: '#FF3B6B', scale: 1.04 },
        { shape: 'cube', pos: [-0.8, 3.6, -0.7], color: '#1AD1E8', scale: 1.0 },
        { shape: 'ring', pos: [0.95, 3.1, 0.75], color: '#FFB82E', scale: 1.02 },
        { shape: 'blob', pos: [2.5, 2.7, -0.4], color: '#4CE068', scale: 1.05 },
        { shape: 'star', pos: [-1.1, 5.2, 1.3], color: '#9B5CFF', scale: 0.96 },
        { shape: 'pyramid', pos: [1.3, 5.5, -1.1], color: '#FF7A2F', scale: 0.98 },
      ];

      for (const item of layout) {
        engine.spawnBody(
          item.shape,
          new THREE.Vector3(item.pos[0], item.pos[1], item.pos[2]),
          { ...matCfg, color: item.color },
          item.scale,
        );
      }
      selectedBodyIdRef.current = engine.bodies[0]?.id ?? null;
      onBodyCountChangeRef.current(engine.bodies.length);
    };

    useImperativeHandle(ref, () => ({
      spawnObjects(shape: JellyShapeType | 'mix', count: number) {
        const engine = engineRef.current;
        if (!engine) return;

        const maxAllowed = 100;
        const available = Math.max(0, maxAllowed - engine.bodies.length);
        const toSpawn = Math.min(count, available);
        if (toSpawn <= 0) return;

        const shapes: JellyShapeType[] = ['ball', 'cube', 'ring', 'blob', 'star', 'pyramid'];
        const palette = JELLY_SHAPES.map((s) => s.defaultColor);

        // Scale objects slightly smaller when spawning large swarms so 100 fit harmoniously
        const totalAfter = engine.bodies.length + toSpawn;
        const baseScale = totalAfter > 45 ? 0.62 : totalAfter > 18 ? 0.78 : 0.98;

        const cols = Math.ceil(Math.sqrt(toSpawn));
        const spacing = baseScale * 1.95;

        for (let i = 0; i < toSpawn; i++) {
          const chosenShape = shape === 'mix' ? shapes[i % shapes.length] : shape;
          const color =
            shape === 'mix'
              ? palette[(i + Math.floor(Math.random() * palette.length)) % palette.length]
              : materialRef.current.color;

          const col = i % cols;
          const row = Math.floor(i / cols) % cols;
          const layer = Math.floor(i / (cols * cols));

          const x = Math.max(
            -ARENA_BOUNDS.halfX + 1.2,
            Math.min(
              ARENA_BOUNDS.halfX - 1.2,
              (col - (cols - 1) / 2) * spacing + (Math.random() - 0.5) * 0.45,
            ),
          );
          const z = Math.max(
            -ARENA_BOUNDS.halfZ + 1.2,
            Math.min(
              ARENA_BOUNDS.halfZ - 1.2,
              (row - (cols - 1) / 2) * spacing + (Math.random() - 0.5) * 0.45,
            ),
          );
          const y = Math.min(
            ARENA_BOUNDS.ceilingY - 1.0,
            4.2 + layer * (baseScale * 1.85) + Math.random() * 1.4,
          );

          const scale = baseScale * (0.9 + Math.random() * 0.18);
          const body = engine.spawnBody(
            chosenShape,
            new THREE.Vector3(x, y, z),
            { ...materialRef.current, color },
            scale,
            new THREE.Vector3((Math.random() - 0.5) * 1.5, -1.5, (Math.random() - 0.5) * 1.5),
          );
          selectedBodyIdRef.current = body.id;
        }

        audioRef.current?.playSpawn(toSpawn);
        onBodyCountChangeRef.current(engine.bodies.length);
      },

      dropCollisionCluster() {
        const engine = engineRef.current;
        if (!engine) return;

        const shapes: JellyShapeType[] = ['ball', 'cube', 'ring', 'blob', 'star', 'pyramid'];
        const colors = ['#FF3B6B', '#1AD1E8', '#FFB82E', '#4CE068', '#9B5CFF', '#FF7A2F'];
        const remaining = Math.max(0, 100 - engine.bodies.length);
        const dropCount = Math.min(6, remaining);
        if (dropCount === 0) return;

        for (let i = 0; i < dropCount; i++) {
          const angle = (i / dropCount) * Math.PI * 2;
          const r = 0.85;
          const x = Math.cos(angle) * r;
          const z = Math.sin(angle) * r;
          const y = 4.6 + i * 0.95;
          engine.spawnBody(
            shapes[i % shapes.length],
            new THREE.Vector3(x, y, z),
            { ...materialRef.current, color: colors[i % colors.length] },
            0.94,
            new THREE.Vector3(-x * 1.6, -2.5, -z * 1.6),
          );
        }
        audioRef.current?.playSpawn(dropCount);
        onBodyCountChangeRef.current(engine.bodies.length);
      },

      detonateCenter() {
        const engine = engineRef.current;
        if (!engine) return;
        engine.triggerExplosion(new THREE.Vector3(0, 1.4, 0), physicsRef.current.softness, 17.5);
        audioRef.current?.playExplosion();
      },

      resetScene() {
        const engine = engineRef.current;
        if (!engine) return;
        spawnHeroShowcase(engine, materialRef.current);
        audioRef.current?.playSpawn(3);
      },

      applyMaterial(cfg: MaterialConfig) {
        const engine = engineRef.current;
        if (!engine) return;
        if (cfg.applyToAll) {
          engine.updateMaterialForAll(cfg);
        } else if (selectedBodyIdRef.current !== null) {
          const body = engine.getBodyById(selectedBodyIdRef.current);
          if (body) {
            engine.updateMaterialForBody(body, cfg);
          }
        }
      },

      resetCamera() {
        camResettingRef.current = true;
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const audio = new SquishAudio();
      audio.setEnabled(soundEnabled);
      audioRef.current = audio;

      // Renderer setup following Three.js skill color & software-WebGL standards
      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // WebGL context safety handlers
      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      // Scene + Studio Atmosphere
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#090B10');
      scene.fog = new THREE.FogExp2('#090B10', 0.022);

      // Mandatory Studio Environment Map (RoomEnvironment) on every device
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      // Camera & OrbitControls
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
      camera.position.copy(DEFAULT_CAM_POS);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(DEFAULT_CAM_TARGET);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.minDistance = 5.5;
      controls.maxDistance = 24;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.minPolarAngle = 0.12;
      controls.update();

      controls.addEventListener('start', () => {
        camResettingRef.current = false;
      });

      // Balanced 3-Point Warm/Cool Studio Lighting Rig
      const hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x161a26, 0.95);
      hemiLight.position.set(0, 20, 0);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff3e2, 2.25);
      keyLight.position.set(7.5, 14, 8.5);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.width = 2048;
        keyLight.shadow.mapSize.height = 2048;
        keyLight.shadow.camera.near = 2;
        keyLight.shadow.camera.far = 36;
        const d = 9.5;
        keyLight.shadow.camera.left = -d;
        keyLight.shadow.camera.right = d;
        keyLight.shadow.camera.top = d;
        keyLight.shadow.camera.bottom = -d;
        keyLight.shadow.bias = -0.0004;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.3);
      rimLight.position.set(-8.5, 8.5, -9.5);
      scene.add(rimLight);

      const warmBounceLight = new THREE.PointLight(0xffb4a2, 0.7, 26, 2);
      warmBounceLight.position.set(6, 2.5, -5);
      scene.add(warmBounceLight);

      // Overhead Studio Softboxes (RectAreaLight — skipped on software WebGL)
      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
        const softboxA = new THREE.RectAreaLight(0xeef6ff, 3.2, 8.5, 2.4);
        softboxA.position.set(-2.2, 10.6, 2.2);
        softboxA.lookAt(0, 0, 0);
        scene.add(softboxA);

        const softboxB = new THREE.RectAreaLight(0xfff0dd, 2.4, 7.0, 2.0);
        softboxB.position.set(3.2, 10.2, -2.8);
        softboxB.lookAt(0, 0, 0);
        scene.add(softboxB);
      }

      // Procedural Textures
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const floorTex = createStudioFloorTexture(maxAniso);
      const sugarBumpTex = createSugarBumpTexture();
      const contactShadowTex = createContactShadowTexture();

      // Build Composite Architectural Physics Chamber Stage
      const chamberGroup = new THREE.Group();
      scene.add(chamberGroup);

      // 1. Infinite studio horizon backdrop plane slightly below stage
      const studioFloorGeo = new THREE.PlaneGeometry(110, 110);
      studioFloorGeo.rotateX(-Math.PI / 2);
      const studioFloorMat = new THREE.MeshStandardMaterial({
        color: 0x090b10,
        roughness: 0.92,
        metalness: 0.05,
      });
      const studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
      studioFloor.position.y = -0.26;
      chamberGroup.add(studioFloor);

      // 2. Precision Calibrated Stage Floor Deck (y = 0)
      const deckW = ARENA_BOUNDS.halfX * 2 + 0.5;
      const deckD = ARENA_BOUNDS.halfZ * 2 + 0.5;
      const deckGeo = new THREE.BoxGeometry(deckW, 0.24, deckD);
      const deckMat = new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.58,
        metalness: 0.14,
      });
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.position.y = -0.12;
      deckMesh.receiveShadow = !isSoftwareGl;
      chamberGroup.add(deckMesh);

      // 3. Machined Brushed Dark-Aluminum Perimeter Frame Rails
      const railMat = new THREE.MeshStandardMaterial({
        color: 0x242a38,
        roughness: 0.3,
        metalness: 0.82,
      });
      const railThickness = 0.18;
      const railHeight = 0.28;

      const railFront = new THREE.Mesh(
        new THREE.BoxGeometry(deckW + railThickness * 2, railHeight, railThickness),
        railMat,
      );
      railFront.position.set(0, -0.08, deckD / 2 + railThickness / 2);
      chamberGroup.add(railFront);

      const railBack = railFront.clone();
      railBack.position.z = -deckD / 2 - railThickness / 2;
      chamberGroup.add(railBack);

      const railLeft = new THREE.Mesh(
        new THREE.BoxGeometry(railThickness, railHeight, deckD),
        railMat,
      );
      railLeft.position.set(-deckW / 2 - railThickness / 2, -0.08, 0);
      chamberGroup.add(railLeft);

      const railRight = railLeft.clone();
      railRight.position.x = deckW / 2 + railThickness / 2;
      chamberGroup.add(railRight);

      // 4. Corner Containment Plinths + Slender Corner Laser Boundary Posts
      const cornerCoords: [number, number][] = [
        [-ARENA_BOUNDS.halfX, -ARENA_BOUNDS.halfZ],
        [ARENA_BOUNDS.halfX, -ARENA_BOUNDS.halfZ],
        [-ARENA_BOUNDS.halfX, ARENA_BOUNDS.halfZ],
        [ARENA_BOUNDS.halfX, ARENA_BOUNDS.halfZ],
      ];

      const postMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.25,
        metalness: 0.85,
      });
      const accentStripMats: THREE.MeshBasicMaterial[] = [];

      for (const [cx, cz] of cornerCoords) {
        // Machined corner foot bracket
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.34, 16), postMat);
        foot.position.set(cx, 0.08, cz);
        chamberGroup.add(foot);

        // Slender vertical glass containment guide rod
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, ARENA_BOUNDS.ceilingY, 8),
          postMat,
        );
        rod.position.set(cx, ARENA_BOUNDS.ceilingY / 2, cz);
        chamberGroup.add(rod);

        // Subtle gravity-color calibration strip on each post
        const stripMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.48,
        });
        accentStripMats.push(stripMat);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.85, 0.055), stripMat);
        strip.position.set(cx, 1.35, cz);
        chamberGroup.add(strip);
      }
      gravityVisualRef.current = accentStripMats;

      // Subtle top containment perimeter wireframe loop so Reverse Gravity ceiling feels grounded
      const topPerimeterPts = [
        new THREE.Vector3(-ARENA_BOUNDS.halfX, ARENA_BOUNDS.ceilingY, -ARENA_BOUNDS.halfZ),
        new THREE.Vector3(ARENA_BOUNDS.halfX, ARENA_BOUNDS.ceilingY, -ARENA_BOUNDS.halfZ),
        new THREE.Vector3(ARENA_BOUNDS.halfX, ARENA_BOUNDS.ceilingY, ARENA_BOUNDS.halfZ),
        new THREE.Vector3(-ARENA_BOUNDS.halfX, ARENA_BOUNDS.ceilingY, ARENA_BOUNDS.halfZ),
        new THREE.Vector3(-ARENA_BOUNDS.halfX, ARENA_BOUNDS.ceilingY, -ARENA_BOUNDS.halfZ),
      ];
      const topPerimeterGeo = new THREE.BufferGeometry().setFromPoints(topPerimeterPts);
      const topPerimeterMat = new THREE.LineBasicMaterial({
        color: 0x475569,
        transparent: true,
        opacity: 0.35,
      });
      chamberGroup.add(new THREE.Line(topPerimeterGeo, topPerimeterMat));

      // Selection Floor Indicator Ring
      const selectRingGeo = new THREE.RingGeometry(0.92, 1.0, 48);
      selectRingGeo.rotateX(-Math.PI / 2);
      const selectRingMat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const selectRing = new THREE.Mesh(selectRingGeo, selectRingMat);
      selectRing.position.y = 0.022;
      selectRing.visible = false;
      scene.add(selectRing);

      // Elastic Stretch Tether Visual (Line + Grab Handle Sphere)
      const tetherGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const tetherMat = new THREE.LineBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.72,
      });
      const tetherLine = new THREE.Line(tetherGeo, tetherMat);
      tetherLine.visible = false;
      scene.add(tetherLine);

      const handleSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
      );
      handleSphere.visible = false;
      scene.add(handleSphere);

      // Initialize Soft-Body Engine + Hero Showcase
      const engine = new SoftBodyEngine(
        scene,
        sugarBumpTex,
        contactShadowTex,
        isSoftwareGl,
        (strength) => {
          audio.playImpact(strength, physicsRef.current.softness);
        },
      );
      engineRef.current = engine;
      spawnHeroShowcase(engine, materialRef.current);

      // Pre-warm shaders on hardware GPU
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Pointer & Raycasting State
      const raycaster = new THREE.Raycaster();
      raycaster.layers.set(1); // Only raycast interactive jelly meshes
      const pointerNdc = new THREE.Vector2();
      const dragPlane = new THREE.Plane();
      const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const planeHit = new THREE.Vector3();
      const camDir = new THREE.Vector3();
      const invQuat = new THREE.Quaternion();
      const grabOffsetWorld = new THREE.Vector3();
      const lastDragWorld = new THREE.Vector3();
      const throwVel = new THREE.Vector3();
      const stretchAnchorWorld = new THREE.Vector3();

      let activeBody: JellyBody | null = null;
      let activeDragMode: InteractionMode | null = null;
      let lastMoveTime = 0;

      const updatePointerNdc = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const raycastBodies = () => {
        raycaster.setFromCamera(pointerNdc, camera);
        const meshes = engine.bodies.map((b) => b.mesh);
        return raycaster.intersectObjects(meshes, false);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return; // Right-click / middle-click always reserved for OrbitControls
        updatePointerNdc(e);
        const currentMode = modeRef.current;

        // Explosion Mode: detonate at clicked 3D position (object hit or floor hit)
        if (currentMode === 'explosion') {
          const hits = raycastBodies();
          let blastPos: THREE.Vector3 | null = null;
          if (hits.length > 0) {
            blastPos = hits[0].point.clone();
          } else {
            raycaster.setFromCamera(pointerNdc, camera);
            if (raycaster.ray.intersectPlane(floorPlane, planeHit)) {
              blastPos = planeHit.clone();
              blastPos.x = Math.max(-ARENA_BOUNDS.halfX, Math.min(ARENA_BOUNDS.halfX, blastPos.x));
              blastPos.z = Math.max(-ARENA_BOUNDS.halfZ, Math.min(ARENA_BOUNDS.halfZ, blastPos.z));
              blastPos.y = 0.85;
            }
          }
          if (blastPos) {
            engine.triggerExplosion(blastPos, physicsRef.current.softness, 17.5);
            audio.playExplosion();
          }
          return;
        }

        // Collision Mode: clicking drops a 4-object tumbling cluster above clicked point
        if (currentMode === 'collision') {
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(floorPlane, planeHit)) {
            const cx = Math.max(
              -ARENA_BOUNDS.halfX + 1.4,
              Math.min(ARENA_BOUNDS.halfX - 1.4, planeHit.x),
            );
            const cz = Math.max(
              -ARENA_BOUNDS.halfZ + 1.4,
              Math.min(ARENA_BOUNDS.halfZ - 1.4, planeHit.z),
            );
            const shapes: JellyShapeType[] = ['ball', 'cube', 'ring', 'blob', 'star', 'pyramid'];
            const colors = ['#FF3B6B', '#1AD1E8', '#FFB82E', '#4CE068', '#9B5CFF', '#FF7A2F'];
            const avail = Math.max(0, 100 - engine.bodies.length);
            const count = Math.min(4, avail);
            for (let i = 0; i < count; i++) {
              const a = (i / 4) * Math.PI * 2 + Math.random() * 0.4;
              const idx = Math.floor(Math.random() * shapes.length);
              engine.spawnBody(
                shapes[idx],
                new THREE.Vector3(cx + Math.cos(a) * 0.65, 4.8 + i * 0.85, cz + Math.sin(a) * 0.65),
                { ...materialRef.current, color: colors[idx] },
                engine.bodies.length > 25 ? 0.76 : 0.92,
                new THREE.Vector3(-Math.cos(a) * 1.4, -2.2, -Math.sin(a) * 1.4),
              );
            }
            if (count > 0) {
              audio.playSpawn(count);
              onBodyCountChangeRef.current(engine.bodies.length);
            }
          }
          return;
        }

        // Squash / Bounce / Stretch Modes: raycast jelly bodies
        const hits = raycastBodies();
        if (hits.length === 0) return;

        const hit = hits[0];
        const bodyId = hit.object.userData.bodyId as number | undefined;
        if (!bodyId) return;
        const body = engine.getBodyById(bodyId);
        if (!body) return;

        // Lock camera orbit while manipulating a jelly
        controls.enabled = false;
        activeBody = body;
        activeDragMode = currentMode;
        selectedBodyIdRef.current = body.id;
        onSelectShapeRef.current?.(body.shape, body.colorHex);

        // Camera-facing drag plane passing through hit point
        camera.getWorldDirection(camDir);
        dragPlane.setFromNormalAndCoplanarPoint(camDir.clone().negate(), hit.point);
        lastDragWorld.copy(hit.point);
        grabOffsetWorld.copy(body.pos).sub(hit.point);
        throwVel.set(0, 0, 0);
        lastMoveTime = performance.now();

        if (currentMode === 'squash') {
          // Immediate juicy inward poke along view ray!
          engine.applySurfacePoke(body, hit.point, camDir, 0.95, physicsRef.current.softness);
          audio.playSquishPoke();
        } else if (currentMode === 'stretch') {
          // Anchor elastic rubber handle at exact surface vertex region
          invQuat.copy(body.rot).invert();
          const localAnchor = hit.point
            .clone()
            .sub(body.pos)
            .divideScalar(body.scale)
            .applyQuaternion(invQuat);
          body.stretchActive = true;
          body.stretchAnchorLocal.copy(localAnchor);
          body.stretchTargetLocal.set(0, 0, 0);
          audio.playSquishPoke();
        } else if (currentMode === 'bounce') {
          // Slight pick-up squish
          engine.injectDirectionalSquish(body, new THREE.Vector3(0, 1, 0), 0.25, physicsRef.current.softness);
          audio.playSquishPoke();
        }

        renderer.domElement.setPointerCapture(e.pointerId);
      };

      const onPointerMove = (e: PointerEvent) => {
        updatePointerNdc(e);

        if (!activeBody || !activeDragMode) {
          // Lightweight hover cursor feedback (throttled)
          const now = performance.now();
          if (now - lastMoveTime > 55) {
            lastMoveTime = now;
            if (modeRef.current === 'explosion' || modeRef.current === 'collision') {
              renderer.domElement.style.cursor = 'crosshair';
            } else {
              const hits = raycastBodies();
              renderer.domElement.style.cursor = hits.length > 0 ? 'grab' : 'default';
            }
          }
          return;
        }

        renderer.domElement.style.cursor = 'grabbing';
        raycaster.setFromCamera(pointerNdc, camera);
        if (!raycaster.ray.intersectPlane(dragPlane, planeHit)) return;

        const now = performance.now();
        const dtMs = Math.max(8, now - lastMoveTime);
        const dtSec = dtMs / 1000;
        lastMoveTime = now;

        // Track smoothed pointer velocity for Bounce throws
        const instVx = (planeHit.x - lastDragWorld.x) / dtSec;
        const instVy = (planeHit.y - lastDragWorld.y) / dtSec;
        const instVz = (planeHit.z - lastDragWorld.z) / dtSec;
        throwVel.lerp(new THREE.Vector3(instVx, instVy, instVz), 0.42);
        lastDragWorld.copy(planeHit);

        if (activeDragMode === 'bounce') {
          const targetPos = planeHit.clone().add(grabOffsetWorld);
          targetPos.x = Math.max(
            -ARENA_BOUNDS.halfX + activeBody.radius,
            Math.min(ARENA_BOUNDS.halfX - activeBody.radius, targetPos.x),
          );
          targetPos.y = Math.max(
            activeBody.radius,
            Math.min(ARENA_BOUNDS.ceilingY - activeBody.radius, targetPos.y),
          );
          targetPos.z = Math.max(
            -ARENA_BOUNDS.halfZ + activeBody.radius,
            Math.min(ARENA_BOUNDS.halfZ - activeBody.radius, targetPos.z),
          );

          // Spring-pull body toward cursor
          activeBody.vel
            .copy(targetPos)
            .sub(activeBody.pos)
            .multiplyScalar(14);
          activeBody.pos.lerp(targetPos, 0.55);
        } else if (activeDragMode === 'squash') {
          // Press and massage/squish the jelly against floor & neighbors!
          const targetPos = planeHit.clone().add(grabOffsetWorld);
          targetPos.x = Math.max(
            -ARENA_BOUNDS.halfX + activeBody.radius,
            Math.min(ARENA_BOUNDS.halfX - activeBody.radius, targetPos.x),
          );
          targetPos.y = Math.max(
            activeBody.radius * 0.72,
            Math.min(ARENA_BOUNDS.ceilingY - activeBody.radius, targetPos.y),
          );
          targetPos.z = Math.max(
            -ARENA_BOUNDS.halfZ + activeBody.radius,
            Math.min(ARENA_BOUNDS.halfZ - activeBody.radius, targetPos.z),
          );

          const pullDelta = targetPos.clone().sub(activeBody.pos);
          activeBody.vel.lerp(pullDelta.multiplyScalar(9.5), 0.5);

          // If pressing downward into the floor, pancake it dramatically!
          if (planeHit.y < activeBody.radius * 1.15) {
            engine.injectDirectionalSquish(
              activeBody,
              new THREE.Vector3(0, -1, 0),
              0.42,
              physicsRef.current.softness,
            );
          } else {
            const dragSpeed = throwVel.length();
            if (dragSpeed > 1.2) {
              engine.injectDirectionalSquish(
                activeBody,
                throwVel.clone().normalize(),
                Math.min(0.45, dragSpeed * 0.025),
                physicsRef.current.softness,
              );
            }
          }
        } else if (activeDragMode === 'stretch') {
          // Compute world-space pull vector from the surface anchor to cursor
          stretchAnchorWorld
            .copy(activeBody.stretchAnchorLocal)
            .multiplyScalar(activeBody.scale)
            .applyQuaternion(activeBody.rot)
            .add(activeBody.pos);

          const worldPull = planeHit.clone().sub(stretchAnchorWorld);
          const maxPull = (1.65 + physicsRef.current.softness * 1.45) * activeBody.scale;
          if (worldPull.length() > maxPull) {
            worldPull.setLength(maxPull);
          }

          invQuat.copy(activeBody.rot).invert();
          activeBody.stretchTargetLocal
            .copy(worldPull)
            .divideScalar(activeBody.scale)
            .applyQuaternion(invQuat);

          // Apply gentle elastic tug on body center-of-mass so pulling hard slides/lifts it slightly
          activeBody.vel.addScaledVector(worldPull, 3.2 * dtSec);
          activeBody.vel.multiplyScalar(0.92);

          // Update 3D elastic tether visual
          const tipPos = stretchAnchorWorld.clone().add(worldPull);
          const arr = tetherGeo.attributes.position.array as Float32Array;
          arr[0] = stretchAnchorWorld.x;
          arr[1] = stretchAnchorWorld.y;
          arr[2] = stretchAnchorWorld.z;
          arr[3] = tipPos.x;
          arr[4] = tipPos.y;
          arr[5] = tipPos.z;
          tetherGeo.attributes.position.needsUpdate = true;
          tetherLine.visible = true;
          handleSphere.position.copy(tipPos);
          handleSphere.visible = true;
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (!activeBody || !activeDragMode) return;

        if (activeDragMode === 'bounce') {
          // Amplify throw impulse for satisfying wall ricochets!
          const launch = throwVel.clone().multiplyScalar(0.95);
          const maxThrow = 26;
          if (launch.length() > maxThrow) launch.setLength(maxThrow);
          activeBody.vel.copy(launch);
          activeBody.angVel.set(
            (Math.random() - 0.5) * 6,
            (Math.random() - 0.5) * 6,
            (Math.random() - 0.5) * 6,
          );
        } else if (activeDragMode === 'stretch') {
          // Release rubber tension -> dramatic snap-back wobble + elastic sling impulse!
          const tension = activeBody.stretchCurrentLocal.length();
          activeBody.stretchActive = false;
          if (tension > 0.18) {
            const slingWorld = activeBody.stretchCurrentLocal
              .clone()
              .applyQuaternion(activeBody.rot)
              .multiplyScalar(4.8);
            activeBody.vel.add(slingWorld);
            engine.injectDirectionalSquish(
              activeBody,
              slingWorld.clone().normalize(),
              Math.min(1.2, tension * 0.65),
              physicsRef.current.softness,
            );
            audio.playStretchSnap(Math.min(1, tension / 2.2));
          }
          tetherLine.visible = false;
          handleSphere.visible = false;
        }

        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore if capture already lost
        }
        activeBody = null;
        activeDragMode = null;
        controls.enabled = true;
        renderer.domElement.style.cursor = 'default';
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('pointercancel', onPointerUp);

      // ResizeObserver keeps canvas razor-sharp when sidebars collapse or window resizes
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(1, Math.floor(entry.contentRect.width));
          const h = Math.max(1, Math.floor(entry.contentRect.height));
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        }
      });
      resizeObserver.observe(container);

      // Continuous Physics + Render Loop with mandatory software-WebGL afterDraw pacing
      let disposed = false;
      let frameId = 0;
      let lastTime = performance.now();

      function afterDraw(cb: () => void) {
        if (disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const rawDt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        // Smooth exponential camera reset if requested
        if (camResettingRef.current) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, DEFAULT_CAM_POS.x, 6, rawDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, DEFAULT_CAM_POS.y, 6, rawDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, DEFAULT_CAM_POS.z, 6, rawDt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, DEFAULT_CAM_TARGET.x, 6, rawDt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, DEFAULT_CAM_TARGET.y, 6, rawDt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, DEFAULT_CAM_TARGET.z, 6, rawDt);
          if (
            camera.position.distanceTo(DEFAULT_CAM_POS) < 0.04 &&
            controls.target.distanceTo(DEFAULT_CAM_TARGET) < 0.04
          ) {
            camResettingRef.current = false;
          }
        }

        // Step soft-body physics simulation
        const grabbedId =
          activeBody && (activeDragMode === 'bounce' || activeDragMode === 'squash')
            ? activeBody.id
            : null;
        engine.step(rawDt, physicsRef.current, grabbedId);

        // Update selected floor indicator ring
        const selBody =
          selectedBodyIdRef.current !== null ? engine.getBodyById(selectedBodyIdRef.current) : null;
        if (selBody && !materialRef.current.applyToAll) {
          selectRing.visible = true;
          selectRing.position.set(selBody.pos.x, 0.022, selBody.pos.z);
          selectRing.scale.setScalar(selBody.radius * 1.15);
          selectRingMat.color.set(selBody.colorHex);
        } else {
          selectRing.visible = false;
        }

        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      frameId = requestAnimationFrame(tick);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('pointercancel', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        controls.dispose();
        engine.dispose();
        audio.dispose();
        envTexture.dispose();
        floorTex.dispose();
        sugarBumpTex.dispose();
        contactShadowTex.dispose();
        deckGeo.dispose();
        deckMat.dispose();
        studioFloorGeo.dispose();
        studioFloorMat.dispose();
        railMat.dispose();
        postMat.dispose();
        for (const m of accentStripMats) m.dispose();
        topPerimeterGeo.dispose();
        topPerimeterMat.dispose();
        selectRingGeo.dispose();
        selectRingMat.dispose();
        tetherGeo.dispose();
        tetherMat.dispose();
        handleSphere.geometry.dispose();
        (handleSphere.material as THREE.Material).dispose();
        renderer.dispose();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#090B10]">
        {/* Isolated WebGL canvas mount — sibling overlays never trigger unmount */}
        <div ref={mountRef} className="w-full h-full touch-none" />

        {contextLost && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090B10] px-6 text-center">
            <p className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-100">
              WebGL context paused
            </p>
            <p className="mt-1 text-sm text-slate-400">
              Your graphics driver reset the 3D viewport. Reload the page to resume the simulation.
            </p>
          </div>
        )}
      </div>
    );
  },
);
