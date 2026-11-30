import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import {
  calculateGoalProjection,
  contributeGoalSchema,
  createGoalSchema,
  estimateGoalMonthlyYieldCents,
  updateGoalSchema,
  type BudgetOverviewDTO,
} from "@finflow/shared";
import { getMonthBounds, parseDateInput } from "../lib/date.js";

export function serializeGoal(g: {
  id: string;
  name: string;
  targetAmountCents: number;
  currentAmountCents: number;
  defaultContributionCents: number;
  deadline: Date | null;
  linkedAccountId: string | null;
  linkedAccount?: { id: string; name: string } | null;
  annualYieldPercent: number | null;
  color: string;
  icon: string;
  notes: string | null;
  createdAt: Date;
}) {
  const annualYield = g.annualYieldPercent ?? 0;
  const proj = calculateGoalProjection(
    g.targetAmountCents,
    g.currentAmountCents,
    g.defaultContributionCents,
    annualYield
  );
  const estimatedMonthlyYieldCents = estimateGoalMonthlyYieldCents(
    g.currentAmountCents,
    annualYield
  );
  return {
    id: g.id,
    name: g.name,
    targetAmountCents: g.targetAmountCents,
    currentAmountCents: g.currentAmountCents,
    defaultContributionCents: g.defaultContributionCents,
    deadline: g.deadline ? g.deadline.toISOString().slice(0, 10) : null,
    linkedAccountId: g.linkedAccountId,
    linkedAccountName: g.linkedAccount?.name ?? null,
    annualYieldPercent: g.annualYieldPercent ?? null,
    estimatedMonthlyYieldCents,
    monthsToGoal: proj.monthsToGoal,
    color: g.color,
    icon: g.icon,
    notes: g.notes,
    percent: proj.percent,
    remainingCents: proj.remainingCents,
    createdAt: g.createdAt.toISOString(),
  };
}

export async function computeBudgetsOverview(
  prisma: PrismaClient,
  userId: string,
  start: Date,
  end: Date
): Promise<BudgetOverviewDTO[]> {
  const [categories, expenses] = await Promise.all([
    prisma.category.findMany({
      where: { userId, type: "EXPENSE", budgetLimitCents: { not: null } },
      orderBy: { name: "asc" },
    }),
    prisma.transaction.groupBy({
      by: ["categoryId"],
      where: {
        userId,
        type: "EXPENSE",
        date: { gte: start, lt: end },
        categoryId: { not: null },
      },
      _sum: { amountCents: true },
    }),
  ]);

  const spentMap = new Map<string, number>();
  for (const row of expenses) {
    if (row.categoryId) {
      spentMap.set(row.categoryId, row._sum.amountCents ?? 0);
    }
  }

  return categories.map((cat) => {
    const limit = cat.budgetLimitCents ?? 0;
    const spent = spentMap.get(cat.id) ?? 0;
    const percent = limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0;
    const alertLevel: BudgetOverviewDTO["alertLevel"] =
      percent >= 100 ? "exceeded" : percent >= 80 ? "warning" : "ok";
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      color: cat.color,
      budgetLimitCents: limit,
      spentCents: spent,
      percent,
      alertLevel,
    };
  });
}

export async function registerBudgetsGoalsRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/budgets",
    { preHandler: [app.authenticate] },
    async (request) => {
      const { month: queryMonth } = request.query as { month?: string };
      const { start, end } = getMonthBounds(queryMonth);
      return computeBudgetsOverview(app.prisma, request.user.sub, start, end);
    }
  );

  app.get(
    "/api/v1/goals",
    { preHandler: [app.authenticate] },
    async (request) => {
      const goals = await app.prisma.goal.findMany({
        where: { userId: request.user.sub },
        include: { linkedAccount: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      });
      return goals.map(serializeGoal);
    }
  );

  app.post(
    "/api/v1/goals",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const parsed = createGoalSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos",
        });
      }

      if (parsed.data.linkedAccountId) {
        const linked = await app.prisma.account.findFirst({
          where: { id: parsed.data.linkedAccountId, userId: request.user.sub },
        });
        if (!linked) {
          return reply.status(404).send({
            error: "NotFound",
            message: "Conta vinculada não encontrada",
          });
        }
      }

      const goal = await app.prisma.goal.create({
        data: {
          userId: request.user.sub,
          name: parsed.data.name,
          targetAmountCents: parsed.data.targetAmountCents,
          currentAmountCents: parsed.data.currentAmountCents,
          defaultContributionCents: parsed.data.defaultContributionCents ?? 10000,
          deadline: parsed.data.deadline ? parseDateInput(parsed.data.deadline) : null,
          linkedAccountId: parsed.data.linkedAccountId ?? null,
          annualYieldPercent: parsed.data.annualYieldPercent ?? null,
          color: parsed.data.color,
          icon: parsed.data.icon,
          notes: parsed.data.notes ?? null,
        },
        include: { linkedAccount: { select: { id: true, name: true } } },
      });
      return reply.status(201).send(serializeGoal(goal));
    }
  );

  app.patch(
    "/api/v1/goals/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = updateGoalSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos",
        });
      }

      const existing = await app.prisma.goal.findFirst({
        where: { id, userId: request.user.sub },
      });
      if (!existing) {
        return reply.status(404).send({ error: "NotFound", message: "Meta não encontrada" });
      }

      if (parsed.data.linkedAccountId) {
        const linked = await app.prisma.account.findFirst({
          where: { id: parsed.data.linkedAccountId, userId: request.user.sub },
        });
        if (!linked) {
          return reply.status(404).send({
            error: "NotFound",
            message: "Conta vinculada não encontrada",
          });
        }
      }

      const updated = await app.prisma.goal.update({
        where: { id },
        data: {
          ...(parsed.data.name !== undefined && { name: parsed.data.name }),
          ...(parsed.data.targetAmountCents !== undefined && {
            targetAmountCents: parsed.data.targetAmountCents,
          }),
          ...(parsed.data.currentAmountCents !== undefined && {
            currentAmountCents: parsed.data.currentAmountCents,
          }),
          ...(parsed.data.defaultContributionCents !== undefined && {
            defaultContributionCents: parsed.data.defaultContributionCents,
          }),
          ...(parsed.data.deadline !== undefined && {
            deadline: parsed.data.deadline ? parseDateInput(parsed.data.deadline) : null,
          }),
          ...(parsed.data.linkedAccountId !== undefined && {
            linkedAccountId: parsed.data.linkedAccountId,
          }),
          ...(parsed.data.annualYieldPercent !== undefined && {
            annualYieldPercent: parsed.data.annualYieldPercent,
          }),
          ...(parsed.data.color !== undefined && { color: parsed.data.color }),
          ...(parsed.data.icon !== undefined && { icon: parsed.data.icon }),
          ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
        },
        include: { linkedAccount: { select: { id: true, name: true } } },
      });

      return reply.send(serializeGoal(updated));
    }
  );

  app.post(
    "/api/v1/goals/:id/contribute",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = contributeGoalSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos",
        });
      }

      const existing = await app.prisma.goal.findFirst({
        where: { id, userId: request.user.sub },
      });
      if (!existing) {
        return reply.status(404).send({ error: "NotFound", message: "Meta não encontrada" });
      }

      if (parsed.data.sourceAccountId) {
        const src = await app.prisma.account.findFirst({
          where: { id: parsed.data.sourceAccountId, userId: request.user.sub },
        });
        if (!src) {
          return reply
            .status(404)
            .send({ error: "NotFound", message: "Conta de origem não encontrada" });
        }
      }

      const updated = await app.prisma.$transaction(async (tx) => {
        const goalUpdated = await tx.goal.update({
          where: { id },
          data: { currentAmountCents: existing.currentAmountCents + parsed.data.amountCents },
          include: { linkedAccount: { select: { id: true, name: true } } },
        });

        if (
          parsed.data.sourceAccountId &&
          existing.linkedAccountId &&
          parsed.data.sourceAccountId !== existing.linkedAccountId
        ) {
          await tx.transaction.create({
            data: {
              userId: request.user.sub,
              accountId: parsed.data.sourceAccountId,
              destinationAccountId: existing.linkedAccountId,
              goalId: existing.id,
              title: `Aporte Meta: ${existing.name}`,
              type: "TRANSFER",
              amountCents: parsed.data.amountCents,
              date: new Date(),
              status: "PAID",
              tags: JSON.stringify(["meta"]),
            },
          });
        }

        return goalUpdated;
      });

      return reply.send(serializeGoal(updated));
    }
  );

  app.delete(
    "/api/v1/goals/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const existing = await app.prisma.goal.findFirst({
        where: { id, userId: request.user.sub },
      });
      if (!existing) {
        return reply.status(404).send({ error: "NotFound", message: "Meta não encontrada" });
      }
      await app.prisma.goal.delete({ where: { id } });
      return reply.status(204).send();
    }
  );
}
