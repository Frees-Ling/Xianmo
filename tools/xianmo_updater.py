#!/usr/bin/env python3
"""Xianmo opt-in, versioned GitHub delta updater. Python 3.9+, no external dependencies."""
import argparse, contextlib, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time
import urllib.request
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile
from collections import Counter

REPO = "Frees-Ling/Xianmo"
VERSION = re.compile(r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)")
SHA = re.compile(r"[0-9a-f]{64}")
JEI = {"config/jei/jei-client.ini", "config/jei/client/jei-client.ini",
       "config/jei/client/default/jei-client.ini"}
MODE = re.compile(rb"(?im)^([ \t]*resourceLocationSearchMode[ \t]*=[ \t]*)[A-Z_]+")
MAX_BYTES = 1024 * 1024 * 1024
PATH_ROOTS = {"mods", "config", "defaultconfigs", "kubejs", "resourcepacks", "shaderpacks"}

def version(v):
    if not isinstance(v, str) or not VERSION.fullmatch(v):
        raise ValueError(f"不是可更新的版本号：{v}")
    return tuple(map(int,v.split(".")))

def sha(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024*1024),b""):
            h.update(chunk)
    return h.hexdigest()

def managed(name):
    if not isinstance(name,str) or "\\" in name or ":" in name:
        return False
    p=PurePosixPath(name)
    if str(p)!=name or len(p.parts)<2 or p.is_absolute() or p.parts[0] not in PATH_ROOTS:
        return False
    if any(x==".." or x.startswith(".") or re.search(r'[\x00-\x1f<>:"\\|?*]',x)
           or x.lower() in {"saves","logs","screenshots","crash-reports","playerdata","serverconfig"}
           or x.endswith((" ",".")) for x in p.parts):
        return False
    if re.search(r"\.(?:bak(?:[.-].*)?|old|orig|tmp|download|fix-xianmo|log)$",p.name,re.I):
        return False
    if p.parts[0]=="mods":
        return len(p.parts)==2 and p.suffix.lower()==".jar"
    if p.parts[0]=="kubejs":
        return len(p.parts)>2 and p.parts[1] in {"startup_scripts","server_scripts","client_scripts","assets","data"} and p.suffix.lower() in {".js",".json",".nbt",".snbt",".png",".ogg",".mcfunction"}
    if p.parts[0] in {"config","defaultconfigs"}:
        if re.search(r"(?:api.?key|access.?token|password|credentials?)",p.name,re.I):
            return False
        if p.name=="xiaoxiang_ai.properties" or "/blacklist." in name: return False
        return p.suffix.lower() in {".json",".ini",".toml",".snbt",".cfg",".properties",".txt",".yaml",".yml",".png"}
    return p.suffix.lower() in {".zip",".json",".mcmeta",".png",".ogg",".txt",".lang",".properties",".glsl",".vsh",".fsh",".json5"}

def under(root,name):
    if not managed(name): raise ValueError("禁止的更新路径："+str(name))
    path=root
    for part in PurePosixPath(name).parts:
        path=path/part
        if path.is_symlink(): raise ValueError(f"拒绝跟随符号链接：{name}")
    if path.exists() and not path.is_file():
        raise ValueError(f"目标不是文件：{name}")
    return path

def mod_inventory(root):
    result={}
    for p in sorted((root/"mods").iterdir()):
        if p.suffix.lower()!=".jar": continue
        if p.is_symlink(): raise ValueError("拒绝读取链接模组："+p.name)
        if p.is_file(): result[p.name]=sha(p)
    return result

def validate_mods(actual,expected):
    # 中文描述被启动器调整时仍按 JAR 内容比对；多一份同内容也会报错。
    if Counter(actual.values())!=Counter(expected.values()):
        raise ValueError("mods 与起始版本不一致；请先核对启用的 JAR，更新器未改任何文件")

def old_path(root,name,old,actual):
    # 仅 JAR 如被重命名，才允许用唯一的原哈希定位。
    target=under(root,name)
    if not target.exists() and old and name.startswith("mods/"):
        candidates=[k for k,v in actual.items() if v==old]
        if len(candidates)==1:
            return under(root,"mods/"+candidates[0])
    return target

def check_closed():
    if os.name=="nt":
        cmd=["powershell.exe","-NoProfile","-NonInteractive","-Command",
             "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^javaw?\\.exe$' } | Select-Object -ExpandProperty CommandLine"]
    else:
        cmd=["ps","-axo","command"]
    proc=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,errors="replace",timeout=15,check=True)
    for line in proc.stdout.splitlines():
        if re.search(r"(?:\bjavaw?(?:\.exe)?\b|java.app).*(?:--gameDir|net\.minecraft\.|forgeclient|forgeserver|KnotClient|bootstraplauncher)",line,re.I):
            raise ValueError("检测到 Minecraft/Forge 进程，请先退出游戏和服务器")

def read_manifest(z,source,target):
    info=z.getinfo("update.json")
    if info.file_size>2*1024*1024: raise ValueError("更新清单过大")
    obj=json.loads(z.read(info))
    keys=("from","to","files","base_mods","target_mods","schema")
    if not isinstance(obj,dict) or not set(keys)<=obj.keys() or obj["schema"]!=1 or (obj["from"],obj["to"])!=(source,target) or version(target)<=version(source):
        raise ValueError("更新包版本或格式不符")
    for k in ("base_mods","target_mods"):
        if not isinstance(obj[k],dict) or not obj[k] or len(obj[k])>2000:
            raise ValueError("无效 JAR 基线")
        if any(not managed("mods/"+n) or not isinstance(h,str) or not SHA.fullmatch(h) for n,h in obj[k].items()):
            raise ValueError("无效 JAR 基线条目")
    if not isinstance(obj["files"],list) or len(obj["files"])>5000:
        raise ValueError("无效更新文件清单")
    wanted={"update.json"}
    names=set()
    for row in obj["files"]:
        n=row["path"]
        if not managed(n) or n.casefold() in names or row["old"]==row["new"] or any(x is not None and (not isinstance(x,str) or not SHA.fullmatch(x)) for x in (row["old"],row["new"])):
            raise ValueError(f"不安全的更新文件条目：{n}")
        if row.get("merge") not in (None,"jei_resource_id") or (row.get("merge") and (n not in JEI or not row["new"])):
            raise ValueError("不支持的配置合并")
        names.add(n.casefold())
        if row["new"] is not None: wanted.add("files/"+n)
    seen=z.infolist()
    if len(seen)!=len(wanted) or {i.filename for i in seen}!=wanted or sum(i.file_size for i in seen)>MAX_BYTES:
        raise ValueError("附件多出文件、缺少文件或超过大小限制")
    return obj

def atomic_copy(source,target):
    target.parent.mkdir(parents=True,exist_ok=True)
    fd,name=tempfile.mkstemp(prefix=".xianmo-",dir=target.parent)
    os.close(fd)
    try:
        shutil.copyfile(source,name)
        os.replace(name,target)
    finally:
        Path(name).unlink(missing_ok=True)

def matches_text(local, peer):
    return local is not None and local.replace(b"\r\n",b"\n")==peer.replace(b"\r\n",b"\n")

def prepare(z,manifest,root,stage,actual):
    plans=[]; destinations=set()
    for i,row in enumerate(manifest["files"]):
        name,old,new=row["path"],row["old"],row["new"]
        dest=old_path(root,name,old,actual)
        rel=dest.relative_to(root).as_posix()
        if rel.casefold() in destinations: raise ValueError("目标重复："+rel)
        destinations.add(rel.casefold())
        local=sha(dest) if dest.exists() else None
        if local==new:
            continue
        if new is None:
            if local!=old: raise ValueError("本地已改，不自动删除："+rel)
            plans.append((dest,None)); continue
        source=stage/str(i)
        with z.open("files/"+name) as src, source.open("wb") as out:
            shutil.copyfileobj(src,out,1024*1024)
        if sha(source)!=new: raise ValueError("文件校验失败："+name)
        if row.get("merge")=="jei_resource_id" and dest.exists():
            template=source.read_bytes()
            mode=MODE.findall(template)
            old_bytes=dest.read_bytes()
            replacement,count=MODE.subn(lambda m:m[1]+b"REQUIRE_PREFIX",old_bytes)
            if len(mode)!=1 or count!=1: raise ValueError("无法无损合并 JEI 搜索设置："+name)
            if replacement==old_bytes: continue
            source.write_bytes(replacement)
        elif local!=old:
            # Git may have normalized line endings in a text file, including config defaults.
            text_ok=False
            if dest.exists() and dest.suffix in {".toml",".ini",".txt",".js",".json",".snbt",".cfg",".properties"}:
                raw=dest.read_bytes()
                lf=raw.replace(b"\r\n",b"\n")
                text_ok=old in {hashlib.sha256(lf).hexdigest(),hashlib.sha256(lf.replace(b"\n",b"\r\n")).hexdigest()}
            if not text_ok: raise ValueError("本地文件非旧版原件，保留未覆盖："+name)
        plans.append((dest,source))
    return plans

@contextlib.contextmanager
def instance_lock(root):
    home=root/".xianmo-update"
    if home.is_symlink(): raise ValueError("更新状态目录不能是符号链接")
    home.mkdir(exist_ok=True)
    lock=home/"lock"
    fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    try:
        with os.fdopen(fd,"w") as f: f.write(str(os.getpid()))
        yield home
    finally:
        lock.unlink(missing_ok=True)

def state_path(home):
    p=home/"version"
    if p.is_symlink(): raise ValueError("更新版本记录不能是符号链接")
    return p

def apply_edge(root,home,archive,source,target):
    with ZipFile(archive) as z, tempfile.TemporaryDirectory(prefix="stage-",dir=home) as td:
        obj=read_manifest(z,source,target)
        actual=mod_inventory(root)
        validate_mods(actual,obj["base_mods"])
        stage=Path(td)
        plans=prepare(z,obj,root,stage,actual)
        backup_root=home/"backups"
        if backup_root.is_symlink(): raise ValueError("备份目录不能是符号链接")
        backup=backup_root/(source+"-to-"+target+"-"+str(time.time_ns()))
        backup.mkdir(parents=True,exist_ok=False)
        applied=[]
        for dest,_ in plans:
            if dest.exists():
                old=backup/dest.relative_to(root)
                old.parent.mkdir(parents=True,exist_ok=True)
                shutil.copy2(dest,old)
        (backup/"plan.json").write_text(json.dumps([{"path":d.relative_to(root).as_posix(),"had_file":d.exists()} for d,_ in plans],ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        try:
            for dest,payload in plans:
                if payload is None: dest.unlink()
                else: atomic_copy(payload,dest)
                applied.append(dest)
            validate_mods(mod_inventory(root),obj["target_mods"])
            state=stage/"version"
            state.write_text(target+"\n",encoding="ascii")
            atomic_copy(state,state_path(home))
        except BaseException:
            for dest in reversed(applied):
                old=backup/dest.relative_to(root)
                if old.is_file(): atomic_copy(old,dest)
                else: dest.unlink(missing_ok=True)
            raise
        print(f"已更新到 {target}，变更 {len(plans)} 个文件；备份：{backup}")

class Redirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        from urllib.parse import urlsplit
        url=urlsplit(newurl)
        if url.scheme!="https" or url.hostname not in {"github.com","api.github.com","objects.githubusercontent.com","release-assets.githubusercontent.com"}:
            raise ValueError("拒绝下载源跳转到非 GitHub 地址")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

OPENER=urllib.request.build_opener(Redirects())
def request(url):
    r=urllib.request.Request(url,headers={"User-Agent":"Xianmo-Delta-Updater/1"})
    return OPENER.open(r,timeout=45)

def releases():
    with request(f"https://api.github.com/repos/{REPO}/releases?per_page=100") as r:
        data=r.read(4*1024*1024+1)
    if len(data)>4*1024*1024: raise ValueError("发布列表过大")
    return json.loads(data)

def edges(data):
    for r in data:
        tag=r.get("tag_name","")
        if r.get("draft") or r.get("prerelease") or not re.fullmatch(r"v"+VERSION.pattern,tag): continue
        to=tag[1:]
        for a in r.get("assets",[]):
            match=re.fullmatch(r"Xianmo-update-("+VERSION.pattern+r")-to-("+VERSION.pattern+r")\.zip",a.get("name",""))
            if not match or match[2]!=to or version(to)<=version(match[1]): continue
            checksum=a.get("digest") or ""
            size=a.get("size")
            if not re.fullmatch(r"sha256:"+SHA.pattern,checksum) or not isinstance(size,int) or not 0<size<=MAX_BYTES: continue
            yield match[1],to,a["name"],size,checksum.split(":")[1]

def best_chain(current,available):
    by_source={}
    for e in available: by_source.setdefault(e[0],[]).append(e)
    solutions={current:(0,[])}
    pending=[current]
    while pending:
        origin=pending.pop()
        cost,prior=solutions[origin]
        for e in by_source.get(origin,[]):
            value=cost+e[3]
            if e[1] not in solutions or value<solutions[e[1]][0]:
                solutions[e[1]]=value,prior+[e]
                pending.append(e[1])
    return solutions[max(solutions,key=version)][1]

def download(edge,path):
    _,to,filename,size,checksum=edge
    with request(f"https://github.com/{REPO}/releases/download/v{to}/{filename}") as src, path.open("wb") as out:
        left=size
        while True:
            block=src.read(min(1024*1024,left+1))
            if not block: break
            left-=len(block)
            if left<0: raise ValueError("下载超出声明大小")
            out.write(block)
    if left or sha(path)!=checksum: raise ValueError("GitHub 附件 SHA-256 不一致")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--instance",type=Path,required=True)
    p.add_argument("--from-version",help="仅首次使用：启动器当前版本，如 0.3.2")
    p.add_argument("--apply",action="store_true",help="关闭游戏后，自动下载、备份并应用")
    p.add_argument("--prompt-first",action="store_true",help="没有版本记录时询问当前版本")
    p.add_argument("--local-patch",type=Path,help="不联网，从本机已验明来源的增量 ZIP 更新")
    p.add_argument("--sha256",help="本地增量 ZIP 的 SHA-256，使用 --local-patch 时必填")
    a=p.parse_args()
    root=a.instance.resolve()
    if not (root/"mods").is_dir() or (root/"mods").is_symlink():
        p.error("请选择实际游戏实例（包含 mods 且不是符号链接）")
    home=root/".xianmo-update"
    if home.is_symlink(): p.error("更新状态目录不能是符号链接")
    try:
        state=state_path(home)
        current=state.read_text(encoding="ascii").strip() if state.is_file() else a.from_version
        if current is None and a.prompt_first:
            current=input("首次使用，请输入启动器中实际的整合包版本（如 0.3.2）：").strip()
        version(current)
        if a.from_version and state.is_file() and a.from_version!=current:
            raise ValueError("实例已有版本记录，不可用 --from-version 覆盖")
        if a.local_patch:
            archive=a.local_patch.resolve()
            if not a.sha256 or not SHA.fullmatch(a.sha256.lower()) or sha(archive)!=a.sha256.lower():
                raise ValueError("本地更新包缺少预期 SHA-256 或校验失败")
            with ZipFile(archive) as z:
                info=z.getinfo("update.json")
                if info.file_size>2*1024*1024: raise ValueError("更新清单过大")
                target=json.loads(z.read(info))["to"]
                read_manifest(z,current,target)
            print(f"{current} → {target}（本地增量）")
            if a.apply:
                check_closed()
                with instance_lock(root) as home:
                    recorded=state_path(home)
                    if recorded.is_file() and recorded.read_text(encoding="ascii").strip()!=current:
                        raise ValueError("实例版本已变动，请重试")
                    apply_edge(root,home,archive,current,target)
            else:
                print("仅检查，未写入实例。")
            return 0
        chain=best_chain(current,list(edges(releases())))
        if not chain:
            print("当前没有可用的增量更新；若版本过旧，请用完整包新建实例。")
            return 0
        print(f"{current} → {chain[-1][1]}：{len(chain)} 个增量，共 {sum(e[3] for e in chain)/1024:.1f} KiB")
        if not a.apply:
            print("仅检查。退出游戏后加 --apply。")
            return 0
        check_closed()
        with instance_lock(root) as home:
            recorded=state_path(home)
            if recorded.is_file() and recorded.read_text(encoding="ascii").strip()!=current:
                raise ValueError("另一更新已修改版本，请重试")
            with tempfile.TemporaryDirectory(prefix="download-",dir=home) as download_dir:
                for edge in chain:
                    check_closed()
                    archive=Path(download_dir)/edge[2]
                    download(edge,archive)
                    apply_edge(root,home,archive,edge[0],edge[1])
        return 0
    except (OSError,ValueError,RuntimeError,KeyError,TypeError,BadZipFile,EOFError,subprocess.SubprocessError) as e:
        print(f"更新暂停：{e}",file=sys.stderr)
        return 1

if __name__=="__main__":
    raise SystemExit(main())
