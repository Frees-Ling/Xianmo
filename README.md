# 仙魔

Minecraft **1.20.1** / Forge **47.4.28** 整合包。模组、配置、资源、自定义补丁源码均纳入 Git；原始 `modpack.mrpack` 仅保留本地，不上传。原包来源哈希见 `版本基线.json`。

## 下载完整工程

大型 JAR 使用 **Git LFS**。电脑先配置 Git LFS，再克隆；已克隆的目录运行 `git lfs pull`。若 JAR 只有一小段 `version https://git-lfs.github.com/spec/v1` 文本，说明还没有下载真实文件，不能用于启动游戏。

```sh
git clone https://github.com/Frees-Ling/Xianmo.git
cd Xianmo
git lfs pull
```

`mods/` 为当前启用模组；`disabled-mods/` 保存原版和备选补丁，**不要把它们一起放回 mods**。本项目不含 Minecraft 本体、Forge 运行库或 Java，运行前需要启动器创建匹配版本的游戏实例。

## 本次联机修复

针对缺失 `xiaoxiang_cultivation:spell_book_void_transfer`：在小翔模组创建法术书注册项前，调用灵根拓展的法术安装逻辑，并确认法术表中恰好存在一个 `void_transfer`。不以占位物品掩盖同步问题。

- 活动文件：`mods/kxtest-0.2.8.jar`；内部版本也为 `0.2.8`。
- 已知支持组合：小翔 `0.3.377`、灵根拓展 `2.9.2`。补丁元数据锁定这两个版本。
- 原版 `kxtest-0.2.7.jar` 已保留在 `disabled-mods/original/`。
- 重复的性能补丁 `xiaoxiangpatch 1.3.0` 保存在 `disabled-mods/alternatives/`，活动目录保留 `1.2.0`。这仅消除重复 ID，不表示已完成两版性能优劣比较。
- **主机和所有玩家都必须使用同一份修复 JAR，完全退出游戏后再替换。**

可分发文件见 `dist/仙魔-联机注册修复-0.2.8.zip`。它是增量补丁，不是完整整合包。

## 查看和构建源码

补丁源码在 `patches/registry-sync/src/main/java/`。原第三方模组仍是编译产物；本仓库没有声称拥有它们的全部源码或统一授权。

准备 JDK 17 或更高版本、Python 3.9+ 和 curl：

```sh
python3 patches/registry-sync/build.py
python3 patches/registry-sync/tests/test_registryfix.py
python3 tools/校验联机模组.py
```

构建器校验原始 kxtest 和 Mixin 编译依赖的 SHA-256，使用 Java 17 字节码。首次构建按校验值下载依赖到 `.cache/`，无需安装 Gradle。加 `--install` 可更新活动模组；构建文件位于忽略跟踪的 `build/`，活动 JAR 本身已纳入版本控制。

检查朋友实际启动实例（不要误选启动器的另一个版本目录）：

```sh
python3 tools/校验联机模组.py --mods "朋友的游戏实例/mods"
```

通过文件校验也不等于通过联机验证。请在双方重启后确认日志出现 `[Xianmo registry fix] void_transfer installed before spell book registration`，再检查客户端及主机日志中是否还有 `Missing registry data`，并实际进入同一个世界。

## 验证状态与回退

7 项补丁回归检查通过：重复/并发调用、上游静默失败、重复注册、安装异常、上游类缺失、原类字节保持、构建结果可重复。未启动 Minecraft/Forge，**实际 Mixin 应用、物品注册和双方进服仍需运行验证**。

原始基线与修复分别提交；上传使用 Git LFS 转换后的提交。回退时可通过 Git 查看基线，也可在关闭游戏后将修复版移出 mods，再恢复 `disabled-mods/original/kxtest-0.2.7.jar`。同一时间只能启用一个 kxtest。回退可能重新出现原注册表问题。

`代码审查/` 为修复前的历史审查材料；当前活动文件以 `mods.lock.json` 为准。原始展开脚本在存在该锁文件时停止，防止重新引入旧版和重复模组。修改展开后的文件不会自动更新原始 mrpack。
