/** Marcos de população: liberam construções, dão bônus e aumentam o empréstimo. Um marco nunca é perdido. */
import type { ServiceKey } from '../buildings/BuildingDefs';

export interface Milestone {
  /** chave i18n do nome */
  key: string;
  population: number;
  bonus: number;
  loan: number;
  unlocks: ServiceKey[];
}

export const MILESTONES: Milestone[] = [
  { key: 'msStart', population: 0, bonus: 0, loan: 30000, unlocks: ['wind', 'waterTower'] },
  { key: 'msVillage', population: 500, bonus: 10000, loan: 50000, unlocks: ['solar', 'well', 'substation', 'booster'] },
  { key: 'msTown', population: 2000, bonus: 25000, loan: 100000, unlocks: ['coal', 'pump'] },
  { key: 'msCity', population: 5000, bonus: 50000, loan: 200000, unlocks: ['gas', 'treatment'] },
  { key: 'msMetropolis', population: 15000, bonus: 100000, loan: 400000, unlocks: ['nuclear'] },
];

/** Índice do marco que libera a construção. */
export const unlockMilestone = (key: ServiceKey): number => MILESTONES.findIndex((m) => m.unlocks.includes(key));

/** Índice do maior marco que a população alcança. */
export function milestoneFor(population: number): number {
  let i = 0;
  while (i + 1 < MILESTONES.length && population >= MILESTONES[i + 1].population) i++;
  return i;
}
