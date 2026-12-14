import type { Taxes } from './Demand';

export const DAYS_PER_MONTH = 30;
export const LOAN_MONTHS = 24;
export const LOAN_INTEREST = 0.08;
/** arrecadação mensal por morador/trabalhador, por ponto de imposto */
export const TAX_YIELD = { R: 0.4, C: 0.5, I: 0.45 };

export interface Loan {
  remaining: number;
  monthly: number;
}

export interface Budget {
  incomeR: number;
  incomeC: number;
  incomeI: number;
  roads: number;
  services: number;
  network: number;
  loan: number;
  income: number;
  expenses: number;
  balance: number;
}

export interface BudgetInput {
  residents: number;
  workersC: number;
  workersI: number;
  roadUpkeep: number;
  serviceUpkeep: number;
  networkUpkeep: number;
  loan: Loan | null;
  taxes: Taxes;
  /** multiplicadores da dificuldade */
  incomeFactor?: number;
  costFactor?: number;
}

/** Orçamento mensal: impostos por morador/trabalhador menos manutenção e empréstimo. */
export function monthlyBudget(i: BudgetInput): Budget {
  const inF = i.incomeFactor ?? 1;
  const outF = i.costFactor ?? 1;
  const incomeR = i.residents * i.taxes.R * TAX_YIELD.R * inF;
  const incomeC = i.workersC * i.taxes.C * TAX_YIELD.C * inF;
  const incomeI = i.workersI * i.taxes.I * TAX_YIELD.I * inF;
  const [roads, services, network] = [i.roadUpkeep * outF, i.serviceUpkeep * outF, i.networkUpkeep * outF];
  const loan = i.loan ? Math.min(i.loan.monthly, i.loan.remaining) : 0;
  const income = incomeR + incomeC + incomeI;
  const expenses = roads + services + network + loan;
  return {
    incomeR,
    incomeC,
    incomeI,
    roads,
    services,
    network,
    loan,
    income,
    expenses,
    balance: income - expenses,
  };
}

export function newLoan(amount: number): Loan {
  const total = amount * (1 + LOAN_INTEREST);
  return { remaining: total, monthly: total / LOAN_MONTHS };
}
