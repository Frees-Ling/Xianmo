// 九境试炼令：11 个物品，对应各档修士 Boss
// 物品注册在 startup 脚本里（kx_trial_items.js）

StartupEvents.registry('item', event => {
    const TIERS = [
        ['foundation',       '\u7b51\u57fa'],
        ['golden_core',      '\u91d1\u4e39'],
        ['nascent_soul',     '\u5143\u5a74'],
        ['soul_formation',   '\u5316\u795e'],
        ['void_refining',    '\u70bc\u865a'],
        ['body_integration', '\u5408\u4f53'],
        ['mahayana',         '\u5927\u4e58'],
        ['tribulation',      '\u6e21\u52ab'],
        ['great_dao_saint',  '\u5927\u9053\u5723\u4eba'],
        ['dao_fruit',        '\u9053\u57fa\u5b88'],
        ['ningzhen_fruit',   '\u51dd\u771f\u5b88']
    ]

    TIERS.forEach(function (t) {
        event.create('trial_token_' + t[0])
            .displayName('\u00a7d\u8bd5\u70bc\u4ee4\u00b7' + t[1])
            .texture('minecraft:item/paper')
            .maxStackSize(16)
    })
})
