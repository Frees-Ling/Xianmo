#!/usr/bin/env python3
"""Produce a small Xianmo update from two Git versions; never includes worlds or credentials."""
import argparse, hashlib, json, re, subprocess, sys, tempfile
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xianmo_updater import JEI, managed, sha, version

ROOT=Path(__file__).resolve().parents[1]
def git(*a):
    return subprocess.check_output(["git",*a],cwd=ROOT)
def obj(ref,path):
    return git("show",ref+":"+path)
def paths(ref):
    return {s for s in git("ls-tree","-r","-z","--name-only",ref).decode("utf-8").split("\0") if managed(s)}
def hash_blob(data):
    if data.startswith(b"version https://git-lfs.github.com/spec/v1"):
        m=re.search(rb"^oid sha256:([0-9a-f]{64})$",data,re.M)
        if not m: raise ValueError("invalid LFS pointer")
        return m[1].decode()
    return hashlib.sha256(data).hexdigest()
def load_mods(ref):
    return {a["file"]:a["sha256"] for a in json.loads(obj(ref,"mods.lock.json"))["mods"]}
def fetch_jar(path,expected,allow):
    local=ROOT/path
    if local.is_file() and not local.is_symlink() and sha(local)==expected: return local
    if allow:
        subprocess.run(["git","lfs","pull","--include="+path,"--exclude="],cwd=ROOT,check=True)
        if local.is_file() and not local.is_symlink() and sha(local)==expected: return local
    raise ValueError("LFS JAR 内容未到位或与目标 Git 哈希不同："+path)
def create(base,target,out,lfs_fetch):
    before=json.loads(obj(base,"modrinth.index.json"))["versionId"]
    after=json.loads(obj(target,"modrinth.index.json"))["versionId"]
    if version(before)>=version(after): raise ValueError("增量目标必须高于基线")
    oldnames=paths(base); newnames=paths(target)
    changed_names=set(git("diff","--no-renames","--name-only","-z",base,target).decode("utf-8").split("\0"))
    rows=[]
    contents={}
    for path in sorted((oldnames|newnames)&changed_names):
        a=obj(base,path) if path in oldnames else None
        b=obj(target,path) if path in newnames else None
        old=hash_blob(a) if a is not None else None
        new=hash_blob(b) if b is not None else None
        if old==new: continue
        row={"path":path,"old":old,"new":new}
        if path in JEI and b and re.search(rb"(?im)^\s*resourceLocationSearchMode\s*=\s*REQUIRE_PREFIX",b):
            row["merge"]="jei_resource_id"
        if b is not None:
            contents[path]=fetch_jar(path,new,lfs_fetch) if b.startswith(b"version https://git-lfs.github.com/spec/v1") else b
        rows.append(row)
    manifest={"schema":1,"from":before,"to":after,"base_mods":load_mods(base),"target_mods":load_mods(target),"files":rows}
    out.mkdir(parents=True,exist_ok=True)
    target_zip=out/f"Xianmo-update-{before}-to-{after}.zip"
    with tempfile.TemporaryDirectory(prefix="delta-",dir=out) as td:
        temp=Path(td)/target_zip.name
        with ZipFile(temp,"w",ZIP_DEFLATED,compresslevel=6) as z:
            z.writestr("update.json",json.dumps(manifest,ensure_ascii=False,indent=2).encode("utf-8"))
            for path,body in contents.items():
                if isinstance(body,Path): z.write(body,"files/"+path)
                else: z.writestr("files/"+path,body)
        from xianmo_updater import read_manifest
        with ZipFile(temp) as z:
            read_manifest(z,before,after)
            if z.testzip(): raise ValueError("ZIP CRC 不一致")
        temp.replace(target_zip)
    print(f"{target_zip} · {len(rows)} 个变更 · {target_zip.stat().st_size} bytes · sha256 {sha(target_zip)}")
    return target_zip
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--base",required=True)
    p.add_argument("--target",default="HEAD")
    p.add_argument("--out",type=Path,default=ROOT/".release")
    p.add_argument("--lfs-fetch",action="store_true",help="仅拉取目标中发生变更的 LFS JAR")
    a=p.parse_args()
    create(a.base,a.target,a.out,a.lfs_fetch)
if __name__=="__main__":
    main()
