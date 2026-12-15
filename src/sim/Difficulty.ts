/** Modos de jogo, escolhidos ao começar uma cidade. */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'sandbox';

export interface DifficultyDef {
  startMoney: number;
  /** multiplica os impostos arrecadados */
  income: number;
  /** multiplica construção e manutenção */
  cost: number;
  /** dinheiro infinito e tudo liberado */
  free: boolean;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: { startMoney: 100000, income: 1.25, cost: 0.8, free: false },
  normal: { startMoney: 60000, income: 1, cost: 1, free: false },
  hard: { startMoney: 40000, income: 0.8, cost: 1.25, free: false },
  sandbox: { startMoney: 60000, income: 1, cost: 1, free: true },
};

export const DIFFICULTY_KEYS = Object.keys(DIFFICULTIES) as Difficulty[];
