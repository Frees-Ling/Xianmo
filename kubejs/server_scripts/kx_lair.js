// 11 座主题道场：每张图纸建一座，配色与 Boss 对应
// 结构：浮空岛基 + 青砖围墙 + 牌坊山门 + 北侧主殿 + 中央祭坛 + 四角宝箱 + 宫灯 + 归位台

const LAIR_HALF = 16
const LAIR_WALL = 4
const LAIR_RISE = 80
const LAIR_MAXY = 250

// 配色表：砖 / 地砖 / 瓦 / 瓦檐 / 柱 / 梁 / 斗拱 / 窗 / 灯
const LAIR_PALETTES = {
    foundation:      ['ultramarine:cyan_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:gray_roof_tiles', 'ultramarine:gray_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:carved_dark_oak_beam', 'ultramarine:oak_bracket', 'ultramarine:song_wooden_window', 'ultramarine:stone_lamp'],
    golden_core:     ['ultramarine:black_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:yellow_roof_tiles', 'ultramarine:yellow_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:gilded_dark_oak_beam', 'ultramarine:gilded_dark_oak_bracket', 'ultramarine:glazed_tile_grid_window', 'ultramarine:small_red_lantern'],
    nascent_soul:    ['ultramarine:cyan_bricks', 'ultramarine:light_cyan_floor_tile', 'ultramarine:green_roof_tiles', 'ultramarine:green_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:carved_dark_oak_beam', 'ultramarine:blue_carved_wooden_bracket', 'ultramarine:glazed_tile_grid_window', 'ultramarine:octagonal_palace_lantern'],
    soul_formation:  ['ultramarine:cyan_bricks', 'ultramarine:light_cyan_floor_tile', 'ultramarine:gray_roof_tiles', 'ultramarine:gray_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:carved_dark_oak_beam', 'ultramarine:cyan_carved_wooden_bracket', 'ultramarine:song_wooden_window', 'ultramarine:octagonal_palace_lantern'],
    void_refining:   ['ultramarine:black_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:gray_roof_tiles', 'ultramarine:gray_roof_tile_edge', 'ultramarine:carved_dark_oak_beam', 'ultramarine:gilded_dark_oak_beam', 'ultramarine:gilded_dark_oak_bracket', 'ultramarine:stone_flower_window', 'ultramarine:standing_lamp'],
    body_integration:['ultramarine:black_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:yellow_roof_tiles', 'ultramarine:yellow_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:gilded_dark_oak_beam', 'ultramarine:gilded_dark_oak_bracket', 'ultramarine:song_wooden_window', 'ultramarine:standing_lamp'],
    mahayana:        ['ultramarine:cyan_bricks', 'ultramarine:light_cyan_floor_tile', 'ultramarine:gray_roof_tiles', 'ultramarine:gray_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:gilded_dark_oak_beam', 'ultramarine:blue_carved_wooden_bracket', 'ultramarine:glazed_tile_grid_window', 'ultramarine:square_palace_lantern'],
    tribulation:     ['ultramarine:black_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:gray_roof_tiles', 'ultramarine:gray_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:carved_dark_oak_beam', 'ultramarine:cyan_carved_wooden_bracket', 'ultramarine:stone_flower_window', 'ultramarine:small_red_lantern'],
    great_dao_saint: ['ultramarine:cyan_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:yellow_roof_tiles', 'ultramarine:yellow_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:gilded_dark_oak_beam', 'ultramarine:gilded_dark_oak_bracket', 'ultramarine:glazed_tile_grid_window', 'ultramarine:octagonal_palace_lantern'],
    dao_fruit:       ['ultramarine:cyan_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:green_roof_tiles', 'ultramarine:green_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:carved_dark_oak_beam', 'ultramarine:green_carved_wooden_bracket', 'ultramarine:song_wooden_window', 'ultramarine:small_red_lantern'],
    ningzhen_fruit:  ['ultramarine:black_bricks', 'ultramarine:cyan_floor_tile', 'ultramarine:green_roof_tiles', 'ultramarine:green_roof_tile_edge', 'ultramarine:carved_red_pillar', 'ultramarine:carved_dark_oak_beam', 'ultramarine:oak_bracket', 'ultramarine:stone_flower_window', 'ultramarine:stone_lamp']
}

const LAIR_NAMES = {
    foundation: '\u9752\u77f3\u9053\u573a',
    golden_core: '\u8d64\u94dc\u4e39\u623f',
    nascent_soul: '\u5bd2\u6f6d\u6c34\u5e9c',
    soul_formation: '\u4e91\u4e2d\u697c\u9601',
    void_refining: '\u865a\u7a7a\u796d\u575b',
    body_integration: '\u7194\u5ca9\u94f8\u573a',
    mahayana: '\u96f7\u6b9c\u9ad8\u53f0',
    tribulation: '\u5929\u52ab\u7edd\u5dc5',
    great_dao_saint: '\u9053\u5bab\u6b8b\u57a3',
    dao_fruit: '\u7075\u679c\u56ed',
    ningzhen_fruit: '\u4e39\u623f\u9057\u8ff9'
}

// 各档需要的「大圆满」前置（对应 mod 的 realm_<id>_peak 标签）
const LAIR_REQ = {
    foundation:      ['foundation_building', '\u7b51\u57fa'],
    golden_core:     ['golden_core', '\u91d1\u4e39'],
    nascent_soul:    ['nascent_soul', '\u5143\u5a74'],
    soul_formation:  ['soul_formation', '\u5316\u795e'],
    void_refining:   ['void_refining', '\u70bc\u865a'],
    body_integration:['body_integration', '\u5408\u4f53'],
    mahayana:        ['mahayana', '\u5927\u4e58'],
    tribulation:     ['tribulation_transcendence', '\u6e21\u52ab'],
    great_dao_saint: ['great_dao_saint', '\u5927\u9053\u5723\u4eba'],
    dao_fruit:       ['qi_refining', '\u70bc\u6c14'],
    ningzhen_fruit:  ['foundation_building', '\u7b51\u57fa']
}

// 击杀计数：凋零 / 坚守者
EntityEvents.death('minecraft:wither', function (ev) {
    try {
        const kp = ev.source ? ev.source.player : null
        if (kp) {
            const cur = kp.persistentData.getInt('kxWitherKills')
            kp.persistentData.putInt('kxWitherKills', cur + 1)
            kp.tell('\u00a7b\u5df2\u51fb\u6740\u51cb\u96f6\uff1a' + (cur + 1) + ' \u53ea')
        }
    } catch (err) { }
})

EntityEvents.death('minecraft:warden', function (ev) {
    try {
        const kw = ev.source ? ev.source.player : null
        if (kw) {
            const cur2 = kw.persistentData.getInt('kxWardenKills')
            kw.persistentData.putInt('kxWardenKills', cur2 + 1)
            kw.tell('\u00a7b\u5df2\u51fb\u6740\u575a\u5b88\u8005\uff1a' + (cur2 + 1) + ' / 10')
        }
    } catch (err) { }
})

function kxHasPeak(srv, player, tier) {
    if (tier === 'dao_fruit') {
        return player.persistentData.getInt('kxWitherKills') >= 1
    }
    if (tier === 'ningzhen_fruit') {
        return player.persistentData.getInt('kxWardenKills') >= 10
    }
    const req = LAIR_REQ[tier]
    if (!req) return true
    const tag = 'realm_' + req[0] + '_peak'
    try {
        return player.getTags().contains(tag)
    } catch (err) {
        global.xmLimitedLog('error', 'kx_lair.js:89', '[KXLAIR] peak check ' + err)
        return false
    }
}

var kxBuildCd = {}

function kxc(srv, cmd) {
    try {
        return srv.runCommandSilent(cmd)
    } catch (err) {
        global.xmLimitedLog('error', 'kx_lair.js:100', '[KXLAIR] ' + err)
        return 0
    }
}

function kxf(srv, x0, y0, z0, x1, y1, z1, block) {
    kxc(srv, 'fill ' + x0 + ' ' + y0 + ' ' + z0 + ' ' + x1 + ' ' + y1 + ' ' + z1 + ' ' + block + ' replace')
}

function kxs(srv, x, y, z, block) {
    kxc(srv, 'setblock ' + x + ' ' + y + ' ' + z + ' ' + block + ' replace')
}

function kxBuildLair(player, tier) {
    const realServer = player.getServer()
    const srv = {runCommandSilent: function(cmd) { return realServer.runCommandSilent('execute in xianmo:trials run ' + cmd) }}
    const pal = LAIR_PALETTES[tier] || LAIR_PALETTES['foundation']
    const brick = pal[0], floor = pal[1], roof = pal[2], eave = pal[3]
    const pillar = pal[4], beam = pal[5], bracket = pal[6], windowB = pal[7], lamp = pal[8]

    const pd = player.persistentData
    if (!player.isAlive()) return false
    const spd = realServer.persistentData
    const slot = spd.getInt('kxNextTrialSlot')
    if (slot < 0 || slot > 100000) { player.tell('道场地块已满，请联系管理员'); return false }
    const cx = slot * 128, cz = 0, cy = 100
    const h = LAIR_HALF, w = LAIR_WALL
    if (realServer.runCommandSilent('execute in xianmo:trials run forceload add ' + (cx-h) + ' ' + (cz-h) + ' ' + (cx+h) + ' ' + (cz+h)) === 0) {
        player.tell('无法加载试炼维度，请重启游戏后重试'); return false
    }
    spd.putInt('kxNextTrialSlot', slot + 1)
    pd.putString('kxReturnDim', String(player.level.dimension))
    pd.putDouble('kxReturnX', player.getX())
    pd.putDouble('kxReturnY', player.getY())
    pd.putDouble('kxReturnZ', player.getZ())
    pd.putString('kxTrialTag', 'kx_instance_' + slot)
    pd.putInt('kxSchema', 2)
    pd.putBoolean('kxRewardGranted', false)
    pd.putInt('kxBX', cx); pd.putInt('kxBY', cy); pd.putInt('kxBZ', cz)
    pd.putBoolean('kxActive', true)
    try {
    // 岛基
    kxf(srv, cx - h, cy - 3, cz - h, cx + h, cy - 3, cz + h, 'minecraft:stone')
    kxf(srv, cx - h, cy - 2, cz - h, cx + h, cy - 2, cz + h, brick)
    kxf(srv, cx - h, cy - 1, cz - h, cx + h, cy - 1, cz + h, brick)
    kxf(srv, cx - h + 1, cy, cz - h + 1, cx + h - 1, cy + w + 3, cz + h - 1, 'minecraft:air')

    // 地面：中心地砖 + 四角砖
    kxf(srv, cx - 10, cy - 1, cz - 10, cx + 10, cy - 1, cz + 10, floor)
    kxf(srv, cx - 3, cy - 1, cz - 3, cx + 3, cy - 1, cz + 3, brick)

    // 围墙 + 瓦檐
    kxf(srv, cx - h, cy, cz - h, cx + h, cy + w - 1, cz - h, brick)
    kxf(srv, cx - h, cy, cz + h, cx + h, cy + w - 1, cz + h, brick)
    kxf(srv, cx - h, cy, cz - h, cx - h, cy + w - 1, cz + h, brick)
    kxf(srv, cx + h, cy, cz - h, cx + h, cy + w - 1, cz + h, brick)
    kxf(srv, cx - h, cy + w, cz - h, cx + h, cy + w, cz - h, eave)
    kxf(srv, cx - h, cy + w, cz + h, cx + h, cy + w, cz + h, eave)
    kxf(srv, cx - h, cy + w, cz - h, cx - h, cy + w, cz + h, eave)
    kxf(srv, cx + h, cy + w, cz - h, cx + h, cy + w, cz + h, eave)

    // 南面山门：5 格宽牌坊
    kxf(srv, cx - 2, cy, cz + h, cx + 2, cy + 2, cz + h, 'minecraft:air')
    for (const sx of [-3, 3]) {
        kxf(srv, cx + sx, cy, cz + h, cx + sx, cy + 4, cz + h, pillar)
        kxs(srv, cx + sx, cy + 5, cz + h, lamp)
    }
    kxf(srv, cx - 3, cy + 4, cz + h, cx + 3, cy + 4, cz + h, beam)
    kxf(srv, cx - 4, cy + 5, cz + h, cx + 4, cy + 5, cz + h, eave)

    // 北侧主殿：9x9 台基 + 四柱 + 斗拱 + 四层瓦顶
    const hz0 = cz - h + 2
    const hz1 = cz - h + 10
    kxf(srv, cx - 4, cy, hz0, cx + 4, cy, hz1, brick)
    kxf(srv, cx - 3, cy + 1, hz0 + 1, cx + 3, cy + 1, hz1 - 1, floor)
    for (const px of [-3, 3]) {
        for (const pz of [hz0 + 1, hz1 - 1]) {
            kxf(srv, cx + px, cy + 1, pz, cx + px, cy + 3, pz, pillar)
            kxs(srv, cx + px, cy + 4, pz, bracket)
        }
    }
    kxf(srv, cx - 3, cy + 4, hz0 + 1, cx + 3, cy + 4, hz0 + 1, beam)
    kxf(srv, cx - 3, cy + 4, hz1 - 1, cx + 3, cy + 4, hz1 - 1, beam)
    kxs(srv, cx, cy + 2, hz1 - 1, windowB)
    // 屋顶
    kxf(srv, cx - 5, cy + 5, hz0 - 1, cx + 5, cy + 5, hz1 + 1, eave)
    kxf(srv, cx - 4, cy + 6, hz0, cx + 4, cy + 6, hz1, roof)
    kxf(srv, cx - 2, cy + 7, hz0 + 2, cx + 2, cy + 7, hz1 - 2, roof)
    kxf(srv, cx, cy + 8, cz - h + 6, cx, cy + 8, cz - h + 6, roof)
    kxs(srv, cx, cy + 9, cz - h + 6, lamp)

    // 中央祭坛：3x3 台 + 四柱
    kxf(srv, cx - 2, cy, cz - 2, cx + 2, cy, cz + 2, brick)
    kxf(srv, cx - 1, cy + 1, cz - 1, cx + 1, cy + 1, cz + 1, floor)
    kxs(srv, cx, cy + 1, cz, 'minecraft:enchanting_table')
    for (const q of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
        kxf(srv, cx + q[0], cy, cz + q[1], cx + q[0], cy + 2, cz + q[1], pillar)
        kxs(srv, cx + q[0], cy + 3, cz + q[1], lamp)
    }

    // 四角宝箱 + 宫灯
    for (const c of [[-h + 3, -h + 3], [h - 3, -h + 3], [-h + 3, h - 3], [h - 3, h - 3]]) {
        kxs(srv, cx + c[0], cy, cz + c[1], 'minecraft:chest[facing=south]')
        kxs(srv, cx + c[0], cy + 1, cz + c[1], 'minecraft:air')
        kxs(srv, cx + c[0], cy + 2, cz + c[1], lamp)
    }

    // 归位台（西侧，避开山门落点）
    const padX = cx - h + 4
    const pad = cz + 3
    kxf(srv, padX - 1, cy, pad - 1, padX + 1, cy, pad + 1, 'minecraft:polished_blackstone')
    kxf(srv, padX - 1, cy + 1, pad - 1, padX + 1, cy + 3, pad + 1, 'minecraft:air')

    pd.putInt('kxBX', cx)
    pd.putInt('kxBY', cy)
    pd.putInt('kxBZ', cz)
    pd.putInt('kxPadX', padX)
    pd.putInt('kxPadZ', pad)
    pd.putBoolean('kxActive', true)

    if (kxc(srv, 'tp ' + player.username + ' ' + (cx + 0.5) + ' ' + (cy + 1) + ' ' + (cz + h - 3.5) + ' 180 0') !== 1) { kxGoBack(player, '传送失败'); return false }
    kxc(srv, 'effect give ' + player.username + ' minecraft:slow_falling 20 0 true')
    const bossCmd = 'kxtest:boss_' + tier
    const cxF = cx + 0.5
    const cyF = cy + 2
    const czF = cz + 0.5
    const tag = pd.getString('kxTrialTag')
    if (kxc(srv, 'summon ' + bossCmd + ' ' + cxF + ' ' + cyF + ' ' + czF + ' {Tags:["kxlair_boss","' + tag + '"]}') !== 1) {
        player.tell('Boss 创建失败，正在退出道场；图纸未消耗')
        kxGoBack(player, '创建失败')
        return false
    }
    pd.putBoolean('kxBossSpawned', true)

    player.tell('\u00a7d' + (LAIR_NAMES[tier] || tier) + '\u5df2\u5f00\u542f\uff1aBoss \u5df2\u964d\u4e34')
    player.tell('\u00a7b\u79bb\u5f00\u8bf7\u7ad9\u4e0a\u5c71\u95e8\u5185\u4fa7\u7684\u9ed1\u77f3\u5f52\u4f4d\u53f0')
    } catch (err) {
        global.xmLimitedLog('error', 'kx_lair.js:237', '[KXLAIR] build failed: ' + err)
        kxGoBack(player, '建造异常')
        return false
    }
    return true
}

function kxGoBack(player, why) {
    const pd = player.persistentData
    if (!pd.getBoolean('kxActive')) return false
    const srv = player.getServer()
    if (pd.getInt('kxSchema') !== 2) {
        pd.putBoolean('kxActive', false)
        player.tell('旧道场状态已解除；为保护地形，旧区域不自动清空')
        return true
    }
    const bx = pd.getInt('kxBX'), by = pd.getInt('kxBY'), bz = pd.getInt('kxBZ')
    const rx = pd.getDouble('kxReturnX'), ry = pd.getDouble('kxReturnY'), rz = pd.getDouble('kxReturnZ')
    const dim = pd.getString('kxReturnDim')
    if (!/^[a-z0-9_.-]+:[a-z0-9_/. -]+$/.test(dim) || dim.indexOf(' ') >= 0) throw new Error('Invalid return dimension')
    if (srv.runCommandSilent('execute in ' + dim + ' run tp ' + player.username + ' ' + rx + ' ' + ry + ' ' + rz) !== 1) {
        player.tell('返回失败，已保留道场状态，请重试 /kxlair leave'); return false
    }
    const tag = pd.getString('kxTrialTag')
    kxLoadTrial(player, 'add')
    srv.runCommandSilent('execute in xianmo:trials run kill @e[tag=' + tag + ']')
    srv.runCommandSilent('execute in xianmo:trials run fill ' + (bx-16) + ' ' + (by-3) + ' ' + (bz-16) + ' ' + (bx+16) + ' ' + (by+16) + ' ' + (bz+16) + ' air')
    srv.runCommandSilent('execute in xianmo:trials run forceload remove ' + (bx-16) + ' ' + (bz-16) + ' ' + (bx+16) + ' ' + (bz+16))

    pd.putBoolean('kxActive', false)
    player.tell('\u00a7b\u5df2\u8fd4\u56de\u5730\u9762\uff1a' + why)
    return true
}

function kxCheckPlayer(player) {
    if (!player.isAlive()) return
    const pd = player.persistentData
    if (!pd.getBoolean('kxActive')) return
    if (pd.getInt('kxSchema') !== 2) { kxGoBack(player, '旧状态迁移'); return }
    if (String(player.level.dimension) !== 'xianmo:trials') { kxGoBack(player, '离开试炼维度'); return }
    kxAwardLair(player)
    const bx = pd.getInt('kxBX'), by = pd.getInt('kxBY')
    const padX = pd.getInt('kxPadX'), pz = pd.getInt('kxPadZ')
    const dx = player.getX() - (padX + 0.5)
    const dz = player.getZ() - (pz + 0.5)
    const dy = player.getY() - by
    if (dx * dx + dz * dz <= 6.25 && dy >= -1 && dy <= 3) {
        kxGoBack(player, '\u5f52\u4f4d\u53f0')
    }
}

// 11 张图纸
Object.keys(LAIR_PALETTES).forEach(function (tier) {
    ItemEvents.rightClicked('kubejs:lair_scroll_' + tier, function (ev) {
        if (ev.hand !== 'main_hand') return
        const ply = ev.player
        if (ply.persistentData.getBoolean('kxActive')) {
            ply.tell('\u00a7c\u4f60\u5df2\u5728\u9053\u573a\u4e2d\uff1a/kxlair reset \u53ef\u91cd\u7f6e')
            return
        }
        const key = ply.username
        const now = Date.now()
        if (kxBuildCd[key] && now - kxBuildCd[key] < 5000) return
        kxBuildCd[key] = now
        if (!kxHasPeak(ply.getServer(), ply, tier)) {
            if (tier === 'dao_fruit') {
                ply.tell('\u00a7c\u5f00\u542f\u5931\u8d25\uff1a\u9700\u5148\u51fb\u6740 1 \u53ea\u51cb\u96f6')
            } else if (tier === 'ningzhen_fruit') {
                ply.tell('\u00a7c\u5f00\u542f\u5931\u8d25\uff1a\u9700\u5148\u51fb\u6740 10 \u53ea\u575a\u5b88\u8005\uff08\u5f53\u524d ' + ply.persistentData.getInt('kxWardenKills') + ' / 10\uff09')
            } else {
                const req = LAIR_REQ[tier]
                ply.tell('\u00a7c\u5f00\u542f\u5931\u8d25\uff1a\u9700\u5148\u8fbe\u5230\u300c' + req[1] + '\u00b7\u5927\u5706\u6ee1\u300d')
            }
            return
        }
        if (kxBuildLair(ply, tier) !== true) return
        if (!ply.isCreative()) ev.item.count--
        ply.swing()
    })
})

var kxLairTick = 0

ServerEvents.tick(function (ev) {
    kxLairTick++
    if (kxLairTick % 20 !== 0) return
    const srv = ev.server
    if (!srv) return
    srv.getPlayerList().getPlayers().forEach(function (pl) {
        try {
            kxCheckPlayer(pl)
        } catch (err) {
            global.xmLimitedLog('error', 'kx_lair.js:329', '[KXLAIR] tick ' + err)
        }
    })
})

ServerEvents.commandRegistry(function (ev) {
    const { commands: Commands } = ev
    ev.register(Commands.literal('kxlair')
        .then(Commands.literal('reset').executes(function (ctx) {
            const p1 = ctx.source.player
            if (p1) {
                kxGoBack(p1, '重置')

            }
            return 1
        }))
        .then(Commands.literal('leave').executes(function (ctx) {
            const p2 = ctx.source.player
            if (p2 && !kxGoBack(p2, '\u624b\u52a8\u79bb\u5f00')) {
                p2.tell('\u00a7e\u5f53\u524d\u6ca1\u6709\u6fc0\u6d3b\u7684\u9053\u573a')
            }
            return 1
        }))
    )
})

// 图纸合成：石砖/黑砖 6 + 纸 2
ServerEvents.recipes(function (ev) {
    Object.keys(LAIR_PALETTES).forEach(function (tier) {
        const mat = tier.indexOf('fruit') >= 0
            ? 'minecraft:enchanted_golden_apple'
            : (tier.indexOf('great') >= 0 || tier.indexOf('tribulation') >= 0
                ? 'minecraft:gold_block' : 'minecraft:stone_bricks')
        ev.shaped('kubejs:lair_scroll_' + tier, [
            'SSS',
            'SPS',
            'SPS'
        ], { S: mat, P: 'minecraft:paper' })
    })
})

// 奖励只在本实例 Boss 消失且玩家仍存活时解锁一次。
function kxAwardLair(player) {
    const pd = player.persistentData
    if (!pd.getBoolean('kxBossSpawned') || pd.getBoolean('kxRewardGranted') || !player.isAlive()) return
    const srv = player.getServer(), tag = pd.getString('kxTrialTag')
    if (!srv.persistentData.getBoolean('kxDefeated_' + tag)) return
    pd.putBoolean('kxRewardGranted', true)
    const x = pd.getInt('kxBX'), y = pd.getInt('kxBY'), z = pd.getInt('kxBZ')
    for (const corner of [[-13,-13],[13,-13],[-13,13],[13,13]]) {
        srv.runCommandSilent('execute in xianmo:trials run setblock ' + (x+corner[0]) + ' ' + y + ' ' + (z+corner[1]) + ' chest{LootTable:"kxtest:chests/lair_basic"}')
    }
}

EntityEvents.death(function(event) {
    if (!event.source || !event.source.player) return
    const server = event.source.player.getServer()
    server.getPlayerList().getPlayers().forEach(function(player) {
        const pd = player.persistentData
        if (pd.getBoolean('kxActive') && pd.getInt('kxSchema') === 2 && event.entity.getTags().contains(pd.getString('kxTrialTag'))) {
            server.persistentData.putBoolean('kxDefeated_' + pd.getString('kxTrialTag'), true)
        }
    })
})

// 试炼建筑不是可重复领取的材料包；宝箱交互仍可正常进行。
BlockEvents.broken(function(event) {
    if (String(event.level.dimension) === 'xianmo:trials') event.cancel()
})
BlockEvents.placed(function(event) {
    if (String(event.level.dimension) === 'xianmo:trials') event.cancel()
})

// 离线不持续强制加载试炼区，登录时恢复；实例状态保留用于返回。
PlayerEvents.loggedOut(function(event) { kxLoadTrial(event.player, 'remove') })
PlayerEvents.loggedIn(function(event) { kxLoadTrial(event.player, 'add') })
function kxLoadTrial(player, action) {
    const pd = player.persistentData
    if (!pd.getBoolean('kxActive') || pd.getInt('kxSchema') !== 2) return
    const x = pd.getInt('kxBX'), z = pd.getInt('kxBZ')
    player.getServer().runCommandSilent('execute in xianmo:trials run forceload ' + action + ' ' + (x-16) + ' ' + (z-16) + ' ' + (x+16) + ' ' + (z+16))
}
