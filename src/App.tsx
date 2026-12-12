import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { NeonSlideEngine } from './game/NeonSlideEngine';
import {
  DEFAULT_DRIVER_SKIN,
  DriverSkinConfig,
  HudTelemetry,
  InputState,
} from './game/types';

const SKIN_STORAGE_KEY = 'neon_slide_driver_skin_v1';

const INITIAL_TELEMETRY: HudTelemetry = {
  speedKmh: 0,
  gear: 'N',
  nitro: 100,
  isBoosting: false,
  isDrifting: false,
  driftIntensity: 0,
  cameraMode: 'chase',
  lap: 1,
  lapTimeMs: 0,
  bestLapMs: null,
  coins: 0,
  wrongWay: false,
  audioEnabled: false,
  webglError: null,
};

function loadInitialSkin(): DriverSkinConfig {
  try {
    const raw = localStorage.getItem(SKIN_STORAGE_KEY);
    if (!raw) return DEFAULT_DRIVER_SKIN;
    const parsed = JSON.parse(raw) as Partial<DriverSkinConfig>;
    return {
      helmetStyle:
        parsed.helmetStyle === 'visor' ||
        parsed.helmetStyle === 'fin' ||
        parsed.helmetStyle === 'street'
          ? parsed.helmetStyle
          : DEFAULT_DRIVER_SKIN.helmetStyle,
      helmetColor: parsed.helmetColor ?? DEFAULT_DRIVER_SKIN.helmetColor,
      suitColor: parsed.suitColor ?? DEFAULT_DRIVER_SKIN.suitColor,
      visorColor: parsed.visorColor ?? DEFAULT_DRIVER_SKIN.visorColor,
      carColor: parsed.carColor ?? DEFAULT_DRIVER_SKIN.carColor,
    };
  } catch {
    return DEFAULT_DRIVER_SKIN;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NeonSlideEngine | null>(null);
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [skin, setSkin] = useState<DriverSkinConfig>(loadInitialSkin);
  const [skinOpen, setSkinOpen] = useState(false);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new NeonSlideEngine(mount, (next) => {
      setTelemetry(next);
    });
    engine.setDriverSkin(skin);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Initialize WebGL engine once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeSkin = useCallback((nextSkin: DriverSkinConfig) => {
    setSkin(nextSkin);
    engineRef.current?.setDriverSkin(nextSkin);
    try {
      localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify(nextSkin));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleToggleSkinOpen = useCallback(() => {
    setSkinOpen((prev) => {
      const next = !prev;
      engineRef.current?.setPreviewMode(next);
      return next;
    });
  }, []);

  const handleToggleCamera = useCallback(() => {
    engineRef.current?.toggleCamera();
  }, []);

  const handleResetCar = useCallback(() => {
    engineRef.current?.resetCar();
  }, []);

  const handleToggleAudio = useCallback(() => {
    engineRef.current?.toggleAudio();
  }, []);

  const handleToggleNitro = useCallback(() => {
    engineRef.current?.toggleNitro();
  }, []);

  const handleVirtualInput = useCallback((key: keyof InputState, active: boolean) => {
    engineRef.current?.setVirtualInput(key, active);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#120726]">
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="NEON SLIDE 3D Racing Viewport"
      />
      <HudOverlay
        telemetry={telemetry}
        skin={skin}
        skinOpen={skinOpen}
        onToggleSkinOpen={handleToggleSkinOpen}
        onChangeSkin={handleChangeSkin}
        onToggleCamera={handleToggleCamera}
        onResetCar={handleResetCar}
        onToggleAudio={handleToggleAudio}
        onToggleNitro={handleToggleNitro}
        onVirtualInput={handleVirtualInput}
      />
    </main>
  );
}
