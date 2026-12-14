const fs = require('fs'), vm = require('vm'), assert = require('assert');
const handlers = {}, commands = [];
const context = {console, Date, ItemEvents:{rightClicked:(id,fn)=>handlers[id]=fn},ServerEvents:{recipes:()=>{}}};
vm.createContext(context);
vm.runInContext(fs.readFileSync('kubejs/server_scripts/kx_trial_tokens.js','utf8'),context);
function trial(name, result){
 const item={id:'kubejs:trial_token_foundation',count:3};
 const player={username:name,getServer:()=>({runCommandSilent:cmd=>{commands.push(cmd);return result}}),isCreative:()=>false,tell:()=>{},swing:()=>{}};
 handlers[item.id]({item,player,hand:'main_hand'});
 return {item,player};
}
const denied=trial('denied',0);assert.equal(denied.item.count,2);
const allowed=trial('allowed',1);handlers[allowed.item.id]({item:allowed.item,player:allowed.player,hand:'main_hand'});assert.equal(allowed.item.count,1);
console.log('复现：前置检查失败仍扣除 1 枚；冷却中再次使用仍扣除 1 枚。');
console.log('实际生成的检查命令：'+commands[0]);
console.log('此模拟仅验证 JS 控制流，不模拟 Minecraft 命令解析或 KubeJS API。');
