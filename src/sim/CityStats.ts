import { SERVICE_DEFS, ZONE_DEFS } from '../buildings/BuildingDefs';
import type { Building } from './Building';
import { WORKER_RATIO } from './Demand';

export interface ZoneStats {
  residents: number;
  capR: number;
  workers: number;
  jobsC: number;
  jobsI: number;
  workersC: number;
  workersI: number;
}

export interface Stats extends ZoneStats {
  powerProd: number;
  powerUse: number;
  waterProd: number;
  waterUse: number;
}

export function zoneStats(buildings: Iterable<Building>): ZoneStats {
  const st: ZoneStats = { residents: 0, capR: 0, workers: 0, jobsC: 0, jobsI: 0, workersC: 0, workersI: 0 };
  for (const b of buildings) {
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
  return st;
}

export function serviceUpkeep(buildings: Iterable<Building>): number {
  let u = 0;
  for (const b of buildings) if (b.kind === 'service') u += SERVICE_DEFS[b.service!].upkeep;
  return u;
}
