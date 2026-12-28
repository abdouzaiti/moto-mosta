export type GraphicsPresetId = 'ultra' | 'high' | 'medium' | 'low';

export type CameraMode = 'third_person' | 'first_person';

export type WeatherType = 'clear' | 'overcast' | 'rain';

export type TimePreset = 'dawn' | 'noon' | 'golden_hour' | 'sunset' | 'night';

export type BikeCategory = 'superbike' | 'naked' | 'adventure' | 'cafe_racer' | 'cruiser';

export type PaintFinish = 'gloss' | 'metallic' | 'matte';

export type GameMode = 'title' | 'riding' | 'paused' | 'garage' | 'vista' | 'book';

export type PoiType = 'gas_station' | 'cafe' | 'viewpoint' | 'village' | 'tunnel' | 'bridge';

export type TurnSignalMode = 'off' | 'left' | 'right' | 'hazard';

export type HeadlightMode = 'off' | 'low' | 'high';

export interface GraphicsPreset {
  id: GraphicsPresetId;
  label: string;
  description: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowDistance: number;
  fogDensityScale: number;
  foliageDensity: number; // 0.25 to 1.0
  rainCount: number;
  antialias: boolean;
  envMapIntensity: number;
}

export interface MotorcycleSpec {
  id: string;
  name: string;
  subtitle: string;
  category: BikeCategory;
  engineType: 'inline4' | 'vtwin' | 'parallel_twin' | 'triple';
  displacementCc: number;
  horsepower: number;
  massKg: number;
  topSpeedKmh: number;
  maxRpm: number;
  redlineRpm: number;
  idleRpm: number;
  gearRatios: number[];
  finalDrive: number;
  wheelbase: number;
  maxLeanDeg: number;
  suspensionTravel: number;
  tireGrip: number;
  fuelCapacityLiters: number;
  defaultColor: string;
  defaultAccentColor: string;
  defaultRimColor: string;
  defaultFinish?: PaintFinish;
  /** Optional URL for loading a Blender GLTF/GLB model */
  gltfModelUrl?: string;
  /** Optional Y-axis rotation (radians) to orient the GLB nose toward +Z */
  gltfRotationY?: number;
  /** Target real-world front-to-rear length in meters for GLB auto-scaling */
  gltfTargetLength?: number;
}

export interface BikeCustomization {
  bikeId: string;
  primaryColor: string;
  accentColor: string;
  rimColor: string;
  finish: PaintFinish;
}

export interface AudioSettings {
  masterVolume: number;
  engineVolume: number;
  windVolume: number;
  ambienceVolume: number;
  muted: boolean;
}

export interface GameSettings {
  graphicsPreset: GraphicsPresetId;
  cameraDistance: number; // 0.7 to 1.5 multiplier
  autoTimeCycle: boolean;
  timeOfDay: number; // 0..24 hours
  weather: WeatherType;
  showTouchControls: 'auto' | 'on' | 'off';
  gyroSteering: boolean;
  audio: AudioSettings;
  useMetric: boolean;
}

export interface WorldPOI {
  id: string;
  name: string;
  subtitle: string;
  type: PoiType;
  x: number;
  z: number;
  heading: number; // Radians for fast-travel spawn
  interactRadius: number;
  actionLabel?: string;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  clutch: boolean;
  handbrake: boolean;
}

export interface TelemetryData {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  redlineRpm: number;
  gear: number; // 0 = N, 1..6
  fuelPercent: number; // 0..100
  leanAngleDeg: number; // -55..+55
  throttle: number;
  brake: number;
  suspensionFront: number; // -1..1
  suspensionRear: number; // -1..1
  positionX: number;
  positionY: number;
  positionZ: number;
  headingRad: number;
  isOnRoad: boolean;
  isInTunnel: boolean;
  currentZone: string;
  nearbyPoi: WorldPOI | null;
  nearBook?: boolean;
  distanceTraveledKm: number;
  timeOfDay: number;
  weather: WeatherType;
  cameraMode: CameraMode;
  turnSignal: TurnSignalMode;
  turnSignalLit: boolean;
  headlightMode: HeadlightMode;
  fps: number;
}
