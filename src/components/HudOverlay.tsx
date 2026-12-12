import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronUp,
  Flame,
  Gamepad2,
  Palette,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_DRIVER_SKIN,
  DriverSkinConfig,
  HelmetStyle,
  HudTelemetry,
  InputState,
} from '../game/types';

interface HudOverlayProps {
  telemetry: HudTelemetry;
  skin: DriverSkinConfig;
  skinOpen: boolean;
  onToggleSkinOpen: () => void;
  onChangeSkin: (next: DriverSkinConfig) => void;
  onToggleCamera: () => void;
  onResetCar: () => void;
  onToggleAudio: () => void;
  onToggleNitro: () => void;
  onVirtualInput: (key: keyof InputState, active: boolean) => void;
}

const HELMET_STYLES: { id: HelmetStyle; label: string }[] = [
  { id: 'visor', label: 'Cyber Visor' },
  { id: 'fin', label: 'Aero Fin' },
  { id: 'street', label: 'Street Cap' },
];

const SKIN_PRESETS: { name: string; skin: DriverSkinConfig }[] = [
  {
    name: 'Electric Tide',
    skin: {
      helmetStyle: 'visor',
      helmetColor: '#e2e8f0',
      suitColor: '#0088ff',
      visorColor: '#00e5ff',
      carColor: '#0088ff',
    },
  },
  {
    name: 'Hot Bubblegum',
    skin: {
      helmetStyle: 'fin',
      helmetColor: '#ff1f8f',
      suitColor: '#2e1065',
      visorColor: '#ff4fa3',
      carColor: '#ff1f8f',
    },
  },
  {
    name: 'Y2K Chrome',
    skin: {
      helmetStyle: 'street',
      helmetColor: '#e2e8f0',
      suitColor: '#4c1d95',
      visorColor: '#00e5ff',
      carColor: '#cbd5e1',
    },
  },
  {
    name: 'Sunset Flare',
    skin: {
      helmetStyle: 'visor',
      helmetColor: '#1e1b4b',
      suitColor: '#f59e0b',
      visorColor: '#ffe159',
      carColor: '#7c3aed',
    },
  },
];

const SWATCH_PALETTE = [
  '#0088ff',
  '#00e5ff',
  '#ff1f8f',
  '#7c3aed',
  '#e2e8f0',
  '#f59e0b',
  '#10b981',
  '#181326',
];

function formatLapTime(ms: number): string {
  const totalSeconds = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const hundredths = Math.floor((totalSeconds * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

interface ColorRowProps {
  label: string;
  value: string;
  onChange: (color: string) => void;
}

function ColorSwatchRow({ label, value, onChange }: ColorRowProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-medium text-slate-300">{label}</span>
      <div className="flex items-center gap-1.5">
        {SWATCH_PALETTE.map((hex) => {
          const active = value.toLowerCase() === hex.toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              onClick={() => onChange(hex)}
              aria-label={`${label} ${hex}`}
              className={`h-5 w-5 border transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                active ? 'border-white ring-1 ring-[#00e5ff]' : 'border-white/25'
              }`}
              style={{ backgroundColor: hex }}
            />
          );
        })}
        <label className="ml-1 flex h-5 w-6 cursor-pointer items-center justify-center border border-white/25 bg-white/5 text-[10px] text-slate-300 hover:border-[#00e5ff]">
          <span>+</span>
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`${label} custom color`}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
}

interface TouchPadButtonProps {
  controlKey: keyof InputState;
  label: string;
  accent?: 'cyan' | 'pink';
  className?: string;
  onInput: (key: keyof InputState, active: boolean) => void;
  children: ReactNode;
}

function TouchPadButton({
  controlKey,
  label,
  accent = 'cyan',
  className = '',
  onInput,
  children,
}: TouchPadButtonProps) {
  const [pressed, setPressed] = useState(false);
  const pointersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    return () => {
      onInput(controlKey, false);
    };
  }, [controlKey, onInput]);

  const syncPressed = () => {
    const isDown = pointersRef.current.size > 0;
    setPressed(isDown);
    onInput(controlKey, isDown);
  };

  const activeStyle =
    accent === 'pink'
      ? 'border-[#ff4fa3] bg-[#ff1f8f]/35 text-white scale-95'
      : 'border-[#00e5ff] bg-[#00e5ff]/30 text-white scale-95';

  const idleStyle =
    accent === 'pink'
      ? 'border-[#ff1f8f]/45 bg-[#120726]/82 text-slate-100'
      : 'border-[#00e5ff]/45 bg-[#120726]/82 text-slate-100';

  return (
    <button
      type="button"
      aria-label={label}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unsupported
        }
        pointersRef.current.add(e.pointerId);
        syncPressed();
      }}
      onPointerUp={(e) => {
        pointersRef.current.delete(e.pointerId);
        syncPressed();
      }}
      onPointerCancel={(e) => {
        pointersRef.current.delete(e.pointerId);
        syncPressed();
      }}
      onLostPointerCapture={(e) => {
        pointersRef.current.delete(e.pointerId);
        syncPressed();
      }}
      className={`touch-none select-none flex flex-col items-center justify-center border transition-transform duration-75 ${
        pressed ? activeStyle : idleStyle
      } ${className}`}
    >
      {children}
    </button>
  );
}

interface SpeedometerCardProps {
  telemetry: HudTelemetry;
  compact?: boolean;
}

function SpeedometerCard({ telemetry, compact = false }: SpeedometerCardProps) {
  const speedPct = Math.min(100, (telemetry.speedKmh / 305) * 100);

  return (
    <div
      className={`pointer-events-auto border border-white/15 bg-[#120726]/86 ${
        compact ? 'w-44 px-3 py-2 sm:w-52 sm:px-3.5 sm:py-2.5' : 'w-60 px-4 py-3'
      }`}
    >
      <div className="flex items-baseline justify-between">
        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-display font-telemetry font-black tracking-tight text-white ${
              compact ? 'text-2xl sm:text-3xl' : 'text-4xl'
            }`}
          >
            {String(telemetry.speedKmh).padStart(3, '0')}
          </span>
          <span className="font-display text-[10px] font-semibold text-[#00e5ff] sm:text-xs">
            KM/H
          </span>
        </div>

        <div className="border border-white/20 bg-[#1f0e42] px-2 py-0.5 text-center">
          <span className="font-display text-xs font-bold text-[#ff4fa3] sm:text-sm">
            {telemetry.gear}
          </span>
        </div>
      </div>

      <div className="mt-1.5 h-1.5 w-full bg-white/10">
        <div
          className="h-full bg-gradient-to-r from-[#00e5ff] to-[#ff1f8f] transition-[width] duration-75"
          style={{ width: `${speedPct}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] sm:text-[11px]">
        <span className="font-display font-semibold tracking-wider text-slate-300">
          Nitro
        </span>
        <div className="flex items-center gap-1.5 font-display font-bold">
          {telemetry.isDrifting && <span className="text-[#ff4fa3]">Drift</span>}
          {telemetry.isBoosting && <span className="text-[#00e5ff]">Boost</span>}
          <span className="font-telemetry text-slate-200">{telemetry.nitro}%</span>
        </div>
      </div>

      <div className="mt-1 h-1.5 w-full bg-white/10 sm:h-2">
        <div
          className={`h-full transition-[width] duration-75 ${
            telemetry.isBoosting
              ? 'bg-[#ff1f8f]'
              : 'bg-gradient-to-r from-[#38bdf8] to-[#00e5ff]'
          }`}
          style={{ width: `${telemetry.nitro}%` }}
        />
      </div>
    </div>
  );
}

export function HudOverlay({
  telemetry,
  skin,
  skinOpen,
  onToggleSkinOpen,
  onChangeSkin,
  onToggleCamera,
  onResetCar,
  onToggleAudio,
  onToggleNitro,
  onVirtualInput,
}: HudOverlayProps) {
  const [controlsOpen, setControlsOpen] = useState(true);
  const [touchPadOpen, setTouchPadOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024;
  });

  if (telemetry.webglError) {
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#120726] p-6">
        <div className="max-w-md border border-[#00e5ff]/30 bg-[#1a0b36] p-6 text-center">
          <h1 className="font-display text-2xl font-bold tracking-wider text-white">
            NEON SLIDE
          </h1>
          <p className="mt-3 text-sm text-slate-300">{telemetry.webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Row: Title + Lap/Coins & Compact Speedometer when Touch Pad is active */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <div className="pointer-events-auto border border-white/15 bg-[#120726]/82 px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="font-display text-sm font-extrabold tracking-widest text-white sm:text-xl">
            NEON <span className="text-[#00e5ff]">SLIDE</span>
          </div>
          <div className="font-telemetry mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300 sm:mt-1 sm:gap-2 sm:text-xs">
            <span>Lap {telemetry.lap}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>{formatLapTime(telemetry.lapTimeMs)}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-[#ffd54f]">Coins {telemetry.coins}</span>
          </div>
        </div>

        {touchPadOpen && <SpeedometerCard telemetry={telemetry} compact />}
      </div>

      {/* Bottom Area: Touch Controls + Collapsible Utility Dock + Desktop Speedometer */}
      <div className="flex flex-col gap-2.5">
        {/* Mobile / On-Screen Driving Pad Layer (Left Steer + Right Pedals/Drift/Nitro) */}
        {touchPadOpen && !skinOpen && (
          <div className="flex items-end justify-between gap-2">
            {/* Left Thumb: Steering */}
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3">
              <TouchPadButton
                controlKey="steerLeft"
                label="Steer Left"
                accent="cyan"
                onInput={onVirtualInput}
                className="h-16 w-16 sm:h-20 sm:w-20"
              >
                <ArrowLeft className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="font-display mt-0.5 text-[9px] font-bold tracking-wider">LEFT</span>
              </TouchPadButton>

              <TouchPadButton
                controlKey="steerRight"
                label="Steer Right"
                accent="cyan"
                onInput={onVirtualInput}
                className="h-16 w-16 sm:h-20 sm:w-20"
              >
                <ArrowRight className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="font-display mt-0.5 text-[9px] font-bold tracking-wider">RIGHT</span>
              </TouchPadButton>
            </div>

            {/* Right Thumb: Drift, Nitro, Brake, Gas */}
            <div className="pointer-events-auto flex flex-col items-end gap-2">
              <div className="flex items-center gap-2">
                <TouchPadButton
                  controlKey="handbrake"
                  label="Drift"
                  accent="pink"
                  onInput={onVirtualInput}
                  className="h-12 w-16 sm:h-14 sm:w-20"
                >
                  <Flame className="h-4 w-4 sm:h-5 sm:w-5" />
                  <span className="font-display mt-0.5 text-[9px] font-bold tracking-wider">DRIFT</span>
                </TouchPadButton>

                <button
                  type="button"
                  aria-label={telemetry.isBoosting ? 'Turn off Nitro' : 'Turn on Nitro'}
                  aria-pressed={telemetry.isBoosting}
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onToggleNitro();
                  }}
                  className={`touch-none select-none flex h-12 w-16 flex-col items-center justify-center border transition-transform duration-75 sm:h-14 sm:w-20 ${
                    telemetry.isBoosting
                      ? 'scale-95 border-[#ff4fa3] bg-[#ff1f8f]/40 text-white'
                      : telemetry.nitro > 2
                        ? 'border-[#00e5ff]/45 bg-[#120726]/78 text-slate-100'
                        : 'border-white/15 bg-[#120726]/65 text-slate-500'
                  }`}
                >
                  <Zap className="h-4 w-4 sm:h-5 sm:w-5" />
                  <span className="font-display mt-0.5 text-[9px] font-bold tracking-wider">
                    {telemetry.isBoosting ? 'NITRO ON' : 'NITRO'}
                  </span>
                </button>
              </div>

              <div className="flex items-end gap-2.5">
                <TouchPadButton
                  controlKey="brake"
                  label="Brake and Reverse"
                  accent="pink"
                  onInput={onVirtualInput}
                  className="h-14 w-14 sm:h-16 sm:w-16"
                >
                  <span className="font-display text-[11px] font-extrabold tracking-wider">BRAKE</span>
                </TouchPadButton>

                <TouchPadButton
                  controlKey="accelerate"
                  label="Accelerate"
                  accent="cyan"
                  onInput={onVirtualInput}
                  className="h-16 w-20 sm:h-20 sm:w-24"
                >
                  <span className="font-display text-sm font-black tracking-wider">GAS</span>
                </TouchPadButton>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Dock Row */}
        <div className="flex flex-col-reverse items-center justify-between gap-3 lg:flex-row lg:items-end">
          <div className="hidden lg:block lg:w-60" />

          {/* Center Stack: Skin Customizer Drawer + Collapsible Dock */}
          <div className="pointer-events-auto flex flex-col items-center">
            {skinOpen && (
              <div className="mb-2.5 w-[min(460px,92vw)] border border-[#00e5ff]/40 bg-[#120726]/92 p-4 text-slate-100">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-[#ff4fa3]" />
                    <h2 className="font-display text-xs font-bold tracking-wider text-white">
                      Driver & Ride Skin Studio
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeSkin(DEFAULT_DRIVER_SKIN)}
                      className="border border-white/15 px-2 py-0.5 text-[11px] text-slate-300 hover:border-[#00e5ff] hover:text-white"
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSkinOpen}
                      aria-label="Close skin studio"
                      className="border border-white/15 p-1 text-slate-300 hover:border-[#ff1f8f] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {SKIN_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => onChangeSkin(preset.skin)}
                      className="border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-[#00e5ff] hover:text-[#00e5ff] whitespace-nowrap shrink-0"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-300">Headgear</span>
                  <div className="flex items-center gap-1 bg-white/5 p-0.5">
                    {HELMET_STYLES.map((st) => {
                      const active = skin.helmetStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onChangeSkin({ ...skin, helmetStyle: st.id })}
                          className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#00e5ff] text-[#0b0524] font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 space-y-2.5">
                  <ColorSwatchRow
                    label="Helmet"
                    value={skin.helmetColor}
                    onChange={(helmetColor) => onChangeSkin({ ...skin, helmetColor })}
                  />
                  <ColorSwatchRow
                    label="Racing Suit"
                    value={skin.suitColor}
                    onChange={(suitColor) => onChangeSkin({ ...skin, suitColor })}
                  />
                  <ColorSwatchRow
                    label="Visor & Neon"
                    value={skin.visorColor}
                    onChange={(visorColor) => onChangeSkin({ ...skin, visorColor })}
                  />
                  <ColorSwatchRow
                    label="Car Body"
                    value={skin.carColor}
                    onChange={(carColor) => onChangeSkin({ ...skin, carColor })}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setControlsOpen((prev) => !prev)}
              className="flex items-center gap-1.5 border border-b-0 border-white/15 bg-[#120726]/86 px-3 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
            >
              {controlsOpen ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Hide Menu</span>
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Show Menu</span>
                </>
              )}
            </button>

            {controlsOpen && (
              <div className="flex flex-wrap items-center justify-center gap-2 border border-white/15 bg-[#120726]/86 px-3 py-2 text-xs text-slate-200 sm:gap-3 sm:px-4">
                {!touchPadOpen && (
                  <>
                    <div className="hidden md:flex flex-wrap items-center gap-3 font-telemetry text-[11px] text-slate-300">
                      <span>
                        <strong className="text-[#00e5ff]">W/S</strong> Drive
                      </span>
                      <span aria-hidden="true" className="text-slate-600">/</span>
                      <span>
                        <strong className="text-[#00e5ff]">A/D</strong> Steer
                      </span>
                      <span aria-hidden="true" className="text-slate-600">/</span>
                      <span>
                        <strong className="text-[#ff4fa3]">SPACE</strong> Drift
                      </span>
                      <span aria-hidden="true" className="text-slate-600">/</span>
                      <span>
                        <strong className="text-[#ff4fa3]">SHIFT</strong> Nitro
                      </span>
                    </div>
                    <div className="hidden md:block h-4 w-px bg-white/15" />
                  </>
                )}

                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setTouchPadOpen((prev) => !prev)}
                    className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 sm:px-2.5 sm:text-xs focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                      touchPadOpen
                        ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-white'
                        : 'border-white/20 bg-white/5 text-white hover:border-[#00e5ff] hover:text-[#00e5ff]'
                    }`}
                  >
                    <Gamepad2 className="h-3.5 w-3.5" />
                    <span>{touchPadOpen ? 'Touch Pad On' : 'Touch Pad'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleSkinOpen}
                    className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 sm:px-2.5 sm:text-xs focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                      skinOpen
                        ? 'border-[#ff4fa3] bg-[#ff1f8f]/20 text-white'
                        : 'border-white/20 bg-white/5 text-white hover:border-[#ff4fa3] hover:text-[#ff4fa3]'
                    }`}
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <span>Skin</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleCamera}
                    className="flex items-center gap-1 border border-white/20 bg-white/5 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:border-[#00e5ff] hover:text-[#00e5ff] whitespace-nowrap shrink-0 sm:px-2.5 sm:text-xs focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{telemetry.cameraMode === 'chase' ? 'Chase' : 'Cockpit'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onResetCar}
                    className="flex items-center gap-1 border border-white/20 bg-white/5 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:border-[#ff1f8f] hover:text-[#ff4fa3] whitespace-nowrap shrink-0 sm:px-2.5 sm:text-xs focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleAudio}
                    aria-label={telemetry.audioEnabled ? 'Mute sound' : 'Enable sound'}
                    className="flex items-center gap-1 border border-white/20 bg-white/5 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:border-[#00e5ff] hover:text-[#00e5ff] whitespace-nowrap shrink-0 sm:px-2.5 sm:text-xs focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                  >
                    {telemetry.audioEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 text-[#00e5ff]" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>{telemetry.audioEnabled ? 'Sound' : 'Muted'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Desktop Bottom-Right Speedometer (when Touch Pad is hidden) */}
          {!touchPadOpen ? (
            <SpeedometerCard telemetry={telemetry} />
          ) : (
            <div className="hidden lg:block lg:w-60" />
          )}
        </div>
      </div>
    </div>
  );
}
