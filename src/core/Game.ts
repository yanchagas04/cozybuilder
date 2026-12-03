import * as THREE from 'three';
import { LEVEL_POP, SERVICE_DEFS, type ServiceKey, ZONE_DEFS, type ZoneKind } from '../buildings/BuildingDefs';
import { VARIANTS, serviceObject, zoneGeometry } from '../buildings/BuildingFactory';
import { type V2, pointInRect, sampleCurve } from '../math/bezier';
import { iconMaterial, type IconKind } from '../render/Icons';
import { MAT } from '../render/materials';
import { Trees } from '../render/Trees';
import { MAP_HALF, ROAD_TYPES, RoadGraph, type RoadGraphJSON, type RoadPlan } from '../roads/RoadGraph';
import { RoadRenderer } from '../roads/RoadRenderer';
import { type DemandValues, type Taxes, WORKER_RATIO, smoothDemand, targetDemand } from '../sim/Demand';
import { type Budget, DAYS_PER_MONTH, type Loan, START_MONEY, monthlyBudget, newLoan, LOAN_AMOUNT } from '../sim/Economy';
import { allocateUtilities } from '../sim/Utilities';
import { type Cell, type CellMemo, type Zone, ZoneGrid } from '../zoning/ZoneGrid';
import { ZoneRenderer } from '../zoning/ZoneRenderer';
import { EventBus } from './EventBus';

export interface Building {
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
  powered: boolean;
  watered: boolean;
  noServiceDays: number;
  abandoned: boolean;
  abandonedDays: number;
  age: number;
  cellKey: string | null;
  comp: number | null;
  obj: THREE.Object3D;
  height: number;
  /** progresso da animação de construção (0..1) */
  grow: number;
  icon: THREE.Sprite | null;
  iconKind: IconKind | null;
}

export interface Stats {
  residents: number;
  capR: number;
  workers: number;
  jobsC: number;
  jobsI: number;
  workersC: number;
  workersI: number;
  powerProd: number;
  powerUse: number;
  waterProd: number;
  waterUse: number;
}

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
    age: number;
  }[];
  nextBuildingId: number;
  money: number;
  day: number;
  taxes: Taxes;
  demand: DemandValues;
  loan: Loan | null;
  trees: number[];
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
  stats: Stats = { residents: 0, capR: 0, workers: 0, jobsC: 0, jobsI: 0, workersC: 0, workersI: 0, powerProd: 0, powerUse: 0, waterProd: 0, waterUse: 0 };
  budget: Budget;
  lastMonth: Budget | null = null;

  events = new EventBus<GameEvents>();

  readonly roadView: RoadRenderer;
  readonly zoneView: ZoneRenderer;
  readonly trees: Trees;
  private buildingGroup = new THREE.Group();
  private iconGroup = new THREE.Group();
  private nodeComp = new Map<number, number>();
  private compVersion = -1;
  private acc = 0;

  constructor(public scene: THREE.Scene) {
    this.roadView = new RoadRenderer(scene);
    this.zoneView = new ZoneRenderer(scene);
    this.trees = new Trees(scene);
    scene.add(this.buildingGroup, this.iconGroup);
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
        b.obj.position.set(b.x, 0, b.z);
        b.obj.rotation.y = b.rot;
        b.icon?.position.set(b.x, b.height + 3, b.z);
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

  private makeBuilding(partial: Partial<Building> & Pick<Building, 'kind' | 'x' | 'z' | 'rot' | 'level' | 'variant'>): Building {
    const b: Building = {
      id: partial.id ?? this.nextBuildingId++,
      occupants: 0,
      powered: false,
      watered: false,
      noServiceDays: 0,
      abandoned: false,
      abandonedDays: 0,
      age: 0,
      cellKey: null,
      comp: null,
      grow: 0,
      height: 10,
      icon: null,
      iconKind: null,
      obj: new THREE.Group(),
      ...partial,
    };
    this.nextBuildingId = Math.max(this.nextBuildingId, b.id + 1);
    this.buildMesh(b);
    this.buildings.set(b.id, b);
    return b;
  }

  private buildMesh(b: Building): void {
    if (b.obj.parent) this.buildingGroup.remove(b.obj);
    let obj: THREE.Object3D;
    if (b.kind === 'zone') {
      const geo = zoneGeometry(b.zone!, b.level, b.variant);
      const mesh = new THREE.Mesh(geo, b.abandoned ? MAT.abandoned : MAT.vertex);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      obj = mesh;
      b.height = geo.boundingBox!.max.y;
    } else {
      obj = serviceObject(b.service!);
      b.height = new THREE.Box3().setFromObject(obj).max.y;
    }
    obj.position.set(b.x, 0, b.z);
    obj.rotation.y = b.rot;
    obj.userData.buildingId = b.id;
    obj.traverse((o) => (o.userData.buildingId = b.id));
    b.obj = obj;
    this.buildingGroup.add(obj);
  }

  private spawnZoneBuilding(cell: Cell, zone: ZoneKind): void {
    const b = this.makeBuilding({
      kind: 'zone',
      zone,
      level: 1,
      variant: Math.floor(Math.random() * VARIANTS),
      x: cell.x,
      z: cell.z,
      rot: cell.rot,
      cellKey: cell.key,
    });
    cell.buildingId = b.id;
    b.comp = this.compOf(b);
    this.trees.clear(cell, 6);
    this.zones.version++;
  }

  removeBuilding(id: number, refund: boolean): void {
    const b = this.buildings.get(id);
    if (!b) return;
    this.buildingGroup.remove(b.obj);
    if (b.icon) this.iconGroup.remove(b.icon);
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
    const hit = ray.intersectObjects(this.buildingGroup.children, true)[0];
    return hit ? (hit.object.userData.buildingId ?? null) : null;
  }

  private highlighted: number | null = null;

  highlightBuilding(id: number | null): void {
    if (id === this.highlighted) return;
    const restore = this.highlighted !== null ? this.buildings.get(this.highlighted) : undefined;
    if (restore)
      restore.obj.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = restore.abandoned ? MAT.abandoned : MAT.vertex;
      });
    this.highlighted = id;
    const b = id !== null ? this.buildings.get(id) : undefined;
    if (b)
      b.obj.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = MAT.highlight;
      });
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
    const b = this.makeBuilding({ kind: 'service', service: key, level: 1, variant: 0, x, z, rot });
    b.grow = 0;
    this.trees.clear({ x, z }, Math.max(d.w, d.d) / 2 + 3);
    this.refreshLayout();
    return true;
  }

  // ------------------------------------------------------------------ simulação

  update(dt: number): void {
    // animações
    for (const b of this.buildings.values()) {
      if (b.grow < 1) {
        b.grow = Math.min(1, b.grow + dt * 1.2);
        const e = 1 - Math.pow(1 - b.grow, 3);
        b.obj.scale.set(1, Math.max(0.02, e), 1);
      }
      if (b.kind === 'service' && this.speed > 0)
        for (const sp of b.obj.userData.spin ?? []) (sp as THREE.Object3D).rotation.z += dt * 2.2;
    }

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
    const st = this.stats;
    st.residents = st.capR = st.jobsC = st.jobsI = st.workersC = st.workersI = 0;
    for (const b of this.buildings.values()) {
      if (b.kind !== 'zone' || b.abandoned) continue;
      const cap = ZONE_DEFS[b.zone!][b.level - 1].capacity;
      if (b.zone === 'R') {
        st.capR += cap;
        st.residents += b.occupants;
      } else if (b.zone === 'C') {
        st.jobsC += cap;
        st.workersC += b.occupants;
      } else {
        st.jobsI += cap;
        st.workersI += b.occupants;
      }
    }
    st.workers = st.residents * WORKER_RATIO;
  }

  private serviceUpkeep(): number {
    let u = 0;
    for (const b of this.buildings.values()) if (b.kind === 'service') u += SERVICE_DEFS[b.service!].upkeep;
    return u;
  }

  computeBudget(): Budget {
    let roads = 0;
    for (const s of this.graph.segs.values()) roads += s.length * ROAD_TYPES[s.type].upkeepPerM;
    return monthlyBudget({
      residents: this.stats.residents,
      workersC: this.stats.workersC,
      workersI: this.stats.workersI,
      roadUpkeep: roads,
      serviceUpkeep: this.serviceUpkeep(),
      loan: this.loan,
      taxes: this.taxes,
    });
  }

  private simDay(): void {
    this.day++;
    this.ensureComponents();

    // energia e água
    const consumers = [];
    const producers = [];
    for (const b of this.buildings.values()) {
      if (b.kind === 'service') {
        const d = SERVICE_DEFS[b.service!];
        producers.push({ comp: b.comp, power: d.power, water: d.water });
      } else if (!b.abandoned) {
        const d = ZONE_DEFS[b.zone!][b.level - 1];
        consumers.push({ id: b.id, comp: b.comp, power: d.power, water: d.water });
      }
    }
    const util = allocateUtilities(consumers, producers);
    Object.assign(this.stats, {
      powerProd: util.powerProd,
      powerUse: util.powerUse,
      waterProd: util.waterProd,
      waterUse: util.waterUse,
    });

    this.computeStats();
    const workers = this.stats.residents * WORKER_RATIO;
    const jobs = this.stats.jobsC + this.stats.jobsI;
    const employRate = jobs > 0 ? Math.min(1, workers / jobs) : 0;

    for (const b of [...this.buildings.values()]) {
      if (b.kind !== 'zone') continue;
      b.age++;
      const def = ZONE_DEFS[b.zone!][b.level - 1];
      const s = util.served.get(b.id);
      b.powered = !!s?.powered;
      b.watered = !!s?.watered;
      const ok = b.powered && b.watered;
      if (b.abandoned) {
        b.abandonedDays++;
        if (ok && b.abandonedDays > 5) {
          b.abandoned = false;
          b.noServiceDays = 0;
          this.buildMesh(b);
        } else if (b.abandonedDays > 120) {
          this.removeBuilding(b.id, false);
          continue;
        }
      } else if (ok) {
        b.noServiceDays = 0;
        const target = b.zone === 'R' ? def.capacity : def.capacity * employRate;
        const step = Math.max(1, def.capacity * 0.15);
        b.occupants += Math.sign(target - b.occupants) * Math.min(step, Math.abs(target - b.occupants));
        // evolução de nível
        if (b.level < 3 && b.age > 40 && b.occupants >= def.capacity * 0.9 && this.stats.residents >= LEVEL_POP[b.level] && Math.random() < 0.015) {
          b.level++;
          b.grow = 0;
          this.buildMesh(b);
        }
      } else {
        b.noServiceDays++;
        b.occupants = Math.max(0, b.occupants - def.capacity * 0.1);
        if (b.noServiceDays > 90) {
          b.abandoned = true;
          b.abandonedDays = 0;
          b.occupants = 0;
          this.buildMesh(b);
        }
      }
      this.updateIcon(b);
    }

    this.growth();
    this.computeStats();
    this.demand = smoothDemand(this.demand, targetDemand(this.stats, this.taxes));
    this.budget = this.computeBudget();

    if (this.day % DAYS_PER_MONTH === 0) this.endOfMonth();
  }

  private growth(): void {
    const empty: Record<ZoneKind, Cell[]> = { R: [], C: [], I: [] };
    for (const c of this.zones.cells.values()) if (c.zone !== 'none' && c.buildingId === null) empty[c.zone].push(c);
    for (const z of ['R', 'C', 'I'] as ZoneKind[]) {
      const d = this.demand[z];
      const list = empty[z];
      if (d < 8 || !list.length) continue;
      const n = Math.min(list.length, 3, Math.floor(d / 45 + Math.random()));
      for (let k = 0; k < n; k++) {
        const i = Math.floor(Math.random() * list.length);
        const cell = list[i];
        list[i] = list[list.length - 1];
        list.pop();
        this.spawnZoneBuilding(cell, z);
      }
    }
  }

  private updateIcon(b: Building): void {
    const kind: IconKind | null = b.abandoned ? 'abandoned' : !b.powered ? 'power' : !b.watered ? 'water' : null;
    if (kind === b.iconKind) return;
    if (b.icon) this.iconGroup.remove(b.icon);
    b.icon = null;
    b.iconKind = kind;
    if (!kind) return;
    const sp = new THREE.Sprite(iconMaterial(kind));
    sp.scale.set(3.2, 3.2, 1);
    sp.position.set(b.x, b.height + 3, b.z);
    sp.renderOrder = 10;
    b.icon = sp;
    this.iconGroup.add(sp);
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
        age: b.age,
      })),
      nextBuildingId: this.nextBuildingId,
      money: this.money,
      day: this.day,
      taxes: { ...this.taxes },
      demand: { ...this.demand },
      loan: this.loan ? { ...this.loan } : null,
      trees: this.trees.removedIndices(),
    };
  }

  private clear(): void {
    for (const id of [...this.buildings.keys()]) this.removeBuilding(id, false);
    this.graph = new RoadGraph();
    this.zones = new ZoneGrid();
    this.trees.restoreAll();
  }

  load(s: SaveData): void {
    this.clear();
    this.graph.load(s.graph);
    for (const b of s.buildings) {
      const nb = this.makeBuilding({ ...b, grow: 1 });
      nb.obj.scale.set(1, 1, 1);
    }
    this.nextBuildingId = s.nextBuildingId;
    this.money = s.money;
    this.day = s.day;
    this.taxes = { ...s.taxes };
    this.demand = { ...s.demand };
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
    this.nextBuildingId = 1;
    this.refreshLayout([]);
    this.computeStats();
    this.budget = this.computeBudget();
  }
}
