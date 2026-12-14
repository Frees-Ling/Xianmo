#!/usr/bin/env python3
"""Read JVM flags and heap statistics; never forces GC or creates a heap dump."""
import argparse,datetime,json,os,shutil,subprocess
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--pid',type=int,required=True);p.add_argument('--label',default='sample');a=p.parse_args()
candidates=[Path(os.environ.get('JAVA_HOME',''))/'bin/jcmd',Path('/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home/bin/jcmd')]
jcmd=next((str(p) for p in candidates if p.is_file()),shutil.which('jcmd'))
if not jcmd:raise SystemExit('找不到 jcmd，请配置 JDK 17 的 JAVA_HOME。')
result={'pid':a.pid,'label':a.label,'time':datetime.datetime.now().astimezone().isoformat()}
for operation in ['VM.flags','GC.heap_info']:
 r=subprocess.run([jcmd,str(a.pid),operation],capture_output=True,text=True,timeout=20);result[operation]={'code':r.returncode,'stdout':r.stdout,'stderr':r.stderr}
if os.name!='nt':
 r=subprocess.run(['ps','-p',str(a.pid),'-o','rss='],capture_output=True,text=True);result['rss_KiB']=r.stdout.strip()
else:
 r=subprocess.run(['powershell','-NoProfile','-Command',f'(Get-Process -Id {a.pid}).WorkingSet64'],capture_output=True,text=True);result['working_set_bytes']=r.stdout.strip()
out=Path('.cache/memory');out.mkdir(parents=True,exist_ok=True);file=out/(datetime.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json');file.write_text(json.dumps(result,ensure_ascii=False,indent=2));print(file)
