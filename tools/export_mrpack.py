#!/usr/bin/env python3
"""Export the active, locked instance as a PCL-importable Modrinth pack."""
import argparse
import hashlib
import json
import os
import re
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
PILLS = "kubejs/client_scripts/xianmo_historical_pills.js"

def digest(path, algo="sha256"):
    value = hashlib.new(algo)
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(block)
    return value.hexdigest()

def safe_member(name):
    path = PurePosixPath(name)
    if path.is_absolute() or path.as_posix() != name or not path.parts:
        raise ValueError(f"unsafe Modrinth path: {name}")
    reserved = {"CON", "PRN", "AUX", "NUL"} | {f"{x}{n}" for x in ("COM", "LPT") for n in range(1,10)}
    for part in path.parts:
        if part in (".", "..") or re.search(r'[\x00-\x1f<>:"\\|?*]', part) or part.endswith((" ", ".")) or part.split(".")[0].upper() in reserved:
            raise ValueError(f"not cross-platform safe: {name}")
    return name

def accept(path):
    return not any(p.startswith(".") or p in {"logs", "saves", "crash-reports", "_perf_backup"} for p in path.parts) and not re.search(
        r"\.(?:log|bak(?:[.-].*)?|old|orig|tmp|download|fix-xianmo)$",path.name,re.I
    )

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    index=json.loads((ROOT/"modrinth.index.json").read_text(encoding="utf-8"))
    lock=json.loads((ROOT/"mods.lock.json").read_text(encoding="utf-8"))
    version=index["versionId"]
    assert re.fullmatch(r"\d+\.\d+\.\d+",version)
    a=args.output or ROOT/".release"/f"Xianmo-{version}.mrpack"
    expected={r["file"]:r["sha256"] for r in lock["mods"]}
    actual={p.name:digest(p) for p in (ROOT/"mods").iterdir() if p.is_file() and p.suffix.lower()==".jar"}
    if actual!=expected: raise SystemExit("Active mods differ from lock; export refused")
    remote=set()
    for row in index["files"]:
        name=safe_member(row["path"])
        if name in remote: raise SystemExit("Duplicate indexed path: "+name)
        path=ROOT/name
        if path.is_symlink() or not path.is_file(): raise SystemExit("Missing or linked index file: "+name)
        if not accept(PurePosixPath(name)): raise SystemExit("Unexpected indexed path: "+name)
        for algorithm,value in row["hashes"].items():
            if digest(path,algorithm)!=value: raise SystemExit("Indexed hash mismatch: "+name)
        remote.add(name)
    include={}
    for folder in ["mods","config","defaultconfigs","kubejs","resourcepacks","shaderpacks","CustomSkinLoader"]:
        for path in (ROOT/folder).rglob("*"):
            rel=path.relative_to(ROOT)
            name=rel.as_posix()
            if path.is_file() and name not in remote and accept(rel):
                if path.is_symlink(): raise SystemExit("Refusing linked file: "+name)
                include[safe_member(name)]=path
    include["options.txt"]=ROOT/"options.txt"
    for name, source in {
        "Xianmo-Updater/xianmo_updater.py": "tools/xianmo_updater.py",
        "Xianmo-Updater/Update-Xianmo.cmd": "tools/updater-launchers/Update-Xianmo.cmd",
        "Xianmo-Updater/Update-Xianmo.command": "tools/updater-launchers/Update-Xianmo.command",
    }.items():
        if not (ROOT/source).is_file(): raise SystemExit("更新器文件缺失："+source)
        include[name]=ROOT/source
    required={"kubejs/data/xianmo/dimension/trials.json",PILLS,"options.txt"}
    if not required<=include.keys():
        raise SystemExit("缺少必要的整合包文件："+", ".join(sorted(required-include.keys())))
    all_names=sorted(list(remote)+list(include))
    if len({p.casefold() for p in all_names})!=len(all_names): raise SystemExit("路径大小写冲突")
    a.parent.mkdir(parents=True,exist_ok=True)
    fd,temporary=tempfile.mkstemp(prefix=a.name+".",suffix=".tmp",dir=a.parent)
    os.close(fd)
    try:
        with zipfile.ZipFile(temporary,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            z.writestr("modrinth.index.json",json.dumps(index,ensure_ascii=False,indent=2))
            z.writestr("overrides/PCL/Setup.ini", "VersionRamType:1\nVersionRamCustom:25\nVersionAdvanceJvm:-Xms1G -XX:-AlwaysPreTouch\nVersionArgumentIndieV2:True\n")
            z.writestr("overrides/.xianmo-update/version", version+"\n")
            for name,path in sorted(include.items()):
                z.write(path,"overrides/"+name)
        with zipfile.ZipFile(temporary) as z:
            if z.testzip(): raise SystemExit("Archive CRC failure")
            files=z.namelist()
            embedded={n[len("overrides/"):] for n in files if n.startswith("overrides/")}
            assert len(files)==len(set(files))
            assert all((f"mods/{file}" in embedded)!=(f"mods/{file}" in remote) for file in expected)
            assert required<=embedded
            assert z.read("overrides/"+PILLS)==include[PILLS].read_bytes()
        os.replace(temporary,a)
    finally:
        Path(temporary).unlink(missing_ok=True)
    checksum=digest(a)
    a.with_suffix(".mrpack.sha256").write_text(checksum+"  "+a.name+"\n",encoding="utf-8")
    report={"version":version,"active_mods":len(expected),"indexed_files":len(remote),
            "embedded_files":len(include)+2,"size":a.stat().st_size,"sha256":checksum,
            "validation":"indexed hashes; active lock; ZIP CRC; exact mod coverage; trial dimension; pill JEI script; no PCL or in-game run"}
    a.with_suffix(".validation.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
if __name__=="__main__":
    main()
