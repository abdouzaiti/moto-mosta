import type { GraphicsPreset, GraphicsPresetId } from './types';

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsPreset> = {
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    description: 'High-end PC · Sharp shadows, full foliage & reflections',
    maxPixelRatio: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowDistance: 95,
    fogDensityScale: 1.0,
    foliageDensity: 1.0,
    rainCount: 1600,
    antialias: true,
    envMapIntensity: 1.15,
  },
  high: {
    id: 'high',
    label: 'High',
    description: 'Standard gaming PC · Balanced shadows & rich scenery',
    maxPixelRatio: 1.75,
    shadowsEnabled: true,
    shadowMapSize: 1536,
    shadowDistance: 75,
    fogDensityScale: 1.05,
    foliageDensity: 0.85,
    rainCount: 1100,
    antialias: true,
    envMapIntensity: 1.0,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    description: 'Laptop · Smooth frame rate with crisp lighting',
    maxPixelRatio: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowDistance: 55,
    fogDensityScale: 1.15,
    foliageDensity: 0.65,
    rainCount: 650,
    antialias: true,
    envMapIntensity: 0.85,
  },
  low: {
    id: 'low',
    label: 'Low',
    description: 'Android & mobile · Maximum responsiveness & battery life',
    maxPixelRatio: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowDistance: 40,
    fogDensityScale: 1.3,
    foliageDensity: 0.45,
    rainCount: 350,
    antialias: false,
    envMapIntensity: 0.7,
  },
};

export function detectDefaultGraphicsPreset(): GraphicsPresetId {
  if (typeof window === 'undefined') return 'high';
  const isTouchDevice =
    'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const isSmallScreen = window.innerWidth < 820;
  if (isTouchDevice && isSmallScreen) return 'low';
  if (window.devicePixelRatio >= 2 && navigator.hardwareConcurrency >= 8) {
    return 'high';
  }
  return 'medium';
}
