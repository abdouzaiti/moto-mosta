import * as THREE from 'three';
import type { WorldPOI } from '../../config/types';
import { clamp, pointToSegment2D } from '../../utils/math';

export interface RoadNode {
  x: number;
  y: number;
  z: number;
  width: number;
  zone: string;
  isBridge?: boolean;
  isTunnel?: boolean;
}

export interface RoadSegmentSample {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  halfWidth: number;
  zone: string;
  isBridge: boolean;
  isTunnel: boolean;
  roadId: string;
  dirX: number;
  dirZ: number;
}

export interface RoadQueryResult {
  distance: number;
  roadY: number;
  halfWidth: number;
  isOnRoad: boolean;
  isShoulder: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  zone: string;
  roadId: string;
  closestX: number;
  closestZ: number;
  dirX: number;
  dirZ: number;
}

export interface RoadSplineData {
  id: string;
  closed: boolean;
  points: THREE.Vector3[];
  widths: number[];
  zones: string[];
  bridges: boolean[];
  tunnels: boolean[];
}

const CELL_SIZE = 32;

export class RoadNetwork {
  public readonly splines: RoadSplineData[] = [];
  public readonly segments: RoadSegmentSample[] = [];
  public readonly pois: WorldPOI[] = [];
  private readonly grid = new Map<string, number[]>();

  constructor() {
    this.buildNetwork();
    this.buildSpatialGrid();
    this.buildPOIs();
  }

  private buildNetwork(): void {
    // 1. Main Grand Mostaganem Coastal & Rolling Hills Loop
    // South: Corniche Salamandre (صلامندر) -> LONG undulating Route Côtière Salamandre–Sablettes
    // East: Rond-Point #1 -> Plage Sablettes (شاطئ الصابلات) -> Rond-Point #2 (Fin de Sablettes)
    // North & West: Viaduc de Mostaganem, gentle Collines de Mostaganem & Vallée de Mazagran (no excess mountains!)
    const grandLoopNodes: RoadNode[] = [
      // Western Approach -> Entrée Salamandre (صلامندر plaque right ahead!)
      { x: -185, y: 4.6, z: 260, width: 12.2, zone: 'Entrée Salamandre · صلامندر' },
      // Corniche Salamandre Waterfront Boulevard (exact sea-level elevation ~4.4m)
      { x: -120, y: 4.4, z: 268, width: 12.5, zone: 'Corniche Salamandre · صلامندر' },
      { x: -24, y: 4.4, z: 270, width: 12.5, zone: 'Corniche Salamandre · صلامندر' },
      { x: 48, y: 4.4, z: 268, width: 12.5, zone: 'Corniche Salamandre · صلامندر' },
      // EXTENDED Route Côtière Salamandre–Sablettes (~555m): rolling small climbs & descents (tal3at w habtat sghar),
      // sweeping coastal curves (virages), 3 flat-crest oceanfront mini-parkings & treeless green grass meadow!
      { x: 100, y: 4.5, z: 266, width: 14.0, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 162, y: 8.8, z: 280, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 198, y: 8.8, z: 280, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 258, y: 5.8, z: 252, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 322, y: 11.0, z: 274, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 358, y: 11.0, z: 274, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 424, y: 6.4, z: 244, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 486, y: 10.2, z: 258, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 522, y: 10.2, z: 256, width: 14.2, zone: 'Route Côtière Salamandre–Sablettes' },
      { x: 572, y: 5.6, z: 224, width: 13.4, zone: 'Route Côtière Salamandre–Sablettes' },
      // Rond-Point #1 de Sablettes ("شاطئ الصابلات يرحب بكم") -> Plage Sablettes Beachfront!
      { x: 604, y: 4.5, z: 192, width: 12.5, zone: 'Rond-Point de Sablettes · شاطئ الصابلات' },
      { x: 622, y: 4.5, z: 156, width: 12.5, zone: 'Plage Sablettes · شاطئ الصابلات' },
      { x: 634, y: 4.5, z: 86, width: 12.5, zone: 'Plage Sablettes · شاطئ الصابلات' },
      { x: 634, y: 4.5, z: 10, width: 12.5, zone: 'Plage Sablettes · شاطئ الصابلات' },
      { x: 622, y: 4.5, z: -56, width: 12.5, zone: 'Plage Sablettes · شاطئ الصابلات' },
      // Rond-Point #2 Nord de Sablettes (End of Plage Sablettes!)
      { x: 604, y: 4.5, z: -92, width: 12.5, zone: 'Rond-Point Nord Sablettes · شاطئ الصابلات' },
      // Viaduc de Mostaganem (Scenic arched stone bridge spanning northern coastal cove)
      { x: 562, y: 10.5, z: -152, width: 11.4, zone: 'Viaduc de Mostaganem', isBridge: true },
      { x: 495, y: 11.8, z: -222, width: 11.2, zone: 'Viaduc de Mostaganem', isBridge: true },
      // Gentle rolling Mostaganem inland hills & Mazagran plain (excess alpine mountains removed!)
      { x: 385, y: 13.2, z: -275, width: 11.0, zone: 'Collines de Mostaganem' },
      { x: 230, y: 14.2, z: -310, width: 11.0, zone: 'Collines de Mostaganem' },
      { x: 55, y: 14.6, z: -320, width: 11.0, zone: 'Plaine de Kharrouba' },
      { x: -120, y: 13.8, z: -302, width: 11.0, zone: 'Plaine de Kharrouba' },
      { x: -265, y: 12.2, z: -235, width: 11.0, zone: 'Vallée de Mazagran' },
      { x: -340, y: 10.8, z: -120, width: 11.0, zone: 'Vallée de Mazagran' },
      { x: -345, y: 9.8, z: 15, width: 11.0, zone: 'Vallée de Mazagran' },
      { x: -315, y: 8.2, z: 130, width: 11.2, zone: 'Route de Mazagran' },
      { x: -255, y: 6.2, z: 222, width: 11.8, zone: 'Route de Mazagran' },
    ];

    this.addRoadFromNodes('grand_loop', grandLoopNodes, true, 520);

    // 2. Route de Mazagran -> Tigditt Inland Boulevard (connects cleanly straight into Rond-Point #2!)
    const cypressCutNodes: RoadNode[] = [
      { x: -345, y: 9.8, z: 15, width: 10.2, zone: 'Forêt de Mazagran' },
      { x: -240, y: 11.2, z: -5, width: 10.2, zone: 'Forêt de Mazagran' },
      { x: -95, y: 12.0, z: 22, width: 10.2, zone: 'Plaine de Mostaganem' },
      { x: 85, y: 11.5, z: 42, width: 10.4, zone: 'Plaine de Mostaganem' },
      { x: 275, y: 9.5, z: 20, width: 10.6, zone: 'Quartier Tigditt · Mostaganem' },
      { x: 455, y: 7.2, z: -35, width: 11.0, zone: 'Quartier Tigditt · Mostaganem' },
      { x: 604, y: 4.5, z: -92, width: 11.5, zone: 'Rond-Point Nord Sablettes · شاطئ الصابلات' },
    ];
    this.addRoadFromNodes('cypress_canyon', cypressCutNodes, false, 128);

    // 3. Phare de Cap Ivi Headland Overlook Spur (branches directly off Rond-Point #2 at end of Sablettes!)
    const overlookSpurNodes: RoadNode[] = [
      { x: 604, y: 4.5, z: -92, width: 9.8, zone: 'Cap Ivi · Phare' },
      { x: 654, y: 9.2, z: -64, width: 9.5, zone: 'Cap Ivi · Phare' },
      { x: 682, y: 12.8, z: -18, width: 11.5, zone: 'Cap Ivi · Phare' },
    ];
    this.addRoadFromNodes('punta_bianca_spur', overlookSpurNodes, false, 40);

    // 4. Gentle Rolling Hills Connector (connects Plaine de Mostaganem north to Plaine de Kharrouba)
    const mountainConnectorNodes: RoadNode[] = [
      { x: -95, y: 12.0, z: 22, width: 9.8, zone: 'Plaine de Mostaganem' },
      { x: -45, y: 13.0, z: -95, width: 9.8, zone: 'Collines de Kharrouba' },
      { x: 35, y: 14.0, z: -210, width: 9.8, zone: 'Collines de Kharrouba' },
      { x: 55, y: 14.6, z: -320, width: 10.2, zone: 'Plaine de Kharrouba' },
    ];
    this.addRoadFromNodes('mountain_connector', mountainConnectorNodes, false, 72);
  }

  private addRoadFromNodes(
    id: string,
    nodes: RoadNode[],
    closed: boolean,
    divisions: number,
  ): void {
    const controlPoints = nodes.map((n) => new THREE.Vector3(n.x, n.y, n.z));
    const curve = new THREE.CatmullRomCurve3(controlPoints, closed, 'catmullrom', 0.5);

    const points: THREE.Vector3[] = [];
    const widths: number[] = [];
    const zones: string[] = [];
    const bridges: boolean[] = [];
    const tunnels: boolean[] = [];

    const count = closed ? divisions : divisions + 1;
    for (let i = 0; i < count; i++) {
      const u = closed ? i / divisions : i / divisions;
      const pt = curve.getPointAt(clamp(u, 0, 1));
      points.push(pt);

      // Map u to node index for metadata
      const totalNodes = closed ? nodes.length : nodes.length - 1;
      const fIdx = u * totalNodes;
      const i0 = Math.floor(fIdx) % nodes.length;
      const i1 = (i0 + 1) % nodes.length;
      const frac = fIdx - Math.floor(fIdx);

      const n0 = nodes[i0];
      const n1 = nodes[i1];
      widths.push(n0.width + (n1.width - n0.width) * frac);
      zones.push(frac < 0.5 ? n0.zone : n1.zone);
      bridges.push(Boolean(n0.isBridge && n1.isBridge));
      tunnels.push(Boolean(n0.isTunnel && n1.isTunnel));
    }

    this.splines.push({ id, closed, points, widths, zones, bridges, tunnels });

    const segCount = closed ? points.length : points.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      this.segments.push({
        ax: a.x,
        ay: a.y,
        az: a.z,
        bx: b.x,
        by: b.y,
        bz: b.z,
        halfWidth: ((widths[i] + widths[(i + 1) % widths.length]) * 0.5) * 0.5,
        zone: zones[i],
        isBridge: bridges[i] || bridges[(i + 1) % bridges.length],
        isTunnel: tunnels[i] || tunnels[(i + 1) % tunnels.length],
        roadId: id,
        dirX: dx / len,
        dirZ: dz / len,
      });
    }
  }

  private buildSpatialGrid(): void {
    const pad = 28; // Expand bounding box for smooth terrain transition queries
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      const minX = Math.floor((Math.min(s.ax, s.bx) - pad) / CELL_SIZE);
      const maxX = Math.floor((Math.max(s.ax, s.bx) + pad) / CELL_SIZE);
      const minZ = Math.floor((Math.min(s.az, s.bz) - pad) / CELL_SIZE);
      const maxZ = Math.floor((Math.max(s.az, s.bz) + pad) / CELL_SIZE);

      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const key = `${cx},${cz}`;
          let bucket = this.grid.get(key);
          if (!bucket) {
            bucket = [];
            this.grid.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  private buildPOIs(): void {
    this.pois.push(
      {
        id: 'poi_salamandre_entrance',
        name: 'Corniche Salamandre · صلامندر',
        subtitle: 'Mostaganem beachfront promenade, lighthouse mural & palm boulevard',
        type: 'viewpoint',
        x: -186,
        z: 259,
        heading: Math.PI * 0.45,
        interactRadius: 18,
        actionLabel: 'Admire Corniche Salamandre',
      },
      {
        id: 'poi_salamandre_pier',
        name: 'Jetée de Salamandre',
        subtitle: 'Seaside promenade pier overlooking the breaking waves',
        type: 'viewpoint',
        x: 24,
        z: 269,
        heading: Math.PI * 0.5,
        interactRadius: 20,
        actionLabel: 'Enjoy Seaside Vista',
      },
      {
        id: 'poi_gas_station',
        name: 'Station Service NAFTAL — Salamandre',
        subtitle: '24h/24 NAFTAL Mostaganem coastal fuel & boutique plaza',
        type: 'gas_station',
        x: 132,
        z: 245,
        heading: Math.PI - 0.1,
        interactRadius: 28,
        actionLabel: 'Refuel Tank at NAFTAL (100%)',
      },
      {
        id: 'poi_coastal_link_parking',
        name: 'Route Côtière · Mini-Parking Mer',
        subtitle: 'Long undulating coastal cliff curves, grey stone walk, 3 mini-parkings & green meadow',
        type: 'viewpoint',
        x: 340,
        z: 276,
        heading: Math.PI * 0.5,
        interactRadius: 24,
        actionLabel: 'Park & Admire Sea Cliffs',
      },
      {
        id: 'poi_sablettes_rondpoint',
        name: 'Rond-Point Sud · شاطئ الصابلات',
        subtitle: 'Welcome fountain roundabout, mosaic promenade, LED benches & golden sand beach',
        type: 'viewpoint',
        x: 582,
        z: 214,
        heading: Math.PI * 0.76,
        interactRadius: 24,
        actionLabel: 'Enjoy Plage Sablettes',
      },
      {
        id: 'poi_sablettes_north_rondpoint',
        name: 'Rond-Point Nord Sablettes',
        subtitle: 'Northern beachfront roundabout connecting Plage Sablettes, Tigditt & Cap Ivi',
        type: 'viewpoint',
        x: 616,
        z: -68,
        heading: -Math.PI * 0.85,
        interactRadius: 24,
        actionLabel: 'Admire Sablettes Bay',
      },
      {
        id: 'poi_punta_bianca',
        name: 'Phare de Cap Ivi · Mostaganem',
        subtitle: 'Panoramic cliffside lighthouse & coastal rock arch',
        type: 'viewpoint',
        x: 682,
        z: -18,
        heading: Math.PI * 0.35,
        interactRadius: 18,
        actionLabel: 'Admire Cap Ivi Vista',
      },
      {
        id: 'poi_cafe_riviera',
        name: 'Café de Plage Sablettes',
        subtitle: 'Whitewashed arched beachfront espresso & mint tea terrace',
        type: 'cafe',
        x: 626,
        z: 74,
        heading: Math.PI * 0.98,
        interactRadius: 19,
        actionLabel: 'Rest at Beach Café',
      },
      {
        id: 'poi_bridge',
        name: 'Viaduc de Mostaganem',
        subtitle: 'Arched stone bridge spanning the emerald coastal cove',
        type: 'bridge',
        x: 528,
        z: -188,
        heading: -Math.PI * 0.72,
        interactRadius: 22,
      },
      {
        id: 'poi_kharrouba_hills',
        name: 'Plaine de Kharrouba · Mostaganem',
        subtitle: 'Open sunlit coastal hills overlooking Mostaganem bay',
        type: 'viewpoint',
        x: 55,
        z: -320,
        heading: -Math.PI * 0.5,
        interactRadius: 22,
        actionLabel: 'Take in Kharrouba Vista',
      },
      {
        id: 'poi_gas_mountain',
        name: 'Station Service NAFTAL — Mazagran',
        subtitle: '24h/24 NAFTAL Mazagran valley service plaza & boutique',
        type: 'gas_station',
        x: -242,
        z: -19,
        heading: Math.PI + 0.12,
        interactRadius: 24,
        actionLabel: 'Refuel Tank at NAFTAL (100%)',
      },
    );
  }

  /** Fast O(1) road query at any world (x, z) coordinate */
  public queryRoad(x: number, z: number): RoadQueryResult {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    const bucket = this.grid.get(`${cx},${cz}`);

    let bestDistSq = Infinity;
    let bestSeg: RoadSegmentSample | null = null;
    let bestT = 0;
    let bestCx = x;
    let bestCz = z;

    if (bucket) {
      for (let i = 0; i < bucket.length; i++) {
        const seg = this.segments[bucket[i]];
        const hit = pointToSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        if (hit.distSq < bestDistSq) {
          bestDistSq = hit.distSq;
          bestSeg = seg;
          bestT = hit.t;
          bestCx = hit.cx;
          bestCz = hit.cz;
        }
      }
    }

    if (!bestSeg) {
      return {
        distance: 999,
        roadY: 0,
        halfWidth: 5.5,
        isOnRoad: false,
        isShoulder: false,
        isBridge: false,
        isTunnel: false,
        zone: 'Côte de Mostaganem',
        roadId: '',
        closestX: x,
        closestZ: z,
        dirX: 0,
        dirZ: 1,
      };
    }

    const distance = Math.sqrt(bestDistSq);
    const roadY = bestSeg.ay + (bestSeg.by - bestSeg.ay) * bestT;
    const isOnRoad = distance <= bestSeg.halfWidth + 0.35;
    const isShoulder = distance <= bestSeg.halfWidth + 3.2;

    return {
      distance,
      roadY,
      halfWidth: bestSeg.halfWidth,
      isOnRoad,
      isShoulder,
      isBridge: bestSeg.isBridge && distance <= bestSeg.halfWidth + 2.2,
      isTunnel: bestSeg.isTunnel && distance <= bestSeg.halfWidth + 2.5,
      zone: bestSeg.zone,
      roadId: bestSeg.roadId,
      closestX: bestCx,
      closestZ: bestCz,
      dirX: bestSeg.dirX,
      dirZ: bestSeg.dirZ,
    };
  }

  /** Nearest point on the road network (for Reset Bike / Recovery) */
  public findNearestRoadPoint(x: number, z: number): {
    x: number;
    y: number;
    z: number;
    heading: number;
  } {
    let bestDistSq = Infinity;
    let bestSeg = this.segments[0];
    let bestT = 0;
    let bestCx = 0;
    let bestCz = 0;

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const hit = pointToSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
      if (hit.distSq < bestDistSq) {
        bestDistSq = hit.distSq;
        bestSeg = seg;
        bestT = hit.t;
        bestCx = hit.cx;
        bestCz = hit.cz;
      }
    }

    const y = bestSeg.ay + (bestSeg.by - bestSeg.ay) * bestT;
    const heading = Math.atan2(bestSeg.dirX, bestSeg.dirZ);
    return { x: bestCx, y, z: bestCz, heading };
  }

  public findNearbyPoi(x: number, z: number): WorldPOI | null {
    for (let i = 0; i < this.pois.length; i++) {
      const p = this.pois[i];
      if (!p.actionLabel) continue;
      const dist = Math.hypot(x - p.x, z - p.z);
      if (dist <= p.interactRadius) {
        return p;
      }
    }
    return null;
  }
}
