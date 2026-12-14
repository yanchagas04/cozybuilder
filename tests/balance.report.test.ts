/** Relatório de balanceamento: `npm run balance`. Fica pulado no `npm test`. */
import * as THREE from 'three';
import { describe, it, vi } from 'vitest';
import { monthReached, runScenario, SCENARIOS, TARGETS } from './support/balance';

vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

const CHECKPOINTS = [1, 3, 6, 12, 24, 36, 60, 120, 180];

describe.runIf(import.meta.env.MODE === 'balance')(
  'relatório de balanceamento',
  () => {
    it.each(SCENARIOS)('cidade $name', (scenario) => {
      const samples = runScenario(scenario);
      console.log(`\n=== Cidade ${scenario.name} ===`);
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
      for (const t of TARGETS) {
        const month = monthReached(samples, t.population);
        const mark = month !== null && month >= t.min && month <= t.max ? '✓' : '✗';
        console.log(`${mark} ${t.population} hab.: ${month ? `mês ${month}` : 'não atingiu'} (meta: ${t.min}–${t.max})`);
      }
    });
  },
  120_000,
);
