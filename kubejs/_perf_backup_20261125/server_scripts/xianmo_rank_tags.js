// =====================================================================
// 仙魔 1.0 · 炼丹/炼器品级标签同步（供 FTB Quests 的 gamestage 任务自动检测）
// ---------------------------------------------------------------------
// 原理（与 xianmo_realm_tags.js 同一套）：
//   FTB StageTask.autoSubmitOnPlayerTick() = 20
//   StageTask.canSubmit() -> StageHelper.getProvider().has(player, stage)
//   StageHelper.FALLBACK = EntityTagStageProvider -> player.getTags().contains(stage)
//   所以脚本把品级写成玩家标签，任务就会自动完成，玩家零操作。
//
// 数据来源（字节码已核实）：
//   CultivationCapability.get(player) -> CultivationData
//   CultivationData.getAlchemy()  : int  0=学徒 1..9=一至九品 10=仙品
//   CultivationData.getRefining() : int  同上
//
// 标签命名（累计写入，gamestage 是“有/无”不是“>=”）：
//   alchemy_rank_1  .. alchemy_rank_9   alchemy_immortal
//   refining_rank_1 .. refining_rank_9  refining_immortal
//
// 注意：本文件所有函数/变量都带 rank 前缀，避免与 realm/sect 脚本同名冲突。
// =====================================================================

var RANK_SCAN_INTERVAL = 20
var RANK_MAX = 9

var rankClassCache = {}

function rankLoadClass(name) {
	if (rankClassCache[name] === undefined) {
		try {
			rankClassCache[name] = Java.loadClass(name)
		} catch (err) {
			rankClassCache[name] = null
			console.warn('[仙魔品级] 无法加载 ' + name + '：' + err)
		}
	}
	return rankClassCache[name]
}

function rankCultivationData(player) {
	var CC = rankLoadClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
	if (!CC) return null

	try {
		if (CC.get) {
			var opt = CC.get(player)
			if (opt) {
				if (opt.isPresent && !opt.isPresent()) return null
				var d1 = opt.orElse(null)
				if (d1) return d1
			}
		}
	} catch (e) {}

	try {
		if (CC.CAPABILITY) {
			var o2 = player.getCapability(CC.CAPABILITY)
			if (o2) {
				if (o2.isPresent && !o2.isPresent()) return null
				return o2.orElse(null)
			}
		}
	} catch (e) {}

	return null
}

function rankInt(data, method) {
	try {
		if (!data[method]) return -1
		var v = data[method]()
		if (v === null || v === undefined) return -1
		return parseInt(String(v), 10)
	} catch (e) {
		return -1
	}
}

function rankAddTag(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function rankWriteTags(player, prefix, level, immortalTag) {
	var changed = false
	for (var i = 1; i <= RANK_MAX; i++) {
		if (level >= i && rankAddTag(player, prefix + '_' + i)) changed = true
	}
	if (level > RANK_MAX && immortalTag && rankAddTag(player, immortalTag)) changed = true
	return changed
}

function rankSync(player, verbose) {
	var data = rankCultivationData(player)
	if (!data) {
		if (verbose) console.info('[仙魔品级] 玩家无修行数据')
		return
	}

	var alchemy = rankInt(data, 'getAlchemy')
	var refining = rankInt(data, 'getRefining')

	var gained = false
	if (alchemy >= 0) gained = rankWriteTags(player, 'alchemy_rank', alchemy, 'alchemy_immortal') || gained
	if (refining >= 0) gained = rankWriteTags(player, 'refining_rank', refining, 'refining_immortal') || gained

	if (verbose) {
		console.info('[仙魔品级] ' + player.getName().getString() +
			' 炼丹=' + alchemy + ' 炼器=' + refining)
	}

	if (gained) {
		try {
			player.tell(Text.gold('【品级铭刻】已记录：')
				.append(Text.aqua('炼丹 ' + alchemy + ' 品 / 炼器 ' + refining + ' 品')))
		} catch (e) {}
	}
}

var rankTick = 0

ServerEvents.tick(function (event) {
	rankTick++
	if (rankTick % RANK_SCAN_INTERVAL !== 0) return

	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				rankSync(players.get(i), false)
			} catch (e) {}
		}
	} catch (e) {
		console.warn('[仙魔品级] 扫描失败：' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		rankSync(event.player, true)
	} catch (e) {
		console.warn('[仙魔品级] 登录同步失败：' + e)
	}
})

console.info('[仙魔品级] 已加载：每 ' + RANK_SCAN_INTERVAL + ' tick 自动写入品级标签（只加不减）')

// =====================================================================
// 调试命令：/xianmrank   （打印品级与已写入标签）
// =====================================================================
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmrank')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				rankSync(player, true)
				var tags = player.getTags()
				var list = []
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					if (t.indexOf('alchemy_') === 0 || t.indexOf('refining_') === 0) list.push(t)
				}
				ctx.source.sendSuccess(Text.gold('【品级标签】' + (list.length ? list.join(', ') : '（无）')), false)
			} catch (e) {
				console.warn('[仙魔品级] 命令执行失败：' + e)
			}
			return 1
		})

		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[仙魔品级] 注册命令失败：' + e)
	}
})