import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import capacitorConfig from "../../mobile/capacitor.config.js";

describe("Mobile Android Connectivity & CORS/Manifest Guards", () => {
  let app: FastifyInstance;
  let tempDir: string;

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "finflow-mobile-conn-"));
    const dbUrl = `file:${path.join(tempDir, "mobile.db").replace(/\\/g, "/")}`;
    app = await buildApp({
      databaseUrl: dbUrl,
      jwtSecret: "mobile-connectivity-secret-32-chars",
      mode: "test",
      runtimeHost: "0.0.0.0",
      rateLimitMax: 1000,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("configures Capacitor with http scheme, mixed content allowed, and disabled GET interceptor", () => {
    expect(capacitorConfig.server?.androidScheme).toBe("http");
    expect(capacitorConfig.android?.allowMixedContent).toBe(true);
    expect(capacitorConfig.plugins?.CapacitorHttp?.enabled).toBe(false);
  });

  it("writes network_security_config.xml and patches AndroidManifest.xml cleanly", async () => {
    const mod = await import("../../mobile/scripts/configure-android-manifest.mjs");
    const sandboxMain = path.join(tempDir, "android", "app", "src", "main");
    fs.mkdirSync(sandboxMain, { recursive: true });
    const manifestFile = path.join(sandboxMain, "AndroidManifest.xml");
    fs.writeFileSync(
      manifestFile,
      `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
    </application>
    <uses-permission android:name="android.permission.INTERNET" />
</manifest>`,
      "utf8"
    );

    const first = mod.applyAndroidNetworkConfig(sandboxMain);
    expect(first.patched).toBe(true);

    const secConfigPath = path.join(sandboxMain, "res", "xml", "network_security_config.xml");
    expect(fs.existsSync(secConfigPath)).toBe(true);
    expect(fs.readFileSync(secConfigPath, "utf8")).toContain('cleartextTrafficPermitted="true"');

    const patchedManifest = fs.readFileSync(manifestFile, "utf8");
    expect(patchedManifest).toContain('android:usesCleartextTraffic="true"');
    expect(patchedManifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');
    expect(patchedManifest).toContain("android.permission.REQUEST_INSTALL_PACKAGES");

    // Re-running is idempotent
    const second = mod.applyAndroidNetworkConfig(sandboxMain);
    expect(second.patched).toBe(true);
    expect(fs.readFileSync(manifestFile, "utf8")).toBe(patchedManifest);
  });

  it("permits cross-origin Capacitor WebView headers, Private Network preflight, and full mobile CRUD lifecycle", async () => {
    for (const origin of ["http://localhost", "https://localhost", "capacitor://localhost"]) {
      const preflight = await app.inject({
        method: "OPTIONS",
        url: "/api/v1/auth/login",
        headers: {
          origin,
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type,authorization",
          "access-control-request-private-network": "true",
        },
      });
      expect(preflight.statusCode).toBe(204);
      expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
      expect(preflight.headers["access-control-allow-private-network"]).toBe("true");
    }

    const health = await app.inject({
      method: "GET",
      url: "/health",
      headers: { origin: "http://localhost" },
    });
    expect(health.statusCode).toBe(200);
    expect(health.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(health.headers["strict-transport-security"]).toBeUndefined();

    // Full mobile CRUD cycle (register -> create tx -> update -> delete)
    const reg = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      headers: { origin: "http://localhost" },
      payload: {
        name: "Android User",
        email: "android-e2e@finflow.dev",
        password: "Password123",
      },
    });
    expect(reg.statusCode).toBe(201);
    const token = reg.json().accessToken;

    const accs = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: { origin: "http://localhost", authorization: `Bearer ${token}` },
    });
    const accId = accs.json()[0].id;

    const txCreate = await app.inject({
      method: "POST",
      url: "/api/v1/transactions",
      headers: { origin: "http://localhost", authorization: `Bearer ${token}` },
      payload: {
        accountId: accId,
        title: "Almoço Mobile",
        type: "EXPENSE",
        amountCents: 3500,
        date: "2026-11-30",
        status: "PAID",
      },
    });
    expect(txCreate.statusCode).toBe(201);
    const txId = txCreate.json().id;

    const txPatch = await app.inject({
      method: "PATCH",
      url: `/api/v1/transactions/${txId}`,
      headers: { origin: "http://localhost", authorization: `Bearer ${token}` },
      payload: { title: "Almoço Mobile Editado" },
    });
    expect(txPatch.statusCode).toBe(200);
    expect(txPatch.json().title).toBe("Almoço Mobile Editado");

    const txDelete = await app.inject({
      method: "DELETE",
      url: `/api/v1/transactions/${txId}`,
      headers: { origin: "http://localhost", authorization: `Bearer ${token}` },
    });
    expect(txDelete.statusCode).toBe(204);
  });
});
