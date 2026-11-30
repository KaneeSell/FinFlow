# Changelog

Todas as mudanças notáveis deste projeto serão documentadas neste arquivo.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e versionamento em [SemVer](https://semver.org/lang/pt-BR/).

## [1.7.1] - 2026-11-30

### Fixed
- **Definitivo Android `Failed to fetch`:** substituído o interceptor de `fetch()` do `@capacitor/android` (que falhava em requisições `GET` ao passar header nulo da linha de status HTTP ao `WebResourceResponse`) pelo bridge HTTP nativo `Capacitor.Plugins.CapacitorHttp.request()`, com `network_security_config.xml` (`cleartextTrafficPermitted="true"`), `android.allowMixedContent: true`, headers CORS/Private-Network permissivos na API, tradução amigável de erros de rede e modo remoto automático no celular.
- **Testes automatizados mobile:** adicionados testes unitários (`http.test.ts`), testes de integração/CORS/manifest (`mobile-connectivity.test.ts`) e fluxo Playwright E2E emulando WebView Capacitor Android (`390x844`).

## [1.7.0] - 2026-11-30

### Added
- **Calculadora Financeira Flutuante (`Calculadora Financeira`):** janela móvel com snap para os 4 cantos, modo minimizado em pílula e cálculo em tempo real para Juros Compostos, Quanto Investir para uma Meta, Poupança vs CDB/LCI (IR regressivo + Selic BCB), À Vista com Desconto vs Parcelado e Financiamento SAC/Price + Calculadora Rápida (`G K` ou `Ctrl+K`).
- **Metas com Aporte Customizado, Edição e Poupança com Rendimento:** edição completa de metas, aporte padrão configurável por meta, campo de valor personalizado, rendimento anual (`% a.a.`) com cálculo de juros mensais estimados e vinculação com Contas de Reserva/Poupança (inclusive direto na criação de transferências e lançamentos).
- **Lançamentos Parcelados em Lote:** edição e exclusão inteligente de parcelas com escopo selecionável (`Apenas esta parcela`, `Esta e as próximas` ou `Todas as parcelas`).
- **Cartões & Faturas Interativos:** cadastro e edição de cartões direto na tela, barra de uso de limite, melhor dia de compra, status da fatura e atalho `+ Lançar Compra`.
- **Dashboard Aprimorada:** separação contábil de **Vale Alimentação/Benefícios (`MEAL_VOUCHER`, ex: Wiipo)** como `+ Alimentação` sem distorcer receitas/despesas bancárias mensais, resumo de **Orçamentos & Metas / Poupança**, período customizável no **Fluxo de Caixa** (`3M`, `6M`, `12M` e intervalo `De`/`Até`) e exportação em **SVG**, **PNG** e **CSV**.

### Fixed
- **Conexão Mobile Android (`Failed to fetch`):** alteração do Capacitor `androidScheme` para `http`, ativação de `CapacitorHttp` nativo, injeção de `android:usesCleartextTraffic="true"` + `REQUEST_INSTALL_PACKAGES` no `AndroidManifest.xml`, normalização automática de URLs (`192.168.1.99:5050` -> `http://...`) e bind padrão `0.0.0.0` no servidor local Desktop.
- **Auto-Updater Silencioso Desktop & Mobile:** instalador Windows (`.exe` `/S` / `.msi` `/passive`) e Linux (`.AppImage`) passam a instalar em segundo plano e reabrir o FinFlow automaticamente; Android recebe checagem em foco e download direto do `.apk` pela UI.

## [1.0.0] - 2026-11-25

### Added (Fase 4)
- Patrimônio Líquido (Net Worth), carteira de investimentos (Ações, FIIs, Renda Fixa, ETFs, Cripto) e Simulador FIRE.
- Workspaces compartilhados (Casal/Família/PJ) com divisão automática de despesas e cálculo de saldos ("quem deve a quem").
- Conector modular Open Finance Brasil (Pluggy / Belvo / Sandbox).
- Entrada rápida em Linguagem Natural (PT-BR), leitor de QR Code NFC-e e Insights Inteligentes.

## [0.3.0] - 2026-11-25

### Added (Fase 3)
- Offline-First Sync Engine com fila local (`outbox`) e processamento idempotente em lote (`/api/v1/sync/batch`).
- Motor de regras de auto-categorização por prioridade (`CONTAINS`, `STARTS_WITH`, `REGEX`).
- Projeção de fluxo de caixa (3, 6 e 12 meses) com alerta de saldo negativo.
- Segurança avançada: 2FA TOTP (RFC 6238), PIN Lock, Backup criptografado AES-256-GCM e Webhooks (Discord/Telegram/ntfy).

## [0.2.0] - 2026-11-25

### Added (Fase 2)
- Cartões de crédito: fechamento/vencimento, cálculo de faturas, parcelamentos (`1/N`) e pagamento de fatura.
- Orçamentos por categoria com alertas de 80% e 100%, e Metas financeiras com aportes.
- Importação de extratos OFX/CSV com detecção de duplicatas e exportação CSV/JSON.
- Integrações com APIs públicas: AwesomeAPI (USD/EUR/BTC), Banco Central SGS (Selic/IPCA) e BrasilAPI (feriados/bancos).

## [0.1.0] - 2026-11-25

### Added
- Bootstrap completo do monorepo **FinFlow** (`@finflow/shared`, `@finflow/api`, `@finflow/web`, `@finflow/desktop`, `@finflow/mobile`).
- Documentação completa de fluxo de desenvolvimento (`docs/DEVELOPMENT_FLOW.md`), arquitetura (`docs/ARCHITECTURE.md`) e roadmap em 4 fases (`docs/ROADMAP.md`).
- API Fastify + Prisma + SQLite com autenticação JWT (Access + Refresh Token), proteção de rotas e Swagger `/docs`.
- CRUD completo de Contas, Categorias, Lançamentos (Receita, Despesa, Transferência), Regras Recorrentes com materialização e Dashboard analítico.
- Frontend React + Tailwind **Mobile First** (bottom nav) e **Keyboard First** (`Ctrl+K`, `N`, `G+*`, `P` privacidade, `?`).
- Configuração dinâmica de **Modo Local** vs **Servidor Remoto** com teste de conexão `/health`.
- Suporte a empacotamento Desktop Electron (`.exe`, `.msi`, `.AppImage`, `.deb`) e Mobile Capacitor Android (`.apk`, `.aab`).
- Pipeline GitHub Actions de CI e Release multiplataforma + suíte de testes Vitest e Playwright E2E.
