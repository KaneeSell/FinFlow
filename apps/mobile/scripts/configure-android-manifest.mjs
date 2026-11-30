import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_PERMISSIONS = [
  "android.permission.INTERNET",
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.REQUEST_INSTALL_PACKAGES",
];

/**
 * Patches an AndroidManifest.xml string to allow cleartext HTTP traffic
 * to LAN/VPN servers (fixes WebView `Failed to fetch` on self-hosted servers)
 * and ensures required network/APK-install permissions are declared.
 * @param {string} xml
 * @returns {string}
 */
export function patchAndroidManifestXml(xml) {
  let updated = xml;

  if (!updated.includes("android:usesCleartextTraffic")) {
    updated = updated.replace(
      /<application\b/,
      '<application android:usesCleartextTraffic="true"'
    );
  } else {
    updated = updated.replace(
      /android:usesCleartextTraffic="(?:false|true)"/,
      'android:usesCleartextTraffic="true"'
    );
  }

  for (const permission of REQUIRED_PERMISSIONS) {
    if (!updated.includes(permission)) {
      updated = updated.replace(
        /<\/manifest>/,
        `    <uses-permission android:name="${permission}" />\n</manifest>`
      );
    }
  }

  return updated;
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const manifestPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../android/app/src/main/AndroidManifest.xml"
  );
  if (fs.existsSync(manifestPath)) {
    const raw = fs.readFileSync(manifestPath, "utf8");
    const patched = patchAndroidManifestXml(raw);
    if (patched !== raw) {
      fs.writeFileSync(manifestPath, patched, "utf8");
      console.log(`Patched AndroidManifest.xml at ${manifestPath}`);
    } else {
      console.log("AndroidManifest.xml already configured for cleartext HTTP and permissions.");
    }
  } else {
    console.log(`Skipping manifest patch (not found at ${manifestPath})`);
  }
}
