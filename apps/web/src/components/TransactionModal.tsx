import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  formatCurrency,
  parseCurrencyToCents,
  splitInstallmentsCents,
  type AccountDTO,
  type CategoryDTO,
  type GoalDTO,
  type InstallmentScope,
  type TransactionDTO,
  type TransactionStatus,
  type TransactionType,
} from "@finflow/shared";
import { api } from "../lib/api";

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  accounts: AccountDTO[];
  categories: CategoryDTO[];
  goals?: GoalDTO[];
  defaultAccountId?: string | null;
  editing?: TransactionDTO | null;
}

export function TransactionModal({
  open,
  onClose,
  onSaved,
  accounts,
  categories,
  goals = [],
  defaultAccountId = null,
  editing,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>("EXPENSE");
  const [title, setTitle] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [accountId, setAccountId] = useState("");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [goalId, setGoalId] = useState("");
  const [goalAutoCleared, setGoalAutoCleared] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<TransactionStatus>("PAID");
  const [notes, setNotes] = useState("");
  const [installments, setInstallments] = useState(1);
  const [installmentScope, setInstallmentScope] = useState<InstallmentScope>("SINGLE");
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setGoalAutoCleared(false);
    if (editing) {
      setType(editing.type);
      setTitle(editing.title);
      setAmountInput((editing.amountCents / 100).toFixed(2).replace(".", ","));
      setAccountId(editing.accountId);
      setDestinationAccountId(editing.destinationAccountId ?? "");
      setCategoryId(editing.categoryId ?? "");
      setGoalId(editing.goalId ?? "");
      setDate(editing.date.slice(0, 10));
      setStatus(editing.status);
      setNotes(editing.notes ?? "");
      setInstallments(1);
      setInstallmentScope("SINGLE");
      setAttachmentName(editing.attachmentName ?? null);
      setAttachmentDataUrl(editing.attachmentDataUrl ?? null);
    } else {
      const initialAccId = defaultAccountId || accounts[0]?.id || "";
      setType("EXPENSE");
      setTitle("");
      setAmountInput("");
      setAccountId(initialAccId);
      setDestinationAccountId(accounts.find((a) => a.id !== initialAccId)?.id ?? "");
      setCategoryId("");
      setGoalId("");
      setDate(new Date().toISOString().slice(0, 10));
      setStatus("PAID");
      setNotes("");
      setInstallments(1);
      setInstallmentScope("SINGLE");
      setAttachmentName(null);
      setAttachmentDataUrl(null);
    }
    // Only reset form when opening or switching item/default account
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, defaultAccountId]);

  useEffect(() => {
    if (!open || editing || accounts.length === 0) return;
    if (!accountId) {
      setAccountId(defaultAccountId || accounts[0]!.id);
    }
    if (!destinationAccountId) {
      const src = accountId || defaultAccountId || accounts[0]!.id;
      const other = accounts.find((a) => a.id !== src);
      if (other) setDestinationAccountId(other.id);
    }
  }, [open, editing, accounts, accountId, destinationAccountId, defaultAccountId]);

  // Auto-suggest linked goal when transferring into a Savings/Goal account
  useEffect(() => {
    if (!open || editing || type !== "TRANSFER" || !destinationAccountId || goalAutoCleared) return;
    const matchedGoal = goals.find((g) => g.linkedAccountId === destinationAccountId);
    if (matchedGoal && !goalId) {
      setGoalId(matchedGoal.id);
    }
  }, [open, editing, type, destinationAccountId, goals, goalId, goalAutoCleared]);

  if (!open) return null;

  const filteredCategories = categories.filter((c) =>
    type === "INCOME" ? c.type === "INCOME" : c.type === "EXPENSE"
  );

  const parsedAmountCents = parseCurrencyToCents(amountInput);
  const perInstallmentCents =
    !editing && type !== "TRANSFER" && installments > 1 && parsedAmountCents > 0
      ? (splitInstallmentsCents(parsedAmountCents, installments)[0] ?? 0)
      : 0;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    setCategoryId("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!accountId) {
      setError("Selecione ou cadastre uma conta antes de criar um lançamento.");
      return;
    }
    if (type === "TRANSFER" && (!destinationAccountId || destinationAccountId === accountId)) {
      setError("Selecione uma conta de destino diferente da origem.");
      return;
    }
    const amountCents = parseCurrencyToCents(amountInput);
    if (amountCents <= 0) {
      setError("Informe um valor maior que zero.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        accountId,
        destinationAccountId: type === "TRANSFER" ? destinationAccountId || null : null,
        categoryId: type === "TRANSFER" ? null : categoryId || null,
        goalId: goalId || null,
        title: title.trim(),
        type,
        amountCents,
        date,
        status,
        notes: notes.trim() || null,
        ...(!editing && type !== "TRANSFER" ? { installments } : {}),
        ...(editing?.installmentGroupId ? { scope: installmentScope } : {}),
        attachmentName,
        attachmentDataUrl,
      };

      if (editing) {
        await api.transactions.update(editing.id, payload);
      } else {
        await api.transactions.create(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar lançamento");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-label={editing ? "Editar Lançamento" : "Novo Lançamento"}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {editing ? "Editar Lançamento" : "Novo Lançamento"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
            {(
              [
                { value: "EXPENSE", label: "Despesa" },
                { value: "INCOME", label: "Receita" },
                { value: "TRANSFER", label: "Transferência" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleTypeChange(opt.value)}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  type === opt.value
                    ? opt.value === "INCOME"
                      ? "bg-emerald-500 text-zinc-950"
                      : opt.value === "EXPENSE"
                        ? "bg-rose-500 text-white"
                        : "bg-sky-500 text-zinc-950"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Descrição</label>
              <input
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Supermercado, Salário..."
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                {installments > 1 && !editing ? "Valor Total (R$)" : "Valor (R$)"}
              </label>
              <input
                required
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2.5 text-sm tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                {type === "TRANSFER" ? "Conta de Origem" : "Conta"}
              </label>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            {type === "TRANSFER" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Conta de Destino
                </label>
                <select
                  required
                  value={destinationAccountId}
                  onChange={(e) => {
                    setDestinationAccountId(e.target.value);
                    setGoalAutoCleared(false);
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">Selecione...</option>
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">Categoria</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">Sem categoria</option>
                  {filteredCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {goals.length > 0 && (
            <div>
              <label
                htmlFor="tx-goal-select"
                className="mb-1 block text-xs font-medium text-zinc-400"
              >
                Vincular como Aporte em Meta / Reserva (opcional)
              </label>
              <select
                id="tx-goal-select"
                value={goalId}
                onChange={(e) => {
                  const val = e.target.value;
                  setGoalId(val);
                  if (!val) setGoalAutoCleared(true);
                }}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="">Não vincular a nenhuma meta</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.percent}% — {formatCurrency(g.currentAmountCents)} /{" "}
                    {formatCurrency(g.targetAmountCents)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Data</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="PAID">Pago / Recebido</option>
                <option value="PENDING">Pendente</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Observações</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opcional..."
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
            </div>

            {!editing && type !== "TRANSFER" && (
              <div>
                <label
                  htmlFor="tx-installments"
                  className="mb-1 block text-xs font-medium text-zinc-400"
                >
                  Parcelas (1 a 60)
                </label>
                <input
                  id="tx-installments"
                  type="number"
                  min={1}
                  max={60}
                  value={installments}
                  onChange={(e) =>
                    setInstallments(Math.max(1, Math.min(60, Number(e.target.value) || 1)))
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
                {installments > 1 && perInstallmentCents > 0 && (
                  <p className="mt-1 text-[11px] text-emerald-400">
                    {installments}x de ~{formatCurrency(perInstallmentCents)}
                  </p>
                )}
              </div>
            )}
          </div>

          {editing?.installmentGroupId && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3">
              <p className="mb-2 text-xs font-semibold text-sky-400">
                Lançamento parcelado ({editing.installmentNumber}/{editing.installmentTotal}) —
                aplicar alterações em:
              </p>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(
                  [
                    { value: "SINGLE", label: "Só esta parcela" },
                    { value: "THIS_AND_FUTURE", label: "Esta e próximas" },
                    { value: "ALL", label: "Todas as parcelas" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setInstallmentScope(opt.value)}
                    className={`rounded-lg px-2 py-1.5 font-semibold transition ${
                      installmentScope === opt.value
                        ? "bg-sky-500 text-zinc-950"
                        : "border border-zinc-300 text-zinc-500 dark:border-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              Comprovante (opcional)
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setAttachmentName(file.name);
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === "string") setAttachmentDataUrl(reader.result);
                };
                reader.readAsDataURL(file);
              }}
              className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-zinc-200"
            />
            {attachmentName && (
              <p className="mt-1 text-[11px] text-emerald-400">Anexo: {attachmentName}</p>
            )}
          </div>

          {error && (
            <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-400">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-medium dark:border-zinc-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? "Salvando..." : editing ? "Salvar Alterações" : "Criar Lançamento"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
