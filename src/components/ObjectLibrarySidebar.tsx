import { Plus, Shuffle } from 'lucide-react';
import { JELLY_SHAPES, JellyShapeType } from '../types/squish';

interface ObjectLibrarySidebarProps {
  selectedShape: JellyShapeType;
  onSelectShape: (shape: JellyShapeType) => void;
  onQuickSpawnShape: (shape: JellyShapeType) => void;
  spawnCount: number;
  onSpawnCountChange: (count: number) => void;
  mixShapes: boolean;
  onMixShapesChange: (mix: boolean) => void;
  onBatchSpawn: () => void;
  bodyCount: number;
}

function ShapeGlyph({ shape, color }: { shape: JellyShapeType; color: string }) {
  switch (shape) {
    case 'ball':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <circle cx="14" cy="14" r="10" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="1.75" />
          <path d="M10 9.5C11.2 8.4 12.8 8 14.3 8.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'cube':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <rect x="5" y="5" width="18" height="18" rx="5" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="1.75" />
          <path d="M9.5 9.5H14.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'ring':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <circle cx="14" cy="14" r="9.5" stroke={color} strokeWidth="4.2" strokeOpacity="0.3" />
          <circle cx="14" cy="14" r="10.5" stroke={color} strokeWidth="1.6" />
          <circle cx="14" cy="14" r="5" stroke={color} strokeWidth="1.4" />
        </svg>
      );
    case 'blob':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path
            d="M14 5.5C18.2 5.5 22 8.7 22.3 13.4C22.6 18 19.6 22 14.2 22C8.6 22 5.4 18.6 5.8 14C6.2 9.4 9.7 5.5 14 5.5Z"
            fill={color}
            fillOpacity="0.22"
            stroke={color}
            strokeWidth="1.75"
          />
        </svg>
      );
    case 'star':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path
            d="M14 4.8L16.7 10.3L22.8 11.2L18.4 15.5L19.4 21.6L14 18.7L8.6 21.6L9.6 15.5L5.2 11.2L11.3 10.3L14 4.8Z"
            fill={color}
            fillOpacity="0.22"
            stroke={color}
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'pyramid':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path
            d="M14 5.2L22.5 20.6C22.9 21.3 22.4 22.2 21.6 22.2H6.4C5.6 22.2 5.1 21.3 5.5 20.6L14 5.2Z"
            fill={color}
            fillOpacity="0.22"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

const QUICK_COUNTS = [1, 10, 25, 50];

export function ObjectLibrarySidebar({
  selectedShape,
  onSelectShape,
  onQuickSpawnShape,
  spawnCount,
  onSpawnCountChange,
  mixShapes,
  onMixShapesChange,
  onBatchSpawn,
  bodyCount,
}: ObjectLibrarySidebarProps) {
  const remaining = Math.max(0, 100 - bodyCount);

  return (
    <aside className="w-60 shrink-0 h-full bg-[#0E1118] border-r border-white/[0.08] flex flex-col overflow-hidden z-10">
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-6">
        {/* Object Library */}
        <section>
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
              Object Library
            </h2>
            <span className="text-xs text-slate-500">Click to drop</span>
          </div>

          <div className="space-y-1.5">
            {JELLY_SHAPES.map((item) => {
              const isSelected = selectedShape === item.id && !mixShapes;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onMixShapesChange(false);
                    onSelectShape(item.id);
                    onQuickSpawnShape(item.id);
                  }}
                  className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left transition-colors duration-150 cursor-pointer border focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    isSelected
                      ? 'bg-[#181E2B] border-white/15 text-white'
                      : 'bg-transparent border-transparent hover:bg-[#141924] text-slate-300'
                  }`}
                >
                  <div className="shrink-0">
                    <ShapeGlyph shape={item.id} color={item.defaultColor} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium leading-tight text-slate-100 truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {item.action}
                    </div>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Object Spawner */}
        <section className="space-y-3.5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
              Object Spawner
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {bodyCount} / 100
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="spawn-count-slider" className="text-slate-400">
                Batch count
              </label>
              <span className="font-mono tabular-nums text-slate-200 font-medium">
                {spawnCount}
              </span>
            </div>
            <input
              id="spawn-count-slider"
              type="range"
              min={1}
              max={100}
              step={1}
              value={spawnCount}
              onChange={(e) => onSpawnCountChange(Number(e.target.value))}
              className="studio-slider"
            />
            <div className="grid grid-cols-4 gap-1.5 pt-0.5">
              {QUICK_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onSpawnCountChange(n)}
                  className={`py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    spawnCount === n
                      ? 'bg-[#202736] text-white border border-white/15'
                      : 'bg-[#141923] text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onMixShapesChange(!mixShapes)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              mixShapes
                ? 'bg-[#1A2130] border-sky-400/35 text-sky-200'
                : 'bg-[#131722] border-white/[0.06] text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <Shuffle className="w-3.5 h-3.5" />
              Mix all shapes
            </span>
            <span className="font-mono text-[11px]">{mixShapes ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            disabled={remaining === 0}
            onClick={onBatchSpawn}
            className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold text-white bg-[#FF3B6B] hover:bg-[#F42E60] disabled:bg-slate-800 disabled:text-slate-500 transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            {remaining === 0
              ? 'Chamber Full (100)'
              : `Spawn ${Math.min(spawnCount, remaining)} ${Math.min(spawnCount, remaining) === 1 ? 'Jelly' : 'Jellies'}`}
          </button>
        </section>
      </div>
    </aside>
  );
}
