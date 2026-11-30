import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.finflow.app",
  appName: "FinFlow",
  webDir: "../web/dist",
  server: {
    androidScheme: "http",
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    CapacitorHttp: {
      // Disabled because @capacitor/android's GET fetch interceptor forwards null HTTP status-line keys
      // into WebResourceResponse, aborting WebView fetch with ERR_FAILED. FinFlow invokes the native
      // Capacitor.Plugins.CapacitorHttp.request() bridge directly instead.
      enabled: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#09090b",
    },
    Keyboard: {
      resize: "body",
    },
  },
};

export default config;
