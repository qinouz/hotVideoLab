#!/usr/bin/env python
import argparse
import json
import os
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel


SENTENCE_RE = re.compile(r"[^。！？!?；;\n]+[。！？!?；;]?")


def parse_args():
    parser = argparse.ArgumentParser(
        description="Transcribe audio with faster-whisper and output scene-friendly JSON timestamps."
    )
    parser.add_argument(
        "audio",
        nargs="?",
        default=os.getenv("WHISPER_AUDIO_INPUT"),
        help="Input audio file. Defaults to WHISPER_AUDIO_INPUT.",
    )
    parser.add_argument(
        "output",
        nargs="?",
        default=os.getenv("WHISPER_TRANSCRIPT_OUTPUT"),
        help="Output JSON file. Defaults to WHISPER_TRANSCRIPT_OUTPUT.",
    )
    parser.add_argument(
        "--model",
        default=os.getenv("WHISPER_MODEL", "small"),
        help="Whisper model size or local model path. Default: small.",
    )
    parser.add_argument(
        "--language",
        default=os.getenv("WHISPER_LANGUAGE", "zh"),
        help="Language code. Default: zh.",
    )
    parser.add_argument(
        "--device",
        default=os.getenv("WHISPER_DEVICE", "auto"),
        help="Device: auto, cpu, cuda. Default: auto.",
    )
    parser.add_argument(
        "--compute-type",
        default=os.getenv("WHISPER_COMPUTE_TYPE", "default"),
        help="Compute type, for example default, int8, float16. Default: default.",
    )
    parser.add_argument(
        "--beam-size",
        type=int,
        default=int(os.getenv("WHISPER_BEAM_SIZE", "5")),
        help="Beam size. Default: 5.",
    )
    parser.add_argument(
        "--no-vad",
        action="store_true",
        default=os.getenv("WHISPER_NO_VAD", "").lower() in {"1", "true", "yes"},
        help="Disable VAD filtering.",
    )
    parser.add_argument(
        "--no-split-sentences",
        action="store_true",
        help="Keep faster-whisper segments as-is instead of splitting by sentence punctuation.",
    )
    return parser.parse_args()


def main():
    args = parse_args()
    if not args.audio or not args.output:
        print(
            "Usage: python tools/whisper_transcribe.py <audioFile> <outputFile>",
            file=sys.stderr,
        )
        return 1

    audio_path = Path(args.audio).resolve()
    output_path = Path(args.output).resolve()

    if not audio_path.is_file():
        print(f"Audio file does not exist: {audio_path}", file=sys.stderr)
        return 1

    model = WhisperModel(
        args.model,
        device=args.device,
        compute_type=args.compute_type,
    )

    segments, _info = model.transcribe(
        str(audio_path),
        language=args.language or None,
        beam_size=args.beam_size,
        vad_filter=not args.no_vad,
    )

    transcript = []
    for segment in segments:
        text = normalize_text(segment.text)
        if not text:
            continue

        if args.no_split_sentences:
            transcript.append(make_item(segment.start, segment.end, text))
        else:
            transcript.extend(split_segment_by_sentence(segment.start, segment.end, text))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(transcript, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # The Node adapter also accepts JSON on stdout.
    print(json.dumps(transcript, ensure_ascii=False))
    return 0


def normalize_text(text):
    return re.sub(r"\s+", "", (text or "").strip())


def split_segment_by_sentence(start, end, text):
    parts = [match.group(0).strip() for match in SENTENCE_RE.finditer(text)]
    parts = [part for part in parts if part]

    if len(parts) <= 1:
        return [make_item(start, end, text)]

    duration = max(0.0, end - start)
    weights = [max(1, len(part)) for part in parts]
    total_weight = sum(weights)

    items = []
    cursor = start
    for index, part in enumerate(parts):
        if index == len(parts) - 1:
            part_end = end
        else:
            part_end = cursor + duration * (weights[index] / total_weight)
        items.append(make_item(cursor, part_end, part))
        cursor = part_end

    return items


def make_item(start, end, text):
    return {
        "start": round(float(start), 2),
        "end": round(float(end), 2),
        "text": text,
    }


if __name__ == "__main__":
    raise SystemExit(main())
