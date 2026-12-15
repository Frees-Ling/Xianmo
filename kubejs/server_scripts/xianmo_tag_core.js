// =====================================================================
// 仙魔 1.0 · KubeJS 标签同步统一核心
// ---------------------------------------------------------------------
// 本文件取代下列 7 个脚本里的 tick / 登录同步 / 命令注册：
//   xianmo_extra_misc.js / xianmo_extra_sword.js / xianmo_extra_tags.js
//   xianmo_extra_tiandao.js / xianmo_rank_tags.js / xianmo_realm_tags.js
//   xianmo_sect_tags.js
//
// 性质：性能重构（A 档），行为严格等价：
//   * 触发相位不变：仍然每 40 tick 扫描一次（全局计数器 % 40 === 0）；
//   * 标签名、写入条件、写入顺序、player.tell 文案、命令名/输出都不变；
//   * 每个玩家每轮只取一次 getTags() / getPersistentData() /
//     CultivationCapability / 境界与分阶 id，7 个模块共享同一个 ctx；
//   * 某个模块抛错时仅跳过该模块本轮（与原逐模块 try/catch 一致）；
//   * 原 7 条加载日志合并为 1 条。
// 模块顺序（沿用原脚本按文件名加载的顺序，只影响控制台日志/tell 的先后）：
//   misc → sword → extra → tiandao → rank → realm → sect
// 回滚：从 kubejs/_perf_backup_20261125/ 还原 7 个脚本并删除本文件，然后 /reload。
// =====================================================================

var XM_SCAN_INTERVAL = 40
var XM_TICK = 0

// ---------------------------------------------------------------------
// 共享工具：类加载缓存 / 修行数据解析 / 标签读写 / 持久化 NBT 读写
// ---------------------------------------------------------------------

var xmClassCache = {}

function xmLoadClass(name) {
	if (xmClassCache[name] === undefined) {
		try {
			xmClassCache[name] = Java.loadClass(name)
		} catch (err) {
			xmClassCache[name] = null
			console.warn('[xianmo-core] cannot load ' + name + ': ' + err)
		}
	}
	return xmClassCache[name]
}

// 与原 cultivationData 逻辑一致（原 5 份实现等价；真实 API 下完全相同）
function xmData(player) {
	var CC = xmLoadClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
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

// 每轮每玩家构建一次上下文：
//   player   原样玩家
//   tags     getTags() 结果（只取一次）
//   pd       getPersistentData() 结果（只取一次）
//   data     修行数据（只解析一次）
//   realm    getRealm().id() 的字符串（可为 null）
//   sub      getSubStage().id() 的字符串（可为 null）
//   subObj   getSubStage() 对象（供 extra 模块读 isPeak）
//   wrote    本轮已写入标签表（避免重复 addTag / 消除 Set 可见性疑虑）
//   tagsFailed 记录 getTags() 是否抛错（用于保持原“抛错则不加标签”的语义）
function xmBuildCtx(player) {
	var ctx = {
		player: player,
		tags: null,
		tagsFailed: false,
		pd: null,
		data: null,
		realm: null,
		realmObj: null,
		realmRaw: null,
		realmThrew: false,
		sub: null,
		subObj: null,
		subRaw: null,
		subThrew: false,
		wrote: {}
	}
	try { ctx.tags = player.getTags() } catch (e) { ctx.tagsFailed = true }
	try { ctx.pd = player.getPersistentData() } catch (e) {}
	ctx.data = xmData(player)
	if (ctx.data) {
		try {
			var r = ctx.data.getRealm()
			if (r) {
				ctx.realmObj = r
				try {
					ctx.realmRaw = r.id()
					ctx.realm = String(ctx.realmRaw)
				} catch (e) {
					ctx.realmThrew = true
				}
			}
		} catch (e) {}
		try {
			var s = ctx.data.getSubStage()
			if (s) {
				ctx.subObj = s
				try {
					ctx.subRaw = s.id()
					ctx.sub = String(ctx.subRaw)
				} catch (e) {
					ctx.subThrew = true
				}
			}
		} catch (e) {}
	}
	return ctx
}

function xmHas(ctx, tag) {
	if (ctx.wrote[tag] === true) return true
	var tags = ctx.tags
	if (!tags) {
		try {
			tags = ctx.tags = ctx.player.getTags()
		} catch (e) {
			ctx.tagsFailed = true
			return false
		}
	}
	try {
		return tags.contains(tag) === true
	} catch (e) {
		return false
	}
}

function xmAdd(ctx, tag) {
	if (xmHas(ctx, tag)) return false
	if (ctx.tagsFailed === true) return false
	try {
		ctx.player.addTag(tag)
		ctx.wrote[tag] = true
		return true
	} catch (e) {
		return false
	}
}

function xmHasAll(ctx, list) {
	for (var i = 0; i < list.length; i++) {
		if (!xmHas(ctx, list[i])) return false
	}
	return true
}

function xmPdBool(ctx, key) {
	try { return ctx.pd ? ctx.pd.getBoolean(key) === true : false } catch (e) { return false }
}

function xmPdSetBool(ctx, key, value) {
	try { if (ctx.pd) ctx.pd.putBoolean(key, value === true) } catch (e) {}
}

function xmPdInt(ctx, key, fallback) {
	try { return ctx.pd ? ctx.pd.getInt(key) : fallback } catch (e) { return fallback }
}

function xmPdSetInt(ctx, key, value) {
	try { if (ctx.pd) ctx.pd.putInt(key, value | 0) } catch (e) {}
}

// =====================================================================
// 模块 1/7：杂项（原 xianmo_extra_misc.js）
//   法术书 / 已学法朮 / 诡墟归墟 / 客栈逃逸 / 行星废墟 / 守护核心
// =====================================================================

var XMQ_SPELL_TAGS = ['xmq_spell_ink_seal', 'xmq_spell_qi_transfer',
	'xmq_spell_qingyuan_twin_ward', 'xmq_spell_rune_thunder_trap', 'xmq_spell_spell_reflection']
var XMQ_SPELL_NAMES = ['ink_seal', 'qi_transfer', 'qingyuan_twin_ward', 'rune_thunder_trap', 'spell_reflection']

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

// 一次遍历已学法术集合，再对需要判断的名字做 contains || indexOf。
// 语义等价于原 xmqLearned：contains 命中即 true；否则遍历 id，id === name || id.indexOf(name) >= 0。
function xmqSpellLearned(data, names) {
	var out = {}
	try {
		var set = data.getLearnedSpells()
		if (set) {
			var missing = []
			for (var i = 0; i < names.length; i++) {
				var name = names[i]
				if (set.contains && set.contains(name) === true) out[name] = true
				else missing.push(name)
			}
			if (missing.length > 0) {
				var ids = []
				var it = set.iterator()
				while (it.hasNext()) ids.push(String(it.next()))
				for (var j = 0; j < missing.length; j++) {
					var want = missing[j]
					var hit = false
					for (var k = 0; k < ids.length; k++) {
						if (ids[k].indexOf(want) >= 0) {
							hit = true
							break
						}
					}
					out[want] = hit
				}
			}
		}
	} catch (e) {}
	return out
}

function xmqHasWardCore(player) {
	try {
		var ForgeRegistries = xmLoadClass('net.minecraftforge.registries.ForgeRegistries')
		if (!ForgeRegistries || !ForgeRegistries.ITEMS) return false
		var inv = player.getInventory()
		var size = inv.getContainerSize()
		for (var i = 0; i < size; i++) {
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

function xmMiscSync(ctx, verbose) {
	var player = ctx.player
	var data = ctx.data
	var wrote = verbose ? [] : null

	function put(tag, cond) {
		if (cond === true && xmAdd(ctx, tag)) {
			if (wrote) wrote.push(tag)
		}
	}

	var customCount = 0
	var equipped = 0
	var bookMax = 0
	if (verbose || !xmHas(ctx, 'xmq_custom_spell_book_full') || !xmHas(ctx, 'xmq_custom_spell_equipped')) {
		customCount = data ? xmqInt(function () { return data.getCustomSpellCount() }, 0) : 0
		equipped = data ? xmqEquippedCount(data) : 0
		var CustomSpellBook = xmLoadClass('com.xiaoxiang.cultivation.cultivation.spell.custom.CustomSpellBook')
		bookMax = CustomSpellBook ? xmqInt(function () { return CustomSpellBook.ABSOLUTE_MAX_DEFINITIONS }, 0) : 0
		put('xmq_custom_spell_book_full', data !== null && bookMax > 0 && customCount >= bookMax)
		put('xmq_custom_spell_equipped', equipped > 0)
	}

	if (data && (verbose || !xmHasAll(ctx, XMQ_SPELL_TAGS))) {
		var learned = xmqSpellLearned(data, XMQ_SPELL_NAMES)
		put('xmq_spell_ink_seal', learned['ink_seal'] === true)
		put('xmq_spell_qi_transfer', learned['qi_transfer'] === true)
		put('xmq_spell_qingyuan_twin_ward', learned['qingyuan_twin_ward'] === true)
		put('xmq_spell_rune_thunder_trap', learned['rune_thunder_trap'] === true)
		put('xmq_spell_spell_reflection', learned['spell_reflection'] === true)
	}

	// 诡墟模组已移除（1.1.8）：旧版脚本里的诡墟状态标签不再产生，以下仅为 verbose 日志保持原格式的默认值
	var contained = 0
	var inArray = false
	var arraySize = 0
	var guiqiEvents = 0
	var guiqiDissipation = 0
	var inside = false

	var mask = 0
	if (verbose || !xmHas(ctx, 'xmq_planet_ruin')) {
		var RuinState = xmLoadClass('cn.xiaoxiang.addons.primordial.space.PlanetRuinState')
		if (RuinState) {
			try {
				var ruin = RuinState.get(player.getLevel())
				if (ruin) mask = xmqInt(function () { return ruin.mask() }, 0)
			} catch (e) {}
		}
		put('xmq_planet_ruin', mask !== 0)
	}

	// 背包扫描只在标签缺失时执行（登录/命令 verbose 时仍扫描以保持日志数值一致）
	var ward = true
	if (verbose || !xmHas(ctx, 'xmq_ward_core')) ward = xmqHasWardCore(player)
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

// =====================================================================
// 模块 2/7：剑道（原 xianmo_extra_sword.js）
//   太虚 / 桃花 / 陆沉 / 毒体 / 焚诀 / 天地炼丹
// =====================================================================

// 下面 5 张表的每一个元素都是该代码块“可能写入的全部标签”：
// 全部已在玩家身上时，该代码块无论条件如何都不可能再写入任何标签，可整块跳过。
var XS_TAIXU_TAGS = ['sword_identity_taixu', 'sword_body_taixu', 'sword_taixu_stage1_m0',
	'sword_taixu_stage3_m400', 'sword_taixu_stage5_m6400', 'sword_taixu_stage7_m100000',
	'sword_taixu_arts_8', 'sword_taixu_arts_16', 'sword_taixu_arts_25', 'sword_taixu_complete']
var XS_PEACH_TAGS = ['taohua_identity_swordgod', 'taohua_body_sword', 'taohua_stage7_m100000', 'taohua_out']
var XS_LUCHEN_TAGS = ['luchen_mortal_body', 'luchen_skill_zhanchen', 'luchen_skill_zhuihun',
	'luchen_skill_zhuixiao', 'luchen_skill_duanfa', 'luchen_skill_faxiang']
var XS_FENJUE_TAGS = ['fenjue_baji_cast', 'fenjue_wind_cast', 'xmq_fenjue_equipped',
	'xmq_fenjue_dupcount_8', 'fenjue_flamecount_1', 'fenjue_flamecount_21', 'fenjue_dupcount_1',
	'fenjue_grandmaster', 'yihuo_flamecount_22', 'yihuo_flamecount_23', 'fenjue_switch_flip']
var XS_TIANDI_TAGS = ['fenjue_tiandi_open', 'fenjue_tiandi_craft', 'fenjue_tiandi_close']

var XS_LUCHEN_SKILLS = [['ZHANCHEN', 'luchen_skill_zhanchen'], ['ZHUIHUN', 'luchen_skill_zhuihun'],
	['ZHUIXIAO', 'luchen_skill_zhuixiao'], ['DUANFA', 'luchen_skill_duanfa'],
	['FAXIANG', 'luchen_skill_faxiang']]

// 预构建 ResourceLocation，避免每次扫描都 String(rl) 并拼接比较
var XS_RL_READY = false
var XS_RL_XIAOYAN = null
var XS_RL_DU_POISON = null

function xsPrebuildRl() {
	if (XS_RL_READY) return
	XS_RL_READY = true
	try {
		var RL = xmLoadClass('net.minecraft.resources.ResourceLocation')
		if (RL) {
			XS_RL_XIAOYAN = new RL('fenjue', 'xiao_yan')
			XS_RL_DU_POISON = new RL('fenjue', 'du_poison')
		}
	} catch (e) {
		XS_RL_XIAOYAN = null
		XS_RL_DU_POISON = null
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

function xsPhysiqueId(data) {
	return xsStr(function () {
		var p = data.getPhysique()
		return p ? p.id() : ''
	}, '')
}

// 一次调用 SwordArt.playable()，一次遍历 0..25，同时统计三段数量。
// 与原 xsArtCount(data, from, to) 等价：SwordArt 缺失/异常时返回 null（各段记 -1）。
function xsArtCounts(data) {
	var SwordArt = xmLoadClass('cn.xiaoxiang.addons.primordial.sword.SwordArt')
	if (!SwordArt) return null
	try {
		var list = SwordArt.playable()
		var n = list.size()
		var c8 = 0
		var c16 = 0
		var c25 = 0
		for (var i = 0; i < 25 && i < n; i++) {
			var art = list.get(i)
			if (!art) continue
			var ok = false
			try {
				ok = data.hasSpell(art.spell()) === true
			} catch (e) {}
			if (ok) {
				if (i < 8) c8++
				else if (i < 16) c16++
				else c25++
			}
		}
		return [c8, c16, c25]
	} catch (e) {
		return null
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
		var ForgeRegistries = xmLoadClass('net.minecraftforge.registries.ForgeRegistries')
		if (!ForgeRegistries || !ForgeRegistries.MOB_EFFECTS) return false
		var pre = XS_RL_DU_POISON
		var effects = entity.getActiveEffects()
		var it = effects.iterator()
		while (it.hasNext()) {
			var inst = it.next()
			if (!inst) continue
			var eff = inst.getEffect()
			if (!eff) continue
			var rl = ForgeRegistries.MOB_EFFECTS.getKey(eff)
			if (!rl) continue
			if (pre) {
				if (rl.equals(pre) === true) return true
			} else if (String(rl) === wantKey) return true
		}
	} catch (e) {}
	return false
}

function xsEntityTypeKey(entity) {
	try {
		var ForgeRegistries = xmLoadClass('net.minecraftforge.registries.ForgeRegistries')
		if (!ForgeRegistries || !ForgeRegistries.ENTITY_TYPES) return ''
		var rl = ForgeRegistries.ENTITY_TYPES.getKey(entity.getType())
		if (!rl) return ''
		var pre = XS_RL_XIAOYAN
		if (pre && rl.equals(pre) === true) return 'fenjue:xiao_yan'
		return String(rl)
	} catch (e) {
		return ''
	}
}

function xsFlameFlip(ctx, data) {
	var FenjueGrowth = xmLoadClass('com.fenjue.FenjueGrowth')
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
			xmPdSetBool(ctx, 'xs_flip_seen', true)
			return false
		}
		return xmPdBool(ctx, 'xs_flip_seen')
	} catch (e) {
		return false
	}
}

function xmSwordSync(ctx, verbose) {
	var player = ctx.player
	var data = ctx.data
	if (!data) {
		if (verbose) console.info('[xianmo-sword] no cultivation data')
		return
	}
	var wrote = verbose ? [] : null

	function put(tag, cond) {
		if (cond === true && xmAdd(ctx, tag)) {
			if (wrote) wrote.push(tag)
		}
	}

	var identity = xsStr(function () { return data.getIdentityId() }, '')
	var physique = xsPhysiqueId(data)

	// ---- 太虚 ----
	var taixuRank = -1
	var taixuLearned = false
	var arts8 = -1
	var arts16 = -1
	var arts25 = -1
	if (verbose || !xmHasAll(ctx, XS_TAIXU_TAGS)) {
		var Taixu = xmLoadClass('cn.xiaoxiang.addons.primordial.sword.TaixuTechnique')
		taixuRank = Taixu ? xsInt(function () { return Taixu.rank(data) }, -1) : -1
		taixuLearned = Taixu ? xsBool(function () { return Taixu.learned(data) }) : false
		put('sword_identity_taixu', identity === 'primordial_taixu_heir')
		put('sword_body_taixu', physique === 'primordial_taixu_sword_body')
		put('sword_taixu_stage1_m0', taixuLearned)
		put('sword_taixu_stage3_m400', taixuRank >= 2)
		put('sword_taixu_stage5_m6400', taixuRank >= 4)
		put('sword_taixu_stage7_m100000', taixuRank >= 6)
		var xmArts = xsArtCounts(data)
		arts8 = xmArts ? xmArts[0] : -1
		arts16 = xmArts ? xmArts[1] : -1
		arts25 = xmArts ? xmArts[2] : -1
		put('sword_taixu_arts_8', arts8 >= 8)
		put('sword_taixu_arts_16', arts16 >= 8)
		put('sword_taixu_arts_25', arts25 >= 9)
		put('sword_taixu_complete', physique === 'primordial_taixu_sword_body' && taixuRank >= 6 && arts8 >= 8 && arts16 >= 8 && arts25 >= 9)
	}

	// ---- 桃花 ----
	var peachRank = -1
	if (verbose || !xmHasAll(ctx, XS_PEACH_TAGS)) {
		var Peach = xmLoadClass('cn.xiaoxiang.addons.primordial.peach.PeachTechnique')
		peachRank = Peach ? xsInt(function () { return Peach.rank(data) }, -1) : -1
		var PeachRuntime = xmLoadClass('cn.xiaoxiang.addons.primordial.peach.PeachRuntime')
		put('taohua_identity_swordgod', identity === 'primordial_peach_swordgod')
		put('taohua_body_sword', physique === 'primordial_peach_sword_body')
		put('taohua_stage7_m100000', peachRank >= 6)
		put('taohua_out', PeachRuntime ? xsBool(function () { return PeachRuntime.out(player) }) : false)
	}

	// ---- 陆沉 ----
	if (verbose || !xmHasAll(ctx, XS_LUCHEN_TAGS)) {
		put('luchen_mortal_body', physique === 'primordial_luchen_mortal_body')
		var LuchenSkill = xmLoadClass('cn.xiaoxiang.addons.primordial.luchen.LuchenSkill')
		if (LuchenSkill) {
			for (var i = 0; i < XS_LUCHEN_SKILLS.length; i++) {
				var skill = XS_LUCHEN_SKILLS[i]
				var ok = false
				try {
					var constObj = LuchenSkill[skill[0]]
					if (constObj) ok = constObj.unlocked(data) === true
				} catch (e) {}
				put(skill[1], ok)
			}
		}
	}

	// ---- 毒体 ----
	var isDu = false
	if (verbose || !xmHas(ctx, 'du_body') || !xmHas(ctx, 'du_domain')) {
		var DuBody = xmLoadClass('com.fenjue.duti.DuBodyIntegration')
		isDu = DuBody ? xsBool(function () { return DuBody.isDuBody(player) }) : false
		put('du_body', isDu)
		if (verbose || !xmHas(ctx, 'du_domain')) {
			xsPrebuildRl()
			put('du_domain', isDu && xsNearby(player, 5.0, function (e) {
				return xsHasMobEffect(e, 'fenjue:du_poison')
			}))
		}
	}
	if (verbose || !xmHas(ctx, 'du_xiaoyan_met')) {
		xsPrebuildRl()
		put('du_xiaoyan_met', xsNearby(player, 16.0, function (e) {
			return ['doupo:xiaoyan_sannianzhiyue', 'fenjue:xiao_yan'].indexOf(xsEntityTypeKey(e)) >= 0
		}))
	}

	// ---- 焚诀 ----
	var flameCount = 0
	var dupCount = 0
	var fireEquipped = false
	if (verbose || !xmHasAll(ctx, XS_FENJUE_TAGS)) {
		if (ctx.pd) {
			put('fenjue_baji_cast', xsInt(function () { return ctx.pd.getInt('fenjue_baji_beng_cooldown') }, 0) > 0)
			put('fenjue_wind_cast', xsInt(function () { return ctx.pd.getInt('fenjue_wind_yunsha_cooldown') }, 0) > 0)
		}
		var FenjueGrowth = xmLoadClass('com.fenjue.FenjueGrowth')
		flameCount = FenjueGrowth ? xsInt(function () { return FenjueGrowth.flameCount(data) }, 0) : 0
		dupCount = FenjueGrowth ? xsInt(function () { return FenjueGrowth.duplicateCount(data) }, 0) : 0
		fireEquipped = xsBool(function () { return data.isTechniqueEquipped('fire_book') })
		put('xmq_fenjue_equipped', fireEquipped)
		put('xmq_fenjue_dupcount_8', dupCount >= 8)
		put('fenjue_flamecount_1', flameCount >= 1)
		put('fenjue_flamecount_21', flameCount >= 21)
		put('fenjue_dupcount_1', dupCount >= 1)
		put('fenjue_grandmaster', fireEquipped && flameCount >= 23)
		put('yihuo_flamecount_22', flameCount >= 22)
		put('yihuo_flamecount_23', fireEquipped && flameCount >= 22)
		if (verbose || !xmHas(ctx, 'fenjue_switch_flip')) {
			put('fenjue_switch_flip', xsFlameFlip(ctx, data))
		}
	}

	// ---- 天地炼丹 ----
	var menuName = ''
	if (verbose || !xmHasAll(ctx, XS_TIANDI_TAGS)) {
		var menu = null
		try { menu = player.containerMenu } catch (e) {}
		if (menu) {
			try { menuName = String(menu.getClass().getName()) } catch (e) {}
		}
		var isTiandi = menuName.indexOf('com.fenjue.tiandi.TiandiAlchemyMenu') === 0
		if (isTiandi) {
			xmPdSetBool(ctx, 'xs_menu_seen', true)
			if (!xmPdBool(ctx, 'xs_menu_open')) {
				xmPdSetBool(ctx, 'xs_menu_open', true)
				xmPdSetInt(ctx, 'xs_xp_open', xsInt(function () { return data.getAlchemyXp() }, -1))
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
		} else if (xmPdBool(ctx, 'xs_menu_open')) {
			xmPdSetBool(ctx, 'xs_menu_open', false)
			var xpNow = xsInt(function () { return data.getAlchemyXp() }, -1)
			var xpOpen = xmPdInt(ctx, 'xs_xp_open', -1)
			if (xpOpen >= 0 && xpNow > xpOpen) {
				put('fenjue_tiandi_craft', true)
			}
			if (xmPdBool(ctx, 'xs_menu_seen')) put('fenjue_tiandi_close', true)
			xmPdSetInt(ctx, 'xs_xp_open', -1)
		}
	}

	if (verbose) {
		var ledger = {}
		try {
			var LuchenRuntime = xmLoadClass('cn.xiaoxiang.addons.primordial.luchen.LuchenRuntime')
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

// =====================================================================
// 模块 3/7：额外标签（原 xianmo_extra_tags.js）
//   境界大圆满 / 本命法宝
// =====================================================================

function xtSafe(fn, fallback) {
	try {
		var v = fn()
		return (v === null || v === undefined) ? fallback : v
	} catch (e) {
		return fallback
	}
}

function xmExtraInfo(data, ctx, verbose) {
	var info = { realm: '', sub: '', peak: false, canBreak: false, progress: 0, maxQi: 0 }
	// 与原 xtRealmInfo 一致：id() 抛错或返回 null 时用 '?' 兜底
	if (ctx.realmObj) {
		info.realm = (ctx.realmThrew || ctx.realmRaw === null || ctx.realmRaw === undefined) ? '?' : String(ctx.realmRaw)
	}
	if (ctx.subObj) {
		info.sub = (ctx.subThrew || ctx.subRaw === null || ctx.subRaw === undefined) ? '?' : String(ctx.subRaw)
		info.peak = xtSafe(function () { return ctx.subObj.isPeak() === true }, false) === true
	}
	if (verbose || !info.peak) info.canBreak = xtSafe(function () { return data.canBreakthrough() === true }, false) === true
	if (verbose) info.progress = parseInt(String(xtSafe(function () { return data.getCultivationProgress() }, 0)), 10) || 0
	return info
}

function xmExtraSync(ctx, verbose) {
	var player = ctx.player
	var data = ctx.data
	if (!data) {
		if (verbose) console.info('[xianmo-extra] no cultivation data')
		return
	}
	if (!verbose) {
		var realmNow = ctx.realm
		if ((!realmNow || realmNow === 'mortal' || xmHas(ctx, 'realm_' + realmNow + '_peak')) && xmHas(ctx, 'natal_treasure')) return
	}

	var info = xmExtraInfo(data, ctx, verbose)
	var gained = false
	var tags = verbose ? [] : null

	if (info.realm && info.realm !== 'mortal' && (info.peak || info.canBreak)) {
		var peakTag = 'realm_' + info.realm + '_peak'
		if (xmAdd(ctx, peakTag)) {
			gained = true
			if (tags) tags.push(peakTag)
		}
	}

	try {
		var natal = data.getNatalTreasure()
		if (natal && natal.isEmpty && !natal.isEmpty()) {
			if (xmAdd(ctx, 'natal_treasure')) {
				gained = true
				if (tags) tags.push('natal_treasure')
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

// =====================================================================
// 模块 4/7：天道（原 xianmo_extra_tiandao.js）
//   起源 / 天道系统等级 / 签到 / 任务轮次 / 体质重塑 / 天命十系
// =====================================================================

var XTQ_KINDS = ['war', 'arcane', 'alchemy', 'explorer', 'sect', 'fate', 'artificer', 'beast', 'garden', 'merchant']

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

// 原 deepMap 的键序（bounty, rebirth, herb, luck, beast, alchemy, forge, bone）
var XTQ_DEEP = ['bounty', 'rebirth', 'herb', 'luck', 'beast', 'alchemy', 'forge', 'bone']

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
		var n = Number(v)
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

function xtqSystemState(ctx) {
	var out = { ok: false, kind: '', totals: null }
	try {
		var pd = ctx.pd
		if (!pd) return out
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
		return Number(st.totals.getLong(name)) || 0
	} catch (e) {
		return 0
	}
}

function xmTiandaoSync(ctx, verbose) {
	var player = ctx.player
	var PlayerData = xmLoadClass('com.tiandao.PlayerData')
	var Bridge = xmLoadClass('com.tiandao.XiaoxiangBridge')
	if (!PlayerData) {
		if (verbose) console.info('[xianmo-tiandao] PlayerData missing')
		return
	}
	var wrote = verbose ? [] : null

	function put(tag, cond) {
		if (cond === true && xmAdd(ctx, tag)) {
			if (wrote) wrote.push(tag)
		}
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

	put('tq_bone_awaken', physique === 'zhi_zun_gu' || boneStacks > 0)
	var baseKey = 'xianmo_physique_base'
	var base = ''
	try { base = String(ctx.pd.getString(baseKey) || '') } catch (e) {}
	if (physique !== '' && base === '') {
		try { ctx.pd.putString(baseKey, physique) } catch (e) {}
	} else if (physique !== '' && base !== '' && physique !== base) {
		put('tq_physique_remold', true)
	}

	for (var di = 0; di < XTQ_DEEP.length; di++) {
		var dk = XTQ_DEEP[di]
		put('tq_sys_deep_tiandao_' + dk, dk === 'bone' ? level >= 5 : level >= 2)
	}

	// 天命十系：只有“当前已绑定”的那一系才需要读升级/使用次数与首成规则
	var st = xtqSystemState(ctx)
	var up = -1
	var uses = -1
	for (var k = 0; k < XTQ_KINDS.length; k++) {
		var kind = XTQ_KINDS[k]
		var bound = st.kind === kind
		put('tq_tm_bind_' + kind, bound)
		if (bound) {
			up = xtqMetric(st, 'MODULE_UPGRADES')
			uses = xtqMetric(st, 'ACTIVE_USES')
			put('tq_tm_module_' + kind, up >= 1)
			put('tq_tm_ability_' + kind, uses >= 1)
			var rule = XTQ_FIRST[kind]
			if (rule) {
				var a = xtqMetric(st, rule[0])
				var b = rule[2] ? xtqMetric(st, rule[2]) : 0
				var cond = false
				if (rule[4]) cond = a >= rule[1] || (rule[2] !== '' && b >= rule[3])
				else cond = a >= rule[1] && (rule[2] === '' || b >= rule[3])
				put('tq_tm_first_' + kind, cond)
			}
		}
	}
	if (verbose && up < 0) {
		up = xtqMetric(st, 'MODULE_UPGRADES')
		uses = xtqMetric(st, 'ACTIVE_USES')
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

// =====================================================================
// 模块 5/7：品级（原 xianmo_rank_tags.js）
//   炼丹 / 炼器 1..9 品 + 仙品
// =====================================================================

var RANK_MAX = 9
var RANK_SENTINEL = ['alchemy_rank_' + RANK_MAX, 'alchemy_immortal',
	'refining_rank_' + RANK_MAX, 'refining_immortal']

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

// 标签只加不减：若当前等级对应的最高标签已存在，则本轮不会写入任何新标签。
function rankWriteTags(ctx, prefix, level, immortalTag) {
	var changed = false
	if (level > RANK_MAX) {
		if (xmHas(ctx, prefix + '_' + RANK_MAX) && xmHas(ctx, immortalTag)) return false
	} else if (level >= 1 && xmHas(ctx, prefix + '_' + level)) {
		return false
	}
	for (var i = 1; i <= RANK_MAX; i++) {
		if (level >= i && xmAdd(ctx, prefix + '_' + i)) changed = true
	}
	if (level > RANK_MAX && immortalTag && xmAdd(ctx, immortalTag)) changed = true
	return changed
}

function xmRankSync(ctx, verbose) {
	var player = ctx.player
	if (!verbose && xmHasAll(ctx, RANK_SENTINEL)) return
	var data = ctx.data
	if (!data) {
		if (verbose) console.info('[仙魔品级] 玩家无修行数据')
		return
	}

	var alchemy = rankInt(data, 'getAlchemy')
	var refining = rankInt(data, 'getRefining')

	var gained = false
	if (alchemy >= 0) gained = rankWriteTags(ctx, 'alchemy_rank', alchemy, 'alchemy_immortal') || gained
	if (refining >= 0) gained = rankWriteTags(ctx, 'refining_rank', refining, 'refining_immortal') || gained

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

// =====================================================================
// 模块 6/7：境界（原 xianmo_realm_tags.js）
//   realm_<境界> / substage_<分阶> / realm_<境界>_<分阶>
// =====================================================================

function xmRealmSync(ctx, verbose) {
	var player = ctx.player
	var data = ctx.data
	if (!data) {
		if (verbose) console.info('[仙魔境界] 玩家无修行数据')
		return
	}

	var realm = ctx.realm
	if (!realm || realm === 'mortal') {
		if (verbose) console.info('[仙魔境界] 当前为凡人，跳过')
		return
	}

	var sub = ctx.sub
	var gained = false

	if (xmAdd(ctx, 'realm_' + realm)) {
		gained = true
	}

	if (sub) {
		xmAdd(ctx, 'substage_' + sub)
		xmAdd(ctx, 'realm_' + realm + '_' + sub)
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

// =====================================================================
// 模块 7/7：宗门（原 xianmo_sect_tags.js）
//   身份 / 职位 / 贡献 / 声望 / 规模 / 人数
// =====================================================================

var SECT_CONTRIB_STEPS = [25, 100, 300, 800, 2000]
var SECT_REPUT_STEPS = [25, 50, 100, 300, 800]
var SECT_SCALE_STEPS = [2, 3, 4, 5, 6, 7, 8, 9]
var SECT_MEMBER_STEPS = [1, 2, 4, 8, 16, 32]
var SECT_ROLE_MAX = 9

// 四个阶梯标签全部到顶后，贡献/声望/规模/人数不会再写出任何新标签，可跳过读取。
// 注意：职位标签（sect_role_<roleId>）不能据此跳过——换宗门/换职位会产生新标签。
var SECT_STEP_SENTINEL = [
	'sect_contribution_' + SECT_CONTRIB_STEPS[SECT_CONTRIB_STEPS.length - 1],
	'sect_reputation_' + SECT_REPUT_STEPS[SECT_REPUT_STEPS.length - 1],
	'sect_scale_' + SECT_SCALE_STEPS[SECT_SCALE_STEPS.length - 1],
	'sect_members_' + SECT_MEMBER_STEPS[SECT_MEMBER_STEPS.length - 1]
]

function sectWriteSteps(ctx, prefix, value, steps) {
	var changed = false
	for (var i = 0; i < steps.length; i++) {
		if (value >= steps[i] && xmAdd(ctx, prefix + '_' + steps[i])) changed = true
	}
	return changed
}

function sectSave(player) {
	var cls = xmLoadClass('com.xiaoxiang.cultivation.cultivation.sect.SectSavedData')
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
		global.xmLimitedLog('warn', 'core:sect-data', '[仙魔宗门] 读取宗门存档失败：' + e)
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

function xmSectSync(ctx, verbose) {
	var player = ctx.player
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
		if (xmAdd(ctx, 'sect_joined')) gained = true

		// 原实现为取两次 memberRole274(...)，这里只取一次，等价
		var roleObj = null
		try { roleObj = data.memberRole274(sectId, uuid) } catch (e) {}
		var roleId = ''
		if (roleObj) roleId = sectStr(function () { return roleObj.id() }, '')
		var roleRank = roleObj ? sectInt(function () { return roleObj.rank() }, 0) : 0

		if (roleId && roleId !== 'none') {
			if (xmAdd(ctx, 'sect_role_' + roleId)) gained = true
			var roleIdLower = String(roleId).toLowerCase()
			if (roleIdLower !== roleId && xmAdd(ctx, 'sect_role_' + roleIdLower)) gained = true
		}
		for (var i = 1; i <= SECT_ROLE_MAX; i++) {
			if (roleRank >= i && xmAdd(ctx, 'sect_role_rank_' + i)) gained = true
		}

		if (!verbose && xmHasAll(ctx, SECT_STEP_SENTINEL)) {
			// 贡献/声望/规模/人数标签已到顶，跳过 4 次读档
		} else {
			var contrib = sectInt(function () { return data.memberContribution(sectId, uuid) }, 0)
			var reputation = sectInt(function () { return data.reputationOf(sectId, uuid) }, 0)

			if (sectWriteSteps(ctx, 'sect_contribution', contrib, SECT_CONTRIB_STEPS)) gained = true
			if (sectWriteSteps(ctx, 'sect_reputation', reputation, SECT_REPUT_STEPS)) gained = true

			var scale = sectInt(function () { return data.sectScaleLevel(sectId) }, 0)
			var members = sectInt(function () { return data.memberCountForGameTest(sectId) }, 0)
			if (sectWriteSteps(ctx, 'sect_scale', scale, SECT_SCALE_STEPS)) gained = true
			if (sectWriteSteps(ctx, 'sect_members', members, SECT_MEMBER_STEPS)) gained = true

			if (verbose) {
				var name = sectStr(function () { return data.sectName274(sectId) }, '?')
				console.info('[仙魔宗门] ' + player.getName().getString() + ' -> ' + name +
					' role=' + roleId + '(' + roleRank + ') contribution=' + contrib +
					' reputation=' + reputation + ' scale=' + scale + ' members=' + members)
			}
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

// =====================================================================
// 统一调度：每 40 tick 一轮；顺序与原脚本加载顺序一致
// =====================================================================

function xmSyncAll(ctx, verbose) {
	try { xmMiscSync(ctx, verbose) } catch (e) { xmWarn('Misc', e) }
	try { xmSwordSync(ctx, verbose) } catch (e) { xmWarn('Sword', e) }
	try { xmExtraSync(ctx, verbose) } catch (e) { xmWarn('Extra', e) }
	try { xmTiandaoSync(ctx, verbose) } catch (e) { xmWarn('Tiandao', e) }
	try { xmRankSync(ctx, verbose) } catch (e) { xmWarn('Rank', e) }
	try { xmRealmSync(ctx, verbose) } catch (e) { xmWarn('Realm', e) }
	try { xmSectSync(ctx, verbose) } catch (e) { xmWarn('Sect', e) }
}

ServerEvents.tick(function (event) {
	XM_TICK++
	if (XM_TICK % XM_SCAN_INTERVAL !== 0) return

	try {
		var players = event.server.getPlayerList().getPlayers()
		for (var i = 0; i < players.size(); i++) {
			var player = players.get(i)
			var ctx = null
			try {
				ctx = xmBuildCtx(player)
			} catch (e) {
				ctx = null
			}
			if (!ctx) continue
			xmSyncAll(ctx, false)
		}
	} catch (e) {
		global.xmLimitedLog('warn', 'core:tick', '[xianmo-core] tick scan failed: ' + e)
	}
})

// 登录立即同步（保留原 7 个模块各自的错误告警文案）
PlayerEvents.loggedIn(function (event) {
	var player = event.player
	var ctx = null
	try {
		ctx = xmBuildCtx(player)
	} catch (e) {
		ctx = null
	}
	if (!ctx) return
	try {
		xmMiscSync(ctx, true)
	} catch (e) {
		console.warn('[xianmo-misc] login sync failed: ' + e)
	}
	try {
		xmSwordSync(ctx, true)
	} catch (e) {
		console.warn('[xianmo-sword] login sync failed: ' + e)
	}
	try {
		xmExtraSync(ctx, true)
	} catch (e) {
		console.warn('[xianmo-extra] login sync failed: ' + e)
	}
	try {
		xmTiandaoSync(ctx, true)
	} catch (e) {
		console.warn('[xianmo-tiandao] login sync failed: ' + e)
	}
	try {
		xmRankSync(ctx, true)
	} catch (e) {
		console.warn('[仙魔品级] 登录同步失败：' + e)
	}
	try {
		xmRealmSync(ctx, true)
	} catch (e) {
		console.warn('[仙魔境界] 登录同步失败：' + e)
	}
	try {
		xmSectSync(ctx, true)
	} catch (e) {
		console.warn('[仙魔宗门] 登录同步失败：' + e)
	}
})

// =====================================================================
// 命令注册（原 7 条命令，名称/输出/权限保持不变）
// =====================================================================

// /xianm realm
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianm')
		var realm = Commands.literal('realm')

		realm.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmRealmSync(xmBuildCtx(player), true)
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

// /xianmrank
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmrank')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmRankSync(xmBuildCtx(player), true)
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

// /xianmsect
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmsect')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmSectSync(xmBuildCtx(player), true)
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

// /xianmextra
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmextra')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				var xctx = xmBuildCtx(player)
				xmExtraSync(xctx, true)
				var data = xctx.data
				var msg = 'no data'
				if (data) {
					var info = xmExtraInfo(data, xctx, true)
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

// /xianmtiandao
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmtiandao')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmTiandaoSync(xmBuildCtx(player), true)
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

// /xianmosword
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmosword')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmSwordSync(xmBuildCtx(player), true)
				var list = []
				var tags = player.getTags()
				var it = tags.iterator()
				while (it.hasNext()) {
					var t = String(it.next())
					var prefixes = ['sword_', 'taohua_', 'luchen_', 'du_', 'fenjue_', 'yihuo_']
					for (var k = 0; k < prefixes.length; k++) {
						if (t.indexOf(prefixes[k]) === 0) {
							list.push(t)
							break
						}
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

// /xianmomisc
ServerEvents.commandRegistry(function (event) {
	try {
		var Commands = event.commands
		if (!Commands) return

		var root = Commands.literal('xianmomisc')

		root.executes(function (ctx) {
			try {
				var player = ctx.source.getPlayerOrException()
				xmMiscSync(xmBuildCtx(player), true)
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

// =====================================================================
// 加载日志：原 7 条合并为 1 条
// =====================================================================
console.info('[仙魔核心] 统一标签调度已加载：每 ' + XM_SCAN_INTERVAL + ' tick 同步 7 个模块（杂项/剑道/额外/天道/品级/境界/宗门）')
var xmWarnTimes = {}
function xmWarn(module, err) {
    var now = Date.now()
    if (xmWarnTimes[module] && now - xmWarnTimes[module] < 60000) return
    xmWarnTimes[module] = now
    console.warn('[xianmo-core] ' + module + ' sync failed: ' + err)
}

PlayerEvents.tick(function(event) {
    var player = event.player
    if (player.level.isClientSide()) return
    try {
        var pd = player.persistentData
        if (pd.getInt('fenjue_baji_beng_cooldown') > 0) player.addTag('fenjue_baji_cast')
        if (pd.getInt('fenjue_wind_yunsha_cooldown') > 0) player.addTag('fenjue_wind_cast')
        var menu = player.containerMenu
        var active = String(menu.getClass().getName()).indexOf('com.fenjue.tiandi.TiandiAlchemyMenu') === 0
        // Only menu transitions use the broader module; avoid a full entity scan every tick.
        if (active !== pd.getBoolean('xs_menu_open')) {
            xmSwordSync(xmBuildCtx(player), false)
            pd.putBoolean('xs_menu_open', active)
        }
        if (active && menu.virtual && menu.virtual.pillCount() > 0) {
            player.addTag('fenjue_tiandi_craft')
            player.addTag('fenjue_tiandi_close')
        }
    } catch (err) { xmWarn('transient', err) }
})
