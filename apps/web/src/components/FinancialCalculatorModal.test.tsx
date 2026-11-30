import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GoalDTO } from "@finflow/shared";
import { FinancialCalculatorModal } from "./FinancialCalculatorModal";

const GOALS: GoalDTO[] = [
  {
    id: "g-1",
    name: "Reserva de Emergência",
    targetAmountCents: 1500000,
    currentAmountCents: 500000,
    defaultContributionCents: 20000,
    deadline: null,
    annualYieldPercent: 11.15,
    color: "#10b981",
    icon: "target",
    notes: null,
    percent: 33.3,
    remainingCents: 1000000,
    createdAt: "2026-11-01T00:00:00.000Z",
  },
];

describe("FinancialCalculatorModal", () => {
  afterEach(() => {
    cleanup();
  });

  it("calculates in real time across tabs, minimizes to corner pill, and snaps corners", () => {
    const onClose = vi.fn();
    render(
      <FinancialCalculatorModal
        open={true}
        onClose={onClose}
        selicPercent={11.25}
        goals={GOALS}
      />
    );

    const dialog = screen.getByRole("dialog", { name: "Calculadora Financeira" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText(/Montante Final:/)).toBeInTheDocument();

    // Switch to Quanto Investir & prefill from Goal
    fireEvent.click(screen.getByRole("button", { name: "Quanto Investir" }));
    expect(screen.getByText(/Aporte Mensal Necessário:/)).toBeInTheDocument();

    // Switch to Poupança vs CDI
    fireEvent.click(screen.getByRole("button", { name: "Poupança vs CDI" }));
    expect(screen.getByText(/Poupança \(Isenta de IR\)/)).toBeInTheDocument();
    expect(screen.getByText(/CDB 100% CDI/)).toBeInTheDocument();

    // Switch to À Vista vs 10x
    fireEvent.click(screen.getByRole("button", { name: "À Vista vs 10x" }));
    expect(screen.getByText(/À Vista com Desconto:/)).toBeInTheDocument();

    // Switch to SAC/Price + Quick Expression
    fireEvent.click(screen.getByRole("button", { name: "SAC/Price + Rápida" }));
    expect(screen.getByText("Tabela SAC")).toBeInTheDocument();
    expect(screen.getByText("Tabela Price")).toBeInTheDocument();

    const quickInput = screen.getByPlaceholderText("Ex: (1500 + 350) / 3");
    fireEvent.change(quickInput, { target: { value: "400 + 50 * 4" } });
    expect(screen.getByText("600")).toBeInTheDocument();

    // Snap corner & Minimize / Expand
    fireEvent.click(screen.getByTitle("Canto inferior direito"));
    fireEvent.click(screen.getByRole("button", { name: "Minimizar calculadora" }));
    expect(screen.getByRole("button", { name: "Expandir calculadora" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Expandir calculadora" }));
    expect(screen.getByText("Tabela SAC")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fechar calculadora" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
