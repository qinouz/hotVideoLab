import fs from "node:fs";
import path from "node:path";

let envLoaded = false;

export function loadEnvFile(envPath = path.resolve(process.cwd(), ".env")) {
  if (envLoaded) return;
  envLoaded = true;

  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getEnv(name, fallback = "") {
  loadEnvFile();
  return process.env[name] || fallback;
}

export function requireEnv(name, helpText) {
  const value = getEnv(name);
  if (!value) {
    throw new Error(
      [
        `Missing environment variable: ${name}`,
        helpText ? `\n${helpText}` : ""
      ].join("")
    );
  }
  return value;
}
