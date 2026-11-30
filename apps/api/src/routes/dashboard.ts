import type { FastifyInstance } from "fastify";
import {
  annualToMonthlyRate,
  calculateDashboardTotals,
  calculateSavingsRate,
  type TransactionStatus,
  type TransactionType,
} from "@finflow/shared";
import { getLastNMonths, getMonthBounds, getMonthRange } from "../lib/date.js";
import { computeAccountBalances } from "./accounts.js";
import { computeBudgetsOverview, serializeGoal } from "./budgets-goals.js";
import { serializeRule } from "./recurring.js";
import { serializeTransaction } from "./transactions.js";

export async function registerDashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/dashboard/summary",
    { preHandler: [app.authenticate] },
    async (request) => {
      const {
        month: queryMonth,
        historyMonths: rawHistoryMonths,
        fromMonth,
        toMonth,
      } = request.query as {
        month?: string;
        historyMonths?: string;
        fromMonth?: string;
        toMonth?: string;
      };
      const { month, start, end } = getMonthBounds(queryMonth);
      const userId = request.user.sub;

      const [accounts, deltas, monthTxs, upcomingRules, recentTxs, budgetsSummary, goals] =
        await Promise.all([
          app.prisma.account.findMany({ where: { userId, isArchived: false } }),
          computeAccountBalances(app.prisma, userId),
          app.prisma.transaction.findMany({
            where: { userId, date: { gte: start, lt: end } },
            include: {
              account: { select: { id: true, type: true } },
              category: {
                select: { id: true, name: true, color: true, icon: true, budgetLimitCents: true },
              },
            },
          }),
          app.prisma.recurringRule.findMany({
            where: { userId, isActive: true },
            include: {
              account: { select: { id: true, name: true, color: true } },
              category: { select: { id: true, name: true, color: true, icon: true } },
            },
            orderBy: { nextRunDate: "asc" },
            take: 5,
          }),
          app.prisma.transaction.findMany({
            where: { userId },
            include: {
              account: { select: { id: true, name: true, color: true } },
              destinationAccount: { select: { id: true, name: true, color: true } },
              category: { select: { id: true, name: true, color: true, icon: true } },
              goal: { select: { id: true, name: true, color: true } },
            },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            take: 8,
          }),
          computeBudgetsOverview(app.prisma, userId, start, end),
          app.prisma.goal.findMany({
            where: { userId },
            include: { linkedAccount: { select: { id: true, name: true } } },
            orderBy: { createdAt: "asc" },
          }),
        ]);

      let totalBalanceCents = 0;
      let cashBalanceCents = 0;
      let voucherBalanceCents = 0;
      let savingsBalanceCents = 0;
      let estimatedMonthlyYieldCents = 0;

      for (const acc of accounts) {
        const balance = acc.initialBalanceCents + (deltas.get(acc.id) ?? 0);
        totalBalanceCents += balance;

        if (acc.type === "MEAL_VOUCHER") {
          voucherBalanceCents += balance;
        } else if (acc.type === "SAVINGS" || acc.type === "INVESTMENT") {
          savingsBalanceCents += balance;
          if (acc.annualYieldPercent && balance > 0) {
            estimatedMonthlyYieldCents += Math.round(
              balance * annualToMonthlyRate(acc.annualYieldPercent)
            );
          }
        } else {
          cashBalanceCents += balance;
          if (acc.annualYieldPercent && balance > 0) {
            estimatedMonthlyYieldCents += Math.round(
              balance * annualToMonthlyRate(acc.annualYieldPercent)
            );
          }
        }
      }

      // Add estimated yield for goals that are NOT linked to an account with yield (prevent double counting)
      const accountsWithYield = new Set(
        accounts.filter((a) => (a.annualYieldPercent ?? 0) > 0).map((a) => a.id)
      );
      for (const g of goals) {
        if (
          g.annualYieldPercent &&
          g.currentAmountCents > 0 &&
          (!g.linkedAccountId || !accountsWithYield.has(g.linkedAccountId))
        ) {
          estimatedMonthlyYieldCents += Math.round(
            g.currentAmountCents * annualToMonthlyRate(g.annualYieldPercent)
          );
        }
      }

      // Separate MEAL_VOUCHER transactions so benefit spending/reloads never distort bank monthly cashflow
      const cashMonthTxs = monthTxs.filter((t) => t.account?.type !== "MEAL_VOUCHER");
      const voucherMonthTxs = monthTxs.filter((t) => t.account?.type === "MEAL_VOUCHER");

      const totals = calculateDashboardTotals(
        cashMonthTxs.map((t) => ({
          type: t.type as TransactionType,
          amountCents: t.amountCents,
          status: t.status as TransactionStatus,
        }))
      );

      let voucherIncomeCents = 0;
      let voucherExpenseCents = 0;
      for (const t of voucherMonthTxs) {
        if (t.status !== "PAID") continue;
        if (t.type === "INCOME") voucherIncomeCents += t.amountCents;
        else if (t.type === "EXPENSE") voucherExpenseCents += t.amountCents;
      }

      // Expenses by category (excluding MEAL_VOUCHER benefit spending from cash outflow breakdown)
      const catTotals = new Map<
        string,
        {
          categoryId: string | null;
          categoryName: string;
          color: string;
          totalCents: number;
          budgetLimitCents: number | null;
        }
      >();
      let allMonthExpenseCents = 0;

      for (const tx of cashMonthTxs) {
        if (tx.type !== "EXPENSE") continue;
        allMonthExpenseCents += tx.amountCents;
        const key = tx.categoryId ?? "__uncategorized__";
        const current = catTotals.get(key) ?? {
          categoryId: tx.categoryId,
          categoryName: tx.category?.name ?? "Sem categoria",
          color: tx.category?.color ?? "#64748b",
          totalCents: 0,
          budgetLimitCents: tx.category?.budgetLimitCents ?? null,
        };
        current.totalCents += tx.amountCents;
        catTotals.set(key, current);
      }

      const expensesByCategory = Array.from(catTotals.values())
        .sort((a, b) => b.totalCents - a.totalCents)
        .map((item) => ({
          ...item,
          percent:
            allMonthExpenseCents > 0
              ? Math.round((item.totalCents / allMonthExpenseCents) * 1000) / 10
              : 0,
          budgetPercent:
            item.budgetLimitCents && item.budgetLimitCents > 0
              ? Math.round((item.totalCents / item.budgetLimitCents) * 1000) / 10
              : null,
        }));

      // Cashflow history: custom range (`fromMonth`..`toMonth`) or `historyMonths` (default 6)
      const parsedCount = Number(rawHistoryMonths);
      const count =
        Number.isInteger(parsedCount) && parsedCount >= 2 && parsedCount <= 36 ? parsedCount : 6;

      const isCustomRange =
        Boolean(fromMonth && /^\d{4}-\d{2}$/.test(fromMonth)) &&
        Boolean(toMonth && /^\d{4}-\d{2}$/.test(toMonth));

      const monthsList = isCustomRange
        ? getMonthRange(fromMonth!, toMonth!)
        : getLastNMonths(month, count);
      const firstMonthBounds = getMonthBounds(monthsList[0]);
      const lastMonthBounds = getMonthBounds(monthsList[monthsList.length - 1]);

      const historyTxs = await app.prisma.transaction.findMany({
        where: {
          userId,
          status: "PAID",
          type: { in: ["INCOME", "EXPENSE"] },
          date: { gte: firstMonthBounds.start, lt: lastMonthBounds.end },
          account: { type: { not: "MEAL_VOUCHER" } },
        },
        select: { type: true, amountCents: true, date: true },
      });

      const historyMap = new Map<string, { incomeCents: number; expenseCents: number }>();
      for (const m of monthsList) {
        historyMap.set(m, { incomeCents: 0, expenseCents: 0 });
      }
      for (const tx of historyTxs) {
        const key = `${tx.date.getUTCFullYear()}-${String(tx.date.getUTCMonth() + 1).padStart(2, "0")}`;
        const bucket = historyMap.get(key);
        if (!bucket) continue;
        if (tx.type === "INCOME") bucket.incomeCents += tx.amountCents;
        else if (tx.type === "EXPENSE") bucket.expenseCents += tx.amountCents;
      }

      return {
        month,
        totalBalanceCents,
        cashBalanceCents,
        voucherBalanceCents,
        savingsBalanceCents,
        estimatedMonthlyYieldCents,
        monthlyIncomeCents: totals.paidIncomeCents,
        monthlyExpenseCents: totals.paidExpenseCents,
        monthlyNetCents: totals.netPaidCents,
        voucherIncomeCents,
        voucherExpenseCents,
        pendingIncomeCents: totals.pendingIncomeCents,
        pendingExpenseCents: totals.pendingExpenseCents,
        savingsRatePercent: calculateSavingsRate(
          totals.paidIncomeCents,
          totals.paidExpenseCents
        ),
        expensesByCategory,
        cashflowHistory: monthsList.map((m) => ({
          month: m,
          ...(historyMap.get(m) ?? { incomeCents: 0, expenseCents: 0 }),
        })),
        upcomingRecurring: upcomingRules.map(serializeRule),
        recentTransactions: recentTxs.map(serializeTransaction),
        budgetsSummary,
        goalsSummary: goals.map(serializeGoal),
      };
    }
  );
}
