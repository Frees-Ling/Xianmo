#!/usr/bin/env python3
"""Recreate the JEI pill allowlist from the locked, historical JARs; never writes a game save."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASELINE = "baseline/imported"
SCRIPT = ROOT / "kubejs/client_scripts/xianmo_historical_pills.js"
REPORT = ROOT / "代码审查/丹药基线索引.json"
MODEL = re.compile(r"assets/([^/]+)/models/item/(.+)\.json")
LANG = re.compile(r"assets/([^/]+)/lang/zh_cn\.json")
RECIPE = re.compile(r"data/[^/]+/recipes/.+\.json")
ID = re.compile(r"[a-z0-9_.-]+:[a-z0-9_/.-]+")
EXCLUDED = re.compile(r"(?:^|[/_:])(?:custom_pill|demon_core(?:_tier_\w+)?|debug\w*|reset\w*|spell_book\w*|.*_pending)$")

def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)

def digest(path):
    with path.open("rb") as stream:
        result = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
        return result.hexdigest()

def catalogue():
    models, translations, recipe_items, recipe_count = {}, {}, {}, 0
    lock = json.loads((ROOT / "mods.lock.json").read_text(encoding="utf-8"))
    baseline_paths = set(git("ls-tree", "-r", "-z", "--name-only", BASELINE, "--", "mods").decode().split("\0"))
    read_ids = set()
    for record in lock["mods"]:
        relative = "mods/" + record["file"]
        if relative not in baseline_paths:
            continue
        path = ROOT / relative
        if not path.is_file():
            raise ValueError(f"缺少锁中的历史 JAR：{record['file']}")
        with ZipFile(path) as jar:
            for member in jar.namelist():
                model = MODEL.fullmatch(member)
                if model:
                    mid = model[1] + ":" + model[2]
                    if ID.fullmatch(mid):
                        models.setdefault(mid, set()).add(relative)
                    continue
                lang = LANG.fullmatch(member)
                if lang:
                    try:
                        dictionary = json.loads(jar.read(member))
                    except (ValueError, UnicodeError):
                        continue
                    for k, v in dictionary.items():
                        if k.startswith("item.") and isinstance(v, str):
                            namespace, _, name = k[5:].partition(".")
                            if ID.fullmatch(namespace + ":" + name):
                                translations.setdefault(namespace + ":" + name, set()).add(v)
                    continue
                if not RECIPE.fullmatch(member):
                    continue
                try:
                    recipe = json.loads(jar.read(member))
                except (ValueError, UnicodeError):
                    continue
                if not isinstance(recipe, dict) or recipe.get("type") != "xiaoxiang_cultivation:alchemy":
                    continue
                result = recipe.get("outputs")
                if not isinstance(result, dict) or not result or not all(isinstance(x, str) and ID.fullmatch(x) for x in result.values()):
                    raise ValueError(f"历史炼丹配方格式变化：{relative}:{member}")
                recipe_count += 1
                read_ids.add(relative)
                for product in result.values():
                    recipe_items.setdefault(product, set()).add(relative)
    missing = sorted(recipe_items.keys() - models.keys())
    if missing:
        raise ValueError(f"丹药产物缺少模型：{', '.join(missing)}")
    supplement = {
        item for item, labels in translations.items()
        if item in models and not item.startswith("xiaoxiang_editor:")
        and any(x.strip().endswith("丹") for x in labels) and not EXCLUDED.search(item)
    } - recipe_items.keys()
    for item in supplement | recipe_items.keys():
        read_ids.update(models[item])
    providers = {}
    records = {"mods/" + r["file"]: r["sha256"] for r in lock["mods"]}
    for source in sorted(read_ids):
        meta = git("ls-tree", BASELINE, "--", source).split(None, 3)
        if len(meta) < 4:
            raise ValueError("基线路径缺失：" + source)
        size = int(git("cat-file", "-s", meta[2].decode()))
        buf = git("cat-file", "blob", meta[2].decode())
        if size < 2048 and buf.startswith(b"version https://git-lfs.github.com/spec/v1"):
            old = re.search(rb"oid sha256:([0-9a-f]{64})", buf)[1].decode()
        else:
            old = hashlib.sha256(buf).hexdigest()
        if old != records[source] or digest(ROOT / source) != old:
            raise ValueError(f"历史丹药供给 JAR 和基线不一致：{source}")
        providers[source] = old
    items = sorted(recipe_items.keys() | supplement)
    return {"baseline": BASELINE, "alchemy_recipes": recipe_count,
            "recipe_output_count": len(recipe_items), "other_catalogue_candidates": sorted(supplement),
            "items": items, "providers": providers}

def render(items):
    return """// 由 tools/restore_pill_catalog.py 从 Git 历史基线生成。不要在这里新注册物品。
if (typeof JEIEvents !== 'undefined') {
    JEIEvents.addItems(event => {
        var indexed = 0
        var unavailable = []
        var baseline = """ + json.dumps(items, indent=4, ensure_ascii=False).replace("\n", "\n        ") + """
        baseline.forEach(id => {
            if (Item.exists(id)) {
                event.add(id)
                indexed++
            } else {
                unavailable.push(id)
            }
        })
        console.log('[Xianmo pill index] existing=' + indexed + '/' + baseline.length +
            (unavailable.length ? ' unavailable=' + unavailable.join(', ') : ''))
    })
}
"""

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    report = catalogue()
    script = render(report["items"])
    data = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    if args.write:
        SCRIPT.parent.mkdir(parents=True, exist_ok=True)
        SCRIPT.write_text(script, encoding="utf-8")
        REPORT.write_text(data, encoding="utf-8")
    elif SCRIPT.read_text(encoding="utf-8") != script or REPORT.read_text(encoding="utf-8") != data:
        raise SystemExit("历史丹药索引过期，请复核后重新生成")
    print(f'历史炼丹配方 {report["alchemy_recipes"]}，产物 {report["recipe_output_count"]}，索引候选 {len(report["items"])}')

if __name__ == "__main__":
    main()
