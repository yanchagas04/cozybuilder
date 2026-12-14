import { SERVICE_DEFS, ZONE_DEFS } from '../buildings/BuildingDefs';
import type { Building } from './Building';
import { type Stats, zoneStats } from './CityStats';
import { type LifecycleChange, tickZoneBuilding } from './Lifecycle';
import { allocateUtilities, type Consumer, type Producer, reserveSpare, type Spare } from './Utilities';

export interface BuildingsDay {
  utilities: Pick<Stats, 'powerProd' | 'powerUse' | 'waterProd' | 'waterUse'>;
  changes: { building: Building; change: LifecycleChange }[];
  /** sobra por componente, já descontadas as subidas de nível do dia */
  spare: Map<number, Spare>;
}

/** Um dia dos prédios: distribui energia/água e avança o ciclo de vida. Altera os prédios recebidos. */
export function simulateBuildings(buildings: Building[], random: () => number): BuildingsDay {
  const consumers: Consumer[] = [];
  const producers: Producer[] = [];
  for (const b of buildings) {
    if (b.kind === 'service') {
      const d = SERVICE_DEFS[b.service!];
      producers.push({ comp: b.comp, power: d.power, water: d.water });
    } else if (!b.abandoned) {
      const d = ZONE_DEFS[b.zone!][b.level - 1];
      consumers.push({ id: b.id, comp: b.comp, power: d.power, water: d.water });
    }
  }
  const { served, spare, ...utilities } = allocateUtilities(consumers, producers);

  const { residents, workers, jobsC, jobsI } = zoneStats(buildings);
  const jobs = jobsC + jobsI;
  const reserveUpgrade = (b: Building): boolean => {
    const [cur, next] = [ZONE_DEFS[b.zone!][b.level - 1], ZONE_DEFS[b.zone!][b.level]];
    return reserveSpare(spare, b.comp, next.power - cur.power, next.water - cur.water);
  };
  const ctx = { residents, employRate: jobs > 0 ? Math.min(1, workers / jobs) : 0, random, reserveUpgrade };

  const changes: BuildingsDay['changes'] = [];
  for (const b of buildings) {
    if (b.kind !== 'zone') continue;
    const s = served.get(b.id);
    b.powered = !!s?.powered;
    b.watered = !!s?.watered;
    const change = tickZoneBuilding(b, ctx);
    if (change) changes.push({ building: b, change });
  }
  return { utilities, changes, spare };
}
