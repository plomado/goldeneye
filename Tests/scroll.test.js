"use strict";
const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),vm=require("node:vm");
const {metrics}=require("../Rail/scroll");
const cards=Array.from({length:240},(_,index)=>({offsetHeight:90,offsetTop:index*100,dataset:{id:"row"+index}}));
test("240 cards report partial rows, first and last positions and the bottom stop",()=>{
  const start=metrics(cards,0,220,24000,220);
  assert.equal(start.range,"1–3 of 240");assert(start.below);assert.equal(start.position,0);
  const mid=metrics(cards,520,220,24000,220);
  assert.equal(mid.range,"6–8 of 240");assert(mid.below);
  const end=metrics(cards,23780,220,24000,220);
  assert.equal(end.range,"238–240 of 240");assert(!end.below);assert.equal(end.position+end.size,220);
  assert.equal(metrics(cards,90,110,24000,110).range,"2 of 240");
  assert(!metrics(cards.slice(0,1),0,200,200,200).below);
});
test("variable-height range matches direct intersection across all positions",()=>{
  let y=12;
  const items=Array.from({length:80},(_,index)=>{
    const item={offsetHeight:42+index*39%131,offsetTop:y};y+=item.offsetHeight+9;return item;
  });
  for(let top=0;top<y-415;top+=13){
    const included=items.map((item,i)=>item.offsetTop<top+415 && item.offsetTop+item.offsetHeight>top?i+1:0).filter(Boolean);
    assert.equal(metrics(items,top,415,y,415).range,included[0]+"–"+included.at(-1)+" of 80");
  }
});
test("meter supports page down, scroll, drag to bottom, return to top and no overflow",()=>{
  class E{
    children=[];classList={add(){}};style={};offsetHeight=40;scrollTop=0;
    append(...c){this.children.push(...c);}setAttribute(){}setPointerCapture(){}
    getBoundingClientRect(){return {top:0};}
    addEventListener(event,func){this.update=func;}removeEventListener(){}
  }
  let queued;
  const env={module:{exports:{}},document:{createElement:()=>new E()},
    ResizeObserver:class {observe(){}disconnect(){}},
    requestAnimationFrame:f=>{queued=f;return 1;},cancelAnimationFrame(){}};
  vm.runInNewContext(fs.readFileSync(__dirname+"/../Rail/scroll.js","utf8"),env);
  const frame=new E(),area=new E();area.children=cards;area.clientHeight=300;area.scrollHeight=24000;
  const controller=env.module.exports.bind(frame,area);queued();
  const [track,bar]=frame.children,[range,more]=bar.children;
  assert(!track.hidden);assert.match(more.textContent,/More below/);assert.equal(range.textContent,"1–3 of 240");
  more.onclick();assert.equal(area.scrollTop,268);area.update();queued();assert.equal(range.textContent,"3–6 of 240");
  track.onpointerdown({button:0,clientY:8,preventDefault(){}});track.onpointermove({clientY:300});
  area.update();queued();assert.equal(range.textContent,"238–240 of 240");assert.match(more.textContent,/Back to top/);
  more.onclick();assert.equal(area.scrollTop,0);
  area.children=cards.slice(0,1);area.scrollHeight=300;controller.refresh();queued();assert(track.hidden && bar.hidden);
  controller.destroy();
});
test("all card borders are continuous, selected twice as thick with contrast in all states",()=>{
  const css=fs.readFileSync(__dirname+"/../Rail/rail.css","utf8");
  assert(css.includes(".row,.app{border:2px solid var(--card-edge)}"));
  assert(css.includes(".row.picked,.app.picked{border:4px solid var(--gold)}"));
  assert(css.includes(".picked .selectedBadge{display:inline-flex"));
  const light=h=>h.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
     .reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);
  for(const property of ["gold","live-edge","card-edge"]){
    const edge=css.match(new RegExp("--"+property+":#([0-9a-f]{6})"))[1];
    for(const fill of ["121a25","0d141e","111925","1b2736","183338","203745","32455a","466079"]){
      assert(css.includes("#"+fill));assert((light(edge)+.05)/(light(fill)+.05)>=3,edge+" / "+fill);
    }
  }
});
