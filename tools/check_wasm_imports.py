#!/usr/bin/env python3
"""Fail if a WebAssembly binary lists any host imports.

Parses the wasm import section with the Python standard library only.
Exit 0 when the module has zero imports. Exit non-zero otherwise.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


class WasmError(ValueError):
    pass


def _uleb(data: bytes, i: int) -> tuple[int, int]:
    n = 0
    shift = 0
    while True:
        if i >= len(data):
            raise WasmError("truncated unsigned LEB128")
        b = data[i]
        i += 1
        n |= (b & 0x7F) << shift
        if b < 0x80:
            return n, i
        shift += 7
        if shift > 35:
            raise WasmError("unsigned LEB128 is too long")


def _skip_limits(data: bytes, i: int) -> int:
    if i >= len(data):
        raise WasmError("truncated limits")
    flags = data[i]
    i += 1
    _, i = _uleb(data, i)
    if flags & 1:
        _, i = _uleb(data, i)
    return i


def parse_imports(data: bytes) -> list[tuple[str, str, int]]:
    if len(data) < 8 or data[:4] != b"\x00asm":
        raise WasmError("not a WebAssembly binary")
    if data[4:8] != b"\x01\x00\x00\x00":
        raise WasmError("unsupported WebAssembly version")
    i = 8
    imports: list[tuple[str, str, int]] = []
    seen_import = False
    while i < len(data):
        if i >= len(data):
            break
        sec_id = data[i]
        i += 1
        size, i = _uleb(data, i)
        end = i + size
        if end > len(data):
            raise WasmError("truncated section")
        payload = data[i:end]
        i = end
        if sec_id != 2:
            continue
        if seen_import:
            raise WasmError("duplicate import section")
        seen_import = True
        p = 0
        count, p = _uleb(payload, p)
        for _ in range(count):
            ml, p = _uleb(payload, p)
            mod = payload[p : p + ml]
            p += ml
            nl, p = _uleb(payload, p)
            name = payload[p : p + nl]
            p += nl
            if p >= len(payload):
                raise WasmError("truncated import entry")
            kind = payload[p]
            p += 1
            if kind == 0:
                _, p = _uleb(payload, p)
            elif kind == 1:
                if p >= len(payload):
                    raise WasmError("truncated table import")
                p += 1
                p = _skip_limits(payload, p)
            elif kind == 2:
                p = _skip_limits(payload, p)
            elif kind == 3:
                if p + 2 > len(payload):
                    raise WasmError("truncated global import")
                p += 2
            else:
                raise WasmError(f"unknown import kind {kind}")
            imports.append((mod.decode("utf-8"), name.decode("utf-8"), kind))
        if p != len(payload):
            raise WasmError("import section has trailing bytes")
    return imports


def check_path(path: Path) -> int:
    data = path.read_bytes()
    imports = parse_imports(data)
    if imports:
        print(f"{path}: {len(imports)} import(s)", file=sys.stderr)
        for mod, name, kind in imports:
            print(f"  {mod}.{name} kind={kind}", file=sys.stderr)
        return 1
    print(f"{path}: 0 imports")
    return 0


def _section(sec_id: int, payload: bytes) -> bytes:
    out = bytearray([sec_id])
    n = len(payload)
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            break
    out.extend(payload)
    return bytes(out)


def _wasm_with_imports(entries: list[tuple[bytes, bytes, int]]) -> bytes:
    payload = bytearray()
    count = len(entries)
    payload.append(count)
    for mod, name, kind in entries:
        payload.append(len(mod))
        payload.extend(mod)
        payload.append(len(name))
        payload.extend(name)
        payload.append(kind)
        if kind == 0:
            payload.append(0)  # type index 0
        else:
            raise WasmError("self-test only builds function imports")
    module = bytearray(b"\x00asm\x01\x00\x00\x00")
    # type section: one empty func type
    module.extend(_section(1, bytes([1, 0x60, 0, 0])))
    if entries:
        module.extend(_section(2, bytes(payload)))
    return bytes(module)


def self_test() -> int:
    clean = _wasm_with_imports([])
    dirty = _wasm_with_imports([(b"env", b"now", 0)])
    if parse_imports(clean) != []:
        print("self-test failed: empty import list expected", file=sys.stderr)
        return 1
    got = parse_imports(dirty)
    if got != [("env", "now", 0)]:
        print(f"self-test failed: expected one env.now import, got {got!r}", file=sys.stderr)
        return 1
    try:
        parse_imports(b"not wasm")
    except WasmError:
        pass
    else:
        print("self-test failed: non-wasm input was accepted", file=sys.stderr)
        return 1
    print("self-test: ok")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wasm", nargs="?", help="path to a .wasm file")
    parser.add_argument("--self-test", action="store_true", help="run built-in parser checks")
    args = parser.parse_args(argv)
    if args.self_test:
        rc = self_test()
        if rc != 0 or not args.wasm:
            return rc
    if not args.wasm:
        parser.error("wasm path required unless --self-test is used alone")
    try:
        return check_path(Path(args.wasm))
    except (OSError, WasmError) as exc:
        print(f"{args.wasm}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
