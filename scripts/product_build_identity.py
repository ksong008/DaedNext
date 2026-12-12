#!/usr/bin/env python3
"""Describe the daemon features selected by the checked-out core workspace."""
import argparse
import json
from pathlib import Path
import re
import subprocess


def product_features(core, extra=""):
    core = Path(core).resolve()
    if not (core / "Cargo.toml").is_file():
        raise ValueError(f"DaeNext Cargo.toml is missing in {core}. Set RUST_WORKSPACE to your Craftls core checkout.")
    metadata = json.loads(subprocess.check_output([
        "cargo", "metadata", "--locked", "--no-deps", "--format-version", "1",
        "--manifest-path", str(core / "Cargo.toml"),
    ], cwd=core, text=True))
    features = next((p["features"] for p in metadata["packages"] if p["name"] == "dae-daemon"), None)
    if features is None:
        raise ValueError(f"DaeNext workspace {core} has no dae-daemon package")
    pending = ["default", *filter(None, re.split(r"[,\s]+", extra))]
    enabled = set()
    while pending:
        name = pending.pop()
        if name in enabled:
            continue
        enabled.add(name)
        pending.extend(features.get(name, []))
    labels = []
    for feature, label in [
        ("native-ebpf", "native-ebpf"),
        ("allocator-jemalloc", "jemalloc"),
        ("native-ebpf", "bpf-btf"),
        ("craftls-tls", "craftls"),
        ("test-boringssl-tcp-tls", "boringssl-tcp"),
        ("test-boringssl-quic", "boringssl-quic"),
        ("allocator-system", "allocator-system"),
    ]:
        if feature in enabled:
            labels.append(label)
    return labels


def craftls_product_features(core, extra=""):
    labels = product_features(core, extra)
    if "craftls" not in labels or {"boringssl-tcp", "boringssl-quic"}.intersection(labels):
        raise ValueError(f"DaeNext workspace {core} must build with the Craftls TLS backend. Check RUST_WORKSPACE and RUST_FEATURES.")
    return labels


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("core", type=Path)
    parser.add_argument("--features", default="")
    args = parser.parse_args()
    try:
        print(",".join(craftls_product_features(args.core, args.features)))
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Product build identity check failed: {error}") from error
