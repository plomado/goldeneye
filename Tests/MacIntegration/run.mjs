import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { children,launch,stop,peer,demo,cft,sleep,context,check,scenario,until,report,unsupported,unknown,timings } from './runtime.mjs';
import { browserSuite } from './chrome.mjs';

const mode=process.argv[2];
const wants=(...cases)=>mode==='all'||cases.includes(mode);
const stopAll=()=>Promise.all([...children].map(stop));
let ending=false;
async function abort(){
  if(ending)return;
  ending=true;
  report(false);
  await stopAll();
  process.exit(1);
}
process.once('SIGTERM',abort);
process.once('SIGINT',abort);
const deadline=setTimeout(abort,230000);
deadline.unref();
const probe=peer('Probe');
let caps,notes,editor,targets,rail;
const state=p=>p.ask('state');
const front=()=>probe.ask('front');
const panel=()=>probe.ask('panel',{pid:rail.pid});
const scan=async()=>(await probe.ask('scan',{pids:[notes.pid,editor.pid]})).apps;
const entry=(p,rows=targets)=>rows.find(x=>x.pid===p.pid);
const active=(s,p)=>s.active&&s.front===p.pid;
const fixtureFront=async(p,index=0)=>{
  await p.ask('front',{index});
  await until(()=>state(p),s=>active(s,p)&&s.key===index,'could not arrange initial fixture focus');
  await sleep(130);
  check((await front()).pid===p.pid&&active(await state(p),p),'fixture setup focus changed');
};
const select=id=>probe.ask('select',{id});
async function observeSelection(p,id,index){
  const start=performance.now();
  const reply=await select(id);
  check(reply.ok,'switcher refused target '+(index??'app')+': '+reply.reason);
  check(reply.front===p.pid,'switcher confirmed wrong foreground PID');
  // The destination processes activation callbacks on its own event loop.
  // Never retry the action. The OS foreground owner must stay correct, even
  // while waiting for that independent event loop to see the notification.
  await until(async()=>{
    const s=await state(p);
    check((await front()).pid===p.pid,'foreground PID changed after receipt');
    return s;
  },s=>active(s,p),'fixture activation notification did not converge',550);
  for(let n=0;n<2;n++){
    if(n)await sleep(95);
    const s=await state(p);
    check(active(s,p)&&(await front()).pid===p.pid,'fixture did not retain activation');
    if(index!==undefined)check(s.key===index&&s.main===index&&!s.mini[index],
        'confirmed window disagrees with fixture key, main or minimized state');
  }
  return performance.now()-start;
}

async function apps(){
  const ready=await scenario('AppKit · fixture ownership',true,async()=>{
    notes=peer('Notes');editor=peer('Editor');
    await fixtureFront(notes);
    targets=await until(scan,rows=>rows.length===2&&entry(notes,rows)&&entry(editor,rows),
      'production inventory did not discover both fixture PIDs');
    return 'Two separate regular app processes discovered by PID';
  });
  if(!ready)return false;
  if(wants('applications'))await scenario('AppKit · foreground switching',true,async()=>{
    const samples=[];
    for(let i=0;i<20;i++){
      const dest=i%2?notes:editor;
      check((await front()).pid!==dest.pid,'test would be a no-op');
      samples.push(await observeSelection(dest,entry(dest).id));
    }
    return timings(samples);
  });
  if(wants('windows')){
    await scenario('AX · permission boundary',true,async()=>{
      if(caps.ax)return 'Probe already trusted. Denial case unavailable on this runner';
      check(targets.every(t=>!t.windows.length),'unexpected window inventory without Accessibility');
      return 'Untrusted probe exposed apps only';
    });
    let ids;
    const renamed=await scenario('AX · duplicate titles and window switching',false,async()=>{
      if(!caps.ax)unsupported('Probe lacks Accessibility. No permission request made');
      await fixtureFront(editor);
      const fresh=await until(scan,rows=>entry(editor,rows)?.windows.length===3,'fixture AX windows missing');
      ids=[0,1,2].map(i=>entry(editor,fresh).windows.find(w=>w.title==='Editor-'+i)?.id);
      check(ids.every(Boolean)&&new Set(ids).size===3,'distinct AX identifiers missing');
      for(const index of [1,2])await editor.ask('rename',{index});
      await until(()=>state(editor),s=>s.renamed[1]&&s.renamed[2],'fixture itself did not rename both windows');
      await until(scan,rows=>ids.slice(1).every(id=>entry(editor,rows)?.windows.some(w=>
        w.id===id&&w.title==='Untitled')),'rename alone lost AX identity');
      await fixtureFront(notes);
      const samples=[];
      for(let i=0;i<20;i++){
        const index=i%2?1:2;
        samples.push(await observeSelection(editor,ids[index],index));
      }
      return timings(samples);
    });
    await scenario('AX · minimized window restoration',false,async()=>{
      if(!caps.ax)unsupported('no pre-existing Accessibility access');
      if(!renamed)unknown('no established duplicate-title pair');
      // Do not rescan while the Dock is animating a window out of the AX list.
      await fixtureFront(editor,2);
      await editor.ask('minimize',{index:2});
      await until(()=>state(editor),s=>s.mini[2]&&!s.mini[1],'fixture itself did not minimize window 2');
      await sleep(700);
      const snapshot=entry(editor,await scan())?.windows||[];
      for(const [i,id] of ids.entries()){
        const w=snapshot.find(w=>w.id===id);
        check(w,'AX identity missing after minimize at index '+i+' (count '+snapshot.length+')');
        if(i!==0)check(w.title==='Untitled','AX title changed during minimize at index '+i);
        check(w.minimized===(i===2),'AX minimized flag disagrees at index '+i);
      }
      await fixtureFront(notes);
      const elapsed=await observeSelection(editor,ids[2],2);
      return 'Verified exact restored window from another app in '+Math.round(elapsed)+' ms';
    });
    await scenario('AX · closed window rejection',false,async()=>{
      if(!caps.ax)unsupported('no pre-existing Accessibility access');
      if(!renamed)unknown('no established duplicate-title pair');
      await fixtureFront(editor,1);
      check(entry(editor,await scan())?.windows.some(w=>w.id===ids[2]),'target missing before fixture close');
      await editor.ask('close',{index:2});
      await fixtureFront(notes);
      // Keep the old registry. This must revalidate membership before activation.
      const stale=await select(ids[2]);
      await sleep(180);
      check(!stale.ok&&active(await state(notes),notes),'closed window substituted or confirmed');
      return 'Closed target rejected while a same-title sibling remained open';
    });
  }
  return true;
}

async function openDemo(){
  if(caps.demoPresent)unsupported('existing GoldenEye process');
  if(caps.displays!==1)unsupported('requires one isolated runner display');
  rail=launch(demo+'/Contents/MacOS/GoldenEye',['--demo'],['ignore','ignore','ignore']);
  await until(panel,r=>r.found&&r.width===52&&r.height===56&&r.anchored,'packaged demo eye not at usable right edge',8000);
  await sleep(600);
  return 'Unmodified DMG copy in --demo, on-screen window metadata only';
}
async function visual(label,available){
  const clicked=await scenario(label+' · eye to rail',false,async()=>{
    if(!available)unknown('demo or full-screen context unavailable');
    if(!caps.post)unsupported('no pre-existing event posting access');
    if(!(await probe.ask('eye',{pid:rail.pid})).sent)unknown('eye is occluded or hit could not be attributed safely');
    await until(panel,r=>r.width===64&&r.railHeight&&r.anchored,'eye click did not open a 64-point rail');
    return 'Single pointer down/up on topmost demo eye enlarged its actual window';
  });
  await scenario(label+' · rail label OCR',false,async()=>{
    if(!caps.capture)unsupported('no pre-existing Screen Recording access');
    if(!clicked)unknown('rail was not opened by an observed click');
    await sleep(300);
    const reading=await probe.ask('ocr',{pid:rail.pid});
    if(!reading.available)unknown('window capture or Vision unavailable');
    const count=['search','recents','watch','guide'].filter(word=>reading.matched.includes(word)).length;
    if(count<3)unknown('fewer than three of four expected rail labels recognized');
    return count+'/4 labels in a window-only OCR sample. No image retained';
  });
  return clicked;
}
async function desktopCases(){
  // Application activation does not specify a window. Leave only one window per
  // app so a second, non-full-screen Notes window cannot satisfy activation.
  const separate=await scenario('Spaces · fixture ownership',false,async()=>{
    for(const p of [editor,notes]){
      await p.ask('single');
      await fixtureFront(p);
    }
    if(caps.ax)await until(scan,rows=>[notes,editor].every(p=>entry(p,rows)?.windows.length===1),
      'Space fixtures must each own exactly one AX window');
    return 'One window per destination process';
  });
  await fixtureFront(notes);
  const demoReady=await scenario('Packaged demo · geometry',false,openDemo);
  if(wants('fullscreen','spaces')){
    const initial=await front();
    let full=false, distinct=false;
    try{
      full=await scenario('AppKit · native full-screen transition',false,async()=>{
        await fixtureFront(notes);
        await notes.ask('fullscreen');
        const end=performance.now()+9000;
        let current;
        do{
          current=await state(notes);
          if(current.entered>0&&current.full&&current.onSpace&&current.visible&&active(current,notes))
            return 'Fixture NSWindow entered native full screen and became visible';
          await sleep(130);
        }while(performance.now()<end);
        if(!current.entered&&!current.full)unknown('runner did not demonstrate a native full-screen transition');
        check(false,'native full screen entered but did not stabilize');
      });
      await scenario('Packaged demo · full-screen presence',false,async()=>{
        if(!full||!demoReady)unknown('no simultaneous full-screen fixture and demo');
        await until(panel,r=>r.found&&r.anchored&&r.width===52,'demo eye absent over native full screen');
        check((await state(notes)).full,'fixture left full screen');
        return 'On-screen window list and edge position only. Clickability measured separately';
      });
      if(wants('spaces'))await scenario('Spaces · desktop to native full screen and back',false,async()=>{
        if(!separate)unknown('ambiguous window ownership');
        if(!full)unknown('no full-screen fixture');
        await sleep(600);
        const elsewhere=await state(editor);
        if((await front()).spaces<=initial.spaces || elsewhere.onSpace)
          unsupported('no observed distinct Space with an off-Space editor');
        distinct=true;
        for(const [destination,other] of [[editor,notes],[notes,editor]]){
          const count=(await front()).spaces;
          const result=await select(entry(destination).id);
          const end=performance.now()+8000;
          let reached=false;
          do{
            const s=await state(destination);
            if(active(s,destination)&&s.onSpace&&s.visible&&!(await state(other)).onSpace&&
               (await front()).spaces>count){reached=true;break;}
            await sleep(110);
          }while(performance.now()<end);
          const direction=destination===editor?'to desktop':'to full screen';
          check(result.ok&&result.front===destination.pid,'no verified foreground activation '+direction);
          if(!reached){
            const final=await state(destination);
            check(false,'Space switch '+direction+' incomplete (active '+active(final,destination)+
              ', onSpace '+final.onSpace+', visible '+final.visible+', otherSpace '+(await state(other)).onSpace+
              ', notifications '+((await front()).spaces-count)+')');
          }
          check((await state(notes)).full,'full-screen Space was lost during switching');
          if(demoReady)check((await panel()).anchored,'demo eye lost during Space switch');
        }
        return 'Two app switches between desktop and full-screen Space with notifications and per-window state';
      });
      if(full&&demoReady&&wants('fullscreen')){
        const s=await state(notes);
        const clicked=await visual('Full screen',active(s,notes)&&s.onSpace&&s.full);
        if(clicked)await scenario('Full screen · typing focus',false,async()=>{
          const current=await state(notes);
          check(current.full&&active(current,notes)&&current.key===0,'rail click stole fixture focus');
          return 'Fixture remained key after opening the rail';
        });
      }
    }finally{
      await scenario('AppKit · full-screen exit',false,async()=>{
        const current=await state(notes);
        if(!current.full)unknown('no full-screen fixture to exit');
        if(!current.onSpace&&distinct)await fixtureFront(notes);
        await notes.ask('fullscreen');
        await until(()=>state(notes),s=>!s.full&&s.exited>0,'native full screen did not exit',9000);
        return 'Fixture exit notification observed';
      });
    }
  }
  if(wants('visual')){
    await fixtureFront(notes);
    if(rail)await stop(rail);
    const fresh=await scenario('Desktop · closed demo',false,openDemo);
    const clicked=await visual('Desktop',fresh);
    const explored=await scenario('Desktop · OCR-directed branch click',false,async()=>{
      if(!caps.capture||!caps.post)unsupported('requires both capture and event posting');
      if(!clicked)unknown('rail unavailable');
      const result=await probe.ask('ocr',{pid:rail.pid,openChrome:true});
      if(!result.sent)unknown(result.chrome?'label found but pointer ownership unconfirmed':'Chrome label not recognized');
      await until(panel,r=>r.anchored&&r.width>64,'OCR-directed click did not expand the rail');
      return 'Vision identified the Chrome label on the demo rail and a single pointer click expanded it';
    });
    await scenario('Desktop · nested demo card labels',false,async()=>{
      if(!explored)unknown('no OCR-directed branch expansion');
      await sleep(350);
      const result=await probe.ask('ocr',{pid:rail.pid});
      const expected=['t21','t22','active','selected'];
      const missing=expected.filter(label=>!result.matched?.includes(label));
      if(missing.length)unknown('Vision could not confirm '+missing.join(', '));
      return 'Both distinct chat identifiers and Active and Selected labels recognized';
    });
    await scenario('Desktop · summon shortcut',false,async()=>{
      if(!caps.post)unsupported('no pre-existing event posting access');
      if(!fresh)unknown('no verified demo');
      await stop(rail);
      await fixtureFront(notes);
      await openDemo();
      if(!(await probe.ask('summon',{pid:rail.pid,origin:notes.pid})).sent)
        unknown('controlled input destination could not be guaranteed');
      await until(panel,r=>r.width>64&&r.anchored,'Control-Option-Command-G did not expand the rail');
      if(!caps.capture)unknown('shortcut expanded closed eye, search label unverified without capture');
      await sleep(350);
      const result=await probe.ask('ocr',{pid:rail.pid});
      if(!result.matched?.includes('quick switch'))unknown('shortcut expanded demo, Quick switch not recognized');
      return 'Synthetic shortcut event expanded closed demo and Quick switch was recognized';
    });
  }
  if(rail)await stop(rail);
}
async function main(){
  context.mode=mode;
  context.os=execFileSync('/usr/bin/sw_vers',['-productVersion'],{encoding:'utf8'}).trim();
  context.cftPresent=existsSync(cft+'/Contents/MacOS/Google Chrome for Testing');
  context.image=process.env.ImageVersion;
  check(['all','applications','preflight','chrome','windows','visual','fullscreen','spaces'].includes(mode),'missing test mode');
  const ok=await scenario('Preflight · hosted GUI',true,async()=>{
    caps=await probe.ask('capabilities');
    context.capabilities=caps;
    if(!caps.gui||!caps.displays)unsupported('no graphical login or visible display');
    if(caps.chromePresent||caps.demoPresent)unsupported('another Chrome or GoldenEye instance already exists');
    return 'Displays '+caps.displays+', probe AX '+caps.ax+', event posting '+caps.post+', screen capture '+caps.capture;
  });
  if(ok&&mode!=='preflight'&&await apps()){
    if(wants('visual','fullscreen','spaces'))await desktopCases();
    if(wants('chrome'))await browserSuite(probe,()=>fixtureFront(notes));
  }
  for(const [name,detail] of [
    ['Production live routing','No production live session, Chrome Stable resolver or production Accessibility grant tested'],
    ['Separate desktop Spaces','No creation of desktop Spaces or change to Mission Control preferences'],
    ['Physical monitors','No physical multi-monitor setup on hosted VM'],
    ['Skydive','No on-screen agent or VoiceOver session'],
    ['Profiles','No multi-profile, personal, incognito or ChatGPT access'],
    ['Distribution','Gatekeeper, notarization and launch on customer hardware excluded']
  ])await scenario(name,false,()=>unknown(detail));
}
try{await main();}
catch{await scenario('Harness execution',true,()=>check(false,'harness stopped before all scenarios finished'));}
finally{
  await stopAll();
  if(children.size)await scenario('Cleanup',true,()=>check(false,'child exit not observed'));
  process.exitCode=report(true)?1:0;
}
