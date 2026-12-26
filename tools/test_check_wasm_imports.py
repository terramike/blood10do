#!/usr/bin/env python3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHECKER = ROOT / "check_wasm_imports.py"

sys.path.insert(0, str(ROOT))
import check_wasm_imports as checker  # noqa: E402


class CheckWasmImportsTest(unittest.TestCase):
    def test_zero_imports(self):
        data = checker._wasm_with_imports([])
        self.assertEqual(checker.parse_imports(data), [])

    def test_one_import(self):
        data = checker._wasm_with_imports([(b"env", b"now", 0)])
        self.assertEqual(checker.parse_imports(data), [("env", "now", 0)])

    def test_rejects_non_wasm(self):
        with self.assertRaises(checker.WasmError):
            checker.parse_imports(b"nope")

    def test_cli_fails_when_imports_exist(self):
        data = checker._wasm_with_imports([(b"env", b"now", 0)])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dirty.wasm"
            path.write_bytes(data)
            proc = subprocess.run(
                [sys.executable, str(CHECKER), str(path)],
                capture_output=True,
                text=True,
            )
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("1 import", proc.stderr)

    def test_cli_passes_zero_imports(self):
        data = checker._wasm_with_imports([])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "clean.wasm"
            path.write_bytes(data)
            proc = subprocess.run(
                [sys.executable, str(CHECKER), str(path)],
                capture_output=True,
                text=True,
            )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("0 imports", proc.stdout)


if __name__ == "__main__":
    unittest.main()
