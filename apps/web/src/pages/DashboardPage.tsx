import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  CalendarClock,
  Check,
  Download,
  Image as ImageIcon,
  PiggyBank,
  Plus,
  Sparkles,
  Target,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  formatCurrency,
  type AccountDTO,
  type DashboardSummaryDTO,
} from "@finflow/shared";
import { MoneyText } from "../components/MoneyText";
import { api } from "../lib/api";

interface DashboardPageProps {
  summary: DashboardSummaryDTO | null;
  accounts?: AccountDTO[];
  loading: boolean;
  month: string;
  onMonthChange: (nextMonth: string) => void;
  historyMode?: "preset" | "custom";
  historyMonths?: number;
  customFromMonth?: string;
  customToMonth?: string;
  onHistoryConfigChange?: (cfg: {
    mode: "preset" | "custom";
    months: number;
    fromMonth: string;
    toMonth: string;
  }) => void;
  privacyMode: boolean;
  onNewTransaction: () => void;
  onMaterializeRecurring: (id: string) => void;
  onGoToTransactions: () => void;
  onGoToBudgets?: () => void;
  onOpenCalculator?: () => void;
  onRefresh?: () => void;
}

function buildCashflowSvg(items: Array<{ month: string; incomeCents: number; expenseCents: number }>): string {
  const width = Math.max(640, items.length * 78 + 120);
  const height = 340;
  const chartTop = 56;
  const chartBottom = 285;
  const chartHeight = chartBottom - chartTop;
  const maxVal = Math.max(100, ...items.flatMap((i) => [i.incomeCents, i.expenseCents]));
  const step = items.length > 0 ? (width - 100) / items.length : 80;

  const bars = items
    .map((item, idx) => {
      const cx = 60 + idx * step + step / 2;
      const incH = Math.max(3, Math.round((item.incomeCents / maxVal) * chartHeight));
      const expH = Math.max(3, Math.round((item.expenseCents / maxVal) * chartHeight));
      return `
        <rect x="${cx - 16}" y="${chartBottom - incH}" width="14" height="${incH}" rx="3" fill="#10b981"/>
        <rect x="${cx + 2}" y="${chartBottom - expH}" width="14" height="${expH}" rx="3" fill="#f43f5e"/>
        <text x="${cx}" y="${chartBottom + 20}" font-size="11" fill="#a1a1aa" text-anchor="middle">${item.month}</text>
      `;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#09090b" rx="16"/>
  <text x="28" y="34" font-family="system-ui, sans-serif" font-size="16" font-weight="bold" fill="#f4f4f5">FinFlow — Fluxo de Caixa</text>
  <rect x="${width - 210}" y="22" width="12" height="12" rx="3" fill="#10b981"/>
  <text x="${width - 192}" y="32" font-family="system-ui, sans-serif" font-size="12" fill="#d4d4d8">Receitas</text>
  <rect x="${width - 115}" y="22" width="12" height="12" rx="3" fill="#f43f5e"/>
  <text x="${width - 97}" y="32" font-family="system-ui, sans-serif" font-size="12" fill="#d4d4d8">Despesas</text>
  <line x1="40" y1="${chartBottom}" x2="${width - 30}" y2="${chartBottom}" stroke="#27272a" stroke-width="1"/>
  ${bars}
</svg>`;
}

export function DashboardPage({
  summary,
  accounts = [],
  loading,
  month,
  onMonthChange,
  historyMode = "preset",
  historyMonths = 6,
  customFromMonth,
  customToMonth,
  onHistoryConfigChange,
  privacyMode,
  onNewTransaction,
  onMaterializeRecurring,
  onGoToTransactions,
  onGoToBudgets,
  onOpenCalculator,
  onRefresh,
}: DashboardPageProps) {
  const [quickInput, setQuickInput] = useState("");
  const [quickFeedback, setQuickFeedback] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState<"preset" | "custom">(historyMode);
  const [localMonths, setLocalMonths] = useState<number>(historyMonths);
  const [localFrom, setLocalFrom] = useState(customFromMonth ?? month);
  const [localTo, setLocalTo] = useState(customToMonth ?? month);

  const effectiveMode = onHistoryConfigChange ? historyMode : localMode;
  const effectiveMonths = onHistoryConfigChange ? historyMonths : localMonths;
  const effectiveFrom = onHistoryConfigChange ? (customFromMonth ?? month) : localFrom;
  const effectiveTo = onHistoryConfigChange ? (customToMonth ?? month) : localTo;

  const updateRange = (next: {
    mode: "preset" | "custom";
    months: number;
    fromMonth: string;
    toMonth: string;
  }) => {
    setLocalMode(next.mode);
    setLocalMonths(next.months);
    setLocalFrom(next.fromMonth);
    setLocalTo(next.toMonth);
    onHistoryConfigChange?.(next);
  };

  const handleExportSvg = () => {
    const items = summary?.cashflowHistory ?? [];
    const svg = buildCashflowSvg(items);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `finflow-fluxo-caixa-${month}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    const items = summary?.cashflowHistory ?? [];
    const svg = buildCashflowSvg(items);
    const img = new Image();
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width || 800;
      canvas.height = img.height || 340;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `finflow-fluxo-caixa-${month}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleExportHistoryCsv = () => {
    const items = summary?.cashflowHistory ?? [];
    const rows = [
      "mes;receitas;despesas;saldo",
      ...items.map(
        (i) =>
          `${i.month};${(i.incomeCents / 100).toFixed(2).replace(".", ",")};${(i.expenseCents / 100).toFixed(2).replace(".", ",")};${((i.incomeCents - i.expenseCents) / 100).toFixed(2).replace(".", ",")}`
      ),
    ].join("\n");
    const blob = new Blob([rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `finflow-fluxo-caixa-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleQuickCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickInput.trim();
    const defaultAccountId = accounts[0]?.id;
    if (!text) return;
    if (!defaultAccountId) {
      setQuickFeedback("Cadastre uma conta antes de fazer um lançamento.");
      return;
    }

    setQuickFeedback(null);
    try {
      if (text.includes("qrcode") || /^\d{44}$/.test(text)) {
        const nfce = await api.insights.parseNfce(text);
        if (nfce.valid) {
          await api.transactions.create({
            accountId: defaultAccountId,
            title: `NFC-e CNPJ ${nfce.cnpj}`,
            type: "EXPENSE",
            amountCents: nfce.amountCents ?? 1000,
            date: new Date().toISOString().slice(0, 10),
            status: "PAID",
            tags: ["nfce"],
          });
          setQuickInput("");
          setQuickFeedback("Nota NFC-e lançada com sucesso!");
          onRefresh?.();
          return;
        }
      }

      const parsed = await api.insights.parseNl(text);
      if (parsed.amountCents <= 0) {
        setQuickFeedback("Não identifiquei o valor. Ex: 'Almoço 45,90 hoje'");
        return;
      }
      await api.transactions.create({
        accountId: defaultAccountId,
        categoryId: parsed.categoryId,
        title: parsed.title,
        type: parsed.type,
        amountCents: parsed.amountCents,
        date: parsed.date,
        status: "PAID",
      });
      setQuickInput("");
      setQuickFeedback(`Lançado: ${parsed.title} (R$ ${(parsed.amountCents / 100).toFixed(2)})`);
      onRefresh?.();
    } catch (err) {
      setQuickFeedback(err instanceof Error ? err.message : "Erro ao processar entrada rápida.");
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-900" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="h-24 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-900" />
          <div className="h-24 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-900" />
          <div className="h-24 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-900" />
        </div>
      </div>
    );
  }

  const maxHistory = Math.max(
    1,
    ...(summary?.cashflowHistory.flatMap((h) => [h.incomeCents, h.expenseCents]) ?? [1])
  );
  const cashBalanceCents = summary?.cashBalanceCents ?? summary?.totalBalanceCents ?? 0;
  const voucherBalanceCents = summary?.voucherBalanceCents ?? 0;
  const savingsBalanceCents = summary?.savingsBalanceCents ?? 0;
  const voucherExpenseCents = summary?.voucherExpenseCents ?? 0;
  const budgetsSummary = summary?.budgetsSummary ?? [];
  const goalsSummary = summary?.goalsSummary ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Visão Geral</h1>
          <p className="text-xs text-zinc-500">Resumo consolidado das suas finanças</p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenCalculator && (
            <button
              type="button"
              onClick={onOpenCalculator}
              className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium hover:border-emerald-500/40 hover:text-emerald-400 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <Calculator className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Calculadora</span>
            </button>
          )}
          <input
            type="month"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900"
            aria-label="Selecionar mês"
          />
          <button
            type="button"
            onClick={onNewTransaction}
            className="hidden items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 sm:flex"
          >
            <Plus className="h-4 w-4" />
            <span>Novo</span>
            <kbd className="ml-1 rounded bg-emerald-600/30 px-1.5 py-0.5 text-[10px]">N</kbd>
          </button>
        </div>
      </div>

      {/* Quick NLP / NFC-e Bar */}
      <form
        onSubmit={handleQuickCapture}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
        <input
          value={quickInput}
          onChange={(e) => setQuickInput(e.target.value)}
          placeholder='Entrada rápida: "Almoço 45,90 alimentação ontem" ou cole URL de NFC-e...'
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
        />
        <button
          type="submit"
          className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/25"
        >
          Lançar
        </button>
      </form>
      {quickFeedback && <p className="text-xs text-emerald-400">{quickFeedback}</p>}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>{voucherBalanceCents > 0 ? "Saldo em Contas" : "Saldo Total"}</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold">
            <MoneyText cents={cashBalanceCents} privacyMode={privacyMode} />
          </div>
          {voucherBalanceCents > 0 ? (
            <div className="mt-1.5 space-y-0.5">
              <p className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-400">
                <Utensils className="h-3 w-3" />+ Alimentação:{" "}
                <MoneyText cents={voucherBalanceCents} privacyMode={privacyMode} />
              </p>
              <p className="text-[10px] text-zinc-500">
                Patrimônio líquido total:{" "}
                <MoneyText cents={summary?.totalBalanceCents ?? 0} privacyMode={privacyMode} />
              </p>
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500">Todas as contas ativas</p>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Receitas do Mês</span>
            <ArrowUpRight className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-500">
            <MoneyText cents={summary?.monthlyIncomeCents ?? 0} privacyMode={privacyMode} />
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Pendente:{" "}
            <MoneyText cents={summary?.pendingIncomeCents ?? 0} privacyMode={privacyMode} />
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Despesas do Mês</span>
            <ArrowDownRight className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-500">
            <MoneyText cents={summary?.monthlyExpenseCents ?? 0} privacyMode={privacyMode} />
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Pendente:{" "}
            <MoneyText cents={summary?.pendingExpenseCents ?? 0} privacyMode={privacyMode} />
          </p>
          {voucherExpenseCents > 0 && (
            <p className="mt-0.5 text-[10px] text-amber-400">
              No Vale:{" "}
              <MoneyText cents={voucherExpenseCents} privacyMode={privacyMode} /> (separado do caixa)
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Poupança & Reserva</span>
            <PiggyBank className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">
              {summary?.savingsRatePercent ?? 0}%
            </span>
            <span className="text-[11px] text-zinc-500">taxa mensal</span>
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Saldo do mês:{" "}
            <MoneyText cents={summary?.monthlyNetCents ?? 0} privacyMode={privacyMode} showSign />
          </p>
          {(savingsBalanceCents > 0 || (summary?.estimatedMonthlyYieldCents ?? 0) > 0) && (
            <p className="mt-0.5 text-[10px] text-emerald-400">
              Reserva: <MoneyText cents={savingsBalanceCents} privacyMode={privacyMode} />
              {(summary?.estimatedMonthlyYieldCents ?? 0) > 0 &&
                ` (+${formatCurrency(summary!.estimatedMonthlyYieldCents!)}/mês)`}
            </p>
          )}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Customizable Cashflow */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              Fluxo de Caixa (
              {effectiveMode === "custom"
                ? `${effectiveFrom} a ${effectiveTo}`
                : `Últimos ${summary?.cashflowHistory.length ?? effectiveMonths} meses`}
              )
            </h2>

            <div className="flex flex-wrap items-center gap-1">
              {[3, 6, 12].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() =>
                    updateRange({
                      mode: "preset",
                      months: n,
                      fromMonth: effectiveFrom,
                      toMonth: effectiveTo,
                    })
                  }
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                    effectiveMode === "preset" && effectiveMonths === n
                      ? "bg-emerald-500 text-zinc-950"
                      : "border border-zinc-200 text-zinc-500 dark:border-zinc-700"
                  }`}
                >
                  {n}M
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateRange({
                    mode: "custom",
                    months: effectiveMonths,
                    fromMonth: effectiveFrom,
                    toMonth: effectiveTo,
                  })
                }
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                  effectiveMode === "custom"
                    ? "bg-emerald-500 text-zinc-950"
                    : "border border-zinc-200 text-zinc-500 dark:border-zinc-700"
                }`}
              >
                Período
              </button>
            </div>
          </div>

          {effectiveMode === "custom" && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
              <label className="text-zinc-500">De:</label>
              <input
                type="month"
                aria-label="Fluxo de caixa início"
                value={effectiveFrom}
                onChange={(e) =>
                  updateRange({
                    mode: "custom",
                    months: effectiveMonths,
                    fromMonth: e.target.value,
                    toMonth: effectiveTo,
                  })
                }
                className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
              />
              <label className="text-zinc-500">Até:</label>
              <input
                type="month"
                aria-label="Fluxo de caixa fim"
                value={effectiveTo}
                onChange={(e) =>
                  updateRange({
                    mode: "custom",
                    months: effectiveMonths,
                    fromMonth: effectiveFrom,
                    toMonth: e.target.value,
                  })
                }
                className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
              />
            </div>
          )}

          <div className="flex h-44 items-end justify-between gap-2">
            {summary?.cashflowHistory.map((item) => {
              const incHeight = Math.max(4, Math.round((item.incomeCents / maxHistory) * 100));
              const expHeight = Math.max(4, Math.round((item.expenseCents / maxHistory) * 100));
              return (
                <div key={item.month} className="flex flex-1 flex-col items-center gap-2">
                  <div className="flex h-36 w-full items-end justify-center gap-1">
                    <div
                      className="w-3 rounded-t-md bg-emerald-500/80 transition-all sm:w-4"
                      style={{ height: `${item.incomeCents > 0 ? incHeight : 2}%` }}
                      title={`Receita: ${(item.incomeCents / 100).toFixed(2)}`}
                    />
                    <div
                      className="w-3 rounded-t-md bg-rose-500/80 transition-all sm:w-4"
                      style={{ height: `${item.expenseCents > 0 ? expHeight : 2}%` }}
                      title={`Despesa: ${(item.expenseCents / 100).toFixed(2)}`}
                    />
                  </div>
                  <span className="text-[11px] text-zinc-500">{item.month.slice(5)}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-zinc-100 pt-3 text-[11px] dark:border-zinc-800">
            <button
              type="button"
              onClick={handleExportSvg}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <ImageIcon className="h-3 w-3" />
              Exportar SVG
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <ImageIcon className="h-3 w-3" />
              PNG
            </button>
            <button
              type="button"
              onClick={handleExportHistoryCsv}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Download className="h-3 w-3" />
              Exportar CSV
            </button>
          </div>
        </div>

        {/* Expenses by Category (with optional Budget Limit bar) */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-semibold">Despesas por Categoria</h2>
          {!summary?.expensesByCategory.length ? (
            <p className="py-12 text-center text-sm text-zinc-500">
              Nenhuma despesa registrada neste mês.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.expensesByCategory.slice(0, 5).map((cat) => (
                <div key={cat.categoryName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-medium">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.categoryName}
                    </span>
                    <span className="text-zinc-400">
                      <MoneyText cents={cat.totalCents} privacyMode={privacyMode} /> ({cat.percent}
                      %)
                      {cat.budgetLimitCents ? (
                        <span className="ml-1 text-[10px] text-zinc-500">
                          / teto {formatCurrency(cat.budgetLimitCents)}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${cat.percent}%`, backgroundColor: cat.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Budgets & Goals Summary Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              Orçamentos do Mês
            </h2>
            {onGoToBudgets && (
              <button
                type="button"
                onClick={onGoToBudgets}
                className="text-xs font-medium text-emerald-500 hover:underline"
              >
                Gerenciar
              </button>
            )}
          </div>
          {budgetsSummary.length === 0 ? (
            <p className="py-4 text-xs text-zinc-500">
              Nenhum limite definido. Configure tetos na aba Orçamentos & Metas.
            </p>
          ) : (
            <div className="space-y-3">
              {budgetsSummary.slice(0, 4).map((b) => (
                <div key={b.categoryId} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{b.categoryName}</span>
                    <span className="text-zinc-400">
                      <MoneyText cents={b.spentCents} privacyMode={privacyMode} /> /{" "}
                      <MoneyText cents={b.budgetLimitCents} privacyMode={privacyMode} /> ({b.percent}
                      %)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className={`h-full rounded-full ${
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

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Target className="h-4 w-4 text-sky-400" />
              Metas & Poupança
            </h2>
            {onGoToBudgets && (
              <button
                type="button"
                onClick={onGoToBudgets}
                className="text-xs font-medium text-emerald-500 hover:underline"
              >
                Aportar / Editar
              </button>
            )}
          </div>
          {goalsSummary.length === 0 ? (
            <p className="py-4 text-xs text-zinc-500">
              Nenhuma meta cadastrada ainda. Crie sua Reserva ou objetivo financeiro!
            </p>
          ) : (
            <div className="space-y-3">
              {goalsSummary.slice(0, 4).map((g) => (
                <div key={g.id} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">
                      {g.name}
                      {g.linkedAccountName ? ` • ${g.linkedAccountName}` : ""}
                    </span>
                    <span className="text-emerald-400 font-semibold">{g.percent}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${g.percent}%`, backgroundColor: g.color || "#10b981" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Upcoming Recurring & Recent Transactions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <CalendarClock className="h-4 w-4 text-amber-400" />
              Próximas Recorrências
            </h2>
          </div>

          {!summary?.upcomingRecurring.length ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              Nenhuma recorrência ativa cadastrada.
            </p>
          ) : (
            <div className="space-y-2.5">
              {summary.upcomingRecurring.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-100 px-3 py-2.5 dark:border-zinc-800/80"
                >
                  <div>
                    <p className="text-sm font-medium">{rule.title}</p>
                    <p className="text-[11px] text-zinc-500">
                      Próx: {rule.nextRunDate.slice(0, 10)} • {rule.account?.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        rule.type === "INCOME" ? "text-emerald-500" : "text-rose-500"
                      }`}
                    >
                      <MoneyText cents={rule.amountCents} privacyMode={privacyMode} />
                    </span>
                    <button
                      type="button"
                      onClick={() => onMaterializeRecurring(rule.id)}
                      className="rounded-lg bg-emerald-500/15 p-1.5 text-emerald-400 hover:bg-emerald-500/25"
                      title="Lançar agora"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Últimos Lançamentos</h2>
            <button
              type="button"
              onClick={onGoToTransactions}
              className="text-xs font-medium text-emerald-500 hover:underline"
            >
              Ver todos
            </button>
          </div>

          {!summary?.recentTransactions.length ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              Nenhum lançamento ainda. Pressione <kbd className="rounded bg-zinc-800 px-1">N</kbd>{" "}
              para criar.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.recentTransactions.slice(0, 6).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between rounded-xl px-2 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                >
                  <div>
                    <p className="text-sm font-medium">{tx.title}</p>
                    <p className="text-[11px] text-zinc-500">
                      {tx.date.slice(0, 10)} • {tx.category?.name ?? tx.type}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-semibold ${
                      tx.type === "INCOME"
                        ? "text-emerald-500"
                        : tx.type === "EXPENSE"
                          ? "text-rose-500"
                          : "text-sky-400"
                    }`}
                  >
                    <MoneyText
                      cents={tx.type === "EXPENSE" ? -tx.amountCents : tx.amountCents}
                      privacyMode={privacyMode}
                      showSign
                    />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
