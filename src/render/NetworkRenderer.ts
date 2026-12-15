import * as THREE from 'three';
import type { Networks } from '../sim/Network';
import { GeoBuilder } from './GeoBuilder';
import { MAT } from './materials';
import { MAP_HALF } from '../roads/RoadGraph';

const POLE_HEIGHT = 7;

/** Postes e fios sempre visíveis; canos só na vista subterrânea. */
export class NetworkRenderer {
  private poles = new THREE.Group();
  private pipes = new THREE.Group();
  private shade: THREE.Mesh;
  private poleGeo: THREE.BufferGeometry;
  private wireMat = new THREE.LineBasicMaterial({ color: 0x3b3b3b });
  private pipeMat = new THREE.MeshBasicMaterial({ color: 0x3aa7ff, depthTest: false, transparent: true });
  private pipeGeo = new THREE.BoxGeometry(1, 0.4, 1);
  private version = -1;
  private highlighted: string | null = null;
  private marker = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 2.2, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff5a5a, depthTest: false, transparent: true }),
  );

  constructor(scene: THREE.Scene) {
    const gb = new GeoBuilder();
    gb.cylinder(0, 0, 0, 0.22, 0.18, POLE_HEIGHT, 5, 0x7a5a3a);
    gb.box(0, POLE_HEIGHT - 0.5, 0, 1.6, 0.18, 0.18, 0x6b4d31);
    this.poleGeo = gb.build();
    this.shade = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x14283c, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.shade.position.y = 0.35;
    this.shade.renderOrder = 3;
    this.pipes.visible = this.shade.visible = this.marker.visible = false;
    this.marker.renderOrder = 8;
    scene.add(this.poles, this.pipes, this.shade, this.marker);
  }

  set underground(on: boolean) {
    this.pipes.visible = this.shade.visible = on;
  }

  dirty(): void {
    this.version = -1;
  }

  /** Destaca um poste ou um cano que será removido. */
  highlight(nets: Networks, target: { pole: number } | { pipe: number } | null): void {
    const key = target ? JSON.stringify(target) : null;
    if (key === this.highlighted) return;
    this.highlighted = key;
    this.marker.visible = !!target;
    if (!target) return;
    if ('pole' in target) {
      const n = nets.poles.get(target.pole);
      if (n) this.marker.position.set(n.x, 0.6, n.z);
    } else {
      const e = nets.pipes.get(target.pipe);
      if (!e) return;
      const a = nets.pipeNodes.get(e.a)!;
      const b = nets.pipeNodes.get(e.b)!;
      this.marker.position.set((a.x + b.x) / 2, 0.6, (a.z + b.z) / 2);
    }
  }

  sync(nets: Networks): void {
    if (nets.version === this.version) return;
    this.version = nets.version;
    this.clear(this.poles);
    this.clear(this.pipes);
    if (nets.poles.size) {
      const mesh = new THREE.InstancedMesh(this.poleGeo, MAT.vertex, nets.poles.size);
      const m = new THREE.Matrix4();
      let i = 0;
      for (const n of nets.poles.values()) mesh.setMatrixAt(i++, m.makeTranslation(n.x, 0, n.z));
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.poles.add(mesh);
      const pts: number[] = [];
      for (const [a, b] of nets.wires()) pts.push(a.x, POLE_HEIGHT - 0.3, a.z, b.x, POLE_HEIGHT - 0.3, b.z);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const wires = new THREE.LineSegments(geo, this.wireMat);
      wires.frustumCulled = false;
      this.poles.add(wires);
    }
    if (nets.pipes.size) {
      const mesh = new THREE.InstancedMesh(this.pipeGeo, this.pipeMat, nets.pipes.size);
      const obj = new THREE.Object3D();
      let i = 0;
      for (const e of nets.pipes.values()) {
        const a = nets.pipeNodes.get(e.a)!;
        const b = nets.pipeNodes.get(e.b)!;
        obj.position.set((a.x + b.x) / 2, 0.5, (a.z + b.z) / 2);
        obj.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        obj.scale.set(1.6, 1, Math.hypot(b.x - a.x, b.z - a.z) + 1.6);
        obj.updateMatrix();
        mesh.setMatrixAt(i++, obj.matrix);
      }
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      this.pipes.add(mesh);
    }
  }

  private clear(group: THREE.Group): void {
    for (const o of [...group.children]) {
      group.remove(o);
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.LineSegments) o.geometry.dispose();
    }
  }
}
