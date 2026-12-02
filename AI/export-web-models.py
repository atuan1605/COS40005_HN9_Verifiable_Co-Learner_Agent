"""Package the existing trained models for browser inference without retraining."""

from gzip import compress
import json
from pathlib import Path
import re
from unicodedata import combining

from inference.artifacts import (
    ACTIVITY_MANIFEST_PATH,
    AI_ROOT,
    FORECAST_MANIFEST_PATH,
    MANIFEST_PATH,
    load_activity_artifact,
    load_forecast_artifact,
    load_prompt_artifact,
)
from inference.service import MAX_PROMPT_LENGTH
from keystroke_data import BIN_SECONDS, WINDOW_BINS


def combining_mark_pattern() -> str:
    # JavaScript's Unicode Mark category is wider than Python's combining().
    # Generate ranges for exactly the code points the training pipeline strips.
    ranges: list[tuple[int, int]] = []
    for codepoint in range(0x110000):
        if not combining(chr(codepoint)):
            continue
        if ranges and ranges[-1][1] == codepoint - 1:
            ranges[-1] = (ranges[-1][0], codepoint)
        else:
            ranges.append((codepoint, codepoint))
    return "[" + "".join(
        f"\\u{{{start:x}}}" if start == end else f"\\u{{{start:x}}}-\\u{{{end:x}}}"
        for start, end in ranges
    ) + "]"


def main() -> None:
    output = AI_ROOT.parent / "web" / "public" / "ml"
    prompt_metadata, prompt = load_prompt_artifact(AI_ROOT, MANIFEST_PATH)
    activity_metadata, activity = load_activity_artifact(AI_ROOT, ACTIVITY_MANIFEST_PATH)
    forecast_metadata, forecast = load_forecast_artifact(AI_ROOT, FORECAST_MANIFEST_PATH)
    if prompt is None or activity is None or forecast is None:
        raise ValueError("All three validated training artifacts are required.")

    prompt_version = prompt_metadata["modelVersion"]
    if not re.fullmatch(r"[a-z0-9-]+", prompt_version):
        raise ValueError("Invalid prompt artifact version.")
    # Nuxt serves .gz URLs with Content-Encoding: gzip. Use a binary asset
    # extension so the browser receives the gzip bytes for explicit decoding.
    prompt_weights = f"{prompt_version}.bin"
    models = {
        "prompt": {
            "modelVersion": prompt_version,
            "weights": prompt_weights,
            "combiningMarkPattern": combining_mark_pattern(),
            "featureCount": len(prompt.idf),
            "maxLength": MAX_PROMPT_LENGTH,
            "intercept": prompt.intercept,
            "threshold": prompt.threshold,
        },
        "window": {"bins": WINDOW_BINS, "binSeconds": BIN_SECONDS},
    }
    for key, metadata, model in (
        ("activity", activity_metadata, activity),
        ("forecast", forecast_metadata, forecast),
    ):
        models[key] = {
            "modelVersion": metadata["modelVersion"],
            "mean": model.mean.tolist(),
            "scale": model.scale.tolist(),
            "coefficients": model.coefficients.tolist(),
            "intercept": model.intercept,
            "threshold": model.threshold,
        }

    output.mkdir(parents=True, exist_ok=True)
    # The browser reads both little-endian float64 arrays from one gzip file.
    weights = prompt.idf.astype("<f8").tobytes() + prompt.coefficients.astype("<f8").tobytes()
    (output / prompt_weights).write_bytes(compress(weights, compresslevel=9, mtime=0))
    (output / "models.json").write_text(json.dumps(models, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
