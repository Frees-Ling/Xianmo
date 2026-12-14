// Xianmo extra tags #4: guixu (诡墟) / spell wheel / talisman / ward core / planet ruin.
// Verified bytecode:
//   com.xianmo.guixu.Containment (static): containedCount(ServerPlayer)I, inArray(ServerPlayer)Z,
//     arraySize(ServerPlayer)I
//   com.xianmo.guixu.Guiqi (static): state(ServerPlayer)State  -> public fields events, dissipation (int)
//   com.xianmo.guixu.RealmManager (static): isInside(ServerPlayer)Z, state(ServerPlayer)Session
//   cn.xiaoxiang.addons.primordial.space.PlanetRuinState: static get(ServerLevel), instance mask()J
//   CultivationData.getCustomSpellCount()I, getEquippedCustomSpells(), getLearnedSpells()
//   CustomSpellBook.ABSOLUTE_MAX_DEFINITIONS (static int, read at runtime)
// Tags: xmq_*
var XMQ_SCAN_INTERVAL = 20

var xmqClassCache = {}

function xmqClass(name) {
	if (xmqClassCache[name] === undefined) {
		try {
			xmqClassCache[name] = Java.loadClass(name)
		} catch (err) {
			xmqClassCache[name] = null
			console.warn('[xianmo-misc] cannot load ' + name + ': ' + err)
		}
	}
	return xmqClassCache[name]
}

function xmqData(player) {
	var CC = xmqClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
	if (!CC) return null
	try {
		var a = CC.get(player)
		if (a) {
			if (a.isPresent) return a.isPresent() ? a.orElse(null) : null
			return a
		}
	} catch (e) {}
	try {
		var o = player.getCapability(CC.CAPABILITY)
		if (o) {
			if (o.isPresent) return o.isPresent() ? o.orElse(null) : null
			return o
		}
	} catch (e) {}
	return null
}

function xmqTag(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function xmqPd(player) {
	try { return player.getPersistentData() } catch (e) { return null }
}

function xmqPdBool(player, key) {
	try { var pd = xmqPd(player); return pd ? pd.getBoolean(key) === true : false } catch (e) { return false }
}

function xmqPdSetBool(player, key, value) {
	try { var pd = xmqPd(player); if (pd) pd.putBoolean(key, value === true) } catch (e) {}
}

function xmqInt(fn, fallback) {
	try {
		var v = fn()
		if (v === null || v === undefined) return fallback
		var n = parseInt(String(v), 10)
		return isNaN(n) ? fallback : n
	} catch (e) {
		return fallback
	}
}

function xmqBool(fn) {
	try {
		return fn() === true
	} catch (e) {
		return false
	}
}

function xmqLearned(data, name) {
	try {
		var set = data.getLearnedSpells()
		if (set) {
			if (set.contains && set.contains(name) === true) return true
			var it = set.iterator()
			while (it.hasNext()) {
				var id = String(it.next())
				if (id === name || id.indexOf(name) >= 0) return true
			}
		}
	} catch (e) {}
	return false
}

function xmqEquippedCount(data) {
	try {
		var eq = data.getEquippedCustomSpells()
		if (eq === null || eq === undefined) return 0
		if (eq.length !== undefined && typeof eq.length === 'number') return eq.length
		if (eq.size && typeof eq.size === 'function') return eq.size()
		if (eq.isEmpty && typeof eq.isEmpty === 'function') return eq.isEmpty() ? 0 : 1
		return 1
	} catch (e) {
		return 0
	}
}

function xmqHasWardCore(player) {
	try {
		var ForgeRegistries = xmqClass('net.minecraftforge.registries.ForgeRegistries')
		var inv = player.getInventory()
		for (var i = 0; i < inv.getContainerSize(); i++) {
			var stack = inv.getItem(i)
			if (!stack || stack.isEmpty()) continue
			var item = stack.getItem()
			if (!item) continue
			var rl = ForgeRegistries.ITEMS.getKey(item)
			if (!rl) continue
			var key = String(rl)
			if (key.indexOf('ward_core_') >= 0) return true
		}
	} catch (e) {}
	return false
}

function xmqSync(player, verbose) {
	var data = xmqData(player)
	var wrote = []
	function put(tag, cond) {
		if (cond === true && xmqTag(player, tag)) wrote.push(tag)
	}

	var customCount = data ? xmqInt(function () { return data.getCustomSpellCount() }, 0) : 0
	var equipped = data ? xmqEquippedCount(data) : 0
	var CustomSpellBook = xmqClass('com.xiaoxiang.cultivation.cultivation.spell.custom.CustomSpellBook')
	var bookMax = CustomSpellBook ? xmqInt(function () { return CustomSpellBook.ABSOLUTE_MAX_DEFINITIONS }, 0) : 0
	put('xmq_custom_spell_book_full', data !== null && bookMax > 0 && customCount >= bookMax)
	put('xmq_custom_spell_equipped', equipped > 0)

	if (data) {
		put('xmq_spell_ink_seal', xmqLearned(data, 'ink_seal'))
		put('xmq_spell_qi_transfer', xmqLearned(data, 'qi_transfer'))
		put('xmq_spell_qingyuan_twin_ward', xmqLearned(data, 'qingyuan_twin_ward'))
		put('xmq_spell_rune_thunder_trap', xmqLearned(data, 'rune_thunder_trap'))
		put('xmq_spell_spell_reflection', xmqLearned(data, 'spell_reflection'))
	}

	// --- 诡墟 ---
	var Containment = xmqClass('com.xianmo.guixu.Containment')
	var contained = 0
	var inArray = false
	var arraySize = 0
	if (Containment) {
		contained = xmqInt(function () { return Containment.containedCount(player) }, 0)
		inArray = xmqBool(function () { return Containment.inArray(player) })
		arraySize = xmqInt(function () { return Containment.arraySize(player) }, 0)
	}
	put('xmq_guixu_contained', contained >= 1)
	put('xmq_guixu_array_active', inArray && arraySize >= 1)

	var Guiqi = xmqClass('com.xianmo.guixu.Guiqi')
	var guiqiEvents = 0
	var guiqiDissipation = 0
	if (Guiqi) {
		try {
			var st = Guiqi.state(player)
			if (st) {
				guiqiEvents = xmqInt(function () { return st.events }, 0)
				guiqiDissipation = xmqInt(function () { return st.dissipation }, 0)
			}
		} catch (e) {}
	}
	put('xmq_guixu_guiqi_incident', guiqiEvents >= 1 || guiqiDissipation > 0)

	// 客栈脱身：RealmManager.isInside 由真变假（曾在客栈内，现已离开）
	var RealmManager = xmqClass('com.xianmo.guixu.RealmManager')
	var inside = RealmManager ? xmqBool(function () { return RealmManager.isInside(player) }) : false
	if (inside) {
		xmqPdSetBool(player, 'xmq_inn_inside', true)
	} else if (xmqPdBool(player, 'xmq_inn_inside')) {
		put('xmq_guixu_inn_escape', true)
		xmqPdSetBool(player, 'xmq_inn_inside', false)
	}

	// --- 星穹破星 ---
	var RuinState = xmqClass('cn.xiaoxiang.addons.primordial.space.PlanetRuinState')
	var mask = 0
	if (RuinState) {
		try {
			var ruin = RuinState.get(player.getLevel())
			if (ruin) mask = xmqInt(function () { return ruin.mask() }, 0)
		} catch (e) {}
	}
	put('xmq_planet_ruin', mask !== 0)

	// --- 阵心 ---
	var ward = xmqHasWardCore(player)
	put('xmq_ward_core', ward)

	if (verbose) {
		console.info('[xianmo-misc] ' + player.getName().getString() +
			' customSpell=' + customCount + '/' + bookMax + ' equipped=' + equipped +
			' contained=' + contained + ' inArray=' + inArray + '/' + arraySize +
			' guiqiEvents=' + guiqiEvents + ' dissipation=' + guiqiDissipation +
			' inside=' + inside + ' ruinMask=' + mask + ' wardCore=' + ward +
			' wrote=' + (wrote.length ? wrote.join(',') : 'none'))
	}
}

var xmqTick = 0

ServerEvents.tick(function (event) {
	xmqTick++
	if (xmqTick % XMQ_SCAN_INTERVAL !== 0) return
	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				xmqSync(players.get(i), false)
			} catch (e) {}
		}
	} catch (e) {
		console.warn('[xianmo-misc] tick scan failed: ' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		xmqSync(event.player, true)
	} catch (e) {
		console.warn('[xianmo-misc] login sync failed: ' + e)
	}
})

console.info('[xianmo-misc] loaded: guixu/spell/ward/ruin tags every ' + XMQ_SCAN_INTERVAL + ' ticks')

ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return
		var root = Commands.literal('xianmomisc')
		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmqSync(player, true)
				var list = []
				var tags = player.getTags()
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					if (t.indexOf('xmq_') === 0) list.push(t)
				}
				ctx.source.sendSuccess(Text.gold('[xianmo-misc] tags: ' + (list.length ? list.join(', ') : 'none')), false)
			} catch (e) {
				console.warn('[xianmo-misc] command failed: ' + e)
			}
			return 1
		})
		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[xianmo-misc] register command failed: ' + e)
	}
})