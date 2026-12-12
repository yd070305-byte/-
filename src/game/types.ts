export type CameraMode = 'chase' | 'cockpit';

export type HelmetStyle = 'visor' | 'fin' | 'street';

export interface DriverSkinConfig {
  helmetStyle: HelmetStyle;
  helmetColor: string;
  suitColor: string;
  visorColor: string;
  carColor: string;
}

export const DEFAULT_DRIVER_SKIN: DriverSkinConfig = {
  helmetStyle: 'visor',
  helmetColor: '#e2e8f0',
  suitColor: '#0088ff',
  visorColor: '#00e5ff',
  carColor: '#0088ff',
};

export interface HudTelemetry {
  speedKmh: number;
  gear: string;
  nitro: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftIntensity: number; // 0..1
  cameraMode: CameraMode;
  lap: number;
  lapTimeMs: number;
  bestLapMs: number | null;
  coins: number;
  wrongWay: boolean;
  audioEnabled: boolean;
  webglError: string | null;
}

export interface InputState {
  accelerate: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  handbrake: boolean;
  nitro: boolean;
}
