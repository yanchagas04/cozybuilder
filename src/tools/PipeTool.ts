import * as THREE from 'three';
import { t } from '../i18n/i18n';
import type { V2 } from '../math/bezier';
import { money, type Tool, type ToolContext } from './Tool';

/** Desenha canos retos em sequência: cada clique termina um trecho e começa o próximo. */
export class PipeTool implements Tool {
  hint = 'hintPipe';
  showGrid = true;
  overlay = 'water' as const;
  underground = true;
  private start: V2 | null = null;
  private preview = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.4, 1),
    new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.85, depthTest: false }),
  );
  private cursor = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.4, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, depthTest: false }),
  );

  constructor(private ctx: ToolContext) {
    this.preview.renderOrder = this.cursor.renderOrder = 8;
    this.preview.visible = false;
  }

  activate(): void {
    this.ctx.scene.add(this.preview, this.cursor);
  }

  deactivate(): void {
    this.ctx.scene.remove(this.preview, this.cursor);
  }

  move(p: V2): void {
    const end = this.ctx.game.networks.snapPipe(p);
    this.cursor.position.set(end.x, 0.7, end.z);
    const a = this.start;
    this.preview.visible = !!a;
    if (!a) {
      this.ctx.tooltip(t('pipes'));
      return;
    }
    this.preview.position.set((a.x + end.x) / 2, 0.6, (a.z + end.z) / 2);
    this.preview.rotation.y = Math.atan2(end.x - a.x, end.z - a.z);
    this.preview.scale.z = Math.max(0.1, Math.hypot(end.x - a.x, end.z - a.z));
    const cost = this.ctx.game.pipeCost(a, end);
    this.ctx.tooltip(`${t('pipes')} · ${money(cost)}`, !this.ctx.game.canAfford(cost));
  }

  down(p: V2, e: PointerEvent): void {
    if (e.button !== 0) return;
    const end = this.ctx.game.networks.snapPipe(p);
    if (!this.start || this.ctx.game.buildPipe(this.start, end)) this.start = end;
    this.move(p);
  }

  cancel(): boolean {
    if (!this.start) return false;
    this.start = null;
    this.preview.visible = false;
    return true;
  }
}
