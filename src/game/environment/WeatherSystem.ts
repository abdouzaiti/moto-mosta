import * as THREE from 'three';
import type { WeatherType } from '../../config/types';
import { clamp, damp } from '../../utils/math';

const MAX_DROPS = 1600;
const BOX_RADIUS = 26;
const BOX_HEIGHT = 22;

export class WeatherSystem {
  public readonly rainLines: THREE.LineSegments;
  public wetness = 0;

  private readonly positions: Float32Array;
  private readonly seeds: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;
  private activeCount = 900;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(MAX_DROPS * 2 * 3);
    this.seeds = new Float32Array(MAX_DROPS * 4);

    for (let i = 0; i < MAX_DROPS; i++) {
      this.seeds[i * 4] = (Math.random() - 0.5) * BOX_RADIUS * 2;
      this.seeds[i * 4 + 1] = Math.random() * BOX_HEIGHT;
      this.seeds[i * 4 + 2] = (Math.random() - 0.5) * BOX_RADIUS * 2;
      this.seeds[i * 4 + 3] = 0.8 + Math.random() * 0.5; // Fall speed multiplier
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.LineBasicMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    this.rainLines = new THREE.LineSegments(this.geometry, this.material);
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);
  }

  public setRainCount(count: number): void {
    this.activeCount = clamp(Math.floor(count), 150, MAX_DROPS);
  }

  public update(
    dt: number,
    weather: WeatherType,
    centerX: number,
    centerY: number,
    centerZ: number,
    velX: number,
    velZ: number,
    isInTunnel: boolean,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const targetWet = weather === 'rain' ? 1.0 : weather === 'overcast' ? 0.22 : 0.0;
    this.wetness = damp(this.wetness, targetWet, 0.9, safeDt);

    const raining = weather === 'rain' && !isInTunnel;
    if (!raining) {
      this.rainLines.visible = false;
      return;
    }

    this.rainLines.visible = true;
    this.geometry.setDrawRange(0, this.activeCount * 2);

    const pos = this.positions;
    const fallBase = 24;
    const streakLen = 0.72;
    const windSlantX = -velX * 0.045 + 0.14;
    const windSlantZ = -velZ * 0.045 + 0.08;

    for (let i = 0; i < this.activeCount; i++) {
      const si = i * 4;
      let rx = this.seeds[si];
      let ry = this.seeds[si + 1];
      let rz = this.seeds[si + 2];
      const spd = this.seeds[si + 3];

      ry -= fallBase * spd * safeDt;
      rx -= velX * safeDt * 0.45;
      rz -= velZ * safeDt * 0.45;

      // Wrap seamlessly inside camera-centered rain volume
      if (ry < 0) ry += BOX_HEIGHT;
      if (rx > BOX_RADIUS) rx -= BOX_RADIUS * 2;
      else if (rx < -BOX_RADIUS) rx += BOX_RADIUS * 2;
      if (rz > BOX_RADIUS) rz -= BOX_RADIUS * 2;
      else if (rz < -BOX_RADIUS) rz += BOX_RADIUS * 2;

      this.seeds[si] = rx;
      this.seeds[si + 1] = ry;
      this.seeds[si + 2] = rz;

      const wx = centerX + rx;
      const wy = centerY + ry - 2.0;
      const wz = centerZ + rz;

      const pi = i * 6;
      pos[pi] = wx;
      pos[pi + 1] = wy;
      pos[pi + 2] = wz;
      pos[pi + 3] = wx + windSlantX;
      pos[pi + 4] = wy - streakLen;
      pos[pi + 5] = wz + windSlantZ;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
