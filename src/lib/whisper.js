import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getEnv } from "./config.js";
import { ensureDir } from "./file-store.js";

const execFileAsync = promisify(execFile);

export async function transcribeWhisper({ audioPath, outputPath }) {
  if (!audioPath) {
    throw new Error("audioPath is required.");
  }
  if (!outputPath) {
    throw new Error("outputPath is required.");
  }

  const command = getEnv("WHISPER_COMMAND").trim();
  if (!command) {
    throw new Error(
      [
        "Whisper is not configured.",
        "Set WHISPER_COMMAND, for example:",
        "WHISPER_COMMAND=\"python whisper_transcribe.py\"",
        "",
        "The command adapter expects JSON transcript output on stdout.",
        "It also passes these environment variables:",
        "WHISPER_AUDIO_INPUT, WHISPER_TRANSCRIPT_OUTPUT."
      ].join("\n")
    );
  }

  await ensureDir(path.dirname(outputPath));

  const rendered = command
    .replaceAll("{audioFile}", audioPath)
    .replaceAll("{outputFile}", outputPath);

  const { stdout } = await runShellCommand(rendered, {
    WHISPER_AUDIO_INPUT: audioPath,
    WHISPER_TRANSCRIPT_OUTPUT: outputPath
  });

  let transcript = await readTranscriptFromOutputOrFile(stdout, outputPath);
  transcript = normalizeTranscript(transcript);

  await fs.writeFile(outputPath, `${JSON.stringify(transcript, null, 2)}\n`, "utf8");
  return transcript;
}

async function readTranscriptFromOutputOrFile(stdout, outputPath) {
  const trimmed = stdout.trim();
  if (trimmed) {
    try {
      return JSON.parse(trimmed);
    } catch (error) {
      throw new Error(`WHISPER_COMMAND stdout is not valid JSON: ${error.message}`);
    }
  }

  const rawFile = await fs.readFile(outputPath, "utf8").catch(() => "");
  if (!rawFile.trim()) {
    throw new Error(
      [
        "WHISPER_COMMAND did not return transcript JSON on stdout or write output file.",
        "Use stdout JSON, or write to WHISPER_TRANSCRIPT_OUTPUT / {outputFile}."
      ].join("\n")
    );
  }

  try {
    return JSON.parse(rawFile);
  } catch (error) {
    throw new Error(`Whisper output file is not valid JSON: ${error.message}`);
  }
}

function normalizeTranscript(transcript) {
  if (!Array.isArray(transcript)) {
    throw new Error("Whisper transcript must be a JSON array.");
  }

  return transcript.map((item, index) => {
    const start = Number(item.start);
    const end = Number(item.end);
    const text = typeof item.text === "string" ? item.text.trim() : "";

    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      throw new Error(`Invalid transcript time range at index ${index}.`);
    }
    if (!text) {
      throw new Error(`Missing transcript text at index ${index}.`);
    }

    return {
      start: roundTime(start),
      end: roundTime(end),
      text
    };
  });
}

function roundTime(value) {
  return Math.round(value * 100) / 100;
}

async function runShellCommand(command, extraEnv) {
  const isWindows = process.platform === "win32";
  const shell = isWindows ? "cmd.exe" : "/bin/sh";
  const args = isWindows ? ["/d", "/s", "/c", command] : ["-c", command];

  return execFileAsync(shell, args, {
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024
  });
}
