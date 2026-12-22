"use strict";
// Explicitly started in fixture mode. Probes the real layout engine where run.
async function runChecks(){
  if(!snapshot?.demo)return;
  const checks=[];
  const check=(yes,name)=>{if(!yes)throw Error(name);checks.push(name);};
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const click=j=>list.querySelectorAll(".choose")[j].click();
  try{
    openView("closed");await frame();
    check($("#eye").getBoundingClientRect().width>=48,"Eye width");
    $("#eye").click();await frame();
    check($("#rail").getBoundingClientRect().width===64,"Rail width");
    check(Math.abs($("#rail").getBoundingClientRect().right-innerWidth)<2,"Right edge");
    check($("#recents").getBoundingClientRect().height>=34,"Recents hit area");
    rail.querySelector("button").click();await frame();
    if(!list.textContent.includes("T21")){
      explore(all.get("a2d401/w12/site/chatgpt.com"));await frame();
    }
    check(parents.children.length===2 && list.children.length===2,"Three levels");
    check(list.textContent.includes("T22") && list.textContent.includes("T21"),"Both chat IDs");
    check(!!list.querySelector(".choose").getAttribute("aria-label"),"Named switch control");
    check(parseFloat(getComputedStyle(list.querySelector(".name")).fontSize)>=15,"Readable title size");
    const border=(card,width)=>{
      const css=getComputedStyle(card);
      return ["Top","Right","Bottom","Left"].every(side=>css["border"+side+"Style"]==="solid"&&
        parseFloat(css["border"+side+"Width"])===width);
    };
    chooseCursor(rows[1]);await frame();
    check(border(list.children[0],2) && border(list.children[1],4),"Continuous borders");
    check(getComputedStyle(list.children[1]).borderTopColor==="rgb(255, 208, 91)" &&
      list.children[1].querySelector(".selectedBadge").getBoundingClientRect().width>0,"Gold selected card");
    check(border(rail.querySelector(".picked"),4),"Selected app border");
    check(list.clientHeight>95 && list.scrollWidth<=list.clientWidth+1,"Card column fits");
    if(innerWidth>=994)check(parents.children[1].getBoundingClientRect().left<parents.children[0].getBoundingClientRect().left,"Left expansion");
    $("#crumbs").querySelectorAll("button")[1].click();await frame();
    const start=performance.now();click(1);await frame();const elapsed=Math.round(performance.now()-start);
    check(list.children.length===240 && list.scrollHeight>list.clientHeight,"Long scroll");
    list.scrollTop=0;await frame();
    const meter=$("#listFrame .scrollStatus"),page=meter.querySelector("button");
    check(!meter.hidden && meter.textContent.includes("of 240") && page.textContent.includes("More below"),"Range and more below");
    check($("#listFrame .scrollThumb").getBoundingClientRect().height>=30,"Scrollbar thumb");
    page.click();await frame();check(list.scrollTop>0,"Paging");
    openView("search");await frame();
    check(document.activeElement===input,"Summon keyboard focus");
    const tree=parents.children[parents.children.length-1];
    if(innerWidth>=744)check(tree.getBoundingClientRect().width>=240,"Visible browse column");
    input.value="pottery";input.oninput();await frame();
    check(tree===parents.children[parents.children.length-1] && tree.textContent.includes("W18"),"Retained tree");
    check(list.children[0].classList.contains("picked"),"First result selected");
    check(!$("#crumbs").textContent.includes("W18") && $("#crumbs").textContent.includes("All apps"),"Global scope");
    check(list.querySelector(".route")?.textContent.includes("W31 › chatgpt.com › T32"),"Personal tab path");
    clearSearch();await frame();
    check($("#crumbs").textContent.includes("W18") && list.scrollTop>0,"Return to W18");
    list.scrollTop=list.scrollHeight;await frame();
    list.scrollTop=list.scrollHeight;await frame();
    check(page.textContent.includes("Back to top"),"Bottom feedback");
    openView("guide");announce("Fixture · "+checks.length+" layout checks passed · 240 cards in "+elapsed+" ms including three frames.");
  }catch(error){openView("guide");announce("Layout check failed · "+error.message,true);}
}
