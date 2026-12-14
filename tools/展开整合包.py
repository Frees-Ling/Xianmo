#!/usr/bin/env python3
"""展开原始 mrpack 并下载、校验其清单文件；已有相同文件会跳过。"""
import concurrent.futures, hashlib, json, pathlib, shutil, subprocess, zipfile
ROOT = pathlib.Path(__file__).resolve().parent.parent

def target(name):
    p = (ROOT / name).resolve()
    if not p.is_relative_to(ROOT):
        raise ValueError(f'不安全路径: {name}')
    return p

def valid(p, hashes):
    return p.is_file() and all(hashlib.new(k, p.read_bytes()).hexdigest() == v for k,v in hashes.items())

def download(f):
    p = target(f['path']); p.parent.mkdir(parents=True, exist_ok=True)
    if valid(p, f['hashes']): return None
    tmp = p.with_name(p.name + '.download')
    for url in f['downloads']:
        r = subprocess.run(['curl', '-fL', '--retry', '2', '--connect-timeout', '20', '--max-time', '180', '-sS', '-o', str(tmp), url], capture_output=True)
        if r.returncode == 0 and valid(tmp, f['hashes']):
            tmp.replace(p); return None
    tmp.unlink(missing_ok=True)
    return f['path']

def main():
    if (ROOT / 'mods.lock.json').exists():
        raise SystemExit('当前目录已应用版本化修复。请勿用旧 mrpack 恢复覆盖；若需原版，请在另一个空目录展开。')
    with zipfile.ZipFile(ROOT / 'modpack.mrpack') as z:
        index = json.loads(z.read('modrinth.index.json'))
        target('modrinth.index.json').write_bytes(z.read('modrinth.index.json'))
        for prefix in ('overrides/', 'client-overrides/'):
            for info in z.infolist():
                if not info.filename.startswith(prefix): continue
                name = info.filename[len(prefix):]
                if not name: continue
                p = target(name)
                if info.is_dir(): p.mkdir(parents=True, exist_ok=True); continue
                p.parent.mkdir(parents=True, exist_ok=True)
                if p.exists():
                    if p.read_bytes() == z.read(info): continue
                    print('保留已有文件:', name, flush=True); continue
                with z.open(info) as src, p.open('wb') as dst: shutil.copyfileobj(src, dst)
    print('已展开内置文件，正在补齐下载清单', flush=True)
    failed = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for i, result in enumerate(pool.map(download, index['files']), 1):
            if result: failed.append(result)
            if i % 10 == 0: print(f'已处理 {i}/{len(index["files"])}', flush=True)
    target('文件完整性报告.json').write_text(json.dumps({'indexed_files': len(index['files']), 'failed': failed}, ensure_ascii=False, indent=2))
    print('失败:', failed, flush=True)
    return bool(failed)

if __name__ == '__main__': raise SystemExit(main())
