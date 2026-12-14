import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameViewport } from './components/GameViewport';
import { TitleOverlay } from './components/TitleOverlay';
import type {
  BikeCustomization,
  ControlInput,
  GameMode,
  GameSettings,
  TelemetryData,
  WeatherType,
  WorldPOI,
} from './config/types';
import type { GameEngine } from './game/engine/GameEngine';
import { useFullscreen } from './hooks/useFullscreen';
import { GarageOverlay } from './ui/garage/GarageOverlay';
import { MinimapHUD } from './ui/hud/MinimapHUD';
import { MobileControls } from './ui/hud/MobileControls';
import { TachometerHUD } from './ui/hud/TachometerHUD';
import { TopOverlayHUD } from './ui/hud/TopOverlayHUD';
import { PauseMenu } from './ui/menus/PauseMenu';
import {
  loadCustomization,
  loadOdometerKm,
  loadSettings,
  saveCustomization,
  saveOdometerKm,
  saveSettings,
} from './utils/storage';

const INITIAL_TELEMETRY: TelemetryData = {
  speedKmh: 0,
  rpm: 1350,
  maxRpm: 15000,
  redlineRpm: 13800,
  gear: 0,
  fuelPercent: 100,
  leanAngleDeg: 0,
  throttle: 0,
  brake: 0,
  suspensionFront: 0,
  suspensionRear: 0,
  positionX: -150,
  positionY: 10.5,
  positionZ: 263,
  headingRad: Math.PI * 0.44,
  isOnRoad: true,
  isInTunnel: false,
  currentZone: 'Costa Azzurra Highway',
  nearbyPoi: null,
  distanceTraveledKm: 0,
  timeOfDay: 16.75,
  weather: 'clear',
  cameraMode: 'third_person',
  fps: 60,
};

const SUNSET_MODE_HOUR = 17.88;
const TIME_CYCLE_STOPS = [6.35, 12.5, 16.4, SUNSET_MODE_HOUR, 22.5];
const WEATHER_CYCLE: WeatherType[] = ['clear', 'overcast', 'rain'];

export default function App() {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [customization, setCustomization] = useState<BikeCustomization>(() => loadCustomization());
  const [initialOdometerKm] = useState<number>(() => loadOdometerKm());

  const [gameMode, setGameMode] = useState<GameMode>('title');
  const [telemetry, setTelemetry] = useState<TelemetryData>(() => ({
    ...INITIAL_TELEMETRY,
    distanceTraveledKm: loadOdometerKm(),
    timeOfDay: loadSettings().timeOfDay,
    weather: loadSettings().weather,
  }));
  const [notification, setNotification] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [showFullscreenGuide, setShowFullscreenGuide] = useState(false);

  const {
    isFullscreen,
    isStandalone,
    isIOS,
    isInstallable,
    enterFullscreen,
    toggleFullscreen,
    installApp,
  } = useFullscreen();

  const engineRef = useRef<GameEngine | null>(null);
  const notifTimerRef = useRef<number>(0);
  const lastSavedOdoRef = useRef<number>(initialOdometerKm);

  useEffect(() => {
    const touch =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768;
    setIsTouchDevice(touch);
  }, []);

  const showNotification = useCallback((message: string) => {
    setNotification(message);
    window.clearTimeout(notifTimerRef.current);
    notifTimerRef.current = window.setTimeout(() => {
      setNotification(null);
    }, 2800);
  }, []);

  const handleEngineReady = useCallback((engine: GameEngine) => {
    engineRef.current = engine;
  }, []);

  const handleTelemetry = useCallback((next: TelemetryData) => {
    setTelemetry(next);
    if (next.distanceTraveledKm - lastSavedOdoRef.current >= 0.25) {
      lastSavedOdoRef.current = next.distanceTraveledKm;
      saveOdometerKm(next.distanceTraveledKm);
    }
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handleCustomizationChange = useCallback((next: BikeCustomization) => {
    setCustomization(next);
    saveCustomization(next);
    engineRef.current?.applyCustomization(next);
  }, []);

  const handleCycleWeather = useCallback(() => {
    const idx = WEATHER_CYCLE.indexOf(settings.weather);
    const nextWeather = WEATHER_CYCLE[(idx + 1) % WEATHER_CYCLE.length];
    const next = { ...settings, weather: nextWeather };
    handleSettingsChange(next);
    const label =
      nextWeather === 'clear'
        ? 'Clear Mediterranean Sky'
        : nextWeather === 'overcast'
          ? 'Coastal Mist'
          : 'Rain & Wet Asphalt';
    showNotification(label);
  }, [settings, handleSettingsChange, showNotification]);

  const handleCycleTime = useCallback(() => {
    let nextIdx = TIME_CYCLE_STOPS.findIndex((h) => h > settings.timeOfDay + 0.35);
    if (nextIdx === -1) nextIdx = 0;
    const nextHour = TIME_CYCLE_STOPS[nextIdx];
    const next = { ...settings, timeOfDay: nextHour };
    handleSettingsChange(next);
    const labels = ['Dawn', 'Midday Sun', 'Golden Hour', 'Sunset', 'Starlit Night'];
    showNotification(`Time of Day: ${labels[nextIdx]}`);
  }, [settings, handleSettingsChange, showNotification]);

  const handleToggleSunsetMode = useCallback(() => {
    const isCurrentlySunset =
      settings.timeOfDay >= 17.3 &&
      settings.timeOfDay <= 18.15 &&
      settings.weather === 'clear';
    if (isCurrentlySunset) {
      const next: GameSettings = {
        ...settings,
        timeOfDay: 16.4,
        autoTimeCycle: false,
      };
      handleSettingsChange(next);
      showNotification('Golden Hour · Clear Mediterranean Sky');
    } else {
      const next: GameSettings = {
        ...settings,
        timeOfDay: SUNSET_MODE_HOUR,
        weather: 'clear',
        autoTimeCycle: false,
      };
      handleSettingsChange(next);
      showNotification('Sunset Mode · Mostaganem Golden Horizon');
    }
  }, [settings, handleSettingsChange, showNotification]);

  const handleTouchControl = useCallback((partial: Partial<ControlInput>) => {
    engineRef.current?.setTouchControl(partial);
  }, []);

  const handleFastTravel = useCallback((poi: WorldPOI) => {
    engineRef.current?.fastTravelToPoi(poi);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const result = await toggleFullscreen();
    if (result === 'entered') {
      showNotification('Full Screen · Browser Bar Hidden');
    } else if (result === 'exited') {
      showNotification('Exited Full Screen');
    } else if (result === 'ios_guide' || result === 'unsupported') {
      setShowFullscreenGuide(true);
    }
  }, [toggleFullscreen, showNotification]);

  const handleStartRiding = useCallback(() => {
    // Automatically expand to full-screen on mobile phones during the user's tap gesture
    if (isTouchDevice && !isFullscreen && !isStandalone) {
      void enterFullscreen();
    }
    engineRef.current?.startRiding();
  }, [isTouchDevice, isFullscreen, isStandalone, enterFullscreen]);

  const handleInstallApp = useCallback(async () => {
    const accepted = await installApp();
    if (accepted) {
      setShowFullscreenGuide(false);
      showNotification('App Installed · Launch from Home Screen for Full Screen');
    }
  }, [installApp, showNotification]);

  const showMobileControls = useMemo(() => {
    if (gameMode !== 'riding') return false;
    if (settings.showTouchControls === 'on') return true;
    if (settings.showTouchControls === 'off') return false;
    return isTouchDevice;
  }, [gameMode, settings.showTouchControls, isTouchDevice]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#070b12]">
      {/* Isolated Full-Viewport 3D Mediterranean Engine */}
      <GameViewport
        initialSettings={settings}
        initialCustomization={customization}
        initialOdometerKm={initialOdometerKm}
        onEngineReady={handleEngineReady}
        onTelemetry={handleTelemetry}
        onModeChange={setGameMode}
        onNotification={showNotification}
      />

      {/* Atmospheric Launch Screen over Live 3D Flyover */}
      {gameMode === 'title' && (
        <TitleOverlay
          customization={customization}
          isFullscreen={isFullscreen}
          isStandalone={isStandalone}
          isInstallable={isInstallable}
          onStartRiding={handleStartRiding}
          onOpenGarage={() => engineRef.current?.setGameMode('garage')}
          onToggleFullscreen={handleToggleFullscreen}
          onInstallApp={handleInstallApp}
        />
      )}

      {/* Top Riding / Vista Bar + POI Interaction Prompt */}
      {(gameMode === 'riding' || gameMode === 'vista') && (
        <TopOverlayHUD
          telemetry={telemetry}
          gameMode={gameMode}
          notification={notification}
          isFullscreen={isFullscreen}
          isStandalone={isStandalone}
          onToggleCamera={() => {
            const next = engineRef.current?.toggleCamera();
            if (next) {
              showNotification(
                next === 'first_person' ? 'First-Person Cockpit View' : 'Third-Person Chase View',
              );
            }
          }}
          onOpenGarage={() => engineRef.current?.setGameMode('garage')}
          onOpenPause={() => engineRef.current?.setGameMode('paused')}
          onCycleWeather={handleCycleWeather}
          onCycleTime={handleCycleTime}
          onToggleSunset={handleToggleSunsetMode}
          onToggleFullscreen={handleToggleFullscreen}
          onInteract={() => engineRef.current?.handleInteract()}
          onResetBike={() => engineRef.current?.resetBikeToNearestRoad()}
        />
      )}

      {/* Forza-Inspired Minimalist Bottom HUD (Minimap Left, Tachometer/Speed Right) */}
      {gameMode === 'riding' && (
        <div
          className={`pointer-events-none fixed inset-x-0 z-10 flex items-end justify-between px-4 sm:px-6 ${
            showMobileControls ? 'bottom-32' : 'bottom-4 sm:bottom-6'
          }`}
        >
          <MinimapHUD
            roadNetwork={engineRef.current?.roadNetwork ?? null}
            telemetry={telemetry}
          />
          <TachometerHUD telemetry={telemetry} useMetric={settings.useMetric} />
        </div>
      )}

      {/* Responsive Android / Mobile Multi-Touch Riding Controls */}
      {showMobileControls && <MobileControls onControlChange={handleTouchControl} />}

      {/* Interactive 3D Garage & Motorcycle Customization */}
      {gameMode === 'garage' && (
        <GarageOverlay
          customization={customization}
          onChange={handleCustomizationChange}
          onExit={() => engineRef.current?.setGameMode('riding')}
        />
      )}

      {/* Pause Menu, Fast Travel & Graphics/Audio Settings */}
      {gameMode === 'paused' && (
        <PauseMenu
          pois={engineRef.current?.roadNetwork.pois ?? []}
          settings={settings}
          onSettingsChange={handleSettingsChange}
          onResume={() => engineRef.current?.setGameMode('riding')}
          onOpenGarage={() => engineRef.current?.setGameMode('garage')}
          onFastTravel={handleFastTravel}
          onResetBike={() => engineRef.current?.resetBikeToNearestRoad()}
        />
      )}

      {/* Full-Screen Phone Guide Modal (iPhone Safari / browsers that restrict Fullscreen API) */}
      {showFullscreenGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0b111d] border border-white/15 p-5 shadow-2xl">
            <h3 className="font-display text-xl font-bold tracking-wide text-white">
              Full Screen Without Browser Bar
            </h3>
            {isIOS ? (
              <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                iPhone Safari hides the search bar when opened from your Home Screen:
                <br />
                1. Tap the <strong className="text-white">Share</strong> button at the bottom of
                Safari.
                <br />
                2. Tap <strong className="text-amber-300">Add to Home Screen</strong>, then open{' '}
                <strong className="text-white">MotoHorizon</strong> from your Home Screen.
              </p>
            ) : (
              <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                To hide the browser address bar permanently on your phone, tap{' '}
                <strong className="text-amber-300">Install App</strong> below or choose{' '}
                <strong className="text-white">Add to Home screen</strong> in your browser menu.
              </p>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Install Full-Screen App
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowFullscreenGuide(false)}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
