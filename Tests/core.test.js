"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const model=require("../Rail/model"), {example,simulate}=require("../Rail/demo");
const Watch=require("../Rail/watch"),makeLink=require("../Chrome/link");
const fs=require("node:fs"),crypto=require("node:crypto");
const data=()=>{const fixture=example(),roots=model.build(fixture);return {fixture,roots,all:model.index(roots)};};
const values=map=>[...map.values()];
test("fixture inventory and nesting",()=>{
  const {roots,all}=data();
  assert.equal(roots.length,8);
  assert.equal(roots[0].children.length,3);
  assert.equal(roots[0].subtitle,"3 windows · 248 tabs · 2 profiles");
  assert.equal(values(all).filter(x=>x.kind==="tab").length,248);
  assert.equal(roots[0].children[0].children.length,4);
  assert.equal(roots[0].children[1].children.length,240);
});
test("distinguishes matching names by chat excerpt, profile, window and tab",()=>{
  const {roots,all}=data();
  const find=q=>model.list(roots,all,[],q);
  assert.equal(find("pottery")[0].code,"T32");
  assert.equal(find("studio T22")[0].target.tab,22);
  assert.equal(find("personal w31 T32")[0].target.connection,"6b8dec");
  assert.equal(find("W18 T1239")[0].title,"Research note 240");
  assert.equal(find("nonsense").length,0);
});
test("breadcrumb recovery drops only missing ancestors",()=>{
  const {fixture,all}=data();
  const path=all.get("a2d401/w12/t22").path.map(i=>i.id);
  assert.equal(path.length,3);assert.deepEqual(model.reconcile(path,all),path);
  fixture.profiles[0].windows.shift();
  const next=model.index(model.build(fixture));
  assert.deepEqual(model.reconcile(path,next),["chrome"]);
  assert.deepEqual(model.reconcile(path,new Map()),[]);
});
test("simulation switches exact tab and preserves unrelated windows",()=>{
  const {fixture,all}=data(),i=all.get("a2d401/w12/t22");
  const unchanged=JSON.stringify(fixture.profiles[1].windows[0].tabs);
  assert(simulate(fixture,i));
  assert.equal(fixture.profiles[0].windows[0].tabs.find(t=>t.active).id,22);
  assert.equal(JSON.stringify(fixture.profiles[1].windows[0].tabs),unchanged);
  fixture.profiles[0].windows[0].tabs.splice(1,1);assert(!simulate(fixture,i));
});
test("watch is add-only, reuses same identity for rename, invalidates navigation",()=>{
  const {fixture,all}=data(),w=new Watch(),t=w.capture(all);
  assert.equal(t.code,"T21");assert(w.add(t));assert(!w.add(t));
  fixture.profiles[0].windows[0].tabs[0].title="New name";
  assert.equal(w.items(model.index(model.build(fixture)))[0].title,"New name");
  fixture.profiles[0].windows[0].tabs[0].revision++;
  assert(w.items(model.index(model.build(fixture)))[0].stale);
  w.remove(w.key(t));assert.equal(w.items(all).length,0);
});
test("recents order, deduplication, disconnected entry and app fallback",()=>{
  const {all}=data(),r=new Watch(),a=all.get("a2d401/w12/t22"),b=all.get("6b8dec/w31/t32");
  r.remember(a);r.remember(b);r.remember(a);all.delete(b.id);
  const cards=r.recent(all);
  assert.deepEqual(cards.map(i=>i.code),["T22","T32"]);assert(cards[1].stale);
  const x=model.index(model.build({apps:[{id:"abc",active:true,issue:"No AX",pid:42}]}));
  assert.equal(r.capture(x,42).id,"abc");assert.equal(r.capture(x,41),null);
});
function mock(enabled=false){
  const tab={id:3,windowId:9,title:"Done",url:"https://chatgpt.com/c/abcdef0123456789?secret=yes#x",active:false};
  const other={...tab,id:2,active:true,url:"https://example.com/plan?secret=yes"};
  const win={id:9,focused:true,tabs:[other,tab]};
  const writes=[],reads=[];
  const api={
    windows:{getAll:async()=>[win,{id:7,incognito:true,tabs:[tab]}],get:async()=>win,
      update:async(id,v)=>{writes.push(["window",id,v]);Object.assign(win,v);return win;}},
    tabs:{get:async id=>{const t=win.tabs.find(t=>t.id===id);if(!t)throw Error("Closed");return t;},
      update:async(id,v)=>{writes.push(["tab",id,v]);for(const t of win.tabs)t.active=t.id===id;return tab;}},
    storage:{local:{get:async()=>({name:"Studio",profile:"abcdef01"})}},
    permissions:{contains:async()=>enabled},scripting:{executeScript:async d=>{
      reads.push(d.target.tabId);return [{result:{url:tab.url,working:true,excerpt:"x".repeat(180)}}];
    }}
  };
  return {api,link:makeLink(api),tab,win,writes,reads};
}
async function selection(m){
  const p=await m.link.scan();return {window:9,tab:3,revision:p.windows[0].tabs[1].revision};
}
test("no work inference from Done, no incognito, query or metadata-only injection",async()=>{
  const m=mock(),p=await m.link.scan();
  assert.equal(p.windows.length,1);assert.equal(p.windows[0].tabs[1].working,undefined);
  assert(!JSON.stringify(p).includes("secret"));assert.deepEqual(m.reads,[]);
  assert.equal((await m.link.capture()).tab,2);
});
test("opt-in excerpt limited and only for chatgpt.com",async()=>{
  const m=mock(true),p=await m.link.scan();
  assert.equal(p.windows[0].tabs[1].excerpt.length,140);assert.deepEqual(m.reads,[3]);
  assert(p.windows[0].tabs[1].working);
});
test("ID selection survives reorder and rename, confirms focused window and tab",async()=>{
  const m=mock(),t=await selection(m);
  m.win.tabs.reverse();m.tab.title="Renamed";
  assert(await m.link.select(t));
  assert.deepEqual(m.writes,[["tab",3,{active:true}],["window",9,{focused:true}]]);
  assert.equal((await m.link.capture()).tab,3);
});
for(const scenario of ["closed","moved","navigated","pending","revision","private"]) test(scenario+" rejected before writes",async()=>{
  const m=mock(),t=await selection(m);
  if(scenario==="closed")m.win.tabs.pop();
  if(scenario==="moved")m.tab.windowId=8;
  if(scenario==="navigated")m.tab.url+="a";
  if(scenario==="pending")m.tab.pendingUrl="https://new.example";
  if(scenario==="revision")t.revision++;
  if(scenario==="private")m.win.incognito=true;
  await assert.rejects(m.link.select(t));assert.equal(m.writes.length,0);
});
test("no false success on refused focus",async()=>{
  const m=mock(),t=await selection(m);m.win.focused=false;m.api.windows.update=async()=>{};
  assert.equal(await m.link.select(t),false);
});
test("extension ID matches the relay and registration",()=>{
  const key=require("../Chrome/manifest.json").key;
  const id=crypto.createHash("sha256").update(Buffer.from(key,"base64")).digest("hex").slice(0,32)
    .replace(/./g,x=>String.fromCharCode(97+parseInt(x,16)));
  assert.equal(id,fs.readFileSync(__dirname+"/../Scripts/extension-id","utf8").trim());
});
test("critical contrast pairs in the rail CSS",()=>{
  const css=fs.readFileSync(__dirname+"/../Rail/rail.css","utf8");
  function light(hex){
    return hex.match(/../g).map(s=>parseInt(s,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
      .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
  }
  for(const [fg,bg] of [["f4f6fa","1b2736"],["c2cddd","1b2736"],["ffda79","121a25"],["b9c4d2","0d141e"],
      ["a3ffda","244b42"],["badbff","1c4271"],["ffdb81","563f17"],["e4edf9","323f52"]]){
    assert(css.includes("#"+fg)&&css.includes("#"+bg));assert((light(fg)+.05)/(light(bg)+.05)>=4.5);
  }
});
test("work control absent yields unknown even for ChatGPT",async()=>{
  const m=mock(true);
  m.api.scripting.executeScript=async()=>{throw Error("inaccessible");};
  const result=await m.link.scan();assert.equal(result.windows[0].tabs[1].working,undefined);
});
test("new active tab can be captured before the first scan",async()=>{
  const m=mock();
  const target=await m.link.capture();
  assert.equal(target.tab,2);
  const result=await m.link.scan();
  assert.equal(result.windows[0].tabs[0].revision,target.revision);
});
test("a newer inventory cannot verify a different address on the same tab",async()=>{
  const m=mock(),target=await selection(m);
  await m.link.prepare(target);
  m.tab.url="https://chatgpt.com/c/changed";
  await m.link.scan();
  await assert.rejects(m.link.verify(target),/Target changed/);
  assert.equal(m.writes.length,2);
});
test("navigation observed between tab and window events halts further writes",async()=>{
  const m=mock(),target=await selection(m);
  const update=m.api.tabs.update;
  m.api.tabs.update=async(...args)=>{
    const current=await update(...args);
    m.link.invalidate(current.id);
    return current;
  };
  await assert.rejects(m.link.prepare(target));
  assert.deepEqual(m.writes,[["tab",3,{active:true}]]);
});
test("second phase rejects a different selected tab without refocusing it",async()=>{
  const m=mock(),target=await selection(m);
  await m.link.prepare(target);
  m.tab.active=false;m.win.tabs[0].active=true;
  await assert.rejects(m.link.verify(target),/Selection changed/);
  assert.equal(m.writes.length,2);
});
test("pending navigation during focus is never verified",async()=>{
  const m=mock(),target=await selection(m);
  await m.link.prepare(target);
  m.tab.pendingUrl="https://other.example";
  await assert.rejects(m.link.verify(target));
});
test("minimized window-only selection restores only this window and leaves tabs alone",async()=>{
  const m=mock();m.win.state="minimized";
  assert(await m.link.select({window:9}));
  assert.deepEqual(m.writes,[["window",9,{state:"normal"}],["window",9,{focused:true}]]);
  assert.equal(m.win.tabs[0].active,true);
});
test("expired and disconnected requests do not write",async()=>{
  const m=mock(),target=await selection(m);
  await assert.rejects(m.link.prepare({...target,expires:Date.now()-20}),/expired/);
  await assert.rejects(m.link.prepare(target,()=>false),/expired/);
  assert.equal(m.writes.length,0);
});
test("already selected tab skips a redundant activation",async()=>{
  const m=mock();await m.link.scan();
  const target=await m.link.capture();
  assert(await m.link.select(target));
  assert.deepEqual(m.writes,[["window",9,{focused:true}]]);
});
test("native and Guide presets agree, exclude Space and keep Watch and Recents distinct",()=>{
  const c=fs.readFileSync(__dirname+"/../Sources/Keys.c","utf8");
  const swift=fs.readFileSync(__dirname+"/../Sources/main.swift","utf8");
  const js=fs.readFileSync(__dirname+"/../Rail/rail.js","utf8");
  const codes=[...c.match(/options\[\] = \{([^}]+)/)[1].matchAll(/kVK_ANSI_(\w+)/g)].map(m=>m[1]);
  assert.deepEqual(codes,["G","J","K","F"]);
  assert.deepEqual(JSON.parse(swift.match(/let letters = (\[.*?\])/)[1]),codes);
  assert.deepEqual(JSON.parse(js.match(/const choices=(\[.*?\])/)[1]),codes);
  assert.doesNotMatch(c,/kVK_Space/);
  assert.match(c,/CopySymbolicHotKeys/);
});
