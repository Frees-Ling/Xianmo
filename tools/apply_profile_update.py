#!/usr/bin/env python3
"""Apply an extracted profile update, backing up every replaced/removed file first."""
import argparse,datetime,json,shutil,hashlib
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--package',type=Path,required=True);p.add_argument('--target',type=Path,required=True);p.add_argument('--apply',action='store_true');a=p.parse_args()
package=a.package.resolve();target=a.target.resolve();manifest=json.loads((package/'update_manifest.json').read_text(encoding='utf-8'))
if not (target/'mods').is_dir():p.error('目标必须是包含 mods 的实际游戏实例目录。')
if package==target or target.is_relative_to(package):p.error('请将更新包解压到游戏目录之外。')
backup=target/('升级备份-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
def safe(root,name):
 path=(root/name).resolve()
 if not path.is_relative_to(root) or name.split('/')[0] not in {'mods','config','defaultconfigs','kubejs','resourcepacks','PCL','options.txt','mods.lock.json','modrinth.index.json'}:raise ValueError('Unsafe update path: '+name)
 return path
# Validate the complete payload before any mutation.
for name in manifest['removed'] + manifest['files']:
 safe(target,name)
for name in manifest['files']:
 src=safe(package/'files',name)
 if not src.is_file() or hashlib.sha256(src.read_bytes()).hexdigest()!=manifest['hashes'][name]:
  raise SystemExit('更新文件缺失或校验失败：'+name)
for name in manifest['removed']+manifest['files']:
 dest=safe(target,name)
 if name in manifest['files']:safe(package/'files',name)
 print(('更新 ' if name in manifest['files'] else '移出 ')+name)
 if not a.apply:continue
 if dest.exists():
  old=backup/name;old.parent.mkdir(parents=True,exist_ok=True)
  if dest.is_dir():shutil.copytree(dest,old)
  else:shutil.copy2(dest,old)
 if name in manifest['files']:
  src=safe(package/'files',name);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dest)
 elif dest.is_dir():shutil.rmtree(dest)
 elif dest.exists():dest.unlink()
print('已应用，原文件备份于 '+str(backup) if a.apply else '当前仅预览。完全退出游戏后添加 --apply 应用。')
