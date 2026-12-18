#!/usr/bin/env python3
# Copyright (c) 2026 Analog Devices, Inc.
"""Extract runtime facts from text-output TFLM firmware.

Two output formats are recognised:

* The ordinary ``com.analog.zephyr.workspace.tflm`` template prints arena use,
  one ``Test N`` line per invocation, an optional template-provided cycle
  summary, and a final ``Done`` line.
* Text-output profiling templates, such as the Alif profiling template, print
  arena use, one ``Inference N: <cycles> cycles, <ns> ns`` line per dataset
  sample, and an ``Inferences: N`` summary once the dataset is exhausted.

This parser deliberately leaves predictions and pass/fail results
uninterpreted. Neither format establishes accuracy for the model.
"""

import argparse
import json
import os
import re
import sys


NOTICE = (
    "Zephelin AI profiler is not available for this workspace, hence AI inference "
    "report lacks accuracy data, per-layer timing and user data set is not exercised"
)


INFERENCE_LINE = re.compile(r"\bInference\s+(\d+):\s*(\d+)\s+cycles,\s*(\d+)\s+ns\b")
INFERENCE_SUMMARY = re.compile(r"\bInferences:\s*(\d+)\b")


def _stats(values):
    """Mean, min, max and sample standard deviation (with two or more samples)."""
    if not values:
        return None
    mean = sum(values) / len(values)
    stats = {"mean": mean, "min": min(values), "max": max(values)}
    if len(values) >= 2:
        stats["stdev"] = (sum((v - mean) ** 2 for v in values) / (len(values) - 1)) ** 0.5
    return stats


def _analyze_inference_log(text, base, expected, warmup=0):
    """Complete the result for the per-inference format used by profiling templates.

    The run is complete when the summary line follows the last inference line,
    the inference numbers run 1..N without gaps, and the summary agrees with N
    (and with ``expected`` when the caller knows the dataset length).
    Completeness uses the full sequence; the statistics exclude the first
    ``warmup`` inferences, as ``analyze_tef.py`` does.
    """
    lines = list(INFERENCE_LINE.finditer(text))
    indices = [int(m.group(1)) for m in lines]
    cycles = [int(m.group(2)) for m in lines]
    latency_ns = [int(m.group(3)) for m in lines]
    summary = None
    for m in INFERENCE_SUMMARY.finditer(text):
        if not lines or m.start() > lines[-1].end():
            summary = m
    reported = int(summary.group(1)) if summary else None
    skip = min(max(warmup or 0, 0), len(indices))
    complete = (base.pop("_identity_matches")
                and bool(indices) and indices == list(range(1, len(indices) + 1))
                and reported == len(indices)
                and (expected is None or reported == expected))
    base.update({
        "output_format": "inference_log",
        "observed_inferences": len(indices),
        "inference_indices": indices,
        "reported_inferences": reported,
        "expected_inferences": expected,
        "harness_completed": summary is not None,
        "warmups_excluded": skip,
        "valid_inferences": len(indices) - skip,
        "cycles": _stats(cycles[skip:]),
        "latency_ns": _stats(latency_ns[skip:]),
        "per_inference": [{"index": i, "cycles": c, "ns": n}
                          for i, c, n in zip(indices, cycles, latency_ns)],
    })
    base.pop("notice", None)
    base["status"] = "completed_smoke" if complete else "incomplete"
    return base


def analyze(paths, run_id=None, expected=None, warmup=0):
    """Read the latest harness invocation; never merge tests across boots/files.

    New captures require the nonce embedded in the flashed firmware. Unmarked
    historical captures can still be inspected, but cannot prove run identity.
    Zephyr's buffered boot banner may arrive *after* Done, so it is not a boundary.
    """
    existing = []
    text = ""
    for path in sorted(paths):
        if os.path.isfile(path):
            existing.append(os.path.abspath(path))
            with open(path, errors="replace") as fh:
                chunk = fh.read()
            text = chunk

    markers = list(re.finditer(r"CFS_EVAL_RUN ([0-9a-f]+)\b", text))
    captured_run_id = markers[-1].group(1) if markers else None
    if markers:
        text = text[markers[-1].end():]
    identity_matches = run_id is None or captured_run_id == run_id

    # Arena output starts a new harness, even if it crashes before Test 0. A
    # repeated Test 0 also starts a new harness when no arena header was captured.
    start, tests_seen = 0, False
    for boundary in re.finditer(r"TFLM arena usage:|\bTest\s+0\s+(?:passed|failed)\b",
                                text, re.I):
        if boundary.group().lower().startswith("tflm"):
            start, tests_seen = boundary.start(), False
        else:
            if tests_seen:
                start = boundary.start()
            tests_seen = True
    text = text[start:]

    arena = re.search(
        r"TFLM arena usage:\s*.*?Used=(\d+) bytes\s*.*?Total=(\d+) bytes\s*"
        r".*?Free=(\d+) bytes",
        text,
        re.S,
    )
    if INFERENCE_LINE.search(text) or INFERENCE_SUMMARY.search(text):
        return _analyze_inference_log(text, {
            "schema": "cfs-ai-evaluation/text-runtime/1",
            "runtime_mode": "text",
            "source_files": existing,
            "bytes_captured": sum(os.path.getsize(path) for path in existing),
            "run_id": captured_run_id,
            "run_identity_verified": run_id is not None and identity_matches,
            "_identity_matches": identity_matches,
            "arena_used_bytes": int(arena.group(1)) if arena else None,
            "arena_total_bytes": int(arena.group(2)) if arena else None,
            "arena_free_bytes": int(arena.group(3)) if arena else None,
            "accuracy_measured": False,
            "per_layer_timing_available": False,
        }, expected, warmup)

    tests = list(re.finditer(r"\bTest\s+(\d+)\s+(passed|failed)\b", text, re.I))
    done = re.search(r"\bDone\s*-\s*(Success|Failures)\b", text, re.I)
    cycles = re.search(
        r"Inference performance \(CPU cycles\):\s*.*?avg:\s*([0-9.]+)\s*"
        r".*?min:\s*(\d+)\s*.*?max:\s*(\d+)",
        text,
        re.S | re.I,
    )

    indices = [int(test.group(1)) for test in tests]
    complete = (identity_matches and indices == [0, 1, 2, 3]
                and done is not None and done.start() > tests[-1].end())
    result = {
        "schema": "cfs-ai-evaluation/text-runtime/1",
        "runtime_mode": "text",
        "source_files": existing,
        "bytes_captured": sum(os.path.getsize(path) for path in existing),
        "run_id": captured_run_id,
        "run_identity_verified": run_id is not None and identity_matches,
        "observed_inferences": len(indices),
        "test_indices": indices,
        "harness_completed": bool(done),
        "harness_result_ignored": done.group(1).lower() if done else None,
        "arena_used_bytes": int(arena.group(1)) if arena else None,
        "arena_total_bytes": int(arena.group(2)) if arena else None,
        "arena_free_bytes": int(arena.group(3)) if arena else None,
        "cycles": {
            "mean": float(cycles.group(1)),
            "min": int(cycles.group(2)),
            "max": int(cycles.group(3)),
        } if cycles else None,
        "user_dataset_exercised": False,
        "accuracy_measured": False,
        "per_layer_timing_available": False,
        "notice": NOTICE,
    }
    result["status"] = (
        "completed_smoke" if complete else "incomplete"
    )
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("paths", nargs="+")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--run-id", help="require this firmware run marker")
    ap.add_argument("--expected", type=int,
                    help="number of inferences the linked dataset drives "
                         "(per-inference output format only)")
    ap.add_argument("--warmup", type=int, default=0,
                    help="leading inferences to exclude from the statistics "
                         "(per-inference output format only)")
    args = ap.parse_args()
    result = analyze(args.paths, args.run_id, args.expected, args.warmup)
    if args.json:
        print(json.dumps(result, indent=2))
    else:
        if result.get("notice"):
            print(result["notice"])
        print(f"status: {result['status']}")
        print(f"observed inferences: {result['observed_inferences']}")
        print(f"arena used: {result['arena_used_bytes']}")
    return 0 if result["status"] == "completed_smoke" else 2


if __name__ == "__main__":
    sys.exit(main())
