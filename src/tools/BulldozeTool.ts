import type { V2 } from '../math/bezier';
import type { RoadSeg } from '../roads/RoadGraph';
import type { Tool, ToolContext } from './Tool';

/** Demole prédios, postes e estradas sob o cursor (clique ou arraste). Com `pipesOnly`, remove só canos. */
export class BulldozeTool implements Tool {
  hint: string;
  showGrid = false;
  underground: boolean;
  private active = false;
  private seg: RoadSeg | null = null;
  private building: number | null = null;
  private pole: number | null = null;
  private pipe: number | null = null;

  constructor(
    private ctx: ToolContext,
    private pipesOnly = false,
  ) {
    this.hint = pipesOnly ? 'hintRemovePipes' : 'hintBulldoze';
    this.underground = pipesOnly;
  }

  private pick(p: V2): void {
    const g = this.ctx.game;
    this.building = this.pole = this.pipe = null;
    this.seg = null;
    if (this.pipesOnly) this.pipe = g.networks.pipeAt(p, 3)?.id ?? null;
    else {
      this.pole = g.networks.poleAt(p, 2.5)?.id ?? null;
      if (this.pole === null) this.building = g.pickBuilding(this.ctx.ray);
      if (this.pole === null && this.building === null) this.seg = g.graph.findSegNear(p, 1)?.seg ?? null;
    }
    g.highlightBuilding(this.building);
    g.roadView.highlight(this.seg);
    g.networkView.highlight(g.networks, this.pole !== null ? { pole: this.pole } : this.pipe !== null ? { pipe: this.pipe } : null);
  }

  private apply(): void {
    const g = this.ctx.game;
    g.highlightBuilding(null);
    g.roadView.highlight(null);
    g.networkView.highlight(g.networks, null);
    if (this.pole !== null) g.removePole(this.pole);
    else if (this.pipe !== null) g.removePipe(this.pipe);
    else if (this.building !== null) g.bulldozeBuilding(this.building);
    else if (this.seg) g.bulldozeSeg(this.seg.id);
    this.building = this.pole = this.pipe = null;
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
    const g = this.ctx.game;
    g.highlightBuilding(null);
    g.roadView.highlight(null);
    g.networkView.highlight(g.networks, null);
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
