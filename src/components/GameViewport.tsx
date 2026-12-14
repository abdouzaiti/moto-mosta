import React, { useEffect, useRef, useState } from 'react';
import type {
  BikeCustomization,
  GameMode,
  GameSettings,
  TelemetryData,
} from '../config/types';
import { GameEngine } from '../game/engine/GameEngine';

interface GameViewportProps {
  initialSettings: GameSettings;
  initialCustomization: BikeCustomization;
  initialOdometerKm: number;
  onEngineReady: (engine: GameEngine) => void;
  onTelemetry: (telemetry: TelemetryData) => void;
  onModeChange: (mode: GameMode) => void;
  onNotification: (msg: string) => void;
}

/**
 * Isolated WebGL canvas host component. Initializes GameEngine once inside a dedicated
 * empty ref container so React HUD state changes never rebuild or tear down the 3D scene.
 */
export const GameViewport: React.FC<GameViewportProps> = ({
  initialSettings,
  initialCustomization,
  initialOdometerKm,
  onEngineReady,
  onTelemetry,
  onModeChange,
  onNotification,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const callbacksRef = useRef({
    onEngineReady,
    onTelemetry,
    onModeChange,
    onNotification,
  });
  callbacksRef.current = {
    onEngineReady,
    onTelemetry,
    onModeChange,
    onNotification,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new GameEngine(
      el,
      initialSettings,
      initialCustomization,
      initialOdometerKm,
      {
        onTelemetry: (t) => callbacksRef.current.onTelemetry(t),
        onModeChange: (m) => callbacksRef.current.onModeChange(m),
        onNotification: (msg) => callbacksRef.current.onNotification(msg),
        onWebGLContextLost: () => setContextLost(true),
      },
    );

    callbacksRef.current.onEngineReady(engine);

    return () => {
      engine.dispose();
    };
    // Mount 3D engine strictly once on initial load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 w-full h-full bg-[#070b12]">
      <div ref={containerRef} className="w-full h-full" />
      {contextLost && (
        <div className="fixed inset-0 z-50 bg-[#070b12]/95 flex flex-col items-center justify-center p-6 text-center">
          <h2 className="font-display text-3xl font-bold text-white">
            Graphics Context Interrupted
          </h2>
          <p className="text-sm text-slate-300 mt-2 max-w-md">
            Your browser reset WebGL rendering. Reload the page to continue riding MotoHorizon.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 px-5 py-2.5 rounded-lg bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Reload Game
          </button>
        </div>
      )}
    </div>
  );
};
