/* Oldindan tayyorlangan darslar: ustoz mavzu, maʼlumot va kitob beradi, AI bosqichlar va doska kartochkalarini tayyorlaydi.
   «Darsni boshlash» bosilganda dars jonli doskaga oʻtadi: bosqichlar eslatkichda, har bosqich kartochkalari oʻz vaqtida doskaga chiqadi. */
(function(){let PLANS=[];
  const meta=p=>p.steps+" bosqich · "+p.cards+" kartochka"+(p.minutes?" · "+p.minutes+" daq":"");
  async function loadPlans(){try{PLANS=await api("/plans")}catch(_){PLANS=[]}hintPlans();return PLANS}
  /* Darslarim: tepada tayyor darslar */
  async function drawPlans(){let w=$("#plw");if(!w){w=document.createElement("div");w.id="plw";$("#s-lessons").prepend(w)}
    await loadPlans();
    w.innerHTML='<div class="plw-h"><h2>Tayyorlangan darslar</h2><button class="btn primary sm" id="plnew">+ Darsni tayyorlash</button></div>'+
      (PLANS.length?'<div class="lgrid">'+PLANS.map(p=>'<div class="card lc plc" data-id="'+p.id+'">'+(p.subject?'<span class="pill">'+esc(p.subject)+"</span>":"")+
        '<h2 style="margin:10px 0 2px;font-size:17px">'+esc(p.topic)+'</h2><span class="muted" style="font-size:13px">'+meta(p)+(p.used?" · oʻtilgan":"")+"</span>"+
        '<div class="row" style="margin-top:12px"><button class="btn primary sm" data-go>▶ Darsni boshlash</button><button class="btn ghost sm" data-open>Koʻrish</button></div></div>').join("")+"</div>":
        '<div class="card empty-state plw-e"><b>Darsni oldindan tayyorlang</b><p class="muted">Mavzu, oʻz maʼlumotlaringiz va kitobni bering. AI dars bosqichlarini va doskaga chiqadigan kartochkalarni tayyorlaydi. Darsda bitta tugma bilan boshlaysiz.</p></div>')+
      '<h2 class="plw-s">Oʻtilgan darslar</h2>';
    $("#plnew").onclick=()=>newPlan();
    w.querySelectorAll(".plc").forEach(c=>{const id=+c.dataset.id;c.querySelector("[data-go]").onclick=()=>startById(id,c.querySelector("[data-go]"));c.querySelector("[data-open]").onclick=()=>openPlan(id)})}
  const _dl=drawLessons;drawLessons=async function(){await Promise.all([_dl(),drawPlans()])};
  /* yangi reja */
  async function newPlan(pre){pre=pre||{};const mats=[];
    const lm=(typeof PROF!=="undefined"&&PROF&&PROF.lesson_min)||80;
    sheet('<h2 style="margin:0 0 4px">Darsni tayyorlash</h2><p class="muted" style="margin:0 0 14px;font-size:13px">AI dars bosqichlarini va har bosqichda doskaga chiqadigan kartochkalarni tayyorlaydi. Keyin hammasini tahrirlashingiz mumkin.</p>'+
      '<form id="npf" class="npf"><label><span>Mavzu *</span><input class="inp" id="npt" required maxlength="120" placeholder="Masalan: Fotosintez" value="'+esc(pre.topic||"")+'"></label>'+
      '<div class="two" style="gap:10px"><label><span>Fan</span><input class="inp" id="nps" maxlength="60" placeholder="Biologiya" value="'+esc(pre.subject||"")+'"></label><label><span>Davomiyligi, daqiqa</span><input class="inp" id="npm" type="number" min="10" max="240" value="'+lm+'"></label></div>'+
      '<label><span>Maʼlumotlaringiz</span><textarea class="inp" id="npi" rows="6" maxlength="20000" placeholder="Reja, konspekt, taʼriflar, misollar yoki matnni shu yerga tashlang. AI avvalo shularga tayanadi."></textarea></label>'+
      '<div><span class="npl">Kitob va fayllar</span><label class="drop" id="npd"><input type="file" id="npf2" accept=".pdf,.docx,.txt,.md" multiple hidden><b>Shu dars uchun kitob yoki fayl yuklang</b><span class="muted">PDF, Word yoki matn · 15 MB gacha · dars tayyor boʻlgach oʻchiriladi</span></label><div id="npu"></div>'+
      '<div class="npm" id="npml">'+mats.map(m=>matRow(m,false)).join("")+"</div></div>"+
      '<p class="err" id="npe"></p><button class="btn primary" id="npg" style="width:100%">AI darsni tayyorlasin</button></form>',true);
    const up=async files=>{for(const f of files){const row=document.createElement("p");row.className="muted";row.textContent=f.name+" yuklanmoqda…";$("#npu").append(row);
      const fd=new FormData();fd.append("file",f,f.name);fd.append("temp","1");try{const m=await api("/materials",{method:"POST",body:fd});row.remove();$("#npml").insertAdjacentHTML("afterbegin",matRow(m,true))}catch(e){row.textContent=f.name+": "+e.message;row.style.color="var(--bad)"}}};
    $("#npf2").onchange=e=>up([...e.target.files]);const dz=$("#npd");dz.ondragover=e=>{e.preventDefault();dz.classList.add("over")};dz.ondragleave=()=>dz.classList.remove("over");dz.ondrop=e=>{e.preventDefault();dz.classList.remove("over");up([...e.dataTransfer.files])};
    $("#npf").onsubmit=async e=>{e.preventDefault();const b=$("#npg");b.disabled=true;$("#npe").textContent="";let s=0;b.textContent="AI tayyorlayapti…";const t=setInterval(()=>{s++;b.textContent="AI tayyorlayapti… "+s+" s"},1000);
      try{const p=await api("/plans",{method:"POST",body:{topic:$("#npt").value.trim(),subject:$("#nps").value.trim(),minutes:+$("#npm").value||0,info:$("#npi").value,material_ids:$$("#npml input:checked").map(i=>+i.value)}});
        clearInterval(t);toast("Dars tayyor");loadPlans();if($("#s-lessons").classList.contains("on"))drawPlans();showPlan(p)}
      catch(er){clearInterval(t);$("#npe").textContent=er.message;b.disabled=false;b.textContent="AI darsni tayyorlasin"}}}
  const matRow=(m,on)=>'<label class="ck"><input type="checkbox" value="'+m.id+'"'+(on?" checked":"")+'><span>'+esc(m.name)+' <small class="muted">'+fmtSize(m.size)+"</small></span></label>";
  /* rejani koʻrish va tahrirlash */
  async function openPlan(id){try{showPlan(await api("/plans/"+id))}catch(e){toast(e.message)}}
  function showPlan(p){const P=JSON.parse(JSON.stringify(p));
    const draw=()=>{sheet('<p class="eyebrow">'+esc(P.subject||"Dars")+(P.minutes?" · "+P.minutes+" daq":"")+'</p><input class="inp pv-t" id="pvt" value="'+esc(P.topic)+'" maxlength="120" aria-label="Mavzu">'+
      (P.goal?'<p class="muted" style="margin:6px 0 0">'+esc(P.goal)+"</p>":"")+
      '<div class="pv-acts"><button class="btn primary" id="pvgo">▶ Darsni boshlash</button><button class="btn sec" id="pvsv">Saqlash</button><button class="btn ghost" id="pvre">Qayta tayyorlash</button><button class="btn red" id="pvdl">Oʻchirish</button></div>'+
      P.steps.map((s,i)=>'<section class="pv-s" data-i="'+i+'"><div class="pv-sh"><b>'+(i+1)+'</b><input class="inp" data-f="name" value="'+esc(s.name)+'" maxlength="60" aria-label="Bosqich nomi"><input class="inp pv-m" data-f="min" type="number" min="0" max="240" value="'+(s.min||0)+'" aria-label="Daqiqa"><span class="muted">daq</span><button class="btn ghost sm" data-del-step title="Bosqichni oʻchirish">✕</button></div>'+
        '<textarea class="inp pv-say" data-f="say" rows="2" maxlength="400" placeholder="Oʻzingizga eslatma">'+esc(s.say||"")+"</textarea>"+
        (s.cards.length?'<div class="board mini pv-b" data-noi18n>'+s.cards.map((c,j)=>'<div class="pv-c">'+cardHTML(c)+'<button class="pv-x" data-c="'+j+'" title="Kartochkani olib tashlash" aria-label="Kartochkani olib tashlash">✕</button></div>').join("")+"</div>":'<p class="muted" style="font-size:13px;margin:6px 0 0">Bu bosqichda kartochka yoʻq: darsda gapirganingizda AI chizadi.</p>')+"</section>").join("")+
      ((P.questions||[]).length?'<h3 class="pv-h">Talabalarga savollar</h3><ul class="ul">'+P.questions.map(q=>"<li>"+esc(q)+"</li>").join("")+"</ul>":"")+
      ((P.homework||[]).length?'<h3 class="pv-h">Uyga vazifa</h3><ul class="ul">'+P.homework.map(q=>"<li>"+esc(q)+"</li>").join("")+"</ul>":""),true);
      const sync=()=>{P.topic=$("#pvt").value.trim()||P.topic;$$("#sheet .pv-s").forEach(sec=>{const s=P.steps[+sec.dataset.i];sec.querySelectorAll("[data-f]").forEach(f=>{s[f.dataset.f]=f.dataset.f==="min"?+f.value||0:f.value})})};
      $$("#sheet .pv-x").forEach(b=>b.onclick=()=>{sync();P.steps[+b.closest(".pv-s").dataset.i].cards.splice(+b.dataset.c,1);draw()});
      $$("#sheet [data-del-step]").forEach(b=>b.onclick=()=>{sync();if(P.steps.length<2)return toast("Kamida bitta bosqich qoladi");P.steps.splice(+b.closest(".pv-s").dataset.i,1);draw()});
      const save=async()=>{sync();const r=await api("/plans/"+P.id,{method:"PATCH",body:{topic:P.topic,steps:P.steps}});Object.assign(P,r);loadPlans();if($("#s-lessons").classList.contains("on"))drawPlans();return r};
      $("#pvsv").onclick=async()=>{try{await save();toast("Saqlandi")}catch(e){toast(e.message)}};
      $("#pvgo").onclick=async()=>{const b=$("#pvgo");b.disabled=true;try{await save();close();startPlan(P)}catch(e){toast(e.message);b.disabled=false}};
      $("#pvre").onclick=async()=>{const b=$("#pvre");if(!b.dataset.c){b.dataset.c=1;b.textContent="Bosqich va kartochkalar yangilanadi. Yana bosing";return}
        b.disabled=true;b.textContent="AI tayyorlayapti…";sync();try{Object.assign(P,await api("/plans/"+P.id,{method:"PATCH",body:{regen:true,topic:P.topic}}));toast("Qayta tayyorlandi");draw()}catch(e){toast(e.message);b.disabled=false;b.textContent="Qayta tayyorlash"}};
      $("#pvdl").onclick=async()=>{const b=$("#pvdl");if(!b.dataset.c){b.dataset.c=1;b.textContent="Rostdan oʻchirilsinmi? Yana bosing";return}
        try{await api("/plans/"+P.id,{method:"DELETE"});close();toast("Reja oʻchirildi");loadPlans();if($("#s-lessons").classList.contains("on"))drawPlans()}catch(e){toast(e.message)}}};
    draw()}
  async function startById(id,b){if(b)b.disabled=true;try{startPlan(await api("/plans/"+id))}catch(e){toast(e.message)}finally{if(b)b.disabled=false}}
  /* tayyor darsni jonli doskaga oʻtkazish */
  function startPlan(p){const busy=!S.demo&&(S.lines.length||S.cards.size||S.notes.length);
    if(busy&&!confirm("Doskadagi hozirgi dars tozalanib, «"+p.topic+"» boshlanadi. Davom etilsinmi?"))return;
    close();if(document.body.classList.contains("pj"))pjOff();reset();go("live");
    S.started=true;S.topic=p.topic;S.subject=p.subject||"";topic(p.topic);
    const t="Bugungi mavzu: «"+p.topic+"»";S.lines.push(t);const l=addLine();l.textContent=t;
    if(window.PLANUI)PLANUI.load(p);draw();api("/plans/"+p.id,{method:"PATCH",body:{used:true}}).then(loadPlans).catch(()=>{});
    toast("«"+p.topic+"» doskaga oʻtkazildi");$(".screens").scrollTop=0}
  /* boʻsh doskada: tayyor darslar */
  function hintPlans(){const h=$("#hint");if(!h)return;let b=$("#hplans");if(!b){b=document.createElement("div");b.id="hplans";b.className="hplans";h.append(b)}
    const ls=PLANS.filter(p=>!p.used).slice(0,3);b.hidden=!ls.length;
    b.innerHTML=ls.length?'<span>Tayyor darslaringiz:</span>'+ls.map(p=>'<button class="chip" data-pid="'+p.id+'">▶ '+esc(p.topic)+"</button>").join(""):"";
    b.querySelectorAll("[data-pid]").forEach(x=>x.onclick=()=>startById(+x.dataset.pid,x))}
  window.PLANS_UI={newPlan,openPlan,startPlan,load:loadPlans};
  const init=setInterval(()=>{if(!ME_ID)return;clearInterval(init);loadPlans()},400)})();
