import { describe, expect, it } from 'vitest';
import { curveIntersections, curveLength, pointAt, splitCurve, straightCurve } from '../src/math/bezier';
import { RoadGraph } from '../src/roads/RoadGraph';
import { ZoneGrid, CELL } from '../src/zoning/ZoneGrid';
import { targetDemand } from '../src/sim/Demand';
import { monthlyBudget } from '../src/sim/Economy';
import { planGrowth } from '../src/sim/Growth';
import { allocateUtilities, reserveSpare } from '../src/sim/Utilities';

const free = (x: number, z: number) => ({ kind: 'free' as const, p: { x, z } });

const consumer = (id: number, comp: number, dist: number) => ({
  id,
  power: 2,
  water: 1,
  powerLink: { comp, dist },
  waterLink: { comp, dist },
});
const producer = (comp: number, power: number, water: number) => ({ powerComp: comp, waterComp: comp, power, water });

describe('bezier', () => {
  it('split preserves points', () => {
    const c = { a: { x: 0, z: 0 }, c: { x: 50, z: 80 }, b: { x: 100, z: 0 } };
    const [l, r] = splitCurve(c, 0.3);
    const p = pointAt(c, 0.3);
    expect(l.b.x).toBeCloseTo(p.x);
    expect(r.a.z).toBeCloseTo(p.z);
    expect(pointAt(l, 0.5).x).toBeCloseTo(pointAt(c, 0.15).x);
  });
  it('finds crossing of perpendicular lines', () => {
    const h = curveIntersections(straightCurve({ x: -50, z: 0 }, { x: 50, z: 0 }), straightCurve({ x: 0, z: -50 }, { x: 0, z: 50 }));
    expect(h).toHaveLength(1);
    expect(h[0].point.x).toBeCloseTo(0, 1);
    expect(h[0].t1).toBeCloseTo(0.5, 2);
  });
  it('curve length of straight line', () => {
    expect(curveLength(straightCurve({ x: 0, z: 0 }, { x: 30, z: 40 }))).toBeCloseTo(50, 3);
  });
});

describe('road graph', () => {
  it('builds a road and splits on crossing', () => {
    const g = new RoadGraph();
    g.commit(g.plan(free(-100, 0), null, free(100, 0), 'street'));
    expect(g.segs.size).toBe(1);
    const plan = g.plan(free(0, -100), null, free(0, 100), 'street');
    expect(plan.valid).toBe(true);
    expect(plan.crossings).toHaveLength(1);
    g.commit(plan);
    expect(g.segs.size).toBe(4);
    const center = g.findNodeNear({ x: 0, z: 0 }, 1)!;
    expect(center.segs.size).toBe(4);
    expect(new Set(g.components().values()).size).toBe(1);
  });
  it('connects to middle of a road (T junction)', () => {
    const g = new RoadGraph();
    g.commit(g.plan(free(-100, 0), null, free(100, 0), 'street'));
    const start = g.snap({ x: 10, z: 2 });
    expect(start.kind).toBe('seg');
    g.commit(g.plan(start, null, free(10, 80), 'street'));
    expect(g.segs.size).toBe(3);
    expect(g.findNodeNear({ x: 10, z: 0 }, 1)!.segs.size).toBe(3);
  });
  it('rejects parallel overlapping road and sharp angles', () => {
    const g = new RoadGraph();
    g.commit(g.plan(free(-100, 0), null, free(100, 0), 'street'));
    expect(g.plan(free(-80, 3), null, free(80, 3), 'street').reason).toBe('tooClose');
    expect(g.plan(free(-50, -10), null, free(50, 10), 'street').reason).toBe('sharpAngle');
  });
  it('curved roads keep shape after split', () => {
    const g = new RoadGraph();
    g.commit(g.plan(free(-100, 0), { x: 0, z: 100 }, free(100, 0), 'avenue'));
    const len = [...g.segs.values()][0].length;
    g.commit(g.plan(free(0, -50), null, free(0, 150), 'street'));
    const avenueLen = [...g.segs.values()].filter((s) => s.type === 'avenue').reduce((a, s) => a + s.length, 0);
    expect(avenueLen).toBeCloseTo(len, 0);
  });
  it('removing segment removes orphan nodes', () => {
    const g = new RoadGraph();
    const [id] = g.commit(g.plan(free(0, 0), null, free(50, 0), 'street'));
    g.removeSeg(id);
    expect(g.nodes.size).toBe(0);
  });
});

describe('zones', () => {
  it('creates cells on both sides, keeps zoning across splits', () => {
    const g = new RoadGraph();
    g.commit(g.plan(free(-100, 0), null, free(100, 0), 'street'));
    const z = new ZoneGrid();
    z.rebuild(g, () => false);
    const perSide = Math.floor(200 / CELL);
    expect(z.cells.size).toBe(perSide * 2 * 4);
    for (const c of z.query({ x: 60, z: 10 }, 6)) c.zone = 'R';
    const zoned = [...z.cells.values()].filter((c) => c.zone === 'R').length;
    expect(zoned).toBeGreaterThan(0);
    // estrada perpendicular longe da área zoneada
    g.commit(g.plan(free(-40, -100), null, free(-40, 100), 'street'));
    z.rebuild(g, () => false);
    expect([...z.cells.values()].filter((c) => c.zone === 'R').length).toBe(zoned);
    // nenhuma célula em cima de estrada
    for (const c of z.cells.values()) expect(g.clearance(c)).toBeGreaterThan(2);
  });
});

describe('simulation', () => {
  it('demand favors residential at start and industry once people arrive', () => {
    const tax = { R: 10, C: 10, I: 10 };
    const d0 = targetDemand({ residents: 0, capR: 0, jobsC: 0, jobsI: 0 }, tax);
    expect(d0.R).toBeGreaterThan(50);
    const d1 = targetDemand({ residents: 500, capR: 500, jobsC: 0, jobsI: 0 }, tax);
    expect(d1.I).toBeGreaterThan(80);
    expect(d1.C).toBeGreaterThan(80);
    expect(d1.R).toBeLessThan(d0.R);
  });
  it('higher taxes mean more income', () => {
    const base = { residents: 1000, workersC: 100, workersI: 200, roadUpkeep: 300, serviceUpkeep: 200, networkUpkeep: 0, loan: null };
    const lo = monthlyBudget({ ...base, taxes: { R: 5, C: 5, I: 5 } });
    const hi = monthlyBudget({ ...base, taxes: { R: 15, C: 15, I: 15 } });
    expect(hi.income).toBeGreaterThan(lo.income);
    expect(lo.expenses).toBe(500);
  });
  it('utilities only flow within a connected component', () => {
    const r = allocateUtilities([consumer(1, 1, 0), consumer(2, 1, 0), consumer(3, 2, 0)], [producer(1, 3, 5)]);
    expect(r.served.get(1)).toEqual({ powered: true, watered: true });
    expect(r.served.get(2)).toEqual({ powered: false, watered: true });
    expect(r.served.get(3)).toEqual({ powered: false, watered: false });
  });
  it('serve os mais próximos primeiro e cobra a perda da distância', () => {
    const r = allocateUtilities([consumer(1, 1, 400), consumer(2, 1, 0)], [producer(1, 4, 10)]);
    expect(r.served.get(2)!.powered).toBe(true);
    expect(r.served.get(1)!.powered).toBe(false);
    // 2 MW perto + 2 MW × 1,2 a 400 m
    expect(r.powerUse).toBeCloseTo(4.4);
  });
});

describe('capacidade para crescer', () => {
  it('a sobra desconta o que falta aos consumidores sem serviço', () => {
    const r = allocateUtilities([consumer(1, 1, 0), consumer(2, 1, 0)], [producer(1, 3, 10)]);
    expect(r.spare.power.get(1)).toBeCloseTo(-1);
    expect(r.spare.water.get(1)).toBeCloseTo(8);
    const link = { comp: 1, dist: 0 };
    expect(reserveSpare(r.spare, link, link, 0, 1)).toBe(false);
  });

  it('planGrowth só usa lotes em que a reserva é aceita', () => {
    const spare = { power: new Map([[1, 0.3]]), water: new Map([[1, 0.3]]) };
    const link = { comp: 1, dist: 0 };
    const cells = Array.from({ length: 20 }, (_, i) => ({
      key: String(i),
      segId: 1,
      x: i,
      z: 0,
      rot: 0,
      depth: 0,
      zone: 'R' as const,
      buildingId: null,
    }));
    const spawns = planGrowth(
      cells,
      { R: 100, C: 0, I: 0 },
      6,
      () => 0.9,
      () => reserveSpare(spare, link, link, 0.3, 0.3),
    );
    // só há sobra para um prédio: os dias seguintes não acham lote com reserva
    expect(spawns).toHaveLength(1);
    expect(
      planGrowth(
        cells,
        { R: 100, C: 0, I: 0 },
        6,
        () => 0.9,
        () => reserveSpare(spare, link, link, 0.3, 0.3),
      ),
    ).toHaveLength(0);
  });
});
