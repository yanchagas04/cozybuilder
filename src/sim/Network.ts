/** Redes de energia (postes) e água (canos): topologia, distância até as fontes e ligação dos lotes. */
import { NETWORK, type Resource } from '../buildings/BuildingDefs';
import { segIntersect, type V2 } from '../math/bezier';
import { SpatialHash } from '../math/SpatialHash';

export interface NetNode {
  id: number;
  x: number;
  z: number;
}

export interface Pipe {
  id: number;
  a: number;
  b: number;
}

export interface NetworksJSON {
  poles: [number, number, number][];
  pipeNodes: [number, number, number][];
  pipes: [number, number, number][];
  nextId: number;
}

/** Fonte ou extensor: um retângulo no chão que se liga à rede ao redor. */
export interface Station {
  id: number;
  resource: Resource;
  x: number;
  z: number;
  w: number;
  d: number;
  rot: number;
  extender: boolean;
}

/** Como um ponto está ligado à rede. */
export interface Link {
  comp: number;
  /** metros de rede até a fonte ou extensor mais próximo */
  dist: number;
}

export type LinkState = Link | 'noConnection' | 'outOfRange';

export const isLinked = (s: LinkState): s is Link => typeof s !== 'string';

/** Quanto de produção custa entregar 1 unidade a `dist` metros. */
export const lossFactor = (dist: number): number => 1 + (NETWORK.lossPer100m * dist) / 100;

/** distância até soldar uma ponta de cano num nó ou cano existente */
export const PIPE_SNAP = 5;
export const POLE_SNAP = 5;
export const MIN_PIPE = 3;

const hypot = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/** Ponto mais próximo de `p` no segmento a-b, com o parâmetro t (0..1). */
export function projectOnSegment(p: V2, a: V2, b: V2): { p: V2; t: number; dist: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  const q = { x: a.x + dx * t, z: a.z + dz * t };
  return { p: q, t, dist: hypot(p.x, p.z, q.x, q.z) };
}

/** Distância de um ponto ao retângulo da estação (0 se estiver dentro). */
export function distToStation(p: V2, s: Station): number {
  const dx = p.x - s.x;
  const dz = p.z - s.z;
  const c = Math.cos(s.rot);
  const sn = Math.sin(s.rot);
  const lx = dx * c - dz * sn;
  const lz = dx * sn + dz * c;
  return Math.hypot(Math.max(0, Math.abs(lx) - s.w / 2), Math.max(0, Math.abs(lz) - s.d / 2));
}

export class Networks {
  poles = new Map<number, NetNode>();
  pipeNodes = new Map<number, NetNode>();
  pipes = new Map<number, Pipe>();
  nextId = 1;
  /** muda a cada alteração de postes ou canos */
  version = 0;

  // ---------------------------------------------------------------- postes

  poleAt(p: V2, r = POLE_SNAP): NetNode | null {
    let best: NetNode | null = null;
    let bd = r;
    for (const n of this.poles.values()) {
      const d = hypot(n.x, n.z, p.x, p.z);
      if (d <= bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  addPole(p: V2): NetNode {
    const n = { id: this.nextId++, x: p.x, z: p.z };
    this.poles.set(n.id, n);
    this.version++;
    return n;
  }

  removePole(id: number): boolean {
    const ok = this.poles.delete(id);
    if (ok) this.version++;
    return ok;
  }

  /** Pares de postes ligados por fio. */
  wires(): [NetNode, NetNode][] {
    const hash = new SpatialHash<NetNode>(NETWORK.power.link);
    for (const n of this.poles.values()) hash.insert(n.x, n.z, n);
    const out: [NetNode, NetNode][] = [];
    for (const n of this.poles.values())
      for (const m of hash.query(n.x, n.z, NETWORK.power.link))
        if (m.id > n.id && hypot(n.x, n.z, m.x, m.z) <= NETWORK.power.link + 1e-6) out.push([n, m]);
    return out;
  }

  // ---------------------------------------------------------------- canos

  pipeAt(p: V2, r = PIPE_SNAP): Pipe | null {
    let best: Pipe | null = null;
    let bd = r;
    for (const e of this.pipes.values()) {
      const d = projectOnSegment(p, this.pipeNodes.get(e.a)!, this.pipeNodes.get(e.b)!).dist;
      if (d <= bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  /** Ponto em que uma ponta de cano colocada em `p` de fato vai ficar. */
  snapPipe(p: V2): V2 {
    for (const n of this.pipeNodes.values()) if (hypot(n.x, n.z, p.x, p.z) <= PIPE_SNAP) return { x: n.x, z: n.z };
    const e = this.pipeAt(p);
    return e ? projectOnSegment(p, this.pipeNodes.get(e.a)!, this.pipeNodes.get(e.b)!).p : p;
  }

  private addEdge(a: number, b: number): void {
    if (a === b) return;
    for (const e of this.pipes.values()) if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return;
    const id = this.nextId++;
    this.pipes.set(id, { id, a, b });
  }

  private splitPipe(e: Pipe, node: number): void {
    this.pipes.delete(e.id);
    this.addEdge(e.a, node);
    this.addEdge(node, e.b);
  }

  private newNode(p: V2): NetNode {
    const n = { id: this.nextId++, x: p.x, z: p.z };
    this.pipeNodes.set(n.id, n);
    return n;
  }

  /** Nó na posição: reaproveita um próximo, ou parte o cano que passa ali. */
  private nodeFor(p: V2): NetNode {
    for (const n of this.pipeNodes.values()) if (hypot(n.x, n.z, p.x, p.z) <= PIPE_SNAP) return n;
    const e = this.pipeAt(p);
    if (!e) return this.newNode(p);
    const n = this.newNode(projectOnSegment(p, this.pipeNodes.get(e.a)!, this.pipeNodes.get(e.b)!).p);
    this.splitPipe(e, n.id);
    return n;
  }

  /** Adiciona um cano reto, criando junções nas pontas e onde cruzar outros canos. */
  addPipe(from: V2, to: V2): boolean {
    const a = this.snapPipe(from);
    const b = this.snapPipe(to);
    if (hypot(a.x, a.z, b.x, b.z) < MIN_PIPE) return false;
    const na = this.nodeFor(a);
    const nb = this.nodeFor(b);
    const cuts: { t: number; node: number }[] = [];
    for (const e of [...this.pipes.values()]) {
      if (e.a === na.id || e.a === nb.id || e.b === na.id || e.b === nb.id) continue;
      const c = this.pipeNodes.get(e.a)!;
      const d = this.pipeNodes.get(e.b)!;
      const hit = segIntersect(na, nb, c, d);
      if (!hit) continue;
      const n = this.newNode({ x: na.x + (nb.x - na.x) * hit.t, z: na.z + (nb.z - na.z) * hit.t });
      this.splitPipe(e, n.id);
      cuts.push({ t: hit.t, node: n.id });
    }
    cuts.sort((x, y) => x.t - y.t);
    let prev = na.id;
    for (const c of cuts) {
      this.addEdge(prev, c.node);
      prev = c.node;
    }
    this.addEdge(prev, nb.id);
    this.version++;
    return true;
  }

  removePipe(id: number): boolean {
    const e = this.pipes.get(id);
    if (!e) return false;
    this.pipes.delete(id);
    for (const n of [e.a, e.b]) if (![...this.pipes.values()].some((p) => p.a === n || p.b === n)) this.pipeNodes.delete(n);
    this.version++;
    return true;
  }

  pipeLength(e: Pipe): number {
    const a = this.pipeNodes.get(e.a)!;
    const b = this.pipeNodes.get(e.b)!;
    return hypot(a.x, a.z, b.x, b.z);
  }

  upkeep(): number {
    let m = 0;
    for (const e of this.pipes.values()) m += this.pipeLength(e);
    return this.poles.size * NETWORK.poleUpkeep + m * NETWORK.pipeUpkeepPerM;
  }

  // ---------------------------------------------------------------- save

  toJSON(): NetworksJSON {
    return {
      poles: [...this.poles.values()].map((n) => [n.id, n.x, n.z]),
      pipeNodes: [...this.pipeNodes.values()].map((n) => [n.id, n.x, n.z]),
      pipes: [...this.pipes.values()].map((e) => [e.id, e.a, e.b]),
      nextId: this.nextId,
    };
  }

  load(j: NetworksJSON): void {
    this.poles = new Map(j.poles.map(([id, x, z]) => [id, { id, x, z }]));
    this.pipeNodes = new Map(j.pipeNodes.map(([id, x, z]) => [id, { id, x, z }]));
    this.pipes = new Map(j.pipes.map(([id, a, b]) => [id, { id, a, b }]));
    this.nextId = j.nextId;
    this.version++;
  }
}

interface Edge {
  a: number;
  b: number;
  len: number;
}

/**
 * Fotografia de uma das redes com as distâncias já calculadas. Refaça quando postes, canos ou estações mudarem.
 * Responde como um lote (ou estação) se liga.
 */
export class ResourceGrid {
  private nodes: Map<number, NetNode>;
  private adj = new Map<number, [number, number][]>();
  private dist = new Map<number, number>();
  private parent = new Map<number, number>();
  private nodeHash = new SpatialHash<NetNode>(48);
  private edgeHash = new SpatialHash<Edge>(48);
  private stationNodes = new Map<number, number[]>();

  constructor(
    nets: Networks,
    private resource: Resource,
    stations: Station[],
  ) {
    let edges: Edge[] = [];
    const mine = stations.filter((s) => s.resource === resource);
    if (resource === 'power') {
      this.nodes = nets.poles;
      for (const [a, b] of nets.wires()) edges.push({ a: a.id, b: b.id, len: hypot(a.x, a.z, b.x, b.z) });
    } else {
      this.nodes = new Map(nets.pipeNodes);
      for (const e of nets.pipes.values()) edges.push({ a: e.a, b: e.b, len: nets.pipeLength(e) });
      edges = this.tapPipes(edges, mine);
    }
    for (const n of this.nodes.values()) {
      this.nodeHash.insert(n.x, n.z, n);
      this.parent.set(n.id, n.id);
    }
    for (const e of edges) {
      this.link(e.a, e.b, e.len);
      this.link(e.b, e.a, e.len);
      this.union(e.a, e.b);
      // indexa o segmento em vários pontos para a busca por proximidade
      const a = this.nodes.get(e.a)!;
      const b = this.nodes.get(e.b)!;
      const steps = Math.max(1, Math.ceil(e.len / 24));
      for (let i = 0; i <= steps; i++) this.edgeHash.insert(a.x + ((b.x - a.x) * i) / steps, a.z + ((b.z - a.z) * i) / steps, e);
    }
    for (const s of mine) {
      const near = this.stationTouches(s);
      this.stationNodes.set(s.id, near);
      for (const n of near) this.union(near[0], n);
    }
    this.solve(mine);
  }

  /**
   * Um cano que passa por uma estação é alimentado naquele ponto, não nas pontas: divide-o ali
   * com um nó virtual (id negativo), só nesta fotografia.
   */
  private tapPipes(edges: Edge[], stations: Station[]): Edge[] {
    let virtual = -1;
    for (const s of stations) {
      const next: Edge[] = [];
      for (const e of edges) {
        const hit = projectOnSegment(s, this.nodes.get(e.a)!, this.nodes.get(e.b)!);
        const inside = hit.t * e.len > 1 && (1 - hit.t) * e.len > 1;
        if (!inside || distToStation(hit.p, s) > NETWORK.water.sourceReach) {
          next.push(e);
          continue;
        }
        const id = virtual--;
        this.nodes.set(id, { id, ...hit.p });
        next.push({ a: e.a, b: id, len: hit.t * e.len }, { a: id, b: e.b, len: (1 - hit.t) * e.len });
      }
      edges = next;
    }
    return edges;
  }

  private link(a: number, b: number, len: number): void {
    let list = this.adj.get(a);
    if (!list) this.adj.set(a, (list = []));
    list.push([b, len]);
  }

  private find(n: number): number {
    let r = n;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    this.parent.set(n, r);
    return r;
  }

  private union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(Math.max(ra, rb), Math.min(ra, rb));
  }

  /** Nós ligados diretamente a uma estação. */
  private stationTouches(s: Station): number[] {
    const reach = NETWORK[this.resource].sourceReach;
    const near = this.nodeHash.query(s.x, s.z, Math.hypot(s.w, s.d) / 2 + reach);
    return near.filter((n) => distToStation(n, s) <= reach).map((n) => n.id);
  }

  /**
   * Caminho mais curto a partir das fontes. Um extensor alcançado passa a valer como origem (distância 0),
   * por isso um nó pode ser revisitado quando sua distância diminui.
   */
  private solve(stations: Station[]): void {
    const range = NETWORK[this.resource].range;
    const heap: [number, number][] = [];
    const relax = (node: number, d: number) => {
      if (d > range + 1e-6 || d >= (this.dist.get(node) ?? Infinity)) return;
      this.dist.set(node, d);
      let i = heap.push([d, node]) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= d) break;
        [heap[i], heap[up]] = [heap[up], heap[i]];
        i = up;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
          if (m === i) break;
          [heap[i], heap[m]] = [heap[m], heap[i]];
          i = m;
        }
      }
      return top;
    };

    const extendersAt = new Map<number, Station[]>();
    for (const s of stations) {
      for (const n of this.stationNodes.get(s.id)!) {
        if (!s.extender) relax(n, 0);
        else extendersAt.set(n, [...(extendersAt.get(n) ?? []), s]);
      }
    }
    const active = new Set<number>();
    while (heap.length) {
      const [d, node] = pop();
      if (d > this.dist.get(node)!) continue;
      for (const s of extendersAt.get(node) ?? []) {
        if (active.has(s.id)) continue;
        active.add(s.id);
        for (const n of this.stationNodes.get(s.id)!) relax(n, 0);
      }
      for (const [next, len] of this.adj.get(node) ?? []) relax(next, d + len);
    }
  }

  /** Componente em que uma fonte injeta produção, ou `null` se não toca a rede. */
  stationComp(id: number): number | null {
    const n = this.stationNodes.get(id)?.[0];
    return n === undefined ? null : this.find(n);
  }

  /** Ligação de um lote: pelo poste próximo (energia) ou pelo cano que passa perto (água). */
  linkAt(p: V2): LinkState {
    const reach = NETWORK[this.resource].reach;
    const range = NETWORK[this.resource].range;
    let connected = false;
    let best: Link | null = null;
    const offer = (node: number, dist: number, networkDist: number) => {
      connected = true;
      if (networkDist <= range + 1e-6 && (!best || dist < best.dist)) best = { comp: this.find(node), dist };
    };
    if (this.resource === 'power') {
      for (const n of this.nodeHash.query(p.x, p.z, reach)) {
        const gap = hypot(n.x, n.z, p.x, p.z);
        const d = this.dist.get(n.id) ?? Infinity;
        if (gap <= reach) offer(n.id, d + gap, d);
      }
    } else {
      for (const e of this.edgeHash.query(p.x, p.z, reach + 24)) {
        const q = projectOnSegment(p, this.nodes.get(e.a)!, this.nodes.get(e.b)!);
        if (q.dist > reach) continue;
        const d = Math.min((this.dist.get(e.a) ?? Infinity) + q.t * e.len, (this.dist.get(e.b) ?? Infinity) + (1 - q.t) * e.len);
        offer(e.a, d + q.dist, d);
      }
    }
    return best ?? (connected ? 'outOfRange' : 'noConnection');
  }
}
