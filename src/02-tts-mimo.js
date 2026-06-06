#!/usr/bin/env node

import path from "node:path";
import { assertReadableFile, outputPathForId, readJson } from "./lib/file-store.js";
import { getMimoTtsOutputExtension, synthesizeMimoTts } from "./lib/mimo-tts.js";

function printUsage() {
  console.log("Usage: node src/02-tts-mimo.js data/scripts/topic-001.json");
}

async function main() {
  const scriptPath = process.argv[2];
  if (!scriptPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const absoluteScriptPath = await assertReadableFile(scriptPath, "script JSON");
  const script = await readJson(absoluteScriptPath);

  if (!script.id || typeof script.id !== "string") {
    throw new Error("script.id must be a non-empty string.");
  }
  if (!script.voiceover || typeof script.voiceover !== "string") {
    throw new Error("script.voiceover must be a non-empty string.");
  }

  const outputPath = outputPathForId("audio", script.id, getMimoTtsOutputExtension());
  await synthesizeMimoTts({
    text: script.voiceover,
    outputPath
  });

  console.log(`Generated audio: ${path.relative(process.cwd(), outputPath)}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
