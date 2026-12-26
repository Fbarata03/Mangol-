export type Quality = 'baixo' | 'medio' | 'alto';

export interface QualityPreset {
  pixelRatio: number;
  shadows: boolean;
  shadowMap: number;
  drawDistance: number;
  detailDistance: number;
  pedestrians: number;
  traffic: number;
  antialias: boolean;
  rainDrops: number;
}

export const PRESETS: Record<Quality, QualityPreset> = {
  baixo: { pixelRatio: 0.75, shadows: false, shadowMap: 512, drawDistance: 420, detailDistance: 0, pedestrians: 18, traffic: 10, antialias: false, rainDrops: 1500 },
  medio: { pixelRatio: 1, shadows: true, shadowMap: 1024, drawDistance: 650, detailDistance: 200, pedestrians: 40, traffic: 22, antialias: false, rainDrops: 4000 },
  alto:  { pixelRatio: 1.5, shadows: true, shadowMap: 2048, drawDistance: 950, detailDistance: 320, pedestrians: 70, traffic: 36, antialias: true, rainDrops: 8000 },
};

export interface Settings {
  quality: Quality;
  adaptive: boolean;     // drop resolution automatically when FPS is low
  mouseSensitivity: number;
  invertY: boolean;
  masterVolume: number;
  musicVolume: number;
  voiceEnabled: boolean;
  showFps: boolean;
}

const KEY = 'mangole.settings';
const DEFAULTS: Settings = { quality: 'medio', adaptive: true, mouseSensitivity: 1, invertY: false, masterVolume: 0.8, musicVolume: 0.5, voiceEnabled: false, showFps: true };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable: keep in memory */ }
}

/** Guess a sensible default from the hardware we can see. */
export function detectQuality(): Quality {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (mem <= 2 || cores <= 2) return 'baixo';
  if (mem >= 8 && cores >= 8) return 'alto';
  return 'medio';
}
