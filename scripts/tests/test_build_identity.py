import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from check_prebuilt_release import expected_binary_version, hashes, validate_identity, verified_assets
from product_build_identity import boringssl_product_features, daemon_package


def daemon_metadata(*names):
    return {
        "workspace_members": list(names),
        "packages": [
            {"id": name, "name": name, "targets": [{"name": "daed", "kind": ["bin"]}]}
            for name in names
        ],
    }


class BuildIdentityTests(unittest.TestCase):
    def test_daemon_package_accepts_new_and_legacy_workspaces(self):
        with TemporaryDirectory() as temporary:
            core = Path(temporary)
            (core / "Cargo.toml").touch()
            for name in ("daemon", "dae-daemon"):
                metadata = daemon_metadata("daemon", "dae-daemon")
                metadata["workspace_members"] = [name]
                with self.subTest(name=name), patch("product_build_identity.subprocess.check_output", return_value=json.dumps(metadata)):
                    self.assertEqual(daemon_package(core)["name"], name)

    def test_daemon_package_rejects_missing_ambiguous_or_wrong_target(self):
        wrong = daemon_metadata("daemon")
        wrong["packages"][0]["targets"][0]["kind"] = ["lib"]
        with TemporaryDirectory() as temporary:
            core = Path(temporary)
            (core / "Cargo.toml").touch()
            for metadata in (daemon_metadata(), daemon_metadata("daemon", "dae-daemon"), wrong):
                with self.subTest(metadata=metadata), patch("product_build_identity.subprocess.check_output", return_value=json.dumps(metadata)):
                    with self.assertRaisesRegex(ValueError, "Expected one"):
                        daemon_package(core)

    def test_defaults_and_extra_features_both_reach_identity(self):
        metadata = daemon_metadata("daemon")
        metadata["packages"][0]["features"] = {
            "default": ["product-api", "allocator-jemalloc", "tls"],
            "tls": ["test-boringssl-tcp-tls", "test-boringssl-quic"],
            "native-ebpf": ["dep:loader"],
        }
        with TemporaryDirectory() as temporary:
            core = Path(temporary)
            (core / "Cargo.toml").touch()
            with patch("product_build_identity.subprocess.check_output", return_value=json.dumps(metadata)):
                self.assertEqual(boringssl_product_features(core, "native-ebpf"), [
                    "native-ebpf", "jemalloc", "bpf-btf", "boringssl-tcp", "boringssl-quic",
                ])
                self.assertNotIn("native-ebpf", boringssl_product_features(core))
                with self.assertRaisesRegex(ValueError, "BoringSSL TLS backend"):
                    boringssl_product_features(core, "craftls-tls")

    def test_embedded_version_is_independent_of_linux_package_iteration(self):
        environ = {"PACKAGE_VERSION": "3.2.0", "PACKAGE_RELEASE": "2"}
        self.assertEqual(expected_binary_version(environ), "3.2.0-rb2")
        environ["PACKAGE_RELEASE"] = "102~rb2"
        with self.assertRaisesRegex(ValueError, "DAED_VERSION"):
            expected_binary_version(environ)
        environ["DAED_VERSION"] = "3.2.0-rb2"
        self.assertEqual(expected_binary_version(environ), "3.2.0-rb2")

    def test_old_core_or_ui_cannot_be_packaged_under_current_release(self):
        expected = {"version": "3.2.0-rb2", "core": "abcdef123456", "ui": "fedcba654321",
                    "target": "linux-x86_64-v3", "features": "native-ebpf,jemalloc,bpf-btf,boringssl-tcp,boringssl-quic"}
        def line(fields):
            return "daed rust-native product " + " ".join(f"{k}={v}" for k, v in fields.items())
        validate_identity(line(expected), expected)
        for field in expected:
            with self.subTest(field=field):
                changed = dict(expected, **{field: "outdated"})
                with self.assertRaisesRegex(ValueError, field + " mismatch"):
                    validate_identity(line(changed), expected)

    def test_missing_and_duplicate_identity_are_rejected(self):
        for line in ["daed 3.2.0", "daed rust-native product core=old core=new",
                     "daed rust-native product core", "daed rust-native product core=new"]:
            with self.subTest(line=line), self.assertRaises(ValueError):
                validate_identity(line, {"core": "new", "ui": "current"})

    def test_packaging_checks_release_asset_provenance(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            web = root / "web"
            web.mkdir()
            index = web / "index.html"
            index.write_text("current UI")
            web_receipt = root / "web.json"
            web_receipt.write_text(json.dumps({"ui_head": "current", "web": hashes(web)}))
            geodata = root / "geodata"
            geodata.mkdir()
            (geodata / "geoip.dat").write_text("GeoIP")
            (geodata / "geosite.dat").write_text("GeoSite")
            checksums = root / "geodata.SHA256SUMS"
            checksums.write_text("".join(f"{digest}  {name}\n" for name, digest in hashes(geodata).items()))

            args = (web, geodata, web_receipt, checksums)
            self.assertEqual(verified_assets(*args, "current"), (hashes(web), hashes(geodata)))
            with self.assertRaisesRegex(ValueError, "WebUI"):
                verified_assets(*args, "newer")
            index.write_text("stale UI")
            with self.assertRaisesRegex(ValueError, "WebUI"):
                verified_assets(*args, "current")
            index.write_text("current UI")
            (geodata / "geoip.dat").write_text("different GeoIP")
            with self.assertRaisesRegex(ValueError, "Geo data"):
                verified_assets(*args, "current")


if __name__ == "__main__":
    unittest.main()
