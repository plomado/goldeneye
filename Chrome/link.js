"use strict";
// Kept independent of Chrome's service worker so tests can supply synthetic browser APIs.
function makeLink(api) {
  const grants = {origins:["https://chatgpt.com/*"]};
  const addresses = new Map();
  let revision = 0;
  const short = (s,n) => String(s || "").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\s+/g," ").trim().slice(0,n);
  function describe(url) {
    try {
      const u = new URL(url);
      const host = u.hostname || u.protocol;
      const chat = u.origin === "https://chatgpt.com";
      const id = chat && u.pathname.match(/\/c\/([a-zA-Z0-9-]+)/)?.[1];
      // No query, fragment, local path or credentials.
      const path = /^https?:$/.test(u.protocol) && !chat ? u.pathname.split("/").filter(Boolean).slice(-2).join(" / ") : "";
      return {host:short(host,100), chat, detail: id ? "Chat · "+id.slice(-8) : short(path,90)};
    } catch { return {host:"Address unavailable",detail:"",chat:false}; }
  }
  // Runs in an isolated world on explicitly allowed pages. No clicks or mutations.
  function readChat() {
    const turns = document.querySelectorAll('[data-message-author-role="user"]');
    const node = turns[turns.length-1];
    const stop = document.querySelector('button[data-testid="stop-button"]');
    return {url:location.href, excerpt:(node?.innerText || "").slice(0,220),
            working:!!(stop && !stop.disabled && stop.getClientRects().length)};
  }
  async function context(tab) {
    try {
      const result = await Promise.race([
        api.scripting.executeScript({target:{tabId:tab.id},func:readChat}),
        new Promise(resolve=>setTimeout(()=>resolve([]),650))
      ]);
      const d = result[0]?.result;
      if (d && d.url === tab.url) return {excerpt:short(d.excerpt,140), working:d.working===true};
    } catch {}
    return {};
  }
  async function scan() {
    const [wins, prefs, enabled] = await Promise.all([
      api.windows.getAll({populate:true,windowTypes:["normal","popup"]}),
      api.storage.local.get(["name","profile"]), api.permissions.contains(grants)
    ]);
    if (!prefs.profile) {
      prefs.profile=crypto.randomUUID();
      await api.storage.local.set({profile:prefs.profile});
    }
    const live = new Set(), jobs=[];
    const windows = wins.filter(w=>!w.incognito && w.id>=0).map(w=>{
      const tabs = (w.tabs||[]).filter(t=>!t.incognito && t.id>=0).map(t=>{
        live.add(t.id);
        const prior = addresses.get(t.id);
        if (!prior || prior.url!==t.url || prior.window!==w.id)
          addresses.set(t.id,{url:t.url,window:w.id,revision:++revision});
        const {host,detail,chat}=describe(t.url);
        const tab={id:t.id, revision:addresses.get(t.id).revision, title:short(t.title,180)||"Untitled tab",
          host,detail,active:!!t.active, loading:t.status==="loading", discarded:!!t.discarded};
        if (enabled && chat && !t.discarded && !tab.loading)
          jobs.push(async()=>Object.assign(tab,await context(t)));
        return tab;
      });
      return {id:w.id, focused:!!w.focused, minimized:w.state==="minimized",tabs};
    });
    for (const id of addresses.keys()) if (!live.has(id)) addresses.delete(id);
    // Keep scans bounded even with frozen renderers.
    await Promise.all(jobs.slice(0,32).map(job=>job()));
    return {name:short(prefs.name,28)||"Profile",profile:prefs.profile.slice(0,6),enabled,windows};
  }
  // Retain the requested revision through every await. A refresh must never
  // turn the newly observed URL into proof of the original request.
  function expected(m,connected){
    if(!connected() || (m.expires!=null && Date.now()>=m.expires))throw Error("Request expired");
    if(!Number.isSafeInteger(m.window)||m.window<0)throw Error("Window unavailable");
    if(m.tab==null)return null;
    const seen=addresses.get(m.tab);
    if(!seen || seen.window!==m.window || seen.revision!==m.revision)
      throw Error("Target changed");
    return seen;
  }
  function checkTab(t,m,connected){
    const seen=expected(m,connected);
    if(!seen || !t || t.id!==m.tab || t.windowId!==m.window || t.incognito ||
       t.url!==seen.url || (t.pendingUrl && t.pendingUrl!==seen.url))throw Error("Target changed");
  }
  async function inspect(m,connected){
    expected(m,connected);
    const win=await api.windows.get(m.window,{populate:true});
    expected(m,connected);
    if(win.id!==m.window || win.incognito ||
       (win.type && !["normal","popup"].includes(win.type)))throw Error("Window unavailable");
    if(m.tab!=null){
      const tab=win.tabs?.find(t=>t.id===m.tab);
      checkTab(tab,m,connected);
      if(!tab.active)throw Error("Selection changed");
    }
    return win;
  }
  async function prepare(m,connected=()=>true){
    expected(m,connected);
    const win=await api.windows.get(m.window);
    expected(m,connected);
    if(win.incognito || win.id!==m.window ||
       (win.type && !["normal","popup"].includes(win.type)))throw Error("Window unavailable");
    if(m.tab!=null){
      const t=await api.tabs.get(m.tab);
      checkTab(t,m,connected);
      if(!t.active){
        const changed=await api.tabs.update(m.tab,{active:true});
        checkTab(changed,m,connected);
        if(!changed.active)throw Error("Tab unavailable");
      }
    }
    if(win.state==="minimized"){
      await api.windows.update(m.window,{state:"normal"});
      await inspect(m,connected);
    }
    expected(m,connected);
    await api.windows.update(m.window,{focused:true});
    await inspect(m,connected);
  }
  // Read-only second phase. Do not fight a subsequent manual focus change.
  async function verify(m,connected=()=>true){
    for(let i=0;i<6;i++){
      const w=await inspect(m,connected);
      if(w.focused && w.state!=="minimized")return true;
      if(i<5)await new Promise(r=>setTimeout(r,75));
    }
    return false;
  }
  async function select(m){
    await prepare(m);
    return verify(m);
  }
  function invalidate(tabId,newURL){
    if(newURL===undefined || newURL!==addresses.get(tabId)?.url)addresses.delete(tabId);
  }
  async function capture() {
    const wins=await api.windows.getAll({populate:true,windowTypes:["normal","popup"]});
    const w=wins.find(w=>w.focused && !w.incognito);
    const t=w?.tabs?.find(t=>t.active && !t.incognito);
    if(!t) return null;
    if(t.pendingUrl && t.pendingUrl!==t.url)return {changed:true};
    let seen=addresses.get(t.id);
    if(!seen || seen.window!==w.id || t.url!==seen.url){
      // Capture the ID at keypress even if a new tab beats the debounced scan.
      seen={url:t.url,window:w.id,revision:++revision};
      addresses.set(t.id,seen);
    }
    return {window:w.id,tab:t.id,revision:seen.revision};
  }
  return {scan,select,prepare,verify,invalidate,grants,readChat,capture};
}
if(typeof module!=="undefined") module.exports=makeLink;
