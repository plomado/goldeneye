import { createServer } from 'node:http';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { root,cft,demo,launch,stop,until,sleep,context,check,scenario,unsupported,unknown,timings } from './runtime.mjs';

// Chromium's null-delimited debugging pipe. Only the browser started here has these FDs.
function pipe(child,event){
  let sequence=0, buffer='', closed=false;
  const jobs=new Map();
  const close=()=>{closed=true; for(const job of jobs.values())job.reject(new Error('pipe')); jobs.clear();};
  child.on('exit',close); child.on('error',close);
  child.stdio[3].on('error',close);child.stdio[4].on('error',close);
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data',chunk=>{
    buffer+=chunk;
    for(let n;(n=buffer.indexOf('\0'))>=0;){
      const data=buffer.slice(0,n);buffer=buffer.slice(n+1);
      if(!data)continue;
      let msg;
      try {msg=JSON.parse(data);}catch{close();return;}
      if(msg.method)event(msg);
      const job=jobs.get(msg.id);
      if(job){
        jobs.delete(msg.id);
        if(msg.error)job.reject(new Error('CDP'));else job.resolve(msg.result);
      }
    }
  });
  return async(method,params={},sessionId)=>{
    check(!closed,'browser pipe closed');
    const id=++sequence;
    let timer;
    try{
      return await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(new Error('CDP timeout')),25000);
        jobs.set(id,{resolve,reject});
        child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
      });
    }catch(error){
      check(false,method+' failed at '+(context.browserStage||'startup')+
        (error.message==='CDP timeout'?' (timed out)':closed?' (pipe closed)':' (protocol error)'));
    }finally{jobs.delete(id);clearTimeout(timer);}
  };
}

export async function browserSuite(probe,origin){
  const data=root+'/browser';
  const exe=cft+'/Contents/MacOS/Google Chrome for Testing';
  const ext=readFileSync(root+'/extension-id','utf8').trim();
  const server=createServer((req,res)=>{
    const key=/^\/ge\/([abc][0-2]|changed)$/.exec(req.url)?.[1];
    if(!key){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
    res.end('<!doctype html><title>Dashboard</title><body data-ge="'+key+'">Fixture '+key+'</body>');
  });
  let child,call,base,worker;
  const pages=new Map(), targets=new Map();
  let creations=0,destructions=0;
  const attach=async targetId=>(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  async function evaluate(session,expression){
    const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},session);
    check(!r.exceptionDetails,'browser fixture evaluation failed at '+context.browserStage);
    return r.result.value;
  }
  // Fixture setup never calls GoldenEye's select/verify methods. In addition to CDP
  // document observations, sample the browser tab strip directly for occluded windows.
  const mutate=expression=>evaluate(worker,'(async()=>{'+expression+'})()');
  function stage(label){ context.browserStage=label;console.log('CfT stage',label); }
  const tabStrip=()=>evaluate(worker,
    'chrome.tabs.query({}).then(ts=>ts.map(t=>[t.windowId,t.id,t.index,t.active]).sort((a,b)=>a[1]-b[1]))');
  const listing=async()=>(await call('Target.getTargets')).targetInfos;
  async function getRoutes(){
    const {profiles}=await probe.ask('profiles');
    check(profiles.length<=1,'unexpected native profile');
    const p=profiles[0], routes=new Map();
    if(p) for(const w of p.windows)for(const t of w.tabs){
      if(t.host!=='127.0.0.1'||!t.detail.startsWith('ge / ')||t.loading)continue;
      check(t.title==='Dashboard','unexpected fixture title');
      const key=t.detail.slice(5);
      check(!routes.has(key),'duplicate fixture route');
      routes.set(key,{connection:p.connection,window:w.id,tab:t.id,revision:t.revision});
    }
    return routes;
  }
  async function observe(){
    const all=await listing();
    const ids=all.filter(p=>p.type==='page').map(p=>p.targetId).sort();
    const views=await Promise.all([...pages].map(async ([key,p])=>{
      const info=all.find(t=>t.targetId===p.id);
      check(info?.url===base+key,'wrong browser document or replaced target');
      const win=await call('Browser.getWindowForTarget',{targetId:p.id});
      check(win.windowId===p.window,'unexpected browser window reassignment');
      const [marker,focused,visible]=await evaluate(p.session,
        '[document.body?.dataset.ge,document.hasFocus(),document.visibilityState==="visible"]');
      check(marker===key,'document marker differs from expected tab');
      return {key,focused,visible};
    }));
    return {ids,creations,destructions,strip:await tabStrip(),focused:views.filter(x=>x.focused).map(x=>x.key).sort(),
      visible:views.filter(x=>x.visible).map(x=>x.key).sort(),front:(await probe.ask('front')).pid};
  }
  const request=target=>probe.ask('browser',{pid:child.pid,target});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  async function switchTo(key){
    const before=await observe();
    const start=performance.now();
    const result=await request(targets.get(key));
    check(result.ok&&result.front===child.pid,'no verified foreground browser receipt');
    const {window,tab}=targets.get(key);
    const expected=before.strip.map(([w,t,i,a])=>[w,t,i,w===window?t===tab:a]);
    check(expected.some(([w,t])=>w===window&&t===tab),'target missing from browser tab strip');
    for(let i=0;i<2;i++){
      if(i)await sleep(110);
      const after=await observe();
      check(after.front===child.pid&&same(after.focused,[key])&&after.visible.includes(key),
        'false confirmation or unstable document focus');
      check(before.creations===after.creations&&before.destructions===after.destructions&&
        same(before.ids,after.ids)&&same(expected,after.strip),
        'tab inventory or unrelated window selection changed');
    }
    return performance.now()-start;
  }
  async function reject(old){
    const before=await observe();
    const result=await request(old);
    await sleep(150);
    check(!result.ok,'stale destination was confirmed');
    check(same(before,await observe()),'stale destination disturbed other tabs or focus');
  }
  try{
    const ready=await scenario('CfT · extension and native relay',true,async()=>{
      if(!existsSync(exe))unsupported('Chrome for Testing missing from runner');
      check(/^[a-p]{32}$/.test(ext),'invalid extension identifier');
      context.browserBundle=execFileSync('/usr/bin/plutil',['-extract','CFBundleIdentifier','raw','-o','-',cft+'/Contents/Info.plist'],{encoding:'utf8'}).trim();
      check((await probe.ask('listen')).ok,'could not start isolated relay listener');
      mkdirSync(data+'/NativeMessagingHosts',{recursive:true,mode:0o700});
      writeFileSync(data+'/NativeMessagingHosts/local.goldeneye.link.json',JSON.stringify({
        name:'local.goldeneye.link',description:'Disposable GoldenEye fixture',type:'stdio',
        path:demo+'/Contents/Helpers/ChromeLink',allowed_origins:['chrome-extension://'+ext+'/']
      }),{flag:'wx',mode:0o600});
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
      base='http://127.0.0.1:'+server.address().port+'/ge/';
      stage('disposable browser launch');
      child=launch(exe,['--user-data-dir='+data,'--no-first-run','--no-default-browser-check',
        '--enable-automation','--use-mock-keychain',
        '--load-extension='+root+'/Chrome','--remote-debugging-pipe','about:blank'],
        ['ignore','ignore','ignore','pipe','pipe']);
      const tracked=new Set();
      call=pipe(child,msg=>{
        const info=msg.params?.targetInfo;
        if(msg.method==='Target.targetCreated'&&info?.type==='page'){
          tracked.add(info.targetId);creations++;
        }
        if(msg.method==='Target.targetDestroyed'&&tracked.delete(msg.params.targetId))destructions++;
      });
      await call('Target.setDiscoverTargets',{discover:true});
      context.browser=(await call('Browser.getVersion')).product;
      stage('first native snapshot');
      await until(async()=>(await probe.ask('profiles')).profiles.length,n=>n===1,
        'no initial extension-to-helper handshake',18000);
      stage('worker attachment');
      const workerURL='chrome-extension://'+ext+'/worker.js';
      const workers=await until(listing,list=>list.some(t=>t.type==='service_worker'&&t.url===workerURL),
        'bundled extension worker did not load',15000);
      worker=await attach(workers.find(t=>t.type==='service_worker'&&t.url===workerURL).targetId);
      await call('Runtime.enable',{},worker);
      for(const k of ['a','b','c']){
        stage('window '+k);
        const urls=[0,1,2].map(i=>base+k+i);
        await mutate('await chrome.windows.create({focused:true,url:'+JSON.stringify(urls)+'});return true;');
      }
      stage('native route inventory');
      await probe.ask('refresh');
      const routes=await until(getRoutes,m=>m.size===9,'no complete protocol-2 snapshot from packaged helper',18000);
      for(const [k,t] of routes)targets.set(k,t);
      check(new Set([...routes.values()].map(t=>t.window)).size===3,'expected three fixture windows');
      stage('independent page observations');
      const all=await listing();
      for(const key of routes.keys()){
        const id=all.find(t=>t.type==='page'&&t.url===base+key)?.targetId;
        check(id,'no independent CDP target for a native route');
        const win=await call('Browser.getWindowForTarget',{targetId:id});
        pages.set(key,{id,window:win.windowId,session:await attach(id)});
      }
      check(new Set([...pages.values()].map(p=>p.window)).size===3,'CDP saw wrong window count');
      await observe();
      return 'One disposable profile, three real windows and nine identically titled fixture tabs';
    });
    const needed=()=>{if(!ready)unknown('browser setup incomplete');};
    const switched=await scenario('CfT · real tab and window focus',true,async()=>{
      needed();
      stage('20 tab switches');
      await origin();
      await probe.ask('refresh');
      const samples=[];
      for(let i=0;i<20;i++)samples.push(await switchTo('abc'[i%3]+((Math.floor(i/3)+1)%3)));
      return timings(samples);
    });
    await scenario('CfT · reorder and minimize',true,async()=>{
      needed();if(!switched)unknown('focus baseline failed');
      stage('reorder and minimize');
      const t=targets.get('a1');
      check((await tabStrip()).some(([w,id,i])=>w===t.window&&id===t.tab&&i!==0),'reorder would be a no-op');
      await mutate('await chrome.tabs.move('+t.tab+',{index:0});await chrome.windows.update('+t.window+',{state:"minimized"});return true;');
      const inspect=()=>call('Browser.getWindowForTarget',{targetId:pages.get('a1').id});
      await until(inspect,r=>r.bounds.windowState==='minimized','fixture did not minimize');
      check((await tabStrip()).some(([w,id,i])=>w===t.window&&id===t.tab&&i===0),'fixture did not reorder');
      await switchTo('a1');
      check((await inspect()).bounds.windowState!=='minimized','window stayed minimized');
      return 'Existing route retained across reorder and restored from a minimized window';
    });
    await scenario('CfT · same-window full-screen tab switch',false,async()=>{
      needed();if(!switched)unknown('focus baseline failed');
      stage('browser full screen');
      const w=targets.get('a0').window;
      const bounds=async()=>(await call('Browser.getWindowForTarget',{targetId:pages.get('a0').id})).bounds.windowState;
      const set=state=>mutate('await chrome.windows.update('+w+',{state:'+JSON.stringify(state)+'});return true;');
      const settled=async expected=>{
        for(let n=0;n<45;n++){
          if(await bounds()===expected){await sleep(450);if(await bounds()===expected)return true;}
          await sleep(150);
        }
        return false;
      };
      await switchTo('a0');
      try{
        try{await set('fullscreen');}catch{unknown('browser declined full-screen setup');}
        if(!await settled('fullscreen'))unknown('no confirmed browser full-screen state');
        await switchTo('a2');
        check(await bounds()==='fullscreen','tab switch left browser full screen');
        return 'CDP reports full screen before and after a real tab switch. No Space identity inferred';
      }finally{
        if(await bounds()!=='normal'){
          await set('normal');
          check(await settled('normal'),'browser full-screen fixture did not restore');
        }
        await probe.ask('refresh');
      }
    });
    await scenario('CfT · changed, moved and closed targets',true,async()=>{
      needed();if(!switched)unknown('focus baseline failed');
      stage('stale target checks');
      await switchTo('a0');
      const b=targets.get('b1'),c=targets.get('c1'),d=targets.get('b2');
      await mutate('await chrome.tabs.update('+b.tab+',{url:'+JSON.stringify(base+'changed')+'});return true;');
      await until(getRoutes,m=>m.has('changed')&&!m.has('b1'),'navigation revision missing');
      const renamed=pages.get('b1');
      pages.delete('b1');pages.set('changed',renamed);
      await reject(b);
      await mutate('await chrome.tabs.move('+c.tab+',{windowId:'+b.window+',index:-1});return true;');
      await until(getRoutes,m=>m.get('c1')?.window===b.window,'moved route missing');
      const moved=pages.get('c1');
      moved.window=renamed.window;
      moved.session=await attach(moved.id);
      await reject(c);
      await mutate('await chrome.tabs.remove('+d.tab+');return true;');
      await until(getRoutes,m=>m.size===8&&!m.has('b2'),'closed route still listed');
      await until(listing,list=>!list.some(t=>t.targetId===pages.get('b2').id),'closed page remained in observer');
      pages.delete('b2');
      await reject(d);
      return 'All three stale native routes rejected without changing observed focus or tab inventory';
    });
    await scenario('CfT · disconnect',true,async()=>{
      needed();
      stage('disconnect');
      await call('Browser.close').catch(()=>{});
      await until(async()=>childrenExited(child),Boolean,'browser did not exit',6000);
      await until(async()=>(await probe.ask('profiles')).profiles.length,n=>n===0,'native profile remained connected',4500);
      check((await probe.ask('front')).pid!==child.pid,'stale foreground browser');
      return 'Closed test browser and observed removal of the native connection';
    });
  }finally{
    await stop(child);
    if(server.listening){server.close();server.closeAllConnections();}
  }
}
function childrenExited(child){return child.exitCode!==null||child.signalCode!==null;}
