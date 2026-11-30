import { useEffect, useRef, useState } from "react";
import {
  Calculator,
  CornerDownLeft,
  CornerDownRight,
  CornerUpLeft,
  CornerUpRight,
  GripHorizontal,
  Minimize2,
  Maximize2,
  X,
} from "lucide-react";
import {
  calculateRequiredMonthlyContribution,
  compareFixedIncome,
  compareInstallmentVsCash,
  evaluateQuickExpression,
  formatCurrency,
  parseCurrencyToCents,
  simulateCompoundInterest,
  simulateLoanAmortization,
  type GoalDTO,
} from "@finflow/shared";

type CalcTab = "COMPOUND" | "GOAL" | "COMPARE" | "CASH_VS_PARCEL" | "LOAN";

interface FinancialCalculatorModalProps {
  open: boolean;
  onClose: () => void;
  selicPercent?: number | null;
  goals?: GoalDTO[];
}

export function FinancialCalculatorModal({
  open,
  onClose,
  selicPercent,
  goals = [],
}: FinancialCalculatorModalProps) {
  const [tab, setTab] = useState<CalcTab>("COMPOUND");
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== "undefined" ? Math.max(16, window.innerWidth - 460) : 24,
    y: 72,
  }));

  const panelRef = useRef<HTMLDivElement>(null);
  const dragOffset = useRef<{ dx: number; dy: number } | null>(null);

  // Tab 1: Compound Interest
  const [compInitial, setCompInitial] = useState("1000,00");
  const [compMonthly, setCompMonthly] = useState("300,00");
  const [compRate, setCompRate] = useState("1,00");
  const [compPeriod, setCompPeriod] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [compMonths, setCompMonths] = useState("24");

  // Tab 2: Required Monthly Contribution for Goal
  const [goalTarget, setGoalTarget] = useState("20000,00");
  const [goalCurrent, setGoalCurrent] = useState("2000,00");
  const [goalRateAnnual, setGoalRateAnnual] = useState(() =>
    selicPercent ? selicPercent.toFixed(2).replace(".", ",") : "11,25"
  );
  const [goalMonths, setGoalMonths] = useState("24");

  // Tab 3: Fixed Income Comparator (Poupança vs CDB vs LCI/LCA)
  const [fixedPrincipal, setFixedPrincipal] = useState("5000,00");
  const [fixedMonthly, setFixedMonthly] = useState("500,00");
  const [fixedMonths, setFixedMonths] = useState("24");
  const [fixedCdbCdi, setFixedCdbCdi] = useState("100");
  const [fixedLciCdi, setFixedLciCdi] = useState("90");

  // Tab 4: Cash Discount vs Installments
  const [buyTotal, setBuyTotal] = useState("2400,00");
  const [buyDiscount, setBuyDiscount] = useState("5");
  const [buyInstallments, setBuyInstallments] = useState("10");
  const [buyMonthlyYield, setBuyMonthlyYield] = useState("0,85");

  // Tab 5: Loan Amortization & Quick Expr
  const [loanPrincipal, setLoanPrincipal] = useState("50000,00");
  const [loanRateAnnual, setLoanRateAnnual] = useState("12,00");
  const [loanMonths, setLoanMonths] = useState("48");
  const [quickExpr, setQuickExpr] = useState("1250 + 350 * 2");

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!dragOffset.current) return;
      const width = panelRef.current?.offsetWidth ?? 430;
      const height = panelRef.current?.offsetHeight ?? 480;
      const maxX = Math.max(8, window.innerWidth - width - 8);
      const maxY = Math.max(8, window.innerHeight - Math.min(height, 120));
      const nextX = Math.max(8, Math.min(maxX, e.clientX - dragOffset.current.dx));
      const nextY = Math.max(8, Math.min(maxY, e.clientY - dragOffset.current.dy));
      setPos({ x: nextX, y: nextY });
    };

    const handlePointerUp = () => {
      dragOffset.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  if (!open) return null;

  const snapToCorner = (corner: "tl" | "tr" | "bl" | "br") => {
    const width = minimized ? 260 : 430;
    const height = minimized ? 56 : 540;
    const pad = 16;
    const x =
      corner === "tl" || corner === "bl"
        ? pad
        : Math.max(pad, window.innerWidth - width - pad);
    const y =
      corner === "tl" || corner === "tr"
        ? pad
        : Math.max(pad, window.innerHeight - height - pad);
    setPos({ x, y });
  };

  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragOffset.current = {
      dx: e.clientX - pos.x,
      dy: e.clientY - pos.y,
    };
  };

  const parseRate = (raw: string): number => {
    const n = Number.parseFloat(raw.replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };

  const compoundResult = simulateCompoundInterest({
    initialCents: parseCurrencyToCents(compInitial),
    monthlyContributionCents: parseCurrencyToCents(compMonthly),
    ratePercent: parseRate(compRate),
    ratePeriod: compPeriod,
    months: Number.parseInt(compMonths, 10) || 1,
  });

  const requiredResult = calculateRequiredMonthlyContribution({
    targetCents: parseCurrencyToCents(goalTarget),
    currentCents: parseCurrencyToCents(goalCurrent),
    annualRatePercent: parseRate(goalRateAnnual),
    months: Number.parseInt(goalMonths, 10) || 1,
  });

  const effectiveSelic = selicPercent ?? 11.25;
  const fixedOptions = compareFixedIncome({
    principalCents: parseCurrencyToCents(fixedPrincipal),
    monthlyContributionCents: parseCurrencyToCents(fixedMonthly),
    months: Number.parseInt(fixedMonths, 10) || 1,
    selicAnnualPercent: effectiveSelic,
    cdbPercentOfCdi: parseRate(fixedCdbCdi) || 100,
    lciPercentOfCdi: parseRate(fixedLciCdi) || 90,
  });

  const cashVsParcel = compareInstallmentVsCash({
    totalCents: parseCurrencyToCents(buyTotal),
    cashDiscountPercent: parseRate(buyDiscount),
    installments: Number.parseInt(buyInstallments, 10) || 1,
    monthlyYieldPercent: parseRate(buyMonthlyYield),
  });

  const loanComparison = simulateLoanAmortization({
    principalCents: parseCurrencyToCents(loanPrincipal),
    annualInterestPercent: parseRate(loanRateAnnual),
    months: Number.parseInt(loanMonths, 10) || 1,
  });

  const quickEval = evaluateQuickExpression(quickExpr);

  if (minimized) {
    return (
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Calculadora Financeira"
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
        className="fixed z-50 flex w-64 select-none items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-zinc-900/95 px-3.5 py-2.5 text-zinc-100 shadow-2xl backdrop-blur"
      >
        <div
          onPointerDown={handleHeaderPointerDown}
          className="flex flex-1 cursor-move items-center gap-2 text-xs font-semibold"
        >
          <Calculator className="h-4 w-4 text-emerald-400" />
          <span>Calculadora</span>
        </div>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Expandir calculadora"
          className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar calculadora"
          className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Calculadora Financeira"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className="fixed z-50 flex max-h-[88vh] w-[min(94vw,430px)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 shadow-2xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="flex cursor-move select-none items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/80"
      >
        <div className="flex items-center gap-2">
          <GripHorizontal className="h-4 w-4 text-zinc-400" />
          <Calculator className="h-4 w-4 text-emerald-500" />
          <span className="text-xs font-bold">Calculadora Financeira</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Canto superior esquerdo"
            onClick={() => snapToCorner("tl")}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            <CornerUpLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Canto superior direito"
            onClick={() => snapToCorner("tr")}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            <CornerUpRight className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Canto inferior esquerdo"
            onClick={() => snapToCorner("bl")}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            <CornerDownLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Canto inferior direito"
            onClick={() => snapToCorner("br")}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            <CornerDownRight className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimizar calculadora"
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar calculadora"
            className="rounded p-1 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-zinc-200 px-3 py-2 text-[11px] dark:border-zinc-800">
        {(
          [
            { id: "COMPOUND", label: "Juros Compostos" },
            { id: "GOAL", label: "Quanto Investir" },
            { id: "COMPARE", label: "Poupança vs CDI" },
            { id: "CASH_VS_PARCEL", label: "À Vista vs 10x" },
            { id: "LOAN", label: "SAC/Price + Rápida" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-lg px-2.5 py-1.5 font-semibold transition ${
              tab === t.id
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="space-y-3 overflow-y-auto p-4 text-xs">
        {tab === "COMPOUND" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Valor Inicial (R$)</label>
                <input
                  inputMode="decimal"
                  value={compInitial}
                  onChange={(e) => setCompInitial(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Aporte Mensal (R$)</label>
                <input
                  inputMode="decimal"
                  value={compMonthly}
                  onChange={(e) => setCompMonthly(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Taxa de Juros (%)</label>
                <div className="flex gap-1">
                  <input
                    inputMode="decimal"
                    value={compRate}
                    onChange={(e) => setCompRate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                  />
                  <select
                    value={compPeriod}
                    onChange={(e) => setCompPeriod(e.target.value as "MONTHLY" | "ANNUAL")}
                    className="rounded-xl border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <option value="MONTHLY">% a.m.</option>
                    <option value="ANNUAL">% a.a.</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Prazo (meses)</label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={compMonths}
                  onChange={(e) => setCompMonths(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-zinc-400">Montante Final:</span>
                <strong className="text-sm text-emerald-400">
                  {formatCurrency(compoundResult.finalBalanceCents)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Total Investido:</span>
                <span>{formatCurrency(compoundResult.totalContributedCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Total em Juros:</span>
                <span className="font-semibold text-sky-400">
                  +{formatCurrency(compoundResult.totalInterestCents)}
                </span>
              </div>
              <p className="pt-1 text-[11px] text-zinc-400">
                Taxa mensal equivalente: {compoundResult.monthlyRatePercent.toFixed(3)}% a.m.
              </p>
            </div>
          </div>
        )}

        {tab === "GOAL" && (
          <div className="space-y-3">
            {goals.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  Preencher a partir de uma Meta cadastrada
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const g = goals.find((item) => item.id === e.target.value);
                    if (!g) return;
                    setGoalTarget((g.targetAmountCents / 100).toFixed(2).replace(".", ","));
                    setGoalCurrent((g.currentAmountCents / 100).toFixed(2).replace(".", ","));
                    if (g.annualYieldPercent != null) {
                      setGoalRateAnnual(g.annualYieldPercent.toFixed(2).replace(".", ","));
                    }
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">Selecionar meta...</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({formatCurrency(g.targetAmountCents)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Meta Final (R$)</label>
                <input
                  inputMode="decimal"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Já Guardado (R$)</label>
                <input
                  inputMode="decimal"
                  value={goalCurrent}
                  onChange={(e) => setGoalCurrent(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Rendimento (% a.a.)</label>
                <input
                  inputMode="decimal"
                  value={goalRateAnnual}
                  onChange={(e) => setGoalRateAnnual(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Prazo (meses)</label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={goalMonths}
                  onChange={(e) => setGoalMonths(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1">
              <div className="flex justify-between">
                <span className="text-zinc-400">Aporte Mensal Necessário:</span>
                <strong className="text-sm text-emerald-400">
                  {formatCurrency(requiredResult.requiredMonthlyCents)}/mês
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Juros Acumulados no Período:</span>
                <span className="text-sky-400">+{formatCurrency(requiredResult.totalInterestCents)}</span>
              </div>
            </div>
          </div>
        )}

        {tab === "COMPARE" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Capital Inicial (R$)</label>
                <input
                  inputMode="decimal"
                  value={fixedPrincipal}
                  onChange={(e) => setFixedPrincipal(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Aporte Mensal (R$)</label>
                <input
                  inputMode="decimal"
                  value={fixedMonthly}
                  onChange={(e) => setFixedMonthly(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Prazo (meses)</label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={fixedMonths}
                  onChange={(e) => setFixedMonths(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums outline-none focus:border-emerald-500 dark:border-zinc-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">CDB % CDI</label>
                  <input
                    value={fixedCdbCdi}
                    onChange={(e) => setFixedCdbCdi(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-transparent px-2 py-1.5 tabular-nums dark:border-zinc-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">LCI % CDI</label>
                  <input
                    value={fixedLciCdi}
                    onChange={(e) => setFixedLciCdi(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-transparent px-2 py-1.5 tabular-nums dark:border-zinc-700"
                  />
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500">
              Base Selic BCB: <strong>{effectiveSelic.toFixed(2)}% a.a.</strong> (IR regressivo automático no CDB)
            </p>

            <div className="space-y-2">
              {fixedOptions.map((opt) => (
                <div
                  key={opt.name}
                  className="rounded-xl border border-zinc-200 p-2.5 dark:border-zinc-800"
                >
                  <div className="flex justify-between font-semibold">
                    <span>{opt.name}</span>
                    <span className="text-emerald-400">{formatCurrency(opt.netFinalCents)}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-zinc-400">
                    <span>
                      {opt.annualRatePercent}% a.a. • IR {opt.irRatePercent}% (
                      {formatCurrency(opt.irTaxCents)})
                    </span>
                    <span>Lucro líq: +{formatCurrency(opt.netGainCents)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "CASH_VS_PARCEL" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Valor da Compra (R$)</label>
                <input
                  inputMode="decimal"
                  value={buyTotal}
                  onChange={(e) => setBuyTotal(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Desconto à Vista (%)</label>
                <input
                  inputMode="decimal"
                  value={buyDiscount}
                  onChange={(e) => setBuyDiscount(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Parcelas sem juros</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={buyInstallments}
                  onChange={(e) => setBuyInstallments(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Rendimento (% a.m.)</label>
                <input
                  inputMode="decimal"
                  value={buyMonthlyYield}
                  onChange={(e) => setBuyMonthlyYield(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1">
              <div className="flex justify-between">
                <span>À Vista com Desconto:</span>
                <strong>{formatCurrency(cashVsParcel.cashPriceCents)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Parcelado (VP descontado):</span>
                <strong>{formatCurrency(cashVsParcel.presentValueOfInstallmentsCents)}</strong>
              </div>
              <div className="flex justify-between pt-1">
                <span>Recomendação:</span>
                <strong className="text-emerald-400">
                  {cashVsParcel.recommendation === "CASH"
                    ? "Pagar À Vista compensa"
                    : cashVsParcel.recommendation === "INSTALLMENTS"
                      ? "Parcelar e investir compensa"
                      : "Praticamente empate"}
                </strong>
              </div>
            </div>
          </div>
        )}

        {tab === "LOAN" && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Financiado (R$)</label>
                <input
                  inputMode="decimal"
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Juros (% a.a.)</label>
                <input
                  inputMode="decimal"
                  value={loanRateAnnual}
                  onChange={(e) => setLoanRateAnnual(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Parcelas</label>
                <input
                  type="number"
                  min={1}
                  max={420}
                  value={loanMonths}
                  onChange={(e) => setLoanMonths(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-2 py-1.5 tabular-nums dark:border-zinc-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-zinc-200 p-2.5 dark:border-zinc-800">
                <p className="font-semibold text-emerald-400">Tabela SAC</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  1ª parc: {formatCurrency(loanComparison.sac.firstInstallmentCents)}
                </p>
                <p className="text-[11px] text-zinc-400">
                  Última: {formatCurrency(loanComparison.sac.lastInstallmentCents)}
                </p>
                <p className="mt-1 font-medium">
                  Juros: {formatCurrency(loanComparison.sac.totalInterestCents)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 p-2.5 dark:border-zinc-800">
                <p className="font-semibold text-sky-400">Tabela Price</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Fixa: {formatCurrency(loanComparison.price.firstInstallmentCents)}
                </p>
                <p className="text-[11px] text-zinc-400">
                  Total: {formatCurrency(loanComparison.price.totalPaidCents)}
                </p>
                <p className="mt-1 font-medium">
                  Juros: {formatCurrency(loanComparison.price.totalInterestCents)}
                </p>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
              <label className="mb-1 block text-[11px] text-zinc-400">
                Calculadora Rápida (expressão livre)
              </label>
              <div className="flex items-center gap-2">
                <input
                  value={quickExpr}
                  onChange={(e) => setQuickExpr(e.target.value)}
                  placeholder="Ex: (1500 + 350) / 3"
                  className="flex-1 rounded-xl border border-zinc-300 bg-transparent px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700"
                />
                <span className="rounded-xl bg-zinc-100 px-3 py-1.5 font-mono font-semibold text-emerald-500 dark:bg-zinc-800">
                  {quickEval !== null ? quickEval.toLocaleString("pt-BR") : "Inválida"}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
