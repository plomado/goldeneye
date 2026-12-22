"use strict";
// Run the shipped MV3 event handlers against two synthetic Native Messaging ports.
// Deliberately overlap window and tab numbers between the two profile instances.
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const source=name=>fs.readFileSync(__dirname+"/../Chrome/"+name,"utf8");
function event(){
  const callbacks=[];
  return {addListener:f=>callbacks.push(f),emit:async(...args)=>Promise.all(callbacks.map(f=>f(...args)))};
}
async function profile(name){
  const tabs=[{id:17,windowId:42,url:"https://example.org/one",title:"Orbit",active:true},
    {id:18,windowId:42,url:"https://example.org/two",title:"Orbit",active:false}];
  const w={id:42,focused:false,incognito:false,state:"normal",type:"normal",tabs};
  const out=[],writes=[];
  const port={onMessage:event(),onDisconnect:event(),postMessage:m=>out.push(JSON.parse(JSON.stringify(m)))};
  const chrome={
    runtime:{onInstalled:event(),onStartup:event(),connectNative:id=>{assert.equal(id,"local.goldeneye.link");return port;}},
    alarms:{onAlarm:event(),create:()=>{}},
    storage:{local:{get:async()=>({name,profile:name+"111111"})},onChanged:event()},
    permissions:{contains:async()=>false,onAdded:event(),onRemoved:event()},
    windows:{getAll:async()=>[w],get:async()=>w,onFocusChanged:event(),
      update:async(id,changes)=>{writes.push(["window",id]);Object.assign(w,changes);return w;}},
    tabs:{get:async id=>tabs.find(t=>t.id===id),
      update:async id=>{writes.push(["tab",id]);for(const t of tabs)t.active=t.id===id;return tabs.find(t=>t.active);}}
  };
  for(const prop of ["onActivated","onUpdated","onAttached","onDetached","onRemoved","onMoved","onCreated","onReplaced"])chrome.tabs[prop]=event();
  const env=vm.createContext({chrome,URL,setTimeout:(f,ms)=>ms>=250?1:setTimeout(f,ms)});
  env.importScripts=file=>vm.runInContext(source(file),env);
  vm.runInContext(source("worker.js"),env);
  const send=async m=>{await port.onMessage.emit(m);await new Promise(resolve=>setImmediate(resolve));};
  await send({type:"refresh"});
  const first=out[0];assert.equal(first.protocol,2);assert.equal(first.name,name);
  const request={request:"r1",window:42,tab:18,revision:first.windows[0].tabs[1].revision,expires:Date.now()+3200};
  return {send,out,writes,chrome,request,port,tabs};
}
test("two profile workers can share numeric IDs without cross-profile focus writes",async()=>{
  const a=await profile("Studio"),b=await profile("Personal");
  await b.send({...b.request,type:"prepare"});
  assert.equal(b.out.at(-1).type,"prepared");
  await b.send({...b.request,type:"verify"});
  assert.equal(b.out.at(-1).ok,true);
  assert.equal(b.out.at(-1).tab,18);
  assert.deepEqual(b.writes,[["tab",18],["window",42]]);
  assert.deepEqual(a.writes,[]);
  await b.send({type:"capture",request:"shortcut"});
  assert.equal(b.out.at(-1).target.tab,18);
  await a.send({type:"capture",request:"shortcut"});
  assert.equal(a.out.at(-1).target,null);
});
test("verification requires matching preparation and rejects replay",async()=>{
  const p=await profile("A");
  const check={...p.request,type:"verify"};
  await p.send(check);assert.equal(p.out.at(-1).ok,false);
  await p.send({...p.request,type:"prepare"});
  await p.send({...check,tab:17});assert.equal(p.out.at(-1).ok,false);
  await p.send(check);assert.equal(p.out.at(-1).ok,true);
  await p.send(check);assert.equal(p.out.at(-1).ok,false);
  assert.equal(p.writes.length,2);
});
test("same address after a detach still invalidates the old request",async()=>{
  const p=await profile("B");
  await p.send({...p.request,type:"prepare"});
  await p.chrome.tabs.onDetached.emit(18);
  await p.send({...p.request,type:"verify"});
  assert.equal(p.out.at(-1).ok,false);
  await p.send({type:"refresh"});
  assert.notEqual(p.out.at(-1).windows[0].tabs[1].revision,p.request.revision);
});
test("disconnected worker exits before a pending tab lookup can cause activation",async()=>{
  const p=await profile("C");
  let release;
  const blocked=new Promise(resolve=>release=resolve);
  p.chrome.tabs.get=async()=>{await blocked;return p.tabs[1];};
  const task=p.send({...p.request,type:"prepare"});
  await new Promise(resolve=>setImmediate(resolve));
  await p.port.onDisconnect.emit();release();await task;
  assert.deepEqual(p.writes,[]);
});
