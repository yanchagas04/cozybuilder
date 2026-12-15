import * as THREE from 'three';
import type { V2 } from '../math/bezier';
import type { Zone } from '../zoning/ZoneGrid';
import type { Tool, ToolContext } from './Tool';

const SIZES = [4, 10, 18, 28];

/** Pincel de zoneamento: pinta células ao longo das estradas. */
export class ZoneTool implements Tool {
  hint = 'hintZone';
  showGrid = true;
  private painting = false;
  private ring: THREE.Mesh;
  static sizeIndex = 1;

  constructor(
    private ctx: ToolContext,
    public zone: Zone,
  ) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    this.ring.renderOrder = 5;
  }

  get radius(): number {
    return SIZES[ZoneTool.sizeIndex];
  }

  activate(): void {
    this.ctx.scene.add(this.ring);
  }

  deactivate(): void {
    this.ctx.scene.remove(this.ring);
    this.painting = false;
  }

  private paint(p: V2): void {
    this.ctx.game.paintZone(this.ctx.game.zones.query(p, this.radius), this.zone);
  }

  move(p: V2): void {
    this.ring.position.set(p.x, 0.3, p.z);
    this.ring.scale.setScalar(this.radius);
    if (this.painting) this.paint(p);
  }

  down(p: V2, e: PointerEvent): void {
    if (e.button !== 0) return;
    this.painting = true;
    this.paint(p);
  }

  up(): void {
    this.painting = false;
  }

  key(e: KeyboardEvent): void {
    if (e.key === '[') ZoneTool.sizeIndex = Math.max(0, ZoneTool.sizeIndex - 1);
    if (e.key === ']') ZoneTool.sizeIndex = Math.min(SIZES.length - 1, ZoneTool.sizeIndex + 1);
    this.ring.scale.setScalar(this.radius);
  }

  static setSize(i: number): void {
    ZoneTool.sizeIndex = Math.max(0, Math.min(SIZES.length - 1, i));
  }
}
