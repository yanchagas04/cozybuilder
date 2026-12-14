import { LEVEL_POP, ZONE_DEFS } from '../buildings/BuildingDefs';
import type { Building } from './Building';

/** Mudança de um dia que o restante do jogo precisa refletir (visual ou remoção). */
export type LifecycleChange = 'upgraded' | 'abandoned' | 'recovered' | 'expired';

export const LIFECYCLE = {
  /** dias abandonado antes de poder ser reocupado */
  recoverAfterDays: 5,
  /** dias abandonado até ser demolido */
  expireAfterDays: 120,
  /** dias sem energia ou água até o abandono */
  abandonAfterDays: 90,
  /** idade mínima para subir de nível */
  upgradeMinAge: 40,
  upgradeMinOccupancy: 0.9,
  /** chance diária de subir para o nível 2 e para o nível 3 */
  upgradeChance: [0.008, 0.0006],
  maxLevel: 3,
};

export interface DayContext {
  /** fração das vagas de C/I que a mão de obra consegue preencher (0..1) */
  employRate: number;
  /** população da cidade no início do dia */
  residents: number;
  random: () => number;
  /** limite local de nível e de ocupação (poluição) */
  maxLevel: number;
  occupancyCap: number;
  /** reserva a energia/água a mais do próximo nível; `false` se a rede não aguenta */
  reserveUpgrade: (b: Building) => boolean;
}

/** Avança um dia de um prédio de zona. Espera `powered`/`watered` já atualizados. Altera `b`. */
export function tickZoneBuilding(b: Building, ctx: DayContext): LifecycleChange | null {
  const def = ZONE_DEFS[b.zone!][b.level - 1];
  const ok = b.powered && b.watered;
  b.age++;

  if (b.abandoned) {
    b.abandonedDays++;
    if (ok && b.abandonedDays > LIFECYCLE.recoverAfterDays) {
      b.abandoned = false;
      b.noServiceDays = 0;
      return 'recovered';
    }
    return b.abandonedDays > LIFECYCLE.expireAfterDays ? 'expired' : null;
  }

  if (!ok) {
    b.noServiceDays++;
    b.occupants = Math.max(0, b.occupants - def.capacity * 0.1);
    if (b.noServiceDays <= LIFECYCLE.abandonAfterDays) return null;
    b.abandoned = true;
    b.abandonedDays = 0;
    b.occupants = 0;
    return 'abandoned';
  }

  b.noServiceDays = 0;
  const target = b.zone === 'R' ? def.capacity * ctx.occupancyCap : def.capacity * ctx.employRate;
  const step = Math.max(1, def.capacity * 0.15);
  b.occupants += Math.sign(target - b.occupants) * Math.min(step, Math.abs(target - b.occupants));

  const canUpgrade =
    b.level < Math.min(LIFECYCLE.maxLevel, ctx.maxLevel) &&
    b.age > LIFECYCLE.upgradeMinAge &&
    b.occupants >= def.capacity * LIFECYCLE.upgradeMinOccupancy &&
    ctx.residents >= LEVEL_POP[b.level];
  if (canUpgrade && ctx.random() < LIFECYCLE.upgradeChance[b.level - 1] && ctx.reserveUpgrade(b)) {
    b.level++;
    return 'upgraded';
  }
  return null;
}
