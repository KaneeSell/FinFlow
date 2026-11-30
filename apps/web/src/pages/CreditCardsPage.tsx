import { useState } from "react";
import { CheckCircle2, CreditCard, Edit2, Info, Plus, X } from "lucide-react";
import {
  parseCurrencyToCents,
  type AccountDTO,
  type CreditCardInvoiceDTO,
} from "@finflow/shared";
import { MoneyText } from "../components/MoneyText";
import { api } from "../lib/api";

const CARD_COLORS = [
  "#8b5cf6",
  "#10b981",
  "#3b82f6",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#0f172a",
];

interface CreditCardsPageProps {
  invoices: CreditCardInvoiceDTO[];
  accounts: AccountDTO[];
  month: string;
  onMonthChange: (m: string) => void;
  privacyMode: boolean;
  onNewCardTransaction?: (accountId: string) => void;
  onRefresh: () => void;
}

export function CreditCardsPage({
  invoices,
  accounts,
  month,
  onMonthChange,
  privacyMode,
  onNewCardTransaction,
  onRefresh,
}: CreditCardsPageProps) {
  const payingAccounts = accounts.filter(
    (a) => a.type !== "CREDIT_CARD" && a.type !== "MEAL_VOUCHER" && !a.isArchived
  );
  const [sourceAccountId, setSourceAccountId] = useState(payingAccounts[0]?.id ?? "");
  const [payingId, setPayingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Create / Edit Card Modal State
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardName, setCardName] = useState("");
  const [cardLimitInput, setCardLimitInput] = useState("5000,00");
  const [cardClosingDay, setCardClosingDay] = useState("10");
  const [cardDueDay, setCardDueDay] = useState("17");
  const [cardColor, setCardColor] = useState("#8b5cf6");
  const [cardSaving, setCardSaving] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const openCreateCard = () => {
    setEditingCardId(null);
    setCardName("");
    setCardLimitInput("5000,00");
    setCardClosingDay("10");
    setCardDueDay("17");
    setCardColor("#8b5cf6");
    setCardError(null);
    setCardModalOpen(true);
  };

  const openEditCard = (inv: CreditCardInvoiceDTO) => {
    setEditingCardId(inv.accountId);
    setCardName(inv.accountName);
    setCardLimitInput((inv.creditLimitCents / 100).toFixed(2).replace(".", ","));
    setCardClosingDay(String(inv.closingDay));
    setCardDueDay(String(inv.dueDay));
    setCardColor(inv.color || "#8b5cf6");
    setCardError(null);
    setCardModalOpen(true);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardName.trim()) {
      setCardError("Informe o nome do cartão.");
      return;
    }
    const creditLimitCents = parseCurrencyToCents(cardLimitInput);
    const closingDay = Math.max(1, Math.min(31, Number(cardClosingDay) || 10));
    const dueDay = Math.max(1, Math.min(31, Number(cardDueDay) || 17));

    setCardSaving(true);
    setCardError(null);
    try {
      if (editingCardId) {
        await api.accounts.update(editingCardId, {
          name: cardName.trim(),
          type: "CREDIT_CARD",
          creditLimitCents,
          closingDay,
          dueDay,
          color: cardColor,
        });
      } else {
        await api.accounts.create({
          name: cardName.trim(),
          type: "CREDIT_CARD",
          initialBalanceCents: 0,
          creditLimitCents,
          closingDay,
          dueDay,
          color: cardColor,
          icon: "credit-card",
        });
      }
      setCardModalOpen(false);
      onRefresh();
    } catch (err) {
      setCardError(err instanceof Error ? err.message : "Erro ao salvar cartão.");
    } finally {
      setCardSaving(false);
    }
  };

  const handlePayInvoice = async (cardAccountId: string) => {
    const sourceId = sourceAccountId || payingAccounts[0]?.id;
    if (!sourceId) return;
    setPayingId(cardAccountId);
    setMessage(null);
    try {
      const res = await api.creditCards.payInvoice(cardAccountId, {
        month,
        sourceAccountId: sourceId,
      });
      setMessage(`Fatura paga: R$ ${(res.paidCents / 100).toFixed(2).replace(".", ",")}`);
      onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Erro ao pagar fatura");
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cartões & Faturas</h1>
          <p className="text-xs text-zinc-500">Limite disponível, fechamento e parcelamentos</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {payingAccounts.length > 0 && (
            <select
              value={sourceAccountId || payingAccounts[0]?.id}
              onChange={(e) => setSourceAccountId(e.target.value)}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
              aria-label="Conta pagadora"
            >
              {payingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  Pagar com: {acc.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="month"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-zinc-800 dark:bg-zinc-900"
          />
          <button
            type="button"
            onClick={openCreateCard}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Novo Cartão
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-sky-500/20 bg-sky-500/5 px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <div>
          <strong>Como funciona:</strong> Cartões de Crédito agrupam despesas por data de fechamento
          em faturas mensais. Já cartões de benefício como <strong>Wiipo / Vale Alimentação</strong>{" "}
          devem ser cadastrados em <strong>Contas</strong> com o tipo{" "}
          <em>Vale Alimentação</em> para somarem em separado sem descontar do seu caixa mensal.
        </div>
      </div>

      {message && (
        <div className="rounded-xl bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-400">
          {message}
        </div>
      )}

      {invoices.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          <p>Nenhum cartão de crédito cadastrado ainda.</p>
          <button
            type="button"
            onClick={openCreateCard}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Cadastrar Primeiro Cartão
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((inv) => {
            const usedPercent =
              inv.creditLimitCents > 0
                ? Math.min(
                    100,
                    Math.round(
                      ((inv.creditLimitCents - inv.availableLimitCents) / inv.creditLimitCents) *
                        100
                    )
                  )
                : 0;
            const bestDay = (inv.closingDay % 31) + 1;
            const invoiceStatus =
              inv.invoiceTotalCents === 0
                ? "Sem Gastos"
                : inv.pendingTotalCents === 0
                  ? "Fatura Quitada"
                  : "Em Aberto";

            return (
              <div
                key={inv.accountId}
                className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: inv.color }}
                    >
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-semibold">{inv.accountName}</h2>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            invoiceStatus === "Fatura Quitada"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : invoiceStatus === "Em Aberto"
                                ? "bg-amber-500/15 text-amber-400"
                                : "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                          }`}
                        >
                          {invoiceStatus}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        Fecha dia {inv.closingDay} • Vence dia {inv.dueDay} • Melhor dia: {bestDay}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {onNewCardTransaction && (
                      <button
                        type="button"
                        onClick={() => onNewCardTransaction(inv.accountId)}
                        className="flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Lançar Compra
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditCard(inv)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-emerald-500 dark:hover:bg-zinc-800"
                      aria-label={`Editar cartão ${inv.accountName}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <div className="text-right">
                      <p className="text-xs text-zinc-500">Fatura {inv.month}</p>
                      <p className="text-2xl font-bold text-rose-500">
                        <MoneyText cents={inv.invoiceTotalCents} privacyMode={privacyMode} />
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span>
                      Disponível:{" "}
                      <MoneyText cents={inv.availableLimitCents} privacyMode={privacyMode} />
                    </span>
                    <span>
                      Limite: <MoneyText cents={inv.creditLimitCents} privacyMode={privacyMode} /> (
                      {usedPercent}% usado)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usedPercent >= 90
                          ? "bg-rose-500"
                          : usedPercent >= 70
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                      }`}
                      style={{ width: `${usedPercent}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                  <span className="text-xs text-zinc-500">
                    Pendente:{" "}
                    <strong className="text-amber-400">
                      <MoneyText cents={inv.pendingTotalCents} privacyMode={privacyMode} />
                    </strong>
                  </span>

                  {inv.pendingTotalCents > 0 && (
                    <button
                      type="button"
                      disabled={payingId === inv.accountId}
                      onClick={() => handlePayInvoice(inv.accountId)}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {payingId === inv.accountId ? "Pagando..." : "Pagar Fatura"}
                    </button>
                  )}
                </div>

                {inv.transactions.length > 0 && (
                  <div className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800">
                    {inv.transactions.map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between px-3 py-2 text-xs">
                        <div>
                          <span className="font-medium">{tx.title}</span>
                          <span className="ml-2 text-zinc-500">{tx.date.slice(0, 10)}</span>
                        </div>
                        <span className="font-semibold text-rose-400">
                          <MoneyText cents={tx.amountCents} privacyMode={privacyMode} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {cardModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => !cardSaving && setCardModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={editingCardId ? "Editar Cartão de Crédito" : "Novo Cartão de Crédito"}
        >
          <form
            onSubmit={handleSaveCard}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {editingCardId ? "Editar Cartão de Crédito" : "Novo Cartão de Crédito"}
              </h2>
              <button
                type="button"
                disabled={cardSaving}
                onClick={() => setCardModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label htmlFor="card-name" className="mb-1 block text-xs font-medium text-zinc-400">
                Nome do Cartão
              </label>
              <input
                id="card-name"
                required
                autoFocus
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                placeholder="Ex: Nubank Roxinho, Inter Black"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="card-limit" className="mb-1 block text-xs font-medium text-zinc-400">
                  Limite (R$)
                </label>
                <input
                  id="card-limit"
                  required
                  inputMode="decimal"
                  value={cardLimitInput}
                  onChange={(e) => setCardLimitInput(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="card-closing" className="mb-1 block text-xs font-medium text-zinc-400">
                  Fechamento
                </label>
                <input
                  id="card-closing"
                  type="number"
                  min={1}
                  max={31}
                  value={cardClosingDay}
                  onChange={(e) => setCardClosingDay(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="card-due" className="mb-1 block text-xs font-medium text-zinc-400">
                  Vencimento
                </label>
                <input
                  id="card-due"
                  type="number"
                  min={1}
                  max={31}
                  value={cardDueDay}
                  onChange={(e) => setCardDueDay(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-zinc-400">Cor</span>
              <div className="flex flex-wrap gap-2">
                {CARD_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCardColor(c)}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      cardColor === c
                        ? "scale-110 border-zinc-900 dark:border-white"
                        : "border-transparent opacity-80"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            {cardError && (
              <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-400">
                {cardError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={cardSaving}
                onClick={() => setCardModalOpen(false)}
                className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-medium dark:border-zinc-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={cardSaving}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {cardSaving ? "Salvando..." : editingCardId ? "Salvar Cartão" : "Criar Cartão"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
