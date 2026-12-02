/* ASISTA doska: oʻqituvchi va talaba sahifalari uchun umumiy chizish funksiyalari. */
/* AI baʼzan LaTeX yozadi: doskada oddiy belgilarga aylantiramiz */
const SUP={"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","n":"ⁿ","-":"⁻"};
const tex=t=>String(t??"").replace(/\\(?:d?frac)\{([^{}]*)\}\{([^{}]*)\}/g,"($1)/($2)").replace(/\\sqrt\{([^{}]*)\}/g,"√($1)").replace(/\\sqrt/g,"√")
  .replace(/\\(cdot|times)/g,"×").replace(/\\div/g,"÷").replace(/\\(approx)/g,"≈").replace(/\\(leq?)/g,"≤").replace(/\\(geq?)/g,"≥").replace(/\\pi/g,"π").replace(/\\Delta/g,"Δ").replace(/\\(left|right|,|;|!)/g,"")
  .replace(/\^\{?([0-9n-]{1,3})\}?/g,(m,d)=>[...d].map(c=>SUP[c]||c).join("")).replace(/_\{?([0-9])\}?/g,(m,d)=>"₀₁₂₃₄₅₆₇₈₉"[d]).replace(/\$+/g,"").replace(/\\text\{([^{}]*)\}/g,"$1");
const esc=t=>tex(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtN=n=>Math.abs(n)>=1e6?+(n/1e6).toFixed(1)+"M":Math.abs(n)>=1e4?+(n/1e3).toFixed(1)+"k":+(+n).toFixed(2);
function chartSVG(c){const col=["var(--wb-blue)","var(--wb-red)","var(--wb-green)"];
  const ser=(c.series||[]).map(s=>({name:s.name,p:(s.points||[]).map(q=>[+q[0],+q[1]]).filter(q=>isFinite(q[0])&&isFinite(q[1])).sort((a,b)=>a[0]-b[0])})).filter(s=>s.p.length>1).slice(0,3);
  if(!ser.length)return"";const all=ser.flatMap(s=>s.p);
  let x0=Math.min(...all.map(p=>p[0])),x1=Math.max(...all.map(p=>p[0])),y0=Math.min(0,...all.map(p=>p[1])),y1=Math.max(...all.map(p=>p[1]));if(x1===x0)x1=x0+1;if(y1===y0)y1=y0+1;
  const W=440,H=240,L=54,R=24,T=20,B=38,sx=x=>L+(x-x0)/(x1-x0)*(W-L-R),sy=y=>H-B-(y-y0)/(y1-y0)*(H-T-B);
  let s='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto" role="img" aria-label="'+esc(c.title)+'"><path d="M'+L+' '+T+'V'+(H-B)+'H'+(W-R)+'" fill="none" stroke="var(--wb-ink)" stroke-width="2.2" filter="url(#rough2)"/>'+
    '<text x="'+L+'" y="'+(T-6)+'" text-anchor="middle">'+esc(c.y||"")+'</text><text x="'+(W-R)+'" y="'+(H-4)+'" text-anchor="end">'+esc(c.x||"")+'</text>'+
    '<text x="'+(L-6)+'" y="'+(H-B)+'" text-anchor="end">'+fmtN(y0)+'</text><text x="'+(L-6)+'" y="'+(T+10)+'" text-anchor="end">'+fmtN(y1)+'</text>'+
    '<text x="'+L+'" y="'+(H-B+17)+'" text-anchor="middle">'+fmtN(x0)+'</text><text x="'+(W-R-30)+'" y="'+(H-B+17)+'" text-anchor="middle">'+fmtN(x1)+'</text>';
  ser.forEach((se,i)=>{const d=se.p.map((q,j)=>(j?"L":"M")+sx(q[0]).toFixed(1)+" "+sy(q[1]).toFixed(1)).join("");const lp=se.p[se.p.length-1];
    s+='<path class="ln draw" pathLength="1" d="'+d+'" stroke="'+col[i]+'" filter="url(#rough2)"/>'+se.p.map(q=>'<circle cx="'+sx(q[0]).toFixed(1)+'" cy="'+sy(q[1]).toFixed(1)+'" r="3.5" fill="'+col[i]+'" class="dot"/>').join("")+
      '<text x="'+Math.min(sx(lp[0]),W-R)+'" y="'+Math.max(T+8,sy(lp[1])-10)+'" text-anchor="end" style="fill:'+col[i]+';font-weight:700">'+esc(se.name||"")+'</text>'});
  return s+'</svg>'}
function body(c){const it=a=>(Array.isArray(a)?a:[]).slice(0,8);
  switch(c.type){
    case"image":return/^\/asista\/api\/public\/img\/[0-9a-f]{32}\.webp$/.test(c.img||"")?'<img class="vimg" src="'+c.img+'" alt="'+esc(c.title)+'">':"";
    case"formula":return c.expr?'<div class="fml">'+esc(c.expr)+'</div>':"";
    case"table":return'<div class="tbw" style="overflow-x:auto"><table class="tbl"><thead><tr>'+it(c.columns).map(h=>"<th>"+esc(h)+"</th>").join("")+"</tr></thead><tbody>"+it(c.rows).map(r=>"<tr>"+it(r).map(v=>"<td>"+esc(v)+"</td>").join("")+"</tr>").join("")+"</tbody></table></div>";
    case"list":return'<div class="chips" style="justify-content:flex-start;margin-top:8px">'+it(c.items).map(x=>'<span class="chip">'+esc(x)+"</span>").join("")+"</div>";
    case"steps":return'<ol class="stp">'+it(c.items).map(x=>"<li>"+esc(String(x).replace(/^\s*\d+\s*[.)\-:]\s*/,""))+"</li>").join("")+"</ol>";
    case"compare":{const side=o=>'<div><h4>'+esc(o&&o.name)+'</h4><ul>'+it(o&&o.points).map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul></div>";return'<div class="cmp">'+side(c.left)+side(c.right)+"</div>"}
    case"chart":return chartSVG(c);
    default:return""}}
/* statik talab-taklif grafigi (talaba sahifasi va arxiv uchun) */
function sdSVG(sd){const d=+sd.d||0,s=+sd.s||0,X=q=>50+q*3.4,Y=p=>220-p*2,q=(80+d+s)/1.4,p=90+d-.8*q;
  return'<svg viewBox="0 0 450 250" style="width:100%;height:auto" role="img" aria-label="Talab va taklif grafigi"><defs><clipPath id="sdc"><rect x="50" y="20" width="340" height="200"/></clipPath></defs><path d="M50 20V220H390" fill="none" stroke="var(--wb-ink)" stroke-width="2.4" filter="url(#rough2)"/><text x="50" y="12" text-anchor="middle">Narx</text><text x="390" y="240" text-anchor="end">Miqdor</text>'+
  '<g clip-path="url(#sdc)" filter="url(#rough2)"><line class="ln draw" pathLength="1" x1="'+X(0)+'" y1="'+Y(90+d)+'" x2="'+X(100)+'" y2="'+Y(10+d)+'" stroke="var(--wb-blue)"/><line class="ln draw" pathLength="1" x1="'+X(0)+'" y1="'+Y(10-s)+'" x2="'+X(100)+'" y2="'+Y(70-s)+'" stroke="var(--wb-red)"/></g>'+
  '<text x="394" y="'+Math.max(14,Math.min(214,Y(10+d)+4))+'" style="fill:var(--wb-blue);font-weight:700">Talab</text><text x="394" y="'+Math.max(14,Math.min(214,Y(70-s)+4))+'" style="fill:var(--wb-red);font-weight:700">Taklif</text>'+
  (sd.eq?'<line x1="'+X(q)+'" x2="'+X(q)+'" y1="'+Y(p)+'" y2="220" stroke="var(--wb-ink)" stroke-dasharray="5 5"/><line x1="50" x2="'+X(q)+'" y1="'+Y(p)+'" y2="'+Y(p)+'" stroke="var(--wb-ink)" stroke-dasharray="5 5"/><circle cx="'+X(q)+'" cy="'+Y(p)+'" r="7" fill="var(--wb-red)"/><text x="'+(X(q)+10)+'" y="'+(Y(p)-10)+'" style="fill:var(--wb-green);font-weight:700">Muvozanat</text>':"")+"</svg>"}
const srcHTML=c=>c.source?'<div class="src">Manba: '+esc(c.source)+"</div>":"";
function cardHTML(c){return'<div class="vc" data-k="'+esc(c.type)+'"><header><span>'+esc(c.label||"")+"</span></header><b>"+esc(c.title)+"</b>"+(c.text?"<p>"+esc(c.text)+"</p>":"")+body(c)+srcHTML(c)+"</div>"}
/* doska koʻrinishi (skin) va kartochkalar joylashuvi (grid): oʻqituvchi tanlaydi, talabada ham shunday chiqadi */
const WB_SKINS=[["oddiy","Oddiy doska"],["gologramma","Gologramma"],["bor","Boʻr doska"],["daftar","Daftar"],["toza","Toza ekran"]];
const WB_GRIDS=[["avto","Avto"],["bir","Bitta ustun"],["ikki","Ikki ustun"],["uch","Uch ustun"],["diqqat","Oxirgisi katta"],["konspekt","Konspekt yonda"]];
/* doska shrifti: "avto" — skin oʻzi tanlaydi (Toza ekran — oddiy, qolganlari — qoʻlyozma) */
const WB_FONTS=[["avto","Avto",""],["qol","Qoʻlyozma","Caveat:wght@500;700"],["bola","Bolalar","Pangolin"],["oddiy","Oddiy","Onest:wght@400;600;700"],["kitob","Kitob","Lora:wght@500;700"],["yumaloq","Yumaloq","Comfortaa:wght@500;700"],["kod","Kod","JetBrains+Mono:wght@500;700"]];
const fontCSS=f=>{const x=WB_FONTS.find(y=>y[0]===f);if(!x||!x[2]||document.getElementById("wbf-"+f))return;const l=document.createElement("link");l.id="wbf-"+f;l.rel="stylesheet";l.href="https://fonts.googleapis.com/css2?family="+x[2]+"&display=swap";document.head.appendChild(l)};
function wbLook(v){v=v||{};const ok=(l,k)=>l.some(x=>x[0]===k)?k:l[0][0];return{skin:ok(WB_SKINS,v.skin),grid:ok(WB_GRIDS,v.grid),font:ok(WB_FONTS,v.font)}}
function setLook(el,v,wrap){if(!el)return;v=wbLook(v);fontCSS(v.font);[el,wrap].forEach(n=>{if(!n)return;if(n.dataset.skin!==v.skin)n.dataset.skin=v.skin;if(n.dataset.font!==v.font)n.dataset.font=v.font});if(el.dataset.grid!==v.grid)el.dataset.grid=v.grid}
const lookAttr=b=>{const v=wbLook(b&&b.layout);fontCSS(v.font);return' data-skin="'+v.skin+'" data-grid="'+v.grid+'" data-font="'+v.font+'"'};
/* butun doska holatini HTML ga aylantiradi */
function boardHTML(b){b=b||{};const cards=(b.cards||[]).filter(c=>c.type!=="supply_demand");
  return(b.topic?'<div class="wbt">'+esc(b.topic)+"</div>":"")+(b.sd?'<div class="vc" id="sdv"><header><span>Talab va taklif grafigi</span></header>'+sdSVG(b.sd)+"</div>":"")+cards.map(cardHTML).join("")+
    ((b.notes||[]).length?'<div class="vc nb"><header><span>Muhim fikrlar</span></header><div class="notes">'+b.notes.map(n=>'<div class="note">'+esc(n)+"</div>").join("")+"</div></div>":"")}

/* reklama: sayt ochilganda popup (rasm yoki video). Faqat X tugmasi bilan yopiladi (Esc/orqaga yopmaydi — orqaga ilovadan chiqaradi);
   video tugaganda, rasm belgilangan vaqtdan (odatiy 15 s) keyin oʻzi yopiladi. Yopilgach shu sessiyada (refreshda ham) qayta chiqmaydi;
   yopilmasdan chiqib ketilsa — qayta kirganda yana chiqadi. Bir nechta reklama boʻlsa, har kirishda boshqasi (qurilma koʻrganlari eslab qolinadi). */
(function(){const ah=t=>String(t??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));const K="asista_ad_done";
  let done=false;try{done=!!sessionStorage.getItem(K)}catch(_){done=true}
  if(done||/\/admin/.test(location.pathname))return;
  const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(_){}};
  let sid=ls("asista_adsid")||"";if(!sid){sid="v"+Math.random().toString(36).slice(2,12);ls("asista_adsid",sid)}
  let seen=[];try{seen=JSON.parse(ls("asista_ad_seen")||"[]").filter(Number.isInteger).slice(-50)}catch(_){}
  fetch("/asista/api/public/ad?seen="+seen.join(",")).then(r=>r.json()).then(({ad:a})=>{if(!a||!a.media||!/^https?:\/\//.test(a.link))return;
    const hit=k=>fetch("/asista/api/public/ad/"+a.id+"/"+k,{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({sid})}).catch(()=>{});
    const ov=document.createElement("div");ov.className="adpop";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-label","Reklama");
    const media=a.kind==="video"?'<video src="'+ah(a.media)+'" autoplay muted playsinline></video>':'<img src="'+ah(a.media)+'" alt="'+ah(a.title||"Reklama")+'">';
    ov.innerHTML='<div class="adpop-box"><a href="'+ah(a.link)+'" target="_blank" rel="sponsored noopener noreferrer" class="adpop-m">'+media+'</a>'+
      (a.closable?'<button type="button" class="adpop-x" aria-label="Yopish" title="Yopish"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>':"")+'<small class="adpop-l">Reklama</small></div>';
    /* ekranda turgan vaqt (soniya) — hisobot uchun; boshqa varaqqa oʻtilgan vaqt sanalmaydi */
    let t0=0,acc=0,sent=false;const vis=()=>{if(!t0)return;if(document.hidden){if(t0>0)acc+=Date.now()-t0;t0=-1}else if(t0===-1)t0=Date.now()};
    const sendTime=()=>{if(sent||!t0)return;sent=true;if(t0>0)acc+=Date.now()-t0;document.removeEventListener("visibilitychange",vis);
      const body=JSON.stringify({sid,s:Math.round(acc/1000)});try{if(navigator.sendBeacon&&navigator.sendBeacon("/asista/api/public/ad/"+a.id+"/time",new Blob([body],{type:"application/json"})))return}catch(_){}
      fetch("/asista/api/public/ad/"+a.id+"/time",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body}).catch(()=>{})};
    addEventListener("pagehide",sendTime);
    let shut=false,timer=0;const close=()=>{if(shut)return;shut=true;clearTimeout(timer);sendTime();try{sessionStorage.setItem(K,"1")}catch(_){}
      ov.classList.remove("on");setTimeout(()=>ov.remove(),300)};
    ov.querySelector(".adpop-m").addEventListener("click",()=>hit("click"));
    if(a.closable)ov.querySelector(".adpop-x").onclick=close;
    const ready=()=>{if(shut||ov.isConnected)return;document.body.appendChild(ov);requestAnimationFrame(()=>ov.classList.add("on"));hit("view");
      ls("asista_ad_seen",JSON.stringify([...seen.filter(x=>x!==a.id),a.id].slice(-50)));
      t0=document.hidden?-1:Date.now();document.addEventListener("visibilitychange",vis);
      const v=ov.querySelector("video");if(v){v.addEventListener("ended",close);v.addEventListener("error",close)}else timer=setTimeout(close,(a.show_secs||15)*1000)};
    const m=document.createElement(a.kind==="video"?"video":"img");if(a.kind==="video"){m.preload="auto";m.muted=true;m.oncanplay=ready}else m.onload=ready;m.src=a.media;
    setTimeout(()=>{if(!ov.isConnected&&!shut)ready()},6000)}).catch(()=>{})})();

/* doska oʻlchami qatʼiy: toʻlsa eng eski kartochkalar (va eski fikrlar) yuqoridan oʻchib boradi.
   Maʼlumot oʻchmaydi, faqat koʻrinmaydi: arxiv va konspektda hammasi qoladi. */
function boardFit(el,reset){if(!el||!el.isConnected||!el.clientHeight)return;
  const live=sel=>[...el.querySelectorAll(sel)].filter(n=>!n.classList.contains("wbgone")),cards=()=>live(".vc:not(.nb):not([hidden])"),notes=()=>live(".nb .note");
  if(reset){el.querySelectorAll(".wbgone").forEach(n=>n.classList.remove("wbgone"));cards().slice(0,-24).forEach(n=>n.classList.add("wbgone"));notes().slice(0,-16).forEach(n=>n.classList.add("wbgone"))}
  const over=()=>el.scrollHeight>el.clientHeight+2,side=el.dataset.grid==="konspekt";
  for(let g=0;g<200&&over();g++){const c=cards(),ns=notes(),nb=el.querySelector(".nb");
    const nbBig=nb&&ns.length>1&&(side?nb.getBoundingClientRect().bottom>el.getBoundingClientRect().bottom:nb.offsetHeight>el.clientHeight*.5);
    if(nbBig)ns[0].classList.add("wbgone");else if(c.length>1)c[0].classList.add("wbgone");else if(ns.length>1)ns[0].classList.add("wbgone");else break}}
/* oʻqituvchida doska ekranning qolgan qismini, talabada butun ekran balandligini egallaydi (kamida 380px).
   Telefonda manzil satri chiqib-yashirinishi (kichik balandlik oʻzgarishi) doskani qayta qurmaydi. */
function boardSize(el,full){if(document.body.matches(".pj,.spj")){el.style.removeProperty("--wbh");el._vh=0;return}
  const w=innerWidth,vh=innerHeight;if(el._vh&&el._vw===w&&Math.abs(el._vh-vh)<160)return;el._vw=w;el._vh=vh;
  let top=el.getBoundingClientRect().top;for(let p=el.parentElement;p;p=p.parentElement)top+=p.scrollTop||0;
  const h=Math.round(Math.max(380,full?vh-20:Math.max(vh-top-26,vh*.6)))+"px";if(el.style.getPropertyValue("--wbh")!==h)el.style.setProperty("--wbh",h)}
function boardAuto(el,full){if(!el||el._fit)return;el._fit=1;el.classList.add("wbfit");let q=0,rs=false;
  const run=r=>{rs=rs||r;if(q)return;q=requestAnimationFrame(()=>{q=0;const x=rs;rs=false;boardSize(el,full);boardFit(el,x)})};
  const gone=r=>[...r.removedNodes].some(n=>n.nodeType===1&&(n.matches(".vc,.note")||n.querySelector(".vc,.note")));
  new MutationObserver(m=>run(m.some(r=>r.type==="attributes"||gone(r)))).observe(el,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["hidden","data-grid","data-skin","data-font"]});
  new ResizeObserver(()=>run(true)).observe(el);addEventListener("resize",()=>run(true));el.addEventListener("load",()=>run(false),true);run(true)}
