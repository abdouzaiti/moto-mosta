import React, { useEffect, useRef } from 'react';
import type { TelemetryData } from '../../config/types';
import type { RoadNetwork } from '../../game/world/RoadNetwork';

interface MinimapHUDProps {
  roadNetwork: RoadNetwork | null;
  telemetry: TelemetryData;
}

const MAP_SIZE = 152;
const MAP_RADIUS = MAP_SIZE / 2;
const VIEW_SCALE = 0.25; // Pixels per world meter (~300m radar radius)

export const MinimapHUD: React.FC<MinimapHUDProps> = ({ roadNetwork, telemetry }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !roadNetwork) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== MAP_SIZE * dpr) {
      canvas.width = MAP_SIZE * dpr;
      canvas.height = MAP_SIZE * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);

    // Circular radar clip mask
    ctx.beginPath();
    ctx.arc(MAP_RADIUS, MAP_RADIUS, MAP_RADIUS - 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 16, 26, 0.72)';
    ctx.fill();
    ctx.clip();

    const px = telemetry.positionX;
    const pz = telemetry.positionZ;
    // Rotate map so player heading always points straight UP (Forza radar feel)
    const heading = telemetry.headingRad;

    ctx.save();
    ctx.translate(MAP_RADIUS, MAP_RADIUS);
    ctx.rotate(heading - Math.PI);

    // Subtle sea tint to the south (z > 305) & east (x > 665)
    ctx.fillStyle = 'rgba(14, 92, 128, 0.32)';
    ctx.fillRect(
      (-800 - px) * VIEW_SCALE,
      (305 - pz) * VIEW_SCALE,
      1900 * VIEW_SCALE,
      600 * VIEW_SCALE,
    );
    ctx.fillRect(
      (665 - px) * VIEW_SCALE,
      (-500 - pz) * VIEW_SCALE,
      600 * VIEW_SCALE,
      900 * VIEW_SCALE,
    );

    // Draw interconnected road splines
    for (const spline of roadNetwork.splines) {
      if (spline.points.length < 2) continue;
      ctx.beginPath();
      spline.points.forEach((pt, idx) => {
        const sx = (pt.x - px) * VIEW_SCALE;
        const sy = (pt.z - pz) * VIEW_SCALE;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      if (spline.closed) ctx.closePath();

      // Road outer outline
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = spline.id === 'grand_loop' ? 7.5 : 5.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Road inner ribbon
      ctx.strokeStyle = spline.id === 'grand_loop' ? 'rgba(226, 232, 240, 0.82)' : 'rgba(148, 163, 184, 0.72)';
      ctx.lineWidth = spline.id === 'grand_loop' ? 4.5 : 3.2;
      ctx.stroke();
    }

    // Draw POI markers (Gas stations = amber, Cafes = coral, Viewpoints = sky)
    for (const poi of roadNetwork.pois) {
      const mx = (poi.x - px) * VIEW_SCALE;
      const my = (poi.z - pz) * VIEW_SCALE;
      if (mx * mx + my * my > (MAP_RADIUS + 8) * (MAP_RADIUS + 8)) continue;

      ctx.beginPath();
      ctx.arc(mx, my, poi.type === 'gas_station' ? 4.2 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle =
        poi.type === 'gas_station'
          ? '#f59e0b'
          : poi.type === 'cafe'
            ? '#fb7185'
            : poi.type === 'village'
              ? '#34d399'
              : '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.restore();

    // Fixed Player Directional Chevron at center
    ctx.save();
    ctx.translate(MAP_RADIUS, MAP_RADIUS);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // North compass indicator orbiting perimeter
    const northAngle = heading - Math.PI - Math.PI / 2;
    const nx = MAP_RADIUS + Math.cos(northAngle) * (MAP_RADIUS - 11);
    const ny = MAP_RADIUS + Math.sin(northAngle) * (MAP_RADIUS - 11);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);

    // Crisp outer rim
    ctx.beginPath();
    ctx.arc(MAP_RADIUS, MAP_RADIUS, MAP_RADIUS - 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }, [roadNetwork, telemetry.positionX, telemetry.positionZ, telemetry.headingRad]);

  return (
    <div className="pointer-events-none select-none flex flex-col items-start gap-1">
      <div className="relative w-[104px] h-[104px] sm:w-[148px] sm:h-[148px] [@media(max-height:540px)]:w-[84px] [@media(max-height:540px)]:h-[84px]">
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>
      <div className="px-2 py-0.5 [@media(max-height:540px)]:px-1.5 [@media(max-height:540px)]:py-0.5 rounded bg-[#080c14]/75 border border-white/10 text-[10px] sm:text-[11px] [@media(max-height:540px)]:text-[9px] text-slate-300 flex items-center gap-1.5">
        <span className="font-medium text-white truncate max-w-[96px] sm:max-w-[140px] [@media(max-height:540px)]:max-w-[82px]">
          {telemetry.currentZone}
        </span>
        <span className="text-white/25 [@media(max-height:540px)]:hidden">·</span>
        <span className="font-telemetry text-slate-300 [@media(max-height:540px)]:hidden">
          {telemetry.distanceTraveledKm.toFixed(1)} km
        </span>
      </div>
    </div>
  );
};
