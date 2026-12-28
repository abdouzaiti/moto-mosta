import * as THREE from 'three';
import type { WeatherType } from '../../config/types';
import { clamp, lerp, smoothstep } from '../../utils/math';
import { SEA_LEVEL } from '../world/TerrainSystem';

export interface VolumetricFogUpdateParams {
  elapsedTime: number;
  weather: WeatherType;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  sunElevation: number;
  sunsetFactor: number;
  nightFactor: number;
  isInTunnel: boolean;
  fogDensityScale: number;
  camera: THREE.PerspectiveCamera;
  focusX: number;
  focusZ: number;
  speedMs: number;
  isRiding: boolean;
}

const MIST_HEIGHTS = [1.2, 4.2, 8.2, 13.5, 20.5];
const MIST_PLANE_SIZE = 760;

export class VolumetricFogSystem {
  public readonly group = new THREE.Group();

  private readonly mistGeos: THREE.BufferGeometry[] = [];
  private readonly mistMats: THREE.ShaderMaterial[] = [];
  private readonly mistMeshes: THREE.Mesh[] = [];

  private readonly godRayGroup = new THREE.Group();
  private readonly godRayGeo: THREE.PlaneGeometry;
  private readonly godRayMats: THREE.ShaderMaterial[] = [];
  private readonly godRayMeshes: THREE.Mesh[] = [];

  private readonly speedGeo: THREE.PlaneGeometry;
  private readonly speedMat: THREE.ShaderMaterial;
  private readonly speedMesh: THREE.Mesh;

  private tunnelSmooth = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'VolumetricFogAndSpeedSystem';
    scene.add(this.group);

    // 1. Stacked Volumetric Coastal Sea-Mist Layers (pure scene-native transparent shaders, zero RT black-screen risk)
    for (let i = 0; i < MIST_HEIGHTS.length; i += 1) {
      const geo = new THREE.PlaneGeometry(MIST_PLANE_SIZE, MIST_PLANE_SIZE, 1, 1);
      geo.rotateX(-Math.PI / 2);

      const heightFraction = i / (MIST_HEIGHTS.length - 1);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.08 },
          uFogColor: { value: new THREE.Color(0xc8dce8) },
          uSunColor: { value: new THREE.Color(0xffe7b8) },
          uSunDir: { value: new THREE.Vector3(0.5, 0.35, 0.8).normalize() },
          uSunVis: { value: 1.0 },
          uSunsetFactor: { value: 0.0 },
          uLayerSeed: { value: i * 17.31 + 3.7 },
          uLayerHeight: { value: heightFraction },
          uRadius: { value: MIST_PLANE_SIZE * 0.5 },
        },
        vertexShader: `
          varying vec3 vWorldPos;
          varying vec2 vLocalXZ;
          void main() {
            vLocalXZ = position.xz;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uOpacity;
          uniform vec3 uFogColor;
          uniform vec3 uSunColor;
          uniform vec3 uSunDir;
          uniform float uSunVis;
          uniform float uSunsetFactor;
          uniform float uLayerSeed;
          uniform float uLayerHeight;
          uniform float uRadius;

          varying vec3 vWorldPos;
          varying vec2 vLocalXZ;

          float hash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
          }

          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
            for (int i = 0; i < 3; i++) {
              v += a * vnoise(p);
              p = r * p * 2.02 + vec2(3.1, 7.4);
              a *= 0.48;
            }
            return v;
          }

          void main() {
            float distFromCenter = length(vLocalXZ);
            // Smooth near-camera hole so motorcycle, road directly underneath, and cockpit stay razor sharp
            float nearFade = smoothstep(26.0, 96.0, distFromCenter);
            // Soft outer fade so mist dissolves seamlessly into horizon fog with zero visible square edges
            float edgeFade = 1.0 - smoothstep(uRadius * 0.42, uRadius * 0.96, distFromCenter);

            vec2 drift = vec2(uTime * (2.6 + uLayerHeight * 1.4), -uTime * 1.6);
            vec2 p = vWorldPos.xz * (0.0085 + uLayerHeight * 0.003) + drift * 0.008 + vec2(uLayerSeed);
            float wisps = smoothstep(0.28, 0.80, fbm(p));

            // Henyey-Greenstein-inspired forward Mie scatter glow toward the sun
            vec3 viewDir = normalize(vWorldPos - cameraPosition);
            float sunDot = max(dot(viewDir, normalize(uSunDir)), 0.0);
            float mie = pow(sunDot, 5.0) * (0.55 + uSunsetFactor * 0.65) * uSunVis;

            // Grazing-angle volumetric thickness boost
            float grazing = pow(1.0 - abs(viewDir.y), 2.2);

            vec3 sunTint = mix(uSunColor, vec3(1.0, 0.46, 0.14), uSunsetFactor * 0.62);
            vec3 col = mix(uFogColor, sunTint, clamp(mie * 0.85, 0.0, 0.82));
            col += sunTint * mie * 0.35;

            float alpha = uOpacity * wisps * nearFade * edgeFade * (0.45 + 0.55 * grazing);
            gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.34));
          }
        `,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = SEA_LEVEL + MIST_HEIGHTS[i];
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.group.add(mesh);

      this.mistGeos.push(geo);
      this.mistMats.push(mat);
      this.mistMeshes.push(mesh);
    }

    // 2. Volumetric Sun Shafts (Crepuscular God Rays fanning gently across the coastal bay)
    this.godRayGeo = new THREE.PlaneGeometry(165, 290, 1, 1);
    const rayAngles = [-0.42, -0.21, 0.0, 0.22, 0.44];
    for (let i = 0; i < rayAngles.length; i += 1) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(0xffe0a6) },
          uOpacity: { value: 0.0 },
          uSeed: { value: i * 4.17 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform float uSeed;
          varying vec2 vUv;

          void main() {
            // Taper softly from sunward top toward ground mist
            float xEdge = smoothstep(0.0, 0.48, vUv.x) * (1.0 - smoothstep(0.52, 1.0, vUv.x));
            float yEdge = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
            float beamFlicker = 0.72 + 0.28 * sin(uTime * 0.45 + uSeed + vUv.x * 6.0);
            float streak = 0.65 + 0.35 * cos((vUv.x - 0.5) * 26.0 + uSeed);
            float alpha = xEdge * xEdge * yEdge * beamFlicker * streak * uOpacity;
            gl_FragColor = vec4(uColor * alpha, alpha);
          }
        `,
      });
      const mesh = new THREE.Mesh(this.godRayGeo, mat);
      mesh.rotation.z = rayAngles[i] * 0.72;
      mesh.position.set(rayAngles[i] * 260, (i % 2) * 18 - 10, -i * 12);
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
      this.godRayGroup.add(mesh);
      this.godRayMats.push(mat);
      this.godRayMeshes.push(mesh);
    }
    this.group.add(this.godRayGroup);

    // 3. Speed-Driven Radial Motion Blur Streak Overlay (edge-focused, additive, never clears screen)
    this.speedGeo = new THREE.PlaneGeometry(2, 2);
    this.speedMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uTint: { value: new THREE.Color(0xeef6ff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uTint;
        varying vec2 vUv;

        float hash11(float p) {
          p = fract(p * 0.1031);
          p *= p + 33.33;
          p *= p + p;
          return fract(p);
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          p.x *= 1.35;
          float r = length(p);
          float angle = atan(p.y, p.x);

          // Clear central safe zone keeping motorcycle, rider, and road vanishing point razor sharp
          float edgeMask = smoothstep(0.56, 1.38, r);

          float sector = floor((angle + 3.14159) * 15.0);
          float seed = hash11(sector);
          float streakPhase = fract(r * (1.5 + seed * 1.1) - uTime * (3.8 + seed * 3.4) + seed * 9.0);
          float streak = smoothstep(0.76, 0.99, streakPhase) * smoothstep(0.32, 0.95, seed);

          // Subtle fine secondary wind lines
          float sector2 = floor((angle + 3.14159) * 34.0 + 13.7);
          float seed2 = hash11(sector2);
          float streak2 = smoothstep(0.84, 0.995, fract(r * 2.2 - uTime * (5.2 + seed2 * 2.8) + seed2 * 7.0));

          // Soft peripheral speed-tunneling glow
          float radialGlow = edgeMask * edgeMask * 0.14;
          float alpha = uIntensity * edgeMask * (streak * 0.58 + streak2 * 0.34 + radialGlow);

          gl_FragColor = vec4(uTint * alpha, alpha);
        }
      `,
    });
    this.speedMesh = new THREE.Mesh(this.speedGeo, this.speedMat);
    this.speedMesh.frustumCulled = false;
    this.speedMesh.renderOrder = 997;
    this.speedMesh.visible = false;
    this.group.add(this.speedMesh);
  }

  public setOverlayVisible(visible: boolean): void {
    this.speedMesh.visible = visible && this.speedMat.uniforms.uIntensity.value > 0.008;
  }

  public update(params: VolumetricFogUpdateParams): void {
    const tunnelTarget = params.isInTunnel ? 1 : 0;
    this.tunnelSmooth = lerp(this.tunnelSmooth, tunnelTarget, 0.14);
    const outdoorMask = 1 - this.tunnelSmooth * 0.9;

    const sunVis =
      params.sunElevation > -0.03
        ? smoothstep(-0.03, 0.14, params.sunElevation) *
          (params.weather === 'clear' ? 1.0 : params.weather === 'overcast' ? 0.35 : 0.14)
        : 0.0;

    // 1. Update layered coastal volumetric mist planes centered around rider
    const baseOpacity =
      (params.weather === 'rain'
        ? 0.22
        : params.weather === 'overcast'
          ? 0.15
          : lerp(0.068, 0.105, params.sunsetFactor)) *
      clamp(params.fogDensityScale, 0.5, 1.6) *
      outdoorMask;

    for (let i = 0; i < this.mistMeshes.length; i += 1) {
      const mesh = this.mistMeshes[i];
      mesh.position.x = params.focusX;
      mesh.position.z = params.focusZ;
      mesh.visible = baseOpacity > 0.005;

      const mat = this.mistMats[i];
      const heightFade = 1 - (i / this.mistMeshes.length) * 0.55;
      mat.uniforms.uTime.value = params.elapsedTime;
      mat.uniforms.uOpacity.value = baseOpacity * heightFade;
      mat.uniforms.uFogColor.value.copy(params.fogColor);
      mat.uniforms.uSunColor.value.copy(params.sunColor);
      mat.uniforms.uSunDir.value.copy(params.sunDir);
      mat.uniforms.uSunVis.value = sunVis;
      mat.uniforms.uSunsetFactor.value = params.sunsetFactor;
    }

    // 2. Update volumetric crepuscular sun shafts pointing along live solar vector
    const shaftOpacity =
      sunVis *
      lerp(0.055, 0.135, params.sunsetFactor) *
      (params.weather === 'clear' ? 1.0 : params.weather === 'overcast' ? 0.45 : 0.15) *
      outdoorMask;
    this.godRayGroup.visible = shaftOpacity > 0.006;
    if (this.godRayGroup.visible) {
      this.godRayGroup.position.set(
        params.focusX + params.sunDir.x * 380,
        SEA_LEVEL + 65 + Math.max(0, params.sunDir.y) * 140,
        params.focusZ + params.sunDir.z * 380,
      );
      this.godRayGroup.lookAt(params.camera.position);

      for (let i = 0; i < this.godRayMats.length; i += 1) {
        const gm = this.godRayMats[i];
        gm.uniforms.uTime.value = params.elapsedTime;
        gm.uniforms.uOpacity.value = shaftOpacity;
        gm.uniforms.uColor.value
          .copy(params.sunColor)
          .lerp(params.fogColor, 0.18);
      }
    }

    // 3. Update speed-driven motion blur streak overlay
    const speedKmh = params.speedMs * 3.6;
    const speedNorm = clamp((speedKmh - 38) / 185, 0, 1);
    const intensity = params.isRiding ? speedNorm * speedNorm * 0.24 + speedNorm * 0.09 : 0;
    this.speedMat.uniforms.uTime.value = params.elapsedTime;
    this.speedMat.uniforms.uIntensity.value = intensity;
    this.speedMat.uniforms.uTint.value
      .setHex(0xf2f7ff)
      .lerp(params.sunColor, 0.25 + params.sunsetFactor * 0.35);
    this.speedMesh.visible = intensity > 0.008;
  }

  public dispose(): void {
    this.mistGeos.forEach((g) => g.dispose());
    this.mistMats.forEach((m) => m.dispose());
    this.godRayGeo.dispose();
    this.godRayMats.forEach((m) => m.dispose());
    this.speedGeo.dispose();
    this.speedMat.dispose();
  }
}
