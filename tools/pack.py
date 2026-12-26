#!/usr/bin/env python3
"""Pack the static Pages site and a single-file standalone HTML build.

Reads host sources plus build/blood10do.wasm. Writes dist/.
The standalone file embeds CSS, JS, the AudioWorklet source, and base64 wasm.
It makes zero external requests and uses a CSP that allows inline script/style
plus blob: AudioWorklet modules.
"""

from __future__ import annotations

import base64
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = ROOT / "host"
BUILD_WASM = ROOT / "build" / "blood10do.wasm"
DIST = ROOT / "dist"

SITE_CSP = (
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; "
    "style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'none'; "
    "object-src 'none'; base-uri 'none'; form-action 'none'"
)
STANDALONE_CSP = (
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; "
    "worker-src blob:; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; "
    "media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
)


def die(msg: str) -> None:
    print(msg, file=sys.stderr)
    raise SystemExit(1)


def read_text(path: Path) -> str:
    if not path.is_file():
        die(f"missing {path}")
    return path.read_text(encoding="utf-8")


def js_safe(text: str) -> str:
    return text.replace("</", "<\\/")


def svg_data_uri(svg: str) -> str:
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return "data:image/svg+xml;base64," + encoded


def pack_site(wasm: bytes) -> None:
    DIST.mkdir(parents=True, exist_ok=True)
    for name in ("index.html", "style.css", "main.js", "audio-worklet.js", "favicon.svg"):
        src = HOST / name
        if not src.is_file():
            die(f"missing {src}")
        shutil.copy2(src, DIST / name)
    (DIST / "blood10do.wasm").write_bytes(wasm)
    (DIST / ".nojekyll").write_text("", encoding="utf-8")


def pack_standalone(wasm: bytes) -> Path:
    html = read_text(HOST / "index.html")
    css = read_text(HOST / "style.css")
    js = read_text(HOST / "main.js")
    worklet = read_text(HOST / "audio-worklet.js")
    favicon = read_text(HOST / "favicon.svg")
    b64 = base64.b64encode(wasm).decode("ascii")

    if SITE_CSP not in html:
        die("host/index.html CSP does not match the packer site CSP")
    html = html.replace(SITE_CSP, STANDALONE_CSP)
    html = html.replace(
        '<link rel="icon" href="favicon.svg" type="image/svg+xml">',
        f'<link rel="icon" href="{svg_data_uri(favicon)}" type="image/svg+xml">',
    )
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>\n{css}\n</style>")
    boot = (
        "<script>\n"
        f"globalThis.BLOOD10DO_WASM_B64 = {json.dumps(b64)};\n"
        f"globalThis.BLOOD10DO_WORKLET_SRC = {json.dumps(js_safe(worklet))};\n"
        "</script>\n"
        f"<script>\n{js_safe(js)}\n</script>"
    )
    html = html.replace('<script src="main.js"></script>', boot)
    if 'src="main.js"' in html or 'href="style.css"' in html or 'href="favicon.svg"' in html:
        die("standalone HTML still references external host files")
    if 'src="audio-worklet.js"' in html:
        die("standalone HTML still references audio-worklet.js")
    if STANDALONE_CSP not in html:
        die("standalone CSP was not written")
    out = DIST / "blood10do-standalone.html"
    out.write_text(html, encoding="utf-8")
    return out


def main() -> None:
    wasm_path = BUILD_WASM if BUILD_WASM.is_file() else HOST / "blood10do.wasm"
    if not wasm_path.is_file():
        die("build/blood10do.wasm is missing. Run tools/build.sh first.")
    wasm = wasm_path.read_bytes()
    if DIST.exists():
        shutil.rmtree(DIST)
    pack_site(wasm)
    standalone = pack_standalone(wasm)
    print(f"wrote dist/ ({(DIST / 'blood10do.wasm').stat().st_size} wasm bytes)")
    print(f"wrote {standalone.relative_to(ROOT)} ({standalone.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
