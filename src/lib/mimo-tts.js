import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getEnv } from "./config.js";
import { ensureDir } from "./file-store.js";

const execFileAsync = promisify(execFile);
const DEFAULT_MIMO_TTS_URL = "https://api.xiaomimimo.com/v1/chat/completions";

export function getMimoTtsOutputExtension() {
  const format = getMimoTtsFormat();
  if (format === "mpeg") return ".mp3";
  return `.${format}`;
}

export async function synthesizeMimoTts({ text, outputPath }) {
  if (!text || typeof text !== "string") {
    throw new Error("script.voiceover must be a non-empty string.");
  }
  if (!outputPath) {
    throw new Error("outputPath is required.");
  }

  await ensureDir(path.dirname(outputPath));

  const command = getEnv("MIMO_TTS_COMMAND").trim();
  if (command) {
    return synthesizeByCommand({ command, text, outputPath });
  }

  const apiKey = getEnv("MIMO_API_KEY").trim();
  if (apiKey) {
    return synthesizeByMimoV25Http({
      apiKey,
      url: getEnv("MIMO_TTS_URL").trim() || DEFAULT_MIMO_TTS_URL,
      model: getEnv("MIMO_TTS_MODEL").trim() || "mimo-v2.5-tts",
      voice: getEnv("MIMO_TTS_VOICE").trim() || "mimo_default",
      format: getMimoTtsFormat(),
      style: getEnv("MIMO_TTS_STYLE").trim(),
      text,
      outputPath
    });
  }

  const url = getEnv("MIMO_TTS_URL").trim();
  if (url) {
    return synthesizeByLegacyBinaryHttp({
      url,
      voice: getEnv("MIMO_TTS_VOICE").trim(),
      text,
      outputPath
    });
  }

  throw new Error(
    [
      "Mimo TTS is not configured.",
      "Set MIMO_API_KEY for Xiaomi MiMo V2.5 HTTP mode, or MIMO_TTS_COMMAND for command mode.",
      "For custom binary HTTP mode, set MIMO_TTS_URL without MIMO_API_KEY.",
      "See .env.example for the expected variables."
    ].join("\n")
  );
}

async function synthesizeByMimoV25Http({
  apiKey,
  url,
  model,
  voice,
  format,
  style,
  text,
  outputPath
}) {
  const messages = [];
  if (style) {
    messages.push({
      role: "user",
      content: style
    });
  }
  messages.push({
    role: "assistant",
    content: text
  });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": apiKey
    },
    body: JSON.stringify({
      model,
      messages,
      audio: {
        format,
        voice
      },
      stream: false
    })
  });

  if (!response.ok) {
    const message = await response.text().catch(() => "");
    throw new Error(
      `MiMo V2.5 TTS request failed: ${response.status} ${response.statusText}\n${message}`
    );
  }

  const payload = await response.json().catch((error) => {
    throw new Error(`MiMo V2.5 TTS response is not valid JSON: ${error.message}`);
  });

  const audioData = payload?.choices?.[0]?.message?.audio?.data;
  if (!audioData || typeof audioData !== "string") {
    throw new Error(
      `MiMo V2.5 TTS response did not include choices[0].message.audio.data. Raw response: ${JSON.stringify(payload)}`
    );
  }

  const audio = Buffer.from(audioData, "base64");
  if (audio.length === 0) {
    throw new Error("MiMo V2.5 TTS returned empty audio data.");
  }

  await fs.writeFile(outputPath, audio);
  return outputPath;
}

async function synthesizeByLegacyBinaryHttp({ url, voice, text, outputPath }) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text, voice })
  });

  if (!response.ok) {
    const message = await response.text().catch(() => "");
    throw new Error(
      `Custom Mimo TTS HTTP request failed: ${response.status} ${response.statusText}\n${message}`
    );
  }

  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length === 0) {
    throw new Error("Custom Mimo TTS returned an empty audio response.");
  }

  await fs.writeFile(outputPath, audio);
  return outputPath;
}

function getMimoTtsFormat() {
  return (getEnv("MIMO_TTS_FORMAT").trim() || "mp3").replace(/^\./, "").toLowerCase();
}

async function synthesizeByCommand({ command, text, outputPath }) {
  // TODO: Replace this generic adapter once the exact mimo CLI format is known.
  // Current convention:
  // - {textFile} is replaced with a temporary UTF-8 file containing the voiceover.
  // - {outputFile} is replaced with the desired mp3 output path.
  // - {voice} is replaced with MIMO_TTS_VOICE.
  // Example:
  // MIMO_TTS_COMMAND="mimo-tts --text-file {textFile} --voice {voice} --out {outputFile}"
  if (!command.includes("{outputFile}")) {
    throw new Error(
      [
        "MIMO_TTS_COMMAND is configured, but command mode still needs an output placeholder.",
        "Use {outputFile} for the generated mp3 path.",
        "Optional placeholders: {textFile}, {voice}.",
        "TODO: after you provide the real mimo command format, update src/lib/mimo-tts.js if needed."
      ].join("\n")
    );
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "hot-video-lab-mimo-"));
  const textFile = path.join(tempDir, "voiceover.txt");
  await fs.writeFile(textFile, text, "utf8");

  const voice = getEnv("MIMO_TTS_VOICE").trim();
  const rendered = command
    .replaceAll("{textFile}", textFile)
    .replaceAll("{outputFile}", outputPath)
    .replaceAll("{voice}", voice);

  await runShellCommand(rendered, {
    MIMO_TTS_TEXT: text,
    MIMO_TTS_TEXT_FILE: textFile,
    MIMO_TTS_OUTPUT: outputPath,
    MIMO_TTS_VOICE: voice
  });

  const stat = await fs.stat(outputPath).catch(() => null);
  if (!stat || stat.size === 0) {
    throw new Error(`Mimo command did not create a non-empty mp3: ${outputPath}`);
  }

  return outputPath;
}

async function runShellCommand(command, extraEnv) {
  const isWindows = process.platform === "win32";
  const shell = isWindows ? "cmd.exe" : "/bin/sh";
  const args = isWindows ? ["/d", "/s", "/c", command] : ["-c", command];

  await execFileAsync(shell, args, {
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024
  });
}
