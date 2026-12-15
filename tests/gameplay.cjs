const fs=require('fs'),vm=require('vm'),assert=require('assert');
function pd(){const data=new Map();return {getInt:k=>data.get(k)||0,putInt:(k,v)=>data.set(k,v),getDouble:k=>data.get(k)||0,putDouble:(k,v)=>data.set(k,v),getBoolean:k=>data.get(k)||false,putBoolean:(k,v)=>data.set(k,v),getString:k=>data.get(k)||'',putString:(k,v)=>data.set(k,v)}}
const handlers={},commands=[],players=[],deaths=[];let failSummon=false,failReturn=false;
const server={persistentData:pd(),getPlayerList:()=>({getPlayers:()=>players}),runCommandSilent:cmd=>{commands.push(cmd);if(failSummon&&cmd.includes('run summon'))return 0;if(failReturn&&cmd.startsWith('execute in minecraft:overworld run tp'))return 0;return 1}};
const c={global:{},PlayerEvents:{loggedOut:()=>{},loggedIn:()=>{}},console,Date,ItemEvents:{rightClicked:(id,fn)=>handlers[id]=fn},EntityEvents:{death:(...args)=>deaths.push(args.at(-1))},BlockEvents:{broken:()=>{},placed:()=>{}},ServerEvents:{recipes:()=>{},tick:()=>{},commandRegistry:()=>{}}};vm.createContext(c);
for(const f of ['00_xianmo_logging.js','kx_trial_tokens.js','kx_lair.js','kx_lair_leash.js'])vm.runInContext(fs.readFileSync('kubejs/server_scripts/'+f,'utf8'),c);
function player(name,peak=true){const p={username:name,persistentData:pd(),level:{dimension:'minecraft:overworld'},getServer:()=>server,getTags:()=>({contains:()=>peak}),blockPosition:()=>({getX:()=>10,getZ:()=>20,getY:()=>70}),getX:()=>10,getY:()=>70,getZ:()=>20,isAlive:()=>true,isCreative:()=>false,tell:()=>{},swing:()=>{}};players.push(p);return p}
function use(p,id){const e={player:p,item:{id,count:3},hand:'main_hand'};handlers[id](e);return e}
const id='kubejs:trial_token_foundation';assert.equal(use(player('denied',false),id).item.count,3);
const ok=player('ok');assert.equal(use(ok,id).item.count,2);assert.equal(use(ok,id).item.count,3);
failSummon=true;assert.equal(use(player('failed'),id).item.count,3);failSummon=false;
const a=player('a'),b=player('b');assert.equal(c.kxBuildLair(a,'foundation'),true);assert.equal(c.kxBuildLair(b,'foundation'),true);
assert.notEqual(a.persistentData.getInt('kxBX'),b.persistentData.getInt('kxBX'));assert.notEqual(a.persistentData.getString('kxTrialTag'),b.persistentData.getString('kxTrialTag'));
assert(commands.filter(x=>x.includes('run fill')).every(x=>x.startsWith('execute in xianmo:trials run fill')));
let start=commands.length;c.kxAwardLair(a);assert.equal(commands.length,start);
failReturn=true;assert.equal(c.kxGoBack(a,'test'),false);assert(a.persistentData.getBoolean('kxActive'));assert(!commands.slice(start).some(x=>x.includes('run fill')));failReturn=false;
start=commands.length;assert.equal(c.kxGoBack(a,'test'),true);assert(!a.persistentData.getBoolean('kxActive'));assert(!commands.slice(start).some(x=>x.includes('tag @e[tag=kxlair_boss]')));
const old=player('legacy');old.persistentData.putBoolean('kxActive',true);start=commands.length;c.kxGoBack(old,'migration');assert.equal(commands.length,start);
const death=deaths.at(-1);death({source:{player:b},entity:{getTags:()=>({contains:t=>t===b.persistentData.getString('kxTrialTag')})}});start=commands.length;c.kxAwardLair(b);assert.equal(commands.length-start,4);start=commands.length;c.kxAwardLair(b);assert.equal(commands.length,start);
console.log('PASS: trial consumption, cooldown, failed summon, isolated slots/tags, dimension binding, failed return, legacy migration, kill-gated one-time rewards');
