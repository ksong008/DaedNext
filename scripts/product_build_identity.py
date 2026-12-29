#!/usr/bin/env python3
"""Describe the daemon features selected by the checked-out core workspace."""
import argparse
import json
from pathlib import Path
import re
import subprocess


def daemon_package(core):
    core = Path(core).resolve()
    if not (core / "Cargo.toml").is_file():
        raise ValueError(f"DaeNext Cargo.toml is missing in {core}. Set RUST_WORKSPACE to your BoringSSL core checkout.")
    metadata = json.loads(subprocess.check_output([
        "cargo", "metadata", "--locked", "--no-deps", "--format-version", "1",
        "--manifest-path", str(core / "Cargo.toml"),
    ], cwd=core, text=True))
    members = set(metadata["workspace_members"])
    candidates = [
        p for p in metadata["packages"]
        if p["id"] in members and p["name"] in {"daemon", "dae-daemon"}
        and any(t["name"] == "daed" and "bin" in t["kind"] for t in p["targets"])
    ]
    if len(candidates) != 1:
        raise ValueError(f"Expected one daemon or dae-daemon package providing --bin daed in {core}")
    return candidates[0]


def product_features(core, extra=""):
    features = daemon_package(core)["features"]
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


def boringssl_product_features(core, extra=""):
    labels = product_features(core, extra)
    if "craftls" in labels or not {"boringssl-tcp", "boringssl-quic"}.issubset(labels):
        raise ValueError(f"DaeNext workspace {core} must build with the BoringSSL TLS backend. Check RUST_WORKSPACE and RUST_FEATURES.")
    return labels


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("core", type=Path)
    parser.add_argument("--features", default="")
    parser.add_argument("--package", action="store_true", help="Print the Cargo package that builds daed")
    args = parser.parse_args()
    try:
        if args.package:
            print(daemon_package(args.core)["name"])
        else:
            print(",".join(boringssl_product_features(args.core, args.features)))
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Product build identity check failed: {error}") from error
