"use strict";
function example() {
  const tab=(id,title,host,detail,active=false)=>({id,title,host,detail,active,revision:id});
  const chat=(id,detail,excerpt,working=false)=>({...tab(id,"Launch checklist","chatgpt.com","Chat · "+detail,id===21),excerpt,working});
  const profile=(name,code,windows)=>({name,profile:code,connection:code,enabled:true,windows});
  const windowRow=(id,title,detail,work,active=false)=>({id,title,detail,work,active,code:"W"+id.slice(1)});
  const windows=[
    {id:12,focused:true,tabs:[
      chat(21,"b53a9c12","Compare QA blockers for the iOS release",true),
      chat(22,"26d4ee70","Draft the launch email for beta customers"),
      tab(23,"Sprint plan · Orbit","linear.app","OR-84 / launch"),
      tab(24,"Release notes","docs.example","Orbit / v1.4"),
      tab(25,"Deploy preview","preview.example","Build 186"),
      tab(26,"Release notes","docs.example","Orbit / v1.3")
    ]},
    {id:18,tabs:Array.from({length:240},(_,i)=>tab(1000+i,"Research note "+(i+1),"archive.example","Sources / "+(i+1),i===0))}];
  return {demo:true,ax:true,profiles:[profile("Studio","a2d401",windows),profile("Personal","6b8dec",[
    {id:31,tabs:[{...chat(32,"ab1ceabc","Plan a weekend pottery workshop"),active:true},
      tab(33,"Trail map","parks.example","Lakeside")]}])],
    apps:[
      {id:"chrome",chrome:true,title:"Google Chrome",icon:"chrome",active:true},
      {id:"code",title:"Visual Studio Code",icon:"code",work:"Working",detail:"Orbit · Running 42 unit tests",windows:[
        windowRow("c5","Package.swift","Orbit · Running 42 unit tests","Working"),
        windowRow("c8","Package.swift","Atlas · Editor only")]},
      {id:"figma",title:"Figma",icon:"design",detail:"Orbit · Awaiting design review",work:"Waiting",windows:[
        windowRow("f3","Orbit · Onboarding","Review requested from Mara","Waiting")]},
      {id:"terminal",title:"Terminal",icon:"terminal",detail:"Release build · Exit code 0",work:"Completed",windows:[
        windowRow("t9","Release build","Build finished with exit code 0","Completed")]},
      {id:"notes",title:"Notes",icon:"note",windows:[windowRow("n1","Launch checklist","Title only · No content access")]},
      {id:"finder",title:"Finder",icon:"folder",windows:[windowRow("d1","Orbit assets","Title only · No content access"),windowRow("d2","Downloads","Title only · No content access")]},
      {id:"safari",title:"Safari",icon:"web",subtitle:"1 window · Tabs unavailable",windows:[windowRow("s4","Travel ideas","Browser link unavailable")]},
      {id:"mail",title:"Mail",icon:"mail",issue:"Window access unavailable"}
    ]};
}
function simulate(data,item) {
  const app=item.path[0]||item;
  const container=data.apps.find(a=>a.id===app.id);
  if(!container) return false;
  const t=item.target;
  const p=data.profiles.find(p=>p.connection===t.connection);
  const window=p?.windows.find(w=>w.id===t.window);
  if(t.connection && (!window || (t.tab!=null && !window.tabs.some(x=>x.id===t.tab && x.revision===t.revision)))) return false;
  if(item.kind==="window" && !t.connection && !container.windows?.some(w=>w.id===t.id)) return false;
  data.apps.forEach(a=>a.active=a===container);
  if(window) {
    data.profiles.forEach(k=>k.windows.forEach(w=>w.focused=w===window));
    if(t.tab!=null) window.tabs.forEach(x=>x.active=x.id===t.tab);
  } else if(container.windows) {
    const selected=container.windows.find(w=>w.id===item.id)||container.windows[0];
    container.windows.forEach(w=>w.active=w===selected);
  }
  return true;
}
if(typeof module!=="undefined") module.exports={example,simulate};
