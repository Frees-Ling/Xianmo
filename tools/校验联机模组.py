#!/usr/bin/env python3
"""Compare a real launcher's instance with this pack, without opening worlds or editing files."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHARED_CONFIG = (
    "config/xiaoxiang_cultivation-common.toml",
    "config/xianxiu_addon-common.toml",
    "config/xiaoxiang_wanfa/alchemy.json",
    "config/xiaoxiang_wanfa_alchemy-common.toml",
)
CLIENT_CONFIG = (
    "config/jei/jei-client.ini", "config/jei/client/jei-client.ini",
    "config/jei/client/default/jei-client.ini", "config/jei/blacklist.cfg",
    "config/jei/blacklist.json",
)
PACK_SCRIPT_DIRS = ("kubejs/startup_scripts", "kubejs/server_scripts", "kubejs/data", "kubejs/client_scripts")

def sha256(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()

def data_files(root, side):
    scopes = PACK_SCRIPT_DIRS if side == "client" else PACK_SCRIPT_DIRS[:-1]
    config = SHARED_CONFIG + (CLIENT_CONFIG if side == "client" else ())
    paths = {root / name for name in config if (root / name).is_file()}
    for scope in scopes:
        paths.update(path for path in (root / scope).rglob("*") if path.is_file()
                     and path.suffix.lower() in (".js", ".json", ".snbt", ".nbt", ".mcfunction"))
    entries = {}
    for p in sorted(paths):
        key = p.relative_to(root).as_posix()
        if p.suffix.lower() == ".nbt":
            entries[key] = sha256(p)
            continue
        data = p.read_bytes().replace(b"\r\n", b"\n")
        if p.suffix == ".ini" and key in CLIENT_CONFIG:
            mode = re.findall(rb"(?im)^\s*resourceLocationSearchMode\s*=\s*(\w+)", data)
            data = b"resourceLocationSearchMode=" + b"/".join(v.upper() for v in mode)
        entries[key] = hashlib.sha256(data).hexdigest()
    return entries

def comparable_mods(expected, actual):
    missing, extra, changed, renamed = [], [], [], []
    available = {name: checksum for name, checksum in actual.items() if name not in expected}
    for name in sorted(expected):
        if name in actual:
            if expected[name] != actual[name]:
                changed.append(name)
            continue
        same = next((n for n in sorted(available) if available[n] == expected[name]), None)
        if same is None:
            missing.append(name)
        else:
            renamed.append({"expected": name, "actual": same})
            del available[same]
    extra = sorted(available)
    duplicate = sorted(key for key, count in Counter(actual.values()).items() if count > 1)
    return {"missing": missing, "extra": extra, "changed": changed, "renamed_same_bytes": renamed,
            "duplicate_same_bytes": [[name for name in sorted(actual) if actual[name] == checksum] for checksum in duplicate]}

def inspect_instance(instance, expected, baseline_config, side, mods_only=False):
    directory = instance if mods_only else instance / "mods"
    if not directory.is_dir():
        raise ValueError(f"{directory} 不存在，请选启动器实际使用的实例目录")
    files = sorted(p for p in directory.iterdir() if p.is_file() and p.suffix.lower() == ".jar")
    actual = {p.name: sha256(p) for p in files}
    mods = comparable_mods(expected, actual)
    mismatch = {"missing": [], "extra": [], "changed": []}
    display = {}
    if not mods_only:
        config = data_files(instance, side)
        if baseline_config is None:
            baseline_config = data_files(ROOT, side)
        mismatch = {"missing": sorted(baseline_config.keys() - config.keys()),
                    "extra": sorted(config.keys() - baseline_config.keys()),
                    "changed": sorted(k for k in baseline_config.keys() & config.keys() if config[k] != baseline_config[k])}
        options = instance / "options.txt"
        if side == "client" and options.is_file():
            for line in options.read_text(encoding="utf-8", errors="replace").splitlines():
                key, sep, value = line.partition(":")
                if sep and key in ("guiScale", "fullscreen", "overrideWidth", "overrideHeight"):
                    display[key] = value
    return {"label": instance.name, "jar_count": len(files), "mods": mods, "content": mismatch,
            "display": display, "ok": not any(mods[k] for k in ("missing", "extra", "changed", "duplicate_same_bytes"))
            and not any(mismatch.values())}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--mods", type=Path, help="只检查旧版命令兼容的 mods 目录")
    group.add_argument("--instance", type=Path, action="append", help="实际游戏实例根目录，可重复")
    p.add_argument("--lock", type=Path, default=ROOT / "mods.lock.json")
    p.add_argument("--side", choices=["client", "server"], default="client")
    p.add_argument("--json", action="store_true")
    a = p.parse_args()
    lock = json.loads(a.lock.read_text(encoding="utf-8"))
    expected = {r["file"]: r["sha256"] for r in lock["mods"]}
    profiles = lock.get("parity_by_side", {})
    checks = []
    targets = [a.mods] if a.mods else (a.instance or [ROOT])
    try:
        for target in targets:
            checks.append(inspect_instance(target, expected, profiles.get(a.side), a.side, bool(a.mods)))
    except (OSError, ValueError) as error:
        p.error(str(error))
    if a.json:
        print(json.dumps(checks, ensure_ascii=False, indent=2))
    else:
        for line in checks:
            print(('通过' if line["ok"] else '发现差异') + f'：{line["label"]} · {line["jar_count"]} 个 JAR')
            for group, fields in (("mods", line["mods"]), ("脚本/配置", line["content"])):
                for kind, values in fields.items():
                    for v in values:
                        print(f"  {group}/{kind}: {v}")
            if line["display"]:
                print(f'  显示设置（不判为内容差异）: {line["display"]}')
        print("未测试运行时注册或进服；JEI 页数还受窗口可用格数影响。专服去掉的客户端专用模组需人工区分。")
    return 0 if all(c["ok"] for c in checks) else 1

if __name__ == "__main__":
    raise SystemExit(main())
