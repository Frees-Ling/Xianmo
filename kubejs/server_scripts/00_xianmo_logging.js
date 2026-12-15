// priority: 10000
// Stable category keys keep repeated failures bounded in frequency and memory.
global.xmLogTimes = {}
global.xmLimitedLog = function(level, category, message) {
    var now = Date.now()
    var previous = global.xmLogTimes[category]
    if (previous !== undefined && now >= previous && now - previous < 60000) return
    if (Object.keys(global.xmLogTimes).length >= 128 && previous === undefined) global.xmLogTimes = {}
    global.xmLogTimes[category] = now
    if (level === 'error') console.error(message)
    else console.warn(message)
}
