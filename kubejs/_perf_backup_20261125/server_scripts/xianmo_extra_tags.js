// Xianmo extra tags #1: realm-peak progress detection + natal treasure.
// FTB StageTask reads player tags every 20 ticks -> gamestage tasks auto-complete.
// Data source (bytecode verified):
//   CultivationCapability.get(player) -> CultivationData
//   data.getRealm()      -> Realm,   Realm.id() : String
//   data.getSubStage()   -> SubStage, SubStage.id() : String, SubStage.isPeak() : boolean
//   data.canBreakthrough(): boolean
//   data.getCultivationProgress() : long ; Realm.maxQi(SubStage) : int
//   data.getNatalTreasure() -> ItemStack
// Tags: realm_<realmId>_peak, natal_treasure
var XT_SCAN_INTERVAL = 20

var xtClassCache = {}

function xtLoadClass(name) {
	if (xtClassCache[name] === undefined) {
		try {
			xtClassCache[name] = Java.loadClass(name)
		} catch (err) {
			xtClassCache[name] = null
			console.warn('[xianmo-extra] cannot load ' + name + ': ' + err)
		}
	}
	return xtClassCache[name]
}

function xtCultivationData(player) {
	var CC = xtLoadClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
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

function xtAddTag(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function xtSafe(fn, fallback) {
	try {
		var v = fn()
		return (v === null || v === undefined) ? fallback : v
	} catch (e) {
		return fallback
	}
}

// returns a small object describing the player realm state (for the debug command)
function xtRealmInfo(data) {
	var info = { realm: '', sub: '', peak: false, canBreak: false, progress: 0, maxQi: 0 }
	try {
		var r = data.getRealm()
		if (r) info.realm = String(xtSafe(function () { return r.id() }, '?'))
	} catch (e) {}
	try {
		var s = data.getSubStage()
		if (s) {
			info.sub = String(xtSafe(function () { return s.id() }, '?'))
			info.peak = xtSafe(function () { return s.isPeak() === true }, false) === true
		}
	} catch (e) {}
	info.canBreak = xtSafe(function () { return data.canBreakthrough() === true }, false) === true
	info.progress = parseInt(String(xtSafe(function () { return data.getCultivationProgress() }, 0)), 10) || 0
	return info
}

function xtSync(player, verbose) {
	var data = xtCultivationData(player)
	if (!data) {
		if (verbose) console.info('[xianmo-extra] no cultivation data')
		return
	}

	var info = xtRealmInfo(data)
	var gained = false
	var tags = []

	// 1) realm peak: substage peak OR ready to break through
	if (info.realm && info.realm !== 'mortal' && (info.peak || info.canBreak)) {
		var peakTag = 'realm_' + info.realm + '_peak'
		if (xtAddTag(player, peakTag)) {
			gained = true
			tags.push(peakTag)
		}
	}

	// 2) natal treasure bound
	try {
		var natal = data.getNatalTreasure()
		if (natal && natal.isEmpty && !natal.isEmpty()) {
			if (xtAddTag(player, 'natal_treasure')) {
				gained = true
				tags.push('natal_treasure')
			}
		}
	} catch (e) {}

	if (verbose) {
		console.info('[xianmo-extra] ' + player.getName().getString() +
			' realm=' + info.realm + ' sub=' + info.sub +
			' peak=' + info.peak + ' canBreak=' + info.canBreak +
			' progress=' + info.progress + ' maxQi=' + info.maxQi +
			(gained ? ' wrote=' + tags.join(',') : ' wrote=none'))
	}
}

var xtTick = 0

ServerEvents.tick(function (event) {
	xtTick++
	if (xtTick % XT_SCAN_INTERVAL !== 0) return
	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				xtSync(players.get(i), false)
			} catch (e) {}
		}
	} catch (e) {
		console.warn('[xianmo-extra] tick scan failed: ' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		xtSync(event.player, true)
	} catch (e) {
		console.warn('[xianmo-extra] login sync failed: ' + e)
	}
})

console.info('[xianmo-extra] loaded: realm peak + natal treasure tags every ' + XT_SCAN_INTERVAL + ' ticks')

ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return
		var root = Commands.literal('xianmextra')
		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xtSync(player, true)
				var data = xtCultivationData(player)
				var msg = 'no data'
				if (data) {
					var info = xtRealmInfo(data)
					msg = 'realm=' + info.realm + ' sub=' + info.sub +
						' peak=' + info.peak + ' canBreak=' + info.canBreak +
						' progress=' + info.progress
				}
				var list = []
				var tags = player.getTags()
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					if (t === 'natal_treasure' || (t.indexOf('realm_') === 0 && t.lastIndexOf('_peak') === t.length - 5)) list.push(t)
				}
				ctx.source.sendSuccess(Text.gold('[xianmo-extra] ' + msg + ' | tags: ' + (list.length ? list.join(', ') : 'none')), false)
			} catch (e) {
				console.warn('[xianmo-extra] command failed: ' + e)
			}
			return 1
		})
		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[xianmo-extra] register command failed: ' + e)
	}
})