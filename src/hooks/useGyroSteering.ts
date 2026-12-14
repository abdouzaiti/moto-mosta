import { useCallback, useEffect, useRef, useState } from 'react';

interface DeviceOrientationEventIOS {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface GyroSteeringState {
  supported: boolean;
  active: boolean;
  permissionDenied: boolean;
  requestAndEnable: () => Promise<'enabled' | 'denied' | 'unsupported'>;
  recalibrate: () => void;
}

function getScreenAngle(): number {
  if (typeof window === 'undefined') return 0;
  const orientationAngle = window.screen?.orientation?.angle;
  if (typeof orientationAngle === 'number') return orientationAngle;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
}

/**
 * Reads phone tilt (gyroscope / accelerometer via DeviceOrientationEvent)
 * across portrait, landscape-primary (90°), and landscape-secondary (-90° / 270°),
 * applies deadzone + smooth progressive curve, and feeds steer (-1..1) into the bike engine.
 */
export function useGyroSteering(
  enabled: boolean,
  isRiding: boolean,
  onSteer: (steer: number) => void,
): GyroSteeringState {
  const [supported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window,
  );
  const [active, setActive] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const baselineRef = useRef<number | null>(null);
  const smoothSteerRef = useRef(0);
  const onSteerRef = useRef(onSteer);
  onSteerRef.current = onSteer;

  const recalibrate = useCallback(() => {
    baselineRef.current = null;
    smoothSteerRef.current = 0;
    onSteerRef.current(0);
  }, []);

  const requestAndEnable = useCallback(async (): Promise<
    'enabled' | 'denied' | 'unsupported'
  > => {
    if (!supported) return 'unsupported';
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventIOS;
    if (typeof ctor?.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setPermissionDenied(true);
          return 'denied';
        }
      } catch {
        setPermissionDenied(true);
        return 'denied';
      }
    }
    setPermissionDenied(false);
    baselineRef.current = null;
    return 'enabled';
  }, [supported]);

  useEffect(() => {
    if (!enabled || !isRiding || !supported) {
      setActive(false);
      if (smoothSteerRef.current !== 0) {
        smoothSteerRef.current = 0;
        onSteerRef.current(0);
      }
      return;
    }

    baselineRef.current = null;
    let receivedEvent = false;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta == null && e.gamma == null) return;
      if (!receivedEvent) {
        receivedEvent = true;
        setActive(true);
      }

      const angle = ((getScreenAngle() % 360) + 360) % 360;
      let rawTilt = 0;
      if (angle === 90) {
        // Landscape-left (phone rotated counter-clockwise): tilt right = +beta
        rawTilt = e.beta ?? 0;
      } else if (angle === 270) {
        // Landscape-right (phone rotated clockwise): tilt right = -beta
        rawTilt = -(e.beta ?? 0);
      } else if (angle === 180) {
        rawTilt = -(e.gamma ?? 0);
      } else {
        // Portrait: tilt right = +gamma
        rawTilt = e.gamma ?? 0;
      }

      // Auto-calibrate slight resting angle on first valid sample (clamped within ±12°)
      if (baselineRef.current === null) {
        baselineRef.current = Math.max(-12, Math.min(12, rawTilt));
      }

      const delta = rawTilt - baselineRef.current;
      const deadzone = 2.8;
      const maxTilt = 28;

      let targetSteer = 0;
      if (Math.abs(delta) > deadzone) {
        const sign = Math.sign(delta);
        const norm = Math.min(1, (Math.abs(delta) - deadzone) / (maxTilt - deadzone));
        // Gentle progressive curve for rock-steady straight cruising & crisp corner lean
        // ControlInput convention: -1 = steer left, +1 = steer right
        targetSteer = sign * Math.pow(norm, 1.25);
      }

      smoothSteerRef.current += (targetSteer - smoothSteerRef.current) * 0.32;
      if (Math.abs(smoothSteerRef.current) < 0.015) {
        smoothSteerRef.current = 0;
      }
      onSteerRef.current(smoothSteerRef.current);
    };

    const handleOrientationChange = () => {
      baselineRef.current = null;
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('orientationchange', handleOrientationChange);
      setActive(false);
      smoothSteerRef.current = 0;
      onSteerRef.current(0);
    };
  }, [enabled, isRiding, supported]);

  return {
    supported,
    active,
    permissionDenied,
    requestAndEnable,
    recalibrate,
  };
}
