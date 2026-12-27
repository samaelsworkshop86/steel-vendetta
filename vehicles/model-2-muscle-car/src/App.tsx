/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Crosshair,
  Rocket,
  Flame,
  Zap,
} from 'lucide-react';
import { VendettaEngine } from './game/engine';
import type { ControlInput, HudSnapshot, ViewerPhase, WeaponId } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  fps: 0,
  speedKmh: 0,
  phase: 'drive',
  autoLoop: false,
  paused: false,
  lowQuality: false,
  targetsDestroyed: 0,
  targetsAlive: 20,
  targetsTotal: 20,
  cooldowns: { mg: 0, missile: 0, napalm: 0, specialty: 0 },
  activeWeapon: null,
  errorMessage: null,
};

const WEAPONS: Array<{
  id: WeaponId;
  label: string;
  keyHint: string;
  accent: string;
  activeBg: string;
  hold: boolean;
}> = [
  {
    id: 'mg',
    label: 'MACHINE GUN',
    keyHint: 'Space / 1',
    accent: 'bg-amber-400',
    activeBg: 'bg-amber-500/35 border-amber-400/90 text-amber-100',
    hold: true,
  },
  {
    id: 'missile',
    label: 'MISSILE',
    keyHint: 'E / 2',
    accent: 'bg-red-500',
    activeBg: 'bg-red-500/35 border-red-400/90 text-red-100',
    hold: false,
  },
  {
    id: 'napalm',
    label: 'NAPALM',
    keyHint: 'Q / 3',
    accent: 'bg-orange-500',
    activeBg: 'bg-orange-500/35 border-orange-400/90 text-orange-100',
    hold: false,
  },
  {
    id: 'specialty',
    label: 'SPECIALTY',
    keyHint: 'F / 4',
    accent: 'bg-yellow-400',
    activeBg: 'bg-yellow-500/35 border-yellow-300/90 text-yellow-50',
    hold: false,
  },
];

function WeaponIcon({ id }: { id: WeaponId }) {
  if (id === 'mg') return <Crosshair className="w-4 h-4 shrink-0" />;
  if (id === 'missile') return <Rocket className="w-4 h-4 shrink-0" />;
  if (id === 'napalm') return <Flame className="w-4 h-4 shrink-0" />;
  return <Zap className="w-4 h-4 shrink-0" />;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VendettaEngine | null>(null);
  const activePointersRef = useRef<Map<number, keyof ControlInput>>(new Map());

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [pressed, setPressed] = useState<Partial<Record<keyof ControlInput, boolean>>>({});
  const [initError, setInitError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Guarantee exactly ONE Babylon engine exists on this canvas (safe under React StrictMode remounts & retries)
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }

    let instance: VendettaEngine | null = null;
    try {
      instance = new VendettaEngine(canvas, (snapshot) => {
        setHud(snapshot);
      });
      engineRef.current = instance;
      setInitError(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : typeof err === 'string' && err.trim()
            ? err
            : 'Unable to initialize 3D WebGL view.';
      setInitError(msg);
    }

    return () => {
      activePointersRef.current.clear();
      if (instance) {
        instance.dispose();
        instance = null;
      }
      if (engineRef.current) {
        engineRef.current.dispose();
        engineRef.current = null;
      }
    };
  }, [retryCount]);

  const syncControl = useCallback((key: keyof ControlInput, down: boolean) => {
    engineRef.current?.setTouchInput({ [key]: down });
    setPressed((prev) => (prev[key] === down ? prev : { ...prev, [key]: down }));
  }, []);

  const releasePointer = useCallback(
    (pointerId: number) => {
      const map = activePointersRef.current;
      const key = map.get(pointerId);
      if (!key) return;
      map.delete(pointerId);
      // Only clear key if no other pointer is still holding the same control
      let stillHeld = false;
      map.forEach((v) => {
        if (v === key) stillHeld = true;
      });
      if (!stillHeld) {
        syncControl(key, false);
      }
    },
    [syncControl],
  );

  useEffect(() => {
    const onGlobalUp = (e: PointerEvent) => {
      releasePointer(e.pointerId);
    };
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
    };
  }, [releasePointer]);

  const bindHold = (key: keyof ControlInput, fireImmediate = false) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Fallback if capture is unavailable on synthetic events
      }
      activePointersRef.current.set(e.pointerId, key);
      syncControl(key, true);
      if (fireImmediate && (key === 'mg' || key === 'missile' || key === 'napalm' || key === 'specialty')) {
        engineRef.current?.fireWeaponOnce(key);
      }
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      releasePointer(e.pointerId);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => {
      releasePointer(e.pointerId);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const handlePhase = (phase: ViewerPhase) => {
    engineRef.current?.setPhase(phase);
  };

  const handleAutoLoop = () => {
    engineRef.current?.setAutoLoop(!hud.autoLoop);
  };

  const handlePauseToggle = () => {
    engineRef.current?.setPaused(!hud.paused);
  };

  const handleReset = () => {
    engineRef.current?.resetVehicle();
  };

  const activeError = initError || hud.errorMessage;

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#b9bdc2] select-none">
      {/* Full-viewport Babylon.js Canvas */}
      <canvas ref={canvasRef} className="w-full h-full block touch-none" />

      {/* Top Bar — compact, never covers the car or driving controls */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 pt-safe-offset px-2.5 sm:px-4">
        <div className="pointer-events-auto mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-1.5 sm:gap-3 rounded-lg bg-[#14161a]/78 backdrop-blur-sm border border-white/14 px-2.5 py-1.5 text-[#f4f1ea]">
          {/* Title & unboxed metadata */}
          <div className="flex items-baseline gap-2 min-w-0 shrink-0">
            <h1 className="font-display text-base sm:text-lg font-bold tracking-wider leading-none whitespace-nowrap">
              STEEL VENDETTA
            </h1>
            <span className="hidden sm:inline text-[11px] font-medium text-neutral-400 whitespace-nowrap">
              Model 2
            </span>
          </div>

          {/* Phase + Auto Loop + Pause + Reset + FPS */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* DRIVE / SHOWCASE segmented toggle */}
            <div className="flex items-center rounded bg-black/45 p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => handlePhase('drive')}
                className={`hud-btn px-2 py-1 text-[11px] font-display font-bold tracking-wide rounded-sm whitespace-nowrap shrink-0 cursor-pointer ${
                  hud.phase === 'drive'
                    ? 'bg-orange-500 text-neutral-950'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                DRIVE
              </button>
              <button
                type="button"
                onClick={() => handlePhase('showcase')}
                className={`hud-btn px-2 py-1 text-[11px] font-display font-bold tracking-wide rounded-sm whitespace-nowrap shrink-0 cursor-pointer ${
                  hud.phase === 'showcase'
                    ? 'bg-orange-500 text-neutral-950'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                SHOWCASE
              </button>
            </div>

            {/* AUTO LOOP toggle */}
            <button
              type="button"
              onClick={handleAutoLoop}
              aria-pressed={hud.autoLoop}
              className={`hud-btn px-2 py-1 text-[11px] font-display font-bold tracking-wide rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                hud.autoLoop
                  ? 'bg-amber-400/90 border-amber-300 text-neutral-950'
                  : 'bg-black/40 border-white/15 text-neutral-200 hover:bg-white/10'
              }`}
            >
              AUTO LOOP
            </button>

            {/* PAUSE / PLAY button */}
            <button
              type="button"
              onClick={handlePauseToggle}
              aria-label={hud.paused ? 'Play simulation' : 'Pause simulation'}
              className={`hud-btn flex items-center gap-1 px-2 py-1 text-[11px] font-display font-bold tracking-wide rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                hud.paused
                  ? 'bg-red-500/85 border-red-300 text-white'
                  : 'bg-black/40 border-white/15 text-neutral-200 hover:bg-white/10'
              }`}
            >
              {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span className="hidden xs:inline sm:inline">{hud.paused ? 'PLAY' : 'PAUSE'}</span>
            </button>

            {/* Reset vehicle & targets */}
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset vehicle and targets"
              title="Reset vehicle & targets (R)"
              className="hud-btn flex items-center justify-center p-1.5 rounded border border-white/15 bg-black/40 text-neutral-200 hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {/* Real on-screen FPS readout (unboxed tabular numeral) */}
            <div className="pl-1.5 sm:pl-2 border-l border-white/15 flex items-baseline gap-1 font-mono tabular-nums whitespace-nowrap shrink-0">
              <span
                className={`text-xs sm:text-sm font-semibold ${
                  hud.fps >= 30 ? 'text-amber-300' : 'text-red-400'
                }`}
              >
                {hud.fps}
              </span>
              <span className="text-[10px] text-neutral-400">
                FPS{hud.lowQuality ? ' · LQ' : ''}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Bottom Controls — DRIVE mode */}
      {hud.phase === 'drive' && (
        <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 pb-safe-offset px-2.5 sm:px-5">
          <div className="mx-auto max-w-[1440px] flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            {/* Desktop/Tablet Left Steering Cluster */}
            <div className="pointer-events-auto hidden sm:flex items-center gap-2">
              <button
                type="button"
                aria-label="Steer Left"
                data-active={!!pressed.left}
                {...bindHold('left')}
                className={`hud-btn w-14 h-14 rounded-lg border flex items-center justify-center cursor-pointer ${
                  pressed.left
                    ? 'bg-orange-500/50 border-orange-300 text-white'
                    : 'bg-[#14161a]/75 border-white/18 text-neutral-100 backdrop-blur-sm hover:bg-[#1e2128]/85'
                }`}
              >
                <ChevronLeft className="w-7 h-7" />
              </button>
              <button
                type="button"
                aria-label="Steer Right"
                data-active={!!pressed.right}
                {...bindHold('right')}
                className={`hud-btn w-14 h-14 rounded-lg border flex items-center justify-center cursor-pointer ${
                  pressed.right
                    ? 'bg-orange-500/50 border-orange-300 text-white'
                    : 'bg-[#14161a]/75 border-white/18 text-neutral-100 backdrop-blur-sm hover:bg-[#1e2128]/85'
                }`}
              >
                <ChevronRight className="w-7 h-7" />
              </button>
            </div>

            {/* 4 Weapon Buttons — clearly labeled, accessible on both phone and desktop */}
            <div className="pointer-events-auto w-full sm:w-auto flex flex-col items-center gap-1.5">
              {/* Quiet inline vehicle telemetry line */}
              <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono tabular-nums text-neutral-900/80 bg-white/55 backdrop-blur-xs px-2.5 py-0.5 rounded">
                <span className="font-semibold">{hud.speedKmh} km/h</span>
                <span aria-hidden="true">·</span>
                <span>Hits {hud.targetsDestroyed}</span>
                <span aria-hidden="true">·</span>
                <span>WASD / Arrows</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 sm:gap-2 w-full sm:w-auto">
                {WEAPONS.map((w) => {
                  const cd = hud.cooldowns[w.id];
                  const isActive = !!pressed[w.id] || hud.activeWeapon === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      data-active={isActive}
                      {...bindHold(w.id, true)}
                      className={`hud-btn relative overflow-hidden min-h-[48px] sm:min-w-[106px] px-1.5 sm:px-3 py-1.5 rounded-lg border backdrop-blur-sm flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                        isActive
                          ? w.activeBg
                          : 'bg-[#14161a]/80 border-white/18 text-neutral-100 hover:bg-[#1f2229]/90'
                      }`}
                    >
                      <WeaponIcon id={w.id} />
                      <span className="font-display text-[11px] sm:text-xs font-bold tracking-wide leading-none whitespace-nowrap">
                        {w.id === 'napalm' && cd > 0.02
                          ? `${(cd * 1.65).toFixed(1)}s`
                          : w.label}
                      </span>
                      <span className="hidden sm:inline text-[9px] font-mono text-neutral-400 leading-none">
                        {w.keyHint}
                      </span>
                      {/* Compositor-only cooldown progress bar */}
                      <span
                        aria-hidden="true"
                        className={`absolute bottom-0 left-0 right-0 h-[3px] origin-left ${w.accent}`}
                        style={{ transform: `scaleX(${Math.max(0, 1 - cd)})` }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Desktop/Tablet Right Brake & Gas Pedals */}
            <div className="pointer-events-auto hidden sm:flex items-center gap-2">
              <button
                type="button"
                aria-label="Brake or Reverse"
                data-active={!!pressed.brake}
                {...bindHold('brake')}
                className={`hud-btn w-14 h-14 rounded-lg border flex flex-col items-center justify-center cursor-pointer ${
                  pressed.brake
                    ? 'bg-red-500/60 border-red-300 text-white'
                    : 'bg-[#14161a]/75 border-white/18 text-neutral-100 backdrop-blur-sm hover:bg-[#1e2128]/85'
                }`}
              >
                <ChevronDown className="w-6 h-6 -mb-1" />
                <span className="font-display text-[10px] font-bold tracking-wider">REV</span>
              </button>
              <button
                type="button"
                aria-label="Gas Accelerate"
                data-active={!!pressed.gas}
                {...bindHold('gas')}
                className={`hud-btn w-16 h-14 rounded-lg border flex flex-col items-center justify-center cursor-pointer ${
                  pressed.gas
                    ? 'bg-amber-500/75 border-amber-200 text-neutral-950'
                    : 'bg-orange-500/85 border-orange-300/70 text-neutral-950 backdrop-blur-sm hover:bg-orange-400'
                }`}
              >
                <ChevronUp className="w-6 h-6 -mb-1" />
                <span className="font-display text-[11px] font-bold tracking-wider">GAS</span>
              </button>
            </div>

            {/* Phone-only bottom steering + speed + pedals row */}
            <div className="pointer-events-auto flex sm:hidden items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Steer Left"
                  data-active={!!pressed.left}
                  {...bindHold('left')}
                  className={`hud-btn w-14 h-14 rounded-lg border flex items-center justify-center ${
                    pressed.left
                      ? 'bg-orange-500/55 border-orange-300 text-white'
                      : 'bg-[#14161a]/80 border-white/18 text-neutral-100 backdrop-blur-sm'
                  }`}
                >
                  <ChevronLeft className="w-7 h-7" />
                </button>
                <button
                  type="button"
                  aria-label="Steer Right"
                  data-active={!!pressed.right}
                  {...bindHold('right')}
                  className={`hud-btn w-14 h-14 rounded-lg border flex items-center justify-center ${
                    pressed.right
                      ? 'bg-orange-500/55 border-orange-300 text-white'
                      : 'bg-[#14161a]/80 border-white/18 text-neutral-100 backdrop-blur-sm'
                  }`}
                >
                  <ChevronRight className="w-7 h-7" />
                </button>
              </div>

              <div className="flex flex-col items-center justify-center text-center font-mono tabular-nums text-neutral-900 bg-white/55 backdrop-blur-xs rounded px-2 py-1">
                <span className="text-sm font-semibold leading-none">{hud.speedKmh}</span>
                <span className="text-[9px] text-neutral-700 leading-tight">KM/H</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Brake or Reverse"
                  data-active={!!pressed.brake}
                  {...bindHold('brake')}
                  className={`hud-btn w-14 h-14 rounded-lg border flex flex-col items-center justify-center ${
                    pressed.brake
                      ? 'bg-red-500/65 border-red-300 text-white'
                      : 'bg-[#14161a]/80 border-white/18 text-neutral-100 backdrop-blur-sm'
                  }`}
                >
                  <ChevronDown className="w-6 h-6 -mb-1" />
                  <span className="font-display text-[10px] font-bold tracking-wider">REV</span>
                </button>
                <button
                  type="button"
                  aria-label="Gas Accelerate"
                  data-active={!!pressed.gas}
                  {...bindHold('gas')}
                  className={`hud-btn w-14 h-14 rounded-lg border flex flex-col items-center justify-center ${
                    pressed.gas
                      ? 'bg-amber-400 border-amber-100 text-neutral-950'
                      : 'bg-orange-500/90 border-orange-300/70 text-neutral-950 backdrop-blur-sm'
                  }`}
                >
                  <ChevronUp className="w-6 h-6 -mb-1" />
                  <span className="font-display text-[10px] font-bold tracking-wider">GAS</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle hint in SHOWCASE mode */}
      {hud.phase === 'showcase' && (
        <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 pb-safe-offset flex justify-center px-4">
          <div className="rounded bg-[#14161a]/75 backdrop-blur-sm border border-white/12 px-3 py-1.5 text-xs text-neutral-200 tracking-wide">
            Showcase view · Drag to orbit · Pinch or scroll to zoom
          </div>
        </div>
      )}

      {/* Error banner — only shown if WebGL fails or context is lost */}
      {activeError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="max-w-sm w-full rounded-lg bg-[#181a1f] border border-red-400/40 p-5 text-neutral-100">
            <h2 className="font-display text-lg font-bold tracking-wide text-red-300 mb-1">
              Display Unavailable
            </h2>
            <p className="text-sm text-neutral-300 mb-4">{activeError}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setInitError(null);
                  setRetryCount((c) => c + 1);
                }}
                className="hud-btn px-4 py-2 rounded bg-orange-500 text-neutral-950 font-display text-sm font-bold tracking-wide cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="hud-btn px-4 py-2 rounded border border-white/20 bg-white/5 text-neutral-200 font-display text-sm font-bold tracking-wide cursor-pointer hover:bg-white/10"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
