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
import { getMotorcycleById } from './config/motorcycles';
import type { GameEngine } from './game/engine/GameEngine';
import { preloadGameModels } from './game/motorcycle/glbLoader';
import { useFullscreen } from './hooks/useFullscreen';
import { useGyroSteering } from './hooks/useGyroSteering';
import { BookReaderModal } from './ui/book/BookReaderModal';
import { GarageOverlay } from './ui/garage/GarageOverlay';
import { MinimapHUD } from './ui/hud/MinimapHUD';
import { MobileControls } from './ui/hud/MobileControls';
import { TachometerHUD } from './ui/hud/TachometerHUD';
import { TopOverlayHUD } from './ui/hud/TopOverlayHUD';
import { PauseMenu, type PauseTab } from './ui/menus/PauseMenu';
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
  turnSignal: 'off',
  turnSignalLit: false,
  headlightMode: 'off',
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
  const [pauseTab, setPauseTab] = useState<PauseTab>('settings');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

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

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'm' && e.key !== 'M') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (gameMode === 'riding') {
        setPauseTab('map');
        engineRef.current?.setGameMode('paused');
      } else if (gameMode === 'paused') {
        if (pauseTab === 'map') {
          engineRef.current?.setGameMode('riding');
        } else {
          setPauseTab('map');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameMode, pauseTab]);

  useEffect(() => {
    const activeBike = getMotorcycleById(customization.bikeId);
    preloadGameModels(activeBike.gltfModelUrl);
    // Only kick off initial priority + background preload once on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const handleGyroSteer = useCallback((steer: number) => {
    engineRef.current?.setTouchControl({ steer });
  }, []);

  const gyro = useGyroSteering(
    settings.gyroSteering,
    gameMode === 'riding',
    handleGyroSteer,
  );

  const handleToggleGyro = useCallback(
    async (enable: boolean) => {
      if (!enable) {
        handleSettingsChange({ ...settings, gyroSteering: false });
        engineRef.current?.setTouchControl({ steer: 0 });
        showNotification('Steering: Touch Buttons');
        return;
      }
      const res = await gyro.requestAndEnable();
      if (res === 'unsupported') {
        showNotification('Gyroscope not available on this device');
        return;
      }
      if (res === 'denied') {
        showNotification('Motion sensor permission denied');
        return;
      }
      handleSettingsChange({ ...settings, gyroSteering: true });
      showNotification('Gyroscope Tilt Steering Enabled');
    },
    [settings, gyro, handleSettingsChange, showNotification],
  );

  const handleCalibrateGyro = useCallback(() => {
    gyro.recalibrate();
    showNotification('Gyroscope Center Calibrated');
  }, [gyro, showNotification]);

  const handleToggleCamera = useCallback(() => {
    const next = engineRef.current?.toggleCamera();
    if (next) {
      showNotification(
        next === 'first_person' ? 'First-Person Cockpit View' : 'Third-Person Chase View',
      );
    }
  }, [showNotification]);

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

  const handleToggleTurnSignal = useCallback((target: 'left' | 'right' | 'hazard') => {
    engineRef.current?.toggleTurnSignal(target);
  }, []);

  const handleToggleHeadlight = useCallback(() => {
    engineRef.current?.cycleHeadlightMode();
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
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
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

      {/* Clean Top Screen (ONLY compact Map & Menu buttons while riding) + POI Prompt */}
      {(gameMode === 'riding' || gameMode === 'vista') && (
        <TopOverlayHUD
          telemetry={telemetry}
          gameMode={gameMode}
          notification={notification}
          onOpenPause={() => {
            setPauseTab('settings');
            engineRef.current?.setGameMode('paused');
          }}
          onOpenMap={() => {
            setPauseTab('map');
            engineRef.current?.setGameMode('paused');
          }}
          onInteract={() => engineRef.current?.handleInteract()}
        />
      )}

      {/* Responsive Minimap & Speedometer HUD:
          - Desktop: Full Forza bottom-left & bottom-right
          - Portrait Phone: Compact above bottom touch pedals
          - Rotated Landscape Phone (max-height: 540px): Compact Minimap top-left & Compact Speedo bottom-center (zero overlap!) */}
      {gameMode === 'riding' && (
        <>
          <div
            className={`pointer-events-none fixed z-10 left-3 sm:left-6 pl-[env(safe-area-inset-left)] ${
              showMobileControls ? 'bottom-28' : 'bottom-4 sm:bottom-6'
            } [@media(max-height:540px)]:bottom-auto [@media(max-height:540px)]:top-2.5 [@media(max-height:540px)]:left-3 [@media(max-height:540px)]:pt-[env(safe-area-inset-top)]`}
          >
            <MinimapHUD
              roadNetwork={engineRef.current?.roadNetwork ?? null}
              telemetry={telemetry}
            />
          </div>

          <div
            className={`pointer-events-none fixed z-10 right-3 sm:right-6 pr-[env(safe-area-inset-right)] ${
              showMobileControls ? 'bottom-28' : 'bottom-4 sm:bottom-6'
            } [@media(max-height:540px)]:right-auto [@media(max-height:540px)]:left-1/2 [@media(max-height:540px)]:-translate-x-1/2 [@media(max-height:540px)]:bottom-2 [@media(max-height:540px)]:pr-0 [@media(max-height:540px)]:pb-[env(safe-area-inset-bottom)]`}
          >
            <TachometerHUD
              telemetry={telemetry}
              useMetric={settings.useMetric}
              onToggleTurnSignal={handleToggleTurnSignal}
              onToggleHeadlight={handleToggleHeadlight}
            />
          </div>
        </>
      )}

      {/* Responsive Android / Mobile Multi-Touch Riding Controls (adapts cleanly when Gyroscope is active) */}
      {showMobileControls && (
        <MobileControls
          gyroSteering={settings.gyroSteering}
          onControlChange={handleTouchControl}
        />
      )}

      {/* Interactive 3D Garage & Motorcycle Customization */}
      {gameMode === 'garage' && (
        <GarageOverlay
          customization={customization}
          onChange={handleCustomizationChange}
          onExit={() => engineRef.current?.setGameMode('riding')}
        />
      )}

      {/* Interactive Physical 3D Arabic Book Reader ("الجريمة والعقاب — دوستويفسكي") */}
      {gameMode === 'book' && (
        <BookReaderModal onClose={() => engineRef.current?.setGameMode('riding')} />
      )}

      {/* 3-Line Menu: Quick Ride Actions, Parameters (with Gyroscope), Destinations & Controls */}
      {gameMode === 'paused' && (
        <PauseMenu
          pois={engineRef.current?.roadNetwork.pois ?? []}
          telemetry={telemetry}
          settings={settings}
          initialTab={pauseTab}
          isFullscreen={isFullscreen}
          isStandalone={isStandalone}
          isInstallable={isInstallable}
          gyroSupported={gyro.supported}
          onSettingsChange={handleSettingsChange}
          onToggleGyro={handleToggleGyro}
          onCalibrateGyro={handleCalibrateGyro}
          onToggleCamera={handleToggleCamera}
          onToggleSunset={handleToggleSunsetMode}
          onCycleTime={handleCycleTime}
          onCycleWeather={handleCycleWeather}
          onToggleFullscreen={handleToggleFullscreen}
          onInstallApp={handleInstallApp}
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
