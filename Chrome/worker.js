importScripts("link.js");
let port, timer, busy=false, queued=false, ready=false;
const link=makeLink(chrome);
async function scan() {
  if (!ready) return;
  if (busy) {queued=true;return;}
  busy=true;
  const current=port;
  try {
    const result=await link.scan();
    if (port===current) port.postMessage({type:"snapshot",protocol:2,...result});
  } catch {
    if (port && port===current) port.postMessage({type:"unavailable"});
  } finally {
    busy=false;
    if(queued) {queued=false; changed();}
  }
}
function changed(){
  if(!ready || timer) return;
  timer=setTimeout(()=>{timer=null;scan();},250);
}
function connect(){
  if(port) return;
  const channel=chrome.runtime.connectNative("local.goldeneye.link");
  let operation=null;
  port=channel;
  channel.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError;
    if(port===channel) {ready=false;port=null;setTimeout(connect,5000);}
  });
  channel.onMessage.addListener(async m=>{
    if(port!==channel) return;
    if(m.type==="refresh"){ready=true;scan();return;}
    if(m.type==="cancel" && operation?.request===m.request){operation=null;return;}
    if(m.type==="capture"){
      let target=null;
      try {target=await link.capture();}catch{}
      if(port===channel)port.postMessage({type:"capture",request:m.request,target});
      return;
    }
    if(!ready || !["prepare","verify"].includes(m.type) || typeof m.request!=="string" ||
       !Number.isFinite(m.expires))return;
    const reply=(type,ok,reason="")=>{
      if(port===channel)channel.postMessage({type,ok,reason,request:m.request,
        window:m.window,tab:m.tab,revision:m.revision});
    };
    if(m.type==="prepare"){
      if(operation && operation.expires>Date.now()){
        reply("result",false,"Switch in progress");return;
      }
      operation=m;
      try{
        await link.prepare(m,()=>port===channel && operation===m);
        if(operation===m)reply("prepared",true);
      }catch{
        if(operation===m)operation=null;
        reply("result",false,"Target closed, moved, changed or refused focus");
        changed();
      }
      return;
    }
    const original=operation;
    if(!original || ["request","window","tab","revision","expires"].some(k=>m[k]!==original[k])){
      reply("result",false,"No matching switch");return;
    }
    let ok=false;
    try{ok=await link.verify(original,()=>port===channel && operation===original);}catch{}
    if(operation===original)operation=null;
    reply("result",ok,ok?"":"Target changed or focus not confirmed");
    changed();
  });
}
for (const ev of [chrome.tabs.onActivated, chrome.tabs.onUpdated, chrome.tabs.onAttached,
  chrome.tabs.onDetached,chrome.tabs.onRemoved,chrome.tabs.onMoved,chrome.tabs.onCreated,
  chrome.windows.onFocusChanged,chrome.storage.onChanged,chrome.permissions.onAdded,
  chrome.permissions.onRemoved]) ev.addListener(changed);
chrome.alarms.onAlarm.addListener(connect);
chrome.tabs.onDetached.addListener(id=>link.invalidate(id));
chrome.tabs.onRemoved.addListener(id=>link.invalidate(id));
chrome.tabs.onUpdated.addListener((id,info)=>{if(info.url)link.invalidate(id,info.url);});
chrome.tabs.onReplaced.addListener((added,removed)=>{link.invalidate(removed);changed();});
chrome.runtime.onInstalled.addListener(()=>chrome.alarms.create("link",{periodInMinutes:1}));
chrome.runtime.onStartup.addListener(()=>chrome.alarms.create("link",{periodInMinutes:1}));
connect();
