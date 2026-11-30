import { expect, test } from "@playwright/test";

test.describe("FinFlow End-to-End Flows", () => {
  test("full flow: server config -> register -> transactions -> recurring -> keyboard shortcuts -> mobile viewport", async ({
    page,
  }) => {
    // 1. Configure remote/local API URL to E2E test API (port 3339) via UI
    await page.goto("/");
    await page.getByText("Apontar para servidor local ou remoto").click();
    await page.getByText("Servidor Remoto").click();
    await page.getByPlaceholder("https://fin.seudominio.com").fill("http://127.0.0.1:3339");
    await page.getByRole("button", { name: "Testar Conexão" }).click();
    await expect(page.getByText(/Conectado com sucesso/)).toBeVisible();
    await page.getByRole("button", { name: "Salvar" }).click();

    // 2. Register new user
    await page.getByRole("button", { name: "Criar Conta" }).click();
    await page.getByPlaceholder("Daniel Silva").fill("Daniel E2E");
    await page.getByPlaceholder("voce@email.com").fill(`e2e-${Date.now()}@finflow.app`);
    await page.getByPlaceholder("••••••").fill("Senha123!");
    await page.getByRole("button", { name: "Criar Conta e Começar" }).click();

    await expect(page.getByRole("heading", { name: "Visão Geral" })).toBeVisible();

    // 3. Keyboard First: press 'N' to open New Transaction modal and create Income
    await page.keyboard.press("n");
    await expect(page.getByRole("dialog", { name: "Novo Lançamento" })).toBeVisible();
    await page.getByRole("button", { name: "Receita" }).click();
    await page.getByPlaceholder("Ex: Supermercado, Salário...").fill("Salário E2E");
    await page.getByPlaceholder("0,00").fill("5000,00");
    await page.getByRole("button", { name: "Criar Lançamento" }).click();

    await expect(page.getByText("Salário E2E")).toBeVisible();
    await expect(page.getByText(/5\.000,00/).first()).toBeVisible();

    // 3b. Create Expense and Transfer via TransactionModal
    await page.keyboard.press("n");
    await expect(page.getByRole("dialog", { name: "Novo Lançamento" })).toBeVisible();
    await page.getByPlaceholder("Ex: Supermercado, Salário...").fill("Mercado E2E");
    await page.getByPlaceholder("0,00").fill("250,00");
    await page.getByRole("button", { name: "Criar Lançamento" }).click();
    await expect(page.getByText("Mercado E2E")).toBeVisible();

    await page.keyboard.press("n");
    await expect(page.getByRole("dialog", { name: "Novo Lançamento" })).toBeVisible();
    await page.getByRole("button", { name: "Transferência" }).click();
    await page.getByPlaceholder("Ex: Supermercado, Salário...").fill("Reserva E2E");
    await page.getByPlaceholder("0,00").fill("300,00");
    await page.getByRole("button", { name: "Criar Lançamento" }).click();
    await expect(page.getByText("Reserva E2E")).toBeVisible();

    // 4. Keyboard First: Ctrl+K Command Palette -> navigate to Recorrentes
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Paleta de Comandos" })).toBeVisible();
    await page.getByText("Ir para Recorrentes").click();
    await expect(page.getByRole("heading", { name: "Gastos & Receitas Recorrentes" })).toBeVisible();

    // 5. Create a Recurring Expense and materialize it
    await page.getByRole("button", { name: "Nova Recorrência" }).click();
    await page.getByPlaceholder("Ex: Aluguel, Internet, Netflix").fill("Aluguel E2E");
    await page.getByPlaceholder("0,00").fill("1500,00");
    await page.getByRole("button", { name: "Salvar Recorrência" }).click();

    await expect(page.getByText("Aluguel E2E")).toBeVisible();
    await page.getByRole("button", { name: "Gerar Lançamento" }).click();

    // 6. Keyboard First: G then T -> Lançamentos, verify materialized tx
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await expect(page.getByRole("heading", { name: "Lançamentos" })).toBeVisible();
    await expect(page.getByText("Aluguel E2E")).toBeVisible();

    // 7. Privacy Mode ('P') and Shortcuts Modal ('?')
    await page.keyboard.press("p");
    await expect(page.locator(".privacy-blur").first()).toBeVisible();
    await page.keyboard.press("p");

    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Atalhos de Teclado" })).toBeVisible();
    await page.keyboard.press("Escape");

    // 8. Phase 4: Quick Natural Language capture + Investments + Workspaces
    await page.keyboard.press("g");
    await page.keyboard.press("d");
    await expect(page.getByRole("heading", { name: "Visão Geral" })).toBeVisible();
    await page.getByPlaceholder(/Entrada rápida/).fill("Café 18,50 hoje");
    await page.getByRole("button", { name: "Lançar", exact: true }).click();
    await expect(page.getByText(/Lançado: Café/)).toBeVisible();

    await page.keyboard.press("g");
    await page.keyboard.press("i");
    await expect(page.getByRole("heading", { name: "Patrimônio & Investimentos" })).toBeVisible();

    // 8b. Accounts: edit Carteira -> Carteira Principal
    await page.keyboard.press("g");
    await page.keyboard.press("a");
    await expect(page.getByRole("heading", { name: "Contas" })).toBeVisible();
    await page.getByRole("button", { name: "Editar conta" }).nth(1).click();
    await expect(page.getByRole("dialog", { name: "Editar Conta" })).toBeVisible();
    await page.getByLabel("Nome da Conta").fill("Carteira Principal");
    await page.getByLabel("Saldo Inicial (R$)").fill("100,00");
    await page.getByRole("button", { name: "Salvar Alterações" }).click();
    await expect(page.getByRole("heading", { name: "Carteira Principal" })).toBeVisible();

    // 8c. Accounts: create Vale Alimentação (Alelo VA)
    await page.getByPlaceholder("Nome da conta (ex: Nubank, Alelo VA)").fill("Alelo VA");
    await page.getByLabel("Tipo da nova conta").selectOption("MEAL_VOUCHER");
    await page.getByPlaceholder("Saldo inicial (R$)").fill("500,00");
    await page.getByPlaceholder("Recarga mensal (R$)").fill("800,00");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByRole("heading", { name: "Alelo VA" })).toBeVisible();

    // 8d. Credit Cards: create card right from Cartões & Faturas page
    await page.keyboard.press("g");
    await page.keyboard.press("f");
    await expect(page.getByRole("heading", { name: "Cartões & Faturas" })).toBeVisible();
    await page.getByRole("button", { name: "Novo Cartão" }).click();
    await page.getByLabel("Nome do Cartão").fill("Nubank E2E");
    await page.getByLabel("Limite (R$)").fill("6000,00");
    await page.getByRole("button", { name: "Criar Cartão" }).click();
    await expect(page.getByRole("heading", { name: "Nubank E2E" })).toBeVisible();

    // 8e. Budgets & Goals: create Goal with custom contribution + edit it
    await page.keyboard.press("g");
    await page.keyboard.press("b");
    await expect(page.getByRole("heading", { name: "Orçamentos, Metas & Mercado" })).toBeVisible();
    await page.getByPlaceholder("Nome da meta (ex: Reserva)").fill("Reserva E2E Goal");
    await page.getByPlaceholder("Objetivo (R$)").fill("5000,00");
    await page.getByRole("button", { name: "Criar Meta" }).click();
    await expect(page.getByRole("heading", { name: "Reserva E2E Goal" })).toBeVisible();

    await page.getByLabel("Aporte personalizado para Reserva E2E Goal").fill("250,00");
    await page.getByRole("button", { name: "Aportar", exact: true }).click();
    await expect(page.getByText("5%", { exact: true })).toBeVisible();

    // 8f. Open floating Financial Calculator via keyboard shortcut G then K
    await page.keyboard.press("g");
    await page.keyboard.press("k");
    await expect(page.getByRole("dialog", { name: "Calculadora Financeira" })).toBeVisible();
    await page.getByRole("button", { name: "Fechar calculadora" }).click();

    // 8g. Verify + Alimentação badge on Dashboard
    await page.keyboard.press("g");
    await page.keyboard.press("d");
    await expect(page.getByText(/\+ Alimentação:/)).toBeVisible();

    // 9. Mobile First viewport check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileNav = page.getByRole("navigation", { name: "Navegação Mobile" });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByText("Início").click();
    await expect(page.getByRole("heading", { name: "Visão Geral" })).toBeVisible();
  });
});
