/** Posições de postes e canos acompanhando ruas. Usado na migração de saves v1 e pelo simulador. */
import { NETWORK } from '../buildings/BuildingDefs';
import { pointAt, sampleCurve, tAtLength, tangentAt, type V2 } from '../math/bezier';
import type { RoadGraph, RoadSeg } from '../roads/RoadGraph';

/** Pontos igualmente espaçados (no máximo `step` metros) ao longo de um segmento, deslocados `offset` para o lado. */
export function alongSegment(graph: RoadGraph, seg: RoadSeg, step: number, offset = 0): V2[] {
  const curve = graph.curveOf(seg);
  const samp = sampleCurve(curve, 1);
  const n = Math.max(1, Math.ceil(samp.length / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = tAtLength(samp, (samp.length * i) / n);
    const p = pointAt(curve, t);
    const tg = tangentAt(curve, t);
    return { x: p.x - tg.z * offset, z: p.z + tg.x * offset };
  });
}

/** Onde ficam os postes (na calçada) de um segmento. */
export const polesAlong = (graph: RoadGraph, seg: RoadSeg): V2[] =>
  alongSegment(graph, seg, NETWORK.power.spacing, graph.halfWidth(seg) - 0.6);

/** Trechos de cano (sob o eixo da rua) de um segmento. */
export function pipesAlong(graph: RoadGraph, seg: RoadSeg): [V2, V2][] {
  const pts = alongSegment(graph, seg, 24);
  return pts.slice(1).map((p, i) => [pts[i], p]);
}
