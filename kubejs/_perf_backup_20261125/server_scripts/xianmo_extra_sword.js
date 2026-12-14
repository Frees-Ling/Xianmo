// Xianmo extra tags #2: sword / luchen / peach / fenjue / du-body / yihuo bridges.
// All accessors verified against bytecode:
//   TaixuTechnique.rank(data)I, learned(data)Z, mastery(data)J          (static)
//   PeachTechnique.rank(data)I, learned(data)Z                          (static)
//   SwordArt.playable()List<SwordArt>, art.spell()Spell                 (static list)
//   CultivationData.hasSpell(Spell)Z, getIdentityId()String, getPhysique()Physique
//   PeachRuntime.out(Player)Z                                            (static)
//   LuchenSkill.ZHANCHEN/ZHUIHUN/ZHUIXIAO/DUANFA/FAXIANG.unlocked(data)Z (instance on enum)
//   LuchenRuntime.ledger(data)CompoundTag                                 (static)
//   DuBodyIntegration.isDuBody(Player)Z                                   (static)
//   FenjueGrowth.flameCount(data)I, duplicateCount(data)I, flamesOf(data)Set,
//                isEnabled(data,String)Z                                  (static)
//   FenjueBonus.TECHNIQUE_ID = "fire_book"; CultivationData.isTechniqueEquipped(String)Z
//   player.getPersistentData().getInt('fenjue_baji_beng_cooldown')
//   player.getPersistentData().getInt('fenjue_wind_yunsha_cooldown')
//   containerMenu class name com.fenjue.tiandi.TiandiAlchemyMenu, field `virtual`
//   VirtualAlchemyCore.isCrafting()Z / pillCount()I
var XS_SCAN_INTERVAL = 20

var xsClassCache = {}

function xsClass(name) {
	if (xsClassCache[name] === undefined) {
		try {
			xsClassCache[name] = Java.loadClass(name)
		} catch (err) {
			xsClassCache[name] = null
			console.warn('[xianmo-sword] cannot load ' + name + ': ' + err)
		}
	}
	return xsClassCache[name]
}

function xsData(player) {
	var CC = xsClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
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

function xsTag(player, tag) {
	try {
		var tags = player.getTags()
		if (tags && tags.contains(tag)) return false
		player.addTag(tag)
		return true
	} catch (e) {
		return false
	}
}

function xsInt(fn, fallback) {
	try {
		var v = fn()
		if (v === null || v === undefined) return fallback
		var n = parseInt(String(v), 10)
		return isNaN(n) ? fallback : n
	} catch (e) {
		return fallback
	}
}

function xsBool(fn) {
	try {
		return fn() === true
	} catch (e) {
		return false
	}
}

function xsStr(fn, fallback) {
	try {
		var v = fn()
		return (v === null || v === undefined) ? fallback : String(v)
	} catch (e) {
		return fallback
	}
}

function xsPd(player) {
	try { return player.getPersistentData() } catch (e) { return null }
}

function xsPdBool(player, key) {
	try { var pd = xsPd(player); return pd ? pd.getBoolean(key) === true : false } catch (e) { return false }
}

function xsPdSetBool(player, key, value) {
	try { var pd = xsPd(player); if (pd) pd.putBoolean(key, value === true) } catch (e) {}
}

function xsPdInt(player, key, fallback) {
	try { var pd = xsPd(player); return pd ? pd.getInt(key) : fallback } catch (e) { return fallback }
}

function xsPdSetInt(player, key, value) {
	try { var pd = xsPd(player); if (pd) pd.putInt(key, value | 0) } catch (e) {}
}

function xsPhysiqueId(data) {
	return xsStr(function () {
		var p = data.getPhysique()
		return p ? p.id() : ''
	}, '')
}

function xsRegKey(registry, obj) {
	try {
		if (!registry || !obj) return ''
		var rl = registry.getKey(obj)
		return rl ? String(rl) : ''
	} catch (e) {
		return ''
	}
}

// count learned arts inside playable index range [from, to)
function xsArtCount(data, from, to) {
	var SwordArt = xsClass('cn.xiaoxiang.addons.primordial.sword.SwordArt')
	if (!SwordArt) return -1
	var n = 0
	try {
		var list = SwordArt.playable()
		for (var i = from; i < to && i < list.size(); i++) {
			var art = list.get(i)
			if (!art) continue
			try {
				if (data.hasSpell(art.spell()) === true) n++
			} catch (e) {}
		}
		return n
	} catch (e) {
		return -1
	}
}

function xsNearby(player, radius, match) {
	try {
		var list = player.level.getEntities(player, player.getBoundingBox().inflate(radius))
		var it = list.iterator()
		while (it.hasNext()) {
			var e = it.next()
			if (!e || e === player) continue
			try {
				if (match(e)) return true
			} catch (err) {}
		}
	} catch (e) {}
	return false
}

function xsHasMobEffect(entity, wantKey) {
	try {
		var ForgeRegistries = xsClass('net.minecraftforge.registries.ForgeRegistries')
		var effects = entity.getActiveEffects()
		var it = effects.iterator()
		while (it.hasNext()) {
			var inst = it.next()
			if (!inst) continue
			var eff = inst.getEffect()
			if (!eff) continue
			var key = xsRegKey(ForgeRegistries.MOB_EFFECTS, eff)
			if (key === wantKey) return true
		}
	} catch (e) {}
	return false
}

function xsEntityTypeKey(entity) {
	try {
		var ForgeRegistries = xsClass('net.minecraftforge.registries.ForgeRegistries')
		return xsRegKey(ForgeRegistries.ENTITY_TYPES, entity.getType())
	} catch (e) {
		return ''
	}
}

// Fenjue handle: any flame disabled then all enabled again
function xsFlameFlip(player, data) {
	var FenjueGrowth = xsClass('com.fenjue.FenjueGrowth')
	if (!FenjueGrowth) return false
	try {
		var flames = FenjueGrowth.flamesOf(data)
		if (!flames || flames.isEmpty()) return false
		var disabled = 0
		var it = flames.iterator()
		while (it.hasNext()) {
			var id = String(it.next())
			try {
				if (FenjueGrowth.isEnabled(data, id) !== true) disabled++
			} catch (e) {}
		}
		if (disabled > 0) {
			xsPdSetBool(player, 'xs_flip_seen', true)
			return false
		}
		return xsPdBool(player, 'xs_flip_seen')
	} catch (e) {
		return false
	}
}

function xsSync(player, verbose) {
	var data = xsData(player)
	if (!data) {
		if (verbose) console.info('[xianmo-sword] no cultivation data')
		return
	}
	var wrote = []
	function put(tag, cond) {
		if (cond === true && xsTag(player, tag)) wrote.push(tag)
	}

	var identity = xsStr(function () { return data.getIdentityId() }, '')
	var physique = xsPhysiqueId(data)

	// --- taixu (听剑问道) ---
	var Taixu = xsClass('cn.xiaoxiang.addons.primordial.sword.TaixuTechnique')
	var taixuRank = Taixu ? xsInt(function () { return Taixu.rank(data) }, -1) : -1
	var taixuLearned = Taixu ? xsBool(function () { return Taixu.learned(data) }) : false
	put('sword_identity_taixu', identity === 'primordial_taixu_heir')
	put('sword_body_taixu', physique === 'primordial_taixu_sword_body')
	put('sword_taixu_stage1_m0', taixuLearned)
	put('sword_taixu_stage3_m400', taixuRank >= 2)
	put('sword_taixu_stage5_m6400', taixuRank >= 4)
	put('sword_taixu_stage7_m100000', taixuRank >= 6)
	var arts8 = xsArtCount(data, 0, 8)
	var arts16 = xsArtCount(data, 8, 16)
	var arts25 = xsArtCount(data, 16, 25)
	put('sword_taixu_arts_8', arts8 >= 8)
	put('sword_taixu_arts_16', arts16 >= 8)
	put('sword_taixu_arts_25', arts25 >= 9)
	put('sword_taixu_complete', physique === 'primordial_taixu_sword_body' && taixuRank >= 6 && arts8 >= 8 && arts16 >= 8 && arts25 >= 9)

	// --- peach (桃华剑藏) ---
	var Peach = xsClass('cn.xiaoxiang.addons.primordial.peach.PeachTechnique')
	var peachRank = Peach ? xsInt(function () { return Peach.rank(data) }, -1) : -1
	var PeachRuntime = xsClass('cn.xiaoxiang.addons.primordial.peach.PeachRuntime')
	put('taohua_identity_swordgod', identity === 'primordial_peach_swordgod')
	put('taohua_body_sword', physique === 'primordial_peach_sword_body')
	put('taohua_stage7_m100000', peachRank >= 6)
	put('taohua_out', PeachRuntime ? xsBool(function () { return PeachRuntime.out(player) }) : false)

	// --- luchen (戮尘剑体) ---
	put('luchen_mortal_body', physique === 'primordial_luchen_mortal_body')
	var LuchenSkill = xsClass('cn.xiaoxiang.addons.primordial.luchen.LuchenSkill')
	if (LuchenSkill) {
		var luchen = [['ZHANCHEN', 'luchen_skill_zhanchen'], ['ZHUIHUN', 'luchen_skill_zhuihun'],
			['ZHUIXIAO', 'luchen_skill_zhuixiao'], ['DUANFA', 'luchen_skill_duanfa'],
			['FAXIANG', 'luchen_skill_faxiang']]
		for (var i = 0; i < luchen.length; i++) {
			var skill = luchen[i]
			var ok = false
			try {
				var constObj = LuchenSkill[skill[0]]
				if (constObj) ok = constObj.unlocked(data) === true
			} catch (e) {}
			put(skill[1], ok)
		}
	}

	// --- du body (毒体斗技) ---
	var DuBody = xsClass('com.fenjue.duti.DuBodyIntegration')
	var isDu = DuBody ? xsBool(function () { return DuBody.isDuBody(player) }) : false
	put('du_body', isDu)
	put('du_domain', isDu && xsNearby(player, 5.0, function (e) {
		return xsHasMobEffect(e, 'fenjue:du_poison')
	}))
	put('du_xiaoyan_met', xsNearby(player, 16.0, function (e) {
		return xsEntityTypeKey(e) === 'fenjue:xiao_yan'
	}))

	// --- fenjue (焚诀 / 异火) ---
	var pd = null
	try { pd = player.getPersistentData() } catch (e) {}
	if (pd) {
		put('fenjue_baji_cast', xsInt(function () { return pd.getInt('fenjue_baji_beng_cooldown') }, 0) > 0)
		put('fenjue_wind_cast', xsInt(function () { return pd.getInt('fenjue_wind_yunsha_cooldown') }, 0) > 0)
	}
	var FenjueGrowth = xsClass('com.fenjue.FenjueGrowth')
	var flameCount = FenjueGrowth ? xsInt(function () { return FenjueGrowth.flameCount(data) }, 0) : 0
	var dupCount = FenjueGrowth ? xsInt(function () { return FenjueGrowth.duplicateCount(data) }, 0) : 0
	var fireEquipped = xsBool(function () { return data.isTechniqueEquipped('fire_book') })
	put('xmq_fenjue_equipped', fireEquipped)
	put('xmq_fenjue_dupcount_8', dupCount >= 8)
	put('fenjue_flamecount_1', flameCount >= 1)
	put('fenjue_flamecount_21', flameCount >= 21)
	put('fenjue_dupcount_1', dupCount >= 1)
	put('fenjue_grandmaster', fireEquipped && flameCount >= 23)
	put('yihuo_flamecount_22', flameCount >= 22)
	put('yihuo_flamecount_23', fireEquipped && flameCount >= 22)
	put('fenjue_switch_flip', xsFlameFlip(player, data))

	// --- tiandi alchemy (天地为炉) ---
	var menu = null
	try { menu = player.containerMenu } catch (e) {}
	var menuName = ''
	if (menu) {
		try { menuName = String(menu.getClass().getName()) } catch (e) {}
	}
	var isTiandi = menuName.indexOf('com.fenjue.tiandi.TiandiAlchemyMenu') === 0
	if (isTiandi) {
		xsPdSetBool(player, 'xs_menu_seen', true)
		if (!xsPdBool(player, 'xs_menu_open')) {
			xsPdSetBool(player, 'xs_menu_open', true)
			xsPdSetInt(player, 'xs_xp_open', xsInt(function () { return data.getAlchemyXp() }, -1))
		}
		var produced = 0
		try {
			var core = menu.virtual
			if (core) produced = xsInt(function () { return core.pillCount() }, 0)
		} catch (e) {}
		put('fenjue_tiandi_open', true)
		if (produced > 0) {
			put('fenjue_tiandi_craft', true)
			put('fenjue_tiandi_close', true)
		}
	} else if (xsPdBool(player, 'xs_menu_open')) {
		// menu just closed
		xsPdSetBool(player, 'xs_menu_open', false)
		var xpNow = xsInt(function () { return data.getAlchemyXp() }, -1)
		var xpOpen = xsPdInt(player, 'xs_xp_open', -1)
		if (xpOpen >= 0 && xpNow > xpOpen) {
			put('fenjue_tiandi_craft', true)
		}
		if (xsPdBool(player, 'xs_menu_seen')) put('fenjue_tiandi_close', true)
		xsPdSetInt(player, 'xs_xp_open', -1)
	}

	if (verbose) {
		var ledger = {}
		try {
			var LuchenRuntime = xsClass('cn.xiaoxiang.addons.primordial.luchen.LuchenRuntime')
			if (LuchenRuntime) {
				var tag = LuchenRuntime.ledger(data)
				if (tag) ledger = { slashes: String(tag.getLong('luchen_slashes')), dragons: String(tag.getLong('luchen_dragons')) }
			}
		} catch (e) {}
		console.info('[xianmo-sword] ' + player.getName().getString() +
			' identity=' + identity + ' physique=' + physique +
			' taixuRank=' + taixuRank + ' taixuLearned=' + taixuLearned +
			' arts=' + arts8 + '/' + arts16 + '/' + arts25 +
			' peachRank=' + peachRank + ' flameCount=' + flameCount +
			' dupCount=' + dupCount + ' fireEquipped=' + fireEquipped +
			' duBody=' + isDu + ' menu=' + (menuName || 'none') +
			' ledger=' + JSON.stringify(ledger) +
			' wrote=' + (wrote.length ? wrote.join(',') : 'none'))
	}
}

var xsTick = 0

ServerEvents.tick(function (event) {
	xsTick++
	if (xsTick % XS_SCAN_INTERVAL !== 0) return
	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			try {
				xsSync(players.get(i), false)
			} catch (e) {}
		}
	} catch (e) {
		console.warn('[xianmo-sword] tick scan failed: ' + e)
	}
})

PlayerEvents.loggedIn(function (event) {
	try {
		xsSync(event.player, true)
	} catch (e) {
		console.warn('[xianmo-sword] login sync failed: ' + e)
	}
})

console.info('[xianmo-sword] loaded: sword/luchen/peach/fenjue tags every ' + XS_SCAN_INTERVAL + ' ticks')

ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return
		var root = Commands.literal('xianmosword')
		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xsSync(player, true)
				var list = []
				var tags = player.getTags()
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					var prefixes = ['sword_', 'taohua_', 'luchen_', 'du_', 'fenjue_', 'yihuo_']
					for (var k = 0; k < prefixes.length; k++) {
						if (t.indexOf(prefixes[k]) === 0) { list.push(t); break }
					}
				}
				ctx.source.sendSuccess(Text.gold('[xianmo-sword] tags: ' + (list.length ? list.join(', ') : 'none')), false)
			} catch (e) {
				console.warn('[xianmo-sword] command failed: ' + e)
			}
			return 1
		})
		event.dispatcher.register(root)
	} catch (e) {
		console.warn('[xianmo-sword] register command failed: ' + e)
	}
})