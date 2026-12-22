"use strict";
const Model=(()=>{
  const many=(n,unit)=>n+" "+unit+(n===1?"":"s");
  const printable=s=>String(s||"").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\s+/g," ").trim();
  // Pure grouping only. Never create or change real browser tab groups.
  function groupTabs(id,tabs){
    const buckets=new Map();
    for(const t of tabs){
      const host=t.subtitle.split(" · ")[0];
      if(!buckets.has(host))buckets.set(host,[]);
      buckets.get(host).push(t);
    }
    if(buckets.size<2)return tabs;
    return Array.from(buckets,([host,items])=>({
      id:id+"/site/"+host,kind:"group",title:host,icon:"folder",subtitle:many(items.length,"tab"),
      detail:items.slice(0,2).map(t=>t.title).join(" / "),children:items,
      updated:items[0].updated, active:false,work:items.some(t=>t.work==="Working")?"Working":undefined
    }));
  }
  function browser(p,front) {
    const profile=printable(p.name)+" · "+p.profile;
    return p.windows.map(w=>{
      const id=p.connection+"/w"+w.id, active=front && w.focused;
      const tabs=w.tabs.map((t,i)=>{
        const conversation=t.excerpt ? "You asked “"+printable(t.excerpt)+"”" : "";
        const detail=[t.detail,t.discarded?"Discarded":t.loading?"Loading":null].filter(Boolean).join(" · ");
        return {id:id+"/t"+t.id,kind:"tab",title:printable(t.title),icon:t.host==="chatgpt.com"?"chat":"web",
          subtitle:[t.host,detail].filter(Boolean).join(" · "),detail:conversation||"Metadata only · No page excerpt",
          code:"T"+t.id,selected:!!t.active,active:active && t.active, work:t.working?"Working":"Unknown",
          evidence:t.working?"Stop control visible":"", updated:p.updated,
          target:{connection:p.connection,window:w.id,tab:t.id,revision:t.revision}};
      });
      const current=tabs.find(t=>t.active)||tabs[w.tabs.findIndex(t=>t.active)];
      return {id,kind:"window",title:current?.title||"Chrome window",icon:"chrome",
        subtitle:profile+" · W"+w.id,detail:many(tabs.length,"tab")+(w.minimized?" · Minimized":"")+
          (current?" · "+current.subtitle:""), active, updated:p.updated,
        tabCount:tabs.length,children:groupTabs(id,tabs),target:{connection:p.connection,window:w.id}};
    });
  }
  function build(snapshot) {
    const profiles=snapshot.profiles||[];
    return snapshot.apps.map(a=>{
      const chrome=a.chrome && profiles.length>0;
      const children=chrome ? profiles.flatMap(p=>browser(p,a.active)) :
        (a.windows||[]).map((w,i)=>({...w,kind:"window",icon:w.icon||"window",
          active:a.active && w.active, updated:w.updated||a.updated,
          subtitle:w.subtitle||[w.code||"W"+(i+1), w.minimized?"Minimized":"",w.edited?"Unsaved changes":""].filter(Boolean).join(" · "),
          detail:w.detail||"Title only · No content access", target:{id:w.id}}));
      const focused=children.find(w=>w.active)||children[0];
      const total=children.reduce((n,w)=>n+(w.tabCount||0),0);
      return {...a,kind:"app",children, target:{id:a.id},
        subtitle:chrome ? many(children.length,"window")+" · "+many(total,"tab")+" · "+many(profiles.length,"profile") :
          a.subtitle||a.issue||many(children.length,"window"),
        detail:chrome ? profiles.map(p=>p.name+" · "+p.profile).join("  /  ") :
          a.detail||focused?.title||"App only · No window context"};
    });
  }
  function index(roots) {
    const all=new Map();
    function add(items,path) {
      for (const item of items) {
        item.path=path;
        all.set(item.id,item);
        if(item.children) add(item.children,[...path,item]);
      }
    }
    add(roots,[]);
    return all;
  }
  function reconcile(ids,all) {
    const valid=[];
    for (const id of ids) {
      const n=all.get(id);
      if(!n?.children || n.path.length!==valid.length || n.path.some((p,i)=>p.id!==valid[i])) break;
      valid.push(id);
    }
    return valid;
  }
  function list(roots,all,path,query) {
    const terms=query.trim().toLowerCase().split(/\s+/);
    if(!terms[0]) return path.length ? all.get(path.at(-1))?.children||[] : roots;
    const matches=[],phrase=terms.join(" ");
    for(const i of all.values()){
      if(i.kind==="group")continue;
      const title=i.title.toLowerCase();
      const context=i.path.map(p=>p.kind==="window"?p.subtitle:p.title);
      const text=[title,i.detail,i.subtitle,i.code,...context].join(" ").toLowerCase();
      if(!terms.every(t=>text.includes(t)))continue;
      // Stable ordering within each tier. Never use rank as target identity.
      const exactID=i.code?.toLowerCase()===phrase ||
        (i.kind==="window" && i.subtitle.toLowerCase().split(" · ").includes(phrase));
      const score=exactID?0:title===phrase?1:title.startsWith(phrase)?2:
        terms.every(t=>title.includes(t))?3:4;
      matches.push({i,score});
    }
    return matches.sort((a,b)=>a.score-b.score).map(m=>m.i);
  }
  // Preview only. Never send a switch while inferring a branch.
  function branch(start,all,saved=[]){
    const path=[...start.path.map(x=>x.id),start.id];
    let node=start;
    while(node.children?.some(x=>x.children?.length)){
      const children=node.children.filter(x=>x.children?.length);
      const preferred=children.find(x=>x.id===saved[path.length]);
      const next=preferred||children.find(x=>x.active)||children.find(x=>x.children.some(t=>t.selected))||children[0];
      if(!all.has(next.id))break;
      path.push(next.id);node=next;
    }
    return path;
  }
  function verdicts(item) {
    const result=[];
    if(item.active) result.push("Active");
    if(["Working","Waiting","Completed"].includes(item.work)) result.push(item.work);
    return result.length?result:["Unknown"];
  }
  return {build,index,reconcile,list,branch,verdicts,many,printable};
})();
if(typeof module!=="undefined") module.exports=Model;
