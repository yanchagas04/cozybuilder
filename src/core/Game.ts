import type * as THREE from 'three';
import { NETWORK, type Resource, SERVICE_DEFS, type ServiceKey, ZONE_DEFS, type ZoneKind } from '../buildings/BuildingDefs';
import { VARIANTS } from '../buildings/BuildingFactory';
import { BuildingRenderer } from '../buildings/BuildingRenderer';
import { type V2, pointInRect, sampleCurve } from '../math/bezier';
import { Rng, randomSeed } from '../math/random';
import { NetworkRenderer } from '../render/NetworkRenderer';
import { OverlayRenderer } from '../render/OverlayRenderer';
import { Trees } from '../render/Trees';
import { MAP_HALF, ROAD_TYPES, RoadGraph, type RoadGraphJSON, type RoadPlan } from '../roads/RoadGraph';
import { RoadRenderer } from '../roads/RoadRenderer';
import { type Building, createBuilding, type NewBuilding } from '../sim/Building';
import { type Stats, serviceUpkeep, zoneStats } from '../sim/CityStats';
import { simulateBuildings } from '../sim/Day';
import { type DemandValues, type Taxes, smoothDemand, targetDemand } from '../sim/Demand';
import { DIFFICULTIES, type Difficulty } from '../sim/Difficulty';
import { type Budget, DAYS_PER_MONTH, type Loan, monthlyBudget, newLoan } from '../sim/Economy';
import { MILESTONES, milestoneFor, unlockMilestone } from '../sim/Milestones';
import { pipesAlong, polesAlong } from '../sim/AutoNetwork';
import { planGrowth } from '../sim/Growth';
import { isLinked, type LinkState, MIN_PIPE, Networks, type NetworksJSON, ResourceGrid, type Station } from '../sim/Network';
import { PollutionGrid, type Polluter, POLLUTION } from '../sim/Pollution';
import { MIN_AQUIFER, TerrainMaps } from '../sim/TerrainMaps';
import { type Producer, reserveSpare } from '../sim/Utilities';
import { type Cell, type CellMemo, type Zone, ZoneGrid } from '../zoning/ZoneGrid';
import { ZoneRenderer } from '../zoning/ZoneRenderer';
import { EventBus } from './EventBus';

export type { Building, Stats };

type GameEvents = {
  toast: { key: string; params?: Record<string, string | number>; kind?: 'info' | 'error' };
  month: Budget;
  changed: null;
  milestone: number;
};

export interface SaveData {
  v: 1 | 2;
  graph: RoadGraphJSON;
  /** ausentes em saves v1 */
  networks?: NetworksJSON;
  mapSeed?: number;
  /** ausentes em saves antigos */
  difficulty?: Difficulty;
  milestone?: number;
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
    fullOutput?: boolean;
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
  networks = new Networks();
  pollution = new PollutionGrid();
  maps: TerrainMaps;
  buildings = new Map<number, Building>();
  nextBuildingId = 1;

  difficulty: Difficulty = 'normal';
  /** índice do maior marco de população já atingido */
  milestone = 0;
  money = DIFFICULTIES.normal.startMoney;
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
  readonly networkView: NetworkRenderer;
  readonly overlayView: OverlayRenderer;
  private readonly buildingView: BuildingRenderer;
  private rng: Rng;
  private grids: Record<Resource, ResourceGrid> | null = null;
  private gridsVersion = -1;
  private lotLinks = new Map<string, [LinkState, LinkState]>();
  /** dia do último aviso de que faltam energia/água para crescer */
  private warnedDay = -Infinity;
  private acc = 0;

  constructor(
    public scene: THREE.Scene,
    seed = randomSeed(),
  ) {
    this.rng = new Rng(seed);
    this.maps = new TerrainMaps(seed);
    this.roadView = new RoadRenderer(scene);
    this.zoneView = new ZoneRenderer(scene);
    this.trees = new Trees(scene);
    this.buildingView = new BuildingRenderer(scene);
    this.networkView = new NetworkRenderer(scene);
    this.overlayView = new OverlayRenderer(scene);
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

  /** Preço de construção já ajustado pela dificuldade. */
  price(base: number): number {
    return Math.round(base * DIFFICULTIES[this.difficulty].cost);
  }

  get sandbox(): boolean {
    return DIFFICULTIES[this.difficulty].free;
  }

  canAfford(cost: number): boolean {
    return this.sandbox || cost <= 0 || this.money >= cost;
  }

  /** Paga um preço (já ajustado). No sandbox não desconta nada. */
  spend(cost: number): boolean {
    if (!this.canAfford(cost)) {
      this.toast('noMoney', undefined, 'error');
      return false;
    }
    if (!this.sandbox) this.money -= cost;
    return true;
  }

  /** Devolve metade do que foi pago por uma construção demolida. */
  private refund(base: number): void {
    if (!this.sandbox) this.money += Math.round(this.price(base) * 0.5);
  }

  isUnlocked(key: ServiceKey): boolean {
    return this.sandbox || this.milestone >= unlockMilestone(key);
  }

  get loanAmount(): number {
    return MILESTONES[this.milestone].loan;
  }

  private checkMilestones(): void {
    const reached = milestoneFor(this.stats.residents);
    while (this.milestone < reached) {
      this.milestone++;
      const m = MILESTONES[this.milestone];
      if (!this.sandbox) this.money += m.bonus;
      this.events.emit('milestone', this.milestone);
    }
  }

  // ------------------------------------------------------------------ redes

  private stations(): Station[] {
    const out: Station[] = [];
    for (const b of this.buildings.values()) {
      if (b.kind !== 'service') continue;
      const d = SERVICE_DEFS[b.service!];
      out.push({ id: b.id, resource: d.resource, x: b.x, z: b.z, w: d.w, d: d.d, rot: b.rot, extender: !!d.extender });
    }
    return out;
  }

  /** Recalcula distâncias e ligações quando postes, canos, estações ou lotes mudam. */
  private ensureGrids(): Record<Resource, ResourceGrid> {
    if (this.grids && this.gridsVersion === this.networks.version) return this.grids;
    const stations = this.stations();
    this.grids = {
      power: new ResourceGrid(this.networks, 'power', stations),
      water: new ResourceGrid(this.networks, 'water', stations),
    };
    this.gridsVersion = this.networks.version;
    this.lotLinks.clear();
    for (const b of this.buildings.values()) this.linkBuilding(b, this.grids);
    this.overlayView.dirty();
    return this.grids;
  }

  private linkBuilding(b: Building, grids: Record<Resource, ResourceGrid>): void {
    if (b.kind !== 'zone') return;
    b.powerLink = grids.power.linkAt(b);
    b.waterLink = grids.water.linkAt(b);
  }

  private invalidateGrids(): void {
    this.grids = null;
  }

  /** Como um lote é atendido pelas redes: [energia, água]. */
  lotLink(cell: Cell): [LinkState, LinkState] {
    const grids = this.ensureGrids();
    let links = this.lotLinks.get(cell.key);
    if (!links) {
      links = [grids.power.linkAt(cell), grids.water.linkAt(cell)];
      this.lotLinks.set(cell.key, links);
    }
    return links;
  }

  /** Produção real de uma fonte, já considerando vento ou lençol freático (exceto com `fullOutput`). */
  productionOf(key: ServiceKey, x: number, z: number, fullOutput = false): { power: number; water: number; factor: number } {
    const d = SERVICE_DEFS[key];
    const terrain = fullOutput ? undefined : d.terrain;
    const factor = terrain === 'wind' ? this.maps.wind(x, z) : terrain === 'aquifer' ? this.maps.aquifer(x, z) : 1;
    return { power: d.power * factor, water: d.water * factor, factor };
  }

  private producers(): Producer[] {
    const grids = this.ensureGrids();
    const out: Producer[] = [];
    for (const b of this.buildings.values()) {
      if (b.kind !== 'service' || SERVICE_DEFS[b.service!].extender) continue;
      const { power, water } = this.productionOf(b.service!, b.x, b.z, b.fullOutput);
      out.push({ power, water, powerComp: grids.power.stationComp(b.id), waterComp: grids.water.stationComp(b.id) });
    }
    return out;
  }

  updatePollution(): void {
    const sources: Polluter[] = [];
    for (const b of this.buildings.values()) {
      if (b.kind === 'service') {
        const p = SERVICE_DEFS[b.service!].pollution;
        if (p) sources.push({ x: b.x, z: b.z, ...p });
      } else if (b.zone === 'I' && !b.abandoned) sources.push({ x: b.x, z: b.z, ...POLLUTION.industry });
    }
    this.pollution.update(sources);
  }

  /** Coloca um poste; devolve `false` se não puder. Um poste já existente no ponto é reaproveitado. */
  buildPole(p: V2): boolean {
    if (this.networks.poleAt(p)) return true;
    if (Math.abs(p.x) > MAP_HALF || Math.abs(p.z) > MAP_HALF || this.serviceBlocked(p, 0.3)) return false;
    if (!this.spend(this.price(NETWORK.poleCost))) return false;
    this.networks.addPole(p);
    this.trees.clear(p, 3);
    this.events.emit('changed', null);
    return true;
  }

  removePole(id: number): void {
    if (!this.networks.removePole(id)) return;
    this.refund(NETWORK.poleCost);
    this.events.emit('changed', null);
  }

  pipeCost(a: V2, b: V2): number {
    return this.price(Math.hypot(b.x - a.x, b.z - a.z) * NETWORK.pipeCostPerM);
  }

  buildPipe(from: V2, to: V2): boolean {
    const [a, b] = [this.networks.snapPipe(from), this.networks.snapPipe(to)];
    if (Math.hypot(b.x - a.x, b.z - a.z) < MIN_PIPE) return false;
    if ([a, b].some((p) => Math.abs(p.x) > MAP_HALF || Math.abs(p.z) > MAP_HALF)) return false;
    if (!this.spend(this.pipeCost(a, b))) return false;
    this.networks.addPipe(a, b);
    this.events.emit('changed', null);
    return true;
  }

  removePipe(id: number): void {
    const e = this.networks.pipes.get(id);
    if (!e) return;
    this.refund(this.networks.pipeLength(e) * NETWORK.pipeCostPerM);
    this.networks.removePipe(id);
    this.events.emit('changed', null);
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
    this.invalidateGrids();
    this.events.emit('changed', null);
  }

  // ------------------------------------------------------------------ estradas

  buildRoad(plan: RoadPlan): boolean {
    if (!plan.valid) return false;
    if (!this.spend(this.price(plan.cost))) return false;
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
    this.refund(seg.length * ROAD_TYPES[seg.type].costPerM);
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
    this.linkBuilding(b, this.ensureGrids());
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
    if (b.kind === 'service' && refund) this.refund(SERVICE_DEFS[b.service!].cost);
  }

  bulldozeBuilding(id: number): void {
    const b = this.buildings.get(id);
    if (!b) return;
    this.removeBuilding(id, true);
    if (b.kind === 'service') {
      this.refreshLayout();
      this.updatePollution();
    }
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
    if (!this.isUnlocked(key)) return 'locked';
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
    for (const n of this.networks.poles.values()) if (pointInRect(n, x, z, d.w / 2, d.d / 2, rot, 0.3)) return 'blocked';
    if (d.terrain === 'aquifer' && this.maps.aquifer(x, z) < MIN_AQUIFER) return 'noAquifer';
    if (d.awayFromHomes) {
      for (const c of this.zones.cells.values()) if (c.zone === 'R' && Math.hypot(c.x - x, c.z - z) < d.awayFromHomes) return 'nearHomes';
    }
    if (this.graph.clearance({ x, z }, 80) - Math.max(d.w, d.d) / 2 > 14) return 'needRoad';
    if (!this.canAfford(this.price(d.cost))) return 'noMoney';
    return null;
  }

  placeService(key: ServiceKey, x: number, z: number, rot: number): boolean {
    const err = this.validateService(key, x, z, rot);
    if (err) {
      this.toast(err, undefined, 'error');
      return false;
    }
    const d = SERVICE_DEFS[key];
    this.spend(this.price(d.cost));
    this.addBuilding({ kind: 'service', service: key, level: 1, variant: 0, x, z, rot }, true);
    this.trees.clear({ x, z }, Math.max(d.w, d.d) / 2 + 3);
    this.refreshLayout();
    this.updatePollution();
    return true;
  }

  // ------------------------------------------------------------------ simulação

  update(dt: number): void {
    this.buildingView.animate(dt, this.speed > 0);

    this.roadView.sync(this.graph);
    this.zoneView.sync(this.zones);
    this.networkView.sync(this.networks);
    if (this.overlayView.needsGrids) this.ensureGrids();
    this.overlayView.sync(this);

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
      networkUpkeep: this.networks.upkeep(),
      loan: this.loan,
      taxes: this.taxes,
      incomeFactor: DIFFICULTIES[this.difficulty].income,
      costFactor: DIFFICULTIES[this.difficulty].cost,
    });
  }

  /** Avança um dia. `update()` chama conforme a velocidade; também usado nos testes. */
  simDay(): void {
    this.day++;
    this.ensureGrids();
    this.updatePollution();

    const buildings = [...this.buildings.values()];
    const pollutionAt = (p: V2) => this.pollution.at(p.x, p.z);
    const { utilities, changes, spare } = simulateBuildings(buildings, this.producers(), pollutionAt, this.rng.next);
    Object.assign(this.stats, utilities);
    for (const { building, change } of changes) {
      if (change === 'expired') this.removeBuilding(building.id, false);
      else this.buildingView.rebuild(building.id, change === 'upgraded');
    }
    for (const b of buildings) if (b.kind === 'zone') this.buildingView.updateIcon(b);

    let blocked = false;
    const reserve = (cell: Cell, zone: ZoneKind): boolean => {
      if (zone === 'R' && !this.acceptsHome(cell)) return false;
      const links = this.lotLink(cell).map((l) => (isLinked(l) ? l : null));
      const { power, water } = ZONE_DEFS[zone][0];
      const ok = reserveSpare(spare, links[0], links[1], power, water);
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
    this.checkMilestones();
    this.demand = smoothDemand(this.demand, targetDemand(this.stats, this.taxes));
    this.budget = this.computeBudget();

    if (this.day % DAYS_PER_MONTH === 0) this.endOfMonth();
  }

  /** Poluição e usina nuclear por perto afastam moradores de um lote vazio. */
  private acceptsHome(cell: Cell): boolean {
    const pollution = this.pollution.at(cell.x, cell.z);
    if (pollution >= POLLUTION.severe || (pollution > 0 && this.rng.next() < pollution)) return false;
    for (const b of this.buildings.values()) {
      if (b.kind !== 'service') continue;
      const away = SERVICE_DEFS[b.service!].awayFromHomes;
      if (away && Math.hypot(cell.x - b.x, cell.z - b.z) < away) return false;
    }
    return true;
  }

  private endOfMonth(): void {
    const bud = this.computeBudget();
    if (!this.sandbox) this.money += bud.balance;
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
    this.loan = newLoan(this.loanAmount);
    this.money += this.loanAmount;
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
      v: 2,
      graph: this.graph.toJSON(),
      networks: this.networks.toJSON(),
      mapSeed: this.maps.seed,
      difficulty: this.difficulty,
      milestone: this.milestone,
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
        fullOutput: b.fullOutput,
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
    this.networks = new Networks();
    this.gridsVersion = -1;
    this.invalidateGrids();
    this.overlayView.dirty();
    this.networkView.dirty();
    this.trees.restoreAll();
    this.warnedDay = -Infinity;
  }

  load(s: SaveData): void {
    this.clear();
    this.graph.load(s.graph);
    this.maps = new TerrainMaps(s.mapSeed ?? s.rng ?? randomSeed());
    if (s.networks) this.networks.load(s.networks);
    for (const b of s.buildings) this.addBuilding(b, false);
    this.nextBuildingId = s.nextBuildingId;
    this.difficulty = s.difficulty ?? 'normal';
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
    if (s.v === 1) this.migrateNetworks();
    this.invalidateGrids();
    this.updatePollution();
    this.computeStats();
    // saves sem marco registrado: deduz da população, sem pagar bônus
    this.milestone = s.milestone ?? milestoneFor(this.stats.residents);
    this.budget = this.computeBudget();
    this.zoneView.dirty();
  }

  /**
   * Saves v1 distribuíam energia e água pelas ruas: cria, sem custo, postes e canos ao longo das ruas
   * ligadas a alguma fonte daquele recurso, para a cidade não apagar.
   */
  private migrateNetworks(): void {
    const comps = this.graph.components();
    const supplied: Record<Resource, Set<number>> = { power: new Set(), water: new Set() };
    for (const b of this.buildings.values()) {
      if (b.kind !== 'service') continue;
      const d = SERVICE_DEFS[b.service!];
      if (d.terrain) b.fullOutput = true;
      const near = this.graph.findSegNear({ x: b.x, z: b.z }, Math.max(d.w, d.d) / 2 + 20);
      const comp = near ? comps.get(near.seg.a) : undefined;
      if (comp !== undefined) supplied[d.resource].add(comp);
    }
    for (const seg of this.graph.segs.values()) {
      const comp = comps.get(seg.a)!;
      if (supplied.power.has(comp))
        for (const p of polesAlong(this.graph, seg)) if (!this.networks.poleAt(p) && !this.serviceBlocked(p, 0.3)) this.networks.addPole(p);
      if (supplied.water.has(comp)) for (const [a, b] of pipesAlong(this.graph, seg)) this.networks.addPipe(a, b);
    }
    if (supplied.power.size || supplied.water.size) this.toast('migrated');
  }

  reset(difficulty: Difficulty = this.difficulty, seed = randomSeed()): void {
    this.clear();
    this.difficulty = difficulty;
    this.milestone = 0;
    this.money = DIFFICULTIES[difficulty].startMoney;
    this.day = 0;
    this.taxes = { R: 10, C: 10, I: 10 };
    this.demand = { R: 75, C: 15, I: 30 };
    this.loan = null;
    this.lastMonth = null;
    this.rng = new Rng(seed);
    this.maps = new TerrainMaps(seed);
    this.nextBuildingId = 1;
    this.refreshLayout([]);
    this.updatePollution();
    this.computeStats();
    this.budget = this.computeBudget();
  }
}
