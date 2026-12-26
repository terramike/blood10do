#!/usr/bin/env python3
"""Run the Blood 65C816 core against SingleStepTests/65816.

The JSON corpus is not vendored. Fetch it with tools/fetch_65816_tests.sh
or point SST65816_DIR at a checkout of the pinned commit.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import os
import sys
from pathlib import Path

PINNED_SHA = "307c63f5673c8c6b861c52f71ddb89212a227480"

REG = {
    "pc": 0,
    "s": 1,
    "p": 2,
    "a": 3,
    "x": 4,
    "y": 5,
    "dbr": 6,
    "d": 7,
    "pbr": 8,
    "e": 9,
}

PIN_CHARS = "dpvre mxl"  # unused; pins are packed bits


def pins_to_str(bits: int) -> str:
    names = [
        (0x01, "d"),
        (0x02, "p"),
        (0x04, "v"),
        (0x08, "r"),
        (0x10, "e"),
        (0x20, "m"),
        (0x40, "x"),
        (0x80, "l"),
    ]
    out = []
    for mask, ch in names:
        if mask == 0x08:
            out.append("r" if bits & mask else "w")
        else:
            out.append(ch if bits & mask else "-")
    return "".join(out)


class Harness:
    def __init__(self, lib_path: Path) -> None:
        self.lib = ctypes.CDLL(str(lib_path))
        self.lib.sst_init.restype = ctypes.c_uint32
        self.lib.sst_set_reg.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
        self.lib.sst_get_reg.argtypes = [ctypes.c_uint32]
        self.lib.sst_get_reg.restype = ctypes.c_uint32
        self.lib.sst_poke.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
        self.lib.sst_peek.argtypes = [ctypes.c_uint32]
        self.lib.sst_peek.restype = ctypes.c_uint32
        self.lib.sst_cycle_count.restype = ctypes.c_uint32
        self.lib.sst_cycle_addr.argtypes = [ctypes.c_uint32]
        self.lib.sst_cycle_addr.restype = ctypes.c_uint32
        self.lib.sst_cycle_val.argtypes = [ctypes.c_uint32]
        self.lib.sst_cycle_val.restype = ctypes.c_uint32
        self.lib.sst_cycle_has.argtypes = [ctypes.c_uint32]
        self.lib.sst_cycle_has.restype = ctypes.c_uint32
        self.lib.sst_cycle_pins.argtypes = [ctypes.c_uint32]
        self.lib.sst_cycle_pins.restype = ctypes.c_uint32
        if self.lib.sst_init() != 0:
            raise RuntimeError("sst_init failed")

    def set_state(self, st: dict) -> None:
        self.lib.sst_set_reg(REG["e"], int(st["e"]))
        for name, idx in REG.items():
            if name == "e":
                continue
            self.lib.sst_set_reg(idx, int(st[name]))
        for addr, val in st["ram"]:
            self.lib.sst_poke(int(addr), int(val))

    def regs(self) -> dict:
        return {name: int(self.lib.sst_get_reg(idx)) for name, idx in REG.items()}

    def cycles(self) -> list[tuple[int | None, int | None, str]]:
        n = int(self.lib.sst_cycle_count())
        out = []
        for i in range(n):
            addr = int(self.lib.sst_cycle_addr(i))
            has = int(self.lib.sst_cycle_has(i))
            val = int(self.lib.sst_cycle_val(i))
            pins = pins_to_str(int(self.lib.sst_cycle_pins(i)))
            out.append((None if addr == 0xFFFFFFFF else addr, val if has else None, pins))
        return out


def opcode_files(root: Path) -> list[Path]:
    files = sorted(root.glob("*.json"))
    if len(files) != 512:
        raise SystemExit(f"expected 512 opcode files in {root}, found {len(files)}")
    return files


def run_file(h: Harness, path: Path, limit: int | None, check_cycles: bool) -> tuple[int, int, list[str]]:
    tests = json.loads(path.read_text())
    if limit is not None:
        tests = tests[:limit]
    passed = 0
    failed = 0
    notes: list[str] = []
    opcode = path.name.split(".")[0]
    is_move = opcode in ("44", "54")
    for t in tests:
        dirty = [int(a) for a, _ in t["initial"]["ram"]]
        dirty.extend(int(a) for a, _ in t["final"]["ram"])
        h.lib.sst_begin()
        h.set_state(t["initial"])
        # MVN/MVP tests run the whole block move.
        steps = 0
        max_steps = 2000 if is_move else 1
        all_cycles: list[tuple[int | None, int | None, str]] = []
        while steps < max_steps:
            h.lib.sst_step()
            step_cycles = h.cycles()
            all_cycles.extend(step_cycles)
            for addr, _val, pins in step_cycles:
                if addr is not None and pins[3] == "w":
                    dirty.append(addr)
            steps += 1
            if not is_move:
                break
            if h.lib.sst_get_reg(REG["a"]) == 0xFFFF:
                break
        got = h.regs()
        exp = t["final"]
        ok = True
        for name in REG:
            if int(got[name]) != int(exp[name]):
                ok = False
                if len(notes) < 8:
                    notes.append(
                        f"{t['name']}: {name} got {got[name]} expected {exp[name]}"
                    )
        for addr, val in exp["ram"]:
            peek = int(h.lib.sst_peek(int(addr)))
            if peek != int(val):
                ok = False
                if len(notes) < 8:
                    notes.append(
                        f"{t['name']}: ram[{addr}] got {peek} expected {val}"
                    )
            dirty.append(int(addr))
        if check_cycles:
            exp_c = []
            for item in t["cycles"]:
                addr, val, pins = item
                exp_c.append((addr, val, pins))
            if all_cycles != exp_c:
                ok = False
                if len(notes) < 8:
                    notes.append(
                        f"{t['name']}: cycles got {all_cycles[:6]} expected {exp_c[:6]} lens {len(all_cycles)}/{len(exp_c)}"
                    )
        # Restore dirty RAM to zero so the next vector starts clean.
        for addr in set(dirty):
            h.lib.sst_poke(addr, 0)
        if ok:
            passed += 1
        else:
            failed += 1
    return passed, failed, notes


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lib", default="build/libblood10do_sst.so")
    parser.add_argument("--dir", default=os.environ.get("SST65816_DIR", "/tmp/sst65816/repo/v1"))
    parser.add_argument("--limit", type=int, default=None, help="vectors per file")
    parser.add_argument("--files", default="", help="comma-separated opcode file stems, e.g. ea.n,a9.e")
    parser.add_argument("--cycles", action="store_true", help="also compare cycle traces")
    parser.add_argument("--stop-on-fail", action="store_true")
    args = parser.parse_args()
    root = Path(args.dir)
    h = Harness(Path(args.lib))
    files = opcode_files(root)
    if args.files:
        want = set(args.files.split(","))
        files = [p for p in files if p.name.replace(".json", "") in want]
    total_pass = 0
    total_fail = 0
    file_fail = 0
    for path in files:
        passed, failed, notes = run_file(h, path, args.limit, args.cycles)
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
        f"summary: files={len(files)} file_fail={file_fail} vectors_passed={total_pass} vectors_failed={total_fail} cycles={'on' if args.cycles else 'off'} pin={PINNED_SHA}"
    )
    return 0 if total_fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
