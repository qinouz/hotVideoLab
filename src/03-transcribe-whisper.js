#!/usr/bin/env node

import path from "node:path";
import {
  assertReadableFile,
  basenameWithoutExt,
  outputPathForId
} from "./lib/file-store.js";
import { transcribeWhisper } from "./lib/whisper.js";

function printUsage() {
  console.log("Usage: node src/03-transcribe-whisper.js data/audio/topic-001.mp3");
}

async function main() {
  const audioPath = process.argv[2];
  if (!audioPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const absoluteAudioPath = await assertReadableFile(audioPath, "audio file");
  const id = basenameWithoutExt(absoluteAudioPath);
  const outputPath = outputPathForId("transcripts", id, ".json");

  await transcribeWhisper({
    audioPath: absoluteAudioPath,
    outputPath
  });

  console.log(`Generated transcript: ${path.relative(process.cwd(), outputPath)}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
