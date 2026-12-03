import * as THREE from 'three';
import { PALETTE } from '../render/materials';
import { CELL, type Zone, type ZoneGrid } from './ZoneGrid';

const ZONE_COLORS: Record<Exclude<Zone, 'none'>, number> = {
  R: PALETTE.zoneR,
  C: PALETTE.zoneC,
  I: PALETTE.zoneI,
};

/** Desenha as células de zona: coloridas (zoneadas) e uma grade clara (vazias) quando necessário. */
export class ZoneRenderer {
  private zoned: THREE.InstancedMesh;
  private grid: THREE.InstancedMesh;
  private geo: THREE.PlaneGeometry;
  private zonedMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
  private gridMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
  private cap = 0;
  private lastVersion = -1;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private c = new THREE.Color();
  showGrid = false;

  constructor(private scene: THREE.Scene) {
    this.geo = new THREE.PlaneGeometry(CELL - 0.7, CELL - 0.7).rotateX(-Math.PI / 2);
    this.zoned = this.make(1024, this.zonedMat);
    this.grid = this.make(1024, this.gridMat);
    this.cap = 1024;
  }

  private make(n: number, mat: THREE.Material): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.geo, mat, n);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 1;
    this.scene.add(m);
    return m;
  }

  private ensure(n: number): void {
    if (n <= this.cap) return;
    let cap = Math.max(1024, this.cap);
    while (cap < n) cap *= 2;
    for (const old of [this.zoned, this.grid]) {
      this.scene.remove(old);
      old.dispose();
    }
    this.zoned = this.make(cap, this.zonedMat);
    this.grid = this.make(cap, this.gridMat);
    this.cap = cap;
  }

  /** Força atualização na próxima chamada de sync (ex.: zona pintada). */
  dirty(): void {
    this.lastVersion = -1;
  }

  sync(zones: ZoneGrid): void {
    this.grid.visible = this.showGrid;
    if (zones.version === this.lastVersion) return;
    this.lastVersion = zones.version;
    this.ensure(zones.cells.size);
    let nz = 0;
    let ng = 0;
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    for (const cell of zones.cells.values()) {
      if (cell.buildingId !== null) continue;
      this.q.setFromAxisAngle(up, cell.rot);
      this.m.compose(new THREE.Vector3(cell.x, 0.04, cell.z), this.q, one);
      if (cell.zone === 'none') {
        this.grid.setMatrixAt(ng++, this.m);
      } else {
        this.zoned.setMatrixAt(nz, this.m);
        this.zoned.setColorAt(nz++, this.c.set(ZONE_COLORS[cell.zone]));
      }
    }
    this.zoned.count = nz;
    this.grid.count = ng;
    this.zoned.instanceMatrix.needsUpdate = true;
    if (this.zoned.instanceColor) this.zoned.instanceColor.needsUpdate = true;
    this.grid.instanceMatrix.needsUpdate = true;
  }
}
