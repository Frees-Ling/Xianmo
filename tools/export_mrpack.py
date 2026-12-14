#!/usr/bin/env python3
"""Export the active, locked instance as a PCL-importable Modrinth pack."""
import argparse,hashlib,json,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,default=ROOT/'.release/Xianmo-0.3.1.mrpack');a=p.parse_args()
index=json.loads((ROOT/'modrinth.index.json').read_text());lock=json.loads((ROOT/'mods.lock.json').read_text())
expected={r['file']:r['sha256'] for r in lock['mods']};actual={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT/'mods').glob('*.jar')}
if actual!=expected:raise SystemExit('Active mods differ from lock; export refused')
remote=set()
for f in index['files']:
 path=ROOT/f['path']
 if not path.is_file():raise SystemExit('Missing indexed file: '+f['path'])
 for algo,value in f['hashes'].items():
  if hashlib.new(algo,path.read_bytes()).hexdigest()!=value:raise SystemExit('Indexed hash mismatch: '+f['path'])
 remote.add(f['path'])
include=[]
for folder in ['mods','config','defaultconfigs','kubejs','resourcepacks','shaderpacks','CustomSkinLoader']:
 for path in (ROOT/folder).rglob('*'):
  if path.is_file() and path.relative_to(ROOT).as_posix() not in remote:include.append(path)
include.append(ROOT/'options.txt')
a.output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(a.output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 z.writestr('modrinth.index.json',json.dumps(index,ensure_ascii=False,indent=2))
 z.writestr('overrides/PCL/Setup.ini', 'VersionRamType:1\nVersionRamCustom:25\nVersionAdvanceJvm:-Xms1G -XX:-AlwaysPreTouch\nVersionArgumentIndieV2:True\n')
 for path in sorted(include):z.write(path,'overrides/'+path.relative_to(ROOT).as_posix())
with zipfile.ZipFile(a.output) as z:
 if z.testzip():raise SystemExit('Archive CRC failure')
 names=set(z.namelist());embedded={n[len('overrides/'):] for n in names if n.startswith('overrides/')}
 for file in expected:
  path='mods/'+file
  assert (path in embedded) != (path in remote),path
 assert not any('disabled-mods/' in n or '/.git/' in n or '_perf_backup' in n for n in names)
 assert 'overrides/kubejs/data/xianmo/dimension/trials.json' in names
 assert 'overrides/options.txt' in names
sha=hashlib.sha256(a.output.read_bytes()).hexdigest();a.output.with_suffix('.mrpack.sha256').write_text(sha+'  '+a.output.name+'\n')
report={'version':index['versionId'],'active_mods':len(expected),'indexed_files':len(remote),'embedded_files':len(include)+1,'size':a.output.stat().st_size,'sha256':sha,'validation':'all indexed hashes, active lock, ZIP CRC, exact mod coverage, required trial dimension checked; PCL import and in-game acceptance not executed'}
a.output.with_suffix('.validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
