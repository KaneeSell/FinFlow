import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_PERMISSIONS = [
  "android.permission.INTERNET",
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.REQUEST_INSTALL_PACKAGES",
];

export const NETWORK_SECURITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;

/**
 * Patches an AndroidManifest.xml string to allow cleartext HTTP traffic
 * to LAN/VPN servers (fixes WebView `Failed to fetch` on self-hosted servers),
 * wires `@xml/network_security_config`, and ensures required permissions are declared.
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

  if (!updated.includes("android:networkSecurityConfig")) {
    updated = updated.replace(
      /<application\b/,
      '<application android:networkSecurityConfig="@xml/network_security_config"'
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

/**
 * Writes `res/xml/network_security_config.xml` and patches `AndroidManifest.xml`
 * inside the given Android `src/main` directory. Returns `{ patched: boolean }`.
 * @param {string} androidMainDir
 * @returns {{ patched: boolean }}
 */
export function applyAndroidNetworkConfig(androidMainDir) {
  const manifestPath = path.join(androidMainDir, "AndroidManifest.xml");
  if (!fs.existsSync(manifestPath)) {
    return { patched: false };
  }

  const xmlDir = path.join(androidMainDir, "res", "xml");
  fs.mkdirSync(xmlDir, { recursive: true });
  const networkConfigPath = path.join(xmlDir, "network_security_config.xml");
  fs.writeFileSync(networkConfigPath, NETWORK_SECURITY_CONFIG_XML, "utf8");

  const raw = fs.readFileSync(manifestPath, "utf8");
  const patched = patchAndroidManifestXml(raw);
  if (patched !== raw) {
    fs.writeFileSync(manifestPath, patched, "utf8");
  }

  return { patched: true };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const androidMainDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../android/app/src/main"
  );
  const res = applyAndroidNetworkConfig(androidMainDir);
  if (res.patched) {
    console.log(`Configured Android network security & manifest in ${androidMainDir}`);
  } else {
    console.log(`Skipping manifest patch (not found in ${androidMainDir})`);
  }
}
