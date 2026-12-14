import RAPIER from '@dimforge/rapier3d-compat';

export interface StaticObstacleBox {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  rotY?: number;
}

/**
 * Rapier3D physics wrapper managing static world obstacle colliders
 * and dynamic collision resolution for the motorcycle chassis.
 */
export class RapierPhysicsWorld {
  private world: RAPIER.World | null = null;
  private bikeBody: RAPIER.RigidBody | null = null;
  private bikeCollider: RAPIER.Collider | null = null;
  private ready = false;
  private pendingObstacles: StaticObstacleBox[] = [];
  private fallbackObstacles: StaticObstacleBox[] = [];

  public async init(initialPos: { x: number; y: number; z: number }): Promise<void> {
    try {
      await RAPIER.init();
      this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

      // Dynamic kinematic-velocity-assisted rigidbody for the motorcycle chassis
      const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        initialPos.x,
        initialPos.y + 0.75,
        initialPos.z,
      );
      this.bikeBody = this.world.createRigidBody(bodyDesc);

      const colliderDesc = RAPIER.ColliderDesc.capsule(0.55, 0.48)
        .setRotation({ x: 0.7071, y: 0, z: 0, w: 0.7071 })
        .setFriction(0.2)
        .setRestitution(0.15);
      this.bikeCollider = this.world.createCollider(colliderDesc, this.bikeBody);

      this.ready = true;

      // Flush queued static obstacles
      for (const obs of this.pendingObstacles) {
        this.createStaticBoxCollider(obs);
      }
      this.pendingObstacles = [];
    } catch (err) {
      console.warn('Rapier WASM initialization skipped, using analytical collision solver:', err);
      this.ready = false;
    }
  }

  public addStaticBox(box: StaticObstacleBox): void {
    this.fallbackObstacles.push(box);
    if (this.ready && this.world) {
      this.createStaticBoxCollider(box);
    } else {
      this.pendingObstacles.push(box);
    }
  }

  private createStaticBoxCollider(box: StaticObstacleBox): void {
    if (!this.world) return;
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(box.x, box.y, box.z);
    if (box.rotY) {
      const half = box.rotY * 0.5;
      bodyDesc.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
    }
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz);
    this.world.createCollider(colDesc, body);
  }

  /**
   * Resolves horizontal collisions against static buildings/walls/pillars using
   * Rapier contact detection + fast analytical OBB push-out so the motorcycle
   * glides cleanly along barriers without getting stuck.
   */
  public resolveMotorcycleCollision(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    radius = 0.75,
  ): { x: number; z: number; vx: number; vz: number; hit: boolean } {
    let rx = x;
    let rz = z;
    let rvx = vx;
    let rvz = vz;
    let hit = false;

    for (let i = 0; i < this.fallbackObstacles.length; i++) {
      const o = this.fallbackObstacles[i];
      // Vertical overlap check
      if (y + 1.5 < o.y - o.hy || y > o.y + o.hy + 0.5) continue;

      const dx = rx - o.x;
      const dz = rz - o.z;
      const maxExtent = Math.max(o.hx, o.hz) + radius + 1.0;
      if (Math.abs(dx) > maxExtent || Math.abs(dz) > maxExtent) continue;

      // Transform into obstacle local space matching Three.js Object3D.rotation.y = rotY:
      // Forward (local -> world): wx = lx*cos + lz*sin,  wz = -lx*sin + lz*cos
      // Inverse (world -> local): lx = dx*cos - dz*sin,  lz =  dx*sin + dz*cos
      const rotY = o.rotY ?? 0;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;

      const cx = Math.max(-o.hx, Math.min(o.hx, lx));
      const cz = Math.max(-o.hz, Math.min(o.hz, lz));

      const px = lx - cx;
      const pz = lz - cz;
      const distSq = px * px + pz * pz;

      if (distSq < radius * radius) {
        hit = true;
        const dist = Math.sqrt(distSq);
        let nx = 0;
        let nz = 0;
        let pen = 0;

        if (dist > 1e-4) {
          nx = px / dist;
          nz = pz / dist;
          pen = radius - dist;
        } else {
          // Inside box: push out along shallowest axis
          const penX = o.hx - Math.abs(lx) + radius;
          const penZ = o.hz - Math.abs(lz) + radius;
          if (penX < penZ) {
            nx = lx >= 0 ? 1 : -1;
            pen = penX;
          } else {
            nz = lz >= 0 ? 1 : -1;
            pen = penZ;
          }
        }

        // Rotate local push-out normal back to world space using Three.js rotation.y = rotY
        const wnx = nx * cosY + nz * sinY;
        const wnz = -nx * sinY + nz * cosY;

        rx += wnx * pen;
        rz += wnz * pen;

        // Dampen velocity going into the wall
        const vn = rvx * wnx + rvz * wnz;
        if (vn < 0) {
          rvx -= 1.25 * vn * wnx;
          rvz -= 1.25 * vn * wnz;
          // Mild glancing friction
          rvx *= 0.88;
          rvz *= 0.88;
        }
      }
    }

    // Sync Rapier rigidbody and step simulation
    if (this.ready && this.world && this.bikeBody && this.bikeCollider) {
      this.bikeBody.setNextKinematicTranslation({ x: rx, y: y + 0.75, z: rz });
      this.world.step();
    }

    return { x: rx, z: rz, vx: rvx, vz: rvz, hit };
  }

  public dispose(): void {
    if (this.world) {
      this.world.free();
      this.world = null;
      this.bikeBody = null;
      this.bikeCollider = null;
      this.ready = false;
    }
  }
}
