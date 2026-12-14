"""
Local Whisper subtitle generator using faster-whisper (CTranslate2).
Outputs strict JSON with word-grouped subtitle cues (3-5 words per cue) for 9:16 Reels.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from faster_whisper import WhisperModel


def main() -> int:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: whisper_transcribe.py <audio_path> [lang]"}))
        return 1

    audio_path = Path(sys.argv[1])
    if not audio_path.exists():
        print(json.dumps({"error": f"Audio file not found: {audio_path}"}))
        return 1

    lang_arg = sys.argv[2] if len(sys.argv) > 2 else "en"
    lang = "hi" if lang_arg.lower().startswith("hi") else "en"

    model = WhisperModel("tiny", device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        str(audio_path),
        language=lang,
        word_timestamps=True,
        vad_filter=True,
    )

    cues = []
    for seg in segments:
        words = getattr(seg, "words", None) or []
        if words:
            chunk = []
            for w in words:
                chunk.append(w)
                if len(chunk) >= 5 or w.word.strip().endswith((".", "!", "?", ",")):
                    text = "".join(item.word for item in chunk).strip()
                    if text:
                        cues.append(
                            {
                                "startSec": round(float(chunk[0].start), 2),
                                "endSec": round(float(chunk[-1].end), 2),
                                "text": text,
                            }
                        )
                    chunk = []
            if chunk:
                text = "".join(item.word for item in chunk).strip()
                if text:
                    cues.append(
                        {
                            "startSec": round(float(chunk[0].start), 2),
                            "endSec": round(float(chunk[-1].end), 2),
                            "text": text,
                        }
                    )
        else:
            text = seg.text.strip()
            if text:
                cues.append(
                    {
                        "startSec": round(float(seg.start), 2),
                        "endSec": round(float(seg.end), 2),
                        "text": text,
                    }
                )

    print(
        json.dumps(
            {
                "engine": "faster-whisper:tiny",
                "language": getattr(info, "language", lang),
                "segments": cues,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
