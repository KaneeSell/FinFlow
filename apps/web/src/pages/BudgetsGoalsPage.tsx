import { useState } from "react";
import {
  AlertTriangle,
  Calculator,
  Calendar,
  Edit2,
  Globe,
  PiggyBank,
  Plus,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  formatCurrency,
  parseCurrencyToCents,
  type AccountDTO,
  type BudgetOverviewDTO,
  type CategoryDTO,
  type GoalDTO,
} from "@finflow/shared";
import { MoneyText } from "../components/MoneyText";
import { api } from "../lib/api";

const GOAL_COLORS = ["#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#ec4899", "#14b8a6"];

interface BudgetsGoalsPageProps {
  budgets: BudgetOverviewDTO[];
  goals: GoalDTO[];
  accounts?: AccountDTO[];
  categories?: CategoryDTO[];
  rates: { usdBrl: number; eurBrl: number; btcBrl: number } | null;
  bcb: { selicPercent: number; ipcaPercent12m: number } | null;
  holidays: Array<{ date: string; name: string }>;
  month: string;
  onMonthChange: (m: string) => void;
  privacyMode: boolean;
  onOpenCalculator?: () => void;
  onRefresh: () => void;
}

export function BudgetsGoalsPage({
  budgets,
  goals,
  accounts = [],
  categories = [],
  rates,
  bcb,
  holidays,
  month,
  onMonthChange,
  privacyMode,
  onOpenCalculator,
  onRefresh,
}: BudgetsGoalsPageProps) {
  // Goal Creation State
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDefaultContrib, setGoalDefaultContrib] = useState("100,00");
  const [goalDeadline, setGoalDeadline] = useState("");
  const [goalLinkedAccountId, setGoalLinkedAccountId] = useState("");
  const [goalAnnualYield, setGoalAnnualYield] = useState("");
  const [creating, setCreating] = useState(false);

  // Per-goal custom contribution & optional source transfer account
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [sourceAccounts, setSourceAccounts] = useState<Record<string, string>>({});

  // Goal Edit Modal State
  const [editingGoal, setEditingGoal] = useState<GoalDTO | null>(null);
  const [editName, setEditName] = useState("");
  const [editTarget, setEditTarget] = useState("");
  const [editCurrent, setEditCurrent] = useState("");
  const [editDefaultContrib, setEditDefaultContrib] = useState("100,00");
  const [editDeadline, setEditDeadline] = useState("");
  const [editLinkedAccountId, setEditLinkedAccountId] = useState("");
  const [editAnnualYield, setEditAnnualYield] = useState("");
  const [editColor, setEditColor] = useState("#10b981");
  const [editSaving, setEditSaving] = useState(false);

  // Inline Budget Limit Editor
  const expenseCategories = categories.filter((c) => c.type === "EXPENSE");
  const [budgetCategoryId, setBudgetCategoryId] = useState("");
  const [budgetLimitInput, setBudgetLimitInput] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  const reserveAccounts = accounts.filter(
    (a) => !a.isArchived && a.type !== "CREDIT_CARD" && a.type !== "MEAL_VOUCHER"
  );

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCat = budgetCategoryId || expenseCategories[0]?.id;
    if (!targetCat) return;
    const limitCents = parseCurrencyToCents(budgetLimitInput);
    setSavingBudget(true);
    try {
      await api.categories.update(targetCat, {
        budgetLimitCents: limitCents > 0 ? limitCents : null,
      });
      setBudgetLimitInput("");
      onRefresh();
    } finally {
      setSavingBudget(false);
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmountCents = parseCurrencyToCents(goalTarget);
    if (!goalName.trim() || targetAmountCents <= 0) return;
    const defaultContributionCents = parseCurrencyToCents(goalDefaultContrib || "100,00") || 10000;
    const parsedYield = Number.parseFloat(goalAnnualYield.replace(",", "."));
    const annualYieldPercent =
      Number.isFinite(parsedYield) && parsedYield > 0 ? parsedYield : null;

    setCreating(true);
    try {
      await api.goals.create({
        name: goalName.trim(),
        targetAmountCents,
        currentAmountCents: 0,
        defaultContributionCents,
        deadline: goalDeadline || null,
        linkedAccountId: goalLinkedAccountId || null,
        annualYieldPercent,
        color: "#10b981",
        icon: "target",
      });
      setGoalName("");
      setGoalTarget("");
      setGoalDefaultContrib("100,00");
      setGoalDeadline("");
      setGoalLinkedAccountId("");
      setGoalAnnualYield("");
      onRefresh();
    } finally {
      setCreating(false);
    }
  };

  const openEditGoalModal = (g: GoalDTO) => {
    setEditingGoal(g);
    setEditName(g.name);
    setEditTarget((g.targetAmountCents / 100).toFixed(2).replace(".", ","));
    setEditCurrent((g.currentAmountCents / 100).toFixed(2).replace(".", ","));
    setEditDefaultContrib(((g.defaultContributionCents ?? 10000) / 100).toFixed(2).replace(".", ","));
    setEditDeadline(g.deadline ?? "");
    setEditLinkedAccountId(g.linkedAccountId ?? "");
    setEditAnnualYield(
      g.annualYieldPercent != null ? g.annualYieldPercent.toFixed(2).replace(".", ",") : ""
    );
    setEditColor(g.color || "#10b981");
  };

  const handleSaveGoalEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoal) return;
    const targetAmountCents = parseCurrencyToCents(editTarget);
    if (!editName.trim() || targetAmountCents <= 0) return;
    const currentAmountCents = parseCurrencyToCents(editCurrent || "0");
    const defaultContributionCents = parseCurrencyToCents(editDefaultContrib || "100,00") || 10000;
    const parsedYield = Number.parseFloat(editAnnualYield.replace(",", "."));
    const annualYieldPercent =
      Number.isFinite(parsedYield) && parsedYield >= 0 ? parsedYield : null;

    setEditSaving(true);
    try {
      await api.goals.update(editingGoal.id, {
        name: editName.trim(),
        targetAmountCents,
        currentAmountCents,
        defaultContributionCents,
        deadline: editDeadline || null,
        linkedAccountId: editLinkedAccountId || null,
        annualYieldPercent,
        color: editColor,
      });
      setEditingGoal(null);
      onRefresh();
    } finally {
      setEditSaving(false);
    }
  };

  const handleContribute = async (goal: GoalDTO, amountCents: number) => {
    if (amountCents <= 0) return;
    const srcId = goal.linkedAccountId ? sourceAccounts[goal.id] || null : null;
    await api.goals.contribute(goal.id, {
      amountCents,
      ...(srcId ? { sourceAccountId: srcId } : {}),
    });
    setCustomAmounts((prev) => ({ ...prev, [goal.id]: "" }));
    onRefresh();
  };

  const handleDeleteGoal = async (goalId: string) => {
    await api.goals.remove(goalId);
    onRefresh();
  };

  const selicPreset = bcb?.selicPercent ? Math.max(0, bcb.selicPercent - 0.1).toFixed(2) : "11.15";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Orçamentos, Metas & Mercado</h1>
          <p className="text-xs text-zinc-500">
            Envelopes por categoria, reservas com rendimento e indicadores do Brasil
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onOpenCalculator && (
            <button
              type="button"
              onClick={onOpenCalculator}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20"
            >
              <Calculator className="h-3.5 w-3.5" />
              Calculadora Financeira
            </button>
          )}
          <input
            type="month"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-zinc-800 dark:bg-zinc-900"
          />
        </div>
      </div>

      {/* Market Indicators */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Globe className="h-4 w-4 text-sky-400" />
            Câmbio & Cripto (AwesomeAPI)
          </div>
          <div className="mt-2 space-y-1 text-sm tabular-nums">
            <p>USD: R$ {rates?.usdBrl.toFixed(2) ?? "--"}</p>
            <p>EUR: R$ {rates?.eurBrl.toFixed(2) ?? "--"}</p>
            <p>BTC: R$ {rates ? Math.round(rates.btcBrl).toLocaleString("pt-BR") : "--"}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            Banco Central (SGS)
          </div>
          <div className="mt-2 space-y-1 text-sm tabular-nums">
            <p>Taxa Selic: {bcb?.selicPercent ?? "--"}% a.a.</p>
            <p>IPCA (12m): {bcb?.ipcaPercent12m ?? "--"}%</p>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Calendar className="h-4 w-4 text-amber-400" />
            Feriados Nacionais (BrasilAPI)
          </div>
          <div className="mt-2 space-y-1 text-xs text-zinc-400">
            {holidays.slice(0, 3).map((h) => (
              <p key={h.date}>
                {h.date} — {h.name}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* Budgets */}
      <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Orçamentos por Categoria</h2>
        </div>

        {expenseCategories.length > 0 && (
          <form onSubmit={handleSaveBudget} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              aria-label="Categoria para orçamento"
              value={budgetCategoryId || expenseCategories[0]?.id}
              onChange={(e) => setBudgetCategoryId(e.target.value)}
              className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs outline-none dark:border-zinc-700 dark:bg-zinc-900"
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              inputMode="decimal"
              value={budgetLimitInput}
              onChange={(e) => setBudgetLimitInput(e.target.value)}
              placeholder="Limite mensal (R$, 0 remove)"
              className="rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-xs tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
            />
            <button
              type="submit"
              disabled={savingBudget}
              className="rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {savingBudget ? "Salvando..." : "Definir / Atualizar Limite"}
            </button>
          </form>
        )}

        {budgets.length === 0 ? (
          <p className="py-3 text-xs text-zinc-500">
            Defina acima um teto mensal por categoria de despesa para acompanhar alertas em tempo
            real.
          </p>
        ) : (
          <div className="space-y-4">
            {budgets.map((b) => (
              <div key={b.categoryId} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                    {b.categoryName}
                    {b.alertLevel !== "ok" && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          b.alertLevel === "exceeded"
                            ? "bg-rose-500/20 text-rose-400"
                            : "bg-amber-500/20 text-amber-400"
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {b.alertLevel === "exceeded" ? "Estourado" : "Atenção (80%+)"}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-2 text-zinc-400">
                    <span>
                      <MoneyText cents={b.spentCents} privacyMode={privacyMode} /> /{" "}
                      <MoneyText cents={b.budgetLimitCents} privacyMode={privacyMode} /> ({b.percent}
                      %)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetCategoryId(b.categoryId);
                        setBudgetLimitInput((b.budgetLimitCents / 100).toFixed(2).replace(".", ","));
                      }}
                      aria-label={`Editar orçamento ${b.categoryName}`}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-emerald-400 dark:hover:bg-zinc-800"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      b.alertLevel === "exceeded"
                        ? "bg-rose-500"
                        : b.alertLevel === "warning"
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.min(100, b.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Goals */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">Metas Financeiras & Poupança</h2>

        <form
          onSubmit={handleCreateGoal}
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              required
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              placeholder="Nome da meta (ex: Reserva)"
              className="rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
            />
            <input
              required
              inputMode="decimal"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              placeholder="Objetivo (R$)"
              className="rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
            />
            <input
              inputMode="decimal"
              value={goalDefaultContrib}
              onChange={(e) => setGoalDefaultContrib(e.target.value)}
              placeholder="Aporte padrão (R$ 100,00)"
              className="rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
            />
            <input
              type="date"
              value={goalDeadline}
              onChange={(e) => setGoalDeadline(e.target.value)}
              className="rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none dark:border-zinc-700"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              aria-label="Conta poupança vinculada à meta"
              value={goalLinkedAccountId}
              onChange={(e) => {
                setGoalLinkedAccountId(e.target.value);
                const acc = reserveAccounts.find((a) => a.id === e.target.value);
                if (acc?.annualYieldPercent && !goalAnnualYield) {
                  setGoalAnnualYield(acc.annualYieldPercent.toFixed(2).replace(".", ","));
                }
              }}
              className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs outline-none dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">Sem conta de reserva vinculada</option>
              {reserveAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  Vincular a: {a.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                inputMode="decimal"
                value={goalAnnualYield}
                onChange={(e) => setGoalAnnualYield(e.target.value)}
                placeholder="Rendimento % a.a. (opcional)"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-xs tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
              <button
                type="button"
                onClick={() => setGoalAnnualYield("6,17")}
                className="shrink-0 rounded-lg border border-zinc-300 px-2 py-1.5 text-[10px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Poupança
              </button>
              <button
                type="button"
                onClick={() => setGoalAnnualYield(selicPreset.replace(".", ","))}
                className="shrink-0 rounded-lg border border-zinc-300 px-2 py-1.5 text-[10px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                100% CDI
              </button>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Criar Meta
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {goals.map((g) => {
            const defaultCents = g.defaultContributionCents ?? 10000;
            const customVal = customAmounts[g.id] ?? "";
            const customCents = parseCurrencyToCents(customVal);

            return (
              <div
                key={g.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <Target className="h-5 w-5" style={{ color: g.color || "#10b981" }} />
                    <div>
                      <h3 className="font-semibold">{g.name}</h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                        {g.deadline && <span>Prazo: {g.deadline}</span>}
                        {g.linkedAccountName && (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <PiggyBank className="h-3 w-3" />
                            {g.linkedAccountName}
                          </span>
                        )}
                        {g.annualYieldPercent != null && g.annualYieldPercent > 0 && (
                          <span className="text-sky-400">
                            • {g.annualYieldPercent.toFixed(2).replace(".", ",")}% a.a.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditGoalModal(g)}
                      className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-emerald-400 dark:hover:bg-zinc-800"
                      aria-label={`Editar meta ${g.name}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGoal(g.id)}
                      className="rounded-lg p-1 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label="Excluir meta"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span>
                      <MoneyText cents={g.currentAmountCents} privacyMode={privacyMode} /> de{" "}
                      <MoneyText cents={g.targetAmountCents} privacyMode={privacyMode} />
                    </span>
                    <span className="font-semibold text-emerald-400">{g.percent}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${g.percent}%`, backgroundColor: g.color || "#10b981" }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between text-[11px] text-zinc-500">
                    <span>
                      {(g.estimatedMonthlyYieldCents ?? 0) > 0
                        ? `Rendimento est.: +${formatCurrency(g.estimatedMonthlyYieldCents!)}/mês`
                        : "Sem rendimento configurado"}
                    </span>
                    {g.monthsToGoal != null && g.monthsToGoal > 0 && (
                      <span>Estimativa: ~{g.monthsToGoal} meses</span>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  {g.linkedAccountId && reserveAccounts.some((a) => a.id !== g.linkedAccountId) && (
                    <select
                      aria-label={`Conta de origem para ${g.name}`}
                      value={sourceAccounts[g.id] ?? ""}
                      onChange={(e) =>
                        setSourceAccounts((prev) => ({ ...prev, [g.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] outline-none dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <option value="">Registrar apenas na meta (sem transferência)</option>
                      {reserveAccounts
                        .filter((a) => a.id !== g.linkedAccountId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            Debitar e transferir de: {a.name}
                          </option>
                        ))}
                    </select>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        inputMode="decimal"
                        aria-label={`Aporte personalizado para ${g.name}`}
                        value={customVal}
                        onChange={(e) =>
                          setCustomAmounts((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        placeholder="Outro valor (R$)"
                        className="w-32 rounded-lg border border-zinc-300 bg-transparent px-2.5 py-1.5 text-xs tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                      />
                      <button
                        type="button"
                        disabled={customCents <= 0}
                        onClick={() => void handleContribute(g, customCents)}
                        className="rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-xs font-semibold text-sky-400 hover:bg-sky-500/25 disabled:opacity-40"
                      >
                        Aportar
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleContribute(g, defaultCents)}
                      className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/25"
                    >
                      + Aportar {formatCurrency(defaultCents)}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Edit Goal Modal */}
      {editingGoal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => !editSaving && setEditingGoal(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Editar Meta"
        >
          <form
            onSubmit={handleSaveGoalEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Editar Meta</h2>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditingGoal(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label htmlFor="edit-goal-name" className="mb-1 block text-xs text-zinc-400">
                Nome da Meta
              </label>
              <input
                id="edit-goal-name"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-goal-target" className="mb-1 block text-xs text-zinc-400">
                  Objetivo (R$)
                </label>
                <input
                  id="edit-goal-target"
                  required
                  inputMode="decimal"
                  value={editTarget}
                  onChange={(e) => setEditTarget(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="edit-goal-current" className="mb-1 block text-xs text-zinc-400">
                  Valor Acumulado (R$)
                </label>
                <input
                  id="edit-goal-current"
                  inputMode="decimal"
                  value={editCurrent}
                  onChange={(e) => setEditCurrent(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="edit-goal-default" className="mb-1 block text-xs text-zinc-400">
                  Aporte Padrão (R$)
                </label>
                <input
                  id="edit-goal-default"
                  inputMode="decimal"
                  value={editDefaultContrib}
                  onChange={(e) => setEditDefaultContrib(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="edit-goal-deadline" className="mb-1 block text-xs text-zinc-400">
                  Prazo
                </label>
                <input
                  id="edit-goal-deadline"
                  type="date"
                  value={editDeadline}
                  onChange={(e) => setEditDeadline(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-goal-account" className="mb-1 block text-xs text-zinc-400">
                  Conta / Poupança Vinculada
                </label>
                <select
                  id="edit-goal-account"
                  value={editLinkedAccountId}
                  onChange={(e) => setEditLinkedAccountId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">Nenhuma</option>
                  {reserveAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-goal-yield" className="mb-1 block text-xs text-zinc-400">
                  Rendimento (% a.a.)
                </label>
                <input
                  id="edit-goal-yield"
                  inputMode="decimal"
                  value={editAnnualYield}
                  onChange={(e) => setEditAnnualYield(e.target.value)}
                  placeholder="Ex: 6,17"
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm tabular-nums dark:border-zinc-700"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs text-zinc-400">Cor</span>
              <div className="flex gap-2">
                {GOAL_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEditColor(c)}
                    className={`h-7 w-7 rounded-full border-2 ${
                      editColor === c ? "scale-110 border-white" : "border-transparent opacity-80"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditingGoal(null)}
                className="rounded-xl border border-zinc-300 px-4 py-2 text-xs dark:border-zinc-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {editSaving ? "Salvando..." : "Salvar Meta"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
