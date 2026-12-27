import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { useEffect, useRef, useState } from 'react';

import { buildArena, type ArenaSceneHandle } from './arena/arena1';

function computeHardwareScalingLevel(): number {
  const dpr = window.devicePixelRatio || 1;
  const isMobile =
    /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) ||
    window.innerWidth <= 900;
  // Cap render resolution on phones (<= 1.0–1.25x effective DPR) and desktop (<= 1.5x)
  const maxDpr = isMobile ? 1.15 : 1.5;
  const effectiveDpr = Math.min(dpr, maxDpr);
  return Math.max(0.67, dpr / effectiveDpr);
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const arenaRef = useRef<ArenaSceneHandle | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [markersVisible, setMarkersVisible] = useState<boolean>(true);
  const [contextLost, setContextLost] = useState<boolean>(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Engine(canvas, true, {
      preserveDrawingBuffer: false,
      stencil: false,
      powerPreference: 'high-performance',
      adaptToDeviceRatio: true,
    });
    engine.setHardwareScalingLevel(computeHardwareScalingLevel());

    const scene = new Scene(engine);
    scene.skipPointerMovePicking = true;

    // Hero establishing camera framing the entire industrial yard, overpass & jump gap
    const camera = new ArcRotateCamera(
      'preview_camera',
      -Math.PI * 0.32,
      Math.PI * 0.33,
      152,
      new Vector3(0, 4, 8),
      scene,
    );
    camera.lowerBetaLimit = 0.12;
    camera.upperBetaLimit = Math.PI * 0.485;
    camera.lowerRadiusLimit = 12;
    camera.upperRadiusLimit = 320;
    camera.wheelPrecision = 2.4;
    camera.panningSensibility = 22;
    camera.inertia = 0.88;
    camera.minZ = 0.8;
    camera.maxZ = 1600;
    camera.attachControl(canvas, true);

    const arena = buildArena(scene);
    arenaRef.current = arena;

    // Optional WASD / Arrow / Q-E free-fly panning layered cleanly onto the orbit camera
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    const onBlur = () => keys.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      engine.setHardwareScalingLevel(computeHardwareScalingLevel());
      engine.resize();
    };
    window.addEventListener('resize', onResize);

    const forward = new Vector3();
    const right = new Vector3();
    const move = new Vector3();

    let elapsedSec = 0;
    let lastFpsSample = performance.now();
    let frameCount = 0;

    engine.runRenderLoop(() => {
      const dt = Math.min(0.05, engine.getDeltaTime() * 0.001);
      elapsedSec += dt;

      // Smooth keyboard fly-pan (relative to camera facing)
      if (keys.size > 0) {
        move.set(0, 0, 0);
        camera.getDirectionToRef(Vector3.Forward(), forward);
        forward.y = 0;
        if (forward.lengthSquared() > 0.0001) forward.normalize();
        Vector3.CrossToRef(Vector3.Up(), forward, right);
        if (right.lengthSquared() > 0.0001) right.normalize();

        if (keys.has('KeyW') || keys.has('ArrowUp')) move.addInPlace(forward);
        if (keys.has('KeyS') || keys.has('ArrowDown')) move.subtractInPlace(forward);
        if (keys.has('KeyD') || keys.has('ArrowRight')) move.addInPlace(right);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) move.subtractInPlace(right);
        if (keys.has('KeyE')) move.y += 1;
        if (keys.has('KeyQ')) move.y -= 1;

        if (move.lengthSquared() > 0) {
          move.normalize();
          const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 130 : 68) * dt;
          camera.target.addInPlaceFromFloats(move.x * speed, move.y * speed * 0.65, move.z * speed);
          camera.target.x = Math.max(-135, Math.min(135, camera.target.x));
          camera.target.z = Math.max(-135, Math.min(135, camera.target.z));
          camera.target.y = Math.max(0.5, Math.min(55, camera.target.y));
        }
      }

      arena.updateMarkers(elapsedSec);
      scene.render();

      frameCount += 1;
      const now = performance.now();
      if (now - lastFpsSample >= 350) {
        const measured = Math.round((frameCount * 1000) / (now - lastFpsSample));
        setFps(measured);
        frameCount = 0;
        lastFpsSample = now;
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      arena.dispose();
      arenaRef.current = null;
      scene.dispose();
      engine.dispose();
    };
  }, []);

  const handleToggleMarkers = () => {
    const next = !markersVisible;
    setMarkersVisible(next);
    arenaRef.current?.setMarkersVisible(next);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#2b4a6f]">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none outline-none"
        aria-label="STEEL VENDETTA Arena 1 3D preview"
      />

      {/* FPS counter (top center) */}
      <div
        className="pointer-events-none fixed left-1/2 top-4 z-10 -translate-x-1/2 rounded-md border border-white/15 bg-black/50 px-3.5 py-1.5 text-sm font-bold tracking-wider text-white backdrop-blur-sm font-mono-data"
        aria-live="polite"
      >
        {fps} FPS
      </div>

      {/* Marker toggle button */}
      <button
        type="button"
        onClick={handleToggleMarkers}
        className="fixed right-4 top-4 z-10 cursor-pointer whitespace-nowrap rounded-md border border-white/20 bg-black/55 px-4 py-2 text-xs font-semibold tracking-wide text-white backdrop-blur-sm transition-colors duration-150 hover:bg-black/75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
      >
        {markersVisible ? 'Hide Markers' : 'Show Markers'}
      </button>

      {contextLost && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/80 text-sm font-semibold text-white">
          WebGL context lost — restoring view…
        </div>
      )}
    </div>
  );
}
