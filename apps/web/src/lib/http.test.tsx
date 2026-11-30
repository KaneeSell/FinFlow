import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthPage } from "../pages/AuthPage";
import { api, getServerConfig, saveServerConfig, saveStoredSession, testServerHealth } from "./api";
import { formatNetworkError, httpRequest, normalizeHeadersRecord } from "./http";

describe("Unified HTTP Client & Android Capacitor Connectivity", () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.Capacitor;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    delete window.Capacitor;
    vi.restoreAllMocks();
  });

  it("normalizes Headers instances, tuple arrays, and objects into plain canonical objects", () => {
    const h = new Headers({
      "content-type": "application/json",
      authorization: "Bearer abc",
      "x-custom": "1",
    });
    expect(normalizeHeadersRecord(h)).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer abc",
      "x-custom": "1",
    });
    expect(normalizeHeadersRecord([["accept", "application/json"]])).toEqual({
      Accept: "application/json",
    });
  });

  it("translates low-level WebView Failed to fetch / Java socket errors into clear Portuguese guidance", () => {
    const err = formatNetworkError(
      "http://192.168.1.99:3050/health",
      new TypeError("Failed to fetch")
    );
    expect(err.message).toContain("http://192.168.1.99:3050");
    expect(err.message).toContain("Firewall");
    expect(err.message).not.toContain("Failed to fetch");

    const javaErr = formatNetworkError(
      "http://26.143.114.110:3050/api/v1/auth/login",
      new Error("java.net.ConnectException: failed to connect to /26.143.114.110 (port 3050)")
    );
    expect(javaErr.message).toContain("http://26.143.114.110:3050");
    expect(javaErr.message).toContain("Radmin VPN");
  });

  it("uses native CapacitorHttp.request bridge on Android without calling window.fetch and handles 204/401 refresh", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const nativeRequestMock = vi
      .fn()
      // 1. testServerHealth GET /health
      .mockResolvedValueOnce({
        status: 200,
        headers: { "Content-Type": "application/json" },
        data: { status: "ok", mode: "local", version: "0.1.0" },
        url: "http://192.168.1.99:3050/health",
      })
      // 2. api.auth.login POST /api/v1/auth/login
      .mockResolvedValueOnce({
        status: 200,
        headers: { "Content-Type": "application/json" },
        data: {
          user: { id: "u1", name: "Mobile", email: "m@finflow.app", currency: "BRL", createdAt: "2026-11-30" },
          accessToken: "old-access",
          refreshToken: "refresh-1",
        },
        url: "http://192.168.1.99:3050/api/v1/auth/login",
      })
      // 3. Expired access token triggers 401
      .mockResolvedValueOnce({
        status: 401,
        headers: { "Content-Type": "application/json" },
        data: { message: "Token expirado" },
        url: "http://192.168.1.99:3050/api/v1/accounts",
      })
      // 4. Refresh token exchange succeeds
      .mockResolvedValueOnce({
        status: 200,
        headers: { "Content-Type": "application/json" },
        data: { accessToken: "new-access", refreshToken: "refresh-2" },
        url: "http://192.168.1.99:3050/api/v1/auth/refresh",
      })
      // 5. Retry original GET /api/v1/accounts with refreshed bearer token
      .mockResolvedValueOnce({
        status: 200,
        headers: { "Content-Type": "application/json" },
        data: [{ id: "acc-1", name: "Conta", type: "CHECKING" }],
        url: "http://192.168.1.99:3050/api/v1/accounts",
      })
      // 6. DELETE returns 204 No Content
      .mockResolvedValueOnce({
        status: 204,
        headers: {},
        data: "",
        url: "http://192.168.1.99:3050/api/v1/transactions/tx-1",
      });

    window.Capacitor = {
      getPlatform: () => "android",
      isNativePlatform: () => true,
      Plugins: {
        CapacitorHttp: {
          request: nativeRequestMock,
        },
      },
    };

    const health = await testServerHealth("192.168.1.99:3050");
    expect(health).toEqual({ ok: true, mode: "local", version: "0.1.0" });
    expect(nativeRequestMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        url: "http://192.168.1.99:3050/health",
        method: "GET",
        headers: { Accept: "application/json" },
      })
    );

    saveServerConfig({ mode: "remote", remoteUrl: "192.168.1.99:3050" });
    const session = await api.auth.login({ email: "m@finflow.app", password: "Password123" });
    expect(session.accessToken).toBe("old-access");
    expect(nativeRequestMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        url: "http://192.168.1.99:3050/api/v1/auth/login",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        data: { email: "m@finflow.app", password: "Password123" },
      })
    );

    saveStoredSession(session);
    const accounts = await api.accounts.list();
    expect(accounts).toHaveLength(1);

    await api.transactions.remove("tx-1");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forces remote mode on Android, coerces legacy local config, and requires server IP before login", async () => {
    window.Capacitor = {
      getPlatform: () => "android",
      isNativePlatform: () => true,
      Plugins: {
        CapacitorHttp: {
          request: vi.fn().mockRejectedValue(new Error("java.net.ConnectException: Connection refused")),
        },
      },
    };

    // Unconfigured mobile defaults to remote instead of local 127.0.0.1
    expect(getServerConfig()).toEqual({ mode: "remote", remoteUrl: "" });

    // Even if stale "local" mode was saved, Android coerces to "remote"
    localStorage.setItem("finflow:server_config", JSON.stringify({ mode: "local", remoteUrl: "" }));
    expect(getServerConfig().mode).toBe("remote");

    // Trying to call API without configuring remote IP fails gracefully without throwing "Failed to fetch"
    await expect(api.auth.login({ email: "a@b.com", password: "Password123" })).rejects.toThrow(
      /Servidor remoto não configurado/
    );

    // Unreachable IP produces actionable Portuguese diagnostic error
    await expect(httpRequest("http://192.168.1.99:3050/health")).rejects.toThrow(
      /Não foi possível conectar ao servidor \(http:\/\/192\.168\.1\.99:3050\)/
    );

    // AuthPage opens ServerConfigModal on submit when remoteUrl is missing on Android
    render(<AuthPage onAuthenticated={vi.fn()} />);
    expect(screen.getByText(/Configurar IP do Servidor antes de entrar/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("voce@email.com"), {
      target: { value: "mobile@finflow.app" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••"), {
      target: { value: "Password123" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Entrar no FinFlow" }).closest("form")!);

    expect(screen.getByRole("dialog", { name: "Configurar Servidor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modo Local (Apenas PC)" })).toBeDisabled();
  });
});
