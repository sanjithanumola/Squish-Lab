import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { INTERACTION_MODES, InteractionMode } from '../types/squish';

interface TopBarProps {
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  panelsOpen: boolean;
  onTogglePanels: () => void;
}

export function TopBar({ mode, onModeChange, panelsOpen, onTogglePanels }: TopBarProps) {
  return (
    <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-6 bg-[#0C0F16] border-b border-white/[0.08] z-20">
      {/* Zone 1: Single-line Brand Wordmark */}
      <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M12 3C7.2 3 3.5 6.8 3.5 11.4C3.5 16.3 6.8 20.5 12.2 20.5C17.4 20.5 20.5 17.1 20.5 12.2C20.5 7.2 16.9 3 12 3Z"
            fill="#FF3B6B"
            fillOpacity="0.9"
          />
          <path
            d="M8.6 8.2C9.6 7.1 11.2 6.6 12.7 6.9"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.85"
          />
        </svg>
        <span className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Squish Lab
        </span>
      </div>

      {/* Zone 2: 5 Single-Line Interaction Mode Links */}
      <nav
        aria-label="Interaction modes"
        className="flex items-center gap-1 sm:gap-5 overflow-x-auto"
      >
        {INTERACTION_MODES.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onModeChange(item.id)}
              className={`relative py-2 px-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 rounded-md ${
                active
                  ? 'text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 -bottom-[11px] h-[2px] bg-[#FF3B6B] rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Layout Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTogglePanels}
          title="Toggle sidebars (H)"
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#171C28] hover:bg-[#1F2636] border border-white/10 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          {panelsOpen ? (
            <>
              <PanelLeftClose className="w-3.5 h-3.5 text-slate-400" />
              <span>Focus View</span>
            </>
          ) : (
            <>
              <PanelLeftOpen className="w-3.5 h-3.5 text-slate-400" />
              <span>Show Panels</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
