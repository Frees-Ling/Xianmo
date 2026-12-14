// 启动自检：服务器加载时统计现有 kxtest 实体数量，用于确认“是否会自动刷出”

ServerEvents.loaded(function (event) {
    try {
        const server = event.server
        const names = [
            'foundation', 'golden_core', 'nascent_soul', 'soul_formation',
            'void_refining', 'body_integration', 'mahayana', 'tribulation', 'great_dao_saint'
        ]
        let total = 0
        names.forEach(function (n) {
            const cmd = 'execute if entity @e[type=kxtest:boss_' + n + ']'
            const res = server.runCommandSilent(cmd)
            if (res === 1) {
                total = total + 1
            }
        })
        console.info('[KXTRIAL] server loaded, boss types present = ' + total)
    } catch (err) {
        console.error('[KXTRIAL] startup probe failed: ' + err)
    }
})
