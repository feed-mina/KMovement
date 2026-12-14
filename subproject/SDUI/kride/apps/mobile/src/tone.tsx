import { createContext, useContext } from 'react';

/**
 * Light repaint for screens whose metadata still carries the old dark design.
 *
 * The onboarding metadata (V53) paints a black page with white text. In the app
 * the black page never showed (the root sits on the white page scroll view), so
 * titles and labels came out white on white. The web fixes this with CSS
 * (kride-unified.css repaints the intro roots light); RN text does not inherit
 * colors, so here every primitive and intro leaf asks this context instead.
 */
export const LightSurfaceContext = createContext(false);

export const useLightSurface = () => useContext(LightSurfaceContext);

const LIGHT_SWAPS: Record<string, string> = {
  'bg-black': 'bg-white',
  'bg-gray-950': 'bg-white',
  'bg-gray-900': 'bg-[#f5f1ea]',
  'bg-gray-800': 'bg-[#f5f1ea]',
  'bg-neutral-900': 'bg-[#f5f1ea]',
  'text-white': 'text-gray-900',
  'text-gray-100': 'text-gray-900',
  'text-gray-200': 'text-gray-800',
  'text-gray-300': 'text-gray-700',
  'text-gray-400': 'text-gray-500',
  'border-gray-700': 'border-gray-200',
  'border-gray-800': 'border-gray-200',
  'min-h-screen': '',
};

/** Swaps dark-design utilities for their light counterparts, token by token. */
export const lightenClassName = (className?: string) => {
  if (!className) return className;
  return className
    .split(/\s+/)
    .map((name) => (name in LIGHT_SWAPS ? LIGHT_SWAPS[name] : name))
    .filter(Boolean)
    .join(' ');
};

/** `cls` as written on dark screens, repainted when the current screen is light. */
export const useToned = (cls: string) => (useLightSurface() ? lightenClassName(cls) ?? cls : cls);
