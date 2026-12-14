#!/usr/bin/env python3
"""比较实际 JAR 内容而非文件名/版本号；不修改游戏文件。"""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mods", type=Path, default=ROOT / "mods")
    parser.add_argument("--lock", type=Path, default=ROOT / "mods.lock.json")
    args = parser.parse_args()
    if not args.mods.is_dir():
        parser.error("找不到 mods 目录，请通过 --mods 指定实际启动实例的模组目录。")
    expected = {item["file"]: item["sha256"] for item in json.loads(args.lock.read_text(encoding="utf-8"))["mods"]}
    actual = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in args.mods.glob("*.jar")}
    missing = sorted(expected.keys() - actual.keys())
    extra = sorted(actual.keys() - expected.keys())
    changed = sorted(name for name in expected.keys() & actual.keys() if expected[name] != actual[name])
    for label, names in [("缺少模组", missing), ("多余模组", extra), ("文件内容不同", changed)]:
        for name in names:
            print(f"{label}: {name}")
    if missing or extra or changed:
        print("模组文件未完全一致。以上是文件差异，不代表每个差异都会导致联机失败。")
        return 1
    print(f"通过：{len(actual)} 个模组文件均与锁定清单一致。")
    print("这不验证运行时注册表；仍需双方重启并实际进服验证。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
