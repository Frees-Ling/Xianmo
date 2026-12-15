// =====================================================================
// 仙魔 1.1.0 · 天道系统 · 气运骰使用限制
// ---------------------------------------------------------------------
// 问题：开局发放的气运骰（tiandao_system:luck_dice）右键可无限使用，
//       每次随机获得 10~80 积分并向全服播报，等于无限刷积分。
//       模组本体 SystemArtifactItem 的 use() 既没有 shrink，也没有冷却。
//
// 修复：每个游戏日只允许掷一次（24000 tick）。
//       冷却中右键直接取消，不进入模组逻辑。
//       想改成一次性消耗，把下面 CONSUME 改成 true 即可。
//
// 实现要点：
//   1. event.cancel() 会抛 EventExit 立即中断，所以提示必须先发，
//      且 cancel 不能包在 try/catch 里——否则 EventExit 被吃掉，取消就失效。
//   2. 回调内部用 var：KubeJS 会把 const/let 提升到共享作用域，
//      第二次触发就报 redeclaration。
// =====================================================================

const DICE_ID = 'tiandao_system:luck_dice'
const DICE_COOLDOWN_TICKS = 24000   // 1 个游戏日 = 20 分钟
const CONSUME = false               // true = 用一次消耗一枚
const TAG_LAST = 'xianmo_dice_last'

ItemEvents.rightClicked(DICE_ID, event => {
    var player = event.player
    var level = event.level
    if (!player || !level) return
    if (level.isClientSide()) return

    var onCooldown = false
    var mins = 0

    try {
        var pd = player.persistentData
        var now = level.getGameTime()
        var last = pd.getLong(TAG_LAST)
        if (pd.contains(TAG_LAST) && now - last < DICE_COOLDOWN_TICKS) {
            onCooldown = true
            mins = Math.ceil((DICE_COOLDOWN_TICKS - (now - last)) / 1200)
        } else {
            pd.putLong(TAG_LAST, now)
            if (CONSUME) {
                try { event.item.shrink(1) } catch (ignored) {}
            }
        }
    } catch (e) {
        global.xmLimitedLog('warn', 'xianmo_tiandao_dice.js:47', '[仙魔·气运骰] 处理异常：' + e)
        onCooldown = true
    }

    if (onCooldown) {
        try {
            player.sendSystemMessage(Text.of(
                '§b[天道系统]§r §c今日气运已尽，约 §e' + mins + ' §c分钟后可再掷骰。'))
        } catch (ignored) {}
        event.cancel()
    }
})

console.info('[仙魔气运骰] 限制已加载：每个游戏日最多掷一次')
