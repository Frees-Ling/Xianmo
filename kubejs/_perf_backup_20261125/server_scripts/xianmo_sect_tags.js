// =====================================================================
// 仙魔 1.0 · 宗门标签同步（供 FTB Quests 的 gamestage 任务自动检测）
// ---------------------------------------------------------------------*// 原理与 xianmo_realm_tags.js 相同：
//   FTB StageTask 毯 20 tick 查 StageHelper.getProvider().has(player, stage)，
//   无 GameStages 时回退 EntityTagStageProvider -> player.getTags().contains(stage)。
//
// 斐据来源（字节码已核实，全部 public 只读）：
//   SectSavedData.get(ServerLevel|MinecraftServer)     -> SectSavedData
//   .registeredSect274(Entity)                         -> String 宗门id（空=未入宗）
//   .sectName274(String)                               -> String
//   .memberRole274(String, UUID)                       -> SectRole
//   .memberContribution(String, UUID)                  -> int
//   .reputationOf(String, UUID)                        -> int
//   SectRole: id()String / rank()I
//     NONE/SERVANT/OUTER_DISCIPLE/GUARD_DISCIPLE/INNER_DISCIPLE/
//     DIRECT_DISCIPLE/ELDER/GRAND_ELDER/MASTER/ANCESTOR
//
// 标签（累计写）：
//   sect_joined
//   sect_role_<roleId>              例：sect_role_elder
//   sect_role_rank_1 .. _9
//   sect_contribution_25 / _100 / _300 / _800 / _2000   （你选定的档位）
//   sect_reputation_25 / _50 / _100 / _300 / _800
//
// 注意：扠有函数/变量带 sect 前缀Ｌ避免与 realm/rank 脚本同名冲突。
// =====================================================================

var SECT_SCAN_INTERVAL = 20
var SECT_CONTRIB_STEPS = [25, 100, 300, 800, 2000]
var SECT_REPUT_STEPS = [25, 50, 100, 300, 800]
var SECT_SCALE_STEPS = [2, 3, 4, 5, 6, 7, 8, 9]
var SECT_MEMBER_STEPS = [1, 2, 4, 8, 16, 32]

var sectClassCache = {}

function sectLoadClass(name) {
	if (sectClassCache[name] === undefined) {
		try {
			sectClassCache[name] = Java.loadClass(name)
		} catch (err) {
			sectClassCache[name] = null
			console.warn('[仙魔宗门] 无法加载 ' + name + '：' + err)
		}
	}
	return sectClassCache[name]
}

function sectAddTag(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function sectWriteSteps(player, prefix, value, steps) {
	var changed = false
	for (var i = 0; i < steps.length; i++) {
		if (value >= steps[i] && sectAddTag(player, prefix + '_' + steps[i])) changed = true
	}
	return changed
}

function sectSave(player) {
	var cls = sectLoadClass('com.xiaoxiang.cultivation.cultivation.sect.SectSavedData')
	if (!cls) return null
	try {
		var server = null
		try { server = player.getServer() } catch (e) {}
		if (server === null || server === undefined) {
			try { server = player.server } catch (e) {}
		}
		if (!server) return null
		return cls.get(server)
	} catch (e) {
		console.warn('[仙魔宗门] 读取宗门存档失败：' + e)
		return null
	}
}

function sectStr(fn, fallback) {
	try {
		var v = fn()
		if (v === null || v === undefined) return fallback
		return String(v)
	} catch (e) {
		return fallback
	}
}

function sectInt(fn, fallback) {
	try {
		var v = fn()
		if (v === null || v === undefined) return fallback
		return parseInt(String(v), 10)
	} catch (e) {
		return fallback
	}
}

function sectSync(player, verbose) {
	var data = sectSave(player)
	if (!data) {
		if (verbose) console.info('[仙魔宗门] 取不到宗门存档数据')
		return
	}

	var uuid = null
	try { uuid = player.getUUID() } catch (e) {}
	if (!uuid) {
		try { uuid = player.uuid } catch (e) {}
	}
	if (!uuid) return

	var sectId = sectStr(function () { return data.registeredSect274(player) }, '')
	var joined = sectId !== '' && sectId !== 'null' && sectId !== 'none' && sectId !== '-1'

	var gained = false

	if (joined) {
		if (sectAddTag(player, 'sect_joined')) gained = true

		var roleId = sectStr(function () { return data.memberRole274(sectId, uuid).id() }, '')
		var roleRank = sectInt(function () { return data.memberRole274(sectId, uuid).rank() }, 0)

		if (roleId && roleId !== 'none' && sectAddTag(player, 'sect_role_' + roleId)) gained = true
		if (roleId && roleId !== 'none' && sectAddTag(player, 'sect_role_' + String(roleId).toLowerCase())) gained = true
		for (var i = 1; i <= 9; i++) {
			if (roleRank >= i && sectAddTag(player, 'sect_role_rank_' + i)) gained = true
		}

		var contrib = sectInt(function () { return data.memberContribution(sectId, uuid) }, 0)
		var reputation = sectInt(function () { return data.reputationOf(sectId, uuid) }, 0)

		if (sectWriteSteps(player, 'sect_contribution', contrib, SECT_CONTRIB_STEPS)) gained = true
		if (sectWriteSteps(player, 'sect_reputation', reputation, SECT_REPUT_STEPS)) gained = true

		var scale = sectInt(function () { return data.sectScaleLevel(sectId) }, 0)
		var members = sectInt(function () { return data.memberCountForGameTest(sectId) }, 0)
		if (sectWriteSteps(player, 'sect_scale', scale, SECT_SCALE_STEPS)) gained = true
		if (sectWriteSteps(player, 'sect_members', members, SECT_MEMBER_STEPS)) gained = true

		if (verbose) {
			var name = sectStr(function () { return data.sectName274(sectId) }, '?')
			console.info('[仙魔宗门] ' + player.getName().getString() + ' -> ' + name +
				' role=' + roleId + '(' + roleRank + ') contribution=' + contrib +
				' reputation=' + reputation + ' scale=' + scale + ' members=' + members)
		}
	} else if (verbose) {
		console.info('[仙魔宗门] ' + player.getName().getString() + ' 尚未加入宗门')
	}

	if (gained) {
		try {
			player.tell(Text.gold('【宗门铭刻】宗门状态已记录'))
		} catch (e) {}
	}
}

var sectTick = 0

ServerEvents.tick(function (event) {
	sectTick++
	if (sectTick % SECT_SCAN_INTERVAL !== 0) return

	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				sectSync(players.get(i), false)
			} catch (e) {}
	}
	} catch (e) {
		console.warn('[仙魔宗门] 扫描失败：' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		sectSync(event.player, true)
	} catch (e) {
		console.warn('[仙魔宗门] 登录同步失败：' + e)
	}
})

console.info('[仙魔宷门] 已加载：每 ' + SECT_SCAN_INTERVAL + ' tick 自动写入宗门标签（只加不减）')

// =====================================================================
// 调试命令：/xianmsect   （打印宗门状态与已写入标签）
// =====================================================================
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmsect')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				sectSync(player, true)
				var tags = player.getTags()
				var list = []
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					if (t.indexOf('sect_') === 0) list.push(t)
				}
				ctx.source.sendSuccess(Text.gold('【宗门标签】' + (list.length ? list.join(', ') : '（无）')), false)
			} catch (e) {
				console.warn('[仹魔宗门] 命令执行失败：' + e)
			}
			return 1
		})

		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[仙魔宗门] 注册命令失败：' + e)
	}
})