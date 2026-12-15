// 道场牵引绳（精确版）：只拉带 kxlair_boss 标签的 Boss；半径 20（比建筑大半圈）

function kxLeashOne(player) {
    const lpd = player.persistentData
    if (!lpd.getBoolean('kxActive') || lpd.getInt('kxSchema') !== 2) return
    const instanceTag = lpd.getString('kxTrialTag')
    const lbx = lpd.getInt('kxBX')
    const lby = lpd.getInt('kxBY')
    const lbz = lpd.getInt('kxBZ')
    const lsrv = player.getServer()
    const cx = lbx + 0.5
    const cy = lby + 1
    const cz = lbz + 0.5

    const cmd = 'tp @e[tag=' + instanceTag + ',distance=20..90,x=' + cx + ',y=' + lby + ',z=' + cz +
        ',limit=10] ' + cx + ' ' + cy + ' ' + cz
    try {
        lsrv.runCommandSilent('execute in xianmo:trials run ' + cmd)
    } catch (err) {
        global.xmLimitedLog('error', 'kx_lair_leash.js:20', '[KXLEASH] tp ' + err)
    }

    const cmd2 = 'effect give @e[tag=' + instanceTag + ',distance=0..12,x=' + cx + ',y=' + lby + ',z=' + cz +
        ',limit=10] minecraft:slow_falling 10 0 true'
    try {
        lsrv.runCommandSilent('execute in xianmo:trials run ' + cmd2)
    } catch (err) {
        global.xmLimitedLog('error', 'kx_lair_leash.js:28', '[KXLEASH] effect ' + err)
    }
}

var kxLeashTick = 0

ServerEvents.tick(function (ev) {
    kxLeashTick++
    if (kxLeashTick % 10 !== 0) return
    const srv2 = ev.server
    if (!srv2) return
    srv2.getPlayerList().getPlayers().forEach(function (pl2) {
        try {
            kxLeashOne(pl2)
        } catch (err) {
            global.xmLimitedLog('error', 'kx_lair_leash.js:43', '[KXLEASH] tick ' + err)
        }
    })
})
