#!/usr/bin/env python3
"""Wrap hard-coded English UI text in T("…") and keep public/locales/en/translation.json "txt" in sync.

  python3 scripts/i18n-extract.py wrap FILE…   # convert files, then sync
  python3 scripts/i18n-extract.py sync         # only (re)collect every T("…") into English
"""
import html, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EN_FILES = [ROOT / "public/locales/en/translation.json", ROOT / "src/locales/en.json"]
SKIP = re.compile(r"^(BabyCam(\.io)?|BabyCam™\.io|Pro|Free|QR|HD|4K|Wi-Fi|OK|PayPal|GCash|Stripe|LiveKit|AI|[\W\d_]+)$")


def tx_key(english: str) -> str:
    h = 5381
    for ch in english:
        for unit in _utf16_units(ch):
            h = ((h * 33) ^ unit) & 0xFFFFFFFF
    slug = re.sub(r"[^a-z0-9]+", "_", english.lower()).strip("_")[:40].rstrip("_")
    return f"txt.{slug or 'x'}_{_b36(h)}"


def _utf16_units(ch):
    cp = ord(ch)
    if cp < 0x10000:
        return [cp]
    cp -= 0x10000
    return [0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF)]


def _b36(n: int) -> str:
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        n, r = divmod(n, 36)
        out = digits[r] + out
        if n == 0:
            return out


def lit(s: str) -> str:
    return json.dumps(s, ensure_ascii=False)


def first_component_line(lines):
    for i, line in enumerate(lines):
        if re.match(r"^(export\s+)?(default\s+)?(const|function)\s+[A-Z]\w*\s*(=|\()", line):
            return i
    return 0


def wrap_file(path: Path):
    src = path.read_text(encoding="utf-8")
    lines = src.split("\n")
    start = first_component_line(lines)
    changed = 0
    skipped_module = []

    def jsx_text(m):
        nonlocal changed
        pre, body, post = m.group(1), m.group(2), m.group(3)
        text = html.unescape(body.strip())
        if not re.search(r"[A-Za-z]{2,}", text) or SKIP.match(text) or re.search(r"=>|&&|\|\||;|\bconst\b|\breturn\b", text):
            return m.group(0)
        lead = body[: len(body) - len(body.lstrip())]
        trail = body[len(body.rstrip()):]
        changed += 1
        return f'{pre}{lead}{{T({lit(text)})}}{trail}{post}'

    def attr(m):
        nonlocal changed
        name, value = m.group(1), m.group(2)
        if not re.search(r"[A-Za-z]{3,}", value) or SKIP.match(value):
            return m.group(0)
        changed += 1
        return f"{name}={{T({lit(html.unescape(value))})}}"

    def prop(m):
        nonlocal changed
        name, value = m.group(1), m.group(2)
        if not re.search(r"[A-Za-z]{3,}", value) or SKIP.match(value) or not (" " in value or value[:1].isupper()):
            return m.group(0)
        changed += 1
        return f"{name}: T({lit(value)})"

    def str_array(m):
        nonlocal changed
        inner = m.group(1)
        items = re.findall(r'"((?:[^"\\]|\\.)*)"', inner)
        if not items or not all(re.search(r"[A-Za-z]{2,}", i) for i in items):
            return m.group(0)
        changed += len(items)
        return "[" + ", ".join(f"T({lit(json.loads(chr(34) + i + chr(34)))})" for i in items) + "].map("

    out = []
    for i, line in enumerate(lines):
        if i < start or line.lstrip().startswith(("//", "*", "import ", "console.")):
            if i < start and re.search(r'\b(title|description|desc|label): "[A-Z]', line):
                skipped_module.append(i + 1)
            out.append(line)
            continue
        new = re.sub(r'(?<![=\w])(>)([^<>{}`]*?[A-Za-z][^<>{}`]*?)(</|<[A-Za-z{])', jsx_text, line)
        new = re.sub(r'\b(placeholder|title|aria-label|alt)="([^"{}]+)"', attr, new)
        new = re.sub(r'\b(title|description|desc|label|message): "((?:[^"\\]|\\.)+)"', prop, new)
        new = re.sub(r'\[((?:\s*"(?:[^"\\]|\\.)*"\s*,?)+)\]\.map\(', str_array, new)
        out.append(new)

    text = "\n".join(out)
    if changed and 'from "@/lib/tx"' not in text:
        text = re.sub(r'^(import [^\n]+\n)', r'\1import { T } from "@/lib/tx";\n', text, count=1)
    path.write_text(text, encoding="utf-8")
    return changed, skipped_module


def collect():
    found = {}
    for f in (ROOT / "src").rglob("*.tsx"):
        for m in re.finditer(r'\bT\(("(?:[^"\\]|\\.)*")', f.read_text(encoding="utf-8")):
            english = json.loads(m.group(1))
            found[tx_key(english).split(".", 1)[1]] = english
    return found


def sync():
    found = collect()
    for path in EN_FILES:
        data = json.loads(path.read_text(encoding="utf-8"))
        data["txt"] = dict(sorted(found.items()))
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(found)


if __name__ == "__main__":
    if sys.argv[1] == "wrap":
        for name in sys.argv[2:]:
            n, mod = wrap_file(ROOT / name)
            print(f"{n:4d}  {name}" + (f"   (module-level text left as is at lines {mod})" if mod else ""))
    print("english sentences:", sync())
