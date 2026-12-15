/**
 * Ritmo do modo Normal com o mesmo jogador automático de `npm run balance` (semente fixa).
 * As metas de 500 e 2.000 habitantes são exigidas; as demais variam muito com o mapa e ficam só no relatório.
 */
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { longestBroke, monthReached, runScenario, SCENARIOS, TARGETS } from './support/balance';

vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

describe('balanceamento', () => {
  it.each(SCENARIOS)(
    'cidade $name cumpre o ritmo dos primeiros 3 anos',
    (scenario) => {
      const samples = runScenario({ ...scenario, months: 36 });
      for (const [i, m] of samples.entries()) {
        expect(m.money).toBeGreaterThanOrEqual(0);
        if (i >= 3) expect(m.balance).toBeGreaterThan(0);
        expect(m.abandoned).toBe(0);
        expect(m.powerUse).toBeLessThanOrEqual(m.powerProd + 1e-6);
        expect(m.waterUse).toBeLessThanOrEqual(m.waterProd + 1e-6);
      }
      expect(longestBroke(samples)).toBeLessThanOrEqual(12);
      for (const t of TARGETS.filter((t) => t.population <= 2000)) {
        const month = monthReached(samples, t.population);
        expect(month, `${t.population} hab.`).toBeGreaterThanOrEqual(t.min);
        expect(month, `${t.population} hab.`).toBeLessThanOrEqual(t.max);
      }
    },
    120_000,
  );
});
