import type * as THREE from 'three';
import { SERVICE_DEFS, type ServiceKey, ZONE_DEFS, type ZoneKind } from '../buildings/BuildingDefs';
import { VARIANTS } from '../buildings/BuildingFactory';
import { BuildingRenderer } from '../buildings/BuildingRenderer';
import { type V2, pointInRect, sampleCurve } from '../math/bezier';
import { Rng, randomSeed } from '../math/random';
import { Trees } from '../render/Trees';
import { MAP_HALF, ROAD_TYPES, RoadGraph, type RoadGraphJSON, type RoadPlan } from '../roads/RoadGraph';
import { RoadRenderer } from '../roads/RoadRenderer';
import { type Building, createBuilding, type NewBuilding } from '../sim/Building';
import { type Stats, serviceUpkeep, zoneStats } from '../sim/CityStats';
import { simulateBuildings } from '../sim/Day';
import { type DemandValues, type Taxes, smoothDemand, targetDemand } from '../sim/Demand';
import { type Budget, DAYS_PER_MONTH, LOAN_AMOUNT, type Loan, monthlyBudget, newLoan, START_MONEY } from '../sim/Economy';
import { planGrowth } from '../sim/Growth';
import { reserveSpare } from '../sim/Utilities';
import { type Cell, type CellMemo, type Zone, ZoneGrid } from '../zoning/ZoneGrid';
import { ZoneRenderer } from '../zoning/ZoneRenderer';
import { EventBus } from './EventBus';

export type { Building, Stats };

type GameEvents = {
  toast: { key: string; params?: Record<string, string | number>; kind?: 'info' | 'error' };
  month: Budget;
  changed: null;
};

export interface SaveData {
  v: 1;
  graph: RoadGraphJSON;
  cells: CellMemo[];
  buildings: {
    id: number;
    kind: 'zone' | 'service';
    zone?: ZoneKind;
    service?: ServiceKey;
    level: number;
    variant: number;
    x: number;
    z: number;
    rot: number;
    occupants: number;
    abandoned: boolean;
    noServiceDays: number;
    /** ausente em saves antigos */
    abandonedDays?: number;
    age: number;
  }[];
  nextBuildingId: number;
  money: number;
  day: number;
  taxes: Taxes;
  demand: DemandValues;
  loan: Loan | null;
  trees: number[];
  /** estado do gerador aleatório; ausente em saves antigos */
  rng?: number;
  camera?: { x: number; z: number; distance: number; yaw: number; pitch: number };
}

/** Dias simulados por segundo real, por velocidade. */
const DAYS_PER_SEC = [0, 1, 2.5, 6];

export class Game {
  graph = new RoadGraph();
  zones = new ZoneGrid();
  buildings = new Map<number, Building>();
  nextBuildingId = 1;

  money = START_MONEY;
  day = 0;
  speed = 1;
  taxes: Taxes = { R: 10, C: 10, I: 10 };
  demand: DemandValues = { R: 75, C: 15, I: 30 };
  loan: Loan | null = null;
  stats: Stats = {
    residents: 0,
    capR: 0,
    workers: 0,
    jobsC: 0,
    jobsI: 0,
    workersC: 0,
    workersI: 0,
    powerProd: 0,
    powerUse: 0,
    waterProd: 0,
    waterUse: 0,
  };
  budget: Budget;
  lastMonth: Budget | null = null;

  events = new EventBus<GameEvents>();

  readonly roadView: RoadRenderer;
  readonly zoneView: ZoneRenderer;
  readonly trees: Trees;
  private readonly buildingView: BuildingRenderer;
  private rng: Rng;
  private nodeComp = new Map<number, number>();
  private compVersion = -1;
  /** dia do último aviso de que faltam energia/água para crescer */
  private warnedDay = -Infinity;
  private acc = 0;

  constructor(
    public scene: THREE.Scene,
    seed = randomSeed(),
  ) {
    this.rng = new Rng(seed);
    this.roadView = new RoadRenderer(scene);
    this.zoneView = new ZoneRenderer(scene);
    this.trees = new Trees(scene);
    this.buildingView = new BuildingRenderer(scene);
    this.budget = this.computeBudget();
  }

  // ------------------------------------------------------------------ helpers

  /** Bloqueio por prédios de serviço (estradas e zonas não podem ocupar o mesmo espaço). */
  serviceBlocked = (p: V2, pad: number): boolean => {
    for (const b of this.buildings.values()) {
      if (b.kind !== 'service') continue;
      const d = SERVICE_DEFS[b.service!];
      if (pointInRect(p, b.x, b.z, d.w / 2, d.d / 2, b.rot, pad)) return true;
    }
    return false;
  };

  toast(key: string, params?: Record<string, string | number>, kind: 'info' | 'error' = 'info'): void {
    this.events.emit('toast', { key, params, kind });
  }

  spend(cost: number): boolean {
    if (cost > 0 && this.money < cost) {
      this.toast('noMoney', undefined, 'error');
      return false;
    }
    this.money -= cost;
    return true;
  }

  private ensureComponents(): void {
    if (this.compVersion === this.graph.version) return;
    this.nodeComp = this.graph.components();
    this.compVersion = this.graph.version;
    for (const b of this.buildings.values()) b.comp = this.compOf(b);
  }

  private compOf(b: Building): number | null {
    if (b.kind === 'zone') {
      const cell = b.cellKey ? this.zones.cells.get(b.cellKey) : undefined;
      if (!cell) return null;
      const seg = this.graph.segs.get(cell.segId);
      return seg ? (this.nodeComp.get(seg.a) ?? null) : null;
    }
    const d = SERVICE_DEFS[b.service!];
    const s = this.graph.findSegNear({ x: b.x, z: b.z }, Math.max(d.w, d.d) / 2 + 20);
    return s ? (this.nodeComp.get(s.seg.a) ?? null) : null;
  }

  /** Reconstrói zonas e visuais depois que estradas ou serviços mudam. */
  private refreshLayout(memo?: CellMemo[]): void {
    const lost = this.zones.rebuild(this.graph, this.serviceBlocked, memo);
    for (const id of lost) this.removeBuilding(id, false);
    for (const cell of this.zones.cells.values()) {
      if (cell.buildingId === null) continue;
      const b = this.buildings.get(cell.buildingId);
      if (!b) {
        cell.buildingId = null;
        continue;
      }
      b.cellKey = cell.key;
      if (b.x !== cell.x || b.z !== cell.z || b.rot !== cell.rot) {
        // o lote pode deslocar um pouco quando a estrada é dividida
        b.x = cell.x;
        b.z = cell.z;
        b.rot = cell.rot;
        this.buildingView.move(b);
      }
    }
    this.roadView.sync(this.graph);
    this.zoneView.dirty();
    this.compVersion = -1;
    this.ensureComponents();
    this.events.emit('changed', null);
  }

  // ------------------------------------------------------------------ estradas

  buildRoad(plan: RoadPlan): boolean {
    if (!plan.valid) return false;
    if (!this.spend(plan.cost)) return false;
    const created = this.graph.commit(plan);
    for (const id of created) {
      const seg = this.graph.segs.get(id)!;
      const s = sampleCurve(this.graph.curveOf(seg), 3);
      const r = ROAD_TYPES[seg.type].width / 2 + 3;
      for (const p of s.pts) this.trees.clear(p, r);
    }
    this.refreshLayout();
    return true;
  }

  bulldozeSeg(id: number): void {
    const seg = this.graph.segs.get(id);
    if (!seg) return;
    this.money += Math.round(seg.length * ROAD_TYPES[seg.type].costPerM * 0.5);
    this.graph.removeSeg(id);
    this.refreshLayout();
  }

  // ------------------------------------------------------------------ zonas

  paintZone(cells: Cell[], zone: Zone): void {
    let changed = false;
    for (const c of cells) {
      if (c.zone === zone) continue;
      if (c.buildingId !== null) {
        const b = this.buildings.get(c.buildingId);
        if (b && b.zone === zone) continue;
        this.removeBuilding(c.buildingId, false);
      }
      c.zone = zone;
      changed = true;
    }
    if (changed) {
      this.zones.version++;
      this.events.emit('changed', null);
    }
  }

  // ------------------------------------------------------------------ prédios

  private addBuilding(init: Omit<NewBuilding, 'id'> & { id?: number }, animate: boolean): Building {
    const b = createBuilding({ ...init, id: init.id ?? this.nextBuildingId });
    this.nextBuildingId = Math.max(this.nextBuildingId, b.id + 1);
    this.buildings.set(b.id, b);
    this.buildingView.add(b, animate);
    return b;
  }

  private spawnZoneBuilding(cell: Cell, zone: ZoneKind, variant: number): void {
    const b = this.addBuilding({ kind: 'zone', zone, level: 1, variant, x: cell.x, z: cell.z, rot: cell.rot, cellKey: cell.key }, true);
    cell.buildingId = b.id;
    b.comp = this.compOf(b);
    this.trees.clear(cell, 6);
    this.zones.version++;
  }

  removeBuilding(id: number, refund: boolean): void {
    const b = this.buildings.get(id);
    if (!b) return;
    this.buildingView.remove(id);
    this.buildings.delete(id);
    if (b.cellKey) {
      const cell = this.zones.cells.get(b.cellKey);
      if (cell && cell.buildingId === id) cell.buildingId = null;
      this.zones.version++;
    }
    if (b.kind === 'service' && refund) this.money += Math.round(SERVICE_DEFS[b.service!].cost * 0.5);
  }

  bulldozeBuilding(id: number): void {
    const b = this.buildings.get(id);
    if (!b) return;
    this.removeBuilding(id, true);
    if (b.kind === 'service') this.refreshLayout();
    this.events.emit('changed', null);
  }

  pickBuilding(ray: THREE.Raycaster): number | null {
    return this.buildingView.pick(ray);
  }

  highlightBuilding(id: number | null): void {
    this.buildingView.highlight(id);
  }

  validateService(key: ServiceKey, x: number, z: number, rot: number): string | null {
    const d = SERVICE_DEFS[key];
    const pts: V2[] = [];
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let lx = -d.w / 2; lx <= d.w / 2 + 0.01; lx += Math.min(2, d.w / 2)) {
      for (let lz = -d.d / 2; lz <= d.d / 2 + 0.01; lz += Math.min(2, d.d / 2)) {
        pts.push({ x: x + lx * c + lz * s, z: z - lx * s + lz * c });
      }
    }
    for (const p of pts) {
      if (Math.abs(p.x) > MAP_HALF || Math.abs(p.z) > MAP_HALF) return 'outOfBounds';
      if (this.graph.clearance(p) < 0.5) return 'blocked';
      if (this.serviceBlocked(p, 0.5)) return 'blocked';
    }
    if (this.graph.clearance({ x, z }, 80) - Math.max(d.w, d.d) / 2 > 14) return 'needRoad';
    if (this.money < d.cost) return 'noMoney';
    return null;
  }

  placeService(key: ServiceKey, x: number, z: number, rot: number): boolean {
    const err = this.validateService(key, x, z, rot);
    if (err) {
      this.toast(err, undefined, 'error');
      return false;
    }
    const d = SERVICE_DEFS[key];
    this.spend(d.cost);
    this.addBuilding({ kind: 'service', service: key, level: 1, variant: 0, x, z, rot }, true);
    this.trees.clear({ x, z }, Math.max(d.w, d.d) / 2 + 3);
    this.refreshLayout();
    return true;
  }

  // ------------------------------------------------------------------ simulação

  update(dt: number): void {
    this.buildingView.animate(dt, this.speed > 0);

    this.roadView.sync(this.graph);
    this.zoneView.sync(this.zones);

    // tempo
    const dps = DAYS_PER_SEC[this.speed] ?? 0;
    if (!dps) return;
    this.acc += dt * dps;
    let steps = 0;
    while (this.acc >= 1 && steps < 10) {
      this.acc -= 1;
      steps++;
      this.simDay();
    }
    if (steps >= 10) this.acc = 0;
  }

  private computeStats(): void {
    Object.assign(this.stats, zoneStats(this.buildings.values()));
  }

  computeBudget(): Budget {
    let roads = 0;
    for (const s of this.graph.segs.values()) roads += s.length * ROAD_TYPES[s.type].upkeepPerM;
    return monthlyBudget({
      residents: this.stats.residents,
      workersC: this.stats.workersC,
      workersI: this.stats.workersI,
      roadUpkeep: roads,
      serviceUpkeep: serviceUpkeep(this.buildings.values()),
      loan: this.loan,
      taxes: this.taxes,
    });
  }

  /** Avança um dia. `update()` chama conforme a velocidade; também usado nos testes. */
  simDay(): void {
    this.day++;
    this.ensureComponents();

    const buildings = [...this.buildings.values()];
    const { utilities, changes, spare } = simulateBuildings(buildings, this.rng.next);
    Object.assign(this.stats, utilities);
    for (const { building, change } of changes) {
      if (change === 'expired') this.removeBuilding(building.id, false);
      else this.buildingView.rebuild(building.id, change === 'upgraded');
    }
    for (const b of buildings) if (b.kind === 'zone') this.buildingView.updateIcon(b);

    let blocked = false;
    const reserve = (cell: Cell, zone: ZoneKind): boolean => {
      const seg = this.graph.segs.get(cell.segId);
      const { power, water } = ZONE_DEFS[zone][0];
      const ok = reserveSpare(spare, seg ? (this.nodeComp.get(seg.a) ?? null) : null, power, water);
      blocked ||= !ok;
      return ok;
    };
    const spawns = planGrowth(this.zones.cells.values(), this.demand, VARIANTS, this.rng.next, reserve);
    for (const s of spawns) this.spawnZoneBuilding(s.cell, s.zone, s.variant);
    if (blocked && !spawns.length && this.day - this.warnedDay >= DAYS_PER_MONTH) {
      this.warnedDay = this.day;
      this.toast('needUtilities', undefined, 'error');
    }
    this.computeStats();
    this.demand = smoothDemand(this.demand, targetDemand(this.stats, this.taxes));
    this.budget = this.computeBudget();

    if (this.day % DAYS_PER_MONTH === 0) this.endOfMonth();
  }

  private endOfMonth(): void {
    const bud = this.computeBudget();
    this.money += bud.balance;
    if (this.loan) {
      this.loan.remaining -= bud.loan;
      if (this.loan.remaining <= 0.5) {
        this.loan = null;
        this.toast('loanPaid');
      }
    }
    this.lastMonth = bud;
    this.events.emit('month', bud);
  }

  takeLoan(): void {
    if (this.loan) return;
    this.loan = newLoan();
    this.money += LOAN_AMOUNT;
    this.budget = this.computeBudget();
  }

  repayLoan(): void {
    if (!this.loan) return;
    if (this.money < this.loan.remaining) {
      this.toast('noMoney', undefined, 'error');
      return;
    }
    this.money -= this.loan.remaining;
    this.loan = null;
    this.budget = this.computeBudget();
  }

  date(): { d: number; m: number; y: number } {
    return {
      d: (this.day % DAYS_PER_MONTH) + 1,
      m: (Math.floor(this.day / DAYS_PER_MONTH) % 12) + 1,
      y: Math.floor(this.day / (DAYS_PER_MONTH * 12)) + 1,
    };
  }

  /** Mostra ícones de alerta e grade de zonas conforme a ferramenta ativa. */
  setGridVisible(v: boolean): void {
    this.zoneView.showGrid = v;
  }

  // ------------------------------------------------------------------ save / load

  serialize(): SaveData {
    return {
      v: 1,
      graph: this.graph.toJSON(),
      cells: this.zones.memo(),
      buildings: [...this.buildings.values()].map((b) => ({
        id: b.id,
        kind: b.kind,
        zone: b.zone,
        service: b.service,
        level: b.level,
        variant: b.variant,
        x: b.x,
        z: b.z,
        rot: b.rot,
        occupants: b.occupants,
        abandoned: b.abandoned,
        noServiceDays: b.noServiceDays,
        abandonedDays: b.abandonedDays,
        age: b.age,
      })),
      nextBuildingId: this.nextBuildingId,
      money: this.money,
      day: this.day,
      taxes: { ...this.taxes },
      demand: { ...this.demand },
      loan: this.loan ? { ...this.loan } : null,
      trees: this.trees.removedIndices(),
      rng: this.rng.state,
    };
  }

  private clear(): void {
    for (const id of [...this.buildings.keys()]) this.removeBuilding(id, false);
    this.graph = new RoadGraph();
    this.zones = new ZoneGrid();
    this.trees.restoreAll();
    this.warnedDay = -Infinity;
  }

  load(s: SaveData): void {
    this.clear();
    this.graph.load(s.graph);
    for (const b of s.buildings) this.addBuilding(b, false);
    this.nextBuildingId = s.nextBuildingId;
    this.money = s.money;
    this.day = s.day;
    this.taxes = { ...s.taxes };
    this.demand = { ...s.demand };
    this.rng = new Rng(s.rng ?? randomSeed());
    this.loan = s.loan ? { ...s.loan } : null;
    this.trees.removeIndices(s.trees);
    this.refreshLayout(s.cells);
    // prédios zoneados sem lote (não deveria ocorrer) são removidos
    for (const b of [...this.buildings.values()]) if (b.kind === 'zone' && !b.cellKey) this.removeBuilding(b.id, false);
    this.computeStats();
    this.budget = this.computeBudget();
    this.zoneView.dirty();
  }

  reset(): void {
    this.clear();
    this.money = START_MONEY;
    this.day = 0;
    this.taxes = { R: 10, C: 10, I: 10 };
    this.demand = { R: 75, C: 15, I: 30 };
    this.loan = null;
    this.lastMonth = null;
    this.rng = new Rng(randomSeed());
    this.nextBuildingId = 1;
    this.refreshLayout([]);
    this.computeStats();
    this.budget = this.computeBudget();
  }
}
