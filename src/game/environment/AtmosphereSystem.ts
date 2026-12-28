import * as THREE from 'three';
import type { GraphicsPreset, WeatherType } from '../../config/types';
import { clamp, lerp, smoothstep } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';

const _dayZenith = new THREE.Color(0x134da6);
const _goldenZenith = new THREE.Color(0x21447d);
const _sunsetZenith = new THREE.Color(0x1d3448); // Deep smoky Mediterranean steel-blue zenith
const _nightZenith = new THREE.Color(0x000103);

const _dayMidSky = new THREE.Color(0x4c90d8);
const _sunsetMidSky = new THREE.Color(0x3a5f78); // Cool cerulean-slate twilight sky gaps between fire clouds
const _nightMidSky = new THREE.Color(0x010207);

const _dayHorizon = new THREE.Color(0xa6d2f0);
const _goldenHorizon = new THREE.Color(0xf79b52);
const _sunsetHorizon = new THREE.Color(0xd64818); // Deep fiery scarlet-tangerine sunset horizon
const _nightHorizon = new THREE.Color(0x02040a);

const _stormColor = new THREE.Color();
const _sunWarm = new THREE.Color(0xff9642);
const _sunSunset = new THREE.Color(0xff5e1a); // Blazing molten sunset fire
const _sunsetFog = new THREE.Color(0x382830); // Crisp dark twilight bronze-plum horizon fog (no milky haze!)
const _moonBlue = new THREE.Color(0x5d82b5);
const _groundDay = new THREE.Color(0x745d42);
const _groundSunset = new THREE.Color(0x1f191c); // Moody dark dusk silhouettes on ground & buildings
const _groundNight = new THREE.Color(0x010102);
const _camForward = new THREE.Vector3();

export class AtmosphereSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly skyMesh: THREE.Mesh;
  public readonly fog: THREE.FogExp2;

  public readonly sunDir = new THREE.Vector3(0.5, 0.35, 0.8).normalize();
  public readonly cZenith = new THREE.Color();
  public readonly cMidSky = new THREE.Color();
  public readonly cHorizon = new THREE.Color();
  public readonly cSun = new THREE.Color();
  public readonly cFog = new THREE.Color();

  public sunElevation = 0.35;
  public nightFactor = 0;
  public skyNightFactor = 0;
  public sunsetFactor = 0;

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

    // Photo-real Atmospheric Sky Dome: Rayleigh + Mie Scattering, Sweeping Wind-Streaked Sunset Ribbons, Fire-Underlit Stratocumulus & Stars
    this.skyGeo = new THREE.SphereGeometry(1750, 64, 40);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x134da6) },
        uMidSkyColor: { value: new THREE.Color(0x4c90d8) },
        uHorizonColor: { value: new THREE.Color(0xf7b26a) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.35, 0.8).normalize() },
        uSunColor: { value: new THREE.Color(0xffe7b8) },
        uCloudCover: { value: 0.36 },
        uNightFactor: { value: 0.0 },
        uGoldenFactor: { value: 0.4 },
        uSunsetFactor: { value: 0.0 },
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
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uCloudCover;
        uniform float uNightFactor;
        uniform float uGoldenFactor;
        uniform float uSunsetFactor;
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
          float sunDot = max(dot(dir, sunDir), 0.0);
          // Horizontal directional alignment toward the sunset azimuth (spans wide along horizon)
          vec2 dirXZ = normalize(dir.xz + vec2(1e-5));
          vec2 sunXZ = normalize(sunDir.xz + vec2(1e-5));
          float azDot = clamp(dot(dirXZ, sunXZ), -1.0, 1.0);
          float sunSide = clamp(azDot * 0.5 + 0.5, 0.0, 1.0);
          float dayVis = 1.0 - uNightFactor;

          // 1. Base Sky Dome: daytime Rayleigh vs. Mostaganem dramatic steel-blue & blazing scarlet-gold sunset
          float lowerMix = smoothstep(0.0, mix(0.24, 0.19, uSunsetFactor), h);
          float upperMix = smoothstep(0.16, 0.78, h);

          // At sunset, the horizon away from the sun is smoky dusk slate-coral, while the sun side burns scarlet-orange
          vec3 antiSunHorizon = mix(uHorizonColor, vec3(0.32, 0.34, 0.42), uSunsetFactor * 0.78);
          vec3 sunSideHorizon = mix(uHorizonColor, vec3(0.95, 0.27, 0.07), uSunsetFactor * 0.85);
          vec3 localHorizon = mix(antiSunHorizon, sunSideHorizon, pow(sunSide, 1.45));

          vec3 sky = mix(localHorizon, uMidSkyColor, lowerMix);
          sky = mix(sky, uZenithColor, upperMix);

          // Intense fiery horizon glow band hugging the sea horizon (blazing molten gold core -> scarlet-orange wings)
          float lowBand = exp(-h * 11.5);
          float tightBand = exp(-h * 26.0);
          float scarletSpread = pow(sunSide, 2.2) * lowBand * uSunsetFactor * dayVis;
          float moltenGoldCore = pow(max(azDot, 0.0), 7.0) * tightBand * uSunsetFactor * dayVis;
          sky += vec3(1.0, 0.28, 0.04) * scarletSpread * 0.95;
          sky += vec3(1.0, 0.84, 0.24) * moltenGoldCore * 1.45;

          // Daytime / golden-hour forward Mie glow
          float lowGlow = pow(1.0 - h, 6.2);
          float horizonSunScatter = pow(sunDot, 2.4) * lowGlow * (0.42 + uGoldenFactor * 0.55) * (1.0 - uSunsetFactor * 0.65) * dayVis;
          sky += uSunColor * horizonSunScatter;

          // 2. Solar Core & Horizon-Kissing Blazing Slit
          float wideGlow = pow(sunDot, 5.0) * (0.30 + uSunsetFactor * 0.26) * dayVis;
          float midHalo = pow(sunDot, 34.0) * (0.68 + uSunsetFactor * 0.55) * dayVis;
          float innerCorona = pow(sunDot, 220.0) * (1.85 + uSunsetFactor * 1.15) * dayVis;
          float discEdge = mix(0.9986, 0.9982, uSunsetFactor);
          float sunDisc = smoothstep(discEdge, discEdge + 0.00075, sunDot) * (3.6 + uSunsetFactor * 1.2) * dayVis;

          vec3 rightAxis = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir));
          vec3 upAxis = cross(sunDir, rightAxis);
          float ang = atan(dot(dir, upAxis), dot(dir, rightAxis));
          float rayNoise = 0.55 + 0.45 * sin(ang * 9.0 + uTime * 0.08) * cos(ang * 5.0 - uTime * 0.05);
          float sunBeams = pow(sunDot, 14.0) * rayNoise * 0.20 * dayVis * (1.0 - uCloudCover * 0.45);

          vec3 coreTint = mix(vec3(1.0, 0.98, 0.92), vec3(1.0, 0.94, 0.62), uSunsetFactor * 0.85);
          sky += uSunColor * (wideGlow + midHalo + sunBeams) + coreTint * (innerCorona + sunDisc);

          // 3. Dramatic Multi-Layer Mediterranean Clouds:
          //    Layer A: Sweeping diagonal wind-streaked cirrus/altostratus ribbons (Photo 1 & Photo 2)
          //    Layer B: Broken dramatic stratocumulus banks with dark charcoal tops & fiery burnt-orange undersides (Video)
          if (dir.y > 0.006) {
            vec2 cloudBaseUv = dir.xz / (dir.y + 0.16);
            vec2 drift = vec2(uTime * 0.0065, uTime * 0.0032);

            // --- Layer A: Sweeping Diagonal Wind-Streaked High Cloud Ribbons ---
            mat2 streakRot = mat2(0.84, -0.54, 0.54, 0.84);
            vec2 streakUv = streakRot * (cloudBaseUv * 0.95) + drift * 1.1;
            // Stretch strongly along the wind axis for long painterly sunset cloud ribbons
            vec2 stretchedUv = vec2(streakUv.x * 0.36, streakUv.y * 2.15);
            vec2 streakWarp = vec2(
              fbm(stretchedUv * 0.7 + vec2(2.3, 6.1)),
              fbm(stretchedUv * 0.7 + vec2(8.4, 1.9))
            );
            float streakVal = fbm(stretchedUv + streakWarp * 0.42);
            float streakMask = smoothstep(0.44 - uSunsetFactor * 0.07, 0.76, streakVal);
            streakMask *= smoothstep(0.006, 0.09, dir.y) * (0.28 + uSunsetFactor * 0.52);

            // Sunset ribbon lighting: blazing yellow-gold near sun, fiery crimson-orange mid-low, smoky mauve-slate high
            float nearSunLow = pow(sunSide, 2.2) * exp(-h * 5.2);
            float midSunGlow = pow(sunSide, 1.5) * exp(-h * 2.4);
            vec3 ribbonDark = mix(vec3(0.45, 0.52, 0.62), vec3(0.24, 0.22, 0.28), uSunsetFactor);
            vec3 ribbonWarm = mix(vec3(0.98, 0.95, 0.92), vec3(0.98, 0.42, 0.16), uSunsetFactor);
            vec3 ribbonGold = vec3(1.0, 0.82, 0.34);
            vec3 ribbonAntiSun = vec3(0.88, 0.56, 0.48); // Pastel peach-pink ribbons on opposite sky (Video)

            vec3 streakCol = mix(ribbonDark, ribbonAntiSun, (1.0 - sunSide) * exp(-h * 2.8) * uSunsetFactor * 0.65);
            streakCol = mix(streakCol, ribbonWarm, clamp(midSunGlow * 1.15, 0.0, 1.0) * (0.4 + 0.6 * uSunsetFactor));
            streakCol = mix(streakCol, ribbonGold, clamp(nearSunLow * 1.35 * (1.0 - streakVal * 0.45), 0.0, 1.0) * uSunsetFactor);
            streakCol = mix(streakCol, vec3(0.08, 0.11, 0.18), uNightFactor);

            sky = mix(sky, streakCol, clamp(streakMask * 0.82, 0.0, 0.9));

            // --- Layer B: Dramatic Broken 3D Stratocumulus Fire-Clouds ---
            vec2 cumUv = cloudBaseUv * 1.05 + drift * 0.85;
            vec2 warp = vec2(fbm(cumUv * 0.62 + vec2(3.1, 1.4)), fbm(cumUv * 0.62 + vec2(7.8, 5.2)));
            float density = fbm(cumUv + warp * 0.44);

            float threshold = 0.65 - uCloudCover * 0.34 - uSunsetFactor * 0.04;
            float cloudMask = smoothstep(threshold, threshold + 0.21, density);
            cloudMask *= smoothstep(0.012, 0.14, dir.y);

            // Sample density toward sun AND toward horizon to separate glowing undersides from dark heavy tops
            vec2 sunStep = sunDir.xz * 0.13;
            float sunDensity = fbm(cumUv + warp * 0.44 + sunStep);
            float edgeThin = clamp(1.0 - smoothstep(threshold, threshold + 0.30, density), 0.0, 1.0);
            float litFactor = clamp(1.0 - (sunDensity - density) * 3.4, 0.08, 1.0);

            // Daytime cloud colors
            vec3 dayBright = mix(vec3(0.98, 0.98, 1.0), uSunColor * 1.1, 0.26 + uGoldenFactor * 0.48);
            vec3 dayShadow = mix(vec3(0.46, 0.56, 0.68), uHorizonColor * 0.62, uGoldenFactor * 0.65);
            vec3 dayCloudCol = mix(dayShadow, dayBright, litFactor * (1.0 - uCloudCover * 0.24));

            // Photo-real Mostaganem sunset fire-clouds (dark charcoal-slate bellies + blazing burnt-orange/scarlet fire undersides!)
            vec3 sunsetCloudCore = mix(vec3(0.17, 0.18, 0.23), vec3(0.28, 0.22, 0.27), sunSide * 0.6);
            vec3 sunsetCloudMid = mix(vec3(0.84, 0.46, 0.38), vec3(0.96, 0.35, 0.11), pow(sunSide, 1.2));
            vec3 sunsetCloudFire = mix(vec3(1.0, 0.58, 0.22), vec3(1.0, 0.84, 0.32), pow(max(azDot, 0.0), 4.0) * exp(-h * 4.5));

            // Underside & sun-facing edge illumination: thin edges & lower altitudes catch blazing fire while thick centers stay dark slate!
            float fireReach = clamp((0.35 + 0.65 * sunSide) * (0.48 + 0.52 * exp(-h * 2.2)), 0.0, 1.0);
            float underLit = clamp((litFactor * 0.62 + edgeThin * 0.58) * fireReach, 0.0, 1.0);
            vec3 sunsetCloudCol = mix(sunsetCloudCore, sunsetCloudMid, smoothstep(0.18, 0.68, underLit));
            sunsetCloudCol = mix(sunsetCloudCol, sunsetCloudFire, smoothstep(0.58, 0.96, underLit) * (0.55 + 0.45 * sunSide));

            // Subtle fiery silver-orange rim around sun disc
            float rimFire = pow(sunDot, 7.0) * edgeThin * (1.25 + uSunsetFactor * 1.1) * dayVis;
            vec3 cloudCol = mix(dayCloudCol, sunsetCloudCol, uSunsetFactor);
            cloudCol = mix(cloudCol, vec3(0.08, 0.11, 0.18), uNightFactor);
            cloudCol += mix(uSunColor, vec3(1.0, 0.68, 0.24), uSunsetFactor) * rimFire;

            // Keep distant horizon clouds crisp & fiery instead of washed out
            float horizonFade = smoothstep(0.015, 0.18, dir.y);
            cloudCol = mix(localHorizon, cloudCol, 0.45 + 0.55 * horizonFade);

            sky = mix(sky, cloudCol, cloudMask * mix(0.86, 0.92, uSunsetFactor));
          }

          // 4. Crisp twinkling stars at night
          if (uNightFactor > 0.12 && dir.y > 0.06) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.14) * 185.0);
            float s = hash(starUv);
            float twinkle = 0.72 + 0.28 * sin(uTime * 2.4 + s * 62.8);
            float star = step(0.9962, s) * uNightFactor * smoothstep(0.06, 0.38, dir.y) * twinkle;
            sky += vec3(0.86, 0.93, 1.0) * star * 1.1;
          }

          // Smooth dark reflection below horizon so water horizon stays razor-crisp
          if (dir.y < 0.0) {
            vec3 belowCol = mix(localHorizon, uZenithColor * 0.32, clamp(-dir.y * 2.8, 0.0, 1.0));
            sky = mix(belowCol, vec3(0.11, 0.09, 0.11), uSunsetFactor * 0.45);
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

    // Orient solar arc over the Mediterranean Sea horizon (south-southeast at sunset)
    // so Corniche Salamandre, Route Cotiere & Plage Sablettes enjoy blazing ocean sunsets
    this.sunDir.set(-horiz * 0.54, Math.max(-0.22, elev), 0.84).normalize();

    const dayFactor = smoothstep(-0.08, 0.28, elev);
    const goldenFactor = clamp(1 - Math.abs(elev - 0.16) / 0.24, 0, 1);
    const skyNightFactor = 1 - smoothstep(-0.14, 0.005, elev);
    this.skyNightFactor = skyNightFactor;
    const sunsetWeatherScale = weather === 'clear' ? 1.0 : weather === 'overcast' ? 0.55 : 0.22;
    // Peaks right as the sun kisses the Mediterranean sea horizon (~17:53, elev ≈ 0.032)
    const sunsetFactor =
      clamp(1 - Math.abs(elev - 0.032) / 0.145, 0, 1) * sunsetWeatherScale;
    this.sunsetFactor = sunsetFactor;

    // Coastal streetlights, Sablettes bench LEDs & fountain glow softly turn on during sunset twilight
    const nightFactor = clamp(
      1 - smoothstep(-0.10, 0.16, elev) + sunsetFactor * 0.22,
      0,
      1,
    );
    this.nightFactor = nightFactor;

    const overcastDim = weather === 'rain' ? 0.5 : weather === 'overcast' ? 0.74 : 1.0;

    this.cZenith
      .copy(_nightZenith)
      .lerp(_dayZenith, dayFactor)
      .lerp(_goldenZenith, goldenFactor * 0.52)
      .lerp(_sunsetZenith, sunsetFactor * 0.96);
    this.cMidSky
      .copy(_nightMidSky)
      .lerp(_dayMidSky, dayFactor)
      .lerp(_sunsetMidSky, sunsetFactor * 0.96);
    this.cHorizon
      .copy(_nightHorizon)
      .lerp(_dayHorizon, dayFactor)
      .lerp(_goldenHorizon, goldenFactor * 0.80)
      .lerp(_sunsetHorizon, sunsetFactor * 0.96);

    if (weather !== 'clear') {
      _stormColor
        .setHex(weather === 'rain' ? 0x434f5e : 0x7a8898)
        .multiplyScalar(lerp(0.24, 1.0, dayFactor));
      const blend = weather === 'rain' ? 0.76 : 0.46;
      this.cZenith.lerp(_stormColor, blend);
      this.cMidSky.lerp(_stormColor, blend * 0.9);
      this.cHorizon.lerp(_stormColor, blend * 0.84);
    }

    // Sun & directional light color (warm daylight, molten fiery scarlet-orange sunset, cool moonlit night)
    this.cSun
      .setHex(0xfff5e4)
      .lerp(_sunWarm, goldenFactor * 0.75)
      .lerp(_sunSunset, sunsetFactor * 0.96)
      .lerp(_moonBlue, skyNightFactor);

    // Move directional light to follow motorcycle so shadows stay crisp across whole open world
    const lightDist = 148;
    const effectiveDirY = Math.max(0.16, Math.abs(this.sunDir.y));
    this.sunLight.position.set(
      focusX + this.sunDir.x * lightDist,
      focusY + effectiveDirY * lightDist,
      focusZ + this.sunDir.z * lightDist,
    );
    this.sunLight.target.position.set(focusX, focusY, focusZ);
    this.sunLight.target.updateMatrixWorld();

    // Moody dusk contrast & real-life pitch-dark night (only faint moonlight when sun is down)
    this.sunLight.color.copy(this.cSun);
    const baseSunInt = lerp(0.035, 3.1, dayFactor) * overcastDim * (1 + goldenFactor * 0.16);
    this.sunLight.intensity = lerp(baseSunInt, 1.45 * overcastDim, sunsetFactor * 0.88);

    // Hemisphere fill: collapses to near-black at night so unlit roads/hills go truly dark
    this.cGroundHemi
      .copy(_groundNight)
      .lerp(_groundDay, dayFactor)
      .lerp(_groundSunset, sunsetFactor * 0.92);
    this.hemiLight.color.copy(this.cHorizon).lerp(this.cMidSky, sunsetFactor * 0.78);
    this.hemiLight.groundColor.copy(this.cGroundHemi);
    const baseHemiInt = lerp(0.024, 0.96, dayFactor) * lerp(0.8, 1.0, overcastDim);
    this.hemiLight.intensity = lerp(baseHemiInt, 0.46 * overcastDim, sunsetFactor * 0.85);

    // Dim studio RoomEnvironment PMREM almost completely at night so unlit materials stay genuinely pitch-dark
    const dayEnvInt = lerp(0.028, 1.0, dayFactor) * lerp(0.75, 1.0, overcastDim);
    scene.environmentIntensity = lerp(dayEnvInt, 0.52 * overcastDim, sunsetFactor * 0.72);

    // Crisp dark twilight fog during sunset & ink-black horizon fog at night
    this.cFog.copy(this.cHorizon).lerp(_sunsetFog, sunsetFactor * 0.92);
    this.fog.color.copy(this.cFog);
    scene.background = this.cFog;
    const baseFog =
      weather === 'rain'
        ? 0.0028
        : weather === 'overcast'
          ? 0.0018
          : lerp(lerp(0.0016, 0.00095, dayFactor), 0.00055, sunsetFactor);
    this.fog.density = baseFog * preset.fogDensityScale;

    // Update Solar Corona & Wide Horizon Anamorphic Flare (flattened & molten at sunset like Photo 1)
    const flareDist = 1350;
    const sunVis =
      !isInTunnel && elev > -0.025
        ? smoothstep(-0.025, 0.04, elev) *
          (weather === 'clear' ? 1.0 : weather === 'overcast' ? 0.35 : 0.05)
        : 0;

    if (sunVis > 0.01) {
      camera.getWorldDirection(_camForward);
      const lookDot = clamp(_camForward.dot(this.sunDir), 0, 1);
      const glareBoost = 0.42 + Math.pow(lookDot, 2.8) * (0.82 + sunsetFactor * 0.25);

      const sx = camera.position.x + this.sunDir.x * flareDist;
      const sy = camera.position.y + this.sunDir.y * flareDist;
      const sz = camera.position.z + this.sunDir.z * flareDist;

      this.sunCoronaSprite.visible = true;
      this.sunCoronaSprite.position.set(sx, sy, sz);
      this.sunCoronaMat.color.copy(this.cSun);
      this.sunCoronaMat.opacity = clamp(
        sunVis * glareBoost * lerp(0.70, 0.46, sunsetFactor),
        0,
        0.85,
      );
      const coronaW = lerp(340, 680, Math.max(goldenFactor, sunsetFactor)) * (0.88 + lookDot * 0.32);
      const coronaH = coronaW * lerp(1.0, 0.46, sunsetFactor);
      this.sunCoronaSprite.scale.set(coronaW, coronaH, 1);

      this.sunStreakSprite.visible = lookDot > 0.28;
      this.sunStreakSprite.position.set(sx, sy, sz);
      this.sunStreakMat.color.copy(this.cSun);
      this.sunStreakMat.opacity = clamp(
        sunVis * Math.pow(lookDot, 3.6) * (0.58 + goldenFactor * 0.22 + sunsetFactor * 0.34),
        0,
        0.88,
      );
      const streakW = lerp(820, 1420, lookDot);
      this.sunStreakSprite.scale.set(streakW, 125 + goldenFactor * 35 + sunsetFactor * 40, 1);
    } else {
      this.sunCoronaSprite.visible = false;
      this.sunStreakSprite.visible = false;
    }

    // Push sky shader uniforms
    this.skyMaterial.uniforms.uZenithColor.value.copy(this.cZenith);
    this.skyMaterial.uniforms.uMidSkyColor.value.copy(this.cMidSky);
    this.skyMaterial.uniforms.uHorizonColor.value.copy(this.cHorizon);
    this.skyMaterial.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMaterial.uniforms.uSunColor.value.copy(this.cSun);
    this.skyMaterial.uniforms.uCloudCover.value =
      weather === 'rain' ? 0.92 : weather === 'overcast' ? 0.68 : lerp(0.35, 0.48, sunsetFactor);
    this.skyMaterial.uniforms.uNightFactor.value = skyNightFactor;
    this.skyMaterial.uniforms.uGoldenFactor.value = goldenFactor;
    this.skyMaterial.uniforms.uSunsetFactor.value = sunsetFactor;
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
