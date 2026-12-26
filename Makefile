OUTPUT ?= daed
APPNAME ?= daed
VERSION ?= 0.0.0.unknown
DAED_SKIP_WEB_BUILD ?=

.PHONY: all clean dist daed daed-rust-native

all: daed

clean:
	rm -rf dist && rm -rf apps/web/dist && rm -f daed

## Begin Web
PFLAGS ?=
ifeq (,$(wildcard ./.git))
	PFLAGS += HUSKY=0
endif
dist: package.json pnpm-lock.yaml
ifneq ($(strip $(DAED_SKIP_WEB_BUILD)),)
	test -s dist/index.html
else
	$(PFLAGS) pnpm install --frozen-lockfile
	VITE_MOCK_MODE= TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 pnpm build
	test -s apps/web/dist/index.html
	rm -rf dist
	cp -r apps/web/dist dist
endif
## End Web

## Begin Bundle
RUST_WORKSPACE ?= $(shell for dir in "$(CURDIR)/DaeNext" "$(CURDIR)/../DaeNext-boringssl" "$(CURDIR)/../../DaeNext-boringssl" "$(CURDIR)/../DaeNext" "$(CURDIR)/../../DaeNext"; do if [ -f "$$dir/Cargo.toml" ]; then cd "$$dir" && pwd; exit; fi; done; printf "%s/DaeNext" "$(CURDIR)")
RUST_MANIFEST ?= $(RUST_WORKSPACE)/Cargo.toml
RUST_TARGET_DIR ?= $(RUST_WORKSPACE)/target
RUST_TARGET ?=
RUST_FEATURES ?= native-ebpf
RUST_BUILD_STD ?=
CARGO_PROFILE_RELEASE_LTO ?= fat
CARGO_PROFILE_RELEASE_CODEGEN_UNITS ?= 1
# An explicit target keeps crt-static off host build scripts and proc macros.
RUST_BUILD_TARGET = $(or $(strip $(RUST_TARGET)),$(strip $(CARGO_BUILD_TARGET)),$(shell cd "$(RUST_WORKSPACE)" && rustc --print host-tuple))
RUST_BIN_DIR = $(RUST_TARGET_DIR)/$(RUST_BUILD_TARGET)/release
RUST_BIN = $(RUST_BIN_DIR)/daed
DAED_UI_COMMIT = $(shell git rev-parse --short=12 HEAD 2>/dev/null || echo unknown)
RUST_WORKSPACE_COMMIT = $(shell git -C "$(RUST_WORKSPACE)" rev-parse --short=12 HEAD 2>/dev/null || echo unknown)
DAED_UI_DIRTY = $(shell test -n "$$(git status --porcelain --untracked-files=no 2>/dev/null)" && echo +dirty)
RUST_WORKSPACE_DIRTY = $(shell test -n "$$(git -C "$(RUST_WORKSPACE)" status --porcelain --untracked-files=no 2>/dev/null)" && echo +dirty)
DAED_PRODUCT_FEATURES ?= $(shell python3 scripts/product_build_identity.py "$(RUST_WORKSPACE)" --features "$(RUST_FEATURES)")
DAED_PRODUCT_TARGET ?= $(if $(TARGET_OS),$(TARGET_OS)-$(TARGET_ARCH)$(if $(CPU_LEVEL),-$(CPU_LEVEL),),$(if $(RUST_TARGET),$(RUST_TARGET),host))
DAED_PRODUCT_VERSION ?= daed rust-native product version=$(VERSION) ui=$(DAED_UI_COMMIT)$(DAED_UI_DIRTY) core=$(RUST_WORKSPACE_COMMIT)$(RUST_WORKSPACE_DIRTY) target=$(DAED_PRODUCT_TARGET) features=$(DAED_PRODUCT_FEATURES)
# Keep the checked feature/target selection identical to the product build.
# Customize RUST_FEATURES/RUST_TARGET instead of bypassing the gate with raw args.
override RUST_DAEMON_PACKAGE = $(or $(shell python3 scripts/product_build_identity.py "$(RUST_WORKSPACE)" --package),$(error Unable to identify the daed package))
override RUST_BUILD_ARGS = --manifest-path $(RUST_MANIFEST) --locked -p $(RUST_DAEMON_PACKAGE) --bin daed --release
ifneq ($(strip $(RUST_BUILD_STD)),)
override RUST_BUILD_ARGS += -Z build-std=$(RUST_BUILD_STD)
endif
override RUST_BUILD_ARGS += --target $(RUST_BUILD_TARGET)
ifneq ($(strip $(RUST_FEATURES)),)
override RUST_BUILD_ARGS += --features $(RUST_FEATURES)
endif

daed: daed-rust-native

daed-rust-native: private override export RUSTFLAGS += -C target-feature=+crt-static -C relocation-model=pic
daed-rust-native: dist
	test -n "$(DAED_PRODUCT_FEATURES)"
	cd "$(RUST_WORKSPACE)" && python3 scripts/architecture/check_release_features.py --product-only --target "$(RUST_BUILD_TARGET)" $(if $(RUST_FEATURES),--features "$(RUST_FEATURES)",)
	cd "$(RUST_WORKSPACE)" && DAE_DAEMON_VERSION="$(DAED_PRODUCT_VERSION)" CARGO_PROFILE_RELEASE_LTO="$(CARGO_PROFILE_RELEASE_LTO)" CARGO_PROFILE_RELEASE_CODEGEN_UNITS="$(CARGO_PROFILE_RELEASE_CODEGEN_UNITS)" CARGO_TARGET_DIR="$(RUST_TARGET_DIR)" $(if $(filter i686-unknown-linux-gnu,$(RUST_BUILD_TARGET)),python3 scripts/build_i686.py,cargo) build $(RUST_BUILD_ARGS)
	bash scripts/check_static_pie.sh "$(RUST_BIN)"
	cp "$(RUST_BIN)" "$(OUTPUT)"
	strip "$(OUTPUT)" 2>/dev/null || true
## End Bundle
