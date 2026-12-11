import * as THREE from 'three';
import { type IconKind, iconMaterial } from '../render/Icons';
import { MAT } from '../render/materials';
import type { Building } from '../sim/Building';
import { serviceObject, zoneGeometry } from './BuildingFactory';

interface View {
  building: Building;
  obj: THREE.Object3D;
  height: number;
  /** progresso da animação de construção (0..1) */
  grow: number;
  icon: THREE.Sprite | null;
  iconKind: IconKind | null;
}

/** Malhas, ícones de alerta, destaque e animação dos prédios. */
export class BuildingRenderer {
  private views = new Map<number, View>();
  private buildingGroup = new THREE.Group();
  private iconGroup = new THREE.Group();
  private highlighted: number | null = null;

  constructor(scene: THREE.Scene) {
    scene.add(this.buildingGroup, this.iconGroup);
  }

  add(b: Building, animate: boolean): void {
    const view: View = { building: b, obj: new THREE.Group(), height: 10, grow: animate ? 0 : 1, icon: null, iconKind: null };
    this.views.set(b.id, view);
    this.buildMesh(view);
  }

  remove(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    this.buildingGroup.remove(view.obj);
    if (view.icon) this.iconGroup.remove(view.icon);
    this.views.delete(id);
  }

  /** Refaz a malha depois que nível ou abandono mudam. */
  rebuild(id: number, animate = false): void {
    const view = this.views.get(id);
    if (!view) return;
    if (animate) view.grow = 0;
    this.buildMesh(view);
  }

  /** Reposiciona depois que o lote se desloca. */
  move(b: Building): void {
    const view = this.views.get(b.id);
    if (!view) return;
    view.obj.position.set(b.x, 0, b.z);
    view.obj.rotation.y = b.rot;
    view.icon?.position.set(b.x, view.height + 3, b.z);
  }

  animate(dt: number, spinning: boolean): void {
    for (const view of this.views.values()) {
      if (view.grow < 1) {
        view.grow = Math.min(1, view.grow + dt * 1.2);
        const e = 1 - (1 - view.grow) ** 3;
        view.obj.scale.set(1, Math.max(0.02, e), 1);
      }
      if (view.building.kind === 'service' && spinning)
        for (const sp of view.obj.userData.spin ?? []) (sp as THREE.Object3D).rotation.z += dt * 2.2;
    }
  }

  updateIcon(b: Building): void {
    const view = this.views.get(b.id);
    if (!view) return;
    const kind: IconKind | null = b.abandoned ? 'abandoned' : !b.powered ? 'power' : !b.watered ? 'water' : null;
    if (kind === view.iconKind) return;
    if (view.icon) this.iconGroup.remove(view.icon);
    view.icon = null;
    view.iconKind = kind;
    if (!kind) return;
    const sp = new THREE.Sprite(iconMaterial(kind));
    sp.scale.set(3.2, 3.2, 1);
    sp.position.set(b.x, view.height + 3, b.z);
    sp.renderOrder = 10;
    view.icon = sp;
    this.iconGroup.add(sp);
  }

  pick(ray: THREE.Raycaster): number | null {
    const hit = ray.intersectObjects(this.buildingGroup.children, true)[0];
    return hit ? (hit.object.userData.buildingId ?? null) : null;
  }

  highlight(id: number | null): void {
    if (id === this.highlighted) return;
    const restore = this.highlighted !== null ? this.views.get(this.highlighted) : undefined;
    if (restore) this.paint(restore.obj, restore.building.abandoned ? MAT.abandoned : MAT.vertex);
    this.highlighted = id;
    const view = id !== null ? this.views.get(id) : undefined;
    if (view) this.paint(view.obj, MAT.highlight);
  }

  private paint(obj: THREE.Object3D, material: THREE.Material): void {
    obj.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = material;
    });
  }

  private buildMesh(view: View): void {
    const b = view.building;
    this.buildingGroup.remove(view.obj);
    let obj: THREE.Object3D;
    if (b.kind === 'zone') {
      const geo = zoneGeometry(b.zone!, b.level, b.variant);
      const mesh = new THREE.Mesh(geo, b.abandoned ? MAT.abandoned : MAT.vertex);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      obj = mesh;
      view.height = geo.boundingBox!.max.y;
    } else {
      obj = serviceObject(b.service!);
      view.height = new THREE.Box3().setFromObject(obj).max.y;
    }
    obj.position.set(b.x, 0, b.z);
    obj.rotation.y = b.rot;
    obj.traverse((o) => (o.userData.buildingId = b.id));
    view.obj = obj;
    this.buildingGroup.add(obj);
  }
}
