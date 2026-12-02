/* Dars eslatkichi: faqat oʻqituvchi ekranida (talabalarga va proyektorga chiqmaydi).
   Bosqichlar: oʻqituvchi oʻzi yozadi yoki AI tuzadi (profildagi "Keyingi dars rejasi" bilan bir xil). */
(function(){const box=$("#plan");if(!box)return;
  const key=()=>"asista_plan_u"+ME_ID;let P=null,edit=false,tok0=S.tok;
  const save=()=>{try{localStorage.setItem(key(),JSON.stringify(P))}catch(_){}};
  const I={flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',redo:'<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/>',bulb:'<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    flask:'<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10"/>',pen:'<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    ask:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>',bars:'<path d="M4 20V13M10 20V8M16 20v-5M21 20H3"/>',
    home:'<path d="M3 11l9-7 9 7M5 10v10h14V10"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',atom:'<circle cx="12" cy="12" r="1.5"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-60 12 12)"/>',globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',book:'<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5"/>',calc:'<path d="M5 7h6M8 4v6M14 7h5M5 16l5 5M10 16l-5 5M14 16h5M14 20h5"/>',leaf:'<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15M5 19l8-8"/>',dot:'<circle cx="12" cy="12" r="3"/>'};
  const RULES=[[/kirish|salom|tashkil|boshla|motiv|davomat/i,"flag"],[/takror|oldingi|esla/i,"redo"],[/uy.?(ga)?.?vazifa|uyga/i,"home"],[/xulosa|yakun|mustahkam|refleks/i,"bars"],
    [/savol|test|soʻrov|so'rov|nazorat|baho|tekshir|viktorina|quiz/i,"ask"],[/misol|tajriba|amaliy|laborator|jarayon|namoyish|eksperiment/i,"flask"],
    [/mashq|topshiriq|guruh|juft|yozma|ishla/i,"pen"],[/yorugʻ|yorug'|quyosh|nur/i,"sun"],[/fotosintez|oʻsimlik|o'simlik|hujayra|barg|biolog|tabiat/i,"leaf"],[/atom|molekula|kimyo|elektron|modda/i,"atom"],[/xarita|geograf|dunyo|davlat|tarix|qitʼa/i,"globe"],[/formula|tenglama|hisobla|masala|teorema|kasr|son/i,"calc"],[/matn|oʻqish|o'qish|lugʻat|adabiyot|sheʼr|kitob|grammatika/i,"book"],[/tushuntir|yangi|nazariya|asosiy|mavzu|taʼrif|ta'rif|tushuncha/i,"bulb"]];
  const ico=t=>{const r=RULES.find(r=>r[0].test(t));return'<svg viewBox="0 0 24 24" aria-hidden="true">'+I[r?r[1]:"dot"]+"</svg>"};
  const mm=s=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
  const EYE='<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    EYEX='<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    PEN='<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
  function draw(){const st=P&&P.steps&&P.steps.length;box.classList.toggle("shut",!!(P&&P.hide));
    box.innerHTML='<div class="plh"><h3>Dars eslatkichi <small>(Ustoz uchun)</small></h3>'+(st&&!edit?'<button class="plb" id="ple" title="Tahrirlash" aria-label="Tahrirlash">'+PEN+"</button>":"")+
      '<button class="plb" id="plx" title="'+(P&&P.hide?"Koʻrsatish":"Yashirish")+'" aria-label="'+(P&&P.hide?"Koʻrsatish":"Yashirish")+'" aria-pressed="'+!!(P&&P.hide)+'">'+(P&&P.hide?EYEX:EYE)+"</button></div>"+
      (P&&P.hide?"":edit||!st?form():list());
    $("#plx").onclick=()=>{P=P||{steps:[],cur:0,at:0};P.hide=!P.hide;save();draw()};
    if($("#ple"))$("#ple").onclick=()=>{edit=true;draw()};
    if(P&&P.hide)return;
    if(edit||!st){$("#pls").onclick=()=>{const steps=$("#plt").value.split("\n").map(l=>l.trim()).filter(Boolean).slice(0,12).map(l=>{const m=l.match(/^(.*?)[\s—–:-]+(\d{1,3})\s*(daq|daqiqa|min)?\.?$/i);return{name:(m?m[1]:l).replace(/^\d+[.)]\s*/,"").slice(0,60),min:m?Math.min(180,+m[2]):0}}).filter(s=>s.name);
        if(!steps.length){toast("Kamida bitta bosqich yozing");return}P={...(P||{}),steps:steps.map((s,i)=>({...((P&&P.steps&&P.steps.find(o=>o.name===s.name))||{}),...s})),cur:Math.min((P&&P.cur)||0,steps.length-1),at:S.secs,topic:(P&&P.topic)||""};edit=false;save();draw()};
      $("#pla").onclick=aiPlan;if($("#plc"))$("#plc").onclick=()=>{edit=false;draw()};return}
    box.querySelectorAll(".pst").forEach(b=>b.onclick=()=>{const i=+b.dataset.i;if(i!==P.cur){P.cur=i;P.at=S.secs}show(i);save();draw()});
    $("#pln").onclick=()=>{if(P.cur<P.steps.length-1){P.cur++;P.at=S.secs;show(P.cur)}else P.cur=P.steps.length;save();draw()};tick()}
  function form(){const v=P&&P.steps?P.steps.map(s=>s.name+(s.min?" — "+s.min:"")).join("\n"):"";
    return'<p class="plm">Har qatorga bitta bosqich, oxiriga daqiqasini yozing.</p><textarea class="inp" id="plt" rows="5" placeholder="Kirish — 5\nTakrorlash — 5\nYangi mavzu — 15\nMashq — 10\nXulosa — 5">'+esc(v)+"</textarea>"+
      '<div class="plr"><button class="btn primary sm" id="pls">Saqlash</button><button class="btn sec sm" id="pla">AI tuzsin</button>'+(P&&P.steps&&P.steps.length?'<button class="btn ghost sm" id="plc">Bekor</button>':"")+"</div>"}
  function list(){const n=P.steps.length,done=P.cur>=n;
    return(P.topic?'<p class="plm"><span data-noi18n>'+esc(P.topic)+"</span>"+(P.steps.some(s=>s.min)?" · "+P.steps.reduce((a,s)=>a+(s.min||0),0)+" daq":"")+"</p>":"")+'<ol class="plo">'+P.steps.map((s,i)=>
      '<li class="'+(i<P.cur?"done":i===P.cur?"cur":"")+'"><button class="pst" data-i="'+i+'"'+(i===P.cur?' aria-current="step"':"")+'><span class="pic">'+ico(s.name)+'</span><span class="pnm">'+esc(s.name)+'</span>'+
      (i<P.cur?'<svg class="pok" viewBox="0 0 24 24" aria-label="bajarildi"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>':i===P.cur?'<span class="ptm" id="ptm"></span>':s.min?'<span class="pmn">'+s.min+" daq</span>":"")+"</button>"+(i===P.cur&&(s.say||(s.cards||[]).length)?'<p class="psay">'+(s.say?esc(s.say):"")+((s.cards||[]).length?' <em>'+s.cards.length+" ta kartochka doskada</em>":"")+"</p>":"")+"</li>").join("")+"</ol>"+
      '<button class="btn '+(done?"ghost":"sec")+' sm pnx" id="pln"'+(done?" disabled":"")+">"+(done?"Reja bajarildi ✓":P.cur===n-1?"Yakunlash":"Keyingi bosqich")+"</button>"}
  async function aiPlan(){const b=$("#pla"),t=(S.topic||(P&&P.topic)||"").trim()||(prompt("Dars mavzusi:")||"").trim();if(!t)return;
    b.disabled=true;b.textContent="AI tuzyapti…";
    try{const r=await api("/prepare",{method:"POST",body:{topic:t}});if(typeof PREP!=="undefined")PREP=r;use(r.plan,true);toast("Reja tayyor")}catch(e){toast(e.message);b.disabled=false;b.textContent="AI tuzsin"}}
  function use(p,force){if(!p||!(p.segments||[]).length)return;if(P&&P.steps&&P.steps.length&&!force)return;
    P={steps:p.segments.map(s=>({name:s.name,min:s.min})),cur:0,at:S.secs,topic:p.topic||"",hide:!!(P&&P.hide)};edit=false;save();draw()}
  /* har bosqich doskada oʻz sahifasi: bosqich bosilsa yoki doskada oldinga/orqaga qilinsa — oʻsha sahifa ochiladi */
  function show(i,fromBoard){const s=P&&P.steps[i];if(!s)return;if(!fromBoard&&S.pages<P.steps.length)S.pages=P.steps.length;if(!fromBoard)goPage(i,true);
    P.shown=P.shown||[];if(P.shown.includes(i)||!(s.cards||[]).length)return;P.shown.push(i);S.started=true;
    const tok=S.tok,have=new Set([...S.cards.values()].filter(x=>x.c.pg===i).map(x=>x.c.title));s.cards.filter(c=>!have.has(c.title)).forEach((c,j)=>setTimeout(()=>{if(tok===S.tok)addCard({...JSON.parse(JSON.stringify(c)),pg:i})},j*450))}
  window.onBoardPage=i=>{if(!P||!P.steps||!P.steps.length||i>=P.steps.length)return;if(i!==P.cur){P.cur=i;P.at=S.secs}show(i,true);save();if(!edit&&!P.hide)draw()};
  /* tayyor darsni boshlash: bosqichlar va kartochkalar */
  window.PLANUI={load(p){tok0=S.tok;edit=false;P={steps:p.steps.map(s=>({name:s.name,min:s.min,say:s.say||"",cards:s.cards||[]})),cur:0,at:S.secs,topic:p.topic||"",pid:p.id,shown:[],hide:!!(P&&P.hide)};
    show(0);save();draw()}};
  function tick(){if(!P||!P.steps||P.hide||edit)return;if(S.tok!==tok0){tok0=S.tok;if(!S.started){P.cur=0;P.at=0;P.shown=[];save();draw();return}} /* «Tozalash» yoki dars saqlandi: reja boshidan */
    if(S.secs<(P.at||0))P.at=S.secs;
    const e=$("#ptm"),s=P.steps[P.cur];if(!e||!s)return;const t=S.secs-(P.at||0),over=s.min&&t>s.min*60;
    e.textContent=s.min?mm(t)+" / "+s.min+" daq":mm(t);e.classList.toggle("over",!!over);$("#pln").classList.toggle("nudge",!!over)}
  setInterval(tick,1000);
  const init=setInterval(()=>{if(!ME_ID)return;clearInterval(init);try{P=JSON.parse(localStorage.getItem(key())||"null")}catch(_){}draw();
    if(!P||!(P.steps||[]).length)api("/prepare").then(r=>use(r.plan)).catch(()=>{})},300)})();
