import * as THREE from 'three';
import type { V2 } from '../math/bezier';
import { Rng } from '../math/random';
import { SpatialHash } from '../math/SpatialHash';
import { MAP_HALF } from '../roads/RoadGraph';
import { GeoBuilder } from './GeoBuilder';
import { MAT, PALETTE } from './materials';

interface Tree {
  i: number;
  x: number;
  z: number;
  alive: boolean;
}

/** Árvores decorativas instanciadas; somem quando algo é construído em cima. */
export class Trees {
  mesh: THREE.InstancedMesh;
  private trees: Tree[] = [];
  private hash = new SpatialHash<Tree>(20);
  private m = new THREE.Matrix4();
  private hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(scene: THREE.Scene, seed = 42) {
    const gb = new GeoBuilder();
    gb.cylinder(0, 0, 0, 0.35, 0.25, 2.2, 5, PALETTE.trunk);
    gb.blob(0, 3.6, 0, 2.0, PALETTE.leaves[0]);
    gb.blob(0.4, 5.0, 0.2, 1.4, PALETTE.leaves[1]);
    const geo = gb.build();

    const R = new Rng(seed).next;
    const pts: V2[] = [];
    // bosques: aglomerados ao redor de centros aleatórios
    for (let k = 0; k < 40; k++) {
      const cx = (R() * 2 - 1) * MAP_HALF * 0.95;
      const cz = (R() * 2 - 1) * MAP_HALF * 0.95;
      const n = 15 + Math.floor(R() * 40);
      const rad = 20 + R() * 50;
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2;
        const d = Math.sqrt(R()) * rad;
        pts.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d });
      }
    }
    // árvores fora da área (colinas não têm, só a faixa ao redor)
    for (let i = 0; i < 500; i++) {
      const side = Math.floor(R() * 4);
      const along = (R() * 2 - 1) * (MAP_HALF + 150);
      const out = MAP_HALF + 8 + R() * 120;
      pts.push(
        side === 0 ? { x: along, z: -out } : side === 1 ? { x: along, z: out } : side === 2 ? { x: -out, z: along } : { x: out, z: along },
      );
    }

    this.mesh = new THREE.InstancedMesh(geo, MAT.vertex, pts.length);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    const c = new THREE.Color();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    pts.forEach((p, i) => {
      if (Math.abs(p.x) > MAP_HALF - 2 && Math.abs(p.x) < MAP_HALF + 6) p.x += Math.sign(p.x) * 8;
      const t: Tree = { i, x: p.x, z: p.z, alive: true };
      this.trees.push(t);
      if (Math.abs(p.x) <= MAP_HALF && Math.abs(p.z) <= MAP_HALF) this.hash.insert(p.x, p.z, t);
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      const sc = 0.7 + R() * 0.7;
      s.set(sc, sc * (0.85 + R() * 0.4), sc);
      this.m.compose(new THREE.Vector3(p.x, 0, p.z), q, s);
      this.mesh.setMatrixAt(i, this.m);
      this.matrices[i] = this.m.clone();
      c.setHSL(0.27 + R() * 0.08, 0.35 + R() * 0.2, 0.75 + R() * 0.25);
      this.mesh.setColorAt(i, c);
    });
    scene.add(this.mesh);
  }

  /** Remove árvores dentro do raio. */
  clear(p: V2, r: number): void {
    let changed = false;
    for (const t of this.hash.query(p.x, p.z, r)) {
      if (!t.alive) continue;
      if (Math.hypot(t.x - p.x, t.z - p.z) > r) continue;
      t.alive = false;
      this.mesh.setMatrixAt(t.i, this.hidden);
      changed = true;
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private matrices: THREE.Matrix4[] = [];

  restoreAll(): void {
    for (const t of this.trees) {
      if (t.alive) continue;
      t.alive = true;
      this.mesh.setMatrixAt(t.i, this.matrices[t.i]);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  removedIndices(): number[] {
    return this.trees.filter((t) => !t.alive).map((t) => t.i);
  }

  removeIndices(ids: number[]): void {
    for (const i of ids) {
      const t = this.trees[i];
      if (!t?.alive) continue;
      t.alive = false;
      this.mesh.setMatrixAt(i, this.hidden);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
