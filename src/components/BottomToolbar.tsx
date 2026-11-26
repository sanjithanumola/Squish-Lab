import {
  Camera,
  Gauge,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { INTERACTION_MODES, InteractionMode } from '../types/squish';

interface BottomToolbarProps {
  mode: InteractionMode;
  paused: boolean;
  timeScale: number;
  bodyCount: number;
  soundEnabled: boolean;
  onSpawnOne: () => void;
  onTogglePause: () => void;
  onCycleSlowMo: () => void;
  onExplode: () => void;
  onReset: () => void;
  onResetCamera: () => void;
  onToggleSound: () => void;
}

export function BottomToolbar({
  mode,
  paused,
  timeScale,
  bodyCount,
  soundEnabled,
  onSpawnOne,
  onTogglePause,
  onCycleSlowMo,
  onExplode,
  onReset,
  onResetCamera,
  onToggleSound,
}: BottomToolbarProps) {
  const activeModeInfo = INTERACTION_MODES.find((m) => m.id === mode);
  const isSlowMo = timeScale < 0.99;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex flex-col items-center gap-2 px-4">
      {/* Subtle quiet single-line interaction hint */}
      {activeModeInfo && (
        <p className="text-xs text-slate-400 text-center tracking-wide">
          {activeModeInfo.hint}
        </p>
      )}

      {/* Solid dark studio toolbar — no backdrop-blur over WebGL */}
      <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#11151F] border border-white/[0.1] shadow-[0_12px_36px_rgba(0,0,0,0.55)] max-w-[94vw] overflow-x-auto">
        <button
          type="button"
          onClick={onSpawnOne}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#FF3B6B] hover:bg-[#F42E60] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Spawn</span>
        </button>

        <div className="w-px h-5 bg-white/10 mx-1 shrink-0" />

        <button
          type="button"
          onClick={onTogglePause}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
            paused
              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
              : 'text-slate-200 hover:bg-white/[0.06] border border-transparent'
          }`}
        >
          {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          <span>{paused ? 'Resume' : 'Pause'}</span>
        </button>

        <button
          type="button"
          onClick={onCycleSlowMo}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
            isSlowMo
              ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
              : 'text-slate-200 hover:bg-white/[0.06] border border-transparent'
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          <span className="font-mono tabular-nums">
            {isSlowMo ? `Slow ${timeScale}×` : 'Slow Mo'}
          </span>
        </button>

        <button
          type="button"
          onClick={onExplode}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          <span>Explode</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
          <span>Reset</span>
        </button>

        <div className="w-px h-5 bg-white/10 mx-1 shrink-0" />

        <button
          type="button"
          onClick={onResetCamera}
          title="Reset camera angle"
          aria-label="Reset camera angle"
          className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
        </button>

        {/* Quiet unboxed metadata readout with typographic separator */}
        <div className="hidden md:flex items-center gap-2 pl-2 pr-1.5 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
          <span>{bodyCount} {bodyCount === 1 ? 'jelly' : 'jellies'}</span>
          <span aria-hidden="true">·</span>
          <span>{timeScale.toFixed(2).replace(/\.00$/, '.0')}×</span>
        </div>
      </div>
    </div>
  );
}
