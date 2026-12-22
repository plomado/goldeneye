"use strict";
class WatchList {
  constructor(){this.entries=new Map();}
  add(item){
    const key=this.key(item);
    if(this.entries.has(key))return false;
    this.entries.set(key,{id:item.id,title:item.title,subtitle:item.subtitle,code:item.code,
      icon:item.icon,kind:item.kind,where:item.path.map(x=>x.kind==="window"?x.subtitle:x.title).join(" › "),key});
    return true;
  }
  key(i){return JSON.stringify([i.id,i.target?.revision]);}
  remember(item){
    const key=this.key(item);
    this.entries.delete(key);this.add(item);this.entries.get(key).used=Date.now();
  }
  recent(all){
    return this.items(all).reverse().map(i=>({...i,used:this.entries.get(i.key||this.key(i)).used}));
  }
  remove(key){this.entries.delete(key);}
  items(all){
    return Array.from(this.entries.values(),entry=>{
      const live=all.get(entry.id);
      return live && this.key(live)===entry.key?live:{...entry,stale:true,path:[],detail:"Closed, moved or unavailable · Check again"};
    });
  }
  // A tab must match the focused window in the newly read profile.
  capture(all,pid){
    const apps=[...all.values()].filter(x=>x.kind==="app" && x.active && (!pid || x.pid===pid));
    if(apps.length!==1)return null;
    const app=apps[0], windows=app.children.filter(x=>x.active);
    if(windows.length!==1)return app;
    const tabs=[...all.values()].filter(x=>x.kind==="tab" && x.active && x.path.includes(windows[0]));
    return tabs.length===1?tabs[0]:windows[0];
  }
}
if(typeof module!=="undefined")module.exports=WatchList;
