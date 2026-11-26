import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomToolbar } from './components/BottomToolbar';
import { ObjectLibrarySidebar } from './components/ObjectLibrarySidebar';
import { PhysicsMaterialSidebar } from './components/PhysicsMaterialSidebar';
import { TopBar } from './components/TopBar';
import { SquishViewport, SquishViewportHandle } from './scene/SquishViewport';
import {
  DEFAULT_MATERIAL_CONFIG,
  DEFAULT_PHYSICS_CONFIG,
  InteractionMode,
  JELLY_SHAPES,
  JellyShapeType,
  MaterialConfig,
  PhysicsConfig,
} from './types/squish';

export default function App() {
  const viewportRef = useRef<SquishViewportHandle | null>(null);

  const [mode, setMode] = useState<InteractionMode>('squash');
  const [selectedShape, setSelectedShape] = useState<JellyShapeType>('ball');
  const [spawnCount, setSpawnCount] = useState<number>(6);
  const [mixShapes, setMixShapes] = useState<boolean>(true);
  const [bodyCount, setBodyCount] = useState<number>(6);
  const [panelsOpen, setPanelsOpen] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [physics, setPhysics] = useState<PhysicsConfig>(DEFAULT_PHYSICS_CONFIG);
  const [material, setMaterial] = useState<MaterialConfig>(DEFAULT_MATERIAL_CONFIG);

  const handlePhysicsChange = useCallback((patch: Partial<PhysicsConfig>) => {
    setPhysics((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleMaterialChange = useCallback((patch: Partial<MaterialConfig>) => {
    setMaterial((prev) => {
      const next = { ...prev, ...patch };
      viewportRef.current?.applyMaterial(next);
      return next;
    });
  }, []);

  const handleQuickSpawnShape = useCallback((shape: JellyShapeType) => {
    const meta = JELLY_SHAPES.find((s) => s.id === shape);
    if (meta) {
      setMaterial((prev) => ({ ...prev, color: meta.defaultColor }));
    }
    viewportRef.current?.spawnObjects(shape, 1);
  }, []);

  const handleBatchSpawn = useCallback(() => {
    viewportRef.current?.spawnObjects(mixShapes ? 'mix' : selectedShape, spawnCount);
  }, [mixShapes, selectedShape, spawnCount]);

  const handleSpawnOne = useCallback(() => {
    viewportRef.current?.spawnObjects(mixShapes ? 'mix' : selectedShape, 1);
  }, [mixShapes, selectedShape]);

  const handleCycleSlowMo = useCallback(() => {
    setPhysics((prev) => {
      const nextScale = prev.timeScale === 1.0 ? 0.5 : prev.timeScale === 0.5 ? 0.25 : 1.0;
      return { ...prev, timeScale: nextScale };
    });
  }, []);

  const handleTogglePause = useCallback(() => {
    setPhysics((prev) => ({ ...prev, paused: !prev.paused }));
  }, []);

  const handleSelectBodyInScene = useCallback((shape: JellyShapeType, color: string) => {
    setSelectedShape(shape);
    setMaterial((prev) => (prev.applyToAll ? prev : { ...prev, color }));
  }, []);

  // Keyboard shortcuts for snappy studio workflow
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key.toLowerCase();
      if (key === 'h') {
        setPanelsOpen((v) => !v);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPhysics((prev) => ({ ...prev, paused: !prev.paused }));
      } else if (key === '1') {
        setMode('squash');
      } else if (key === '2') {
        setMode('bounce');
      } else if (key === '3') {
        setMode('stretch');
      } else if (key === '4') {
        setMode('collision');
      } else if (key === '5') {
        setMode('explosion');
      } else if (key === 'e') {
        viewportRef.current?.detonateCenter();
      } else if (key === 'r') {
        viewportRef.current?.resetScene();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="w-screen h-screen flex flex-col bg-[#090B10] text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <TopBar
        mode={mode}
        onModeChange={setMode}
        panelsOpen={panelsOpen}
        onTogglePanels={() => setPanelsOpen((v) => !v)}
      />

      {/* Main 3-Column Studio Layout */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Sidebar: Object Library & Spawner */}
        {panelsOpen && (
          <ObjectLibrarySidebar
            selectedShape={selectedShape}
            onSelectShape={setSelectedShape}
            onQuickSpawnShape={handleQuickSpawnShape}
            spawnCount={spawnCount}
            onSpawnCountChange={setSpawnCount}
            mixShapes={mixShapes}
            onMixShapesChange={setMixShapes}
            onBatchSpawn={handleBatchSpawn}
            bodyCount={bodyCount}
          />
        )}

        {/* Center: Unobstructed 3D Physics World + Bottom Toolbar */}
        <main className="relative flex-1 min-w-0 h-full overflow-hidden">
          <SquishViewport
            ref={viewportRef}
            mode={mode}
            physics={physics}
            material={material}
            soundEnabled={soundEnabled}
            onBodyCountChange={setBodyCount}
            onSelectShape={handleSelectBodyInScene}
          />

          <BottomToolbar
            mode={mode}
            paused={physics.paused}
            timeScale={physics.timeScale}
            bodyCount={bodyCount}
            soundEnabled={soundEnabled}
            onSpawnOne={handleSpawnOne}
            onTogglePause={handleTogglePause}
            onCycleSlowMo={handleCycleSlowMo}
            onExplode={() => viewportRef.current?.detonateCenter()}
            onReset={() => viewportRef.current?.resetScene()}
            onResetCamera={() => viewportRef.current?.resetCamera()}
            onToggleSound={() => setSoundEnabled((v) => !v)}
          />
        </main>

        {/* Right Sidebar: Physics Settings & Material Studio */}
        {panelsOpen && (
          <PhysicsMaterialSidebar
            physics={physics}
            onPhysicsChange={handlePhysicsChange}
            material={material}
            onMaterialChange={handleMaterialChange}
            onCollisionDrop={() => viewportRef.current?.dropCollisionCluster()}
            onDetonateBlast={() => viewportRef.current?.detonateCenter()}
          />
        )}
      </div>
    </div>
  );
}
