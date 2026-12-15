// 九境试炼：右键试炼令召唤对应修士 Boss，并给出合成表

const KX_TIERS = [
    ['foundation',       '\u7b51\u57fa',         'minecraft:iron_ingot',      4],
    ['golden_core',      '\u91d1\u4e39',         'minecraft:gold_ingot',      6],
    ['nascent_soul',     '\u5143\u5a74',         'minecraft:amethyst_shard',  6],
    ['soul_formation',   '\u5316\u795e',         'minecraft:diamond',         6],
    ['void_refining',    '\u70bc\u865a',         'minecraft:netherite_scrap', 4],
    ['body_integration', '\u5408\u4f53',         'minecraft:netherite_ingot', 2],
    ['mahayana',         '\u5927\u4e58',         'minecraft:ender_eye',       4],
    ['tribulation',      '\u6e21\u52ab',         'minecraft:nether_star',     1],
    ['great_dao_saint',  '\u5927\u9053\u5723\u4eba', 'xiaoxiang_cultivation:high_spirit_stone', 1],
    ['dao_fruit',        '\u9053\u57fa\u5b88',   'minecraft:enchanted_golden_apple', 4],
    ['ningzhen_fruit',   '\u51dd\u771f\u5b88',   'minecraft:enchanted_golden_apple', 4]
]

var kxLastUse = {}

// 试炼令同样需要「大圆满」前置
const KX_PEAK_REQ = {
    foundation: ['foundation_building', '\u7b51\u57fa'],
    golden_core: ['golden_core', '\u91d1\u4e39'],
    nascent_soul: ['nascent_soul', '\u5143\u5a74'],
    soul_formation: ['soul_formation', '\u5316\u795e'],
    void_refining: ['void_refining', '\u70bc\u865a'],
    body_integration: ['body_integration', '\u5408\u4f53'],
    mahayana: ['mahayana', '\u5927\u4e58'],
    tribulation: ['tribulation_transcendence', '\u6e21\u52ab'],
    great_dao_saint: ['great_dao_saint', '\u5927\u9053\u5723\u4eba'],
    dao_fruit: ['qi_refining', '\u70bc\u6c14'],
    ningzhen_fruit: ['foundation_building', '\u7b51\u57fa']
}

function kxPeakOk(server, player, tierId) {
    if (tierId === 'dao_fruit') {
        return player.persistentData.getInt('kxWitherKills') >= 1
    }
    if (tierId === 'ningzhen_fruit') {
        return player.persistentData.getInt('kxWardenKills') >= 10
    }
    const req = KX_PEAK_REQ[tierId]
    if (!req) return true
    try {
        return player.getTags().contains('realm_' + req[0] + '_peak')
    } catch (err) {
        global.xmLimitedLog('error', 'kx_trial_tokens.js:46', '[KXTRIAL] peak check: ' + err)
        return false
    }
}

function kxSummonBoss(player, tierId) {
    const now = Date.now()
    const last = kxLastUse[player.username] || 0
    if (now - last < 3000) {
        return
    }
    kxLastUse[player.username] = now
    const server = player.getServer()
    if (!kxPeakOk(server, player, tierId)) {
        if (tierId === 'dao_fruit') {
            player.tell('\u00a7c\u65e0\u6cd5\u53ec\u5524\uff1a\u9700\u5148\u51fb\u6740 1 \u53ea\u51cb\u96f6')
        } else if (tierId === 'ningzhen_fruit') {
            player.tell('\u00a7c\u65e0\u6cd5\u53ec\u5524\uff1a\u9700\u5148\u51fb\u6740 10 \u53ea\u575a\u5b88\u8005\uff08\u5f53\u524d ' + player.persistentData.getInt('kxWardenKills') + ' / 10\uff09')
        } else {
            const req = KX_PEAK_REQ[tierId]
            player.tell('\u00a7c\u65e0\u6cd5\u53ec\u5524\uff1a\u9700\u5148\u8fbe\u5230\u300c' + req[1] + '\u00b7\u5927\u5706\u6ee1\u300d')
        }
        return
    }
    console.info('[KXTRIAL] summon tier=' + tierId + ' by=' + player.username)
    const name = player.username
    const cmd = 'execute at ' + name + ' run summon kxtest:boss_' + tierId + ' ~ ~2 ~'
    try {
        if (server.runCommandSilent(cmd) !== 1) return false
        player.tell('试炼开始：修士已降临')
        return true
    } catch (err) {
        global.xmLimitedLog('error', 'kx_trial_tokens.js:78', '[KXTRIAL] summon failed: ' + err)
        player.tell('\u00a7c\u53ec\u5524\u5931\u8d25')
    }
}

KX_TIERS.forEach(function (t) {
    ItemEvents.rightClicked('kubejs:trial_token_' + t[0], function (event) {
        const expect = 'kubejs:trial_token_' + t[0]
        if (!event.item || String(event.item.id) !== expect) {
            return
        }
        const player = event.player
        const item = event.item
        if (event.hand !== 'main_hand') return
        if (kxSummonBoss(player, t[0]) !== true) return
        if (!player.isCreative()) {
            item.count = item.count - 1
        }
        player.swing()
    })
})

// 合成：8 个材料围 1 张纸（九宫格），产出 1 枚对应试炼令
ServerEvents.recipes(function (event) {
    KX_TIERS.forEach(function (t) {
        event.shaped('kubejs:trial_token_' + t[0], [
            'MMM',
            'MPM',
            'MMM'
        ], {
            M: t[2],
            P: 'minecraft:paper'
        })
    })
})
