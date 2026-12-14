// 11 种道场图纸（每种对应一只 Boss 与一套配色）

StartupEvents.registry('item', event => {
    const TIERS = [
        ['foundation', '\u9752\u77f3\u9053\u573a'],
        ['golden_core', '\u8d64\u94dc\u4e39\u623f'],
        ['nascent_soul', '\u5bd2\u6f6d\u6c34\u5e9c'],
        ['soul_formation', '\u4e91\u4e2d\u697c\u9601'],
        ['void_refining', '\u865a\u7a7a\u796d\u575b'],
        ['body_integration', '\u7194\u5ca9\u94f8\u573a'],
        ['mahayana', '\u96f7\u6b9c\u9ad8\u53f0'],
        ['tribulation', '\u5929\u52ab\u7edd\u5dc5'],
        ['great_dao_saint', '\u9053\u5bab\u6b8b\u57a3'],
        ['dao_fruit', '\u7075\u679c\u56ed'],
        ['ningzhen_fruit', '\u4e39\u623f\u9057\u8ff9']
    ]
    TIERS.forEach(function (t) {
        event.create('lair_scroll_' + t[0])
            .displayName('\u00a7b\u9053\u573a\u56fe\u7eb8\u00b7' + t[1])
            .texture('minecraft:item/map')
            .maxStackSize(1)
    })
})
