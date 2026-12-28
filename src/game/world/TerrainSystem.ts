import * as THREE from 'three';
import { clamp, fbm2D, lerp, smoothstep } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { GroundSample } from '../physics/MotorcycleController';
import { computeCoastalLinkMiniParkings, type CoastalMiniParkingZone } from './CoastalLinkRoad';
import type { RoadNetwork, RoadSplineData } from './RoadNetwork';

export const SEA_LEVEL = 0.0;
const WORLD_SIZE = 1800;
const TERRAIN_SEGMENTS = 460;

export interface OceanEnvironmentParams {
  elapsedTime: number;
  sunElevation: number;
  sunsetFactor: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly roadMaterial: THREE.MeshStandardMaterial;
  public readonly waterMaterial: THREE.ShaderMaterial;
  public seaMesh: THREE.Mesh | null = null;
  public readonly roadMeshes: THREE.Mesh[] = [];

  private readonly roadReflUniforms = {
    uRoadReflMap: { value: null as THREE.Texture | null },
    uRoadReflMatrix: { value: new THREE.Matrix4() },
    uRoadWetness: { value: 0.0 },
    uHasRoadRefl: { value: 0.0 },
  };
  private readonly roadNetwork: RoadNetwork;
  private readonly coastalMiniParkings: CoastalMiniParkingZone[];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly texturesOwned: THREE.Texture[] = [];
  private readonly coastHeightTex: THREE.DataTexture;

  constructor(roadNetwork: RoadNetwork, textures: ProceduralTexturePack) {
    this.roadNetwork = roadNetwork;
    this.coastalMiniParkings = computeCoastalLinkMiniParkings(roadNetwork);
    this.group.name = 'MediterraneanTerrainSystem';

    // 1. Photorealistic Road PBR material (real asphalt aggregate + real-time wet-road planar reflections)
    this.roadMaterial = new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      roughnessMap: textures.asphaltRoughness,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.055,
      roughness: 0.84,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.roadMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uRoadReflMap = this.roadReflUniforms.uRoadReflMap;
      shader.uniforms.uRoadReflMatrix = this.roadReflUniforms.uRoadReflMatrix;
      shader.uniforms.uRoadWetness = this.roadReflUniforms.uRoadWetness;
      shader.uniforms.uHasRoadRefl = this.roadReflUniforms.uHasRoadRefl;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform mat4 uRoadReflMatrix;
          varying vec3 vRoadWorldPos;
          varying vec4 vRoadReflCoord;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 roadWp = modelMatrix * vec4(transformed, 1.0);
          vRoadWorldPos = roadWp.xyz;
          vRoadReflCoord = uRoadReflMatrix * roadWp;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uRoadReflMap;
          uniform float uRoadWetness;
          uniform float uHasRoadRefl;
          varying vec3 vRoadWorldPos;
          varying vec4 vRoadReflCoord;
          float roadHash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
          }
          float roadNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = roadHash21(i);
            float b = roadHash21(i + vec2(1.0, 0.0));
            float c = roadHash21(i + vec2(0.0, 1.0));
            float d = roadHash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          if (uHasRoadRefl > 0.5 && uRoadWetness > 0.02 && vRoadReflCoord.w > 0.001) {
            vec3 roadToCam = cameraPosition - vRoadWorldPos;
            float roadDist = length(roadToCam);
            float roadDistFade = 1.0 - smoothstep(140.0, 420.0, roadDist);
            vec3 roadV = roadToCam / max(roadDist, 0.001);
            float roadNdotV = max(roadV.y, 0.0);
            float roadFresnel = 0.04 + 0.96 * pow(1.0 - roadNdotV, 3.6);
            float p1 = roadNoise(vRoadWorldPos.xz * 0.14);
            float p2 = roadNoise(vRoadWorldPos.xz * 0.37 + vec2(11.3, 4.7));
            float puddle = smoothstep(0.32, 0.72, p1 * 0.65 + p2 * 0.35);
            vec2 reflUv = vRoadReflCoord.xy / vRoadReflCoord.w;
            float rippleDistort = (p2 - 0.5) * 0.008 * (1.0 - puddle * 0.55);
            reflUv += vec2(rippleDistort, rippleDistort * 0.6);
            vec2 edgeDist = min(reflUv, 1.0 - reflUv);
            float edgeFade = smoothstep(0.0, 0.06, min(edgeDist.x, edgeDist.y));
            vec3 planarCol = texture2D(uRoadReflMap, clamp(reflUv, 0.002, 0.998)).rgb;
            float reflWeight = clamp(uRoadWetness * roadFresnel * (0.28 + 0.58 * puddle) * edgeFade * roadDistFade, 0.0, 0.72);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, planarCol, reflWeight);
          }`,
        );
    };
    this.materials.push(this.roadMaterial);

    // 2. Bake coastal elevation DataTexture for GTA 6 shoreline depth & breaking surf foam
    this.coastHeightTex = this.bakeCoastalHeightTexture();
    this.texturesOwned.push(this.coastHeightTex);

    // 3. GTA 6-Style Ocean Shader: 4-Component Gerstner Swells, Micro-Ripples, Fresnel Sky Reflection,
    //    Subsurface Scattering Turquoise Wave Crests, Blazing Sun Glitter Path & Breaking Shoreline Foam
    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      toneMapped: true,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.5, 0.35, -0.7).normalize() },
        uSunColor: { value: new THREE.Color(0xffe7b8) },
        uSkyZenith: { value: new THREE.Color(0x134da6) },
        uSkyHorizon: { value: new THREE.Color(0xa6d2f0) },
        uFogColor: { value: new THREE.Color(0xa6d2f0) },
        uFogDensity: { value: 0.00095 },
        uDayFactor: { value: 1.0 },
        uSunsetFactor: { value: 0.0 },
        uCoastMap: { value: this.coastHeightTex },
        uWorldSize: { value: WORLD_SIZE },
        uReflMap: { value: null as THREE.Texture | null },
        uReflMatrix: { value: new THREE.Matrix4() },
        uHasPlanarRefl: { value: 0.0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform mat4 uReflMatrix;

        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        varying float vCrest;
        varying vec4 vReflCoord;

        // Analytical Gerstner wave helper
        vec3 gerstnerWave(vec2 xz, vec2 dir, float steepness, float wavelength, float speed, inout vec3 tangent, inout vec3 binormal) {
          float k = 6.2831853 / wavelength;
          float c = sqrt(9.8 / k) * speed;
          vec2 d = normalize(dir);
          float f = k * (dot(d, xz) - c * uTime);
          float a = steepness / k;

          float cosF = cos(f);
          float sinF = sin(f);

          tangent += vec3(
            -d.x * d.x * (steepness * sinF),
            d.x * (steepness * cosF),
            -d.x * d.y * (steepness * sinF)
          );
          binormal += vec3(
            -d.x * d.y * (steepness * sinF),
            d.y * (steepness * cosF),
            -d.y * d.y * (steepness * sinF)
          );

          return vec3(
            d.x * (a * cosF),
            a * sinF,
            d.y * (a * cosF)
          );
        }

        void main() {
          vec4 worldBase = modelMatrix * vec4(position, 1.0);
          vec2 xz = worldBase.xz;

          // Attenuate large geometric swell far on the horizon to prevent aliasing
          float distFromOrigin = length(xz);
          float distFade = 1.0 - smoothstep(720.0, 1950.0, distFromOrigin);

          vec3 tangent = vec3(1.0, 0.0, 0.0);
          vec3 binormal = vec3(0.0, 0.0, 1.0);
          vec3 disp = vec3(0.0);

          disp += gerstnerWave(xz, vec2(0.86, 0.51), 0.14 * distFade, 42.0, 0.85, tangent, binormal);
          disp += gerstnerWave(xz, vec2(-0.42, 0.91), 0.11 * distFade, 25.0, 0.95, tangent, binormal);
          disp += gerstnerWave(xz, vec2(0.28, -0.96), 0.08 * distFade, 15.5, 1.08, tangent, binormal);
          disp += gerstnerWave(xz, vec2(-0.92, -0.39), 0.06 * distFade, 9.8, 1.15, tangent, binormal);

          worldBase.xyz += disp;
          vWorldPos = worldBase.xyz;
          vWaveNormal = normalize(cross(binormal, tangent));
          vCrest = clamp(disp.y * 1.15 + 0.35, 0.0, 1.0);
          vReflCoord = uReflMatrix * vec4(worldBase.x, 0.0, worldBase.z, 1.0);

          gl_Position = projectionMatrix * viewMatrix * worldBase;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uDayFactor;
        uniform float uSunsetFactor;
        uniform sampler2D uCoastMap;
        uniform float uWorldSize;
        uniform sampler2D uReflMap;
        uniform float uHasPlanarRefl;

        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        varying float vCrest;
        varying vec4 vReflCoord;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        // Fast multi-layer scrolling capillary wave height for crisp sunlight sparkle
        float rippleHeight(vec2 p) {
          float h = 0.0;
          h += valueNoise(p * 0.24 + vec2(uTime * 0.42, uTime * 0.28)) * 0.50;
          h += valueNoise(p * 0.58 - vec2(uTime * 0.55, -uTime * 0.38)) * 0.30;
          h += valueNoise(p * 1.35 + vec2(-uTime * 0.72, uTime * 0.61)) * 0.20;
          return h;
        }

        void main() {
          vec3 toCam = cameraPosition - vWorldPos;
          float dist = length(toCam);
          vec3 V = toCam / max(dist, 0.001);
          vec3 L = normalize(uSunDir);

          // Sample baked coastal heightmap to determine water depth near shore & sea stack
          vec2 coastUv = vWorldPos.xz / uWorldSize + 0.5;
          float inBounds = step(0.0, coastUv.x) * step(coastUv.x, 1.0) * step(0.0, coastUv.y) * step(coastUv.y, 1.0);
          float encodedH = texture2D(uCoastMap, clamp(coastUv, 0.0, 1.0)).r;
          // Decoded terrain elevation: -8m..+24m mapped into 0..1
          float terrainH = mix(-8.0, encodedH * 32.0 - 8.0, inBounds);
          float waterDepth = max(0.0, -terrainH);

          // Compute analytical normal perturbation from scrolling micro-ripples (faded softly at extreme distance)
          float detailFade = 1.0 - smoothstep(140.0, 760.0, dist);
          float eps = 0.22;
          float hC = rippleHeight(vWorldPos.xz);
          float hX = rippleHeight(vWorldPos.xz + vec2(eps, 0.0));
          float hZ = rippleHeight(vWorldPos.xz + vec2(0.0, eps));
          vec3 rippleN = normalize(vec3((hC - hX) * 1.35 * detailFade, 1.0, (hC - hZ) * 1.35 * detailFade));

          // Combine large Gerstner wave normal with crisp capillary ripples
          vec3 N = normalize(vec3(
            vWaveNormal.x + rippleN.x * 0.62,
            vWaveNormal.y,
            vWaveNormal.z + rippleN.z * 0.62
          ));

          // Physical Schlick Fresnel (grazing angles reflect mirror-bright Mediterranean sky)
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.025 + 0.975 * pow(1.0 - NdotV, 4.6);

          // Deep pelagic navy vs. crystal shallow turquoise (ink-dark at night like real life)
          vec3 deepCol = mix(vec3(0.001, 0.003, 0.008), vec3(0.018, 0.145, 0.255), uDayFactor);
          vec3 shallowCol = mix(vec3(0.003, 0.008, 0.014), vec3(0.045, 0.44, 0.49), uDayFactor);
          vec3 sunsetDeep = vec3(0.032, 0.026, 0.036);
          vec3 sunsetShallow = vec3(0.062, 0.046, 0.052);
          deepCol = mix(deepCol, sunsetDeep, uSunsetFactor * 0.90);
          shallowCol = mix(shallowCol, sunsetShallow, uSunsetFactor * 0.88);
          float shallowMask = 1.0 - smoothstep(0.0, 5.2, waterDepth);
          vec3 waterBody = mix(deepCol, shallowCol, shallowMask);

          // Subsurface Scattering (SSS): turquoise in daytime, completely extinguished in real darkness
          float sssView = pow(clamp(dot(V, -L + N * 0.48), 0.0, 1.0), 3.4);
          float sssCrest = smoothstep(0.28, 0.92, vCrest) * (0.4 + 0.6 * sssView);
          vec3 sssColor = vec3(0.04, 0.56, 0.58) * uDayFactor * (1.0 - uSunsetFactor * 0.88);
          waterBody += sssColor * sssCrest * (0.45 + 0.35 * shallowMask);

          // Sky reflection color matching live AtmosphereSystem sky gradient
          vec3 R = reflect(-V, N);
          float reflH = clamp(R.y, 0.0, 1.0);
          // At sunset, water away from the sun reflects dark smoky slate-bronze while facing the sun reflects blazing scarlet-copper
          vec2 reflXZ = normalize(R.xz + vec2(1e-5));
          vec2 sunXZ = normalize(L.xz + vec2(1e-5));
          float reflAz = clamp(dot(reflXZ, sunXZ), 0.0, 1.0);
          vec3 sunsetWaterHoriz = mix(vec3(0.11, 0.10, 0.13), vec3(0.76, 0.23, 0.08), pow(reflAz, 2.6));
          vec3 effHorizon = mix(uSkyHorizon, sunsetWaterHoriz, uSunsetFactor * 0.92);
          vec3 effZenith = mix(uSkyZenith, vec3(0.08, 0.09, 0.13), uSunsetFactor * 0.65);
          vec3 skyRefl = mix(effHorizon, effZenith, pow(reflH, 0.65));

          // Fiery copper-orange wave reflection trail dancing across the twilight ripples
          float reflSun = max(dot(R, L), 0.0);
          float lowSunBoost = smoothstep(0.32, 0.015, L.y) * smoothstep(-0.04, 0.025, L.y);
          skyRefl += mix(uSunColor, vec3(1.0, 0.36, 0.08), uSunsetFactor) * pow(reflSun, 7.5) * (0.35 + lowSunBoost * 0.95) * max(uDayFactor, lowSunBoost);

          // Real-time planar reflection of coastline, cliffs, bridges, palms, clouds & sky
          if (uHasPlanarRefl > 0.5 && vReflCoord.w > 0.001) {
            vec2 reflUv = vReflCoord.xy / vReflCoord.w;
            reflUv += N.xz * (0.028 + 0.024 * detailFade);
            vec2 edgeDist = min(reflUv, 1.0 - reflUv);
            float edgeFade = smoothstep(0.0, 0.065, min(edgeDist.x, edgeDist.y));
            float distFadeRefl = 1.0 - smoothstep(420.0, 1650.0, dist);
            vec3 planarRefl = texture2D(uReflMap, clamp(reflUv, 0.002, 0.998)).rgb;
            skyRefl = mix(skyRefl, planarRefl, clamp(edgeFade * distFadeRefl * 0.86, 0.0, 0.9));
          }

          vec3 color = mix(waterBody, skyRefl, clamp(fresnel * mix(0.92, 0.86, uSunsetFactor), 0.0, 0.95));

          // Blazing broken copper-crimson-gold sunset glitter trail across rolling waves & micro-ripples
          vec3 H = normalize(L + V);
          float NdotH = max(dot(N, H), 0.0);
          float sunVis = smoothstep(-0.04, 0.035, L.y);
          float specTrail = pow(NdotH, 16.0) * 0.42 * uSunsetFactor;
          float specPillar = pow(NdotH, 38.0) * (0.42 + uSunsetFactor * 0.72) * lowSunBoost;
          float specBroad = pow(NdotH, 72.0) * (0.44 + lowSunBoost * 0.55);
          float specSharp = pow(NdotH, 380.0) * (3.8 + lowSunBoost * 2.2);
          float specSparkle = pow(NdotH, 1100.0) * 7.5 * detailFade;
          vec3 sunsetGlintCol = mix(uSunColor, vec3(1.0, 0.42, 0.10), uSunsetFactor * 0.72);
          vec3 sunsetCoreCol = mix(uSunColor, vec3(1.0, 0.78, 0.30), uSunsetFactor * 0.85);
          color += sunsetGlintCol * (specTrail + specPillar + specBroad) * sunVis;
          color += sunsetCoreCol * (specSharp + specSparkle) * sunVis;

          // Animated Breaking Shoreline Surf Foam + Open-Ocean Wind Whitecaps
          float foamNoise = valueNoise(vWorldPos.xz * 0.45 + vec2(uTime * 0.3, -uTime * 0.25)) * 0.65
                          + valueNoise(vWorldPos.xz * 1.15 - vec2(uTime * 0.45, uTime * 0.35)) * 0.35;
          float waveLap = sin(waterDepth * 6.8 - uTime * 2.8 + foamNoise * 5.2);
          float shoreFoam = (1.0 - smoothstep(0.05, 1.85, waterDepth)) * smoothstep(0.12, 0.68, waveLap * 0.5 + 0.5 + (1.0 - waterDepth * 0.5) * 0.4);
          float edgeFoam = (1.0 - smoothstep(0.0, 0.42, waterDepth)) * (0.65 + 0.35 * foamNoise);
          float whitecap = smoothstep(0.76, 0.96, vCrest * 0.85 + foamNoise * 0.35) * 0.32 * detailFade;
          float totalFoam = clamp(max(shoreFoam * 0.88, edgeFoam) + whitecap, 0.0, 1.0);

          vec3 foamCol = mix(vec3(0.045, 0.055, 0.08), vec3(0.95, 0.97, 0.99), uDayFactor);
          foamCol = mix(foamCol, vec3(0.48, 0.30, 0.26), uSunsetFactor * 0.78);
          foamCol = mix(foamCol, uSunColor * 1.02, 0.22 * sunVis);
          color = mix(color, foamCol, totalFoam * mix(0.86, 0.65, uSunsetFactor));

          // Seamless Horizon Exponential Fog matching scene.fog (reduced over ocean at sunset for crisp sea horizon line)
          float effFogDensity = uFogDensity * mix(1.0, 0.58, uSunsetFactor);
          float fogFactor = 1.0 - exp(-effFogDensity * effFogDensity * dist * dist);
          color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

          // Soft shallow shore alpha feather so water meets beach sand naturally
          float shoreAlpha = mix(0.76, 0.97, smoothstep(0.0, 1.4, waterDepth));
          float alpha = clamp(max(shoreAlpha, totalFoam * 0.95), 0.72, 0.99);

          gl_FragColor = vec4(color, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.materials.push(this.waterMaterial);

    this.buildTerrainMesh(textures);
    this.buildRoadRibbons();
    this.buildOceanMesh();
  }

  /**
   * Bakes coastal elevation into a 128x128 DataTexture (including offshore sea stack)
   * so the GTA 6 ocean shader renders accurate shallow turquoise coves and breaking white surf!
   */
  private bakeCoastalHeightTexture(): THREE.DataTexture {
    const size = 128;
    const data = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j++) {
      const v = j / (size - 1);
      const z = (v - 0.5) * WORLD_SIZE;
      for (let i = 0; i < size; i++) {
        const u = i / (size - 1);
        const x = (u - 0.5) * WORLD_SIZE;
        const h = this.getHeight(x, z);

        // Encode -8m..+24m into 0..255
        const normH = clamp((h + 8) / 32, 0, 1);
        const byte = Math.round(normH * 255);
        const idx = (j * size + i) * 4;
        data[idx] = byte;
        data[idx + 1] = byte;
        data[idx + 2] = byte;
        data[idx + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Computes raw natural Mostaganem Mediterranean elevation before road/city/beach grading.
   * Clean, flat-to-gently-undulating coastal plain — ZERO mountains on Sablettes beach or cities!
   */
  public getNaturalHeight(x: number, z: number): number {
    // Broad landmass mask covering Mostaganem, Salamandre, Route Côtière & long Plage Sablettes
    const radial = Math.hypot((x - 135) * 0.82, (z + 15) * 1.04);
    const islandFalloff = 1 - smoothstep(495, 650, radial);

    // Curved southern coastline hugging Corniche Salamandre & extended ~555m Route Côtière Salamandre–Sablettes
    // Kept just outside the seawalls & 3 mini-parking aprons so water/cliff never pokes up onto sidewalks!
    let coastZ = 286;
    if (x > 100) {
      if (x < 180) coastZ = lerp(286, 308, smoothstep(100, 180, x));
      else if (x < 258) coastZ = lerp(308, 272, smoothstep(180, 258, x));
      else if (x < 340) coastZ = lerp(272, 302, smoothstep(258, 340, x));
      else if (x < 424) coastZ = lerp(302, 264, smoothstep(340, 424, x));
      else if (x < 504) coastZ = lerp(264, 286, smoothstep(424, 504, x));
      else coastZ = lerp(286, 218, smoothstep(504, 615, x));
    }
    const southSeaMask = smoothstep(coastZ, coastZ + 20, z);

    // Eastern sea drop past the long sandy Plage Sablettes shoreline (zero mountains or peninsulas!)
    const eastSeaMask = smoothstep(695, 745, x);

    // Northern cove inlet directly underneath Viaduc de Mostaganem (x ~ 528, z ~ -188)
    const coveInlet = Math.exp(
      -((x - 528) * (x - 528) / 5600 + (z + 188) * (z + 188) / 5600),
    );

    // Soft, low Mostaganem coastal plain (no mountains, no steep roadside walls)
    const plain =
      5.8 +
      fbm2D(x * 0.0028, z * 0.0028, 3) * 2.4 +
      fbm2D(x * 0.0075 + 7.1, z * 0.0075 - 4.3, 2) * 0.75;

    let h = plain * islandFalloff;

    // Carve coastal cliffs, eastern sea & northern cove below sea level
    h = lerp(h, -5.5, clamp(Math.max(southSeaMask, eastSeaMask), 0, 1));
    h = lerp(h, -5.8, clamp(coveInlet * 1.15, 0, 1));

    // Sea floor outside landmass
    if (islandFalloff < 0.05) {
      h = Math.min(h, -5.0);
    }

    return h;
  }

  /**
   * Final terrain elevation blended cleanly below roads, sidewalks, mini-parkings,
   * flat city terraces, and the long sandy Plage Sablettes (ZERO ground clipping!).
   */
  public getHeight(x: number, z: number): number {
    let h = this.getNaturalHeight(x, z);

    // 1. Flat Salamandre City urban plateau (inland of Corniche Salamandre: x -220..+120, z 140..274)
    if (x > -220 && x < 126 && z > 135 && z < 276) {
      const fx = smoothstep(-220, -185, x) * (1 - smoothstep(104, 126, x));
      const fz = smoothstep(135, 168, z) * (1 - smoothstep(266, 276, z));
      const salamandreCityBlend = fx * fz;
      if (salamandreCityBlend > 0.001) {
        h = lerp(h, 4.18, salamandreCityBlend);
      }
    }

    // 2. Flat Mostaganem / Tigditt City plain behind Plage Sablettes (x 410..624, z -145..+215)
    // Eliminates ALL hills and mountains inside the city and behind Sablettes beach!
    if (x > 410 && x < 626 && z > -148 && z < 218) {
      const fx = smoothstep(410, 452, x) * (1 - smoothstep(612, 626, x));
      const fz = smoothstep(-148, -116, z) * (1 - smoothstep(186, 218, z));
      const cityBlend = fx * fz;
      if (cityBlend > 0.001) {
        h = lerp(h, 4.24, cityBlend);
      }
    }

    // 3. Wide, cleanly recessed Road + Sidewalk corridor so NO terrain triangle ever pokes above road or trotoires
    const road = this.roadNetwork.queryRoad(x, z);
    if (road.distance <= 40) {
      if (road.isBridge) {
        h = Math.min(h, -3.5);
      } else if (road.isTunnel && road.distance > road.halfWidth + 2.5) {
        // Keep terrain over tunnel barrel
      } else if (road.isTunnel) {
        h = road.roadY - 0.28;
      } else {
        const flatRadius = road.halfWidth + 7.2;
        const blendOuter = road.halfWidth + 30.0;
        const targetRoadGround = road.roadY - 0.34;
        if (road.distance <= flatRadius) {
          h = targetRoadGround;
        } else {
          const blend = smoothstep(flatRadius, blendOuter, road.distance);
          h = lerp(targetRoadGround, h, blend);
        }
      }
    }

    // 4. Clean recessed grading under Corniche Salamandre seaside concrete promenade (x -165..+110, z 268..296)
    if (x > -165 && x < 110 && z > 266 && z < 298) {
      const fx = smoothstep(-165, -148, x) * (1 - smoothstep(98, 110, x));
      const fz = smoothstep(266, 272, z) * (1 - smoothstep(286, 298, z));
      const promBlend = fx * fz;
      if (promBlend > 0.001) {
        h = lerp(h, 4.02, promBlend);
      }
    }

    // 5. Wide recessed grading under all 3 oceanfront Mini-Parking Bays, tapers & seaward cobblestone sidewalks!
    for (let pIdx = 0; pIdx < this.coastalMiniParkings.length; pIdx++) {
      const pk = this.coastalMiniParkings[pIdx];
      const dx = x - pk.centerX;
      const dz = z - pk.centerZ;
      const along = dx * pk.tx + dz * pk.tz;
      const seaOff = dx * pk.rx + dz * pk.rz;
      const halfL = pk.bayLength * 0.5 + pk.taperLength;
      const halfD = pk.bayDepth * 0.5;
      // Cover entire bay + both tapers + highway side + full 4.4m seaward grey stone sidewalk + margin
      if (Math.abs(along) < halfL + 16 && seaOff > -(halfD + 14) && seaOff < halfD + 18) {
        const ml = 1 - smoothstep(halfL + 4.5, halfL + 16, Math.abs(along));
        const innerFade = smoothstep(-(halfD + 14), -(halfD + 4), seaOff);
        if (seaOff <= halfD + 6.2) {
          const pkBlend = ml * innerFade;
          if (pkBlend > 0.001) {
            h = lerp(h, pk.centerY - 0.36, pkBlend);
          }
        } else {
          // Drop cleanly down below cliff seawall on sea side of mini-parking
          const seaDropT = smoothstep(halfD + 6.2, halfD + 15.5, seaOff);
          const outerMask = ml * (1 - smoothstep(halfD + 14, halfD + 18, seaOff));
          h = lerp(h, lerp(pk.centerY - 0.36, -5.0, seaDropT), outerMask);
        }
      }
    }

    // 6. Both Sablettes Roundabouts: wide recessed circular grading (ZERO dirt clipping aprons!)
    const dRondPointSouth = Math.hypot(x - 604, z - 192);
    if (dRondPointSouth < 44) {
      const rpBlend = 1 - smoothstep(26.5, 44, dRondPointSouth);
      h = lerp(h, 4.14, rpBlend);
    }

    const dRondPointNorth = Math.hypot(x - 604, z + 92);
    if (dRondPointNorth < 44) {
      const rpBlend = 1 - smoothstep(26.5, 44, dRondPointNorth);
      h = lerp(h, 4.14, rpBlend);
    }

    // 7. Plage Sablettes (شاطئ الصابلات): LONG, WIDE, PURE GOLDEN SANDY BEACH — ZERO MOUNTAINS!
    // Stretches smoothly from south of Rond-Point Sud (z = +218) past Rond-Point Nord (z = -126)
    {
      const along = 212 - z; // 0..332m continuous long sandy beachfront
      if (along > -24 && along < 356) {
        const bayFrac = clamp((176 - z) / 252, 0, 1);
        const bayCenterX = 622 + Math.sin(bayFrac * Math.PI) * 12.5;
        const seaOff = x - bayCenterX;
        if (seaOff > -44 && seaOff < 148) {
          const alongMask = smoothstep(-24, 14, along) * (1 - smoothstep(318, 356, along));
          let targetH = h;
          let strength = 0;

          if (seaOff < 6.5) {
            // Flat recessed road & café terrace level
            targetH = 4.16;
            strength = smoothstep(-44, -22, seaOff);
          } else if (seaOff < 19.5) {
            // Cleanly tucked beneath the 12.4m Sablettes mosaic promenade & stone retaining wall
            const t = smoothstep(6.5, 19.5, seaOff);
            targetH = lerp(4.12, 2.1, t);
            strength = 1;
          } else if (seaOff < 88) {
            // Long, wide 68.5m pure flat/gently-sloping golden sandy beach straight into the surf!
            const t = (seaOff - 19.5) / 68.5;
            targetH = lerp(2.1, -0.52, t);
            strength = 1;
          } else {
            const t = smoothstep(88, 128, seaOff);
            targetH = lerp(-0.52, -5.8, t);
            strength = 1 - smoothstep(126, 148, seaOff);
          }

          const mask = clamp(alongMask * strength, 0, 1);
          if (mask > 0.001) {
            h = lerp(h, targetH, mask);
          }
        }
      }
    }

    // 8. Flat service-plaza grading under both NAFTAL highway gas stations (recessed below forecourt concrete)
    const dCoastStation = Math.hypot(x - 132, z - 224);
    if (dCoastStation < 38) {
      const sBlend = smoothstep(25, 38, dCoastStation);
      h = lerp(4.42, h, sBlend);
    }

    const dValleyStation = Math.hypot(x + 242, z + 31);
    if (dValleyStation < 38) {
      const sBlend = smoothstep(25, 38, dValleyStation);
      h = lerp(10.85, h, sBlend);
    }

    // 9. Final strict road & sidewalk clearance guarantee:
    // Ensures NO ground triangle can ever poke upward through ANY road or adjacent trotoire!
    if (!road.isBridge && !road.isTunnel && road.distance <= road.halfWidth + 5.4) {
      h = Math.min(h, road.roadY - 0.28);
    }

    return h;
  }

  /**
   * Ground query used by motorcycle physics & camera collision avoidance.
   */
  public sampleGround(x: number, z: number): GroundSample {
    const road = this.roadNetwork.queryRoad(x, z);
    if (road.isBridge && road.distance <= road.halfWidth + 1.4) {
      return {
        height: road.roadY,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        isWater: false,
      };
    }

    if (road.isTunnel && road.distance <= road.halfWidth + 2.2) {
      return {
        height: road.roadY,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        isWater: false,
      };
    }

    // Solid elevated concrete deck physics on Corniche Salamandre promenade (seaward side of road)
    if (
      road.roadId === 'grand_loop' &&
      x >= -144 &&
      x <= 103 &&
      z > road.closestZ + road.halfWidth - 0.25 &&
      road.distance <= road.halfWidth + 13.8
    ) {
      return {
        height: road.roadY + 0.22,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        isWater: false,
      };
    }

    // Solid asphalt pullover physics on all 3 Route Côtière oceanfront Mini-Parking Bays!
    for (let pIdx = 0; pIdx < this.coastalMiniParkings.length; pIdx++) {
      const pk = this.coastalMiniParkings[pIdx];
      const dx = x - pk.centerX;
      const dz = z - pk.centerZ;
      const along = dx * pk.tx + dz * pk.tz;
      const seaOff = dx * pk.rx + dz * pk.rz;
      if (
        Math.abs(along) <= pk.bayLength * 0.5 + pk.taperLength &&
        seaOff >= -(pk.bayDepth * 0.5 + 0.6) &&
        seaOff <= pk.bayDepth * 0.5 + 4.4
      ) {
        const isSeaWalk = seaOff > pk.bayDepth * 0.5;
        return {
          height: isSeaWalk ? pk.centerY + 0.22 : pk.centerY + 0.09,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          isWater: false,
        };
      }
    }

    // Solid grey stone sidewalk physics along BOTH sides of extended Route Côtière Salamandre–Sablettes
    if (road.roadId === 'grand_loop' && x >= 98 && x <= 596 && z >= 190) {
      let tx = road.dirX;
      let tz = road.dirZ;
      if (tx < 0) {
        tx = -tx;
        tz = -tz;
      }
      const seaSide = (x - road.closestX) * -tz + (z - road.closestZ) * tx;
      if (seaSide > road.halfWidth - 0.25 && seaSide <= road.halfWidth + 4.6) {
        return {
          height: road.roadY + 0.22,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          isWater: false,
        };
      }
      if (seaSide < -(road.halfWidth - 0.25) && seaSide >= -(road.halfWidth + 2.4)) {
        return {
          height: road.roadY + 0.2,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          isWater: false,
        };
      }
    }

    // Solid asphalt surface across BOTH Rond-Point de Sablettes circular plazas (South & North!)
    if (Math.hypot(x - 604, z - 192) <= 20.2 || Math.hypot(x - 604, z + 92) <= 20.2) {
      return {
        height: 4.58,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        isWater: false,
      };
    }

    // Solid elevated mosaic deck physics on Promenade de Sablettes (eastern beachfront between both roundabouts)
    if (road.roadId === 'grand_loop' && x >= 604 && z >= -84 && z <= 184) {
      const seaSide = x - road.closestX;
      if (seaSide > road.halfWidth - 0.25 && road.distance <= road.halfWidth + 12.6) {
        return {
          height: road.roadY + 0.2,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          isWater: false,
        };
      }
    }

    const h = this.getHeight(x, z);
    const eps = 1.2;
    const hx = this.getHeight(x + eps, z) - this.getHeight(x - eps, z);
    const hz = this.getHeight(x, z + eps) - this.getHeight(x, z - eps);
    const invLen = 1 / Math.hypot(-hx, 2 * eps, -hz);

    return {
      height: road.isOnRoad ? Math.max(h, road.roadY + 0.06) : h,
      normalX: -hx * invLen,
      normalY: (2 * eps) * invLen,
      normalZ: -hz * invLen,
      isWater: h < SEA_LEVEL + 0.12 && !road.isOnRoad,
    };
  }

  private buildTerrainMesh(textures: ProceduralTexturePack): void {
    const geo = new THREE.PlaneGeometry(
      WORLD_SIZE,
      WORLD_SIZE,
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS,
    );
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const colors = new Float32Array(count * 3);

    // Pass 1: Displace vertices using road-blended Mediterranean heightfield
    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      // Keep tunnel mountain massif visually intact over the tunnel barrel
      const road = this.roadNetwork.queryRoad(vx, vz);
      let vy: number;
      if (road.isTunnel) {
        vy = Math.max(this.getNaturalHeight(vx, vz), road.roadY + 12.5);
      } else {
        vy = this.getHeight(vx, vz);
      }
      pos.setY(i, vy);
    }

    geo.computeVertexNormals();
    const norm = geo.attributes.normal as THREE.BufferAttribute;

    // Encode subtle macro biome variation + roadside gravel shoulder tint in vertex colors
    // (blended smoothly over our photorealistic tri-planar rock, grass & coastal sand PBR textures!)
    const cNeutral = new THREE.Color(0xffffff);
    const cWarmHill = new THREE.Color(0xf4ead8);
    const cLushShade = new THREE.Color(0xd2dfc6);
    const cAlpineTint = new THREE.Color(0xdad4cc);
    const cShoulder = new THREE.Color(0xcabca4);
    const cMeadowGreen = new THREE.Color(0x9ed97a);
    const cTemp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ny = norm.getY(i);
      const slope = 1 - ny;

      const nVar = 0.5 + 0.5 * fbm2D(vx * 0.016, vz * 0.016, 2);

      if (vy < 2.6) {
        cTemp.copy(cNeutral);
      } else if (vy < 32) {
        cTemp.copy(cWarmHill).lerp(cLushShade, nVar * 0.85);
      } else {
        cTemp.copy(cLushShade).lerp(cAlpineTint, smoothstep(32, 62, vy));
      }

      // Subtle stratified darkening on steep sandstone cliffs
      const cliffFactor = smoothstep(0.18, 0.45, slope);
      if (cliffFactor > 0) {
        const strata = 0.9 + 0.14 * Math.sin(vy * 0.82);
        cTemp.lerp(cNeutral, cliffFactor * 0.55);
        cTemp.multiplyScalar(strata);
      }

      // Vibrant green grass meadow tint ("petite forêt de gazon") inland beside extended Route Côtière Salamandre–Sablettes
      if (vx > 106 && vx < 590 && vz > 145 && vz < 268 && vy > 3.2) {
        const mMask =
          smoothstep(106, 132, vx) *
          (1 - smoothstep(562, 590, vx)) *
          smoothstep(145, 178, vz) *
          (1 - smoothstep(252, 272, vz));
        if (mMask > 0.01) {
          cTemp.lerp(cMeadowGreen, mMask * 0.72);
        }
      }

      // Dusty Mediterranean roadside shoulder gravel tint
      const road = this.roadNetwork.queryRoad(vx, vz);
      if (!road.isBridge && !road.isTunnel && road.distance < road.halfWidth + 5.2) {
        const shBlend = 1 - smoothstep(road.halfWidth, road.halfWidth + 5.2, road.distance);
        cTemp.lerp(cShoulder, shBlend * 0.65);
      }

      colors[i * 3] = cTemp.r;
      colors[i * 3 + 1] = cTemp.g;
      colors[i * 3 + 2] = cTemp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Photorealistic Multi-Texture Tri-Planar Terrain Material (Mountain Cliff Rock + Olive Grass + Coastal Sand)
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.02,
      bumpMap: textures.terrainDetailBump,
      bumpScale: 0.24,
    });

    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRockMap = { value: textures.mountainRockMap };
      shader.uniforms.uGrassMap = { value: textures.grassMap };
      shader.uniforms.uSandMap = { value: textures.sandMap };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNorm;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vTerrainWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uRockMap;
           uniform sampler2D uGrassMap;
           uniform sampler2D uSandMap;
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNorm;

           vec3 sampleTriplanar(sampler2D tex, vec3 pos, vec3 norm, float scale) {
             vec3 w = pow(abs(norm), vec3(4.0));
             w /= max(w.x + w.y + w.z, 0.0001);
             vec3 cx = texture2D(tex, pos.zy * scale).rgb;
             vec3 cy = texture2D(tex, pos.xz * scale).rgb;
             vec3 cz = texture2D(tex, pos.xy * scale).rgb;
             return cx * w.x + cy * w.y + cz * w.z;
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `
           vec3 wp = vTerrainWorldPos;
           vec3 wn = normalize(vTerrainWorldNorm);
           float slope = 1.0 - clamp(wn.y, 0.0, 1.0);

           // Multi-scale grass & sand sampling to eliminate tiling across broad vistas
           vec2 gUv1 = wp.xz * 0.052;
           vec2 gUv2 = vec2(wp.x * 0.015 - wp.z * 0.009, wp.x * 0.009 + wp.z * 0.015);
           vec3 grassTex = mix(
             texture2D(uGrassMap, gUv1).rgb,
             texture2D(uGrassMap, gUv2).rgb,
             0.42
           );

           vec3 sandTex = mix(
             texture2D(uSandMap, wp.xz * 0.075).rgb,
             texture2D(uSandMap, wp.xz * 0.024 + vec2(0.37, 0.19)).rgb,
             0.35
           );

           // Razor-sharp tri-planar stratified mountain cliff rock (zero UV stretching on vertical faces!)
           vec3 rockNear = sampleTriplanar(uRockMap, wp, wn, 0.042);
           vec3 rockFar = sampleTriplanar(uRockMap, wp, wn, 0.014);
           vec3 rockTex = mix(rockNear, rockFar, 0.36);

           // Elevation & slope biome masks
           float sandMask = 1.0 - smoothstep(1.4, 3.6, wp.y);
           float highRockMask = smoothstep(30.0, 56.0, wp.y) * 0.85;
           float cliffMask = smoothstep(0.14, 0.36, slope);
           float rockMask = clamp(max(cliffMask, highRockMask), 0.0, 1.0);

           // Wet darker shoreline sand right at the surf edge (y < 1.15m)
           float wetBeach = (1.0 - smoothstep(0.15, 1.25, wp.y)) * sandMask;
           sandTex *= mix(1.0, 0.62, wetBeach);

           vec3 biomeCol = mix(grassTex, sandTex, sandMask);
           biomeCol = mix(biomeCol, rockTex, rockMask);

           // Apply subtle macro vertex tint so lighting & roadside shoulders blend naturally
           #ifdef USE_COLOR
             diffuseColor.rgb *= biomeCol * vColor.rgb;
           #else
             diffuseColor.rgb *= biomeCol;
           #endif
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           // Wet shoreline sand reflects sunlit ocean sky naturally
           float wetShoreR = 1.0 - smoothstep(0.1, 1.15, vTerrainWorldPos.y);
           roughnessFactor = mix(roughnessFactor, 0.24, wetShoreR * 0.85);
          `,
        );
    };

    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    this.group.add(terrainMesh);

    this.geometries.push(geo);
    this.materials.push(terrainMat);
  }

  private buildRoadRibbons(): void {
    for (const spline of this.roadNetwork.splines) {
      this.createSplineRibbon(spline);
    }
  }

  private createSplineRibbon(spline: RoadSplineData): void {
    const pts = spline.points;
    const n = pts.length;
    const segCount = spline.closed ? n : n - 1;
    // 4-vertex watertight cross-section per slice:
    // 0: left downward skirt, 1: left road edge, 2: right road edge, 3: right downward skirt
    // Eliminates ALL floating road gaps over curves, climbs & hillsides!
    const vertCount = (segCount + 1) * 4;

    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    let accDist = 0;

    for (let i = 0; i <= segCount; i++) {
      const idx = i % n;
      const prevIdx = (idx - 1 + n) % n;
      const nextIdx = (idx + 1) % n;

      const p = pts[idx];
      const pPrev = spline.closed || idx > 0 ? pts[prevIdx] : p;
      const pNext = spline.closed || idx < n - 1 ? pts[nextIdx] : p;

      if (i > 0) {
        const prevP = pts[(i - 1) % n];
        accDist += Math.hypot(p.x - prevP.x, p.z - prevP.z);
      }

      let tx = pNext.x - pPrev.x;
      let tz = pNext.z - pPrev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;

      // Right-hand perpendicular vector
      const rx = -tz;
      const rz = tx;
      const halfW = spline.widths[idx] * 0.5;
      const skirtW = halfW + 1.15;
      const roadLift = 0.08;
      const skirtDrop = -0.68;

      const vIdx = i * 4;
      const vCoord = accDist / 13.5;

      // 0: Left skirt buried cleanly into shoulder terrain
      positions[vIdx * 3] = p.x - rx * skirtW;
      positions[vIdx * 3 + 1] = p.y + skirtDrop;
      positions[vIdx * 3 + 2] = p.z - rz * skirtW;
      uvs[vIdx * 2] = 0.01;
      uvs[vIdx * 2 + 1] = vCoord;

      // 1: Left carriageway edge
      positions[(vIdx + 1) * 3] = p.x - rx * halfW;
      positions[(vIdx + 1) * 3 + 1] = p.y + roadLift;
      positions[(vIdx + 1) * 3 + 2] = p.z - rz * halfW;
      uvs[(vIdx + 1) * 2] = 0.0;
      uvs[(vIdx + 1) * 2 + 1] = vCoord;

      // 2: Right carriageway edge
      positions[(vIdx + 2) * 3] = p.x + rx * halfW;
      positions[(vIdx + 2) * 3 + 1] = p.y + roadLift;
      positions[(vIdx + 2) * 3 + 2] = p.z + rz * halfW;
      uvs[(vIdx + 2) * 2] = 1.0;
      uvs[(vIdx + 2) * 2 + 1] = vCoord;

      // 3: Right skirt buried cleanly into shoulder/sidewalk
      positions[(vIdx + 3) * 3] = p.x + rx * skirtW;
      positions[(vIdx + 3) * 3 + 1] = p.y + skirtDrop;
      positions[(vIdx + 3) * 3 + 2] = p.z + rz * skirtW;
      uvs[(vIdx + 3) * 2] = 0.99;
      uvs[(vIdx + 3) * 2 + 1] = vCoord;

      if (i < segCount) {
        const a0 = vIdx;
        const a1 = vIdx + 1;
        const a2 = vIdx + 2;
        const a3 = vIdx + 3;
        const b0 = vIdx + 4;
        const b1 = vIdx + 5;
        const b2 = vIdx + 6;
        const b3 = vIdx + 7;
        indices.push(
          a0, a1, b0, a1, b1, b0,
          a1, a2, b1, a2, b2, b1,
          a2, a3, b2, a3, b3, b2,
        );
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.roadMaterial);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.group.add(mesh);
    this.roadMeshes.push(mesh);
    this.geometries.push(geo);
  }

  private buildOceanMesh(): void {
    const seaGeo = new THREE.PlaneGeometry(4800, 4800, 240, 240);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMesh = new THREE.Mesh(seaGeo, this.waterMaterial);
    seaMesh.position.y = SEA_LEVEL;
    this.seaMesh = seaMesh;
    this.group.add(seaMesh);
    this.geometries.push(seaGeo);
  }

  public setOceanPlanarReflection(texture: THREE.Texture | null, matrix: THREE.Matrix4 | null): void {
    const u = this.waterMaterial.uniforms;
    u.uReflMap.value = texture;
    if (matrix) {
      u.uReflMatrix.value.copy(matrix);
    }
    u.uHasPlanarRefl.value = texture && matrix ? 1.0 : 0.0;
  }

  public setRoadPlanarReflection(texture: THREE.Texture | null, matrix: THREE.Matrix4 | null): void {
    this.roadReflUniforms.uRoadReflMap.value = texture;
    if (matrix) {
      this.roadReflUniforms.uRoadReflMatrix.value.copy(matrix);
    }
    this.roadReflUniforms.uHasRoadRefl.value = texture && matrix ? 1.0 : 0.0;
  }

  public setRoadWetness(wetness: number): void {
    // 0 = sun-baked dry asphalt, 1 = glistening rain-soaked asphalt reflecting sky & headlights
    this.roadReflUniforms.uRoadWetness.value = wetness;
    this.roadMaterial.roughness = lerp(0.84, 0.15, wetness);
    this.roadMaterial.metalness = lerp(0.06, 0.26, wetness);
    this.roadMaterial.envMapIntensity = lerp(0.85, 2.35, wetness);
    this.roadMaterial.color.setHex(wetness > 0.5 ? 0x96a1b0 : 0xffffff);
  }

  public update(env: OceanEnvironmentParams): void {
    const u = this.waterMaterial.uniforms;
    u.uTime.value = env.elapsedTime;
    u.uSunDir.value.copy(env.sunDir);
    u.uSunColor.value.copy(env.sunColor);
    u.uSkyZenith.value.copy(env.skyZenith);
    u.uSkyHorizon.value.copy(env.skyHorizon);
    u.uFogColor.value.copy(env.fogColor);
    u.uFogDensity.value = env.fogDensity;
    u.uDayFactor.value = smoothstep(-0.08, 0.32, env.sunElevation);
    u.uSunsetFactor.value = env.sunsetFactor;
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.texturesOwned.forEach((t) => t.dispose());
  }
}
