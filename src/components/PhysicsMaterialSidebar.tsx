import { ArrowDown, ArrowUp, Boxes, Orbit, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  COLOR_SWATCHES,
  GravityMode,
  MATERIAL_FINISHES,
  MaterialConfig,
  PhysicsConfig,
} from '../types/squish';

interface PhysicsMaterialSidebarProps {
  physics: PhysicsConfig;
  onPhysicsChange: (patch: Partial<PhysicsConfig>) => void;
  material: MaterialConfig;
  onMaterialChange: (patch: Partial<MaterialConfig>) => void;
  onCollisionDrop: () => void;
  onDetonateBlast: () => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (value: number) => void;
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="text-slate-300 font-medium">
          {label}
        </label>
        <span className="font-mono tabular-nums text-slate-400">{displayValue}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}

export function PhysicsMaterialSidebar({
  physics,
  onPhysicsChange,
  material,
  onMaterialChange,
  onCollisionDrop,
  onDetonateBlast,
}: PhysicsMaterialSidebarProps) {
  const [activeTab, setActiveTab] = useState<'physics' | 'material'>('physics');

  const gravityOptions: { id: GravityMode; label: string; icon: typeof ArrowDown }[] = [
    { id: 'normal', label: 'Normal', icon: ArrowDown },
    { id: 'zero', label: 'Zero-G', icon: Orbit },
    { id: 'reverse', label: 'Reverse', icon: ArrowUp },
  ];

  return (
    <aside className="w-[272px] shrink-0 h-full bg-[#0E1118] border-l border-white/[0.08] flex flex-col overflow-hidden z-10">
      {/* Segmented Tab Header */}
      <div className="p-4 pb-3 border-b border-white/[0.07]">
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#141923] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('physics')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'physics'
                ? 'bg-[#212838] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Physics
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('material')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'material'
                ? 'bg-[#212838] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Material Studio
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-6">
        {activeTab === 'physics' ? (
          <>
            {/* Gravity Controller */}
            <section className="space-y-3">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
                Gravity Controller
              </h2>
              <div className="grid grid-cols-3 gap-1.5">
                {gravityOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = physics.gravityMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPhysicsChange({ gravityMode: opt.id })}
                      className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#1A2233] border-sky-400/45 text-white'
                          : 'bg-[#131722] border-white/[0.06] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="h-px bg-white/[0.07]" />

            {/* Jelly Customizer */}
            <section className="space-y-4">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
                Jelly Customizer
              </h2>

              <SliderRow
                id="softness-slider"
                label="Softness"
                value={physics.softness}
                min={0.12}
                max={1.0}
                step={0.02}
                displayValue={`${Math.round(physics.softness * 100)}%`}
                onChange={(v) => onPhysicsChange({ softness: v })}
              />

              <SliderRow
                id="elasticity-slider"
                label="Elasticity"
                value={physics.elasticity}
                min={0.12}
                max={1.0}
                step={0.02}
                displayValue={`${Math.round(physics.elasticity * 100)}%`}
                onChange={(v) => onPhysicsChange({ elasticity: v })}
              />

              <SliderRow
                id="bounce-slider"
                label="Bounce"
                value={physics.bounce}
                min={0.1}
                max={0.96}
                step={0.02}
                displayValue={`${Math.round(physics.bounce * 100)}%`}
                onChange={(v) => onPhysicsChange({ bounce: v })}
              />

              <SliderRow
                id="weight-slider"
                label="Weight"
                value={physics.weight}
                min={0.3}
                max={2.4}
                step={0.05}
                displayValue={`${physics.weight.toFixed(2)}×`}
                onChange={(v) => onPhysicsChange({ weight: v })}
              />
            </section>

            <div className="h-px bg-white/[0.07]" />

            {/* Lab Experiments */}
            <section className="space-y-2.5">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
                Lab Actions
              </h2>
              <button
                type="button"
                onClick={onCollisionDrop}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-lg text-xs font-medium text-slate-100 bg-[#171D2B] hover:bg-[#1F2739] border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Boxes className="w-3.5 h-3.5 text-sky-400" />
                <span>Collision Drop</span>
              </button>
              <button
                type="button"
                onClick={onDetonateBlast}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-lg text-xs font-medium text-slate-100 bg-[#171D2B] hover:bg-[#1F2739] border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Detonate Blast</span>
              </button>
            </section>
          </>
        ) : (
          <>
            {/* Material Scope */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
                  Target Scope
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onMaterialChange({ applyToAll: false })}
                  className={`py-2 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    !material.applyToAll
                      ? 'bg-[#1A2233] border-sky-400/45 text-white'
                      : 'bg-[#131722] border-white/[0.06] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Selected / New
                </button>
                <button
                  type="button"
                  onClick={() => onMaterialChange({ applyToAll: true })}
                  className={`py-2 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    material.applyToAll
                      ? 'bg-[#1A2233] border-sky-400/45 text-white'
                      : 'bg-[#131722] border-white/[0.06] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All Jellies
                </button>
              </div>
            </section>

            <div className="h-px bg-white/[0.07]" />

            {/* Jelly Color Swatches */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
                  Jelly Color
                </h2>
                <label className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 cursor-pointer">
                  <span>{material.color.toUpperCase()}</span>
                  <input
                    type="color"
                    value={material.color}
                    onChange={(e) => onMaterialChange({ color: e.target.value })}
                    aria-label="Custom jelly color"
                    className="w-5 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
                  />
                </label>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {COLOR_SWATCHES.map((sw) => {
                  const active = material.color.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      aria-label={sw.name}
                      onClick={() => onMaterialChange({ color: sw.hex })}
                      className={`h-8 rounded-lg transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                        active
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0E1118] scale-105'
                          : 'hover:scale-105 border border-white/10'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>
            </section>

            <div className="h-px bg-white/[0.07]" />

            {/* Surface Texture / Finish */}
            <section className="space-y-2.5">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-100">
                Surface Finish
              </h2>
              <div className="space-y-1.5">
                {MATERIAL_FINISHES.map((fin) => {
                  const active = material.finish === fin.id;
                  return (
                    <button
                      key={fin.id}
                      type="button"
                      onClick={() => onMaterialChange({ finish: fin.id })}
                      className={`w-full flex flex-col items-start px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1A2233] border-sky-400/45 text-white'
                          : 'bg-[#131722] border-white/[0.06] text-slate-300 hover:bg-[#171D2B]'
                      }`}
                    >
                      <span className="text-xs font-medium leading-tight">{fin.label}</span>
                      <span className="text-[11px] text-slate-400 mt-0.5">{fin.desc}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="h-px bg-white/[0.07]" />

            {/* Optical Properties */}
            <section className="space-y-4">
              <SliderRow
                id="transparency-slider"
                label="Transparency"
                value={material.transparency}
                min={0.0}
                max={0.92}
                step={0.02}
                displayValue={`${Math.round(material.transparency * 100)}%`}
                onChange={(v) => onMaterialChange({ transparency: v })}
              />

              <SliderRow
                id="shininess-slider"
                label="Shininess"
                value={material.shininess}
                min={0.05}
                max={1.0}
                step={0.02}
                displayValue={`${Math.round(material.shininess * 100)}%`}
                onChange={(v) => onMaterialChange({ shininess: v })}
              />
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
