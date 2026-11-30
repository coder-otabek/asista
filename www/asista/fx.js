/* ASISTA effektlari: kursor ortidan nur (glow), ♥ portlash, suyuq dock (telefon), sirpanuvchi indikator (yon menyu).
   Manba gʻoyalar: "Glowing hover", "Pill animatsiyalar", "Liquid Dock". Harakatni kamaytirish soʻralsa, effektlar oʻchadi. */
(function(){
const reduce=matchMedia("(prefers-reduced-motion:reduce)").matches;
const FX=window.FX={};

/* 1) Glow: .glow elementlarida kursor joyi --x/--y ga yoziladi (CSS radial nur + neon chekka) */
function glowMove(e){const c=e.target.closest(".glow");if(!c)return;const r=c.getBoundingClientRect();
  c.style.setProperty("--x",(e.clientX-r.left)+"px");c.style.setProperty("--y",(e.clientY-r.top)+"px")}
addEventListener("pointermove",glowMove,{passive:true});
addEventListener("pointerdown",glowMove,{passive:true});

/* 2) ♥ portlash (masalan testda hammasi toʻgʻri boʻlsa) */
FX.hearts=function(x,y,n,char){if(reduce)return;for(let i=0;i<(n||10);i++){const h=document.createElement("div");h.className="fx-heart";h.textContent=char||"♥";
  h.style.left=x+"px";h.style.top=y+"px";h.style.setProperty("--dx",(Math.random()*160-80)+"px");h.style.setProperty("--dy",(-80-Math.random()*90)+"px");
  h.style.setProperty("--r",(Math.random()*60-30)+"deg");h.style.animationDelay=(i*25)+"ms";document.body.appendChild(h);setTimeout(()=>h.remove(),1500)}};

/* 3) Suyuq dock: telefon pastki menyusi. Faol tugma ustida koʻtarilgan "tomchi", chekkasi tezlikka qarab choʻziladi. */
FX.dock=function(bar){if(!bar||bar._dock)return;bar._dock=1;
  const skin=document.createElementNS("http://www.w3.org/2000/svg","svg");skin.setAttribute("class","dock-skin");skin.setAttribute("aria-hidden","true");
  const path=document.createElementNS("http://www.w3.org/2000/svg","path");skin.appendChild(path);bar.prepend(skin);
  const bead=document.createElement("span");bead.className="dock-bead";bead.setAttribute("aria-hidden","true");bar.appendChild(bead);
  const OY=22,R=30,RAD=22;let W=0,H=0,x=0,tx=0,on=false,last=performance.now(),raf=0;
  function target(){const a=bar.querySelector(".nav.on:not([hidden])");if(!a)return null;const br=bar.getBoundingClientRect(),r=a.getBoundingClientRect();
    bead.innerHTML="";const ic=a.querySelector("svg");if(ic)bead.appendChild(ic.cloneNode(true));return r.left-br.left+r.width/2}
  function measure(){W=bar.clientWidth;H=bar.clientHeight;skin.setAttribute("viewBox",`0 0 ${W} ${H+OY}`);const t=target();if(t!=null){tx=t;if(!x)x=t}}
  function draw(cx,v){const base=26,fL=base*(1+.8*v),fR=base*(1-.5*v),cy=OY+4,th=Math.PI/6,jx=R*Math.cos(th),jy=R*Math.sin(th);
    const L={x:cx-jx,y:cy-jy},Rr={x:cx+jx,y:cy-jy},/* chekka boʻlimda burchak torayadi, doʻnglik yoʻqolmaydi */rL=Math.max(1,Math.min(RAD,L.x-5)),rR=Math.max(1,Math.min(RAD,W-Rr.x-5)),sL=Math.max(rL,L.x-fL),sR=Math.min(W-rR,Rr.x+fR),dx=.5,dy=.866,k=10;
    path.setAttribute("d",[`M ${rL} ${OY}`,`L ${sL} ${OY}`,`C ${sL+(L.x-sL)*.55} ${OY} ${L.x-dx*k} ${L.y+dy*k} ${L.x} ${L.y}`,`A ${R} ${R} 0 0 1 ${Rr.x} ${Rr.y}`,
      `C ${Rr.x+dx*k} ${Rr.y+dy*k} ${sR-(sR-Rr.x)*.55} ${OY} ${sR} ${OY}`,`L ${W-rR} ${OY}`,`A ${rR} ${RAD} 0 0 1 ${W} ${OY+RAD}`,`L ${W} ${OY+H+80}`,`L 0 ${OY+H+80}`,`L 0 ${OY+RAD}`,`A ${rL} ${RAD} 0 0 1 ${rL} ${OY} Z`].join(" "));
    bead.style.transform=`translateX(${cx}px)`}
  function frame(now){const dt=Math.min(40,now-last);last=now;const diff=tx-x;x+=diff*(1-Math.pow(1-.34,dt/16.7));
    draw(x,Math.max(-1,Math.min(1,diff/120)));raf=Math.abs(diff)>.3?requestAnimationFrame(frame):0}
  function kick(){if(!on)return;const t=target();if(t!=null)tx=t;if(reduce){x=tx;draw(x,0);return}if(!raf)run()}
  function run(){last=performance.now()-16.7;raf=requestAnimationFrame(frame)}
  /* barmoq tegishi bilan siljiydi, boʻlim chizilishini kutmaydi */
  let back;bar.addEventListener("pointerdown",e=>{const b=on&&!reduce&&e.target.closest(".nav");if(!b||b.hidden)return;const br=bar.getBoundingClientRect(),r=b.getBoundingClientRect();tx=r.left-br.left+r.width/2;if(!raf)run();clearTimeout(back);back=setTimeout(kick,600)});
  const mq=matchMedia("(max-width:860px)");
  function mode(){on=mq.matches;bar.classList.toggle("dock-on",on);if(on){measure();x=tx;draw(x,0)}}
  mq.addEventListener("change",mode);new ResizeObserver(()=>{if(on){measure();x=tx;draw(x,0)}}).observe(bar);
  new MutationObserver(kick).observe(bar,{subtree:true,attributes:true,attributeFilter:["class","hidden"]});
  mode()};

/* 4) Yon menyu (kompyuter): faol boʻlim ostida sirpanuvchi indikator, prujina bilan */
FX.rail=function(bar){if(!bar||bar._rail)return;bar._rail=1;const ind=document.createElement("span");ind.className="rail-ind";ind.setAttribute("aria-hidden","true");bar.appendChild(ind);
  let y=0,h=0,ty=0,th=0,raf=0,last=0,first=true;
  function tgt(){const a=bar.querySelector(".nav.on:not([hidden])");if(!a)return false;ty=a.offsetTop;th=a.offsetHeight;ind.style.width=a.offsetWidth+"px";ind.style.left=a.offsetLeft+"px";return true}
  function frame(now){const dt=Math.min(40,now-last);last=now;const f=1-Math.pow(1-.2,dt/16.7);y+=(ty-y)*f;h+=(th-h)*f;
    const stretch=Math.min(18,Math.abs(ty-y)*.25);ind.style.transform=`translateY(${y-stretch/2}px)`;ind.style.height=(h+stretch)+"px";raf=(Math.abs(ty-y)>.3||Math.abs(th-h)>.3)?requestAnimationFrame(frame):0}
  function kick(){if(!tgt()){ind.style.opacity=0;return}ind.style.opacity="";if(first||reduce){y=ty;h=th;first=false;ind.style.transform=`translateY(${y}px)`;ind.style.height=h+"px";return}
    if(!raf){last=performance.now();raf=requestAnimationFrame(frame)}}
  new MutationObserver(kick).observe(bar,{subtree:true,attributes:true,attributeFilter:["class","hidden"]});new ResizeObserver(()=>{first=true;kick()}).observe(bar);kick()};

/* 6) Doskani ekranga sigʻdirish (katta ekran / proyektor): scroll boʻlmasin.
   CSS zoom bilan kichraytiramiz va doskaning mantiqiy oʻlchamini kattalashtiramiz — kartochkalar koʻproq ustunga joylashadi. */
FX.fit=function(board,box,min){min=min||.45;let on=false,t=0,mo=null,ro=null,lastH=0;
  const fits=()=>board.scrollHeight<=board.clientHeight+2&&board.scrollWidth<=board.clientWidth+2;
  function apply(z,W,H){board.style.zoom=z;board.style.width=(W/z)+"px";board.style.height=(H/z)+"px"}
  /* sigʻdirib boʻlmasa (juda koʻp kartochka) — pastki chegara: yozuv oʻqiladigan qoladi, doska aylantiriladi va oxirgi kartochkaga ergashadi */
  function fit(){if(!on)return;const W=box.clientWidth,H=box.clientHeight;if(!W||!H){board.style.opacity="";return}
    board.style.overflowY="hidden";apply(1,W,H);
    if(!fits()){let lo=min,hi=1,best=min;
      for(let i=0;i<8;i++){const z=(lo+hi)/2;apply(z,W,H);if(fits()){best=z;lo=z}else hi=z}
      apply(best,W,H);
      if(!fits()){board.style.overflowY="auto";if(board.scrollHeight!==lastH){board.scrollTop=board.scrollHeight}}}
    lastH=board.scrollHeight;board.style.opacity="";}
  const later=()=>{clearTimeout(t);t=setTimeout(fit,180)};
  return{start(){if(on)return;on=true;board.classList.add("fitting");board.style.transition="opacity .25s";board.style.opacity="0";
      mo=new MutationObserver(later);mo.observe(board,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","class","data-skin","data-grid"]});
      ro=new ResizeObserver(later);ro.observe(box);addEventListener("orientationchange",later);
      requestAnimationFrame(()=>requestAnimationFrame(fit));setTimeout(fit,450);setTimeout(()=>{board.style.opacity=""},900)},
    stop(){on=false;clearTimeout(t);mo&&mo.disconnect();ro&&ro.disconnect();board.classList.remove("fitting");
      board.style.zoom=board.style.width=board.style.height=board.style.opacity=board.style.overflowY=board.style.transition=""},refit:later}};

/* 7) iPhone uslubidagi surish: orqaga qaytsa boʻladigan joyda — ekran chap yarmidan oʻngga surish "orqaga";
   qaytish yoʻq bosh oynalarda — surish dockdagi boʻlimni almashtiradi (oʻngga: oldingi, chapga: keyingi). */
FX.swipe=function(o){o=o||{};if(FX._sw)return;FX._sw=1;
  const ind=document.createElement("div");ind.className="sw-ind";ind.setAttribute("aria-hidden","true");
  ind.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
  document.body.appendChild(ind);
  const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone;
  const NO="input,textarea,select,[contenteditable],canvas,video,.board svg,.scanner,.lang-sw,.chips,[data-noswipe],.ps-ov .chips";
  const ESCABLE=".ps-ov,#ov.on,#bellPanel:not([hidden]),.leave-ov,.screen.on .chat.open";
  const visible=el=>!!el&&el.getClientRects().length>0;
  const canBack=()=>{const ed=document.getElementById("accCancel");return visible(ed)||!!document.querySelector(ESCABLE)||!!(o.canBack&&o.canBack())};
  const back=()=>{const ed=document.getElementById("accCancel");
    if(document.querySelector(ESCABLE)){document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));return}
    if(visible(ed)){ed.click();return}
    if(o.back)o.back()};
  /* Android ilovadagi "orqaga" tugmasi: sahifa oʻzi yopadigan narsa boʻlsa — true */
  window.ASISTA_BACK=()=>{if(canBack()){back();return true}return false};
  if(!matchMedia("(pointer:coarse)").matches){ind.remove();return}
  const tabs=()=>[...document.querySelectorAll(".side .nav")].filter(visible);
  let sx=0,sy=0,st=0,track=false,mode=null;
  const hscroll=el=>{for(;el&&el!==document.body;el=el.parentElement){if(el.scrollWidth>el.clientWidth+4){const ox=getComputedStyle(el).overflowX;if(ox==="auto"||ox==="scroll")return true}}return false};
  const reset=()=>{ind.classList.remove("on","go");ind.style.transform=""};
  addEventListener("touchstart",e=>{track=false;mode=null;if(e.touches.length!==1)return;const b=document.body.classList;if(b.contains("pj")||b.contains("spj"))return;
    const t=e.touches[0];if(!standalone&&t.clientX<22)return;                 /* Safari brauzerining oʻz chekka surishi bilan toʻqnashmasin */
    if(e.target.closest&&e.target.closest(NO)||hscroll(e.target))return;
    sx=t.clientX;sy=t.clientY;st=performance.now();track=true},{passive:true});
  addEventListener("touchmove",e=>{if(!track)return;const t=e.touches[0],dx=t.clientX-sx,dy=t.clientY-sy;
    if(!mode){if(Math.abs(dx)<12&&Math.abs(dy)<12)return;if(Math.abs(dy)>Math.abs(dx)*.7){track=false;return}
      mode=canBack()?(dx>0&&sx<innerWidth/2?"back":null):"tab";if(!mode){track=false;return}}
    if(mode==="back"){if(dx<18)return;const p=Math.max(0,Math.min(1,dx/110));ind.classList.add("on");ind.classList.toggle("go",p>=1);
      ind.style.transform="translate("+Math.min(dx*.45,52)+"px,"+(t.clientY-22)+"px) scale("+(.55+.45*p)+")";ind.style.opacity=p}},{passive:true});
  addEventListener("touchend",e=>{if(!track)return;track=false;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy,dt=performance.now()-st;const m=mode;reset();ind.style.opacity=0;
    if(!m||Math.abs(dy)>Math.abs(dx)*.7)return;
    if(m==="back"){if(dx>=110||(dx>60&&dt<280)){window.ASISTA_HAPTIC&&ASISTA_HAPTIC(8);back()}return}
    if(Math.abs(dx)>70&&dt<700){const ts=tabs(),i=ts.findIndex(b=>b.classList.contains("on"));if(i<0)return;const n=ts[i+(dx>0?-1:1)];
      if(n){window.ASISTA_HAPTIC&&ASISTA_HAPTIC(8);n.click()}}},{passive:true});
  addEventListener("touchcancel",()=>{track=false;reset();ind.style.opacity=0},{passive:true})};

/* rasm va doskani yuklab olishni cheklash: sudrab olish, oʻng tugma menyusi, telefonda uzoq bosish menyusi */
const NOSAVE="img,.av,.board,.board svg,.qr,svg.hdemo,video";
document.addEventListener("dragstart",e=>{if(e.target.closest&&e.target.closest(NOSAVE))e.preventDefault()},true);
document.addEventListener("contextmenu",e=>{if(e.target.closest&&e.target.closest(NOSAVE))e.preventDefault()},true);
/* 5) Boʻr bilan yozish: elementdagi matn harfma-harf paydo boʻladi */
FX.chalk=function(el,speed){if(!el||reduce)return;const txt=el.innerHTML;const parts=txt.split(/(<br\s*\/?>)/i);el.innerHTML="";el.classList.add("chalking");
  let delay=0;parts.forEach(p=>{if(/^<br/i.test(p)){el.appendChild(document.createElement("br"));return}[...p].forEach(ch=>{const s=document.createElement("span");s.className="ch";s.textContent=ch;
    s.style.animationDelay=delay+"ms";delay+=ch===" "?speed*1.6:speed;el.appendChild(s)})});setTimeout(()=>el.classList.remove("chalking"),delay+600)};
})();

/* iPhone ekraniga oʻrnatilgan ilova: iOS baʼzan balandlikni holat satricha kam beradi va dock ostida boʻsh joy qoladi */
(function(){if(!navigator.standalone)return;const r=document.documentElement;
  function fit(){const p=innerHeight>=innerWidth,h=p?Math.max(screen.width,screen.height):Math.min(screen.width,screen.height),w=p?Math.min(screen.width,screen.height):Math.max(screen.width,screen.height),d=h-innerHeight;
    r.style.height=Math.abs(innerWidth-w)<2&&d>0&&d<=80?h+"px":""}
  fit();["resize","orientationchange","pageshow"].forEach(e=>addEventListener(e,()=>setTimeout(fit,60)));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)setTimeout(fit,60)});
  /* klaviatura yopilgach sahifa surilib qolmasin */
  document.addEventListener("focusout",()=>setTimeout(()=>{const a=document.activeElement;if(!a||!/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){scrollTo(0,0);fit()}},120))})();
