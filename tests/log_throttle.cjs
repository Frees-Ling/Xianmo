const fs=require('fs'),vm=require('vm'),assert=require('assert');
let now=0,errors=[],warnings=[];
const c={global:{},Date:{now:()=>now},console:{error:m=>errors.push(m),warn:m=>warnings.push(m)}};vm.createContext(c);vm.runInContext(fs.readFileSync('kubejs/server_scripts/00_xianmo_logging.js','utf8'),c);
for(let i=0;i<1000;i++)c.global.xmLimitedLog('error','tick:failure','failure '+i);
assert.equal(errors.length,1);now=60000;c.global.xmLimitedLog('error','tick:failure','still failing');assert.equal(errors.length,2);
c.global.xmLimitedLog('warn','other','independent');assert.equal(warnings.length,1);
now=1;c.global.xmLimitedLog('error','tick:failure','clock rolled back');assert.equal(errors.length,3);
for(let i=0;i<1000;i++)c.global.xmLimitedLog('warn','category'+i,'bounded');assert(Object.keys(c.global.xmLogTimes).length<=128);
console.log('PASS: first diagnostic, 60 second throttle, independent categories, clock rollback, bounded memory');
