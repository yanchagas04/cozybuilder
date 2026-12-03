import {
  type Curve,
  type V2,
  closestOnCurve,
  curveIntersections,
  curveLength,
  dist,
  dot,
  pointAt,
  sampleCurve,
  splitCurve,
  tangentAt,
} from '../math/bezier';
import { SpatialHash } from '../math/SpatialHash';

export type RoadType = 'street' | 'avenue';

export interface RoadTypeDef {
  width: number;
  costPerM: number;
  upkeepPerM: number;
}

export const ROAD_TYPES: Record<RoadType, RoadTypeDef> = {
  street: { width: 8, costPerM: 8, upkeepPerM: 0.15 },
  avenue: { width: 14, costPerM: 20, upkeepPerM: 0.35 },
};

/** Metade do tamanho do mapa construível (metros). */
export const MAP_HALF = 600;
export const MIN_SEG = 6;

export interface RoadNode {
  id: number;
  x: number;
  z: number;
  segs: Set<number>;
}

export interface RoadSeg {
  id: number;
  a: number;
  b: number;
  c: V2;
  type: RoadType;
  length: number;
}

export type Anchor =
  | { kind: 'free'; p: V2 }
  | { kind: 'node'; id: number; p: V2 }
  | { kind: 'seg'; id: number; t: number; p: V2 };

export interface Crossing {
  segId: number;
  t1: number;
  t2: number;
  point: V2;
}

export interface RoadPlan {
  curve: Curve;
  type: RoadType;
  start: Anchor;
  end: Anchor;
  length: number;
  cost: number;
  valid: boolean;
  reason?: string;
  crossings: Crossing[];
}

/** Retorna true se o ponto (com folga) colide com algo que bloqueia estradas. */
export type Blocker = (p: V2, pad: number) => boolean;

interface RoadSample {
  segId: number;
  p: V2;
  hw: number;
}

export interface RoadGraphJSON {
  nextId: number;
  nodes: [number, number, number][];
  segs: [number, number, number, number, number, RoadType][];
}

export class RoadGraph {
  nodes = new Map<number, RoadNode>();
  segs = new Map<number, RoadSeg>();
  nextId = 1;
  /** incrementa a cada mudança — usado para invalidar caches */
  version = 0;

  private hash: SpatialHash<RoadSample> | null = null;
  private hashVersion = -1;

  // ---------- consultas ----------

  nodePos(id: number): V2 {
    const n = this.nodes.get(id)!;
    return { x: n.x, z: n.z };
  }

  curveOf(seg: RoadSeg): Curve {
    return { a: this.nodePos(seg.a), c: seg.c, b: this.nodePos(seg.b) };
  }

  halfWidth(seg: RoadSeg): number {
    return ROAD_TYPES[seg.type].width / 2;
  }

  /** Hash de pontos amostrados das estradas (a cada 2 m) para consultas rápidas de proximidade. */
  samples(): SpatialHash<RoadSample> {
    if (this.hash && this.hashVersion === this.version) return this.hash;
    const h = new SpatialHash<RoadSample>(16);
    for (const seg of this.segs.values()) {
      const s = sampleCurve(this.curveOf(seg), 2);
      const hw = this.halfWidth(seg);
      for (const p of s.pts) h.insert(p.x, p.z, { segId: seg.id, p, hw });
    }
    this.hash = h;
    this.hashVersion = this.version;
    return h;
  }

  /** Distância aproximada de p até a borda de qualquer estrada (negativa = em cima da estrada). */
  clearance(p: V2, radius = 30): number {
    let best = Infinity;
    for (const s of this.samples().query(p.x, p.z, radius)) {
      const d = dist(s.p, p) - s.hw;
      if (d < best) best = d;
    }
    return best;
  }

  findNodeNear(p: V2, r: number): RoadNode | null {
    let best: RoadNode | null = null;
    let bd = r;
    for (const n of this.nodes.values()) {
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  findSegNear(p: V2, r: number): { seg: RoadSeg; t: number; point: V2; dist: number } | null {
    const near = new Set<number>();
    for (const s of this.samples().query(p.x, p.z, r + 10)) near.add(s.segId);
    let best: { seg: RoadSeg; t: number; point: V2; dist: number } | null = null;
    for (const id of near) {
      const seg = this.segs.get(id)!;
      const c = closestOnCurve(this.curveOf(seg), p);
      const lim = Math.max(r, this.halfWidth(seg));
      if (c.dist <= lim && (!best || c.dist < best.dist)) best = { seg, t: c.t, point: c.point, dist: c.dist };
    }
    return best;
  }

  /** Encaixa um ponto em um nó ou estrada existente. */
  snap(p: V2, r = 6): Anchor {
    const n = this.findNodeNear(p, r);
    if (n) return { kind: 'node', id: n.id, p: { x: n.x, z: n.z } };
    const s = this.findSegNear(p, r);
    if (s) {
      const a = this.nodes.get(s.seg.a)!;
      const b = this.nodes.get(s.seg.b)!;
      if (dist(s.point, a) < MIN_SEG) return { kind: 'node', id: a.id, p: { x: a.x, z: a.z } };
      if (dist(s.point, b) < MIN_SEG) return { kind: 'node', id: b.id, p: { x: b.x, z: b.z } };
      return { kind: 'seg', id: s.seg.id, t: s.t, p: s.point };
    }
    return { kind: 'free', p };
  }

  totalLength(type?: RoadType): number {
    let l = 0;
    for (const s of this.segs.values()) if (!type || s.type === type) l += s.length;
    return l;
  }

  // ---------- planejamento ----------

  private findCrossings(curve: Curve, exclude: V2[]): Crossing[] {
    const out: Crossing[] = [];
    for (const seg of this.segs.values()) {
      for (const h of curveIntersections(curve, this.curveOf(seg))) {
        if (exclude.some((e) => dist(e, h.point) < 3)) continue;
        if (out.some((o) => dist(o.point, h.point) < 3)) continue;
        out.push({ segId: seg.id, t1: h.t1, t2: h.t2, point: h.point });
      }
    }
    return out.sort((x, y) => x.t1 - y.t1);
  }

  plan(start: Anchor, ctrl: V2 | null, end: Anchor, type: RoadType, blocker?: Blocker): RoadPlan {
    const a = start.p;
    const b = end.p;
    const c = ctrl ?? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const curve: Curve = { a, b, c };
    const length = curveLength(curve);
    const cost = Math.round(length * ROAD_TYPES[type].costPerM);
    const crossings = this.findCrossings(curve, [a, b]);
    const plan: RoadPlan = { curve, type, start, end, length, cost, valid: true, crossings };
    const fail = (reason: string) => {
      plan.valid = false;
      plan.reason = reason;
      return plan;
    };

    if (length < MIN_SEG || dist(a, b) < MIN_SEG) return fail('tooShort');
    if (start.kind === 'node' && end.kind === 'node' && start.id === end.id) return fail('tooShort');

    const hwNew = ROAD_TYPES[type].width / 2;
    const samp = sampleCurve(curve, 2);
    for (const p of samp.pts) {
      if (Math.abs(p.x) > MAP_HALF || Math.abs(p.z) > MAP_HALF) return fail('outOfBounds');
      if (blocker && blocker(p, hwNew)) return fail('blocked');
    }

    // ângulo dos cruzamentos
    for (const cr of crossings) {
      const seg = this.segs.get(cr.segId)!;
      const t1 = tangentAt(curve, cr.t1);
      const t2 = tangentAt(this.curveOf(seg), cr.t2);
      if (Math.abs(dot(t1, t2)) > Math.cos((25 * Math.PI) / 180)) return fail('sharpAngle');
    }

    // proximidade excessiva com outras estradas (fora de cruzamentos e extremidades)
    const keyPts = [a, b, ...crossings.map((c) => c.point)];
    const hash = this.samples();
    for (const p of samp.pts) {
      for (const s of hash.query(p.x, p.z, hwNew + 8)) {
        const lim = (hwNew + s.hw) * 0.9;
        if (dist(s.p, p) >= lim) continue;
        const ex = hwNew + s.hw + 3;
        if (keyPts.some((k) => dist(k, p) < ex)) continue;
        return fail('tooClose');
      }
    }

    // ângulo mínimo com estradas que já saem do nó de origem/destino
    for (const [anc, t] of [
      [start, 0],
      [end, 1],
    ] as const) {
      let dir = tangentAt(curve, t);
      if (t === 1) dir = { x: -dir.x, z: -dir.z };
      if (anc.kind === 'seg') {
        const seg = this.segs.get(anc.id);
        if (seg && Math.abs(dot(dir, tangentAt(this.curveOf(seg), anc.t))) > Math.cos((25 * Math.PI) / 180))
          return fail('sharpAngle');
        continue;
      }
      if (anc.kind !== 'node') continue;
      const node = this.nodes.get(anc.id)!;
      for (const sid of node.segs) {
        const seg = this.segs.get(sid)!;
        const cu = this.curveOf(seg);
        let d2 = seg.a === node.id ? tangentAt(cu, 0) : tangentAt(cu, 1);
        if (seg.b === node.id) d2 = { x: -d2.x, z: -d2.z };
        if (dot(dir, d2) > Math.cos((25 * Math.PI) / 180)) return fail('sharpAngle');
      }
    }

    return plan;
  }

  // ---------- mutação ----------

  private addNode(p: V2): number {
    const id = this.nextId++;
    this.nodes.set(id, { id, x: p.x, z: p.z, segs: new Set() });
    return id;
  }

  private addSeg(a: number, b: number, c: V2, type: RoadType): number {
    const id = this.nextId++;
    const seg: RoadSeg = { id, a, b, c, type, length: 0 };
    seg.length = curveLength(this.curveOf(seg));
    this.segs.set(id, seg);
    this.nodes.get(a)!.segs.add(id);
    this.nodes.get(b)!.segs.add(id);
    return id;
  }

  /** Divide uma estrada em t criando um nó. Retorna o id do nó. */
  splitSeg(id: number, t: number): number {
    const seg = this.segs.get(id)!;
    const cu = this.curveOf(seg);
    const p = pointAt(cu, t);
    if (dist(p, cu.a) < 3) return seg.a;
    if (dist(p, cu.b) < 3) return seg.b;
    const [c1, c2] = splitCurve(cu, t);
    this.removeSegRaw(id);
    const n = this.addNode(p);
    this.addSeg(seg.a, n, c1.c, seg.type);
    this.addSeg(n, seg.b, c2.c, seg.type);
    this.version++;
    return n;
  }

  private removeSegRaw(id: number): void {
    const seg = this.segs.get(id);
    if (!seg) return;
    this.segs.delete(id);
    this.nodes.get(seg.a)?.segs.delete(id);
    this.nodes.get(seg.b)?.segs.delete(id);
  }

  removeSeg(id: number): void {
    const seg = this.segs.get(id);
    if (!seg) return;
    this.removeSegRaw(id);
    for (const nid of [seg.a, seg.b]) {
      const n = this.nodes.get(nid);
      if (n && n.segs.size === 0) this.nodes.delete(nid);
    }
    this.version++;
  }

  private resolve(anc: Anchor): number {
    if (anc.kind === 'node' && this.nodes.has(anc.id)) return anc.id;
    if (anc.kind === 'seg' || anc.kind === 'node') {
      // a estrada pode ter sido dividida antes: reencontra pela posição
      const n = this.findNodeNear(anc.p, 0.5);
      if (n) return n.id;
      const s = this.findSegNear(anc.p, 1);
      if (s) return this.splitSeg(s.seg.id, s.t);
    }
    return this.addNode(anc.p);
  }

  /** Aplica um plano válido ao grafo. Retorna ids das novas estradas. */
  commit(plan: RoadPlan): number[] {
    const sa = this.resolve(plan.start);
    const sb = this.resolve(plan.end);
    const curve: Curve = { a: this.nodePos(sa), c: plan.curve.c, b: this.nodePos(sb) };

    const cuts: { t: number; node: number }[] = [];
    for (let guard = 0; guard < 200; guard++) {
      const done = [curve.a, curve.b, ...cuts.map((c) => pointAt(curve, c.t))];
      const cr = this.findCrossings(curve, done);
      if (!cr.length) break;
      const node = this.splitSeg(cr[0].segId, cr[0].t2);
      cuts.push({ t: cr[0].t1, node });
    }
    cuts.sort((x, y) => x.t - y.t);

    const ts = [0, ...cuts.map((c) => c.t), 1];
    const ns = [sa, ...cuts.map((c) => c.node), sb];
    const created: number[] = [];
    for (let i = 0; i < ts.length - 1; i++) {
      if (ns[i] === ns[i + 1]) continue;
      const [first] = splitCurve(curve, ts[i + 1]);
      const piece = ts[i] > 0 ? splitCurve(first, ts[i] / ts[i + 1])[1] : first;
      const pa = this.nodePos(ns[i]);
      const pb = this.nodePos(ns[i + 1]);
      if (dist(pa, pb) < 1) continue;
      // evita duplicar estrada já existente entre os mesmos nós
      const dup = [...this.nodes.get(ns[i])!.segs].some((sid) => {
        const s = this.segs.get(sid)!;
        const other = s.a === ns[i] ? s.b : s.a;
        return other === ns[i + 1] && dist(s.c, piece.c) < 3;
      });
      if (dup) continue;
      created.push(this.addSeg(ns[i], ns[i + 1], piece.c, plan.type));
    }
    this.version++;
    return created;
  }

  /** Componentes conectadas: id do nó -> id da componente. */
  components(): Map<number, number> {
    const parent = new Map<number, number>();
    const find = (x: number): number => {
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r)!;
      let y = x;
      while (parent.get(y) !== r) {
        const nx = parent.get(y)!;
        parent.set(y, r);
        y = nx;
      }
      return r;
    };
    for (const id of this.nodes.keys()) parent.set(id, id);
    for (const s of this.segs.values()) {
      const ra = find(s.a);
      const rb = find(s.b);
      if (ra !== rb) parent.set(ra, rb);
    }
    const out = new Map<number, number>();
    for (const id of this.nodes.keys()) out.set(id, find(id));
    return out;
  }

  toJSON(): RoadGraphJSON {
    return {
      nextId: this.nextId,
      nodes: [...this.nodes.values()].map((n) => [n.id, n.x, n.z]),
      segs: [...this.segs.values()].map((s) => [s.id, s.a, s.b, s.c.x, s.c.z, s.type]),
    };
  }

  load(j: RoadGraphJSON): void {
    this.nodes.clear();
    this.segs.clear();
    for (const [id, x, z] of j.nodes) this.nodes.set(id, { id, x, z, segs: new Set() });
    for (const [id, a, b, cx, cz, type] of j.segs) {
      const seg: RoadSeg = { id, a, b, c: { x: cx, z: cz }, type, length: 0 };
      seg.length = curveLength(this.curveOf(seg));
      this.segs.set(id, seg);
      this.nodes.get(a)!.segs.add(id);
      this.nodes.get(b)!.segs.add(id);
    }
    this.nextId = j.nextId;
    this.version++;
  }
}
