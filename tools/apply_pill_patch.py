#!/usr/bin/env python3
"""Apply only the 0.3.3 JEI fix to a verified instance; preserve other settings."""
import argparse
from datetime import datetime
import os
from pathlib import Path
import re
import runpy
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CONFIGS = ("config/jei/jei-client.ini", "config/jei/client/jei-client.ini", "config/jei/client/default/jei-client.ini")
SCRIPT = "kubejs/client_scripts/xianmo_historical_pills.js"
SETTING = re.compile(rb"(?im)^([ \t]*resourceLocationSearchMode[ \t]*=[ \t]*)[^\r\n#;]*")
SECTION = re.compile(rb"(?im)^\[search\][ \t]*(?:\r\n|\n|$)")

def merge_mode(current, template):
    if current is None:
        return template
    value, count = SETTING.subn(rb"\g<1>REQUIRE_PREFIX", current)
    if count > 1:
        raise ValueError("重复的 JEI 资源 ID 搜索设置，请先检查配置")
    if count == 1:
        return value
    line = SECTION.search(current)
    eol = b"\r\n" if b"\r\n" in current else b"\n"
    if line is not None:
        lead = b"" if line.group().endswith(b"\n") else eol
        return current[:line.end()] + lead + b"\tresourceLocationSearchMode = REQUIRE_PREFIX" + eol + current[line.end():]
    return current.rstrip(b"\r\n") + eol + eol + b"[search]" + eol + b"\tresourceLocationSearchMode = REQUIRE_PREFIX" + eol

def path_under(target, key):
    rel = Path(key)
    parts = target
    for part in rel.parts:
        parts = parts / part
        if parts.is_symlink():
            raise ValueError(f"拒绝修改符号链接：{key}")
    return parts

def atomic_write(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    fd,name=tempfile.mkstemp(prefix=".xianmo-pill-",dir=path.parent)
    try:
        with os.fdopen(fd,"wb") as handle:
            handle.write(data)
        if path.exists():
            shutil.copymode(path,name)
        os.replace(name,path)
    finally:
        Path(name).unlink(missing_ok=True)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--target",required=True,type=Path)
    p.add_argument("--apply",action="store_true")
    a=p.parse_args()
    target=a.target.resolve()
    if target==ROOT or not (target/"mods").is_dir() or (target/"mods").is_symlink():
        p.error("请选择实际游戏实例目录，不能是更新包本身")
    payload=ROOT/"files" if (ROOT/"files").is_dir() else ROOT
    verify=runpy.run_path(str(Path(__file__).with_name("校验联机模组.py")))
    import json
    expected={x["file"]:x["sha256"] for x in json.loads((payload/"mods.lock.json").read_text(encoding="utf-8"))["mods"]}
    evidence=verify["inspect_instance"](target/"mods",expected,None,"client",True)
    if not evidence["ok"]:
        print(json.dumps(evidence["mods"],ensure_ascii=False,indent=2))
        raise SystemExit("现有模组与锁不一致，不应用增量包。请用完整 0.3.3 导入新实例。")
    changes=[]
    for key in (*CONFIGS,SCRIPT):
        path=path_under(target,key)
        old=path.read_bytes() if path.is_file() else None
        if path.exists() and old is None:
            raise ValueError(f"目标不是常规文件：{key}")
        bundled=(payload/key).read_bytes()
        data=merge_mode(old,bundled) if key in CONFIGS else bundled
        if old!=data:
            changes.append((key,path,old,data))
    if not changes:
        print("无需更新：四个相关文件均已匹配。")
        return
    for key,_,_,_ in changes:
        print("会更新 "+key)
    if not a.apply:
        print("仅预览，未写入。完全退出游戏后加 --apply。")
        return
    backup=target/"xianmo-pills-backup"/datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    if (target/"xianmo-pills-backup").is_symlink():
        p.error("备份目录不能是符号链接")
    backup.mkdir(parents=True,exist_ok=False)
    for key,path,old,_ in changes:
        if old is not None:
            save=backup/key
            save.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(path,save)
    (backup/"new-files.txt").write_text("".join(key+"\n" for key,_,old,_ in changes if old is None),encoding="utf-8")
    applied=[]
    try:
        for key,path,old,data in changes:
            atomic_write(path,data)
            applied.append((path,old))
    except OSError:
        for path,old in reversed(applied):
            if old is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path,old)
        raise
    print(f"更新完成；备份：{backup}。没有修改模组 JAR、黑名单或玩家存档。")
if __name__=="__main__":
    main()
