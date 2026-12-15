// =====================================================================
// 萧炎 · 三年之约：金丹后必定刷出一次（每个存档只刷一次）
// ---------------------------------------------------------------------
// kxtest 0.2.9 的 XiaoYanSpawnerMixin 关闭模组本体随机刷新。
// 本脚本负责“必定刷一次”：
//   * 玩家境界达到 金丹（Realm.GOLDEN_CORE，ordinal = 3）之后，
//     在玩家附近 6~12 格刷出 1 只萧炎；
//   * 刷出后写入存档级持久化标记（server.persistentData，随存档保存），
//     之后重启游戏、击杀萧炎都不会再刷；
//   * 存档里已经存在萧炎（改版前随机刷出 / 刷怪蛋放的）时，只补写标记，不再刷第二只；
//   * 刷出后做一次“附近是否真的出现萧炎”的校验，失败则不写标记，下个周期重试。
//
// 生效方式：进入存档（或重启游戏后进入世界）即加载；回滚：删除本文件。
// =====================================================================

var XY_FLAG = 'xianmo_xiaoyan_spawned'
var XY_ENTITY = 'doupo:xiaoyan_sannianzhiyue'
var XY_ALIASES = ['xiaoyan_sannianzhiyue', 'xiao_yan']
var XY_MIN_ORDINAL = 3 // Realm: MORTAL 0 / QI_REFINING 1 / FOUNDATION_BUILDING 2 / GOLDEN_CORE 3
var XY_INTERVAL = 40
var XY_TICK = 0
var XY_WARNED = false

var XY_CC = null
var XY_FR = null
var XY_CLASS_READY = false

function xyInitClasses() {
	if (XY_CLASS_READY) return
	XY_CLASS_READY = true
	try {
		XY_CC = Java.loadClass('com.xiaoxiang.cultivation.cultivation.CultivationCapability')
	} catch (e) {
		XY_CC = null
		global.xmLimitedLog('warn', 'xianmo_xiaoyan_once.js:35', '[萧炎] 境界类加载失败：' + e)
	}
	try {
		XY_FR = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
	} catch (e) {
		XY_FR = null
	}
}

// ---------------------------------------------------------------------
// 境界：Realm.ordinal()，失败时用 realm id 兜底
// ---------------------------------------------------------------------
function xyRealmOrdinal(player) {
	xyInitClasses()
	if (!XY_CC) return -1
	try {
		var opt = XY_CC.get(player)
		if (!opt) return -1
		if (opt.isPresent && opt.isPresent() !== true) return -1
		var data = opt.orElse(null)
		if (!data) return -1
		var realm = data.getRealm()
		if (!realm) return -1
		try {
			var ord = realm.ordinal()
			if (ord !== null && ord !== undefined) return Number(ord)
		} catch (e) {}
		try {
			var id = String(realm.id())
			if (id.indexOf('golden') >= 0) return XY_MIN_ORDINAL
		} catch (e) {}
	} catch (e) {}
	return -1
}

// ---------------------------------------------------------------------
// 持久化标记：优先存档级 server.persistentData，其次玩家 NBT
// ---------------------------------------------------------------------
function xyServerOf(player) {
	try {
		var s = player.getServer()
		if (s) return s
	} catch (e) {}
	try {
		var s2 = player.server
		if (s2) return s2
	} catch (e) {}
	return null
}

function xyServerPd(server) {
	if (!server) return null
	try {
		var pd = server.persistentData
		if (pd) return pd
	} catch (e) {}
	try {
		var pd2 = server.getPersistentData()
		if (pd2) return pd2
	} catch (e) {}
	return null
}

function xyPlayerPd(player) {
	try {
		var pd = player.persistentData
		if (pd) return pd
	} catch (e) {}
	try {
		var pd2 = player.getPersistentData()
		if (pd2) return pd2
	} catch (e) {}
	return null
}

function xyFlagGet(player, server) {
	var spd = xyServerPd(server)
	if (spd) {
		try {
			if (spd.getBoolean(XY_FLAG) === true) return true
		} catch (e) {}
	}
	var ppd = xyPlayerPd(player)
	if (ppd) {
		try {
			if (ppd.getBoolean(XY_FLAG) === true) return true
		} catch (e) {}
	}
	return false
}

function xyFlagSet(player, server) {
	var spd = xyServerPd(server)
	if (spd) {
		try {
			spd.putBoolean(XY_FLAG, true)
		} catch (e) {}
	}
	var ppd = xyPlayerPd(player)
	if (ppd) {
		try {
			ppd.putBoolean(XY_FLAG, true)
		} catch (e) {}
	}
}

// ---------------------------------------------------------------------
// 实体判定：注册名里包含 xiaoyan_sannianzhiyue（兼容 fenjue:/doupo: 两种前缀）
// ---------------------------------------------------------------------
function xyTypeKey(entity) {
	xyInitClasses()
	try {
		if (!XY_FR || !XY_FR.ENTITY_TYPES) return ''
		var rl = XY_FR.ENTITY_TYPES.getKey(entity.getType())
		return rl ? String(rl) : ''
	} catch (e) {
		return ''
	}
}

function xyIsXiaoyan(entity) {
	var key = xyTypeKey(entity)
	if (!key) return false
	for (var i = 0; i < XY_ALIASES.length; i++) {
		if (key.indexOf(XY_ALIASES[i]) >= 0) return true
	}
	return false
}

function xyNearby(player, radius) {
	try {
		var list = player.level.getEntities(player, player.getBoundingBox().inflate(radius))
		var it = list.iterator()
		while (it.hasNext()) {
			var e = it.next()
			if (!e || e === player) continue
			if (xyIsXiaoyan(e)) return true
		}
	} catch (e) {}
	return false
}

// ---------------------------------------------------------------------
// 刷出：在玩家水平方向 6~12 格、上方 2 格按绝对坐标 /summon
// ---------------------------------------------------------------------
function xySpawn(server, player) {
	try {
		var px = 0
		var py = 0
		var pz = 0
		try {
			px = Number(player.x)
			py = Number(player.y)
			pz = Number(player.z)
		} catch (e) {}
		if (!isFinite(px) || !isFinite(py) || !isFinite(pz)) {
			try {
				px = Number(player.getX())
				py = Number(player.getY())
				pz = Number(player.getZ())
			} catch (e2) {
				return false
			}
		}
		var ang = Math.random() * Math.PI * 2
		var dist = 6 + Math.random() * 6
		var x = px + Math.cos(ang) * dist
		var z = pz + Math.sin(ang) * dist
		var y = py + 2
		var cmd = 'execute at ' + player.username + ' run summon ' + XY_ENTITY + ' ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' ' + z.toFixed(2)
		return server.runCommandSilent(cmd) === 1
	} catch (e) {
		global.xmLimitedLog('warn', 'xianmo_xiaoyan_once.js:207', '[萧炎] 刷出指令失败：' + e)
		return false
	}
}

function xyNotice(player) {
	try {
		player.tell(Text.gold('【三年之约】萧炎已现世，就在附近，小心应战！'))
	} catch (e) {
		try {
			player.sendSystemMessage(Text.of('【三年之约】萧炎已现世，就在附近，小心应战！'))
		} catch (e2) {}
	}
}

// ---------------------------------------------------------------------
// 主循环：每 40 tick（2 秒）检查一次
// ---------------------------------------------------------------------
ServerEvents.tick(function (event) {
	XY_TICK++
	if (XY_TICK % XY_INTERVAL !== 0) return

	var server = null
	try {
		server = event.server
	} catch (e) {}
	if (!server) return

	var players = null
	try {
		players = server.getPlayerList().getPlayers()
	} catch (e) {
		return
	}
	if (!players) return

	for (var i = 0; i < players.size(); i++) {
		var player = players.get(i)
		if (!player) continue
		try {
			if (player.isSpectator()) continue
		} catch (e) {}
		try {
			if (!player.isAlive()) continue
		} catch (e) {}

		// 本存档已刷过：直接结束（不再检查任何玩家）
		if (xyFlagGet(player, server)) return

		// 境界未到金丹：跳过
		var ord = xyRealmOrdinal(player)
		if (ord < 0) {
			if (!XY_WARNED) {
				XY_WARNED = true
				global.xmLimitedLog('warn', 'xianmo_xiaoyan_once.js:261', '[萧炎] 读取境界失败，暂不刷出（等待定期重试）')
			}
			continue
		}
		if (ord < XY_MIN_ORDINAL) continue

		// 存档里已有萧炎：只补标记，不重复刷
		if (xyExisting(server)) {
			xyFlagSet(player, server)
			console.info('[萧炎] 检测到已存在的萧炎，写入一次性标记（不再刷新）')
			return
		}

		// 刷出并校验
		if (xySpawn(server, player) && xyNearby(player, 32)) {
			xyFlagSet(player, server)
			xyNotice(player)
			console.info('[萧炎] 玩家已到金丹，已刷出萧炎（本存档仅此一次）')
		}
		return
	}
})
// 检查所有已加载维度中的实体；未加载实体仍由持久标记防重复。
function xyExisting(server) {
    var levels = server.getAllLevels().iterator()
    while (levels.hasNext()) {
        var level = levels.next()
        var dim = String(level.dimension)
        if (server.runCommandSilent('execute in ' + dim + ' if entity @e[type=' + XY_ENTITY + ']') > 0) return true
    }
    return false
}
