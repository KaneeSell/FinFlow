import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import {
  applyAutoRules,
  computeInvoiceMonth,
  createTransactionSchema,
  exportTransactionsToCsv,
  importTransactionsSchema,
  INSTALLMENT_SCOPES,
  splitInstallmentsCents,
  updateTransactionSchema,
  type InstallmentScope,
  type RuleMatchType,
} from "@finflow/shared";
import { getMonthBounds, parseDateInput } from "../lib/date.js";

const TRANSACTION_INCLUDE = {
  account: { select: { id: true, name: true, color: true } },
  destinationAccount: { select: { id: true, name: true, color: true } },
  category: { select: { id: true, name: true, color: true, icon: true } },
  goal: { select: { id: true, name: true, color: true } },
} as const;

function resolveBaseTitle(title: string): string {
  const stripped = title.replace(/\s*\(\d+\/\d+\)\s*$/, "").trim();
  return stripped || title.trim();
}

function shiftDateKeepingDay(
  origDate: Date,
  monthDelta: number,
  explicitDay?: number
): Date {
  const targetYear = origDate.getUTCFullYear();
  const targetMonthZeroBased = origDate.getUTCMonth() + monthDelta;
  const normalizedMonthStart = new Date(Date.UTC(targetYear, targetMonthZeroBased, 1));
  const y = normalizedMonthStart.getUTCFullYear();
  const m = normalizedMonthStart.getUTCMonth();
  const daysInTargetMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const desiredDay = explicitDay ?? origDate.getUTCDate();
  const clampedDay = Math.max(1, Math.min(daysInTargetMonth, desiredDay));
  return new Date(Date.UTC(y, m, clampedDay, 12, 0, 0));
}

async function applyGoalDeltas(
  tx: Prisma.TransactionClient,
  userId: string,
  deltas: Map<string, number>
): Promise<void> {
  for (const [goalId, delta] of deltas.entries()) {
    if (!goalId || delta === 0) continue;
    const goal = await tx.goal.findFirst({ where: { id: goalId, userId } });
    if (!goal) continue;
    const nextAmount = Math.max(0, goal.currentAmountCents + delta);
    await tx.goal.update({
      where: { id: goalId },
      data: { currentAmountCents: nextAmount },
    });
  }
}

function serializeTransaction(tx: {
  id: string;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  recurringRuleId: string | null;
  goalId?: string | null;
  title: string;
  type: string;
  amountCents: number;
  date: Date;
  status: string;
  notes: string | null;
  tags: string;
  installmentGroupId?: string | null;
  installmentNumber?: number | null;
  installmentTotal?: number | null;
  invoiceMonth?: string | null;
  attachmentName?: string | null;
  attachmentDataUrl?: string | null;
  createdAt: Date;
  account?: { id: string; name: string; color: string } | null;
  destinationAccount?: { id: string; name: string; color: string } | null;
  category?: { id: string; name: string; color: string; icon: string } | null;
  goal?: { id: string; name: string; color: string } | null;
}) {
  let parsedTags: string[] = [];
  try {
    parsedTags = JSON.parse(tx.tags) as string[];
  } catch {
    parsedTags = [];
  }

  return {
    id: tx.id,
    accountId: tx.accountId,
    destinationAccountId: tx.destinationAccountId,
    categoryId: tx.categoryId,
    recurringRuleId: tx.recurringRuleId,
    goalId: tx.goalId ?? null,
    title: tx.title,
    type: tx.type,
    amountCents: tx.amountCents,
    date: tx.date.toISOString(),
    status: tx.status,
    notes: tx.notes,
    tags: parsedTags,
    installmentGroupId: tx.installmentGroupId ?? null,
    installmentNumber: tx.installmentNumber ?? null,
    installmentTotal: tx.installmentTotal ?? null,
    invoiceMonth: tx.invoiceMonth ?? null,
    attachmentName: tx.attachmentName ?? null,
    attachmentDataUrl: tx.attachmentDataUrl ?? null,
    createdAt: tx.createdAt.toISOString(),
    account: tx.account ?? null,
    destinationAccount: tx.destinationAccount ?? null,
    category: tx.category ?? null,
    goal: tx.goal ?? null,
  };
}

export { serializeTransaction };

export async function registerTransactionRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/transactions",
    { preHandler: [app.authenticate] },
    async (request) => {
      const query = request.query as {
        month?: string;
        type?: string;
        accountId?: string;
        categoryId?: string;
        status?: string;
        search?: string;
      };

      const where: Record<string, unknown> = {
        userId: request.user.sub,
      };

      if (query.month) {
        const { start, end } = getMonthBounds(query.month);
        where.date = { gte: start, lt: end };
      }
      if (query.type) where.type = query.type;
      if (query.accountId) where.accountId = query.accountId;
      if (query.categoryId) where.categoryId = query.categoryId;
      if (query.status) where.status = query.status;
      if (query.search) {
        where.title = { contains: query.search };
      }

      const txs = await app.prisma.transaction.findMany({
        where,
        include: TRANSACTION_INCLUDE,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      });

      return txs.map(serializeTransaction);
    }
  );

  app.get(
    "/api/v1/transactions/export",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { format = "csv" } = request.query as { format?: string };
      const txs = await app.prisma.transaction.findMany({
        where: { userId: request.user.sub },
        include: TRANSACTION_INCLUDE,
        orderBy: [{ date: "desc" }],
      });
      const serialized = txs.map(serializeTransaction);

      if (format === "json") {
        return reply
          .header("Content-Type", "application/json")
          .send({ exportedAt: new Date().toISOString(), transactions: serialized });
      }

      const csv = exportTransactionsToCsv(serialized as never);
      return reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .header("Content-Disposition", 'attachment; filename="finflow-lancamentos.csv"')
        .send(csv);
    }
  );

  app.post(
    "/api/v1/transactions/import",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const parsed = importTransactionsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos",
        });
      }

      const account = await app.prisma.account.findFirst({
        where: { id: parsed.data.accountId, userId: request.user.sub },
      });
      if (!account) {
        return reply.status(404).send({ error: "NotFound", message: "Conta não encontrada" });
      }

      const existingTxs = await app.prisma.transaction.findMany({
        where: { userId: request.user.sub, accountId: account.id },
        select: { date: true, title: true, amountCents: true },
      });
      const existingKeys = new Set(
        existingTxs.map(
          (t) => `${t.date.toISOString().slice(0, 10)}|${t.title.toLowerCase()}|${t.amountCents}`
        )
      );

      let imported = 0;
      let skipped = 0;

      for (const row of parsed.data.rows) {
        const key = `${row.date}|${row.title.toLowerCase()}|${row.amountCents}`;
        if (existingKeys.has(key)) {
          skipped += 1;
          continue;
        }
        existingKeys.add(key);

        const dt = parseDateInput(row.date);
        const invoiceMonth =
          account.type === "CREDIT_CARD"
            ? computeInvoiceMonth(dt, account.closingDay ?? 10)
            : null;

        await app.prisma.transaction.create({
          data: {
            userId: request.user.sub,
            accountId: account.id,
            title: row.title,
            type: row.type,
            amountCents: row.amountCents,
            date: dt,
            status: "PAID",
            invoiceMonth,
            tags: JSON.stringify(["importado"]),
          },
        });
        imported += 1;
      }

      return reply.status(201).send({ imported, skipped });
    }
  );

  app.post(
    "/api/v1/transactions",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const parsed = createTransactionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos",
        });
      }

      const account = await app.prisma.account.findFirst({
        where: { id: parsed.data.accountId, userId: request.user.sub },
      });
      if (!account) {
        return reply.status(404).send({ error: "NotFound", message: "Conta não encontrada" });
      }

      if (parsed.data.destinationAccountId) {
        const dest = await app.prisma.account.findFirst({
          where: { id: parsed.data.destinationAccountId, userId: request.user.sub },
        });
        if (!dest) {
          return reply
            .status(404)
            .send({ error: "NotFound", message: "Conta de destino não encontrada" });
        }
      }

      if (parsed.data.goalId) {
        const goal = await app.prisma.goal.findFirst({
          where: { id: parsed.data.goalId, userId: request.user.sub },
        });
        if (!goal) {
          return reply.status(404).send({ error: "NotFound", message: "Meta não encontrada" });
        }
      }

      const installments = parsed.data.installments ?? 1;
      const baseDate = parseDateInput(parsed.data.date);

      let resolvedCategoryId = parsed.data.categoryId ?? null;
      let resolvedTags = parsed.data.tags ?? [];
      if (!resolvedCategoryId && parsed.data.type !== "TRANSFER") {
        const activeRules = await app.prisma.autoRule.findMany({
          where: { userId: request.user.sub, isActive: true },
        });
        const match = applyAutoRules(
          parsed.data.title,
          activeRules.map((r) => ({
            matchType: r.matchType as RuleMatchType,
            pattern: r.pattern,
            categoryId: r.categoryId,
            applyTags: JSON.parse(r.applyTags) as string[],
            isActive: r.isActive,
            priority: r.priority,
          }))
        );
        if (match.categoryId) {
          resolvedCategoryId = match.categoryId;
          resolvedTags = Array.from(new Set([...resolvedTags, ...match.tags]));
        }
      }

      if (installments > 1 && parsed.data.type !== "TRANSFER") {
        const parts = splitInstallmentsCents(parsed.data.amountCents, installments);
        const groupId = crypto.randomUUID();
        const createdList = await app.prisma.$transaction(async (tx) => {
          const items = [];
          for (let idx = 0; idx < parts.length; idx++) {
            const partCents = parts[idx]!;
            const dt = shiftDateKeepingDay(baseDate, idx);
            const invoiceMonth =
              account.type === "CREDIT_CARD"
                ? computeInvoiceMonth(dt, account.closingDay ?? 10)
                : null;

            const item = await tx.transaction.create({
              data: {
                userId: request.user.sub,
                accountId: parsed.data.accountId,
                categoryId: resolvedCategoryId,
                goalId: parsed.data.goalId ?? null,
                title: `${parsed.data.title} (${idx + 1}/${installments})`,
                type: parsed.data.type,
                amountCents: partCents,
                date: dt,
                status: idx === 0 ? parsed.data.status : "PENDING",
                notes: parsed.data.notes ?? null,
                tags: JSON.stringify(resolvedTags),
                installmentGroupId: groupId,
                installmentNumber: idx + 1,
                installmentTotal: installments,
                invoiceMonth,
                attachmentName: idx === 0 ? (parsed.data.attachmentName ?? null) : null,
                attachmentDataUrl: idx === 0 ? (parsed.data.attachmentDataUrl ?? null) : null,
              },
              include: TRANSACTION_INCLUDE,
            });
            items.push(item);
          }

          if (parsed.data.goalId) {
            await applyGoalDeltas(
              tx,
              request.user.sub,
              new Map([[parsed.data.goalId, parsed.data.amountCents]])
            );
          }

          return items;
        });

        return reply.status(201).send(serializeTransaction(createdList[0]!));
      }

      const invoiceMonth =
        account.type === "CREDIT_CARD" && parsed.data.type !== "TRANSFER"
          ? computeInvoiceMonth(baseDate, account.closingDay ?? 10)
          : null;

      const created = await app.prisma.$transaction(async (tx) => {
        const item = await tx.transaction.create({
          data: {
            userId: request.user.sub,
            accountId: parsed.data.accountId,
            destinationAccountId: parsed.data.destinationAccountId ?? null,
            categoryId: resolvedCategoryId,
            goalId: parsed.data.goalId ?? null,
            title: parsed.data.title,
            type: parsed.data.type,
            amountCents: parsed.data.amountCents,
            date: baseDate,
            status: parsed.data.status,
            notes: parsed.data.notes ?? null,
            tags: JSON.stringify(resolvedTags),
            invoiceMonth,
            attachmentName: parsed.data.attachmentName ?? null,
            attachmentDataUrl: parsed.data.attachmentDataUrl ?? null,
          },
          include: TRANSACTION_INCLUDE,
        });

        if (parsed.data.goalId) {
          await applyGoalDeltas(
            tx,
            request.user.sub,
            new Map([[parsed.data.goalId, parsed.data.amountCents]])
          );
        }

        return item;
      });

      return reply.status(201).send(serializeTransaction(created));
    }
  );

  app.patch(
    "/api/v1/transactions/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = updateTransactionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos",
        });
      }

      const existing = await app.prisma.transaction.findFirst({
        where: { id, userId: request.user.sub },
      });
      if (!existing) {
        return reply.status(404).send({ error: "NotFound", message: "Lançamento não encontrado" });
      }

      const targetAccountId = parsed.data.accountId ?? existing.accountId;
      const targetAccount = await app.prisma.account.findFirst({
        where: { id: targetAccountId, userId: request.user.sub },
      });
      if (!targetAccount) {
        return reply.status(404).send({ error: "NotFound", message: "Conta não encontrada" });
      }

      if (parsed.data.destinationAccountId) {
        const dest = await app.prisma.account.findFirst({
          where: { id: parsed.data.destinationAccountId, userId: request.user.sub },
        });
        if (!dest) {
          return reply
            .status(404)
            .send({ error: "NotFound", message: "Conta de destino não encontrada" });
        }
      }

      if (parsed.data.goalId) {
        const goal = await app.prisma.goal.findFirst({
          where: { id: parsed.data.goalId, userId: request.user.sub },
        });
        if (!goal) {
          return reply.status(404).send({ error: "NotFound", message: "Meta não encontrada" });
        }
      }

      const scope: InstallmentScope = parsed.data.scope ?? "SINGLE";
      const isBatchInstallment =
        Boolean(existing.installmentGroupId) &&
        (scope === "THIS_AND_FUTURE" || scope === "ALL");

      if (isBatchInstallment && existing.installmentGroupId) {
        const targets = await app.prisma.transaction.findMany({
          where: {
            userId: request.user.sub,
            installmentGroupId: existing.installmentGroupId,
            ...(scope === "THIS_AND_FUTURE" && existing.installmentNumber != null
              ? { installmentNumber: { gte: existing.installmentNumber } }
              : {}),
          },
          orderBy: { installmentNumber: "asc" },
        });

        const baseTitle =
          parsed.data.title !== undefined ? resolveBaseTitle(parsed.data.title) : null;
        const parsedNewDate =
          parsed.data.date !== undefined ? parseDateInput(parsed.data.date) : null;
        const monthDelta = parsedNewDate
          ? (parsedNewDate.getUTCFullYear() - existing.date.getUTCFullYear()) * 12 +
            (parsedNewDate.getUTCMonth() - existing.date.getUTCMonth())
          : 0;
        const explicitDay = parsedNewDate ? parsedNewDate.getUTCDate() : undefined;

        const updatedMain = await app.prisma.$transaction(async (tx) => {
          const goalDeltas = new Map<string, number>();
          let mainResult = null;

          for (const item of targets) {
            const nextDate = parsedNewDate
              ? shiftDateKeepingDay(item.date, monthDelta, explicitDay)
              : item.date;
            const nextType = parsed.data.type ?? item.type;
            const nextAmount = parsed.data.amountCents ?? item.amountCents;
            const nextGoalId =
              parsed.data.goalId !== undefined ? parsed.data.goalId : item.goalId;

            if (item.goalId) {
              goalDeltas.set(item.goalId, (goalDeltas.get(item.goalId) ?? 0) - item.amountCents);
            }
            if (nextGoalId) {
              goalDeltas.set(nextGoalId, (goalDeltas.get(nextGoalId) ?? 0) + nextAmount);
            }

            const nextTitle =
              baseTitle !== null
                ? `${baseTitle} (${item.installmentNumber ?? 1}/${item.installmentTotal ?? targets.length})`
                : item.title;

            const nextInvoiceMonth =
              targetAccount.type === "CREDIT_CARD" && nextType !== "TRANSFER"
                ? computeInvoiceMonth(nextDate, targetAccount.closingDay ?? 10)
                : null;

            const upd = await tx.transaction.update({
              where: { id: item.id },
              data: {
                ...(parsed.data.accountId !== undefined && { accountId: parsed.data.accountId }),
                ...(parsed.data.categoryId !== undefined && {
                  categoryId: parsed.data.categoryId,
                }),
                ...(parsed.data.goalId !== undefined && { goalId: parsed.data.goalId }),
                ...(baseTitle !== null && { title: nextTitle }),
                ...(parsed.data.type !== undefined && { type: parsed.data.type }),
                ...(parsed.data.amountCents !== undefined && {
                  amountCents: parsed.data.amountCents,
                }),
                ...(parsedNewDate !== null && { date: nextDate }),
                ...(parsed.data.status !== undefined && { status: parsed.data.status }),
                ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
                ...(parsed.data.tags !== undefined && { tags: JSON.stringify(parsed.data.tags) }),
                invoiceMonth: nextInvoiceMonth,
              },
              include: TRANSACTION_INCLUDE,
            });
            if (item.id === existing.id) {
              mainResult = upd;
            }
          }

          await applyGoalDeltas(tx, request.user.sub, goalDeltas);
          return mainResult ?? targets[0]!;
        });

        return reply.send(serializeTransaction(updatedMain));
      }

      const nextDate = parsed.data.date !== undefined ? parseDateInput(parsed.data.date) : existing.date;
      const nextType = parsed.data.type ?? existing.type;
      const nextAmount = parsed.data.amountCents ?? existing.amountCents;
      const nextGoalId = parsed.data.goalId !== undefined ? parsed.data.goalId : existing.goalId;
      const nextInvoiceMonth =
        targetAccount.type === "CREDIT_CARD" && nextType !== "TRANSFER"
          ? computeInvoiceMonth(nextDate, targetAccount.closingDay ?? 10)
          : null;

      const updated = await app.prisma.$transaction(async (tx) => {
        const goalDeltas = new Map<string, number>();
        if (existing.goalId) {
          goalDeltas.set(existing.goalId, (goalDeltas.get(existing.goalId) ?? 0) - existing.amountCents);
        }
        if (nextGoalId) {
          goalDeltas.set(nextGoalId, (goalDeltas.get(nextGoalId) ?? 0) + nextAmount);
        }

        const item = await tx.transaction.update({
          where: { id },
          data: {
            ...(parsed.data.accountId !== undefined && { accountId: parsed.data.accountId }),
            ...(parsed.data.destinationAccountId !== undefined && {
              destinationAccountId: parsed.data.destinationAccountId,
            }),
            ...(parsed.data.categoryId !== undefined && { categoryId: parsed.data.categoryId }),
            ...(parsed.data.goalId !== undefined && { goalId: parsed.data.goalId }),
            ...(parsed.data.title !== undefined && { title: parsed.data.title }),
            ...(parsed.data.type !== undefined && { type: parsed.data.type }),
            ...(parsed.data.amountCents !== undefined && { amountCents: parsed.data.amountCents }),
            ...(parsed.data.date !== undefined && { date: nextDate }),
            ...(parsed.data.status !== undefined && { status: parsed.data.status }),
            ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
            ...(parsed.data.tags !== undefined && { tags: JSON.stringify(parsed.data.tags) }),
            invoiceMonth: nextInvoiceMonth,
          },
          include: TRANSACTION_INCLUDE,
        });

        await applyGoalDeltas(tx, request.user.sub, goalDeltas);
        return item;
      });

      return reply.send(serializeTransaction(updated));
    }
  );

  app.patch(
    "/api/v1/transactions/:id/toggle-status",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const existing = await app.prisma.transaction.findFirst({
        where: { id, userId: request.user.sub },
      });
      if (!existing) {
        return reply.status(404).send({ error: "NotFound", message: "Lançamento não encontrado" });
      }

      const nextStatus = existing.status === "PAID" ? "PENDING" : "PAID";
      const updated = await app.prisma.transaction.update({
        where: { id },
        data: { status: nextStatus },
        include: TRANSACTION_INCLUDE,
      });

      return reply.send(serializeTransaction(updated));
    }
  );

  app.delete(
    "/api/v1/transactions/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const query = request.query as { scope?: string };
      const scope: InstallmentScope = INSTALLMENT_SCOPES.includes(query.scope as InstallmentScope)
        ? (query.scope as InstallmentScope)
        : "SINGLE";

      const existing = await app.prisma.transaction.findFirst({
        where: { id, userId: request.user.sub },
      });
      if (!existing) {
        return reply.status(404).send({ error: "NotFound", message: "Lançamento não encontrado" });
      }

      const targets =
        existing.installmentGroupId && (scope === "THIS_AND_FUTURE" || scope === "ALL")
          ? await app.prisma.transaction.findMany({
              where: {
                userId: request.user.sub,
                installmentGroupId: existing.installmentGroupId,
                ...(scope === "THIS_AND_FUTURE" && existing.installmentNumber != null
                  ? { installmentNumber: { gte: existing.installmentNumber } }
                  : {}),
              },
            })
          : [existing];

      await app.prisma.$transaction(async (tx) => {
        const goalDeltas = new Map<string, number>();
        for (const item of targets) {
          if (item.goalId) {
            goalDeltas.set(item.goalId, (goalDeltas.get(item.goalId) ?? 0) - item.amountCents);
          }
        }
        await applyGoalDeltas(tx, request.user.sub, goalDeltas);
        await tx.transaction.deleteMany({
          where: { id: { in: targets.map((t) => t.id) }, userId: request.user.sub },
        });
      });

      return reply.status(204).send();
    }
  );
}
