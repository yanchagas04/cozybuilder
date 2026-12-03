import type { V2 } from '../math/bezier';
import type { RoadSeg } from '../roads/RoadGraph';
import type { Tool, ToolContext } from './Tool';

/** Demole estradas e prédios sob o cursor (clique ou arraste). */
export class BulldozeTool implements Tool {
  hint = 'hintBulldoze';
  showGrid = false;
  private active = false;
  private seg: RoadSeg | null = null;
  private building: number | null = null;

  constructor(private ctx: ToolContext) {}

  private pick(p: V2): void {
    const g = this.ctx.game;
    this.building = g.pickBuilding(this.ctx.ray);
    this.seg = null;
    if (this.building === null) {
      const s = g.graph.findSegNear(p, 1);
      this.seg = s ? s.seg : null;
    }
    g.highlightBuilding(this.building);
    g.roadView.highlight(this.seg);
  }

  private apply(): void {
    const g = this.ctx.game;
    if (this.building !== null) {
      g.highlightBuilding(null);
      g.bulldozeBuilding(this.building);
    } else if (this.seg) {
      g.roadView.highlight(null);
      g.bulldozeSeg(this.seg.id);
    }
    this.building = null;
    this.seg = null;
  }

  move(p: V2): void {
    this.pick(p);
    if (this.active) this.apply();
  }

  down(p: V2, e: PointerEvent): void {
    if (e.button !== 0) return;
    this.active = true;
    this.pick(p);
    this.apply();
  }

  up(): void {
    this.active = false;
  }

  deactivate(): void {
    this.ctx.game.highlightBuilding(null);
    this.ctx.game.roadView.highlight(null);
  }
}

/** Ferramenta padrão: clicar em um prédio abre o painel de informações. */
export class InspectTool implements Tool {
  hint = 'hintNone';
  showGrid = false;
  constructor(private ctx: ToolContext) {}
  move(): void {}
  down(_p: V2, e: PointerEvent): void {
    if (e.button !== 0) return;
    this.ctx.select(this.ctx.game.pickBuilding(this.ctx.ray));
  }
}
