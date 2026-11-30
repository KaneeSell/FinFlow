import { describe, expect, it } from "vitest";
import {
  annualToMonthlyRate,
  calculateRequiredMonthlyContribution,
  compareFixedIncome,
  compareInstallmentVsCash,
  evaluateQuickExpression,
  getRegressiveIrRatePercent,
  simulateCompoundInterest,
  simulateLoanAmortization,
} from "./calculators.js";

describe("Financial Calculators Suite", () => {
  it("converts annual rate to monthly compound rate accurately", () => {
    expect(annualToMonthlyRate(0)).toBe(0);
    const monthly = annualToMonthlyRate(12.6825);
    expect(monthly).toBeCloseTo(0.01, 4);
  });

  it("simulates compound interest with initial capital and monthly contributions", () => {
    const res = simulateCompoundInterest({
      initialCents: 100000, // R$ 1.000
      monthlyContributionCents: 10000, // R$ 100/mês
      ratePercent: 1,
      ratePeriod: "MONTHLY",
      months: 12,
    });
    expect(res.totalContributedCents).toBe(220000);
    expect(res.totalInterestCents).toBeGreaterThan(15000);
    expect(res.finalBalanceCents).toBe(res.totalContributedCents + res.totalInterestCents);
    expect(res.timeline).toHaveLength(13);
  });

  it("calculates required monthly contribution to reach a goal target", () => {
    const res = calculateRequiredMonthlyContribution({
      targetCents: 1000000, // R$ 10.000
      currentCents: 0,
      annualRatePercent: 12,
      months: 12,
    });
    expect(res.requiredMonthlyCents).toBeGreaterThan(75000);
    expect(res.requiredMonthlyCents).toBeLessThan(83334);
    expect(res.projectedFinalCents).toBeGreaterThanOrEqual(1000000);

    // When already funded above target with compound growth
    const funded = calculateRequiredMonthlyContribution({
      targetCents: 100000,
      currentCents: 120000,
      annualRatePercent: 10,
      months: 12,
    });
    expect(funded.requiredMonthlyCents).toBe(0);
  });

  it("applies Brazilian regressive IR table and compares Poupança vs CDB vs LCI/LCA", () => {
    expect(getRegressiveIrRatePercent(90)).toBe(22.5);
    expect(getRegressiveIrRatePercent(200)).toBe(20);
    expect(getRegressiveIrRatePercent(500)).toBe(17.5);
    expect(getRegressiveIrRatePercent(900)).toBe(15);

    const options = compareFixedIncome({
      principalCents: 1000000,
      monthlyContributionCents: 0,
      months: 25,
      selicAnnualPercent: 11.25,
      cdbPercentOfCdi: 100,
      lciPercentOfCdi: 92,
    });
    expect(options).toHaveLength(3);
    expect(options[0]!.irRatePercent).toBe(0); // Poupança
    expect(options[1]!.irRatePercent).toBe(15); // CDB > 720 days
    expect(options[2]!.irRatePercent).toBe(0); // LCI/LCA
    expect(options[1]!.netFinalCents).toBeGreaterThan(options[0]!.netFinalCents);
  });

  it("compares cash discount vs investing and paying installments", () => {
    const bigCashDiscount = compareInstallmentVsCash({
      totalCents: 100000,
      cashDiscountPercent: 15,
      installments: 10,
      monthlyYieldPercent: 0.8,
    });
    expect(bigCashDiscount.cashPriceCents).toBe(85000);
    expect(bigCashDiscount.recommendation).toBe("CASH");

    const zeroDiscountHighYield = compareInstallmentVsCash({
      totalCents: 100000,
      cashDiscountPercent: 0,
      installments: 10,
      monthlyYieldPercent: 1,
    });
    expect(zeroDiscountHighYield.recommendation).toBe("INSTALLMENTS");
    expect(zeroDiscountHighYield.netBenefitOfInstallmentsCents).toBeGreaterThan(4000);
  });

  it("compares SAC vs Price loan amortization schedules", () => {
    const cmp = simulateLoanAmortization({
      principalCents: 10000000, // R$ 100k
      annualInterestPercent: 12,
      months: 24,
    });
    expect(cmp.sac.firstInstallmentCents).toBeGreaterThan(cmp.sac.lastInstallmentCents);
    expect(cmp.price.firstInstallmentCents).toBe(cmp.price.lastInstallmentCents);
    expect(cmp.sac.totalInterestCents).toBeLessThan(cmp.price.totalInterestCents);
  });

  it("safely evaluates quick math expressions and rejects invalid input", () => {
    expect(evaluateQuickExpression("100 + 50 * 2")).toBe(200);
    expect(evaluateQuickExpression("(1500,50 + 499,50) / 4")).toBe(500);
    expect(evaluateQuickExpression("10 / 0")).toBeNull();
    expect(evaluateQuickExpression("process.exit()")).toBeNull();
  });
});
