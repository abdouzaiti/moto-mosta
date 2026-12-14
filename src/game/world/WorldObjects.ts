import * as THREE from 'three';
import { createSeededRandom } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import { buildCoastalLinkRoad, type CoastalLinkAssets } from './CoastalLinkRoad';
import { buildNaftalGasStations, type NaftalStationAssets } from './NaftalGasStation';
import type { RoadNetwork } from './RoadNetwork';
import { buildSablettesBeach, type SablettesBeachAssets } from './SablettesBeach';
import { buildSalamandreCorniche, type SalamandreCornicheAssets } from './SalamandreCorniche';
import type { TerrainSystem } from './TerrainSystem';

export class WorldObjects {
  public readonly group = new THREE.Group();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly nightEmissiveMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly nightPointLights: THREE.PointLight[] = [];
  private naftalStations: NaftalStationAssets | null = null;
  private salamandreCorniche: SalamandreCornicheAssets | null = null;
  private coastalLinkRoad: CoastalLinkAssets | null = null;
  private sablettesBeach: SablettesBeachAssets | null = null;

  // Scalable instanced foliage meshes for graphics presets
  private foliageEntries: { mesh: THREE.InstancedMesh; maxCount: number }[] = [];

  constructor(
    roadNetwork: RoadNetwork,
    terrain: TerrainSystem,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ) {
    this.group.name = 'MediterraneanWorldObjects';

    this.buildViaductBridge(roadNetwork, textures, rapier);
    this.buildMountainTunnel(roadNetwork, textures, rapier);
    this.buildPortoBiancoVillage(terrain, textures, rapier);
    this.buildSalamandreWaterfront(roadNetwork, terrain, textures, rapier);
    this.buildCoastalLink(roadNetwork, terrain, textures, rapier);
    this.buildSablettesWaterfront(roadNetwork, terrain, textures, rapier);
    this.buildGasStations(terrain, rapier);
    this.buildRoadsideCafe(terrain, rapier);
    this.buildPuntaBiancaOverlookAndSeaStack(terrain, textures, rapier);
    this.buildRoadsideGuardrailsAndSigns(roadNetwork);
    this.buildMediterraneanForestsAndRocks(roadNetwork, terrain);
    this.buildCoastalPalmTrees(roadNetwork, terrain);
  }

  private buildSalamandreWaterfront(
    roadNetwork: RoadNetwork,
    terrain: TerrainSystem,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const built = buildSalamandreCorniche(roadNetwork, terrain, textures, rapier, 8);
    this.salamandreCorniche = built;
    this.group.add(built.group);
    this.nightEmissiveMaterials.push(...built.nightEmissives);
    this.nightPointLights.push(...built.nightLights);
  }

  private buildCoastalLink(
    roadNetwork: RoadNetwork,
    terrain: TerrainSystem,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const built = buildCoastalLinkRoad(roadNetwork, terrain, textures, rapier, 8);
    this.coastalLinkRoad = built;
    this.group.add(built.group);
    this.nightEmissiveMaterials.push(...built.nightEmissives);
    this.nightPointLights.push(...built.nightLights);
  }

  private buildSablettesWaterfront(
    roadNetwork: RoadNetwork,
    terrain: TerrainSystem,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const built = buildSablettesBeach(roadNetwork, terrain, textures, rapier, 8);
    this.sablettesBeach = built;
    this.group.add(built.group);
    this.nightEmissiveMaterials.push(...built.nightEmissives);
    this.nightPointLights.push(...built.nightLights);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  // --- 1. Viadotto San Marco: Arched Mediterranean Stone Bridge ---
  private buildViaductBridge(
    roadNetwork: RoadNetwork,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.stoneBridgeMap,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );

    const lampGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        emissive: 0xffb347,
        emissiveIntensity: 0.2,
      }),
    );
    this.nightEmissiveMaterials.push(lampGlowMat);

    const bridgeSegs = roadNetwork.segments.filter((s) => s.isBridge);
    const deckGeo = this.trackGeo(new THREE.BoxGeometry(12.2, 1.35, 1));
    const parapetGeo = this.trackGeo(new THREE.BoxGeometry(0.65, 1.1, 1));
    const pierGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 22, 3.8));
    const lampPoleGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 4.4, 8));
    const lampHeadGeo = this.trackGeo(new THREE.SphereGeometry(0.28, 10, 10));
    const poleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.7, roughness: 0.35 }),
    );

    bridgeSegs.forEach((seg, idx) => {
      const mx = (seg.ax + seg.bx) * 0.5;
      const my = (seg.ay + seg.by) * 0.5;
      const mz = (seg.az + seg.bz) * 0.5;
      const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) + 0.4;
      const yaw = Math.atan2(seg.bx - seg.ax, seg.bz - seg.az);

      // Stone bridge deck underside
      const deck = new THREE.Mesh(deckGeo, stoneMat);
      deck.position.set(mx, my - 0.65, mz);
      deck.rotation.y = yaw;
      deck.scale.set(1, 1, len);
      deck.receiveShadow = true;
      deck.castShadow = true;
      this.group.add(deck);

      // Stone parapets on both sides + Rapier colliders
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      for (const side of [-1, 1]) {
        const px = mx + rx * side * 5.85;
        const pz = mz + rz * side * 5.85;
        const parapet = new THREE.Mesh(parapetGeo, stoneMat);
        parapet.position.set(px, my + 0.55, pz);
        parapet.rotation.y = yaw;
        parapet.scale.set(1, 1, len);
        parapet.castShadow = true;
        parapet.receiveShadow = true;
        this.group.add(parapet);

        rapier.addStaticBox({
          x: px,
          y: my + 0.6,
          z: pz,
          hx: 0.45,
          hy: 1.2,
          hz: len * 0.5,
          rotY: yaw,
        });
      }

      // Tall stone support piers & decorative bridge lamps every 3 segments
      if (idx % 3 === 1) {
        const pier = new THREE.Mesh(pierGeo, stoneMat);
        pier.position.set(mx, my - 11.8, mz);
        pier.rotation.y = yaw;
        pier.castShadow = true;
        pier.receiveShadow = true;
        this.group.add(pier);

        for (const side of [-1, 1]) {
          const lx = mx + rx * side * 5.95;
          const lz = mz + rz * side * 5.95;
          const pole = new THREE.Mesh(lampPoleGeo, poleMat);
          pole.position.set(lx, my + 2.6, lz);
          this.group.add(pole);

          const bulb = new THREE.Mesh(lampHeadGeo, lampGlowMat);
          bulb.position.set(lx, my + 4.85, lz);
          this.group.add(bulb);
        }
      }
    });
  }

  // --- 2. Galleria del Vento: Carved Limestone Mountain Tunnel ---
  private buildMountainTunnel(
    roadNetwork: RoadNetwork,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const tunnelWallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b3e42,
        map: textures.stoneBridgeMap,
        roughness: 0.92,
        side: THREE.DoubleSide,
      }),
    );

    const tunnelLightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd384,
        emissive: 0xffaa33,
        emissiveIntensity: 3.2,
      }),
    );

    const tunnelSegs = roadNetwork.segments.filter((s) => s.isTunnel);
    const archGeo = this.trackGeo(
      new THREE.CylinderGeometry(6.8, 6.8, 1, 16, 1, true, 0, Math.PI),
    );
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);

    const lightFixtureGeo = this.trackGeo(new THREE.BoxGeometry(1.4, 0.16, 0.45));

    tunnelSegs.forEach((seg, idx) => {
      const mx = (seg.ax + seg.bx) * 0.5;
      const my = (seg.ay + seg.by) * 0.5;
      const mz = (seg.az + seg.bz) * 0.5;
      const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) + 0.7;
      const yaw = Math.atan2(seg.bx - seg.ax, seg.bz - seg.az);

      // Barrel vault ceiling & walls
      const arch = new THREE.Mesh(archGeo, tunnelWallMat);
      arch.position.set(mx, my + 0.1, mz);
      arch.rotation.y = yaw;
      arch.scale.set(1, 0.92, len);
      arch.receiveShadow = true;
      this.group.add(arch);

      // Side colliders so bike stays cleanly inside tunnel walls
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      for (const side of [-1, 1]) {
        rapier.addStaticBox({
          x: mx + rx * side * 6.45,
          y: my + 2.5,
          z: mz + rz * side * 6.45,
          hx: 0.6,
          hy: 3.0,
          hz: len * 0.52,
          rotY: yaw,
        });
      }

      // Warm overhead sodium ceiling strip lights
      if (idx % 2 === 0) {
        const fixture = new THREE.Mesh(lightFixtureGeo, tunnelLightMat);
        fixture.position.set(mx, my + 6.0, mz);
        fixture.rotation.y = yaw;
        this.group.add(fixture);
      }

      // Add a couple real point lights inside tunnel for dramatic interior reflections
      if (idx % 5 === 2) {
        const ptLight = new THREE.PointLight(0xffb454, 14, 34, 1.6);
        ptLight.position.set(mx, my + 5.2, mz);
        this.group.add(ptLight);
      }
    });
  }

  // --- 3. Porto Bianco Mediterranean Coastal Village ---
  private buildPortoBiancoVillage(
    terrain: TerrainSystem,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const rand = createSeededRandom(90812);

    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.terracottaMap,
        roughness: 0.78,
        metalness: 0.04,
      }),
    );

    const plinthStoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.stoneBridgeMap,
        color: 0xd9ceba,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );

    const corniceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xece3d2,
        roughness: 0.82,
      }),
    );

    const ironMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1f2429,
        roughness: 0.42,
        metalness: 0.72,
      }),
    );

    const windowNightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd28a,
        emissive: 0xffa838,
        emissiveIntensity: 0.0,
      }),
    );
    this.nightEmissiveMaterials.push(windowNightMat);

    // Subtle sunlit Mediterranean plaster tints layered over the photorealistic villa facade
    const stuccoColors = [0xffffff, 0xf8efe2, 0xf5e2cc, 0xf2d9c2, 0xf6f3eb];
    const villaWallMats = stuccoColors.map((hex) =>
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: hex,
          map: textures.stuccoMap,
          roughness: 0.84,
          metalness: 0.02,
        }),
      ),
    );

    // Hand-placed hillside Mostaganem / Tigditt villas stepped cleanly inland behind eastern Plage Sablettes
    // (kept north of z < 138 so the extended Salamandre–Sablettes inland grass meadow stays 100% open green gazon!)
    const villaSpots: { x: number; z: number; w: number; h: number; d: number; rot: number; stories?: number }[] = [
      { x: 576, z: 122, w: 14, h: 12.0, d: 11, rot: 1.52, stories: 3 },
      { x: 582, z: 72, w: 15, h: 13.0, d: 11, rot: 1.55, stories: 4 },
      { x: 580, z: 36, w: 13, h: 10.5, d: 10, rot: 1.48, stories: 3 },
      { x: 574, z: 0, w: 14, h: 11.5, d: 11, rot: 1.42, stories: 3 },
      { x: 562, z: -32, w: 13, h: 10.5, d: 10, rot: 1.25, stories: 3 },
      { x: 544, z: 66, w: 15, h: 13.5, d: 11, rot: 1.4, stories: 4 },
      { x: 538, z: 28, w: 13, h: 10.8, d: 10, rot: 1.32, stories: 3 },
      { x: 530, z: -6, w: 12, h: 9.8, d: 10, rot: 1.15, stories: 3 },
      { x: 508, z: 58, w: 14, h: 12.0, d: 11, rot: 0.95, stories: 3 },
      { x: 502, z: 20, w: 13, h: 10.5, d: 10, rot: 0.82, stories: 3 },
      { x: 478, z: 68, w: 14, h: 12.5, d: 10, rot: 0.35, stories: 4 },
      { x: 520, z: 112, w: 13, h: 11.0, d: 10, rot: 1.18, stories: 3 },
      { x: 548, z: 118, w: 15, h: 12.8, d: 11, rot: 1.4, stories: 4 },
    ];

    const chimneyGeo = this.trackGeo(new THREE.BoxGeometry(0.9, 2.2, 0.9));

    for (const v of villaSpots) {
      const groundY = terrain.getHeight(v.x, v.z);
      if (groundY < 1.2) continue;

      const villaGroup = new THREE.Group();
      villaGroup.position.set(v.x, groundY, v.z);
      villaGroup.rotation.y = v.rot;

      // 1. Stone foundation plinth anchored deep into hillside terrain (eliminates floating corners!)
      const plinthH = 3.2;
      const plinth = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(v.w + 0.55, plinthH, v.d + 0.55)),
        plinthStoneMat,
      );
      plinth.position.y = -0.6;
      plinth.receiveShadow = true;
      plinth.castShadow = true;
      villaGroup.add(plinth);

      // 2. Main Photorealistic Mediterranean Villa Body
      const wallMat = villaWallMats[Math.floor(rand() * villaWallMats.length)];
      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(v.w, v.h, v.d)),
        wallMat,
      );
      body.position.y = 0.8 + v.h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      villaGroup.add(body);

      // 3. Projecting 3D Stone Cornice Eaves Band
      const cornice = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(v.w + 0.85, 0.42, v.d + 0.85)),
        corniceMat,
      );
      cornice.position.y = 0.8 + v.h + 0.12;
      cornice.castShadow = true;
      villaGroup.add(cornice);

      // 4. Projecting 3D Concrete Balconies + Wrought-Iron Railings on front/back upper floors
      const balconyY = 0.8 + v.h * 0.58;
      const balcW = v.w * 0.64;
      for (const side of [-1, 1]) {
        const slab = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(balcW, 0.22, 1.15)),
          corniceMat,
        );
        slab.position.set(0, balconyY, side * (v.d * 0.5 + 0.52));
        slab.castShadow = true;
        villaGroup.add(slab);

        const railTop = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(balcW, 0.08, 0.08)),
          ironMat,
        );
        railTop.position.set(0, balconyY + 0.96, side * (v.d * 0.5 + 1.02));
        villaGroup.add(railTop);

        const railMid = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(balcW, 0.05, 0.05)),
          ironMat,
        );
        railMid.position.set(0, balconyY + 0.5, side * (v.d * 0.5 + 1.02));
        villaGroup.add(railMid);

        for (const postFrac of [-0.48, -0.16, 0.16, 0.48]) {
          const post = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.06, 0.92, 0.06)),
            ironMat,
          );
          post.position.set(balcW * postFrac, balconyY + 0.48, side * (v.d * 0.5 + 1.02));
          villaGroup.add(post);
        }
      }

      // 5. Pitched Photorealistic Terracotta Tiled Hip Roof + Chimney
      const roofH = 2.8 + rand() * 1.1;
      const roof = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(Math.hypot(v.w, v.d) * 0.56, roofH, 4)),
        roofMat,
      );
      roof.position.y = 0.8 + v.h + 0.25 + roofH * 0.5;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      roof.receiveShadow = true;
      villaGroup.add(roof);

      const chimney = new THREE.Mesh(chimneyGeo, plinthStoneMat);
      chimney.position.set(v.w * 0.22, 0.8 + v.h + roofH * 0.65, -v.d * 0.16);
      chimney.castShadow = true;
      villaGroup.add(chimney);

      // 6. Recessed Warm Nighttime Window Lights (discrete glowing panes on upper floor)
      for (const wx of [-v.w * 0.25, v.w * 0.25]) {
        const winGlow = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(1.4, 1.8, v.d + 0.08)),
          windowNightMat,
        );
        winGlow.position.set(wx, 0.8 + v.h * 0.68, 0);
        villaGroup.add(winGlow);
      }

      this.group.add(villaGroup);

      rapier.addStaticBox({
        x: v.x,
        y: groundY + v.h * 0.5 + 0.5,
        z: v.z,
        hx: v.w * 0.54,
        hy: v.h * 0.56,
        hz: v.d * 0.54,
        rotY: v.rot,
      });
    }

    // Iconic Mediterranean Stone Bell Tower anchoring the Tigditt / Mostaganem skyline
    const towerX = 552;
    const towerZ = 48;
    const towerY = terrain.getHeight(towerX, towerZ);
    const towerGroup = new THREE.Group();
    towerGroup.position.set(towerX, towerY - 0.4, towerZ);

    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.stoneBridgeMap,
        color: 0xede2cc,
        roughness: 0.85,
      }),
    );

    const shaft = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.6, 22, 5.6)),
      stoneMat,
    );
    shaft.position.y = 11;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    towerGroup.add(shaft);

    const belfry = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.4, 4.2, 4.4)),
      windowNightMat,
    );
    belfry.position.y = 23.2;
    towerGroup.add(belfry);

    const spire = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(4.5, 5.6, 4)),
      roofMat,
    );
    spire.position.y = 27.6;
    spire.rotation.y = Math.PI / 4;
    spire.castShadow = true;
    towerGroup.add(spire);

    this.group.add(towerGroup);
    rapier.addStaticBox({ x: towerX, y: towerY + 11, z: towerZ, hx: 3, hy: 12, hz: 3 });
  }

  // --- 4. Authentic NAFTAL Highway Service Stations (Coastal & Valley) ---
  private buildGasStations(terrain: TerrainSystem, rapier: RapierPhysicsWorld): void {
    const placements = [
      { x: 132, y: terrain.getHeight(132, 224), z: 224, rot: -0.1 },
      { x: -242, y: terrain.getHeight(-242, -31), z: -31, rot: 0.12 },
    ];

    const built = buildNaftalGasStations(placements, rapier, 8);
    this.naftalStations = built;
    this.group.add(built.group);
    this.nightEmissiveMaterials.push(...built.nightEmissives);
    this.nightPointLights.push(...built.nightLights);
  }

  // --- 5. Café du Port: Mostaganem Harbor Espresso Terrace (inland harbor plaza) ---
  private buildRoadsideCafe(terrain: TerrainSystem, rapier: RapierPhysicsWorld): void {
    const cx = 568;
    const cz = -114;
    const cy = terrain.getHeight(cx, cz);

    const g = new THREE.Group();
    g.position.set(cx, cy, cz);
    g.rotation.y = 0.72;

    const stoneDeckMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xcfc2a9, roughness: 0.88 }),
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b472d, roughness: 0.82 }),
    );
    const umbrellaMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc95a38, roughness: 0.72 }),
    );
    const creamMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf4eee1, roughness: 0.82 }),
    );

    // Raised stone terrace
    const deck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(16, 0.45, 11)), stoneDeckMat);
    deck.position.y = 0.15;
    deck.receiveShadow = true;
    g.add(deck);

    // Café bar pavilion
    const bar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.5, 3.6, 4.2)), creamMat);
    bar.position.set(0, 2.0, -3.2);
    bar.castShadow = true;
    bar.receiveShadow = true;
    g.add(bar);

    // Timber pergola beams
    for (const px of [-6.5, -2.2, 2.2, 6.5]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 3.4, 0.24)), woodMat);
      post.position.set(px, 1.9, 3.6);
      post.castShadow = true;
      g.add(post);
    }
    const header = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(14, 0.24, 0.28)), woodMat);
    header.position.set(0, 3.6, 3.6);
    g.add(header);

    // 3 Patio umbrellas & bistro tables
    for (const tx of [-4.2, 0, 4.2]) {
      const table = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 14)),
        creamMat,
      );
      table.position.set(tx, 1.05, 1.4);
      g.add(table);

      const pole = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 2.7, 8)),
        woodMat,
      );
      pole.position.set(tx, 1.55, 1.4);
      g.add(pole);

      const canopy = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(1.75, 0.65, 8)),
        umbrellaMat,
      );
      canopy.position.set(tx, 2.95, 1.4);
      canopy.castShadow = true;
      g.add(canopy);
    }

    const cafeLight = new THREE.PointLight(0xffc97a, 0, 24, 1.5);
    cafeLight.position.set(0, 3.2, 1.0);
    g.add(cafeLight);
    this.nightPointLights.push(cafeLight);

    this.group.add(g);
    rapier.addStaticBox({ x: cx, y: cy + 2, z: cz, hx: 4.5, hy: 2, hz: 2.5, rotY: 0.72 });
  }

  // --- 6. Punta Bianca Cliffside Viewpoint, Lighthouse & Coastal Sea Stack ---
  private buildPuntaBiancaOverlookAndSeaStack(
    terrain: TerrainSystem,
    textures: ProceduralTexturePack,
    rapier: RapierPhysicsWorld,
  ): void {
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.stoneBridgeMap,
        color: 0xd8cdb8,
        roughness: 0.86,
      }),
    );

    // Coastal Lighthouse on Cap Ivi / Mostaganem eastern headland (framing the northern end of Plage Sablettes!)
    const lhX = 692;
    const lhZ = -12;
    const lhY = terrain.getHeight(lhX, lhZ);
    const lhGroup = new THREE.Group();
    lhGroup.position.set(lhX, lhY - 0.5, lhZ);

    const lhWhite = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.68 }),
    );
    const lhRed = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc83728, roughness: 0.55 }),
    );
    const beaconMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff5cc,
        emissive: 0xffd266,
        emissiveIntensity: 2.8,
      }),
    );

    const tower = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.8, 2.9, 17, 16)),
      lhWhite,
    );
    tower.position.y = 8.5;
    tower.castShadow = true;
    lhGroup.add(tower);

    const stripeBand = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(2.15, 2.38, 3.4, 16)),
      lhRed,
    );
    stripeBand.position.y = 11.2;
    lhGroup.add(stripeBand);

    const lantern = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.35, 1.35, 2.4, 14)),
      beaconMat,
    );
    lantern.position.y = 18.2;
    lhGroup.add(lantern);

    const cap = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.9, 2.1, 14)), lhRed);
    cap.position.y = 20.4;
    lhGroup.add(cap);

    this.group.add(lhGroup);
    rapier.addStaticBox({ x: lhX, y: lhY + 9, z: lhZ, hx: 3, hy: 10, hz: 3 });

    // Dramatic Photorealistic Stratified Sandstone Sea Stack & Coastal Arch offshore
    const cliffMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd6c7b0,
        map: textures.mountainRockMap,
        bumpMap: textures.terrainDetailBump,
        bumpScale: 0.35,
        roughness: 0.93,
      }),
    );

    const stackGroup = new THREE.Group();
    stackGroup.position.set(716, 0, 10);

    const mainRock = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(14, 21, 32, 9)),
      cliffMat,
    );
    mainRock.position.set(0, 14, 0);
    mainRock.scale.set(1.45, 1, 0.95);
    mainRock.castShadow = true;
    mainRock.receiveShadow = true;
    stackGroup.add(mainRock);

    const rockShoulder = new THREE.Mesh(
      this.trackGeo(new THREE.DodecahedronGeometry(13, 1)),
      cliffMat,
    );
    rockShoulder.position.set(19, 8, -5);
    rockShoulder.scale.set(1.2, 0.85, 1.0);
    stackGroup.add(rockShoulder);

    // Seaward coastal arch bridge rock
    const archSpan = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(28, 8, 12)),
      cliffMat,
    );
    archSpan.position.set(34, 18, -6);
    stackGroup.add(archSpan);

    const archPillar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(6, 9, 22, 8)),
      cliffMat,
    );
    archPillar.position.set(44, 10, -6);
    stackGroup.add(archPillar);

    this.group.add(stackGroup);

    // Stone Scenic Belvedere Balustrade overlooking the sea at Cap Ivi
    const overlookPad = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(12, 13.5, 1.8, 18)),
      stoneMat,
    );
    overlookPad.position.set(682, terrain.getHeight(682, -18) - 0.7, -18);
    overlookPad.receiveShadow = true;
    this.group.add(overlookPad);
  }

  // --- 7. Instanced Coastal Guardrails & European Road Signs ---
  private buildRoadsideGuardrailsAndSigns(roadNetwork: RoadNetwork): void {
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.95, 0.14));
    const railGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.28, 3.6));
    const railMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc2c8d1, metalness: 0.72, roughness: 0.36 }),
    );

    const signPostGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 2.6, 8));
    const signBoardGeo = this.trackGeo(new THREE.BoxGeometry(0.85, 0.85, 0.06));
    const signBoardMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6a825, roughness: 0.4, metalness: 0.1 }),
    );

    const railMatrices: THREE.Matrix4[] = [];
    const postMatrices: THREE.Matrix4[] = [];
    const signMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const segs = roadNetwork.segments;
    for (let i = 0; i < segs.length; i += 2) {
      const s = segs[i];
      if (s.isBridge || s.isTunnel) continue;

      const mx = (s.ax + s.bx) * 0.5;
      const my = (s.ay + s.by) * 0.5;
      const mz = (s.az + s.bz) * 0.5;
      const yaw = Math.atan2(s.bx - s.ax, s.bz - s.az);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      // Skip generic guardrails along Corniche Salamandre, extended Route Côtière & Plage Sablettes (both roundabouts!)
      const inCustomCoastalZone =
        (mx > -176 && mx < 108 && mz > 215) ||
        (mx >= 96 && mx <= 622 && mz > 175) ||
        (mx >= 580 && mz > -118 && mz < 220);

      // Put steel coastal guardrails on outer edge of highway & mountain pass outside our custom coastal promenades
      if (s.roadId === 'grand_loop' && !inCustomCoastalZone) {
        const outerSide = -1;
        const gx = mx + rx * outerSide * (s.halfWidth + 0.95);
        const gz = mz + rz * outerSide * (s.halfWidth + 0.95);

        dummy.position.set(gx, my + 0.58, gz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());

        dummy.position.set(gx, my + 0.42, gz);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());
      }

      // Chevron / scenic warning signs every 14 segments (skip custom coastal link & beachfront promenades)
      if (i % 14 === 0 && !inCustomCoastalZone) {
        const sx = mx + rx * (s.halfWidth + 1.65);
        const sz = mz + rz * (s.halfWidth + 1.65);
        dummy.position.set(sx, my + 1.3, sz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        signMatrices.push(dummy.matrix.clone());
      }
    }

    const addInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
    ) => {
      if (matrices.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      matrices.forEach((m, idx) => im.setMatrixAt(idx, m));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = true;
      this.group.add(im);
    };

    addInstanced(railGeo, railMat, railMatrices);
    addInstanced(postGeo, railMat, postMatrices);
    addInstanced(signPostGeo, railMat, signMatrices);

    if (signMatrices.length > 0) {
      const boards = new THREE.InstancedMesh(signBoardGeo, signBoardMat, signMatrices.length);
      const offsetMat = new THREE.Matrix4().makeTranslation(0, 1.1, 0);
      const tmp = new THREE.Matrix4();
      signMatrices.forEach((m, idx) => {
        tmp.multiplyMatrices(m, offsetMat);
        boards.setMatrixAt(idx, tmp);
      });
      boards.instanceMatrix.needsUpdate = true;
      boards.computeBoundingSphere();
      this.group.add(boards);
    }
  }

  // --- 8. Dense GPU-Instanced Mediterranean Cypresses & Umbrella Pines ---
  private buildMediterraneanForestsAndRocks(
    roadNetwork: RoadNetwork,
    terrain: TerrainSystem,
  ): void {
    const rand = createSeededRandom(314159);

    // Multi-part Mediterranean Tree Geometries:
    // A. Slender Tuscan Cypress (trunk + tapered foliage column)
    const cypressTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 3.2, 6));
    cypressTrunkGeo.translate(0, 1.6, 0);
    const cypressCrownGeo = this.trackGeo(new THREE.ConeGeometry(1.35, 11.5, 8));
    cypressCrownGeo.translate(0, 7.6, 0);

    // B. Mediterranean Umbrella Pine / Olive Tree (trunk + sculpted broad canopy dome)
    const pineTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 6.2, 7));
    pineTrunkGeo.translate(0, 3.1, 0);
    const pineCrownGeo = this.trackGeo(new THREE.DodecahedronGeometry(3.4, 1));
    pineCrownGeo.scale(1.25, 0.56, 1.25);
    pineCrownGeo.translate(0, 7.1, 0);

    const trunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 }),
    );
    const cypressLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2f4f2f, roughness: 0.86 }),
    );
    const pineLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x436634, roughness: 0.85 }),
    );

    const cypressTransforms: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
    const pineTransforms: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];

    const dummy = new THREE.Object3D();
    const baseCypressColor = new THREE.Color();
    const basePineColor = new THREE.Color();

    // Sample candidate points across the Mostaganem landmass (excess mountain boulders removed!)
    for (let i = 0; i < 2500; i++) {
      const x = -420 + rand() * 1100;
      const z = (rand() - 0.5) * 900;

      // Avoid Tigditt village, Corniche Salamandre, Plage Sablettes + both Roundabouts, NAFTAL stations,
      // AND STRICTLY ZERO TREES in the entire extended Route Côtière Salamandre–Sablettes grass meadow ("pas des arbres")!
      if (Math.hypot(x - 538, z - 48) < 68) continue;
      if (x > -180 && x < 108 && z > 205 && z < 315) continue;
      if (x > 96 && x < 626 && z > 136 && z < 335) continue;
      if (x > 576 && z > -122 && z < 235) continue;
      if (Math.hypot(x - 132, z - 224) < 38) continue;
      if (Math.hypot(x + 242, z + 31) < 38) continue;
      if (Math.hypot(x - 568, z + 114) < 24) continue;

      const road = roadNetwork.queryRoad(x, z);
      if (road.distance < road.halfWidth + 3.4) continue;

      const h = terrain.getHeight(x, z);
      if (h < 2.8) continue;

      const scale = 0.78 + rand() * 0.62;
      const rotY = rand() * Math.PI * 2;
      dummy.position.set(x, h - 0.35, z);
      dummy.rotation.set((rand() - 0.5) * 0.08, rotY, (rand() - 0.5) * 0.08);
      dummy.scale.set(scale, scale * (0.9 + rand() * 0.25), scale);
      dummy.updateMatrix();

      const roll = rand();
      if (roll < 0.48 && cypressTransforms.length < 440) {
        baseCypressColor.setHSL(0.31 + (rand() - 0.5) * 0.04, 0.34, 0.22 + rand() * 0.09);
        cypressTransforms.push({ matrix: dummy.matrix.clone(), color: baseCypressColor.clone() });
      } else if (pineTransforms.length < 460) {
        basePineColor.setHSL(0.28 + (rand() - 0.5) * 0.06, 0.36, 0.28 + rand() * 0.11);
        pineTransforms.push({ matrix: dummy.matrix.clone(), color: basePineColor.clone() });
      }
    }

    const buildInstancedGroup = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      items: { matrix: THREE.Matrix4; color: THREE.Color }[],
      tintColor: boolean,
      castShadow: boolean,
    ) => {
      if (items.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, idx) => {
        im.setMatrixAt(idx, it.matrix);
        if (tintColor) im.setColorAt(idx, it.color);
      });
      im.instanceMatrix.needsUpdate = true;
      if (tintColor && im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = castShadow;
      im.receiveShadow = true;
      this.group.add(im);
      this.foliageEntries.push({ mesh: im, maxCount: items.length });
    };

    buildInstancedGroup(cypressTrunkGeo, trunkMat, cypressTransforms, false, false);
    buildInstancedGroup(cypressCrownGeo, cypressLeafMat, cypressTransforms, true, true);

    buildInstancedGroup(pineTrunkGeo, trunkMat, pineTransforms, false, false);
    buildInstancedGroup(pineCrownGeo, pineLeafMat, pineTransforms, true, true);
  }

  // --- 9. GTA 5 / GTA 6 Iconic Coastal Palm Trees lining Costa Azzurra & Porto Bianco ---
  private buildCoastalPalmTrees(roadNetwork: RoadNetwork, terrain: TerrainSystem): void {
    const rand = createSeededRandom(551923);

    // Build curved tapered palm trunk via CatmullRomCurve3 + TubeGeometry
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.28, 3.4, 0.14),
      new THREE.Vector3(0.72, 7.0, 0.25),
      new THREE.Vector3(1.18, 10.4, 0.32),
    ]);
    const trunkGeo = this.trackGeo(new THREE.TubeGeometry(trunkCurve, 10, 0.28, 7, false));
    // Taper trunk smoothly toward crown
    const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const y = tPos.getY(i);
      const frac = Math.min(Math.max(y / 10.4, 0), 1);
      const center = trunkCurve.getPoint(frac);
      const taper = 1.25 - frac * 0.62;
      tPos.setX(i, center.x + (tPos.getX(i) - center.x) * taper);
      tPos.setZ(i, center.z + (tPos.getZ(i) - center.z) * taper);
    }
    trunkGeo.computeVertexNormals();

    // Build merged arching palm frond crown (10 curved drooping tropical fronds)
    const crownTop = new THREE.Vector3(1.18, 10.35, 0.32);
    const frondPositions: number[] = [];
    const frondNormals: number[] = [];
    const frondIndices: number[] = [];
    let vertOffset = 0;

    const addFrond = (angle: number, length: number, droop: number, lift: number, width: number) => {
      const segs = 6;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const perpX = -sinA;
      const perpZ = cosA;

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * length;
        const y = crownTop.y + Math.sin(t * Math.PI * 0.85) * lift - t * t * droop;
        const cx = crownTop.x + cosA * r;
        const cz = crownTop.z + sinA * r;
        const halfW = Math.sin(t * Math.PI) * width * (1 - t * 0.28) + 0.04;
        const vDip = halfW * 0.24;

        // Left blade edge, center spine, right blade edge
        frondPositions.push(
          cx - perpX * halfW, y - vDip, cz - perpZ * halfW,
          cx, y + 0.05, cz,
          cx + perpX * halfW, y - vDip, cz + perpZ * halfW,
        );
        frondNormals.push(
          -perpX * 0.25, 0.96, -perpZ * 0.25,
          0, 1, 0,
          perpX * 0.25, 0.96, perpZ * 0.25,
        );

        if (s < segs) {
          const base = vertOffset + s * 3;
          const next = base + 3;
          frondIndices.push(
            base, base + 1, next,
            base + 1, next + 1, next,
            base + 1, base + 2, next + 1,
            base + 2, next + 2, next + 1,
          );
        }
      }
      vertOffset += (segs + 1) * 3;
    };

    // Lower drooping tier (6 long fronds) + upper sunlit tier (4 shorter arching fronds)
    for (let f = 0; f < 6; f++) {
      addFrond((f / 6) * Math.PI * 2 + 0.15, 4.3, 2.35, 1.35, 0.72);
    }
    for (let f = 0; f < 4; f++) {
      addFrond((f / 4) * Math.PI * 2 + 0.55, 3.2, 0.95, 1.95, 0.58);
    }

    const frondGeo = this.trackGeo(new THREE.BufferGeometry());
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPositions, 3));
    frondGeo.setAttribute('normal', new THREE.Float32BufferAttribute(frondNormals, 3));
    frondGeo.setIndex(frondIndices);
    frondGeo.computeVertexNormals();

    const palmTrunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7c644c, roughness: 0.94 }),
    );
    const palmFrondMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f6e2d,
        roughness: 0.68,
        side: THREE.DoubleSide,
      }),
    );

    const palmMatrices: THREE.Matrix4[] = [];
    const palmColors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();

    // Line the southern coastal boulevard, Porto Bianco waterfront & beach overlooks with palm trees
    const segs = roadNetwork.segments;
    for (let i = 0; i < segs.length; i += 3) {
      const s = segs[i];
      if (s.isBridge || s.isTunnel) continue;
      const mx = (s.ax + s.bx) * 0.5;
      const mz = (s.az + s.bz) * 0.5;
      // Place palms along western approach outside Salamandre, extended Route Côtière (NO TREES!) & Plage Sablettes!
      if (mx > -175 && mx < 110 && mz > 215) continue;
      if (mx >= 96 && mx < 626 && mz > 136) continue;
      if (mx >= 576 && mz > -122 && mz < 235) continue;
      if (mz < 120) continue;

      const yaw = Math.atan2(s.bx - s.ax, s.bz - s.az);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      for (const side of [-1, 1]) {
        if (rand() > 0.68) continue;
        const offset = s.halfWidth + 3.2 + rand() * 4.5;
        const px = mx + rx * side * offset;
        const pz = mz + rz * side * offset;

        // Avoid gas station plaza
        if (Math.hypot(px - 132, pz - 224) < 36) continue;

        const py = terrain.getHeight(px, pz);
        if (py < 0.7 || py > 24) continue;

        const scale = 0.85 + rand() * 0.42;
        dummy.position.set(px, py - 0.35, pz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(scale, scale * (0.9 + rand() * 0.25), scale);
        dummy.updateMatrix();
        palmMatrices.push(dummy.matrix.clone());

        cTmp.setHSL(0.26 + (rand() - 0.5) * 0.05, 0.44, 0.28 + rand() * 0.11);
        palmColors.push(cTmp.clone());
      }
    }

    if (palmMatrices.length > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeo, palmTrunkMat, palmMatrices.length);
      const fronds = new THREE.InstancedMesh(frondGeo, palmFrondMat, palmMatrices.length);
      palmMatrices.forEach((m, idx) => {
        trunks.setMatrixAt(idx, m);
        fronds.setMatrixAt(idx, m);
        fronds.setColorAt(idx, palmColors[idx]);
      });
      trunks.instanceMatrix.needsUpdate = true;
      fronds.instanceMatrix.needsUpdate = true;
      if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      fronds.computeBoundingSphere();
      trunks.castShadow = true;
      fronds.castShadow = true;
      trunks.receiveShadow = true;
      fronds.receiveShadow = true;
      this.group.add(trunks, fronds);
      this.foliageEntries.push(
        { mesh: trunks, maxCount: palmMatrices.length },
        { mesh: fronds, maxCount: palmMatrices.length },
      );
    }
  }

  public setFoliageDensity(density: number): void {
    for (const entry of this.foliageEntries) {
      entry.mesh.count = Math.max(12, Math.floor(entry.maxCount * density));
    }
  }

  public setNightFactor(nightFactor: number): void {
    for (const mat of this.nightEmissiveMaterials) {
      mat.emissiveIntensity = 0.15 + nightFactor * 2.4;
    }
    for (const light of this.nightPointLights) {
      light.intensity = nightFactor * 16;
    }
  }

  public dispose(): void {
    this.naftalStations?.dispose();
    this.salamandreCorniche?.dispose();
    this.coastalLinkRoad?.dispose();
    this.sablettesBeach?.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
