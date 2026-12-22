"use strict";
// The displayed range counts partially visible cards. Off-screen cards may have
// estimated heights, so read the current offsets rather than assuming fixed sizes.
const ScrollInfo=(()=>{
  function metrics(cards,top,height,total,track){
    const max=Math.max(0,total-height), y=Math.max(0,Math.min(top,max));
    const size=Math.min(track,Math.max(30,track*height/Math.max(total,1)));
    const position=max?(track-size)*y/max:0;
    function lowerBound(predicate){
      let lo=0,hi=cards.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(predicate(cards[mid]))hi=mid;else lo=mid+1;
      }
      return lo;
    }
    const first=lowerBound(c=>c.offsetTop+c.offsetHeight>y);
    const end=lowerBound(c=>c.offsetTop>=y+height);
    let range="";
    if(cards.length && end>first){
      range=(first+1)+(end>first+1?"–"+end:"")+" of "+cards.length;
    }
    return {range,size,position,max,below:max-y>1,percent:Math.round(100*y/Math.max(max,1))};
  }
  function bind(frame,area,compact=false){
    if(typeof ResizeObserver==="undefined")return {refresh(){},destroy(){}};
    const track=document.createElement("div"), thumb=document.createElement("div");
    const bar=document.createElement("div"),range=document.createElement("span"),more=document.createElement("button");
    track.className="scrollTrack";thumb.className="scrollThumb";bar.className="scrollStatus";
    track.setAttribute("aria-hidden","true");
    track.append(thumb);bar.append(range,more);frame.append(track,bar);
    bar.hidden=track.hidden=true;
    frame.classList.add("measured");
    let cards=[],request=0,drag=null,stats;
    const write=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
    function draw(){
      request=0;
      const h=area.clientHeight;
      if(!h)return;
      const top=area.scrollTop,total=area.scrollHeight;
      const m=stats=metrics(cards,top,h,total,h);
      track.hidden=bar.hidden=total<=h+(bar.hidden?0:bar.offsetHeight)+1;
      if(track.hidden)return;
      track.style.height=h+"px";
      thumb.style.height=m.size+"px";thumb.style.transform="translateY("+m.position+"px)";
      write(range,m.range?(compact?m.range.replace(" of "," / "):m.range):m.percent+"%");
      write(more,m.below?"↓ More below":"↑ Back to top");
    }
    function schedule(){if(!request)request=requestAnimationFrame(draw);}
    const watch=new ResizeObserver(schedule);
    watch.observe(area);
    area.addEventListener("scroll",schedule,{passive:true});
    more.onclick=()=>{
      if(!stats)return;
      area.scrollTop=stats.below?area.scrollTop+Math.max(1,area.clientHeight-32):0;
    };
    track.onpointerdown=e=>{
      if(e.button!==0||!stats)return;
      e.preventDefault();
      const y=e.clientY-track.getBoundingClientRect().top;
      drag=y>=stats.position && y<=stats.position+stats.size?y-stats.position:stats.size/2;
      track.setPointerCapture(e.pointerId);track.onpointermove(e);
    };
    track.onpointermove=e=>{
      if(drag===null || !stats)return;
      const y=e.clientY-track.getBoundingClientRect().top-drag;
      area.scrollTop=Math.max(0,Math.min(1,y/Math.max(1,area.clientHeight-stats.size)))*stats.max;
    };
    track.onlostpointercapture=track.onpointercancel=track.onpointerup=()=>{drag=null;};
    track.onwheel=e=>{e.preventDefault();area.scrollTop+=e.deltaY*(e.deltaMode===1?16:1);};
    function refresh(){
      cards=Array.from(area.children).filter(c=>c.dataset.id);

      schedule();
    }
    refresh();
    return {refresh,destroy(){watch.disconnect();cancelAnimationFrame(request);area.removeEventListener("scroll",schedule);}};
  }
  return {metrics,bind};
})();
if(typeof module!=="undefined")module.exports=ScrollInfo;
