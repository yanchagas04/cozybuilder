import * as THREE from 'three';
import { NETWORK } from '../buildings/BuildingDefs';
import { t } from '../i18n/i18n';
import type { V2 } from '../math/bezier';
import { money, type Tool, type ToolContext } from './Tool';

/** Coloca postes: um clique põe um; arrastar põe uma fileira. */
export class PoleTool implements Tool {
  hint = 'hintPole';
  showGrid = true;
  overlay = 'power' as const;
  private last: V2 | null = null;
  private ring: THREE.Mesh;

  constructor(private ctx: ToolContext) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(NETWORK.power.reach - 0.8, NETWORK.power.reach, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.ring.renderOrder = 8;
  }

  activate(): void {
    this.ctx.scene.add(this.ring);
  }

  deactivate(): void {
    this.ctx.scene.remove(this.ring);
    this.last = null;
  }

  private place(p: V2): void {
    if (!this.ctx.game.buildPole(p)) return;
    const n = this.ctx.game.networks.poleAt(p)!;
    this.last = { x: n.x, z: n.z };
  }

  move(p: V2): void {
    this.ring.position.set(p.x, 0.6, p.z);
    this.ctx.tooltip(`${t('poles')} · ${money(this.ctx.game.price(NETWORK.poleCost))}`);
    if (!this.last) return;
    const step = NETWORK.power.spacing;
    let d = Math.hypot(p.x - this.last.x, p.z - this.last.z);
    while (d >= step) {
      const from: V2 = this.last;
      this.place({ x: from.x + ((p.x - from.x) / d) * step, z: from.z + ((p.z - from.z) / d) * step });
      // sem dinheiro ou bloqueado: para de tentar neste movimento
      if (this.last === from) return;
      d = Math.hypot(p.x - this.last.x, p.z - this.last.z);
    }
  }

  down(p: V2, e: PointerEvent): void {
    if (e.button === 0) this.place(p);
  }

  up(p: V2): void {
    if (this.last && Math.hypot(p.x - this.last.x, p.z - this.last.z) > 8) this.place(p);
    this.last = null;
  }
}
