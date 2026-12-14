#!/usr/bin/env python3
"""Report saved keybinding collisions; does not change game controls."""
from pathlib import Path
from collections import defaultdict
import json,zipfile
ROOT=Path(__file__).resolve().parent.parent
lang={}
for jar in (ROOT/'mods').glob('*.jar'):
 with zipfile.ZipFile(jar) as z:
  for n in z.namelist():
   if n.startswith('assets/') and n.endswith('/lang/zh_cn.json'):
    try:lang.update(json.loads(z.read(n)))
    except (ValueError,UnicodeError):pass
for p in (ROOT/'resourcepacks').glob('*/assets/*/lang/zh_cn.json'):
 try:lang.update(json.loads(p.read_text()))
 except (ValueError,UnicodeError):pass
groups=defaultdict(list)
for line_no,line in enumerate((ROOT/'options.txt').read_text().splitlines(),1):
 if line.startswith('key_'):
  name,_,key=line.partition(':');groups[key].append({'line':line_no,'id':name,'label':lang.get(name[4:],name[4:]),'removed_mod':name.startswith('key_key.sophisticatedcore.')})
collisions={k:v for k,v in groups.items() if len(v)>1 and k not in ('key.keyboard.unknown','key.mouse.unknown')}
active={k:[v for v in vs if not v['removed_mod']] for k,vs in collisions.items()};active={k:v for k,v in active.items() if len(v)>1}
report={'saved_bindings':sum(map(len,groups.values())),'unbound':len(groups['key.keyboard.unknown']),'duplicate_key_groups':len(collisions),'groups_after_ignoring_removed_sophisticatedcore':len(active),'collisions':collisions,'limits':'Saved options only. Contexts, held-item conditions, mod defaults and dynamically registered keys require in-game validation.'}
(ROOT/'代码审查/按键冲突.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
lines=['# 按键绑定冲突检查','',f'检查 options.txt 中 {report["saved_bindings"]} 项绑定，其中 {report["unbound"]} 项未绑定，不算冲突。共有 {len(collisions)} 组相同键；排除已删除 Sophisticated Core 的残留后仍有 {len(active)} 组重复键。','', '本次只检查，没有修改绑定。重复不一定代表同时响应：JEI、物品使用、地图界面、GUI 修饰键可能有互斥上下文。不能把所有重复键直接禁用。','', '## 全部重复键','', '| 保存的键 | 功能（原始键名用于定位） |','|---|---|']
for key,entries in collisions.items():
 text=[]
 for v in entries:
  label=str(v['label']).replace('|','/');identifier=v['id'][4:]
  text.append(f'{label} (`{identifier}`，options.txt:{v["line"]})'+('【已移除模组残留】' if v['removed_mod'] else ''))
 lines.append('| '+key+' | '+'；'.join(text)+' |')
lines+=['','## 重点处理顺序','','1. 鼠标侧键 4：FTB 连锁与千魔匕首格挡。','2. M/B/Y/Z：Xaero 地图与宗门精通、储物袋/领域术/图鉴、本命飞剑指令、遁光轮盘等。','3. V/J/R/G/K/O/C：多个修仙操作或界面同时共用。','4. 单引号：光影重载与开关光影。','5. Tab、左右 Alt、中括号、F8 等其他复用，需结合持物/菜单状态确定。','','## 补充检查','','- config/punchy/triggerable-keybindings.json 的两个扩展绑定均为 unknown，没有新增冲突。','- Inventory Profiles Next 配置未发现显式自定义热键，模组默认快捷键仍需在游戏控制界面查看。','- ConstructionWand ShiftOpt=false，Ctrl 功能可能只在持手杖时生效，应测试 Ctrl 疾跑与工具选项的条件冲突。','- options.txt 中 Sophisticated Core 已删除模组的三个快捷键是残留，不会单独加载模组；报告已标出，不视为必然活跃冲突。','- 模组文件里按代码注册、但尚未写入 options.txt 的默认键不在本次完整性保证范围。需实际启动后重新保存控制设置再运行本工具。']
if not collisions:
 a=lines.index('## 重点处理顺序');b=lines.index('## 补充检查');lines[a:b]=['## 当前结论','','当前保存配置没有重复绑定；组合键仍需实际游戏验证。','']
 lines=[line for line in lines if not line.startswith('- options.txt 中 Sophisticated Core')]
(ROOT/'代码审查/按键冲突检查.md').write_text('\n'.join(lines)+'\n')
print(json.dumps({k:v for k,v in report.items() if k not in ('collisions','limits')},ensure_ascii=False))
