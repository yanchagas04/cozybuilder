import type { Taxes } from './Demand';

export const START_MONEY = 60000;
export const DAYS_PER_MONTH = 30;
export const LOAN_AMOUNT = 30000;
export const LOAN_MONTHS = 24;
export const LOAN_INTEREST = 0.08;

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
}

/** Orçamento mensal: impostos por morador/trabalhador menos manutenção e empréstimo. */
export function monthlyBudget(i: BudgetInput): Budget {
  const incomeR = i.residents * i.taxes.R * 0.4;
  const incomeC = i.workersC * i.taxes.C * 0.5;
  const incomeI = i.workersI * i.taxes.I * 0.45;
  const loan = i.loan ? Math.min(i.loan.monthly, i.loan.remaining) : 0;
  const income = incomeR + incomeC + incomeI;
  const expenses = i.roadUpkeep + i.serviceUpkeep + i.networkUpkeep + loan;
  return {
    incomeR,
    incomeC,
    incomeI,
    roads: i.roadUpkeep,
    services: i.serviceUpkeep,
    network: i.networkUpkeep,
    loan,
    income,
    expenses,
    balance: income - expenses,
  };
}

export function newLoan(): Loan {
  const total = LOAN_AMOUNT * (1 + LOAN_INTEREST);
  return { remaining: total, monthly: total / LOAN_MONTHS };
}
