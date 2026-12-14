import * as THREE from 'three';
import type { GraphicsPreset, WeatherType } from '../../config/types';
import { clamp, lerp, smoothstep } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';

const _dayZenith = new THREE.Color(0x134da6);
const _goldenZenith = new THREE.Color(0x21447d);
const _nightZenith = new THREE.Color(0x040916);

const _dayHorizon = new THREE.Color(0xa6d2f0);
const _goldenHorizon = new THREE.Color(0xf79b52);
const _nightHorizon = new THREE.Color(0x0f1a30);

const _stormColor = new THREE.Color();
const _sunWarm = new THREE.Color(0xff8c3a);
const _moonBlue = new THREE.Color(0x7ca8e0);
const _groundDay = new THREE.Color(0x745d42);
const _camForward = new THREE.Vector3();

export class AtmosphereSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly skyMesh: THREE.Mesh;
  public readonly fog: THREE.FogExp2;

  public readonly sunDir = new THREE.Vector3(0.5, 0.4, -0.7).normalize();
  public readonly cZenith = new THREE.Color();
  public readonly cHorizon = new THREE.Color();
  public readonly cSun = new THREE.Color();
  public readonly cFog = new THREE.Color();

  public sunElevation = 0.35;
  public nightFactor = 0;

  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly skyGeo: THREE.SphereGeometry;
  private readonly cGroundHemi = new THREE.Color();

  // GTA 5 / GTA 6 Solar Corona + Anamorphic Lens Flare Sprites
  private readonly sunCoronaSprite: THREE.Sprite;
  private readonly sunStreakSprite: THREE.Sprite;
  private readonly sunCoronaMat: THREE.SpriteMaterial;
  private readonly sunStreakMat: THREE.SpriteMaterial;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack, isSoftwareGl: boolean) {
    // Horizon-matched atmospheric exponential fog
    this.fog = new THREE.FogExp2(0xd8c8b0, 0.0013);
    scene.fog = this.fog;

    // Warm GTA-style Sun / Cool Moon key directional light
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.8);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 380;
    this.sunLight.shadow.bias = -0.00042;
    this.sunLight.shadow.normalBias = 0.035;
    this.setShadowFrustum(78);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Sky/ground Hemisphere fill light (cool Mediterranean sky + warm limestone/earth bounce)
    this.hemiLight = new THREE.HemisphereLight(0x88c4ff, 0x745d42, 0.9);
    scene.add(this.hemiLight);

    // GTA 5 / GTA 6 Atmospheric Sky Dome: Rayleigh + Mie Scattering, Volumetric-Look Lit Cumulus Clouds, God-Ray Sun Corona & Stars
    this.skyGeo = new THREE.SphereGeometry(1750, 36, 24);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x134da6) },
        uHorizonColor: { value: new THREE.Color(0xf7b26a) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.35, -0.7).normalize() },
        uSunColor: { value: new THREE.Color(0xffe7b8) },
        uCloudCover: { value: 0.36 },
        uNightFactor: { value: 0.0 },
        uGoldenFactor: { value: 0.4 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uCloudCover;
        uniform float uNightFactor;
        uniform float uGoldenFactor;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = rot * p * 2.03 + vec2(1.7, 9.2);
            a *= 0.48;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sunDir = normalize(uSunDir);
          float h = clamp(dir.y, 0.0, 1.0);

          // 1. Rayleigh atmospheric sky gradient with rich mid-sky azure band
          float horizonCurve = pow(1.0 - h, 2.65);
          float lowGlow = pow(1.0 - h, 7.5);
          vec3 sky = mix(uZenithColor, uHorizonColor, horizonCurve);

          // Warm golden-rose horizon haze belt (signature GTA 5 / GTA 6 coastal atmosphere)
          float sunDot = max(dot(dir, sunDir), 0.0);
          float horizonSunScatter = pow(sunDot, 2.8) * lowGlow * (0.45 + uGoldenFactor * 0.65) * (1.0 - uNightFactor);
          sky += uSunColor * horizonSunScatter;

          // 2. Intense Mie forward scattering, volumetric sun corona & subtle radial god-ray streaks
          float dayVis = 1.0 - uNightFactor;
          float wideGlow = pow(sunDot, 5.0) * 0.34 * dayVis;
          float midHalo = pow(sunDot, 36.0) * 0.72 * dayVis;
          float innerCorona = pow(sunDot, 260.0) * 1.95 * dayVis;
          float sunDisc = smoothstep(0.9986, 0.99945, sunDot) * 3.8 * dayVis;

          // Subtle crepuscular sunbeams radiating around the sun
          vec3 rightAxis = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir));
          vec3 upAxis = cross(sunDir, rightAxis);
          float ang = atan(dot(dir, upAxis), dot(dir, rightAxis));
          float rayNoise = 0.55 + 0.45 * sin(ang * 9.0 + uTime * 0.08) * cos(ang * 5.0 - uTime * 0.05);
          float sunBeams = pow(sunDot, 14.0) * rayNoise * 0.24 * dayVis * (1.0 - uCloudCover * 0.45);

          sky += uSunColor * (wideGlow + midHalo + sunBeams) + vec3(1.0, 0.98, 0.92) * (innerCorona + sunDisc);

          // 3. Multi-layered Volumetric-Look Sunlit Cumulus + High Cirrus Clouds
          if (dir.y > 0.015) {
            // Perspective-projected dome UV with gentle Mediterranean trade-wind drift
            vec2 cloudBaseUv = dir.xz / (dir.y + 0.22);
            vec2 drift = vec2(uTime * 0.0075, uTime * 0.0038);
            vec2 uv = cloudBaseUv * 1.15 + drift;

            // Domain-warped FBM for billowy realistic cumulus silhouettes
            vec2 warp = vec2(fbm(uv * 0.65 + vec2(3.1, 1.4)), fbm(uv * 0.65 + vec2(7.8, 5.2)));
            float density = fbm(uv + warp * 0.38);

            // High wispy cirrus layer
            float cirrus = fbm(cloudBaseUv * 2.4 + drift * 1.6 + vec2(12.0, 4.0));
            float cirrusMask = smoothstep(0.62, 0.84, cirrus) * 0.32 * smoothstep(0.05, 0.35, dir.y);

            float threshold = 0.66 - uCloudCover * 0.36;
            float cloudMask = smoothstep(threshold, threshold + 0.24, density);
            cloudMask = clamp(cloudMask + cirrusMask * (1.0 - cloudMask * 0.6), 0.0, 1.0);
            cloudMask *= smoothstep(0.015, 0.19, dir.y);

            // Directional self-shadowing: sample cloud density slightly toward the sun
            vec2 sunStep = sunDir.xz * 0.14;
            float sunDensity = fbm(uv + warp * 0.38 + sunStep);
            float litFactor = clamp(1.0 - (sunDensity - density) * 3.2, 0.15, 1.0);

            // Silver-gold Mie lining on cloud rims near the sun
            float silverLining = pow(sunDot, 9.0) * smoothstep(0.0, 0.55, 1.0 - cloudMask) * 1.35 * dayVis;

            vec3 cloudBright = mix(vec3(0.98, 0.98, 1.0), uSunColor * 1.12, 0.28 + uGoldenFactor * 0.52);
            vec3 cloudShadow = mix(
              mix(vec3(0.46, 0.56, 0.68), uHorizonColor * 0.62, uGoldenFactor * 0.7),
              vec3(0.08, 0.11, 0.18),
              uNightFactor
            );

            vec3 cloudCol = mix(cloudShadow, cloudBright, litFactor * (1.0 - uNightFactor * 0.82) * (1.0 - uCloudCover * 0.28));
            cloudCol += uSunColor * silverLining;

            // Blend distant clouds softly into horizon atmospheric haze
            float horizonFade = smoothstep(0.02, 0.26, dir.y);
            cloudCol = mix(uHorizonColor, cloudCol, 0.35 + 0.65 * horizonFade);

            sky = mix(sky, cloudCol, cloudMask * 0.86);
          }

          // 4. Crisp twinkling stars & subtle moonlight glow at night
          if (uNightFactor > 0.12 && dir.y > 0.06) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.14) * 185.0);
            float s = hash(starUv);
            float twinkle = 0.72 + 0.28 * sin(uTime * 2.4 + s * 62.8);
            float star = step(0.9962, s) * uNightFactor * smoothstep(0.06, 0.38, dir.y) * twinkle;
            sky += vec3(0.86, 0.93, 1.0) * star * 1.1;
          }

          // Smooth reflection color below horizon so water & edges never show harsh seam
          if (dir.y < 0.0) {
            sky = mix(uHorizonColor, uZenithColor * 0.35, clamp(-dir.y * 2.5, 0.0, 1.0));
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(this.skyGeo, this.skyMaterial);
    scene.add(this.skyMesh);

    // 3D GTA-style Additive Sun Corona & Anamorphic Lens Flare Sprites
    this.sunCoronaMat = new THREE.SpriteMaterial({
      map: textures.sunGlowMap,
      color: 0xffe4b0,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.sunCoronaSprite = new THREE.Sprite(this.sunCoronaMat);
    this.sunCoronaSprite.scale.set(420, 420, 1);
    this.sunCoronaSprite.renderOrder = 998;
    scene.add(this.sunCoronaSprite);

    this.sunStreakMat = new THREE.SpriteMaterial({
      map: textures.sunAnamorphicMap,
      color: 0xffd79c,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.sunStreakSprite = new THREE.Sprite(this.sunStreakMat);
    this.sunStreakSprite.scale.set(820, 145, 1);
    this.sunStreakSprite.renderOrder = 999;
    scene.add(this.sunStreakSprite);
  }

  public setShadowFrustum(d: number): void {
    const cam = this.sunLight.shadow.camera;
    cam.left = -d;
    cam.right = d;
    cam.top = d;
    cam.bottom = -d;
    cam.updateProjectionMatrix();
  }

  public applyGraphicsPreset(preset: GraphicsPreset, isSoftwareGl: boolean): void {
    this.sunLight.castShadow = !isSoftwareGl && preset.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
    this.setShadowFrustum(preset.shadowDistance);
  }

  public update(
    timeOfDay: number,
    weather: WeatherType,
    preset: GraphicsPreset,
    elapsedTime: number,
    focusX: number,
    focusY: number,
    focusZ: number,
    camera: THREE.Camera,
    isInTunnel: boolean,
    scene: THREE.Scene,
  ): void {
    // Keep sky dome centered on player so horizon is infinitely distant
    this.skyMesh.position.set(focusX, 0, focusZ);

    // Sun orbital path: 6:00 sunrise (0), 12:00 zenith (PI/2), 18:00 sunset (PI)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const horiz = Math.cos(sunAngle);
    this.sunElevation = elev;

    this.sunDir.set(horiz * 0.86, Math.max(-0.2, elev), -0.52).normalize();

    const dayFactor = smoothstep(-0.08, 0.30, elev);
    const goldenFactor = clamp(1 - Math.abs(elev - 0.14) / 0.25, 0, 1);
    const nightFactor = 1 - smoothstep(-0.14, 0.08, elev);
    this.nightFactor = nightFactor;

    const overcastDim = weather === 'rain' ? 0.5 : weather === 'overcast' ? 0.74 : 1.0;

    this.cZenith
      .copy(_nightZenith)
      .lerp(_dayZenith, dayFactor)
      .lerp(_goldenZenith, goldenFactor * 0.72);
    this.cHorizon
      .copy(_nightHorizon)
      .lerp(_dayHorizon, dayFactor)
      .lerp(_goldenHorizon, goldenFactor * 0.94);

    if (weather !== 'clear') {
      _stormColor
        .setHex(weather === 'rain' ? 0x434f5e : 0x7a8898)
        .multiplyScalar(lerp(0.24, 1.0, dayFactor));
      const blend = weather === 'rain' ? 0.76 : 0.46;
      this.cZenith.lerp(_stormColor, blend);
      this.cHorizon.lerp(_stormColor, blend * 0.84);
    }

    // Sun & directional light color (warm golden-white daylight, fiery amber sunset, cool moonlit night)
    this.cSun
      .setHex(0xfff5e4)
      .lerp(_sunWarm, goldenFactor * 0.88)
      .lerp(_moonBlue, nightFactor);

    // Move directional light to follow motorcycle so shadows stay crisp across whole open world
    const lightDist = 148;
    const effectiveDirY = Math.max(0.22, Math.abs(this.sunDir.y));
    this.sunLight.position.set(
      focusX + this.sunDir.x * lightDist,
      focusY + effectiveDirY * lightDist,
      focusZ + this.sunDir.z * lightDist,
    );
    this.sunLight.target.position.set(focusX, focusY, focusZ);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.color.copy(this.cSun);
    this.sunLight.intensity =
      lerp(0.42, 3.1, dayFactor) * overcastDim * (1 + goldenFactor * 0.18);

    // Hemisphere sky/earth fill (rich warm/cool GTA lighting contrast)
    this.cGroundHemi.setHex(0x1a202b).lerp(_groundDay, dayFactor);
    this.hemiLight.color.copy(this.cHorizon);
    this.hemiLight.groundColor.copy(this.cGroundHemi);
    this.hemiLight.intensity = lerp(0.32, 0.96, dayFactor) * lerp(0.8, 1.0, overcastDim);

    // Horizon-matched atmospheric fog (slightly cleaner clear-day visibility for distant mountains)
    this.cFog.copy(this.cHorizon);
    this.fog.color.copy(this.cFog);
    scene.background = this.cFog;
    const baseFog = weather === 'rain' ? 0.0028 : weather === 'overcast' ? 0.0018 : 0.00095;
    this.fog.density = baseFog * preset.fogDensityScale;

    // Update GTA Sun Corona & Anamorphic Lens Flare sprites
    const flareDist = 1350;
    const sunVis =
      !isInTunnel && elev > -0.02
        ? smoothstep(-0.02, 0.12, elev) * (weather === 'clear' ? 1.0 : weather === 'overcast' ? 0.35 : 0.05)
        : 0;

    if (sunVis > 0.01) {
      camera.getWorldDirection(_camForward);
      const lookDot = clamp(_camForward.dot(this.sunDir), 0, 1);
      const glareBoost = 0.42 + Math.pow(lookDot, 3.0) * 0.85;

      const sx = camera.position.x + this.sunDir.x * flareDist;
      const sy = camera.position.y + this.sunDir.y * flareDist;
      const sz = camera.position.z + this.sunDir.z * flareDist;

      this.sunCoronaSprite.visible = true;
      this.sunCoronaSprite.position.set(sx, sy, sz);
      this.sunCoronaMat.color.copy(this.cSun);
      this.sunCoronaMat.opacity = clamp(sunVis * glareBoost * 0.72, 0, 0.88);
      const coronaSize = lerp(340, 560, goldenFactor) * (0.85 + lookDot * 0.35);
      this.sunCoronaSprite.scale.set(coronaSize, coronaSize, 1);

      this.sunStreakSprite.visible = lookDot > 0.35;
      this.sunStreakSprite.position.set(sx, sy, sz);
      this.sunStreakMat.color.copy(this.cSun);
      this.sunStreakMat.opacity = clamp(sunVis * Math.pow(lookDot, 4.5) * (0.62 + goldenFactor * 0.35), 0, 0.85);
      const streakW = lerp(740, 1180, lookDot);
      this.sunStreakSprite.scale.set(streakW, 130 + goldenFactor * 45, 1);
    } else {
      this.sunCoronaSprite.visible = false;
      this.sunStreakSprite.visible = false;
    }

    // Push sky shader uniforms
    this.skyMaterial.uniforms.uZenithColor.value.copy(this.cZenith);
    this.skyMaterial.uniforms.uHorizonColor.value.copy(this.cHorizon);
    this.skyMaterial.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMaterial.uniforms.uSunColor.value.copy(this.cSun);
    this.skyMaterial.uniforms.uCloudCover.value =
      weather === 'rain' ? 0.92 : weather === 'overcast' ? 0.68 : 0.35;
    this.skyMaterial.uniforms.uNightFactor.value = nightFactor;
    this.skyMaterial.uniforms.uGoldenFactor.value = goldenFactor;
    this.skyMaterial.uniforms.uTime.value = elapsedTime;
  }

  public dispose(): void {
    this.skyGeo.dispose();
    this.skyMaterial.dispose();
    this.sunCoronaMat.dispose();
    this.sunStreakMat.dispose();
    this.sunLight.shadow.map?.dispose();
  }
}
