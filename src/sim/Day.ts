import { ZONE_DEFS } from '../buildings/BuildingDefs';
import type { Building } from './Building';
import { type Stats, zoneStats } from './CityStats';
import { type LifecycleChange, tickZoneBuilding } from './Lifecycle';
import { isLinked, type LinkState } from './Network';
import { maxResidentialLevel, POLLUTION } from './Pollution';
import { allocateUtilities, type Consumer, type Producer, reserveSpare, type Spare } from './Utilities';

const linkOf = (s: LinkState) => (isLinked(s) ? s : null);

export interface BuildingsDay {
  utilities: Pick<Stats, 'powerProd' | 'powerUse' | 'waterProd' | 'waterUse'>;
  changes: { building: Building; change: LifecycleChange }[];
  /** sobra por componente, já descontadas as subidas de nível do dia */
  spare: Spare;
}

/**
 * Um dia dos prédios: distribui energia/água e avança o ciclo de vida. Altera os prédios recebidos.
 * `producers` são as fontes com a produção já ajustada pelo terreno; `pollutionAt` afeta as casas.
 */
export function simulateBuildings(
  buildings: Building[],
  producers: Producer[],
  pollutionAt: (b: Building) => number,
  random: () => number,
): BuildingsDay {
  const consumers: Consumer[] = [];
  for (const b of buildings) {
    if (b.kind !== 'zone' || b.abandoned) continue;
    const d = ZONE_DEFS[b.zone!][b.level - 1];
    consumers.push({ id: b.id, power: d.power, water: d.water, powerLink: linkOf(b.powerLink), waterLink: linkOf(b.waterLink) });
  }
  const { served, spare, ...utilities } = allocateUtilities(consumers, producers);

  const { residents, workers, jobsC, jobsI } = zoneStats(buildings);
  const jobs = jobsC + jobsI;
  const reserveUpgrade = (b: Building): boolean => {
    const [cur, next] = [ZONE_DEFS[b.zone!][b.level - 1], ZONE_DEFS[b.zone!][b.level]];
    return reserveSpare(spare, linkOf(b.powerLink), linkOf(b.waterLink), next.power - cur.power, next.water - cur.water);
  };
  const ctx = { residents, employRate: jobs > 0 ? Math.min(1, workers / jobs) : 0, random, reserveUpgrade };

  const changes: BuildingsDay['changes'] = [];
  for (const b of buildings) {
    if (b.kind !== 'zone') continue;
    const s = served.get(b.id);
    if (b.abandoned) {
      // fora da distribuição: volta a ser atendido se a rede tiver sobra para ele
      const def = ZONE_DEFS[b.zone!][b.level - 1];
      const back = reserveSpare(spare, linkOf(b.powerLink), linkOf(b.waterLink), def.power, def.water);
      b.powered = b.watered = back;
    } else {
      b.powered = !!s?.powered;
      b.watered = !!s?.watered;
    }
    const pollution = b.zone === 'R' ? pollutionAt(b) : 0;
    const change = tickZoneBuilding(b, {
      ...ctx,
      maxLevel: maxResidentialLevel(pollution),
      occupancyCap: pollution >= POLLUTION.severe ? POLLUTION.severeOccupancy : 1,
    });
    if (change) changes.push({ building: b, change });
  }
  return { utilities, changes, spare };
}
