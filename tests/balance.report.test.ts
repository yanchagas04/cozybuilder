/** Relatório de balanceamento: `npm run balance`. Fica pulado no `npm test`. */
import * as THREE from 'three';
import { describe, it, vi } from 'vitest';
import type { Difficulty } from '../src/sim/Difficulty';
import { longestBroke, monthReached, runScenario, SCENARIOS, TARGETS } from './support/balance';

vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

const CHECKPOINTS = [1, 3, 6, 12, 24, 36, 60, 120, 180];
const MODES: Difficulty[] = ['easy', 'normal', 'hard'];

describe.runIf(import.meta.env.MODE === 'balance')('relatório de balanceamento', () => {
  it.each(MODES.flatMap((mode) => SCENARIOS.map((scenario) => ({ mode, scenario }))))(
    '$mode $scenario.name',
    ({ mode, scenario }) => {
      const samples = runScenario(scenario, mode);
      console.log(`\n=== ${mode} · cidade ${scenario.name} ===`);
      if (mode === 'normal')
        console.table(
          samples
            .filter((m) => CHECKPOINTS.includes(m.month))
            .map((m) => ({
              mês: m.month,
              população: m.population,
              dinheiro: m.money,
              'saldo/mês': m.balance,
              'níveis 1/2/3': m.buildings.join('/'),
              abandonados: m.abandoned,
              energia: `${m.powerUse.toFixed(0)}/${m.powerProd.toFixed(0)}`,
              água: `${m.waterUse.toFixed(0)}/${m.waterProd.toFixed(0)}`,
            })),
        );
      const marks = TARGETS.map((t) => {
        const month = monthReached(samples, t.population);
        // as faixas valem para o modo Normal
        const ok = month !== null && month >= t.min && month <= t.max;
        return `${t.population}: ${month ?? '—'}${mode === 'normal' ? (ok ? ' ✓' : ` ✗ (${t.min}–${t.max})`) : ''}`;
      });
      console.log(marks.join(' | '));
      const last = samples.at(-1)!;
      console.log(
        `maior sequência sem dinheiro: ${longestBroke(samples)} meses | dinheiro final: ${(last.money / Math.max(1, last.income)).toFixed(0)} meses de receita | saldos negativos após o mês 3: ${samples.slice(3).filter((m) => m.balance < 0).length}`,
      );
    },
    240_000,
  );
});
