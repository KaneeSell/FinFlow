/**
 * Pure financial calculators for FinFlow.
 * All monetary amounts are represented as integer cents unless noted otherwise.
 */

export interface CompoundInterestInput {
  initialCents: number;
  monthlyContributionCents: number;
  ratePercent: number;
  ratePeriod: "MONTHLY" | "ANNUAL";
  months: number;
}

export interface CompoundTimelinePoint {
  month: number;
  balanceCents: number;
  contributedCents: number;
  interestCents: number;
}

export interface CompoundInterestResult {
  monthlyRatePercent: number;
  finalBalanceCents: number;
  totalContributedCents: number;
  totalInterestCents: number;
  timeline: CompoundTimelinePoint[];
}

export interface RequiredContributionInput {
  targetCents: number;
  currentCents: number;
  annualRatePercent: number;
  months: number;
}

export interface RequiredContributionResult {
  requiredMonthlyCents: number;
  projectedFinalCents: number;
  totalContributedCents: number;
  totalInterestCents: number;
}

export interface FixedIncomeCompareInput {
  principalCents: number;
  monthlyContributionCents: number;
  months: number;
  selicAnnualPercent: number;
  cdbPercentOfCdi?: number;
  lciPercentOfCdi?: number;
  savingsAnnualPercent?: number;
}

export interface FixedIncomeOptionResult {
  name: string;
  annualRatePercent: number;
  grossFinalCents: number;
  irRatePercent: number;
  irTaxCents: number;
  netFinalCents: number;
  netGainCents: number;
}

export interface InstallmentVsCashInput {
  totalCents: number;
  cashDiscountPercent: number;
  installments: number;
  monthlyYieldPercent: number;
}

export interface InstallmentVsCashResult {
  cashPriceCents: number;
  installmentAmountCents: number;
  presentValueOfInstallmentsCents: number;
  netBenefitOfInstallmentsCents: number;
  recommendation: "CASH" | "INSTALLMENTS" | "TIE";
}

export interface LoanScheduleSummary {
  firstInstallmentCents: number;
  lastInstallmentCents: number;
  totalPaidCents: number;
  totalInterestCents: number;
}

export interface LoanAmortizationComparison {
  sac: LoanScheduleSummary;
  price: LoanScheduleSummary;
}

export function annualToMonthlyRate(annualPercent: number): number {
  if (!Number.isFinite(annualPercent) || annualPercent <= 0) return 0;
  return Math.pow(1 + annualPercent / 100, 1 / 12) - 1;
}

export function getRegressiveIrRatePercent(days: number): number {
  if (days <= 180) return 22.5;
  if (days <= 360) return 20;
  if (days <= 720) return 17.5;
  return 15;
}

export function simulateCompoundInterest(input: CompoundInterestInput): CompoundInterestResult {
  const safeMonths = Math.max(0, Math.min(1200, Math.round(input.months)));
  const safeInitial = Math.max(0, input.initialCents);
  const safeMonthly = Math.max(0, input.monthlyContributionCents);
  const monthlyRate =
    input.ratePeriod === "ANNUAL"
      ? annualToMonthlyRate(input.ratePercent)
      : Math.max(0, input.ratePercent) / 100;

  let balance = safeInitial;
  let contributed = safeInitial;
  const timeline: CompoundTimelinePoint[] = [
    {
      month: 0,
      balanceCents: Math.round(balance),
      contributedCents: Math.round(contributed),
      interestCents: 0,
    },
  ];

  for (let m = 1; m <= safeMonths; m++) {
    balance = balance * (1 + monthlyRate) + safeMonthly;
    contributed += safeMonthly;
    const balanceCents = Math.round(balance);
    const contributedCents = Math.round(contributed);
    timeline.push({
      month: m,
      balanceCents,
      contributedCents,
      interestCents: Math.max(0, balanceCents - contributedCents),
    });
  }

  const last = timeline[timeline.length - 1]!;
  return {
    monthlyRatePercent: Math.round(monthlyRate * 100000) / 1000,
    finalBalanceCents: last.balanceCents,
    totalContributedCents: last.contributedCents,
    totalInterestCents: last.interestCents,
    timeline,
  };
}

export function calculateRequiredMonthlyContribution(
  input: RequiredContributionInput
): RequiredContributionResult {
  const months = Math.max(1, Math.min(1200, Math.round(input.months)));
  const current = Math.max(0, input.currentCents);
  const target = Math.max(0, input.targetCents);
  const r = annualToMonthlyRate(input.annualRatePercent);

  const futureOfCurrent = current * Math.pow(1 + r, months);
  if (futureOfCurrent >= target) {
    const projectedFinalCents = Math.round(futureOfCurrent);
    return {
      requiredMonthlyCents: 0,
      projectedFinalCents,
      totalContributedCents: current,
      totalInterestCents: Math.max(0, projectedFinalCents - current),
    };
  }

  const gap = target - futureOfCurrent;
  const requiredRaw =
    r <= 0 ? gap / months : (gap * r) / (Math.pow(1 + r, months) - 1);
  const requiredMonthlyCents = Math.max(0, Math.ceil(requiredRaw));

  const sim = simulateCompoundInterest({
    initialCents: current,
    monthlyContributionCents: requiredMonthlyCents,
    ratePercent: input.annualRatePercent,
    ratePeriod: "ANNUAL",
    months,
  });

  return {
    requiredMonthlyCents,
    projectedFinalCents: sim.finalBalanceCents,
    totalContributedCents: sim.totalContributedCents,
    totalInterestCents: sim.totalInterestCents,
  };
}

export function compareFixedIncome(input: FixedIncomeCompareInput): FixedIncomeOptionResult[] {
  const months = Math.max(1, Math.min(1200, Math.round(input.months)));
  const days = months * 30;
  const irRate = getRegressiveIrRatePercent(days);
  const cdiAnnual = Math.max(0, input.selicAnnualPercent - 0.1);
  const cdbAnnual = cdiAnnual * ((input.cdbPercentOfCdi ?? 100) / 100);
  const lciAnnual = cdiAnnual * ((input.lciPercentOfCdi ?? 90) / 100);
  const savingsAnnual =
    input.savingsAnnualPercent ?? (input.selicAnnualPercent > 8.5 ? 6.17 : input.selicAnnualPercent * 0.7);

  const buildOption = (name: string, annualRatePercent: number, taxable: boolean): FixedIncomeOptionResult => {
    const sim = simulateCompoundInterest({
      initialCents: input.principalCents,
      monthlyContributionCents: input.monthlyContributionCents,
      ratePercent: annualRatePercent,
      ratePeriod: "ANNUAL",
      months,
    });
    const grossGain = Math.max(0, sim.finalBalanceCents - sim.totalContributedCents);
    const effectiveIrRate = taxable ? irRate : 0;
    const irTaxCents = taxable ? Math.round(grossGain * (irRate / 100)) : 0;
    const netFinalCents = sim.finalBalanceCents - irTaxCents;
    return {
      name,
      annualRatePercent: Math.round(annualRatePercent * 100) / 100,
      grossFinalCents: sim.finalBalanceCents,
      irRatePercent: effectiveIrRate,
      irTaxCents,
      netFinalCents,
      netGainCents: Math.max(0, netFinalCents - sim.totalContributedCents),
    };
  };

  return [
    buildOption("Poupança (Isenta de IR)", savingsAnnual, false),
    buildOption(`CDB ${input.cdbPercentOfCdi ?? 100}% CDI`, cdbAnnual, true),
    buildOption(`LCI/LCA ${input.lciPercentOfCdi ?? 90}% CDI (Isenta)`, lciAnnual, false),
  ];
}

export function compareInstallmentVsCash(input: InstallmentVsCashInput): InstallmentVsCashResult {
  const total = Math.max(0, input.totalCents);
  const discount = Math.max(0, Math.min(99, input.cashDiscountPercent));
  const installments = Math.max(1, Math.min(120, Math.round(input.installments)));
  const r = Math.max(0, input.monthlyYieldPercent) / 100;

  const cashPriceCents = Math.round(total * (1 - discount / 100));
  const installmentAmountCents = Math.round(total / installments);

  // PV of paying `total / installments` at months 1..N while cash stays invested at `r`
  let pv = 0;
  for (let m = 1; m <= installments; m++) {
    pv += installmentAmountCents / Math.pow(1 + r, m);
  }
  const presentValueOfInstallmentsCents = Math.round(pv);
  const netBenefitOfInstallmentsCents = cashPriceCents - presentValueOfInstallmentsCents;

  const recommendation: InstallmentVsCashResult["recommendation"] =
    Math.abs(netBenefitOfInstallmentsCents) < 100
      ? "TIE"
      : netBenefitOfInstallmentsCents > 0
        ? "INSTALLMENTS"
        : "CASH";

  return {
    cashPriceCents,
    installmentAmountCents,
    presentValueOfInstallmentsCents,
    netBenefitOfInstallmentsCents,
    recommendation,
  };
}

export function simulateLoanAmortization(input: {
  principalCents: number;
  annualInterestPercent: number;
  months: number;
}): LoanAmortizationComparison {
  const P = Math.max(0, input.principalCents);
  const n = Math.max(1, Math.min(600, Math.round(input.months)));
  const i = annualToMonthlyRate(input.annualInterestPercent);

  // SAC: constant amortization
  const amort = P / n;
  let sacBalance = P;
  let sacTotalPaid = 0;
  let sacFirst = 0;
  let sacLast = 0;

  for (let m = 1; m <= n; m++) {
    const interest = sacBalance * i;
    const payment = amort + interest;
    if (m === 1) sacFirst = payment;
    if (m === n) sacLast = payment;
    sacTotalPaid += payment;
    sacBalance = Math.max(0, sacBalance - amort);
  }

  // PRICE: constant installment
  const pricePayment =
    i <= 0 ? P / n : (P * (i * Math.pow(1 + i, n))) / (Math.pow(1 + i, n) - 1);
  const priceTotalPaid = pricePayment * n;

  return {
    sac: {
      firstInstallmentCents: Math.round(sacFirst),
      lastInstallmentCents: Math.round(sacLast),
      totalPaidCents: Math.round(sacTotalPaid),
      totalInterestCents: Math.max(0, Math.round(sacTotalPaid - P)),
    },
    price: {
      firstInstallmentCents: Math.round(pricePayment),
      lastInstallmentCents: Math.round(pricePayment),
      totalPaidCents: Math.round(priceTotalPaid),
      totalInterestCents: Math.max(0, Math.round(priceTotalPaid - P)),
    },
  };
}

/**
 * Safely evaluates a basic arithmetic expression (+, -, *, /, parentheses, decimals).
 * Returns null if the expression is invalid or divides by zero.
 */
export function evaluateQuickExpression(expr: string): number | null {
  const normalized = expr.replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").trim();
  if (!normalized || normalized.length > 120) return null;
  if (!/^[0-9+\-*/().\s]+$/.test(normalized)) return null;

  let pos = 0;
  const peek = (): string => normalized[pos] ?? "";
  const skipWs = (): void => {
    while (pos < normalized.length && /\s/.test(normalized[pos]!)) pos++;
  };

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = peek();
      if (op !== "+" && op !== "-") break;
      pos++;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = peek();
      if (op !== "*" && op !== "/") break;
      pos++;
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    skipWs();
    const ch = peek();
    if (ch === "+" || ch === "-") {
      pos++;
      const val = parseFactor();
      if (val === null) return null;
      return ch === "-" ? -val : val;
    }
    if (ch === "(") {
      pos++;
      const inner = parseExpression();
      skipWs();
      if (inner === null || peek() !== ")") return null;
      pos++;
      return inner;
    }
    const start = pos;
    let dots = 0;
    while (pos < normalized.length && /[0-9.]/.test(normalized[pos]!)) {
      if (normalized[pos] === ".") dots++;
      if (dots > 1) return null;
      pos++;
    }
    if (pos === start) return null;
    const num = Number(normalized.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpression();
  skipWs();
  if (result === null || pos !== normalized.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.round(result * 1000000) / 1000000;
}
