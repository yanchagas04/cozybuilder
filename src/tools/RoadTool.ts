import * as THREE from 'three';
import { t } from '../i18n/i18n';
import type { V2 } from '../math/bezier';
import { MAT } from '../render/materials';
import type { Anchor, RoadType } from '../roads/RoadGraph';
import { buildRoadGeometry } from '../roads/RoadRenderer';
import { type Tool, type ToolContext, money } from './Tool';

export type RoadMode = 'straight' | 'curved';

/** Desenha estradas retas ou curvas (Bézier), com encaixe em nós e estradas existentes. */
export class RoadTool implements Tool {
  showGrid = true;
  private start: Anchor | null = null;
  private ctrl: V2 | null = null;
  private ghost: THREE.Mesh | null = null;
  private marker: THREE.Mesh;
  private ctrlMarker: THREE.Mesh;
  private last: V2 = { x: 0, z: 0 };

  constructor(
    private ctx: ToolContext,
    public type: RoadType,
    public mode: RoadMode,
  ) {
    this.marker = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.4, 16), MAT.ghostOk);
    this.ctrlMarker = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    this.marker.renderOrder = this.ctrlMarker.renderOrder = 5;
  }

  get hint(): string {
    return this.mode === 'straight' ? 'hintStraight' : 'hintCurved';
  }

  activate(): void {
    this.ctx.scene.add(this.marker);
  }

  deactivate(): void {
    this.reset();
    this.ctx.scene.remove(this.marker);
  }

  private reset(): void {
    this.start = null;
    this.ctrl = null;
    this.clearGhost();
    this.ctx.scene.remove(this.ctrlMarker);
    this.ctx.tooltip(null);
  }

  private clearGhost(): void {
    if (!this.ghost) return;
    this.ctx.scene.remove(this.ghost);
    this.ghost.geometry.dispose();
    this.ghost = null;
  }

  private snap(p: V2): Anchor {
    return this.ctx.game.graph.snap(p, 7);
  }

  move(p: V2): void {
    this.last = p;
    const g = this.ctx.game;
    const s = this.snap(p);
    this.marker.position.set(s.p.x, 0.3, s.p.z);
    this.clearGhost();
    if (!this.start) {
      this.ctx.tooltip(null);
      return;
    }
    const plan = g.graph.plan(this.start, this.ctrl, s, this.type, g.serviceBlocked);
    if (plan.length < 0.5) return;
    const cost = g.price(plan.cost);
    const valid = plan.valid && g.canAfford(cost);
    this.ghost = new THREE.Mesh(buildRoadGeometry(plan.curve, this.type, 0, 0), valid ? MAT.ghostOk : MAT.ghostBad);
    this.ghost.position.y = 0.08;
    this.ghost.renderOrder = 4;
    this.ctx.scene.add(this.ghost);
    const info = `${money(cost)} · ${Math.round(plan.length)} m`;
    const reason = !plan.valid ? t(plan.reason!) : !g.canAfford(cost) ? t('noMoney') : '';
    this.ctx.tooltip(reason ? `${reason}\n${info}` : info, !valid);
  }

  down(p: V2, e: PointerEvent): void {
    if (e.button !== 0) return;
    const g = this.ctx.game;
    const s = this.snap(p);
    if (!this.start) {
      this.start = s;
      return;
    }
    if (this.mode === 'curved' && !this.ctrl) {
      this.ctrl = { x: s.p.x, z: s.p.z };
      this.ctrlMarker.position.set(s.p.x, 1.2, s.p.z);
      this.ctx.scene.add(this.ctrlMarker);
      this.move(p);
      return;
    }
    const plan = g.graph.plan(this.start, this.ctrl, s, this.type, g.serviceBlocked);
    if (!plan.valid) {
      g.toast(plan.reason!, undefined, 'error');
      return;
    }
    if (!g.buildRoad(plan)) return;
    // continua a partir do fim da estrada construída
    this.start = g.graph.snap(plan.end.p, 1);
    this.ctrl = null;
    this.ctx.scene.remove(this.ctrlMarker);
    this.move(this.last);
  }

  cancel(): boolean {
    if (this.ctrl) {
      this.ctrl = null;
      this.ctx.scene.remove(this.ctrlMarker);
      this.move(this.last);
      return true;
    }
    if (this.start) {
      this.reset();
      return true;
    }
    return false;
  }
}
