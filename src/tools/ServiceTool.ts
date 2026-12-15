import * as THREE from 'three';
import { SERVICE_DEFS, type ServiceKey } from '../buildings/BuildingDefs';
import { serviceObject } from '../buildings/BuildingFactory';
import type { OverlayKind } from '../render/OverlayRenderer';
import { t } from '../i18n/i18n';
import { type V2, closestOnCurve } from '../math/bezier';
import { MAT } from '../render/materials';
import { type Tool, type ToolContext, money } from './Tool';

/** Posiciona prédios de serviço (energia/água), virando-os para a estrada mais próxima. */
export class ServiceTool implements Tool {
  hint = 'hintService';
  showGrid = false;
  overlay?: OverlayKind;
  underground: boolean;
  private ghost: THREE.Group;
  private manualRot = 0;
  private pos = { x: 0, z: 0, rot: 0 };
  private last: V2 = { x: 0, z: 0 };

  constructor(
    private ctx: ToolContext,
    public service: ServiceKey,
  ) {
    this.ghost = serviceObject(service);
    const d = SERVICE_DEFS[service];
    this.overlay = d.extender ? d.resource : (d.terrain ?? (d.pollution || d.awayFromHomes ? 'pollution' : d.resource));
    this.underground = d.resource === 'water';
  }

  activate(): void {
    this.ctx.scene.add(this.ghost);
  }

  deactivate(): void {
    this.ctx.scene.remove(this.ghost);
    this.ctx.tooltip(null);
  }

  private place(p: V2): void {
    const g = this.ctx.game;
    const d = SERVICE_DEFS[this.service];
    let x = p.x;
    let z = p.z;
    let rot = this.manualRot;
    const near = g.graph.findSegNear(p, 36);
    if (near) {
      const cu = g.graph.curveOf(near.seg);
      const q = closestOnCurve(cu, p).point;
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const l = Math.hypot(dx, dz) || 1;
      rot = Math.atan2(dx / l, dz / l);
      const off = g.graph.halfWidth(near.seg) + d.d / 2 + 1.2;
      x = q.x - (dx / l) * off;
      z = q.z - (dz / l) * off;
    }
    this.pos = { x, z, rot };
  }

  move(p: V2): void {
    this.last = p;
    this.place(p);
    const g = this.ctx.game;
    const d = SERVICE_DEFS[this.service];
    this.ghost.position.set(this.pos.x, 0.05, this.pos.z);
    this.ghost.rotation.y = this.pos.rot;
    const err = g.validateService(this.service, this.pos.x, this.pos.z, this.pos.rot);
    const mat = err ? MAT.ghostBad : MAT.ghostOk;
    this.ghost.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = mat;
    });
    let info = `${t(this.service)} · ${money(g.price(d.cost))}`;
    if (d.terrain) {
      const { power, water, factor } = g.productionOf(this.service, this.pos.x, this.pos.z);
      const output = d.power ? `⚡ ${power.toFixed(1)} MW` : `💧 ${water.toFixed(1)} m³`;
      info += `\n${t(d.terrain === 'wind' ? 'layerWind' : 'layerAquifer')} ${Math.round(factor * 100)}% · ${output}`;
    }
    this.ctx.tooltip(err ? `${t(err)}\n${info}` : info, !!err);
  }

  down(_p: V2, e: PointerEvent): void {
    if (e.button !== 0) return;
    this.ctx.game.placeService(this.service, this.pos.x, this.pos.z, this.pos.rot);
    this.move(this.last);
  }

  key(e: KeyboardEvent): void {
    if (e.key.toLowerCase() === 'r') {
      this.manualRot += Math.PI / 2;
      this.move(this.last);
    }
  }
}
