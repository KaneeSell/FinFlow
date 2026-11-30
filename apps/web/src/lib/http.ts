export interface CapacitorHttpResponse {
  status: number;
  headers: Record<string, string>;
  data: unknown;
  url: string;
}

export interface CapacitorHttpOptions {
  url: string;
  method: string;
  headers?: Record<string, string>;
  data?: unknown;
  connectTimeout?: number;
  readTimeout?: number;
  responseType?: "json" | "text";
}

export interface CapacitorHttpPlugin {
  request: (options: CapacitorHttpOptions) => Promise<CapacitorHttpResponse>;
}

declare global {
  interface Window {
    Capacitor?: {
      getPlatform?: () => string;
      isNativePlatform?: () => boolean;
      Plugins?: {
        CapacitorHttp?: CapacitorHttpPlugin;
      };
    };
  }
}

export interface UnifiedHttpResponse {
  ok: boolean;
  status: number;
  json: <T = unknown>() => Promise<T>;
  text: () => Promise<string>;
}

const CANONICAL_HEADER_NAMES: Record<string, string> = {
  accept: "Accept",
  authorization: "Authorization",
  "content-type": "Content-Type",
};

/**
 * Converts any `HeadersInit` into a plain object with canonical header names.
 * Necessary because `new Headers()` serializes to `{}` across native Capacitor bridges.
 */
export function normalizeHeadersRecord(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;

  const setCanonical = (rawKey: string, value: string) => {
    const key = CANONICAL_HEADER_NAMES[rawKey.toLowerCase()] ?? rawKey;
    out[key] = value;
  };

  if (headers instanceof Headers) {
    headers.forEach((value, key) => setCanonical(key, value));
  } else if (Array.isArray(headers)) {
    for (const [key, value] of headers) {
      setCanonical(key, value);
    }
  } else {
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined) {
        setCanonical(key, String(value));
      }
    }
  }

  return out;
}

/**
 * Translates low-level WebView `Failed to fetch` or Android Java network exceptions
 * into an actionable Portuguese error mentioning the attempted server URL.
 */
export function formatNetworkError(url: string, err: unknown): Error {
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const isNetworkFailure =
    /failed to fetch|networkerror|load failed|network request failed|err_cleartext|err_failed|connectexception|sockettimeout|unknownhost|econnrefused|ehostunreach|enetunreach/i.test(
      rawMessage
    ) || rawMessage.trim() === "";

  let target = url;
  try {
    target = new URL(url).origin;
  } catch {
    // Keep raw url string when invalid
  }

  if (isNetworkFailure) {
    return new Error(
      `Não foi possível conectar ao servidor (${target}). Verifique se o IP:Porta está correto, se o celular está no mesmo Wi-Fi ou Radmin VPN, e se a porta está liberada no Firewall.`
    );
  }

  return new Error(rawMessage);
}

function getNativeCapacitorHttp(): CapacitorHttpPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = window.Capacitor;
  if (!cap) return null;
  const isNative = cap.isNativePlatform?.() === true || cap.getPlatform?.() === "android";
  const plugin = cap.Plugins?.CapacitorHttp;
  if (isNative && typeof plugin?.request === "function") {
    return plugin;
  }
  return null;
}

export async function httpRequest(
  url: string,
  options: {
    method?: string;
    headers?: HeadersInit;
    body?: string;
    timeoutMs?: number;
  } = {}
): Promise<UnifiedHttpResponse> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = normalizeHeadersRecord(options.headers);
  const nativeHttp = getNativeCapacitorHttp();

  if (nativeHttp) {
    let data: unknown = undefined;
    if (options.body !== undefined) {
      const contentType = headers["Content-Type"] ?? "";
      if (contentType.includes("application/json")) {
        try {
          data = JSON.parse(options.body);
        } catch {
          data = options.body;
        }
      } else {
        data = options.body;
      }
    }

    try {
      const nativeRes = await nativeHttp.request({
        url,
        method,
        headers,
        ...(data !== undefined ? { data } : {}),
        connectTimeout: 8000,
        readTimeout: options.timeoutMs ?? 15000,
      });

      const status = typeof nativeRes.status === "number" ? nativeRes.status : 0;
      const rawData = nativeRes.data;

      return {
        ok: status >= 200 && status < 300,
        status,
        json: async <T = unknown>() => {
          if (typeof rawData === "string") {
            return (rawData.trim() ? JSON.parse(rawData) : {}) as T;
          }
          return (rawData ?? {}) as T;
        },
        text: async () => {
          if (typeof rawData === "string") return rawData;
          return rawData != null ? JSON.stringify(rawData) : "";
        },
      };
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code !== "UNIMPLEMENTED") {
        throw formatNetworkError(url, err);
      }
    }
  }

  try {
    const fetchInit: RequestInit = {
      method,
      headers,
      ...(options.body !== undefined ? { body: options.body } : {}),
    };
    const res = await fetch(url, fetchInit);
    return {
      ok: res.ok,
      status: res.status,
      json: async <T = unknown>() => (await res.json()) as T,
      text: async () => await res.text(),
    };
  } catch (err) {
    throw formatNetworkError(url, err);
  }
}
