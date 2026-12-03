// Geometria 2D no plano XZ: curvas de Bézier quadráticas usadas pelas estradas.

export interface V2 {
  x: number;
  z: number;
}

/** Bézier quadrática: a = início, c = ponto de controle, b = fim. */
export interface Curve {
  a: V2;
  c: V2;
  b: V2;
}

export const v2 = (x: number, z: number): V2 => ({ x, z });
export const add = (p: V2, q: V2): V2 => ({ x: p.x + q.x, z: p.z + q.z });
export const sub = (p: V2, q: V2): V2 => ({ x: p.x - q.x, z: p.z - q.z });
export const scale = (p: V2, s: number): V2 => ({ x: p.x * s, z: p.z * s });
export const len = (p: V2): number => Math.hypot(p.x, p.z);
export const dist = (p: V2, q: V2): number => Math.hypot(p.x - q.x, p.z - q.z);
export const lerp = (p: V2, q: V2, t: number): V2 => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
export const norm = (p: V2): V2 => {
  const l = len(p) || 1;
  return { x: p.x / l, z: p.z / l };
};
/** Normal à esquerda de uma direção (rotação de 90°). */
export const perp = (p: V2): V2 => ({ x: -p.z, z: p.x });
export const dot = (p: V2, q: V2): number => p.x * q.x + p.z * q.z;

export function straightCurve(a: V2, b: V2): Curve {
  return { a, b, c: lerp(a, b, 0.5) };
}

export function pointAt(cu: Curve, t: number): V2 {
  const u = 1 - t;
  return {
    x: u * u * cu.a.x + 2 * u * t * cu.c.x + t * t * cu.b.x,
    z: u * u * cu.a.z + 2 * u * t * cu.c.z + t * t * cu.b.z,
  };
}

/** Tangente normalizada em t. */
export function tangentAt(cu: Curve, t: number): V2 {
  const u = 1 - t;
  const d = {
    x: 2 * u * (cu.c.x - cu.a.x) + 2 * t * (cu.b.x - cu.c.x),
    z: 2 * u * (cu.c.z - cu.a.z) + 2 * t * (cu.b.z - cu.c.z),
  };
  if (len(d) < 1e-9) return norm(sub(cu.b, cu.a));
  return norm(d);
}

/** Divide a curva em t (de Casteljau). As duas metades são Béziers quadráticas exatas. */
export function splitCurve(cu: Curve, t: number): [Curve, Curve] {
  const ac = lerp(cu.a, cu.c, t);
  const cb = lerp(cu.c, cu.b, t);
  const m = lerp(ac, cb, t);
  return [
    { a: cu.a, c: ac, b: m },
    { a: m, c: cb, b: cu.b },
  ];
}

export function curveLength(cu: Curve, steps = 32): number {
  let l = 0;
  let prev = cu.a;
  for (let i = 1; i <= steps; i++) {
    const p = pointAt(cu, i / steps);
    l += dist(prev, p);
    prev = p;
  }
  return l;
}

export interface Sampled {
  pts: V2[];
  ts: number[];
  /** comprimento acumulado em cada ponto */
  acc: number[];
  length: number;
}

/** Amostra a curva com passo aproximado (em metros). */
export function sampleCurve(cu: Curve, step = 2): Sampled {
  const approx = curveLength(cu, 16);
  const n = Math.max(2, Math.ceil(approx / step));
  const pts: V2[] = [];
  const ts: number[] = [];
  const acc: number[] = [];
  let l = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = pointAt(cu, t);
    if (i > 0) l += dist(pts[i - 1], p);
    pts.push(p);
    ts.push(t);
    acc.push(l);
  }
  return { pts, ts, acc, length: l };
}

/** Parâmetro t correspondente a um comprimento de arco s (via tabela amostrada). */
export function tAtLength(s: Sampled, d: number): number {
  if (d <= 0) return 0;
  if (d >= s.length) return 1;
  let lo = 0;
  let hi = s.acc.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s.acc[mid] < d) lo = mid;
    else hi = mid;
  }
  const f = (d - s.acc[lo]) / (s.acc[hi] - s.acc[lo] || 1);
  return s.ts[lo] + (s.ts[hi] - s.ts[lo]) * f;
}

export interface Closest {
  t: number;
  point: V2;
  dist: number;
}

export function closestOnCurve(cu: Curve, p: V2): Closest {
  const N = 24;
  let bestT = 0;
  let bestD = Infinity;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const d = dist(pointAt(cu, t), p);
    if (d < bestD) {
      bestD = d;
      bestT = t;
    }
  }
  // refinamento por busca ternária ao redor do melhor ponto
  let lo = Math.max(0, bestT - 1 / N);
  let hi = Math.min(1, bestT + 1 / N);
  for (let k = 0; k < 24; k++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (dist(pointAt(cu, m1), p) < dist(pointAt(cu, m2), p)) hi = m2;
    else lo = m1;
  }
  const t = (lo + hi) / 2;
  const point = pointAt(cu, t);
  return { t, point, dist: dist(point, p) };
}

/** Interseção de segmentos p1-p2 e p3-p4. Retorna parâmetros (t em p1p2, u em p3p4). */
export function segIntersect(p1: V2, p2: V2, p3: V2, p4: V2): { t: number; u: number } | null {
  const d1x = p2.x - p1.x;
  const d1z = p2.z - p1.z;
  const d2x = p4.x - p3.x;
  const d2z = p4.z - p3.z;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < 1e-9) return null;
  const ex = p3.x - p1.x;
  const ez = p3.z - p1.z;
  const t = (ex * d2z - ez * d2x) / den;
  const u = (ex * d1z - ez * d1x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

export interface CurveHit {
  t1: number;
  t2: number;
  point: V2;
}

/** Interseções entre duas curvas (aproximadas por polilinhas finas). */
export function curveIntersections(c1: Curve, c2: Curve): CurveHit[] {
  const s1 = sampleCurve(c1, 1.5);
  const s2 = sampleCurve(c2, 1.5);
  const hits: CurveHit[] = [];
  for (let i = 0; i < s1.pts.length - 1; i++) {
    for (let j = 0; j < s2.pts.length - 1; j++) {
      const r = segIntersect(s1.pts[i], s1.pts[i + 1], s2.pts[j], s2.pts[j + 1]);
      if (!r) continue;
      const t1 = s1.ts[i] + (s1.ts[i + 1] - s1.ts[i]) * r.t;
      const t2 = s2.ts[j] + (s2.ts[j + 1] - s2.ts[j]) * r.u;
      const point = pointAt(c1, t1);
      if (hits.some((h) => dist(h.point, point) < 1)) continue;
      hits.push({ t1, t2, point });
    }
  }
  return hits;
}

/** Ponto dentro de retângulo orientado (centro, meia-largura, meia-profundidade, rotação). */
export function pointInRect(p: V2, cx: number, cz: number, hw: number, hd: number, rot: number, pad = 0): boolean {
  const dx = p.x - cx;
  const dz = p.z - cz;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  // eixo local x = (cos, -sin), eixo local z = (sin, cos)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= hw + pad && Math.abs(lz) <= hd + pad;
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
