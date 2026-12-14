#!/usr/bin/env python3
"""Static dependency and bridge API checks. Does not replace a Forge startup test."""
import io, json, re, struct, tomllib, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent

class ClassInfo:
    def __init__(self,b):
        self.b=b;self.i=8
        def u(n):
            v=int.from_bytes(self.b[self.i:self.i+n],'big');self.i+=n;return v
        def attrs():
            for _ in range(u(2)):
                u(2);length=u(4);self.i+=length
        count=u(2);cp=[None]*count;k=1
        while k<count:
            tag=u(1)
            if tag==1:n=u(2);cp[k]=b[self.i:self.i+n].decode('utf-8',errors='replace');self.i+=n
            elif tag in (7,8,16,19,20):cp[k]=(tag,u(2))
            elif tag in (9,10,11,12,17,18):cp[k]=(tag,u(2),u(2))
            elif tag in (3,4):u(4)
            elif tag in (5,6):u(8);k+=1
            elif tag==15:u(1);u(2)
            else:raise ValueError(tag)
            k+=1
        def cls(i):return cp[cp[i][1]] if i else None
        u(2);self.name=cls(u(2));self.parents=[cls(u(2))]
        self.parents += [cls(u(2)) for _ in range(u(2))]
        self.fields=set();self.methods=set()
        for bucket in [self.fields,self.methods]:
            for _ in range(u(2)):
                u(2);name=cp[u(2)];desc=cp[u(2)];bucket.add((name,desc));attrs()
        self.refs=[]
        for x in cp:
            if isinstance(x,tuple) and x[0] in (9,10,11):
                nt=cp[x[2]];self.refs.append((x[0],cls(x[1]),cp[nt[1]],cp[nt[2]]))

def audit():
    locations={};ids={};top_ids=set();entries=[];duplicates=[];archives=[]
    def scan(z,origin,nested=False):
        archives.append(z)
        if 'META-INF/mods.toml' in z.namelist():
            raw=z.read('META-INF/mods.toml');meta=tomllib.loads(raw.decode('utf-8',errors='replace'))
            for key,value in list(meta.items()):
                if key.startswith('dependencies.'):
                    meta.setdefault('dependencies',{})[key.split('.',1)[1]]=value
            entries.append((origin,meta))
            for m in meta.get('mods',[]):
                if not nested:
                    if m['modId'] in top_ids:duplicates.append(m['modId'])
                    top_ids.add(m['modId'])
                ids[m['modId']]=origin
        for n in z.namelist():
            if n.endswith('.class'):locations.setdefault(n[:-6],(z,n))
            elif n.endswith('.jar'):
                try:scan(zipfile.ZipFile(io.BytesIO(z.read(n))),origin+'!/'+n,True)
                except zipfile.BadZipFile:pass
    for p in sorted((ROOT/'mods').glob('*.jar')):scan(zipfile.ZipFile(p),p.name)
    missing=[]
    for origin,m in entries:
        for deps in m.get('dependencies',{}).values():
            for d in deps:
                if d.get('mandatory') and d['modId'] not in ids and d['modId'] not in ('forge','minecraft'):
                    missing.append([origin,d['modId']])
    cache={}
    def load(name):
        if name not in cache:
            z,n=locations[name];cache[name]=ClassInfo(z.read(n))
        return cache[name]
    def has(name,member,field=False,seen=None):
        seen=set() if seen is None else seen
        if name == 'java/lang/Enum' and member == ('name','()Ljava/lang/String;'):return True
        if name in seen or name not in locations:return False
        seen.add(name);c=load(name)
        return member in (c.fields if field else c.methods) or any(has(p,member,field,seen) for p in c.parents if p)
    failures=[];checked=0
    for name in locations:
        if not name.startswith('dev/alinco8/xmxw/'):continue
        c=load(name)
        for kind,owner,method,desc in c.refs:
            if not owner.startswith(('xaero/','net/blay09/','dev/isxander/')):continue
            checked+=1
            if owner not in locations or not has(owner,(method,desc),kind==9):failures.append([name,owner,method,desc])
    scripts=[]
    for p in (ROOT/'kubejs').glob('*_scripts/*.js'):
        for name in re.findall(r'(?:Java.loadClass|xmLoadClass)\([\'\"]([^\'\"]+)',p.read_text()):
            if name.startswith(('com.xiaoxiang','cn.xiaoxiang','com.fenjue','com.tiandao')) and name.replace('.','/') not in locations:scripts.append([str(p.relative_to(ROOT)),name])
    # Required Mixin target methods and shadow members for the pinned bridge.
    for owner,method in [('xaero/map/world/MapWorld','setCustomDimensionId'),('xaero/map/mods/SupportXaeroMinimap','convertWaypoints'),('xaero/map/mods/SupportXaeroMinimap','convertWaypoint'),('xaero/map/mods/gui/WaypointReader','getRightClickOptions')]:
        if owner not in locations or not any(m[0]==method for m in load(owner).methods):failures.append(['mixin',owner,method])
    result={'top_level_jars':len(list((ROOT/'mods').glob('*.jar'))),'resolved_mod_ids':len(ids),'duplicate_ids':duplicates,'missing_mandatory_dependencies':missing,'bridge_api_references_checked':checked,'bridge_api_errors':failures,'missing_script_classes':scripts,'limits':'Static names/descriptors only; optional integrations and runtime Mixin application require Forge validation.'}
    out=ROOT/'代码审查/地图与内存依赖检查.json';out.write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps(result,ensure_ascii=False,indent=2))
    for z in archives:z.close()
    return bool(duplicates or missing or failures or scripts)
if __name__=='__main__':raise SystemExit(audit())
