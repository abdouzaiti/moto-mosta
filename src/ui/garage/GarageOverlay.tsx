import React from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import {
  MOTORCYCLES,
  PAINT_SWATCHES,
  RIM_SWATCHES,
  getMotorcycleById,
} from '../../config/motorcycles';
import type { BikeCustomization, PaintFinish } from '../../config/types';

interface GarageOverlayProps {
  customization: BikeCustomization;
  onChange: (next: BikeCustomization) => void;
  onExit: () => void;
}

const FINISHES: { id: PaintFinish; label: string }[] = [
  { id: 'metallic', label: 'Metallic' },
  { id: 'gloss', label: 'Gloss' },
  { id: 'matte', label: 'Matte' },
];

export const GarageOverlay: React.FC<GarageOverlayProps> = ({
  customization,
  onChange,
  onExit,
}) => {
  const activeSpec = getMotorcycleById(customization.bikeId);

  const selectBike = (bikeId: string) => {
    const spec = getMotorcycleById(bikeId);
    onChange({
      bikeId: spec.id,
      primaryColor: spec.defaultColor,
      accentColor: spec.defaultAccentColor,
      rimColor: spec.defaultRimColor,
      finish: spec.defaultFinish ?? customization.finish,
    });
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar: Back to Road + Active Motorcycle Title & Key Specs */}
      <div className="flex items-start justify-between gap-4">
        <button
          type="button"
          onClick={onExit}
          className="pointer-events-auto h-10 px-4 rounded-lg bg-[#090e18]/85 hover:bg-[#131d2e] border border-white/15 text-sm font-medium text-white flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Road
        </button>

        <div className="pointer-events-auto px-4 py-2.5 rounded-xl bg-[#090e18]/85 border border-white/12 text-right">
          <div className="font-display font-bold text-2xl leading-none text-white">
            {activeSpec.name}
          </div>
          <div className="mt-1 text-xs text-slate-300 flex items-center justify-end gap-2">
            <span>{activeSpec.subtitle}</span>
            <span className="text-white/25">·</span>
            <span className="font-telemetry text-amber-300">{activeSpec.horsepower} HP</span>
            <span className="text-white/25">·</span>
            <span className="font-telemetry text-slate-200">{activeSpec.topSpeedKmh} km/h</span>
            <span className="text-white/25">·</span>
            <span className="font-telemetry text-slate-300">{activeSpec.massKg} kg</span>
          </div>
        </div>
      </div>

      {/* Subtle Orbit Hint */}
      <div className="self-center text-xs text-slate-200/80 bg-[#090e18]/60 px-3 py-1 rounded-md border border-white/10">
        Drag anywhere to inspect motorcycle
      </div>

      {/* Unified Bottom Showroom Dock (Zero center viewport occlusion) */}
      <div className="pointer-events-auto self-center w-full max-w-[1140px] rounded-2xl bg-[#090e18]/90 border border-white/15 p-4 flex flex-col gap-4">
        {/* Motorcycle Fleet Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8 gap-2">
          {MOTORCYCLES.map((bike) => {
            const active = bike.id === customization.bikeId;
            return (
              <button
                key={bike.id}
                type="button"
                onClick={() => selectBike(bike.id)}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-400/15 border-amber-400 text-white'
                    : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                }`}
              >
                <div className="text-sm font-semibold truncate">{bike.name}</div>
                <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <span className="font-telemetry">{bike.displacementCc}cc</span>
                  <span>·</span>
                  <span className="font-telemetry">{bike.topSpeedKmh} km/h</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Customization Controls: Paint, Finish, Rims */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
          {/* Paint Color */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Paint</span>
            {PAINT_SWATCHES.map((swatch) => {
              const selected = customization.primaryColor.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  onClick={() => onChange({ ...customization, primaryColor: swatch.hex })}
                  className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform cursor-pointer ${
                    selected ? 'border-white scale-110' : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                >
                  {selected && (
                    <Check
                      className={`w-3.5 h-3.5 ${
                        swatch.hex === '#e8ecf1' ? 'text-slate-900' : 'text-white'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Paint Finish */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.05] border border-white/10">
            {FINISHES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onChange({ ...customization, finish: f.id })}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  customization.finish === f.id
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Rim Alloy Color */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Rims</span>
            {RIM_SWATCHES.map((rim) => {
              const selected = customization.rimColor.toLowerCase() === rim.hex.toLowerCase();
              return (
                <button
                  key={rim.hex}
                  type="button"
                  title={rim.name}
                  onClick={() => onChange({ ...customization, rimColor: rim.hex })}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    selected ? 'border-amber-400 scale-110' : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ backgroundColor: rim.hex }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
