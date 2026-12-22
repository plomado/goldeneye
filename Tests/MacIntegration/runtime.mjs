import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFileSync,renameSync } from 'node:fs';

export { sleep };
export const {GE_RUN_ROOT:root,GE_DEMO_APP:demo,GE_CFT_APP:cft,GE_OUTPUT:out}=process.env;
if (process.platform!=='darwin' || process.env.GITHUB_ACTIONS!=='true' ||
    process.env.GE_RUNNER_ENVIRONMENT!=='github-hosted' || process.env.GITHUB_REF!=='refs/heads/main' ||
    process.env.GITHUB_REPOSITORY!=='plomado/goldeneye' || !/^\/tmp\/ge-mac\.[\w]+$/.test(root||'') ||
    demo!==root+'/GoldenEye.app' || out!==process.env.RUNNER_TEMP+'/ge-integration') process.exit(64);

class Outcome extends Error {
  constructor(status,message){super(message);this.status=status;}
}
export function check(ok,reason){if(!ok)throw new Outcome('FAIL',reason);}
export function unsupported(reason){throw new Outcome('UNSUPPORTED',reason);}
export function unknown(reason){throw new Outcome('UNVERIFIED',reason);}
export async function until(read,ready,reason,ms=4000){
  const end=performance.now()+ms;
  do {
    const sample=await read();
    if(ready(sample))return sample;
    await sleep(85);
  } while(performance.now()<end);
  throw new Outcome('FAIL',reason);
}
export const children=new Set();
export function launch(path,args=[],stdio=['pipe','pipe','ignore']){
  // No Actions token, runner secrets or inherited user configuration in child environments.
  const child=spawn(path,args,{cwd:root,stdio,env:{
    HOME:root+'/home',PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:root+'/',
    LANG:'en_US.UTF-8',GITHUB_ACTIONS:'true',GE_RUNNER_ENVIRONMENT:'github-hosted',
    GE_DEMO_APP:demo,GE_CFT_APP:cft
  }});
  children.add(child);
  child.once('exit',()=>children.delete(child));
  child.once('error',()=>{children.delete(child);});
  return child;
}
export async function stop(child){
  if(!child || !children.has(child))return;
  const done=new Promise(resolve=>child.once('exit',resolve));
  child.kill('SIGTERM');
  await Promise.race([done,sleep(700)]);
  if(children.has(child)){
    child.kill('SIGKILL');
    await Promise.race([done,sleep(500)]);
  }
}
export function peer(role){
  const child=launch(root+'/'+role+'.app/Contents/MacOS/'+role);
  const lines=createInterface({input:child.stdout});
  let pending=null, dead=false;
  const abort=()=>{
    dead=true;
    pending?.reject(new Outcome('FAIL',role+' fixture stopped or exceeded its deadline'));
  };
  child.on('exit',abort); child.on('error',abort); child.stdin.on('error',abort);
  lines.on('line',line=>{
    try {
      const value=JSON.parse(line);
      if(value.error)pending?.reject(new Outcome('FAIL',role+' rejected operation'));
      else pending?.resolve(value);
    } catch {abort();}
  });
  const ask=async (cmd,args={})=>{
    check(!dead&&!pending,role+' unavailable or overlapping operation');
    let timer;
    try {
      return await new Promise((resolve,reject)=>{
        pending={resolve,reject};timer=setTimeout(abort,12000);
        child.stdin.write(JSON.stringify({cmd,...args})+'\n');
      });
    }finally{clearTimeout(timer);pending=null;}
  };
  return {child,pid:child.pid,ask};
}
const rows=[];
export const context={revision:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,
  attempt:process.env.GITHUB_RUN_ATTEMPT,node:process.version,arch:process.arch};
function write(name,body){
  writeFileSync(out+'/'+name+'.part',body);
  renameSync(out+'/'+name+'.part',out+'/'+name);
}
export function report(complete=false){
  const failed=rows.some(r=>r.status==='FAIL'||(r.required&&r.status!=='PASS'));
  const status=!complete?'INCOMPLETE':failed?'FAILED':rows.some(r=>r.status!=='PASS')?'PARTIAL':'PASSED';
  write('results.json',JSON.stringify({complete,status,context,rows},null,2)+'\n');
  write('summary.md',['## Hosted Mac integration · '+status,'',
    'Required rows block publication unless they pass. Any observed failure blocks. Optional gaps remain visible.',
    '','| Case | Required | Result | Observation |','|---|---|---|---|',
    ...rows.map(r=>'| '+[r.name,r.required?'yes':'no',r.status,r.detail].join(' | ')+' |'),
    '','The probe links production source. The unchanged packaged app runs in demo mode only. Browser results apply to Chrome for Testing.',''].join('\n'));
  return failed;
}
export async function scenario(name,required,attempt){
  const start=performance.now();
  let status='PASS',detail;
  try {detail=await attempt();check(typeof detail==='string'&&detail.length>0,'missing observation');}
  catch(error){
    status=error instanceof Outcome?error.status:'FAIL';
    // Keep arbitrary process diagnostics, desktop data, URLs and browser output out of public artifacts.
    detail=error instanceof Outcome?error.message:'unexpected harness error ('+error.constructor.name+')';
  }
  rows.push({name,required,status,detail,elapsedMs:Math.round(performance.now()-start)});
  console.log(name,status,detail);
  report();
  return status==='PASS';
}
export function timings(samples){
  const sorted=[...samples].sort((a,b)=>a-b);
  const q=p=>Math.round(sorted[Math.ceil(sorted.length*p)-1]);
  return sorted.length+' transitions, median '+q(.5)+' ms, p95 '+q(.95)+' ms including independent observation';
}
