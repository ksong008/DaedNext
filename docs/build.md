# Build from Source

This guide covers how to build daed from source code.

---

## Prerequisites

| Tool                                       | Version    | Required |
| ------------------------------------------ | ---------- | -------- |
| [Node.js](https://nodejs.org/)             | >= 22.12.0 | ✅       |
| [pnpm](https://pnpm.io/)                   | >= 9       | ✅       |
| [Rust](https://www.rust-lang.org/)         | stable     | ✅       |
| [Clang](https://clang.llvm.org/)           | >= 15      | ✅       |
| [LLVM](https://llvm.org/)                  | >= 15      | ✅       |
| [Make](https://www.gnu.org/software/make/) | Latest     | ✅       |

---

## Quick Build

The default build produces the Rust native `daed` product binary:

```bash
make
```

This will:

1. Install frontend dependencies
2. Build the frontend assets
3. Compile the Rust `daed` binary from the DaeNext Cargo workspace
4. Output the `daed` binary

The Rust workspace defaults to `./DaeNext`. Select the Craftls core explicitly
when your checkout uses a different layout.

```bash
make RUST_WORKSPACE=/path/to/DaeNext
```

The version identity records both checkout commits and the product features
enabled by the core's defaults plus `RUST_FEATURES`. Local builds use the
selected checkout as it stands. GitHub workflows run only on manual dispatch.
They follow `.github/daenext-core-ref` (currently `craftls`) and resolve it
once to an immutable commit shared by all architecture jobs. Publish the core
commit to GitHub before starting a remote build.

The ARM64 Linux and OpenWrt build scripts use the same Makefile and
`RUST_WORKSPACE` setting. They also accept `DAENEXT_ROOT` as a fallback.
For numeric revisions, the default embedded version is
`${PACKAGE_VERSION}-rbc${PACKAGE_RELEASE}` for Linux and uses the OpenWrt
revision for OpenWrt. Set `DAED_VERSION` to specify the embedded version
explicitly, including when using a Linux package iteration such as `102~rbc2`.
`OPENWRT_PACKAGE_RELEASE` defaults to `PACKAGE_RELEASE` and must be numeric.

## Package Prebuilt Binaries

`scripts/package_prebuilt_release.sh` packages an already verified set of static
Linux binaries without recompiling them. Place `daed-linux-x86_64-v2`,
`daed-linux-x86_64-v3`, and `daed-linux-arm64` in `RELEASE_DIR/binaries/`.
Build the release WebUI from a clean DaedNext checkout.

```bash
python3 scripts/check_prebuilt_release.py --build-web
```

This writes `dist/` and `build/package-sources/web-provenance.json`. Place the
selected `geoip.dat` and `geosite.dat` in `build/package-sources/geodata/` and
provide their expected SHA256 digests from the selected Geo release or its
existing verified manifest in `build/package-sources/geodata.SHA256SUMS`.
Use the usual `sha256sum` format and the two basenames.

Run the packager with an empty or absent `RELEASE_DIR/packages` directory.

```bash
RELEASE_DIR="$PWD/build/rbc2/release-final" \
PACKAGE_VERSION=3.2.0 DAED_VERSION=3.2.0-rbc2 \
PACKAGE_RELEASE=102~rbc2 OPENWRT_PACKAGE_RELEASE=102 \
RUST_WORKSPACE=/path/to/DaeNext \
APK_TOOL=/path/to/apk \
bash scripts/package_prebuilt_release.sh
```

Before packaging, the script checks that each binary is a static ELF of the
expected architecture, with neither a program interpreter nor shared library
dependencies. It also checks all three binary identities against the clean core
and UI checkouts, expected embedded version, target, and selected product
features, and verifies the WebUI build receipt and Geo digests.
ARM64 verification uses
`qemu-aarch64` (override with `QEMU_AARCH64`). The release directory receives
`source-provenance.json` with source commits and hashes of binaries, web assets
and geodata.

This requires `fpm`, RPM and DEB packaging tools, `readelf`, native and ARM64 `strip`,
and apk-tools 3 with `mkpkg`. It creates six Linux DEB/RPM packages and twelve
OpenWrt IPK/APK packages: x86_64 v2/v3 plus aarch64 generic, cortex-a53, cortex-a72,
and cortex-a76. All ARM64 package labels use the same generic ARM64 binary.
The packager publishes the complete set after generating its SHA256 manifest.
A failed build can be retried in the same release directory. APK files are
unsigned and require the target's local
package trust override when installing.

## Run the Binary

```bash
# Make executable and install
sudo chmod +x ./daed
sudo install -Dm755 daed /usr/bin/

# Run daed
sudo daed run

# Show help
daed --help
```

---

## Access the Dashboard

Once running, open your browser:

http://localhost:2023
