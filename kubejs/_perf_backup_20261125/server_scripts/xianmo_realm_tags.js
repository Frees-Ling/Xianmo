// =====================================================================
// 仙魔 1.0 · 境界标签同步（供 FTB Quests 的 gamestage 任务自动检测）
// ---------------------------------------------------------------------
// 自动性说明：
//   FTB 的 StageTask.autoSubmitOnPlayerTick() = 20，
//   即每 20 tick 自动检测一次，玩家完全不需要输入任何命令。
//   StageTask.canSubmit() -> StageHelper.getProvider().has(player, stage)
//   而 StageHelper.FALLBACK = EntityTagStageProvider，
//   其 has() 就是 player.getTags().contains(stage)。
//
//   所以本脚本只要把境界写成玩家标签，FTB 任务就会自动完成。
//
// 检测优先级：
//   1) CultivationCapability.get(player)      ← 静态方法，最可靠
//   2) player.getCapability(CAPABILITY)      ← 反射兜底
// =====================================================================

var SCAN_INTERVAL = 20
var DEBUG_LOG = true

var classCache = {}

function loadClass(name) {
	if (classCache[name] === undefined) {
		try {
			classCache[name] = Java.loadClass(name)
		} catch (err) {
			classCache[name] = null
			console.warn('[仙魔境界] 无法加载 ' + name + '：' + err)
		}
	}
	return classCache[name]
}

// 取修行数据：优先用静态 get()，失败再退回 capability
function cultivationData(player) {
	var CC = loadClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
	if (!CC) return null

	// 方式 1：静态 get(Player) -> Optional<CultivationData>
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

	// 方式 2：capability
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

function realmIdOf(data) {
	try {
		var r = data.getRealm()
		return r ? String(r.id()) : null
	} catch (e) {
		return null
	}
}

function subStageIdOf(data) {
	try {
		var s = data.getSubStage()
		return s ? String(s.id()) : null
	} catch (e) {
		return null
	}
}

function addTagIfMissing(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function syncPlayer(player, verbose) {
	var data = cultivationData(player)
	if (!data) {
		if (verbose) console.info('[仙魔境界] 玩家无修行数据')
		return
	}

	var realm = realmIdOf(data)
	if (!realm || realm === 'mortal') {
		if (verbose) console.info('[仙魔境界] 当前为凡人，跳过')
		return
	}

	var sub = subStageIdOf(data)
	var gained = false

	if (addTagIfMissing(player, 'realm_' + realm)) {
		gained = true
	}

	if (sub) {
		addTagIfMissing(player, 'substage_' + sub)
		addTagIfMissing(player, 'realm_' + realm + '_' + sub)
	}

	if (verbose) {
		console.info('[仙魔境界] 同步 ' + player.getName().getString() +
			' -> realm_' + realm + (sub ? ' / substage_' + sub : ''))
	}

	if (gained) {
		try {
			var label = realm + (sub ? '·' + sub : '')
			player.tell(Text.gold('【境界铭刻】已记录：').append(Text.aqua(label)))
		} catch (e) {}
	}
}

var tickCounter = 0

ServerEvents.tick(function (event) {
	tickCounter++
	if (tickCounter % SCAN_INTERVAL !== 0) return

	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				syncPlayer(players.get(i), false)
			} catch (e) {}
		}
	} catch (e) {
		console.warn('[仙魔境界] 扫描失败：' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		syncPlayer(event.player, true)
	} catch (e) {
		console.warn('[仙魔境界] 登录同步失败：' + e)
	}
})

console.info('[仙魔境界] 已加载：每 ' + SCAN_INTERVAL + ' tick 自动写入境界标签（只加不减）')

// =====================================================================
// 调试命令：/xianm realm
//   手动触发一次同步并输出诊断信息，便于排查
// =====================================================================
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianm')
		var realm = Commands.literal('realm')

		realm.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				syncPlayer(player, true)
				var tags = player.getTags()
				var list = []
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					if (t.indexOf('realm_') === 0 || t.indexOf('substage_') === 0) list.push(t)
				}
				ctx.source.sendSuccess(Text.gold('【境界标签】' + (list.length ? list.join(', ') : '（无）')), false)
			} catch (e) {
				console.warn('[仙魔境界] 命令执行失败：' + e)
			}
			return 1
		})

		root.then(realm)
		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[仙魔境界] 注册命令失败：' + e)
	}
})