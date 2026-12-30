import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const targetPath = path.resolve(process.cwd(), ".dev.vars");

if (fs.existsSync(targetPath)) {
  console.log(".dev.vars already exists; leaving it untouched.");
  process.exit(0);
}

const ecdh = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const pubRaw = ecdh.publicKey.export({ format: "jwk" });
const xBuf = Buffer.from(pubRaw.x, "base64url");
const yBuf = Buffer.from(pubRaw.y, "base64url");
const uncompressed = Buffer.concat([Buffer.from([0x04]), xBuf, yBuf]);
const vapidPublicKey = uncompressed.toString("base64url");

const privPkcs8 = ecdh.privateKey.export({ type: "pkcs8", format: "der" });
const vapidPrivateKey = privPkcs8.toString("base64url");

const pairingToken = `ARW-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
const deviceApiKey = crypto.randomBytes(24).toString("base64url");
const demoPin = "2026";

const content = [
  "# Auto-generated local development secrets (gitignored)",
  `PAIRING_TOKEN=${pairingToken}`,
  `DEVICE_API_KEY=${deviceApiKey}`,
  `DEMO_PIN=${demoPin}`,
  `VAPID_PUBLIC_KEY=${vapidPublicKey}`,
  `VAPID_PRIVATE_KEY=${vapidPrivateKey}`,
  `VAPID_SUBJECT=https://arawmatic-app.digitalmavira.workers.dev`,
  "",
  "# Optional backup email providers (uncomment and fill to enable):",
  "# RESEND_API_KEY=",
  "# BREVO_API_KEY=",
  "# EMAIL_FROM=Arawmatic Alerts <alerts@arawmatic.local>",
  "",
].join("\n");

fs.writeFileSync(targetPath, content, { encoding: "utf8", mode: 0o600 });
console.log("Generated .dev.vars with fresh VAPID P-256 keypair and local dev secrets.");
console.log(`Local PAIRING_TOKEN: ${pairingToken}`);
console.log(`Local DEMO_PIN: ${demoPin}`);
