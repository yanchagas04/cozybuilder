import { type V2, dist, perp, pointAt, pointInRect, sampleCurve, tAtLength, tangentAt } from '../math/bezier';
import { SpatialHash } from '../math/SpatialHash';
import { MAP_HALF, type RoadGraph } from '../roads/RoadGraph';

export type Zone = 'none' | 'R' | 'C' | 'I';
export const CELL = 8;
export const DEPTH = 4;

export interface Cell {
  key: string;
  segId: number;
  x: number;
  z: number;
  /** rotação Y tal que o +Z local aponta para a estrada */
  rot: number;
  depth: number;
  zone: Zone;
  buildingId: number | null;
}

/** Registro mínimo de uma célula, usado para preservar zonas/prédios entre reconstruções e no save. */
export interface CellMemo {
  x: number;
  z: number;
  zone: Zone;
  buildingId: number | null;
}

interface Candidate {
  key: string;
  chain: string;
  segId: number;
  i: number;
  side: number;
  depth: number;
  x: number;
  z: number;
  rot: number;
  memo: CellMemo | null;
  prio: number;
}

export class ZoneGrid {
  cells = new Map<string, Cell>();
  private hash = new SpatialHash<Cell>(16);
  version = 0;

  memo(): CellMemo[] {
    const out: CellMemo[] = [];
    for (const c of this.cells.values())
      if (c.zone !== 'none' || c.buildingId !== null) out.push({ x: c.x, z: c.z, zone: c.zone, buildingId: c.buildingId });
    return out;
  }

  query(p: V2, r: number): Cell[] {
    return this.hash.query(p.x, p.z, r + CELL).filter((c) => Math.hypot(c.x - p.x, c.z - p.z) <= r);
  }

  cellAt(p: V2): Cell | null {
    for (const c of this.hash.query(p.x, p.z, CELL)) {
      if (pointInRect(p, c.x, c.z, CELL / 2, CELL / 2, c.rot)) return c;
    }
    return null;
  }

  /**
   * Regera todas as células a partir do grafo de estradas.
   * Zonas e prédios de células antigas são herdados por células novas na mesma posição.
   * Retorna os ids de prédios que perderam o lote.
   */
  rebuild(graph: RoadGraph, blocked: (p: V2, pad: number) => boolean, memo?: CellMemo[]): number[] {
    const old = memo ?? this.memo();
    const oldHash = new SpatialHash<CellMemo>(16);
    for (const m of old) oldHash.insert(m.x, m.z, m);
    const used = new Set<CellMemo>();

    const cands: Candidate[] = [];
    const segIds = [...graph.segs.keys()].sort((a, b) => a - b);
    for (const id of segIds) {
      const seg = graph.segs.get(id)!;
      const curve = graph.curveOf(seg);
      const samp = sampleCurve(curve, 1);
      const hw = graph.halfWidth(seg);
      const n = Math.floor(samp.length / CELL + 1e-3);
      if (n < 1) continue;
      const off = (samp.length - n * CELL) / 2;
      for (let i = 0; i < n; i++) {
        const t = tAtLength(samp, off + (i + 0.5) * CELL);
        const p = pointAt(curve, t);
        const nrm = perp(tangentAt(curve, t));
        for (const side of [1, -1]) {
          const toRoad = { x: -nrm.x * side, z: -nrm.z * side };
          const rot = Math.atan2(toRoad.x, toRoad.z);
          for (let k = 0; k < DEPTH; k++) {
            const d = hw + 0.5 + (k + 0.5) * CELL;
            cands.push({
              key: `${id}:${side}:${i}:${k}`,
              chain: `${id}:${side}:${i}`,
              segId: id,
              i,
              side,
              depth: k,
              x: p.x + nrm.x * side * d,
              z: p.z + nrm.z * side * d,
              rot,
              memo: null,
              prio: 1,
            });
          }
        }
      }
    }

    // casa candidatos com células antigas (mais próximos primeiro, um-para-um)
    const chainPrio = new Map<string, number>();
    const pairs: { c: Candidate; m: CellMemo; d: number }[] = [];
    for (const c of cands) {
      for (const m of oldHash.query(c.x, c.z, CELL / 2 + 1)) {
        const d = Math.hypot(m.x - c.x, m.z - c.z);
        if (d < CELL / 2 + 0.5) pairs.push({ c, m, d });
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    for (const { c, m } of pairs) {
      if (c.memo || used.has(m)) continue;
      used.add(m);
      c.memo = m;
      c.prio = 0;
      chainPrio.set(c.chain, 0);
    }
    cands.sort(
      (a, b) =>
        (chainPrio.get(a.chain) ?? 1) - (chainPrio.get(b.chain) ?? 1) ||
        a.segId - b.segId ||
        a.i - b.i ||
        a.side - b.side ||
        a.depth - b.depth,
    );

    this.cells.clear();
    this.hash.clear();
    const chainDepth = new Map<string, number>();
    const roads = graph.samples();
    const kept = new Set<number>();

    for (const c of cands) {
      if ((chainDepth.get(c.chain) ?? 0) !== c.depth) continue;
      const p = { x: c.x, z: c.z };
      if (Math.abs(c.x) > MAP_HALF - 4 || Math.abs(c.z) > MAP_HALF - 4) continue;
      let ok = true;
      for (const s of roads.query(c.x, c.z, 16)) {
        if (dist(s.p, p) - s.hw < 3.8) {
          ok = false;
          break;
        }
      }
      if (!ok || blocked(p, 3.5)) continue;
      for (const o of this.hash.query(c.x, c.z, CELL)) {
        if (Math.hypot(o.x - c.x, o.z - c.z) < CELL - 0.9) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const cell: Cell = {
        key: c.key,
        segId: c.segId,
        x: c.x,
        z: c.z,
        rot: c.rot,
        depth: c.depth,
        zone: c.memo?.zone ?? 'none',
        buildingId: c.memo?.buildingId ?? null,
      };
      if (cell.buildingId !== null) kept.add(cell.buildingId);
      this.cells.set(cell.key, cell);
      this.hash.insert(cell.x, cell.z, cell);
      chainDepth.set(c.chain, c.depth + 1);
    }

    this.version++;
    const lost: number[] = [];
    for (const m of old) if (m.buildingId !== null && !kept.has(m.buildingId)) lost.push(m.buildingId);
    return lost;
  }
}
