#!/usr/bin/env python3
"""Merge machine translations ({lang: {"a.b": value}}) into public/locales/<lang>/translation.json.

Only fills keys that are missing; never overwrites existing human translations. Each value is checked
against English: same {{placeholders}}, lists keep their length, no '|' added. Bad values are skipped.
  python3 scripts/i18n-merge.py all.json
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public/locales"


def flat(d, p=""):
    out = {}
    for k, v in d.items():
        key = f"{p}.{k}" if p else k
        if isinstance(v, dict):
            out.update(flat(v, key))
        else:
            out[key] = v
    return out


def put(d, dotted, value):
    # "txt.slug_hash" keys hold no extra dots; other keys are nested by dots.
    parts = dotted.split(".")
    cur = d
    for part in parts[:-1]:
        cur = cur.setdefault(part, {})
    cur[parts[-1]] = value


def ok(en, v):
    if isinstance(en, list):
        return isinstance(v, list) and len(v) == len(en) and all(isinstance(x, str) and x.strip() and "|" not in x for x in v)
    if not isinstance(v, str) or not v.strip() or v.count("|") != str(en).count("|"):
        return False
    return all(h in v for h in re.findall(r"{{\s*\w+\s*}}", str(en)))


def main(src):
    data = json.loads(Path(src).read_text(encoding="utf-8"))
    en = flat(json.loads((ROOT / "en/translation.json").read_text(encoding="utf-8")))
    report = {}
    for lang, values in sorted(data.items()):
        path = ROOT / lang / "translation.json"
        if lang == "en" or not path.exists():
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        have = flat(doc)
        added = bad = 0
        for key, value in values.items():
            if key not in en or key in have:
                continue
            if ok(en[key], value):
                put(doc, key, value)
                added += 1
            else:
                bad += 1
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        missing = [k for k in en if k not in flat(doc)]
        report[lang] = (added, bad, len(missing))
    for lang, (a, b, m) in report.items():
        print(f"{lang:8} added {a:4}  rejected {b:3}  still missing {m}")


if __name__ == "__main__":
    main(sys.argv[1])
