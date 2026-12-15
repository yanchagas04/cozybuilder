import type { ZoneKind } from '../buildings/BuildingDefs';
import type { Cell } from '../zoning/ZoneGrid';
import type { DemandValues } from './Demand';

export const GROWTH = {
  /** demanda abaixo disto não gera prédios */
  minDemand: 8,
  maxPerZonePerDay: 3,
  /** pontos de demanda por prédio novo ao dia */
  demandPerBuilding: 130,
};

export interface Spawn {
  cell: Cell;
  zone: ZoneKind;
  variant: number;
}

/**
 * Escolhe em quais lotes vazios nascem prédios hoje, conforme a demanda. Não altera as células.
 * `reserve` recusa lotes sem energia/água para um prédio de nível 1 e desconta a sobra dos aceitos.
 */
export function planGrowth(
  cells: Iterable<Cell>,
  demand: DemandValues,
  variants: number,
  random: () => number,
  reserve: (cell: Cell, zone: ZoneKind) => boolean,
): Spawn[] {
  const empty: Record<ZoneKind, Cell[]> = { R: [], C: [], I: [] };
  for (const c of cells) if (c.zone !== 'none' && c.buildingId === null) empty[c.zone].push(c);

  const spawns: Spawn[] = [];
  for (const zone of ['R', 'C', 'I'] as ZoneKind[]) {
    const d = demand[zone];
    const list = empty[zone];
    if (d < GROWTH.minDemand || !list.length) continue;
    const n = Math.min(list.length, GROWTH.maxPerZonePerDay, Math.floor(d / GROWTH.demandPerBuilding + random()));
    for (let k = 0; k < n && list.length; ) {
      const i = Math.floor(random() * list.length);
      const cell = list[i];
      list[i] = list[list.length - 1];
      list.pop();
      if (!reserve(cell, zone)) continue;
      spawns.push({ cell, zone, variant: Math.floor(random() * variants) });
      k++;
    }
  }
  return spawns;
}
