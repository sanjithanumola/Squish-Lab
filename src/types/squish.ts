export type InteractionMode = 'squash' | 'bounce' | 'stretch' | 'collision' | 'explosion';

export type JellyShapeType = 'ball' | 'cube' | 'ring' | 'blob' | 'star' | 'pyramid';

export type GravityMode = 'normal' | 'zero' | 'reverse';

export type MaterialFinish = 'glossy' | 'sugar' | 'frosted' | 'iridescent' | 'glow';

export interface PhysicsConfig {
  softness: number; // 0.1 (firm gummy) -> 1.0 (ultra squishy)
  elasticity: number; // 0.1 (heavy damped) -> 1.0 (lively harmonic wobble)
  weight: number; // 0.3 (light foam) -> 2.5 (dense gel)
  bounce: number; // 0.1 (clay-like) -> 0.96 (super bouncy)
  gravityMode: GravityMode;
  timeScale: number; // 1.0, 0.5, 0.25
  paused: boolean;
}

export interface MaterialConfig {
  color: string;
  transparency: number; // 0.0 (opaque) -> 0.92 (crystal translucent)
  shininess: number; // 0.0 (matte) -> 1.0 (wet mirror gloss)
  finish: MaterialFinish;
  applyToAll: boolean;
}

export interface ShapeMetadata {
  id: JellyShapeType;
  name: string;
  action: string;
  defaultColor: string;
}

export interface ModeMetadata {
  id: InteractionMode;
  label: string;
  hint: string;
}

export interface ColorSwatch {
  name: string;
  hex: string;
}

export interface FinishMetadata {
  id: MaterialFinish;
  label: string;
  desc: string;
}

export const JELLY_SHAPES: ShapeMetadata[] = [
  { id: 'ball', name: 'Jelly Ball', action: 'Squash & bounce', defaultColor: '#FF3B6B' },
  { id: 'cube', name: 'Gummy Cube', action: 'Stretch & deform', defaultColor: '#1AD1E8' },
  { id: 'ring', name: 'Jelly Ring', action: 'Twist & squeeze', defaultColor: '#FFB82E' },
  { id: 'blob', name: 'Slime Blob', action: 'Wobble & reshape', defaultColor: '#4CE068' },
  { id: 'star', name: 'Gummy Star', action: 'Bend & bounce', defaultColor: '#9B5CFF' },
  { id: 'pyramid', name: 'Jelly Pyramid', action: 'Drop & collide', defaultColor: '#FF7A2F' },
];

export const INTERACTION_MODES: ModeMetadata[] = [
  {
    id: 'squash',
    label: 'Squash',
    hint: 'Click and press any jelly to indent, roll, and wobble it',
  },
  {
    id: 'bounce',
    label: 'Bounce',
    hint: 'Grab and flick any jelly to slam it off the chamber walls',
  },
  {
    id: 'stretch',
    label: 'Stretch',
    hint: 'Grab any surface point and pull it like rubber, then snap it back',
  },
  {
    id: 'collision',
    label: 'Collision',
    hint: 'Click anywhere in the chamber to drop a tumbling jelly cluster',
  },
  {
    id: 'explosion',
    label: 'Explosion',
    hint: 'Click anywhere in the arena to detonate a shockwave and jelly splash',
  },
];

export const COLOR_SWATCHES: ColorSwatch[] = [
  { name: 'Strawberry', hex: '#FF3B6B' },
  { name: 'Tangerine', hex: '#FF7A2F' },
  { name: 'Honey', hex: '#FFB82E' },
  { name: 'Lime', hex: '#4CE068' },
  { name: 'Glacier', hex: '#1AD1E8' },
  { name: 'Amethyst', hex: '#9B5CFF' },
  { name: 'Opal', hex: '#DDE8FA' },
  { name: 'Graphite', hex: '#384359' },
];

export const MATERIAL_FINISHES: FinishMetadata[] = [
  { id: 'glossy', label: 'Glossy Gel', desc: 'Wet clearcoat translucency' },
  { id: 'sugar', label: 'Sugar Coated', desc: 'Micro-crystal sour gummy' },
  { id: 'frosted', label: 'Frosted', desc: 'Soft velvet matte silicone' },
  { id: 'iridescent', label: 'Iridescent', desc: 'Pearlescent oil-slick sheen' },
  { id: 'glow', label: 'Neon Glow', desc: 'Radiant studio bioluminescent' },
];

export const DEFAULT_PHYSICS_CONFIG: PhysicsConfig = {
  softness: 0.68,
  elasticity: 0.78,
  weight: 1.0,
  bounce: 0.68,
  gravityMode: 'normal',
  timeScale: 1.0,
  paused: false,
};

export const DEFAULT_MATERIAL_CONFIG: MaterialConfig = {
  color: '#FF3B6B',
  transparency: 0.62,
  shininess: 0.88,
  finish: 'glossy',
  applyToAll: false,
};
