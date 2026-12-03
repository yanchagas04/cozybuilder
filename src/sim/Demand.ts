import type { ZoneKind } from '../buildings/BuildingDefs';

export interface CityCounts {
  /** moradores atuais */
  residents: number;
  /** capacidade residencial total (inclui casas ainda vazias) */
  capR: number;
  /** vagas totais de comércio / indústria */
  jobsC: number;
  jobsI: number;
}

export type Taxes = Record<ZoneKind, number>;
export type DemandValues = Record<ZoneKind, number>;

export const WORKER_RATIO = 0.6;

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/**
 * Demanda RCI alvo (0–100):
 * - Residencial cresce quando há empregos sobrando e cai com casas vazias.
 * - Comercial acompanha a população (consumidores).
 * - Industrial acompanha a mão de obra disponível.
 * Impostos acima de 10% reduzem a demanda; abaixo, aumentam.
 */
export function targetDemand(c: CityCounts, tax: Taxes): DemandValues {
  const workers = c.residents * WORKER_RATIO;
  const jobs = c.jobsC + c.jobsI;
  const vacancy = Math.max(0, c.capR - c.residents);

  let R = 50 + ((jobs - workers) / Math.max(25, workers)) * 60;
  if (c.residents < 60) R = Math.max(R, 75);
  R -= (vacancy / (c.capR + 30)) * 120;

  const wantC = c.residents * 0.2;
  let C = 15 + ((wantC - c.jobsC) / Math.max(12, wantC)) * 80;

  const wantI = workers * 0.55;
  let I = 30 + ((wantI - c.jobsI) / Math.max(15, wantI)) * 80;

  R += (10 - tax.R) * 3;
  C += (10 - tax.C) * 3;
  I += (10 - tax.I) * 3;
  return { R: clamp(R), C: clamp(C), I: clamp(I) };
}

/** Suaviza a demanda ao longo dos dias. */
export function smoothDemand(cur: DemandValues, target: DemandValues, k = 0.12): DemandValues {
  return {
    R: cur.R + (target.R - cur.R) * k,
    C: cur.C + (target.C - cur.C) * k,
    I: cur.I + (target.I - cur.I) * k,
  };
}
