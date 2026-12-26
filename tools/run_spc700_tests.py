#!/usr/bin/env python3
"""Run the Blood SPC700 core against SingleStepTests/spc700.

The JSON corpus is not vendored. Fetch it with tools/fetch_spc700_tests.sh
or point SSTSPC700_DIR at a checkout of the pinned commit.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import os
import sys
from pathlib import Path

PINNED_SHA = "67d15f492b2740964abd4efd1229e0ec9c342228"

REG = {
    "pc": 0,
    "a": 1,
    "x": 2,
    "y": 3,
    "sp": 4,
    "psw": 5,
}


class Harness:
    def __init__(self, lib_path: Path) -> None:
        self.lib = ctypes.CDLL(str(lib_path))
        self.lib.sst_init.restype = ctypes.c_uint32
        self.lib.sst_spc_set_reg.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
        self.lib.sst_spc_get_reg.argtypes = [ctypes.c_uint32]
        self.lib.sst_spc_get_reg.restype = ctypes.c_uint32
        self.lib.sst_spc_poke.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
        self.lib.sst_spc_peek.argtypes = [ctypes.c_uint32]
        self.lib.sst_spc_peek.restype = ctypes.c_uint32
        if self.lib.sst_init() != 0:
            raise RuntimeError("sst_init failed")

    def set_state(self, st: dict) -> None:
        for name, idx in REG.items():
            self.lib.sst_spc_set_reg(idx, int(st[name]))
        for addr, val in st["ram"]:
            self.lib.sst_spc_poke(int(addr), int(val))

    def regs(self) -> dict:
        return {name: int(self.lib.sst_spc_get_reg(idx)) for name, idx in REG.items()}


def opcode_files(root: Path) -> list[Path]:
    files = sorted(p for p in root.glob("*.json") if p.name != "simple_py_serve.py")
    files = [p for p in files if len(p.stem) == 2]
    if len(files) != 256:
        raise SystemExit(f"expected 256 opcode files in {root}, found {len(files)}")
    return files


def run_file(h: Harness, path: Path, limit: int | None) -> tuple[int, int, list[str]]:
    tests = json.loads(path.read_text())
    if limit is not None:
        tests = tests[:limit]
    passed = 0
    failed = 0
    notes: list[str] = []
    for t in tests:
        dirty = [int(a) for a, _ in t["initial"]["ram"]]
        dirty.extend(int(a) for a, _ in t["final"]["ram"])
        for addr in set(dirty):
            h.lib.sst_spc_poke(addr, 0)
        h.lib.sst_spc_reset()
        h.set_state(t["initial"])
        h.lib.sst_spc_step()
        dirty = [int(a) for a, _ in t["initial"]["ram"]]
        dirty.extend(int(a) for a, _ in t["final"]["ram"])
        got = h.regs()
        exp = t["final"]
        ok = True
        for name in REG:
            if int(got[name]) != int(exp[name]):
                ok = False
                if len(notes) < 8:
                    notes.append(f"{t['name']}: {name} got {got[name]} expected {exp[name]}")
        for addr, val in exp["ram"]:
            peek = int(h.lib.sst_spc_peek(int(addr)))
            if peek != int(val):
                ok = False
                if len(notes) < 8:
                    notes.append(f"{t['name']}: ram[{addr}] got {peek} expected {val}")
            dirty.append(int(addr))
        if ok:
            passed += 1
        else:
            failed += 1
    return passed, failed, notes


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lib", default="build/libblood10do_sst.so")
    parser.add_argument("--dir", default=os.environ.get("SSTSPC700_DIR", str(Path.home() / ".cache/blood10do/spc700/v1")))
    parser.add_argument("--limit", type=int, default=None, help="vectors per file")
    parser.add_argument("--files", default="", help="comma-separated opcode file stems, e.g. 00,e8")
    parser.add_argument("--stop-on-fail", action="store_true")
    args = parser.parse_args()
    root = Path(args.dir)
    h = Harness(Path(args.lib))
    files = opcode_files(root)
    if args.files:
        want = set(args.files.split(","))
        files = [p for p in files if p.stem in want]
    total_pass = 0
    total_fail = 0
    file_fail = 0
    for path in files:
        passed, failed, notes = run_file(h, path, args.limit)
        total_pass += passed
        total_fail += failed
        status = "PASS" if failed == 0 else "FAIL"
        if failed:
            file_fail += 1
        print(f"{path.name}: {status} passed={passed} failed={failed} vectors={passed + failed}")
        for n in notes:
            print(f"  {n}")
        if failed and args.stop_on_fail:
            break
    print(
        f"summary: files={len(files)} file_fail={file_fail} vectors_passed={total_pass} vectors_failed={total_fail} pin={PINNED_SHA}"
    )
    return 0 if total_fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
