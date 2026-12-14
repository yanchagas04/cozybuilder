/**
 * Guarda de regressão do ritmo, com o mesmo jogador automático de `npm run balance`.
 * Os limites descrevem o comportamento atual; as metas finais entram na etapa 2.6.
 */
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { runScenario, SCENARIOS } from './support/balance';

vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

describe('balanceamento', () => {
  it.each(SCENARIOS)(
    'cidade $name cresce por 2 anos sem falir nem abandonar prédios',
    (scenario) => {
      const samples = runScenario({ ...scenario, months: 24 });
      for (const m of samples) {
        expect(m.money).toBeGreaterThanOrEqual(0);
        expect(m.abandoned).toBe(0);
        expect(m.powerUse).toBeLessThanOrEqual(m.powerProd + 1e-6);
        expect(m.waterUse).toBeLessThanOrEqual(m.waterProd + 1e-6);
      }
      expect(samples.at(-1)!.population).toBeGreaterThan(300);
    },
    60_000,
  );

  it.todo('cumpre as metas de ritmo de docs/fase-2.md (etapa 2.6)');
});
