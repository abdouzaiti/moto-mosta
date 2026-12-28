import type { BikeCustomization, GameSettings } from '../config/types';
import { detectDefaultGraphicsPreset } from '../config/graphicsPresets';
import { getMotorcycleById, MOTORCYCLES } from '../config/motorcycles';

const SETTINGS_KEY = 'motohorizon_settings_v1';
const LEGACY_CUSTOMIZATION_KEY = 'motohorizon_customization_v1';
const CUSTOMIZATION_KEY = 'motohorizon_customization_v2';
const ODOMETER_KEY = 'motohorizon_odometer_v1';

export function getDefaultSettings(): GameSettings {
  return {
    graphicsPreset: detectDefaultGraphicsPreset(),
    cameraDistance: 1.0,
    autoTimeCycle: false,
    timeOfDay: 16.75, // Golden afternoon Mediterranean light
    weather: 'clear',
    showTouchControls: 'auto',
    gyroSteering: false,
    audio: {
      masterVolume: 0.72,
      engineVolume: 0.8,
      windVolume: 0.55,
      ambienceVolume: 0.5,
      muted: false,
    },
    useMetric: true,
  };
}

export function loadSettings(): GameSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...defaults,
      ...parsed,
      audio: {
        ...defaults.audio,
        ...(parsed.audio ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDefaultCustomization(): BikeCustomization {
  const first = MOTORCYCLES[0];
  return {
    bikeId: first.id,
    primaryColor: first.defaultColor,
    accentColor: first.defaultAccentColor,
    rimColor: first.defaultRimColor,
    finish: first.defaultFinish ?? 'matte',
  };
}

export function loadCustomization(): BikeCustomization {
  const defaults = getDefaultCustomization();
  try {
    const rawV2 = localStorage.getItem(CUSTOMIZATION_KEY);
    if (rawV2) {
      return { ...defaults, ...(JSON.parse(rawV2) as Partial<BikeCustomization>) };
    }
    const rawLegacy = localStorage.getItem(LEGACY_CUSTOMIZATION_KEY);
    if (!rawLegacy) return defaults;
    const parsed = JSON.parse(rawLegacy) as Partial<BikeCustomization>;
    const spec = getMotorcycleById(parsed.bikeId ?? defaults.bikeId);
    const migrated: BikeCustomization = {
      ...defaults,
      ...parsed,
      finish: spec.defaultFinish ?? parsed.finish ?? defaults.finish,
    };
    localStorage.setItem(CUSTOMIZATION_KEY, JSON.stringify(migrated));
    return migrated;
  } catch {
    return defaults;
  }
}

export function saveCustomization(custom: BikeCustomization): void {
  try {
    localStorage.setItem(CUSTOMIZATION_KEY, JSON.stringify(custom));
  } catch {
    // Ignore storage errors
  }
}

export function loadOdometerKm(): number {
  try {
    const raw = localStorage.getItem(ODOMETER_KEY);
    const val = raw ? parseFloat(raw) : 0;
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function saveOdometerKm(km: number): void {
  try {
    localStorage.setItem(ODOMETER_KEY, km.toFixed(2));
  } catch {
    // Ignore
  }
}
