/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Bomb,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flame,
  Pause,
  Play,
  RefreshCw,
  Rocket,
} from 'lucide-react';
import { SteelVendettaEngine } from './game/engine';
import type { GamePhase, HudSnapshot, WeaponId } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  fps: 0,
  phase: 'drive',
  autoLoop: false,
  paused: false,
  quality: 'high',
  speedKmh: 0,
  activeWeapon: null,
  cooldowns: { mg: 0, missile: 0, napalm: 0, specialty: 0 },
  webglLost: false,
};

interface HoldState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  mg: boolean;
  napalm: boolean;
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(err: Error) {
    return { error: err?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(err: Error, _info: ErrorInfo) {
    this.setState({ error: err?.message || 'Unexpected rendering error' });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-[#231d17] p-6 text-center text-[#f3ece2]">
          <h1 className="font-display text-2xl font-bold tracking-wide">STEEL VENDETTA</h1>
          <p className="mt-2 max-w-sm text-sm text-[#d6c9b6]">
            The 3D scene hit a runtime error: {this.state.error}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

function SteelVendettaApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SteelVendettaEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  const [initError, setInitError] = useState<string | null>(null);

  const keyHold = useRef<HoldState>({
    left: false,
    right: false,
    gas: false,
    brake: false,
    mg: false,
    napalm: false,
  });

  const touchHold = useRef<HoldState>({
    left: false,
    right: false,
    gas: false,
    brake: false,
    mg: false,
    napalm: false,
  });

  const syncControls = () => {
    const k = keyHold.current;
    const t = touchHold.current;
    const throttle = (k.gas || t.gas ? 1 : 0) - (k.brake || t.brake ? 1 : 0);
    const steer = (k.right || t.right ? 1 : 0) - (k.left || t.left ? 1 : 0);
    engineRef.current?.setControls({
      throttle,
      steer,
      fireMg: k.mg || t.mg,
      fireNapalm: k.napalm || t.napalm,
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let instance: SteelVendettaEngine | null = null;

    try {
      instance = new SteelVendettaEngine(
        canvas,
        (snap) => setHud(snap),
        (msg) => setInitError(msg)
      );
      engineRef.current = instance;
      setInitError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setInitError(msg);
    }

    const handleKey = (e: KeyboardEvent, down: boolean) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      const k = keyHold.current;
      let changed = false;

      if (code === 'KeyW' || code === 'ArrowUp') {
        k.gas = down;
        changed = true;
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        k.brake = down;
        changed = true;
      } else if (code === 'KeyA' || code === 'ArrowLeft') {
        k.left = down;
        changed = true;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        k.right = down;
        changed = true;
      } else if (code === 'Space' || code === 'Digit1' || code === 'KeyJ') {
        k.mg = down;
        changed = true;
      } else if (code === 'Digit2' || code === 'KeyF' || code === 'KeyK') {
        if (down) engineRef.current?.triggerWeapon('missile');
      } else if (code === 'Digit3' || code === 'KeyE' || code === 'KeyL') {
        k.napalm = down;
        if (down) engineRef.current?.triggerWeapon('napalm');
        changed = true;
      } else if (code === 'Digit4' || code === 'KeyQ' || code === 'KeyU') {
        if (down) engineRef.current?.triggerWeapon('specialty');
      }

      if (changed) syncControls();
    };

    const onDown = (e: KeyboardEvent) => handleKey(e, true);
    const onUp = (e: KeyboardEvent) => handleKey(e, false);
    const onBlur = () => {
      keyHold.current = { left: false, right: false, gas: false, brake: false, mg: false, napalm: false };
      touchHold.current = { left: false, right: false, gas: false, brake: false, mg: false, napalm: false };
      setPressed({});
      syncControls();
    };

    window.addEventListener('keydown', onDown, { passive: false });
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      instance?.dispose();
      engineRef.current = null;
    };
  }, []);

  const bindHold = (field: keyof HoldState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      touchHold.current[field] = true;
      setPressed((p) => ({ ...p, [field]: true }));
      syncControls();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      touchHold.current[field] = false;
      setPressed((p) => ({ ...p, [field]: false }));
      syncControls();
    },
    onPointerCancel: () => {
      touchHold.current[field] = false;
      setPressed((p) => ({ ...p, [field]: false }));
      syncControls();
    },
    onPointerLeave: () => {
      if (touchHold.current[field]) {
        touchHold.current[field] = false;
        setPressed((p) => ({ ...p, [field]: false }));
        syncControls();
      }
    },
  });

  const handleWeaponTap = (id: WeaponId) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    engineRef.current?.triggerWeapon(id);
    setPressed((p) => ({ ...p, [id]: true }));
    window.setTimeout(() => setPressed((p) => ({ ...p, [id]: false })), 140);
  };

  const switchPhase = (phase: GamePhase) => {
    engineRef.current?.setPhase(phase);
  };

  const toggleAutoLoop = () => {
    engineRef.current?.setAutoLoop(!hud.autoLoop);
  };

  const togglePause = () => {
    engineRef.current?.setPaused(!hud.paused);
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#cfc3b2]">
      {/* Full-viewport Babylon.js 3D canvas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full outline-none touch-none"
        aria-label="STEEL VENDETTA 3D vehicle test viewport"
      />

      {/* WebGL startup/runtime error fallback (keeps UI visible instead of blank black screen) */}
      {(hud.webglLost || initError) && (
        <div className="absolute inset-x-4 top-16 z-50 mx-auto max-w-md rounded-md border border-white/15 bg-[#1b1713]/92 p-4 text-center text-[#f3ece2] backdrop-blur-sm">
          <p className="font-display text-lg font-bold tracking-wide">
            {hud.webglLost ? 'Graphics Context Paused' : '3D Render Error'}
          </p>
          <p className="mt-1 text-xs text-[#cfc4b4]">
            {hud.webglLost
              ? 'The WebGL viewport was interrupted. Reload if it does not recover automatically.'
              : initError}
          </p>
        </div>
      )}

      {/* Top compact bar — single slim row, never covers the truck */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-2.5 pt-2.5 sm:px-4 sm:pt-3">
        {/* Left: title + live FPS readout */}
        <div className="pointer-events-auto flex items-baseline gap-2.5 rounded-md bg-[#1a1612]/72 px-2.5 py-1.5 backdrop-blur-sm">
          <h1 className="font-display whitespace-nowrap text-base font-bold tracking-wide text-[#f4ede2] sm:text-lg">
            STEEL VENDETTA
          </h1>
          <span className="hidden text-xs text-[#cbbda8] sm:inline" aria-hidden="true">·</span>
          <span className="hidden whitespace-nowrap text-xs font-medium text-[#d6c9b6] sm:inline">
            Model 1
          </span>
          <span className="text-xs text-[#cbbda8]/60" aria-hidden="true">·</span>
          <span className="font-mono-num whitespace-nowrap text-xs font-bold text-[#f1c453]">
            {hud.fps} FPS
          </span>
        </div>

        {/* Right: DRIVE / SHOWCASE phase switch + AUTO LOOP + PAUSE/PLAY */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="flex items-center rounded-md bg-[#1a1612]/72 p-0.5 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => switchPhase('drive')}
              className={`touch-btn whitespace-nowrap shrink-0 rounded px-2.5 py-1.5 text-[11px] font-semibold tracking-wide transition-colors sm:text-xs ${
                hud.phase === 'drive'
                  ? 'bg-[#c8963e] text-[#1a1510]'
                  : 'text-[#e7dccb] hover:bg-white/10'
              }`}
            >
              DRIVE
            </button>
            <button
              type="button"
              onClick={() => switchPhase('showcase')}
              className={`touch-btn whitespace-nowrap shrink-0 rounded px-2.5 py-1.5 text-[11px] font-semibold tracking-wide transition-colors sm:text-xs ${
                hud.phase === 'showcase'
                  ? 'bg-[#c8963e] text-[#1a1510]'
                  : 'text-[#e7dccb] hover:bg-white/10'
              }`}
            >
              SHOWCASE
            </button>
          </div>

          <button
            type="button"
            onClick={toggleAutoLoop}
            aria-pressed={hud.autoLoop}
            className={`touch-btn flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-sm transition-colors sm:text-xs ${
              hud.autoLoop
                ? 'bg-[#b7422a] text-[#fff6ea]'
                : 'bg-[#1a1612]/72 text-[#e7dccb] hover:bg-[#1a1612]/88'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${hud.autoLoop && !hud.paused ? 'animate-spin' : ''}`} />
            <span>AUTO LOOP</span>
          </button>

          <button
            type="button"
            onClick={togglePause}
            aria-label={hud.paused ? 'Play' : 'Pause'}
            className="touch-btn flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#1a1612]/72 px-2.5 py-1.5 text-[11px] font-semibold text-[#e7dccb] backdrop-blur-sm transition-colors hover:bg-[#1a1612]/88 sm:text-xs"
          >
            {hud.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{hud.paused ? 'PLAY' : 'PAUSE'}</span>
          </button>
        </div>
      </header>

      {/* SHOWCASE hint (subtle, non-obstructive bottom caption) */}
      {hud.phase === 'showcase' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-4">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              {...bindHold('mg')}
              className="touch-btn relative overflow-hidden rounded-md bg-[#1a1612]/76 px-3 py-2 text-[11px] font-semibold tracking-wide text-[#f4ede2] backdrop-blur-sm active:scale-95"
            >
              MACHINE GUN
            </button>
            <button
              type="button"
              onPointerDown={handleWeaponTap('missile')}
              className="touch-btn relative overflow-hidden rounded-md bg-[#1a1612]/76 px-3 py-2 text-[11px] font-semibold tracking-wide text-[#f4ede2] backdrop-blur-sm active:scale-95"
            >
              MISSILE
            </button>
            <button
              type="button"
              onPointerDown={handleWeaponTap('napalm')}
              className="touch-btn relative overflow-hidden rounded-md bg-[#1a1612]/76 px-3 py-2 text-[11px] font-semibold tracking-wide text-[#f4ede2] backdrop-blur-sm active:scale-95"
            >
              NAPALM
            </button>
            <button
              type="button"
              onPointerDown={handleWeaponTap('specialty')}
              className="touch-btn relative overflow-hidden rounded-md bg-[#1a1612]/76 px-3 py-2 text-[11px] font-semibold tracking-wide text-[#f4ede2] backdrop-blur-sm active:scale-95"
            >
              SPECIALTY
            </button>
          </div>
          <p className="text-xs font-medium text-[#2c241c]/80">
            Drag to orbit · Pinch or scroll to zoom
          </p>
        </div>
      )}

      {/* DRIVE mode phone-first controls — compact, anchored cleanly below the truck */}
      {hud.phase === 'drive' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 px-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-4">
          {/* Four clearly labeled weapon buttons */}
          <div className="pointer-events-auto mx-auto grid w-full max-w-[520px] grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              {...bindHold('mg')}
              className={`touch-btn relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border px-1.5 py-1.5 text-center backdrop-blur-sm transition-transform active:scale-95 ${
                pressed.mg
                  ? 'border-[#e8b85b] bg-[#c8963e]/90 text-[#19140f]'
                  : 'border-white/15 bg-[#1a1612]/76 text-[#f4ede2]'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-none tracking-wide sm:text-[11px]">
                MACHINE GUN
              </span>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[#f1c453] origin-left"
                style={{ transform: `scaleX(${hud.cooldowns.mg})` }}
              />
            </button>

            <button
              type="button"
              onPointerDown={handleWeaponTap('missile')}
              className={`touch-btn relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border px-1.5 py-1.5 text-center backdrop-blur-sm transition-transform active:scale-95 ${
                pressed.missile
                  ? 'border-[#e8b85b] bg-[#b7422a]/90 text-[#fff6ea]'
                  : 'border-white/15 bg-[#1a1612]/76 text-[#f4ede2]'
              }`}
            >
              <Rocket className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-none tracking-wide sm:text-[11px]">
                MISSILE
              </span>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[#f18f3d] origin-left"
                style={{ transform: `scaleX(${hud.cooldowns.missile})` }}
              />
            </button>

            <button
              type="button"
              onPointerDown={handleWeaponTap('napalm')}
              className={`touch-btn relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border px-1.5 py-1.5 text-center backdrop-blur-sm transition-transform active:scale-95 ${
                pressed.napalm
                  ? 'border-[#f1a04c] bg-[#d0581d]/90 text-[#fff6ea]'
                  : 'border-white/15 bg-[#1a1612]/76 text-[#f4ede2]'
              }`}
            >
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-none tracking-wide sm:text-[11px]">
                NAPALM
              </span>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[#ff7326] origin-left"
                style={{ transform: `scaleX(${hud.cooldowns.napalm})` }}
              />
            </button>

            <button
              type="button"
              onPointerDown={handleWeaponTap('specialty')}
              className={`touch-btn relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border px-1.5 py-1.5 text-center backdrop-blur-sm transition-transform active:scale-95 ${
                pressed.specialty
                  ? 'border-[#e8b85b] bg-[#9c3222]/90 text-[#fff6ea]'
                  : 'border-white/15 bg-[#1a1612]/76 text-[#f4ede2]'
              }`}
            >
              <Bomb className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-none tracking-wide sm:text-[11px]">
                SPECIALTY
              </span>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[#e65536] origin-left"
                style={{ transform: `scaleX(${hud.cooldowns.specialty})` }}
              />
            </button>
          </div>

          {/* Left/Right steering & Brake/Gas driving controls */}
          <div className="flex items-end justify-between gap-2">
            {/* Steer pad */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Steer left"
                {...bindHold('left')}
                className={`touch-btn flex h-12 w-14 items-center justify-center rounded-md border backdrop-blur-sm transition-transform active:scale-95 sm:h-13 sm:w-16 ${
                  pressed.left
                    ? 'border-[#e8b85b] bg-[#c8963e]/90 text-[#19140f]'
                    : 'border-white/15 bg-[#1a1612]/72 text-[#f4ede2]'
                }`}
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label="Steer right"
                {...bindHold('right')}
                className={`touch-btn flex h-12 w-14 items-center justify-center rounded-md border backdrop-blur-sm transition-transform active:scale-95 sm:h-13 sm:w-16 ${
                  pressed.right
                    ? 'border-[#e8b85b] bg-[#c8963e]/90 text-[#19140f]'
                    : 'border-white/15 bg-[#1a1612]/72 text-[#f4ede2]'
                }`}
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>

            {/* Quiet keyboard hint on larger screens */}
            <span className="hidden text-[11px] font-medium text-[#2c241c]/70 md:inline">
              WASD / Arrows · 1 MG · 2 Missile · 3 Napalm · 4 Mortar
            </span>

            {/* Pedals: Brake/Reverse & Gas */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Brake or reverse"
                {...bindHold('brake')}
                className={`touch-btn flex h-12 min-w-[64px] items-center justify-center rounded-md border px-3 text-xs font-bold tracking-wide backdrop-blur-sm transition-transform active:scale-95 sm:h-13 sm:min-w-[74px] ${
                  pressed.brake
                    ? 'border-[#e6694a] bg-[#a83524]/92 text-[#fff6ea]'
                    : 'border-white/15 bg-[#1a1612]/72 text-[#f4ede2]'
                }`}
              >
                BRAKE
              </button>
              <button
                type="button"
                aria-label="Gas throttle"
                {...bindHold('gas')}
                className={`touch-btn flex h-12 min-w-[68px] items-center justify-center rounded-md border px-3 text-xs font-bold tracking-wide backdrop-blur-sm transition-transform active:scale-95 sm:h-13 sm:min-w-[82px] ${
                  pressed.gas
                    ? 'border-[#e8b85b] bg-[#c8963e]/92 text-[#19140f]'
                    : 'border-white/15 bg-[#1a1612]/76 text-[#f4ede2]'
                }`}
              >
                GAS
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <SceneErrorBoundary>
      <SteelVendettaApp />
    </SceneErrorBoundary>
  );
}
