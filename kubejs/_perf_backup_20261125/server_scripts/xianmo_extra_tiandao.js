// Xianmo extra tags #3: tiandao (天道) + tianming (天命) bridges.
// Verified bytecode:
//   com.tiandao.PlayerData (all static):
//     getSystem(Player)String, getLevel(Player)I (1..5), getSigninTotal(Player)I,
//     getTaskRound(Player)[I, getCraftedCount(Player)I, getLastIdent(Player)String,
//     getBoneStacks(Player)I
//   com.tiandao.XiaoxiangBridge: identityId(Player)String ('chuan_yue_zhe'), physiqueId(Player)String
//   primordial bridge: player.getPersistentData()
//     .getCompound('PlayerPersisted').getCompound('primordial_system_v1')
//     keys: kind (String, '' when unbound), totals (CompoundTag, SystemMetric.name -> long)
// Tags: tq_*
var XTQ_SCAN_INTERVAL = 20

var xtqClassCache = {}

function xtqClass(name) {
	if (xtqClassCache[name] === undefined) {
		try {
			xtqClassCache[name] = Java.loadClass(name)
		} catch (err) {
			xtqClassCache[name] = null
			console.warn('[xianmo-tiandao] cannot load ' + name + ': ' + err)
		}
	}
	return xtqClassCache[name]
}

function xtqTag(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function xtqStr(fn, fallback) {
	try {
		var v = fn()
		return (v === null || v === undefined) ? fallback : String(v)
	} catch (e) {
		return fallback
	}
}

function xtqInt(fn, fallback) {
	try {
		var v = fn()
		if (v === null || v === undefined) return fallback
		var n = parseInt(String(v), 10)
		return isNaN(n) ? fallback : n
	} catch (e) {
		return fallback
	}
}

function xtqBool(fn) {
	try {
		return fn() === true
	} catch (e) {
		return false
	}
}

var XTQ_KINDS = ['war', 'arcane', 'alchemy', 'explorer', 'sect', 'fate', 'artificer', 'beast', 'garden', 'merchant']

// first-use metric rules per kind: [metricA, minA, metricB or '', minB or 0, useOr]
var XTQ_FIRST = {
	war: ['CULTIVATOR_KILLS', 3, '', 0, false],
	arcane: ['SPELL_VARIETY', 2, 'COMBAT_CASTS', 1, false],
	alchemy: ['ALCHEMY_PILLS', 1, '', 0, false],
	explorer: ['SURVEYS', 1, '', 0, false],
	sect: ['SECT_WORK', 1, 'SECT_DEPOSITS', 1, true],
	fate: ['DIVINATIONS', 1, 'OPPORTUNITIES', 1, false],
	artificer: ['REFINED_ITEMS', 1, 'CRAFTS', 1, true],
	beast: ['PET_KILLS', 1, 'PET_CULTIVATOR_KILLS', 1, true],
	garden: ['GARDEN_CYCLES', 1, 'HARVESTS', 1, true],
	merchant: ['TRADE_ORDERS', 1, '', 0, false]
}

function xtqSystemState(player) {
	var out = { ok: false, kind: '', totals: null }
	try {
		var pd = player.getPersistentData()
		var persisted = pd.getCompound('PlayerPersisted')
		if (!persisted) return out
		var root = persisted.getCompound('primordial_system_v1')
		if (!root) return out
		out.ok = true
		out.kind = String(root.getString('kind') || '')
		out.totals = root.getCompound('totals')
	} catch (e) {}
	return out
}

function xtqMetric(st, name) {
	if (!st || !st.totals) return 0
	try {
		return parseInt(String(st.totals.getLong(name)), 10) || 0
	} catch (e) {
		return 0
	}
}

function xtqSync(player, verbose) {
	var PlayerData = xtqClass('com.tiandao.PlayerData')
	var Bridge = xtqClass('com.tiandao.XiaoxiangBridge')
	if (!PlayerData) {
		if (verbose) console.info('[xianmo-tiandao] PlayerData missing')
		return
	}
	var wrote = []
	function put(tag, cond) {
		if (cond === true && xtqTag(player, tag)) wrote.push(tag)
	}

	var identity = Bridge ? xtqStr(function () { return Bridge.identityId(player) }, '') : ''
	var physique = Bridge ? xtqStr(function () { return Bridge.physiqueId(player) }, '') : ''
	var system = xtqStr(function () { return PlayerData.getSystem(player) }, '')
	var level = xtqInt(function () { return PlayerData.getLevel(player) }, 0)
	var signinTotal = xtqInt(function () { return PlayerData.getSigninTotal(player) }, 0)
	var crafted = xtqInt(function () { return PlayerData.getCraftedCount(player) }, 0)
	var lastIdent = xtqStr(function () { return PlayerData.getLastIdent(player) }, '')
	var boneStacks = xtqInt(function () { return PlayerData.getBoneStacks(player) }, 0)
	var rounds = [0, 0, 0]
	try {
		var arr = PlayerData.getTaskRound(player)
		if (arr) {
			for (var i = 0; i < arr.length && i < 3; i++) rounds[i] = parseInt(String(arr[i]), 10) || 0
		}
	} catch (e) {}

	// --- 天道令途 ---
	put('tq_origin_wanderer', identity === 'chuan_yue_zhe' || lastIdent === 'chuan_yue_zhe')
	put('tq_sys_bound', system !== '')
	put('tq_sys_lv2', level >= 2)
	put('tq_sys_lv3', level >= 3)
	put('tq_sys_lv4', level >= 4)
	put('tq_sys_lv5', level >= 5)
	put('tq_signin_1', signinTotal >= 1)
	put('tq_signin_3', signinTotal >= 3)
	put('tq_task_round_1', rounds[0] >= 1 || rounds[1] >= 1 || rounds[2] >= 1)
	put('tq_craft_16', crafted >= 16)

	// --- 至尊骨 / 洗髓换体 ---
	put('tq_bone_awaken', physique === 'zhi_zun_gu' || boneStacks > 0)
	var baseKey = 'xianmo_physique_base'
	var base = ''
	try { base = String(player.getPersistentData().getString(baseKey) || '') } catch (e) {}
	if (physique !== '' && base === '') {
		try { player.getPersistentData().putString(baseKey, physique) } catch (e) {}
	} else if (physique !== '' && base !== '' && physique !== base) {
		put('tq_physique_remold', true)
	}

	// --- 天道八系深修 ---
	var deepMap = {
		bounty: level >= 2, rebirth: level >= 2, herb: level >= 2, luck: level >= 2,
		beast: level >= 2, alchemy: level >= 2, forge: level >= 2, bone: level >= 5
	}
	for (var dk in deepMap) {
		if (Object.prototype.hasOwnProperty.call(deepMap, dk)) put('tq_sys_deep_tiandao_' + dk, deepMap[dk] === true)
	}

	// --- 天命十系 ---
	var st = xtqSystemState(player)
	var up = xtqMetric(st, 'MODULE_UPGRADES')
	var uses = xtqMetric(st, 'ACTIVE_USES')
	for (var k = 0; k < XTQ_KINDS.length; k++) {
		var kind = XTQ_KINDS[k]
		var bound = st.kind === kind
		put('tq_tm_bind_' + kind, bound)
		put('tq_tm_module_' + kind, bound && up >= 1)
		put('tq_tm_ability_' + kind, bound && uses >= 1)
		var rule = XTQ_FIRST[kind]
		if (rule) {
			var a = xtqMetric(st, rule[0])
			var b = rule[2] ? xtqMetric(st, rule[2]) : 0
			var cond = false
			if (rule[4]) cond = a >= rule[1] || (rule[2] !== '' && b >= rule[3])
			else cond = a >= rule[1] && (rule[2] === '' || b >= rule[3])
			put('tq_tm_first_' + kind, bound && cond)
		}
	}

	if (verbose) {
		console.info('[xianmo-tiandao] ' + player.getName().getString() +
			' identity=' + identity + ' physique=' + physique +
			' system=' + system + ' level=' + level +
			' signin=' + signinTotal + ' crafted=' + crafted +
			' rounds=' + rounds.join('/') + ' lastIdent=' + lastIdent +
			' kind=' + st.kind + ' up=' + up + ' uses=' + uses +
			' pills=' + xtqMetric(st, 'ALCHEMY_PILLS') +
			' surveys=' + xtqMetric(st, 'SURVEYS') +
			' div=' + xtqMetric(st, 'DIVINATIONS') +
			' wrote=' + (wrote.length ? wrote.join(',') : 'none'))
	}
}

var xtqTick = 0

ServerEvents.tick(function (event) {
	xtqTick++
	if (xtqTick % XTQ_SCAN_INTERVAL !== 0) return
	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				xtqSync(players.get(i), false)
			} catch (e) {}
		}
	} catch (e) {
		console.warn('[xianmo-tiandao] tick scan failed: ' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		xtqSync(event.player, true)
	} catch (e) {
		console.warn('[xianmo-tiandao] login sync failed: ' + e)
	}
})

console.info('[xianmo-tiandao] loaded: tiandao/tianming tags every ' + XTQ_SCAN_INTERVAL + ' ticks')

ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return
		var root = Commands.literal('xianmtiandao')
		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xtqSync(player, true)
				var list = []
				var tags = player.getTags()
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					if (t.indexOf('tq_') === 0) list.push(t)
				}
				ctx.source.sendSuccess(Text.gold('[xianmo-tiandao] tags: ' + (list.length ? list.join(', ') : 'none')), false)
			} catch (e) {
				console.warn('[xianmo-tiandao] command failed: ' + e)
			}
			return 1
		})
		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[xianmo-tiandao] register command failed: ' + e)
	}
})