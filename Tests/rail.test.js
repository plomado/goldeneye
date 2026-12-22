"use strict";
// Deliberately small element double for testing the actual event handlers offline.
// No layout engine, pixels, native focus, assistive technology or OS events.
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
function harness(native=false){
  const nodes={},handlers={},calls=[];
  class Element{
    constructor(tag){
      this.tag=tag;this.dataset={};this.attrs={};this.className="";this.children=[];this.scrollTop=0;
      this.value="";this.text="";this.offsetTop=90;
      this.classList={contains:s=>this.className.split(" ").includes(s),toggle:(s,on)=>{this.className=[...this.className.split(" ").filter(x=>x&&x!==s),...(on?[s]:[])].join(" ");}};
    }
    get textContent(){return this.text+this.children.map(c=>c.textContent).join("");}
    set textContent(t){this.text=String(t);this.children=[];}
    getAttribute(key){return this.attrs[key];}
    setAttribute(key,value){this.attrs[key]=value;}
    append(...items){for(let child of items){
      if(child.tag==="fragment"){this.append(...child.children);continue;}
      if(!(child instanceof Element)){const n=new Element("text");n.textContent=child;child=n;}
      child.parent=this;this.children.push(child);
    }}
    replaceChildren(...c){this.children=[];this.append(...c);}
    contains(c){return c===this || this.children.some(k=>k.contains(c));}
    matches(s){
      if(s==="[data-id]")return !!this.dataset.id;
      if(s===".choose:not(:disabled)")return this.classList.contains("choose")&&!this.disabled;
      return s.startsWith(".")?this.classList.contains(s.slice(1)):this.tag===s;
    }
    querySelectorAll(s){return this.children.flatMap(k=>[...(k.matches(s)?[k]:[]),...k.querySelectorAll(s)]);}
    querySelector(s){return this.querySelectorAll(s)[0];}
    closest(s){return this.matches(s)?this:this.parent?.closest(s);}
    click(){if(!this.disabled){this.focus();this.onclick?.();}}
    focus(){document.activeElement=this;}
    showModal(){this.open=true;}close(){this.open=false;}
  }
  const html=fs.readFileSync(__dirname+"/../Rail/index.html","utf8");
  for(const [,tag,attrs] of html.matchAll(/<(\w+)([^>]*)>/g)){
    const id=attrs.match(/id="(.*?)"/)?.[1],n=new Element(tag);
    n.hidden=attrs.includes("hidden");if(id)nodes["#"+id]=n;
    if(["main","body","dialog"].includes(tag))nodes[tag]=n;
  }
  const document={body:nodes.body,activeElement:nodes.body,querySelector:s=>nodes[s],
    createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),
    createDocumentFragment:()=>new Element("fragment"),addEventListener:(n,f)=>handlers[n]=f};
  const c={document,console};
  c.window=c;
  if(native)c.webkit={messageHandlers:{goldeneye:{postMessage:m=>calls.push(m)}}};
  vm.createContext(c);
  for(const name of ["model","demo","watch","scroll","rail"])vm.runInContext(fs.readFileSync(__dirname+"/../Rail/"+name+".js","utf8"),c);
  return {n:s=>nodes["#"+s],key:(key,extra={})=>handlers.keydown({target:document.activeElement,key,preventDefault(){},...extra}),
    c,document,calls,click:(id,j)=>nodes["#"+id].querySelectorAll(".choose")[j].click()};
}
test("eye, app rail, three columns, siblings and direct breadcrumb",()=>{
  const {n,click}=harness();assert(n("deck").hidden);n("eye").click();
  assert.equal(n("apps").children.length,8);
  n("apps").children[0].click();
  assert.equal(n("parents").children[0].querySelectorAll(".choose").length,3);
  assert.equal(n("parents").children[1].querySelectorAll(".choose").length,4);
  assert.equal(n("parents").children.length,2);
  assert.equal(n("count").textContent,"2");assert(n("list").textContent.includes("T22"));
  click("list",1);assert.match(n("notice").textContent,/W12.*T22/);
  n("crumbs").querySelectorAll("button")[1].click();
  assert.equal(n("heading").textContent,"Windows");assert(n("parents").hidden);
  n("fold").click();assert(n("deck").hidden);
});
test("keyboard, long list, rewind, status evidence and the on-screen guide",()=>{
  const {document,n,key,click}=harness();n("eye").click();n("apps").children[0].click();
  click("parents",1);assert.equal(n("list").children.length,240);
  key("End");assert.match(document.activeElement.textContent,/T1239/);
  key("Home");assert.match(document.activeElement.textContent,/T1000/);
  n("list").scrollTop=850;key("ArrowLeft");click("list",1);assert.equal(n("list").scrollTop,850);
  n("help").click();assert.match(n("list").textContent,/Control \+ Option \+ Command \+ W/);
  assert.match(n("list").textContent,/Verified/);
  n("privacy").click();assert.match(n("details").textContent,/Simulation only/);
});
test("watch hotkey is additive and Recents contains the last successful switch first",()=>{
  const {n,key,click}=harness();
  const shortcut={altKey:true,ctrlKey:true,metaKey:true,code:"KeyW"};
  key("w",shortcut);key("w",shortcut);
  assert.equal(n("count").textContent,"1");assert.match(n("notice").textContent,/Already watching tab/);
  n("find").click();n("query").value="pottery";n("query").oninput();
  click("list",0);n("recents").click();assert.match(n("list").children[0].textContent,/T32/);
  assert.equal(n("count").textContent,"2");n("pins").click();
  n("list").querySelector(".rowActions").children[0].click();
  assert.equal(n("count").textContent,"0");
});
test("native bridge mock uses exact route, no false confirmation and stale controls disabled",()=>{
  const {n,c,calls,click}=harness(true);
  assert.equal(calls.at(-1).action,"ready");
  const d=c.example();d.demo=false;d.updated=Date.now();c.GoldenEye.receive(d);
  n("eye").click();n("apps").children[0].click();
  assert.equal(calls.at(-1).depth,2);
  click("list",1);assert.equal(calls.at(-1).target.tab,22);
  c.GoldenEye.result(false,"Refused");assert.equal(n("notice").className,"error");
  n("recents").click();assert.equal(n("count").textContent,"0");
  c.GoldenEye.pin({connection:"a2d401",window:12,tab:22,revision:22});
  d.profiles[0].windows[0].tabs.splice(1,1);c.GoldenEye.receive(d);
  assert(n("list").querySelector(".choose").disabled);assert.match(n("list").textContent,/Unavailable/);
});
test("literal hostile text, missing AX, failed target and empty search feedback",()=>{
  const {c,n}=harness(true),d=c.example();d.demo=false;d.ax=false;d.apps[1].title="<button>untrusted</button>";
  c.GoldenEye.receive(d);n("find").click();
  assert.match(n("warning").textContent,/Accessibility/);
  assert.match(n("list").textContent,/<button>untrusted/);
  n("query").value="zzzzzzz";n("query").oninput();assert.match(n("list").textContent,/No matches/);
  c.GoldenEye.pin({id:"missing"});assert.equal(n("notice").className,"error");
});
test("one rail click restores the last full branch without issuing a switch",()=>{
  const {n,c,calls,click}=harness(true),d=c.example();d.demo=false;d.updated=Date.now();
  c.GoldenEye.receive(d);n("eye").click();n("apps").children[0].click();
  assert.match(n("list").textContent,/T21/);
  click("parents",2);assert.match(n("list").textContent,/T32/);
  n("apps").children[1].click();assert.equal(n("heading").textContent,"Windows");
  n("apps").children[0].click();
  assert.match(n("list").textContent,/T32/);assert.equal(calls.filter(x=>x.action==="select").length,0);
  d.profiles.pop();c.GoldenEye.receive(d);n("apps").children[0].click();
  assert.match(n("list").textContent,/T21/);
});
test("global pottery search from W18 replaces the old breadcrumb and restores it after Clear",()=>{
  const {n,click}=harness();n("eye").click();n("apps").children[0].click();click("parents",1);
  assert.match(n("crumbs").textContent,/W18/);n("list").scrollTop=1175;
  n("query").value="pottery";n("query").oninput();
  assert.match(n("crumbs").textContent,/All apps.*Search results/);
  assert.doesNotMatch(n("crumbs").textContent+n("warning").textContent,/W18/);
  assert(!n("parents").hidden);assert.match(n("parents").textContent,/Browse .*W18/);
  const route="Google Chrome › Personal · 6b8dec · W31 › chatgpt.com › T32";
  assert.equal(n("list").querySelector(".route").textContent,route);
  click("list",0);assert.match(n("notice").textContent,/W31.*T32/);
  n("crumbs").querySelector(".clearQuery").click();
  assert.match(n("crumbs").textContent,/W18/);assert.equal(n("list").scrollTop,1175);
  n("recents").click();assert.equal(n("list").querySelector(".route").textContent,route);
  n("list").querySelector(".rowActions").children[0].click();n("pins").click();
  assert.equal(n("list").querySelector(".route").textContent,route);
});
test("keyboard selection is independent of Active and Working",()=>{
  const {n,key,click}=harness();n("eye").click();n("apps").children[0].click();
  const cards=n("list").children;
  assert(cards[0].classList.contains("picked"));
  assert.equal(cards[0].querySelector(".selectedBadge").textContent,"Selected");
  assert.equal(cards[0].querySelector(".Active").textContent,"Active");
  assert.equal(cards[0].querySelector(".Working").textContent,"Working");
  key("End");assert(cards[1].classList.contains("picked"));
  assert(!cards[0].classList.contains("picked"));assert(cards[0].classList.contains("active"));
  assert(!cards[1].classList.contains("active"));
  assert.equal(cards[1].querySelector(".choose").getAttribute("aria-pressed"),"true");
  click("list",1);
  assert.equal(n("list").children[1].querySelector(".Active").textContent,"Active");
  assert(n("list").children[1].classList.contains("picked"));
  n("apps").children[1].click();
  assert(n("apps").children[0].classList.contains("front"));
  assert(n("apps").children[1].classList.contains("picked"));
});
test("summon from closed keeps Chrome's branch, filters globally and restores the tree on Escape",()=>{
  const {c,n,key,document}=harness();
  key("g",{altKey:true,ctrlKey:true,metaKey:true,code:"KeyG"});
  assert.equal(document.activeElement,n("query"));
  assert.equal(n("parents").children.length,3);
  assert.match(n("parents").textContent,/T22/);
  const col=n("parents").children[2];col.querySelector(".branchList").scrollTop=100;
  n("query").value="launch";n("query").oninput();
  assert.equal(n("parents").children[2],col);
  assert.equal(col.querySelector(".branchList").scrollTop,100);
  key("F6");assert(n("parents").children[0].contains(document.activeElement));
  key("ArrowDown");assert.match(document.activeElement.textContent,/W18/);
  key("F6",{shiftKey:true});assert.equal(document.activeElement,n("query"));
  key("Escape");assert.match(n("crumbs").textContent,/W12/);
  assert.equal(n("parents").children.length,2);

});
test("guide configures summon, rejects Space and leaves W/R reserved",()=>{
  const {n,key,c,document}=harness();
  n("help").click();const opts=n("list").querySelectorAll(".shortcutOption");
  assert.deepEqual(opts.map(o=>o.textContent),["⌃⌥⌘G","⌃⌥⌘J","⌃⌥⌘K","⌃⌥⌘F"]);
  opts[2].click();assert.match(n("list").textContent,/Control \+ Option \+ Command \+ K/);
  n("fold").click();
  key(" ",{metaKey:true,code:"Space"});key(" ",{metaKey:true,altKey:true,code:"Space"});
  const chord={metaKey:true,ctrlKey:true,altKey:true};
  key("g",{...chord,code:"KeyG"});assert(n("deck").hidden);
  key("k",{...chord,code:"KeyK"});assert.equal(document.activeElement,n("query"));
  c.GoldenEye.shortcuts("Reserved","Space");n("fold").click();
  key(" ",{...chord,code:"Space"});assert(n("deck").hidden);
  key("w",{...chord,code:"KeyW"});assert.match(n("notice").textContent,/Watching/);
  key("r",{...chord,code:"KeyR"});assert.equal(n("heading").textContent,"Recents");
});
test("guide waits for native confirmation and preserves the previous shortcut if refused",()=>{
  const {n,c,calls}=harness(true);c.GoldenEye.receive(c.example());
  n("help").click();n("list").querySelectorAll(".shortcutOption")[1].click();
  assert.equal(calls.at(-1).action,"shortcut");assert.equal(calls.at(-1).letter,"J");
  c.GoldenEye.shortcuts("Reserved","G");assert.match(n("warning").textContent,/Reserved/);
  assert.equal(n("list").querySelectorAll(".shortcutOption")[0].getAttribute("aria-pressed"),"true");
});
test("browse another branch while searching, press Return for the selected exact result only",()=>{
  const {n,c,key,click,calls}=harness(true),d=c.example();d.demo=false;c.GoldenEye.receive(d);
  n("eye").click();n("apps").children[0].click();key("/");
  n("query").value="T22";n("query").oninput();click("parents",1);
  assert.equal(n("query").value,"T22");assert.match(n("parents").textContent,/Research note 240/);
  assert.equal(calls.filter(m=>m.action==="select").length,0);
  n("query").focus();key("Enter");assert.equal(calls.at(-1).target.tab,22);
  assert.equal(calls.at(-1).target.window,12);assert.equal(calls.at(-1).target.connection,"a2d401");
});
test("a selected result that disappears during refresh never switches its replacement",()=>{
  const {n,c,key,calls}=harness(true),d=c.example();d.demo=false;c.GoldenEye.receive(d);
  c.GoldenEye.open("search");n("query").value="release notes";n("query").oninput();
  assert.match(n("list").children[0].textContent,/T24/);
  d.profiles[0].windows[0].tabs.splice(3,1);c.GoldenEye.receive(d);key("Enter");
  assert.match(n("notice").textContent,/No selected/);
  assert.equal(calls.filter(m=>m.action==="select").length,0);
});
test("exact title outranks substring and Enter follows arrow selection on re-summon",()=>{
  const {n,key,c}=harness();
  key("/");n("query").value="Research note 23";n("query").oninput();
  assert.match(n("list").children[0].textContent,/T1022/);
  key("ArrowDown");c.GoldenEye.open("search");key("Enter");
  assert.match(n("notice").textContent,/T1229/);
});
test("arrowing among duplicate results leaves typing focus in search and Return acts on the chosen ID",()=>{
  const {key,n,document}=harness();
  key("/");n("query").value="release notes";n("query").oninput();
  key("ArrowDown");assert.equal(document.activeElement,n("query"));
  assert.match(n("list").querySelector(".picked").textContent,/T26/);
  key("Enter");assert.match(n("notice").textContent,/W12.*T26/);
});
test("summon during startup accepts input before the first inventory arrives",()=>{
  const {key,n,c,calls}=harness(true);
  c.GoldenEye.open("search");
  n("query").value="T32";n("query").oninput();
  const d=c.example();d.demo=false;c.GoldenEye.receive(d);
  assert.match(n("parents").textContent,/W12/);
  assert.match(n("list").querySelector(".picked").textContent,/T32/);
  key("Enter");assert.equal(calls.at(-1).target.window,31);
});
