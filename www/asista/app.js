/* ASISTA frontend: nutq -> /api/analyze -> doska kartochkalari; dars natijasi, arxiv, qidiruv backendda. */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const API="/asista/api";
async function api(path,opt={}){
  const o={...opt,headers:{...(opt.headers||{})}};
  if(o.body&&!(o.body instanceof FormData)){o.headers["Content-Type"]="application/json";o.body=JSON.stringify(o.body)}
  const r=await fetch(API+path,o);const d=await r.json().catch(()=>({error:"Server javobi notoʻgʻri"}));
  if(r.status===401&&!path.startsWith("/auth/"))showAuth();
  if(!r.ok)throw Object.assign(new Error(d.error||("HTTP "+r.status)),{status:r.status});return d}
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.i);toast.i=setTimeout(()=>t.classList.remove("on"),2600)}
const MON=["yan","fev","mar","apr","may","iyun","iyul","avg","sen","okt","noy","dek"];
const fmtDate=ts=>{const d=new Date(ts*1000),L=(window.I18N&&I18N.lang)||"uz";if(L!=="uz")try{return d.toLocaleDateString(L==="ru"?"ru-RU":"en-GB",{day:"numeric",month:"short",year:"numeric"})}catch(_){}return d.getDate()+"-"+MON[d.getMonth()]+" "+d.getFullYear()};
const fmtDur=s=>Math.max(1,Math.round(s/60))+" daq";

const S={pg:0,pages:1,run:false,tok:0,secs:0,started:false,demo:false,lines:[],buf:[],busy:false,notes:[],kw:new Set(),cards:new Map(),topic:"",subject:"",vis:0};
function hl(t){let h=esc(t);const ws=[...S.kw].filter(w=>w.length>2).sort((a,b)=>b.length-a.length).slice(0,40);
  if(!ws.length)return h;const re=new RegExp("("+ws.map(w=>esc(w).replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|")+")","gi");
  return h.replace(re,"<mark>$1</mark>")}

/* ---------- navigation ---------- */
const TT={live:"Jonli dars",lessons:"Darslarim",groups:"Guruhlar",inbox:"Talabalar xabarlari",kb:"Bilimlar bazasi",admin:"Rahbariyat paneli",profile:"Profil"};let ROLE="teacher";
function go(n){$$(".screen").forEach(s=>s.classList.toggle("on",s.id==="s-"+n));$$(".nav").forEach(b=>b.classList.toggle("on",b.dataset.go===n));
  $("#ttl").textContent=TT[n];$("#stat").style.display=n==="live"?"":"none";$("#pjb").style.display=$("#lyb").style.display=n==="live"?"":"none";
  if(location.hash.slice(1)!==n)history.replaceState(null,"","#"+n);$(".screens").scrollTop=0;
  if(n==="lessons")drawLessons();if(n==="kb")searchKB();if(n==="profile")drawProfile();if(n!=="inbox"&&typeof CHATT!=="undefined"&&CHATT)CHATT.leave();if(n==="admin")drawAdmin();if(n==="inbox")drawInbox();if(n==="groups")drawGroups()}
$$(".nav").forEach(b=>b.onclick=()=>go(b.dataset.go));
$("#theme").onclick=()=>window.ASISTA_THEME&&ASISTA_THEME();

/* ---------- live lesson state ---------- */
function ai(t){$("#aist").textContent=t}
function idle(){ai(S.run?"Tinglayapman":S.started&&S.demo?"Toʻxtatildi":"Kutilmoqda")}
function draw(){idle();$("#go").innerHTML='<svg class="bi bi-play" viewBox="0 0 24 24" fill="currentColor"><path d="'+(S.demo&&S.run?"M7 5h3v14H7zM14 5h3v14h-3z":"M8 5l11 7-11 7z")+'"/></svg>'+(S.demo&&S.run?"Toʻxtatish":S.demo?"Davom etish":"Namuna dars");$("#speech").classList.toggle("running",S.run);
  const s=$("#stat");const paused=S.started&&!S.run&&S.demo;s.textContent=S.run?"Dars davom etmoqda":paused?"Toʻxtatildi":"Tayyor";s.className="pill"+(S.run?" ok":paused?" warn":"")}
function addLine(){const tr=$("#tr");tr.querySelector(".empty")?.remove();const p=document.createElement("p");tr.append(p);tr.scrollTop=tr.scrollHeight;return p}
const sleep=(ms,k)=>new Promise(r=>{let t=0;const i=setInterval(()=>{if(k!==S.tok){clearInterval(i);return r()}if(!S.run)return;t+=50;if(t>=ms){clearInterval(i);r()}},50)});
setInterval(()=>{if(S.run){S.secs++;$("#timer").textContent=String(Math.floor(S.secs/60)).padStart(2,"0")+":"+String(S.secs%60).padStart(2,"0")}},1000);

/* namuna dars: oldindan yozilgan nutq, lekin vizuallarni AI chizadi */
const LINES=["Bugun fotosintez jarayonini koʻrib chiqamiz.","Fotosintez bu oʻsimliklar yorugʻlik energiyasi yordamida organik modda hosil qilish jarayonidir.","Jarayon xloroplastlarda kechadi, unda xlorofill yorugʻlikni yutadi.","Avval yorugʻlik bosqichi: suv parchalanadi va kislorod ajralib chiqadi.","Keyin qorongʻulik bosqichi: karbonat angidrid glyukozaga aylanadi.","Umumiy tenglama: olti molekula karbonat angidrid va olti molekula suvdan bir molekula glyukoza va olti molekula kislorod hosil boʻladi.","Hayotiy misol: xonadagi gullar kunduzi kislorod chiqaradi, shuning uchun ularni yorugʻ joyga qoʻyamiz."];
async function lesson(k){
  for(const line of LINES){if(k!==S.tok)return;const p=addLine(),w=line.split(" ");
    for(let i=0;i<w.length;i++){p.textContent=w.slice(0,i+1).join(" ");$("#tr").scrollTop=1e5;await sleep(110,k);if(k!==S.tok)return}
    p.innerHTML=hl(line);heard(line,true);await sleep(4200,k)}
  if(k===S.tok){S.run=false;draw();toast("Namuna dars tugadi. «Darsni tugatish» ni bosing.")}}
$("#go").onclick=()=>{if(recOn)micStop();if(!S.demo){S.demo=true;S.started=true;S.run=true;lesson(S.tok)}else S.run=!S.run;draw()};
/* haqiqiy dars boshlanganda namuna dars doskasi toʻliq tozalanadi — talabalarga namuna kartochkalari bormasin */
function endDemo(){if(S.demo)reset()}
function reset(){if(recOn)micStop();clearDraft();S.tok++;Object.assign(S,{run:false,started:false,demo:false,secs:0,lines:[],buf:[],busy:false,notes:[],kw:new Set(),topic:"",subject:"",vis:0});
  $("#timer").textContent="00:00";$("#tr").innerHTML='<p class="empty">Nutq shu yerda matnga aylanadi.</p>';
  $("#notes").innerHTML='<span class="muted">Asosiy fikrlar dars davomida shu yerga yigʻiladi.</span>';clearChart();$("#cards").innerHTML="";S.cards.clear();S.pg=0;S.pages=1;
  {const w=$("#wbt");clearInterval(w._w);w.textContent="";delete w.dataset.t}bc();draw()}
$("#rs").onclick=reset;
$("#f").onsubmit=e=>{e.preventDefault();const v=$("#say").value.trim();if(!v)return;$("#say").value="";typed(v)};
function typed(v){endDemo();S.started=true;const p=addLine();p.innerHTML=hl(v);heard(v,true,p)}
$$("[data-say]").forEach(b=>b.onclick=()=>typed(b.dataset.say));

/* ---------- AI pipeline: matn -> /analyze -> doska ---------- */
let flushT;
/* p berilsa — oʻqituvchi ataylab yuborgan matn: alohida soʻrov boʻlib ketadi va albatta kartochka chiqadi */
function heard(t,now,p){t=t.trim();if(!t)return;S.lines.push(t);S.buf.push({t,p,ctx:S.lines.slice(-9,-1)});
  clearTimeout(flushT);const words=S.buf.map(x=>x.t).join(" ").split(/\s+/).length;if(now||words>=14)flush();else flushT=setTimeout(flush,2500)}
async function flush(){if(!S.buf.length)return;if(S.busy&&S.busyTok===S.tok){clearTimeout(flushT);flushT=setTimeout(flush,700);return}
  let n=1;if(!S.buf[0].p)while(n<S.buf.length&&!S.buf[n].p)n++;
  const part=S.buf.splice(0,n),text=part.map(x=>x.t).join(" "),p=part[0].p,tok=S.tok;S.busy=true;if(p)p.classList.add("wait");S.busyTok=tok;ai("Tahlil qilyapman");
  const ask=()=>api("/analyze",{method:"POST",body:{text,must:!!p,context:part[0].ctx,board:boardTitles(),topic:S.topic}});
  try{let r;try{r=await ask()}catch(e){if(tok!==S.tok)return;await new Promise(ok=>setTimeout(ok,4000));if(tok!==S.tok)return;r=await ask()}
    if(tok===S.tok){apply(r);if(p&&!(r.cards||[]).length)retryBtn(p,text)}}
  catch(e){if(tok===S.tok){p?retryBtn(p,text):localTrigger(text);toast("AI: "+e.message)}}
  finally{if(p)p.classList.remove("wait");if(S.busyTok===tok)S.busy=false;if(tok===S.tok){setTimeout(idle,1500);if(S.buf.length)flush()}}}
function retryBtn(p,text){const b=document.createElement("button");b.className="btn sec sm";b.style.marginLeft="8px";b.textContent="Qayta yuborish";
  b.onclick=()=>{b.remove();S.buf.push({t:text,p,ctx:S.lines.slice(-9)});flush()};p.append(b)}
function apply(r){const tok=S.tok;if(r.topic&&!S.topic){S.topic=r.topic;S.subject=r.subject||"";topic(r.topic)}
  (r.keywords||[]).forEach(k=>S.kw.add(String(k).toLowerCase()));(r.notes||[]).forEach(note);
  if((r.cards||[]).length)ai("Chizyapman");(r.cards||[]).forEach((c,i)=>setTimeout(()=>{if(tok===S.tok)addCard(c)},i*500))}
function boardTitles(){const t=[...S.cards.values()].map(x=>x.c.title);if(!$("#chartc").hidden)t.push("Talab va taklif grafigi");return t}
function note(t){if(!t||S.notes.includes(t))return;S.notes.push(t);const b=$("#notes");if(S.notes.length===1)b.innerHTML="";const d=document.createElement("div");d.className="note";b.append(d);write(d,t,22)}
function write(el,txt,sp){txt=tex(txt);clearInterval(el._w);if(matchMedia("(prefers-reduced-motion:reduce)").matches){el.textContent=txt;return}el.textContent="";el.classList.add("wr");let i=0;el._w=setInterval(()=>{i++;el.textContent=txt.slice(0,i);if(i>=txt.length){clearInterval(el._w);el.classList.remove("wr")}},sp||28)}
function topic(t){const w=$("#wbt");if(w.dataset.t)return;w.dataset.t=t;write(w,t,50)}

/* AI ishlamasa: kalit soʻzlar boʻyicha oddiy rejim */
/* AI ishlamasa: aytilgan gap "Muhim fikrlar"ga yoziladi (hech qaysi fanga bogʻliq emas) */
function localTrigger(t){const x=String(t).trim();if(x.length>12)note(x.length>160?x.slice(0,157)+"…":x)}

/* ---------- kartochkalar ---------- */
let cid=0;
function addCard(c,old){if(c.type==="supply_demand"){sdChart();return}
  const el=old||document.createElement("div");el.className="vc";el.dataset.k=c.type;
  el.innerHTML='<header><span>'+esc(c.label||"")+'</span><button class="btn sec sm" data-r>Qayta yaratish</button><button class="btn red sm" data-d>Oʻchirish</button></header><b>'+esc(c.title)+"</b>"+(c.text?"<p>"+esc(c.text)+"</p>":"")+body(c)+srcHTML(c);
  if(!old){if(c.pg==null)c.pg=S.pg;if(c.pg>=S.pages)S.pages=c.pg+1;$("#cards").append(el);S.vis++}else c.pg=S.cards.get(old._id)?.c.pg??S.pg;
  el.hidden=c.pg!==S.pg;
  const id=old?old._id:++cid;el._id=id;S.cards.set(id,{el,c});
  const b=el.querySelector(":scope>b"),p=el.querySelector(":scope>p");if(b){write(b,c.title||"",26);if(p){p.textContent="";setTimeout(()=>write(p,c.text,14),(c.title||"").length*26+150)}}
  el.querySelector("[data-r]").onclick=()=>regen(id);
  el.querySelector("[data-d]").onclick=()=>{el.remove();S.cards.delete(id);bc()};bc()}
async function regen(id){const it=S.cards.get(id);if(!it)return;const btn=it.el.querySelector("[data-r]");btn.disabled=true;btn.textContent="…";ai("Qayta chizyapman");
  try{const r=await api("/analyze",{method:"POST",body:{text:"Doskadagi «"+it.c.title+"» kartochkasini boshqacha koʻrinishda yoki yangi misol bilan qayta yarat. Aynan 1 ta kartochka qaytar.",context:S.lines.slice(-6),board:boardTitles().filter(t=>t!==it.c.title),topic:S.topic}});
    const c=(r.cards||[]).find(x=>x.type!=="supply_demand");if(c){addCard(c,it.el);toast("Yangi variant chizildi")}else{btn.disabled=false;btn.textContent="Qayta yaratish";toast("Yangi variant topilmadi")}}
  catch(e){btn.disabled=false;btn.textContent="Qayta yaratish";toast(e.message)}finally{idle()}}
function bc(){const n=(!$("#chartc").hidden?1:0)+S.cards.size;$("#hint").hidden=n>0;pgUI()}
/* ---------- doska sahifalari: prezentatsiyadek oldinga / orqaga (tugma, ← →, PageUp/PageDown — pult) ---------- */
function goPage(i,quiet){i=Math.max(0,Math.min(S.pages-1,i));const ch=i!==S.pg;S.pg=i;S.cards.forEach(x=>x.el.hidden=x.c.pg!==i);pgUI();
  if(ch&&!quiet&&window.onBoardPage)onBoardPage(i);if(ch)$("#board").scrollTop=0}
function newPage(){S.pages++;goPage(S.pages-1)}
function pgUI(){$$(".pgr").forEach(p=>{p.querySelector(".pgn").textContent=(S.pg+1)+" / "+S.pages;p.querySelector(".pgp").disabled=S.pg<=0;p.querySelector(".pgx").disabled=S.pg>=S.pages-1})}
const PGHTML='<button type="button" class="pgp" title="Oldingi sahifa (←)" aria-label="Oldingi sahifa"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><span class="pgn" aria-live="polite">1 / 1</span>'+
  '<button type="button" class="pgx" title="Keyingi sahifa (→)" aria-label="Keyingi sahifa"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>'+
  '<button type="button" class="pga" title="Yangi boʻsh sahifa" aria-label="Yangi sahifa"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>';
$$(".pgr").forEach(p=>{p.innerHTML=PGHTML;p.querySelector(".pgp").onclick=()=>goPage(S.pg-1);p.querySelector(".pgx").onclick=()=>goPage(S.pg+1);p.querySelector(".pga").onclick=newPage});

/* ---------- interaktiv talab-taklif grafigi ---------- */
const X=q=>50+q*3.4,Y=p=>220-p*2,cl=v=>Math.max(14,Math.min(214,v));
function setL(id,p0,p1){const l=$(id);l.setAttribute("x1",X(0));l.setAttribute("y1",Y(p0));l.setAttribute("x2",X(100));l.setAttribute("y2",Y(p1))}
function upd(){const d=+$("#sd").value,s=+$("#ss").value;setL("#ld",90+d,10+d);setL("#ls",10-s,70-s);
  const q=(80+d+s)/1.4,p=90+d-.8*q;$("#eqv").setAttribute("x1",X(q));$("#eqv").setAttribute("x2",X(q));$("#eqv").setAttribute("y1",Y(p));$("#eqv").setAttribute("y2",220);
  $("#eqh").setAttribute("x1",50);$("#eqh").setAttribute("x2",X(q));$("#eqh").setAttribute("y1",Y(p));$("#eqh").setAttribute("y2",Y(p));
  $("#eqc").setAttribute("cx",X(q));$("#eqc").setAttribute("cy",Y(p));$("#eqt").setAttribute("x",X(q)+10);$("#eqt").setAttribute("y",Y(p)-10);$("#eqt").textContent="Muvozanat";
  $("#td").setAttribute("x",394);$("#td").setAttribute("y",cl(Y(10+d)+4));$("#ts").setAttribute("x",394);$("#ts").setAttribute("y",cl(Y(70-s)+4));
  $("#td").style.opacity=$("#ld").classList.contains("on")?1:0;$("#ts").style.opacity=$("#ls").classList.contains("on")?1:0;
  $("#eqinfo").textContent=$("#eqg").classList.contains("on")?"Muvozanat: narx "+p.toFixed(0)+", miqdor "+q.toFixed(0)+" (shartli birlik)":"Muvozanat paydo boʻlishini kuting"}
$("#sd").oninput=upd;$("#ss").oninput=upd;
function chart(){if($("#chartc").hidden)S.vis++;$("#chartc").hidden=false;upd();bc()}
function clearChart(){["#ld","#ls","#eqg"].forEach(i=>$(i).classList.remove("on"));$("#sd").value=0;$("#ss").value=0;$("#chartc").hidden=true;upd()}
function lineOn(id){chart();requestAnimationFrame(()=>requestAnimationFrame(()=>{$(id).classList.add("on");upd()}))}
function sdChart(){lineOn("#ld");setTimeout(()=>lineOn("#ls"),400);setTimeout(()=>{$("#eqg").classList.add("on");upd()},1200)}
$("#reg").onclick=()=>{const was=["#ld","#ls","#eqg"].filter(i=>$(i).classList.contains("on"));was.forEach(i=>$(i).classList.remove("on"));$("#sd").value=0;$("#ss").value=0;upd();was.forEach((i,n)=>setTimeout(()=>{$(i).classList.add("on");upd()},250+n*500));toast("Grafik qayta chizildi")};
$("#del").onclick=()=>{clearChart();bc();toast("Grafik oʻchirildi")};

/* ---------- mikrofon: AI (Whisper) yoki brauzer ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let recOn=false,rec=null,interim=null,stream=null,mr=null,chunkT=null,actx=null,an=null,peak=0,raf=0;
const MICSVG='<span class="ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg></span>';
function micUI(){const b=$("#mic");b.classList.toggle("live",recOn);b.innerHTML=recOn?'<span class="ico"><span class="rdot"></span></span>Tinglanmoqda · toʻxtatish':MICSVG+"Darsni boshlash"}
function micStop(){recOn=false;try{rec&&rec.stop()}catch(_){}rec=null;interim=null;clearTimeout(chunkT);try{mr&&mr.state!=="inactive"&&mr.stop()}catch(_){}
  clearInterval(vadT);seg=null;stream&&stream.getTracks().forEach(t=>t.stop());stream=null;cancelAnimationFrame(raf);$("#speech").classList.remove("metered");try{actx&&actx.close()}catch(_){}actx=null;micUI();S.run=false;draw()}
const spEl=document.getElementById("speech");
function meter(){const a=new Float32Array(an.fftSize);an.getFloatTimeDomainData(a);let m=0;for(const v of a)m=Math.max(m,Math.abs(v));peak=Math.max(peak,m);spEl.style.setProperty("--lvl",Math.min(1,m*3).toFixed(2));raf=requestAnimationFrame(meter)}
async function whisperStart(){if(!navigator.mediaDevices||!window.MediaRecorder)throw new Error("Brauzer audio yozishni qoʻllamaydi");
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  actx=new (window.AudioContext||window.webkitAudioContext)();an=actx.createAnalyser();an.fftSize=1024;actx.createMediaStreamSource(stream).connect(an);spEl.classList.add("metered");meter();recOn=true;loopRec()}
const MIME=["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus","audio/mp4"].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(m))||"";
/* gap boʻlaklari pauzada kesiladi (soʻz oʻrtasidan emas): jimlik ≥0.75 s yoki 18 s dan oshsa */
let vadT=0,seg=null,floor=.01;
function vadLevel(){const a=new Float32Array(an.fftSize);an.getFloatTimeDomainData(a);let q=0;for(const v of a)q+=v*v;return Math.sqrt(q/a.length)}
function loopRec(){if(!recOn||!stream)return;const r=new MediaRecorder(stream,MIME?{mimeType:MIME}:{}),parts=[],g={r,t0:Date.now(),last:0,spoke:0,pk:0};seg=g;
  r.ondataavailable=e=>e.data.size&&parts.push(e.data);
  r.onstop=()=>{const blob=new Blob(parts,{type:r.mimeType||MIME||"audio/webm"});if(g.spoke>=250&&blob.size>3000)sendChunk(blob)};
  r.start();mr=r;clearInterval(vadT);vadT=setInterval(vadTick,50)}
function vadTick(){const g=seg;if(!recOn||!g||!an){clearInterval(vadT);return}const now=Date.now(),l=vadLevel(),age=now-g.t0;
  floor=l<floor?floor*.9+l*.1:floor*.998+l*.002;const th=Math.max(.012,floor*2.6);peak=Math.max(peak,l);
  if(l>th){g.spoke+=50;g.last=now}
  const cut=age>18000||(g.spoke>=250&&now-g.last>750&&age>1200)||(!g.spoke&&age>12000);
  if(cut){loopRec();try{g.r.state!=="inactive"&&g.r.stop()}catch(_){}}}
async function sendChunk(blob){const tok=S.tok,p=addLine();p.className="pend";p.textContent="…";const fd=new FormData();
  fd.append("audio",blob,"chunk."+(blob.type.includes("mp4")?"mp4":blob.type.includes("ogg")?"ogg":"webm"));fd.append("lang",$("#lang").value);fd.append("prompt",(S.topic?S.topic+". ":"")+S.lines.slice(-3).join(" "));
  try{const r=await api("/stt",{method:"POST",body:fd});if(tok!==S.tok)return p.remove();if(r.text){p.className="";p.innerHTML=hl(r.text);heard(r.text)}else p.remove()}
  catch(e){p.remove();toast("Nutq: "+e.message)}}
function browserStart(){if(!SR)throw new Error("Bu brauzer ovozni tanimaydi. «AI (Whisper)» ni tanlang");rec=new SR();rec.lang=$("#lang").value;rec.continuous=true;rec.interimResults=true;
  rec.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i],t=r[0].transcript.trim();if(!t)continue;if(!interim)interim=addLine();
    if(r.isFinal){interim.innerHTML=hl(t);interim=null;heard(t)}else{interim.textContent=t;$("#tr").scrollTop=1e5}}};
  rec.onerror=e=>{if(e.error==="not-allowed"||e.error==="service-not-allowed"){toast("Mikrofonga ruxsat berilmadi");micStop()}};
  rec.onend=()=>{if(recOn)try{rec.start()}catch(_){}};rec.start();recOn=true}
$("#mic").onclick=async()=>{if(recOn)return micStop();endDemo();
  try{if($("#engine").value==="browser")browserStart();else await whisperStart();S.started=true;S.run=true;draw();micUI();toast("Gapiring — AI tinglab, doskaga chizadi")}
  catch(e){recOn=false;micUI();toast(e.name==="NotAllowedError"?"Mikrofonga ruxsat berilmadi":e.message)}};
$("#lang").onchange=$("#engine").onchange=()=>{if(recOn){micStop();$("#mic").click()}};

/* ---------- dars yakuni ---------- */
function sheet(h,wide){const e=$("#sheet");e.classList.toggle("wide",!!wide);e.innerHTML=h;e.scrollTop=0;$("#ov").classList.add("on")}
function close(){$("#ov").classList.remove("on")}
$("#ov").onclick=e=>{if(e.target.id==="ov")close()};
addEventListener("keydown",e=>{if(e.key==="Escape"){close();if(document.body.classList.contains("pj")&&!document.fullscreenElement)pjOff()}});
/* proyektor rejimi: butun ekran, faqat doska, boshqaruv paneli oʻzi yashirinadi */
let pjIdle=0;
function pjWake(){const b=document.body;if(!b.classList.contains("pj"))return;b.classList.remove("pj-idle");clearTimeout(pjIdle);pjIdle=setTimeout(()=>b.classList.add("pj-idle"),3000)}
let PJFIT=null;
function pjOn(){if(window.FX){PJFIT=PJFIT||FX.fit($("#board"),$(".screens"),.45);setTimeout(()=>PJFIT.start(),60)}const b=document.body;if(!$("#s-live").classList.contains("on"))go("live");close();b.classList.add("pj");$(".screens").scrollTop=0;pjWake();
  const el=document.documentElement;if(el.requestFullscreen)el.requestFullscreen({navigationUI:"hide"}).catch(()=>{});else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();
  try{screen.orientation&&screen.orientation.lock&&matchMedia("(max-width:860px)").matches&&screen.orientation.lock("landscape").catch(()=>{})}catch(_){}}
function pjOff(){if(PJFIT)PJFIT.stop();document.body.classList.remove("pj","pj-idle");clearTimeout(pjIdle);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});try{screen.orientation&&screen.orientation.unlock&&screen.orientation.unlock()}catch(_){}}
$("#pjb").onclick=()=>document.body.classList.contains("pj")?pjOff():pjOn();
$("#pjx").onclick=pjOff;$("#pjmic").onclick=()=>{$("#mic").click();pjWake()};
document.addEventListener("fullscreenchange",()=>{if(!document.fullscreenElement&&document.body.classList.contains("pj"))pjOff()});
["mousemove","pointerdown","touchstart","keydown"].forEach(ev=>addEventListener(ev,pjWake,{passive:true}));
setInterval(()=>{if(!document.body.classList.contains("pj"))return;$("#pjt").textContent=$("#timer").textContent;$("#pjmic").classList.toggle("live",recOn);
  const v=$("#pjv");v.hidden=!LIVE;if(LIVE)v.textContent=LIVE.viewers+" talaba"},500);
function quizHTML(qs){return(qs||[]).map((q,i)=>'<p style="margin:14px 0 0"><b>'+(i+1)+". "+esc(q.q)+'</b></p><div class="qz" data-a="'+(+q.answer||0)+'">'+(q.options||[]).map((o,j)=>'<button class="opt" data-j="'+j+'">'+esc(o)+"</button>").join("")+"</div>").join("")}
function bindQuiz(){$$("#sheet .qz").forEach(z=>z.querySelectorAll(".opt").forEach(o=>o.onclick=()=>{const ok=o.dataset.j===z.dataset.a;o.classList.add(ok?"good":"bad");if(ok)z.querySelectorAll(".opt").forEach(x=>x.disabled=true)}))}
function fbHTML(f){return(f||[]).length?'<div class="list">'+f.map(i=>'<div class="li"><div><b>'+esc(i.title)+"</b><small>"+esc(i.text)+'</small></div><span class="pill '+(i.level==="warn"?"warn":"ok")+'">'+(i.level==="warn"?"Tavsiya":"Yaxshi")+"</span></div>").join("")+"</div>":""}
let finishing=false;
$("#fin").onclick=async()=>{if(finishing)return;if(!S.lines.length){toast("Avval darsni boshlang yoki gap yozing");return}finishing=true;setTimeout(()=>finishing=false,4000);
  if(recOn)micStop();S.run=false;draw();
  sheet('<h2 style="font-size:20px;margin:0 0 4px">AI dars xulosasi</h2><p class="muted" style="margin:0">AI darsni tahlil qilyapti: konspekt, test va tavsiyalar…</p><div class="spin"></div>');
  try{const L=await api("/finish",{method:"POST",body:{topic:S.topic,subject:S.subject,transcript:S.lines.join("\n"),notes:S.notes,board:boardTitles(),dur_sec:S.secs,visuals:S.vis}});showResult(L)}
  catch(e){sheet('<h2 style="font-size:20px;margin:0 0 8px">Xatolik</h2><p>'+esc(e.message)+'</p><div class="row" style="justify-content:flex-end"><button class="btn sec" id="cx">Yopish</button><button class="btn" id="rt">Qayta urinish</button></div>');$("#cx").onclick=close;$("#rt").onclick=()=>$("#fin").click()}};
function showResult(L){
  sheet('<h2 style="font-size:22px;margin:0 0 2px">'+esc(L.topic)+'</h2><p class="muted" style="margin:0 0 12px">'+esc(L.subject)+" · "+$("#timer").textContent+" · "+S.vis+' vizual</p><p>'+esc(L.summary)+'</p><div class="chips" style="justify-content:flex-start">'+(L.keywords||[]).map(w=>'<span class="chip">'+esc(w)+"</span>").join("")+
    '</div>'+(L.homework&&L.homework.length?'<h2 style="margin-top:20px">Uyga vazifa</h2><ol class="ul">'+L.homework.map(h=>"<li>"+esc(h)+"</li>").join("")+"</ol>":"")+'<h2 style="margin-top:20px">Talabalar uchun mini-test</h2>'+quizHTML(L.quiz)+'<h2 style="margin-top:22px">Oʻqituvchiga AI feedback</h2>'+fbHTML(L.feedback)+
    (LIVE&&AUD&&AUD.attendees.length?'<p class="muted" style="margin:14px 0 0;font-size:13px">Davomat dars bilan saqlanadi: '+AUD.attendees.length+' talaba</p>':"")+
    '<div class="row" style="margin-top:18px;justify-content:flex-end"><button class="btn sec" id="cx">Yopish</button><button class="btn" id="sv">Darsni saqlash</button></div>');
  bindQuiz();$("#cx").onclick=close;
  $("#sv").onclick=async()=>{$("#sv").disabled=true;try{const saved=await api("/lessons",{method:"POST",body:{...L,board:boardState(),live_code:LIVE?LIVE.code:""}});clearDraft();const wasLive=!!LIVE;await endLive(saved.share);close();toast(wasLive?"Dars saqlandi, efir yakunlandi":"Dars arxivga saqlandi");if(window.FX)FX.hearts(innerWidth/2,innerHeight/2,14,"✦");reset();go("lessons");setTimeout(()=>openLesson(saved.id),300)}catch(e){$("#sv").disabled=false;toast(e.message)}}}

/* ---------- darslarim ---------- */
let LESSONS=[],filt="Hammasi";
async function loadLessons(){try{LESSONS=await api("/lessons")}catch(e){toast(e.message)}return LESSONS}
async function drawLessons(){await loadLessons();const subs=["Hammasi",...new Set(LESSONS.map(l=>l.subject).filter(Boolean))];if(!subs.includes(filt))filt="Hammasi";
  $("#lf").innerHTML='<div class="tabs" style="margin:0">'+subs.map(f=>'<button class="tab'+(f===filt?" on":"")+'" data-f="'+esc(f)+'">'+esc(f)+"</button>").join("")+"</div>";
  $$("#lf .tab").forEach(b=>b.onclick=()=>{filt=b.dataset.f;drawLessons()});
  const list=LESSONS.filter(l=>filt==="Hammasi"||l.subject===filt);$("#lg").innerHTML=list.length?"":'<p class="muted">Hali saqlangan dars yoʻq.</p>';
  list.forEach(l=>{const b=document.createElement("button");b.className="card lc glow";b.innerHTML=(l.subject?'<span class="pill">'+esc(l.subject)+"</span>":"")+'<h2 style="margin:10px 0 2px;font-size:17px">'+esc(l.topic)+'</h2><span class="muted">'+fmtDate(l.created)+" · "+fmtDur(l.dur_sec)+'</span><br><span class="muted">'+l.keywords.length+" kalit tushuncha · "+l.visuals+" vizual"+(l.present?" · davomat "+l.present:"")+(l.attempts?" · "+l.attempts+" test":"")+"</span>";b.onclick=()=>openLesson(l.id);$("#lg").append(b)})}
const shareURL=t=>location.origin+"/asista/s/"+t;
function qrSVG(url,cell){try{const q=qrcode(0,"M");q.addData(url);q.make();return q.createSvgTag({cellSize:cell||4,margin:2,scalable:true})}catch(_){return""}}
async function copyText(t){try{await navigator.clipboard.writeText(t);toast("Havola nusxalandi")}catch(_){prompt("Havolani nusxalang:",t)}}
async function openLesson(id){let l;try{l=await api("/lessons/"+id)}catch(e){return toast(e.message)}
  const url=shareURL(l.share),b=l.board||{},hasBoard=(b.cards||[]).length||b.sd;
  const avg=l.attempts.length?Math.round(l.attempts.reduce((a,x)=>a+x.score/x.total,0)/l.attempts.length*100):null;
  sheet('<div class="sheet-wide"><p class="eyebrow">'+fmtDate(l.created)+" · "+fmtDur(l.dur_sec)+(l.subject?" · "+esc(l.subject):"")+'</p><h2 style="font-size:24px;margin:4px 0 10px">'+esc(l.topic)+'</h2><p style="max-width:65ch">'+esc(l.summary)+'</p><div class="chips" style="justify-content:flex-start">'+l.keywords.map(w=>'<span class="chip">'+esc(w)+"</span>").join("")+"</div>"+
    '<div class="share"><div class="qr">'+qrSVG(url)+'</div><div style="flex:1;min-width:0"><b>Talabalar uchun sahifa</b><p class="muted" style="margin:2px 0 10px;font-size:13px">Konspekt, doska va mini-test. Natijalar shu yerga keladi.</p><div class="row"><input class="inp" readonly value="'+esc(url)+'" id="shu" aria-label="Talabalar havolasi"><button class="btn sec sm" id="shc">Nusxalash</button><a class="btn ghost sm" href="'+esc(url)+'" target="_blank" rel="noopener">Ochish</a><button class="btn ghost sm" id="shn" title="Eski havola ishlamay qoladi">Yangi havola</button></div></div></div>'+
    '<h2 style="margin-top:20px">Test natijalari <span class="muted" style="font-weight:500;font-size:13px">'+(l.attempts.length?l.attempts.length+" ta talaba · oʻrtacha "+avg+"%":"hali hech kim topshirmagan")+"</span></h2>"+
    (l.attempts.length?'<div class="list">'+l.attempts.map(a=>'<div class="li"><div><b>'+esc(a.name)+"</b><small>"+fmtDate(a.created)+'</small></div><span class="pill '+(a.score/a.total>=.6?"ok":"warn")+'">'+a.score+"/"+a.total+"</span></div>").join("")+"</div>":"")+
    (hasBoard?'<h2 style="margin-top:20px">Darsdagi doska</h2><div class="board mini"'+lookAttr(b)+' data-noi18n>'+boardHTML(b)+"</div>":(l.notes.length?'<h2 style="margin-top:18px">Muhim fikrlar</h2><ul class="ul">'+l.notes.map(n=>"<li>"+esc(n)+"</li>").join("")+"</ul>":""))+
    (l.homework.length?'<h2 style="margin-top:20px">Uyga vazifa</h2><ol class="ul">'+l.homework.map(h=>"<li>"+esc(h)+"</li>").join("")+"</ol>":"")+
    '<h2 style="margin-top:20px">Davomat <span class="muted" style="font-weight:500;font-size:13px">'+(l.attendance.length?l.attendance.length+" nafar efirga ulangan":"efirsiz oʻtilgan yoki hech kim ulanmagan")+"</span></h2>"+
    (l.attendance.length?'<div class="chips" style="justify-content:flex-start;margin-top:0">'+l.attendance.map(a=>'<span class="chip">'+esc(a.name)+"</span>").join("")+"</div>":"")+
    (l.quiz.length?'<h2 style="margin-top:20px">Mini-test</h2>'+quizHTML(l.quiz):"")+(l.feedback.length?'<h2 style="margin-top:20px">AI feedback</h2>'+fbHTML(l.feedback):"")+
    '<div class="row" style="margin-top:20px;justify-content:space-between"><button class="btn red" id="dl">Oʻchirish</button><div class="row"><a class="btn ghost" href="'+API+"/lessons/"+id+'/export.csv" download>Excel (davomat, natijalar)</a><button class="btn ghost" id="led">Tahrirlash</button><button class="btn primary" id="cx">Yopish</button></div></div></div>',true);
  $("#led").onclick=()=>editLesson(l);
  bindQuiz();$("#cx").onclick=close;$("#shc").onclick=()=>copyText(url);
  $("#shn").onclick=async()=>{try{await api("/lessons/"+id+"/reshare",{method:"POST"});toast("Yangi havola yaratildi, eskisi oʻchdi");openLesson(id)}catch(e){toast(e.message)}};
  $("#dl").onclick=()=>{const b=$("#dl");if(b.dataset.c){api("/lessons/"+id,{method:"DELETE"}).then(()=>{close();toast("Dars oʻchirildi");drawLessons()}).catch(e=>toast(e.message))}else{b.dataset.c=1;b.textContent="Rostdan oʻchirilsinmi? Yana bosing";setTimeout(()=>{if(b.isConnected){delete b.dataset.c;b.textContent="Oʻchirish"}},4000)}}}

function editLesson(l){let quiz=JSON.parse(JSON.stringify(l.quiz||[]));
  const qHTML=()=>quiz.map((q,i)=>'<div class="qe" data-i="'+i+'"><div class="row" style="justify-content:space-between"><b>'+(i+1)+'-savol</b><button type="button" class="btn red sm" data-rm="'+i+'">Oʻchirish</button></div><input class="inp qq" value="'+esc(q.q)+'" placeholder="Savol matni">'+
    q.options.map((o,j)=>'<label class="row qo"><input type="radio" name="a'+i+'" value="'+j+'"'+(j===q.answer?" checked":"")+' aria-label="Toʻgʻri javob"><input class="inp qv" value="'+esc(o)+'" placeholder="Variant '+(j+1)+'"></label>').join("")+"</div>").join("");
  sheet('<p class="eyebrow">Darsni tahrirlash</p><h2 style="font-size:20px;margin:4px 0 14px">'+esc(l.topic)+'</h2><form id="lef" class="form"><div class="two"><label class="fld"><span>Mavzu</span><input class="inp" id="eT" value="'+esc(l.topic)+'"></label><label class="fld"><span>Fan</span><input class="inp" id="eS" value="'+esc(l.subject)+'"></label></div>'+
    '<label class="fld"><span>Konspekt</span><textarea class="inp" id="eSum" rows="5">'+esc(l.summary)+'</textarea></label><label class="fld"><span>Kalit soʻzlar (vergul bilan)</span><input class="inp" id="eK" value="'+esc(l.keywords.join(", "))+'"></label>'+
    '<label class="fld"><span>Uyga vazifa (har qatorda bittasi)</span><textarea class="inp" id="eH" rows="3">'+esc(l.homework.join("\n"))+'</textarea></label>'+
    '<div class="fld"><span>Mini-test · toʻgʻri javobni doiracha bilan belgilang</span><div id="qeds">'+qHTML()+'</div><button type="button" class="btn ghost sm" id="qadd" style="align-self:flex-start">+ Savol qoʻshish</button></div><p class="ferr" id="lee"></p>'+
    '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="cx">Bekor qilish</button><button class="btn primary" id="lsv">Saqlash</button></div></form>',true);
  const sync=()=>{quiz=$$("#qeds .qe").map(e=>({q:e.querySelector(".qq").value,options:[...e.querySelectorAll(".qv")].map(x=>x.value),answer:+((e.querySelector("input[type=radio]:checked")||{}).value||0)}))};
  const bind=()=>{$$("#qeds [data-rm]").forEach(b=>b.onclick=()=>{sync();quiz.splice(+b.dataset.rm,1);$("#qeds").innerHTML=qHTML();bind()})};bind();
  $("#qadd").onclick=()=>{sync();quiz.push({q:"",options:["","",""],answer:0});$("#qeds").innerHTML=qHTML();bind();$$("#qeds .qq").pop().focus()};
  $("#cx").onclick=()=>openLesson(l.id);
  $("#lef").onsubmit=async e=>{e.preventDefault();sync();$("#lsv").disabled=true;
    try{await api("/lessons/"+l.id,{method:"PATCH",body:{topic:$("#eT").value,subject:$("#eS").value,summary:$("#eSum").value,keywords:$("#eK").value,homework:$("#eH").value.split("\n"),quiz:quiz.map(q=>({...q,options:q.options.filter(o=>o.trim())})).filter(q=>q.q.trim()&&q.options.length>=2)}});
      toast("Dars yangilandi");openLesson(l.id);if($("#s-lessons").classList.contains("on"))drawLessons()}catch(er){$("#lee").textContent=er.message;$("#lsv").disabled=false}}}

/* ---------- oʻquv materiallari ---------- */
const fmtSize=b=>b>1048576?(b/1048576).toFixed(1)+" MB":Math.max(1,Math.round(b/1024))+" KB";
async function drawMaterials(){const p=$("#pt");let list=[];try{list=await api("/materials")}catch(e){toast(e.message)}
  p.innerHTML='<div class="card"><h2>Oʻquv materiallari <span class="muted" style="font-weight:500;font-size:13px">'+list.length+' / 30</span></h2><p class="muted" style="margin:0 0 14px;max-width:65ch">Darslik, maʼruza matni yoki dastur yuklang. AI doskaga chizganda, xulosa va reja tuzganda avvalo shu materiallarga tayanadi va kartochkada manbani koʻrsatadi.</p>'+
    '<label class="drop" id="drop"><input type="file" id="mf" accept=".pdf,.docx,.txt,.md" multiple hidden><b>Faylni shu yerga tashlang yoki tanlang</b><span class="muted">PDF, Word (.docx) yoki matn · 15 MB gacha</span></label><div id="mup"></div>'+
    (list.length?'<div class="list" style="margin-top:10px">'+list.map(m=>'<div class="li"><span class="ftype">'+esc((m.name.split(".").pop()||"").toUpperCase())+'</span><div><b>'+esc(m.name)+"</b><small>"+fmtSize(m.size)+" · "+Math.round(m.chars/1000)+" ming belgi · "+fmtDate(m.created)+'</small></div><button class="btn red sm" data-del="'+m.id+'">Oʻchirish</button></div>').join("")+"</div>":'<p class="muted" style="margin:14px 0 0">Hali material yoʻq.</p>')+"</div>";
  const up=async files=>{for(const f of files){const row=document.createElement("p");row.className="muted";row.style.margin="8px 0 0";row.textContent=f.name+" yuklanmoqda…";$("#mup").append(row);
      const fd=new FormData();fd.append("file",f,f.name);try{const r=await api("/materials",{method:"POST",body:fd});toast(r.name+" qoʻshildi")}catch(e){row.textContent=f.name+": "+e.message;row.style.color="var(--bad)";continue}row.remove()}drawMaterials()};
  $("#mf").onchange=e=>up([...e.target.files]);
  const dz=$("#drop");dz.ondragover=e=>{e.preventDefault();dz.classList.add("over")};dz.ondragleave=()=>dz.classList.remove("over");dz.ondrop=e=>{e.preventDefault();dz.classList.remove("over");up([...e.dataTransfer.files])};
  $$("#pt [data-del]").forEach(b=>b.onclick=async()=>{if(!b.dataset.c){b.dataset.c=1;b.textContent="Tasdiqlang";return}try{await api("/materials/"+b.dataset.del,{method:"DELETE"});toast("Material oʻchirildi");drawMaterials()}catch(e){toast(e.message)}})}

/* ---------- bilimlar bazasi (AI qidiruv) ---------- */
let kbT;$("#q").oninput=()=>{clearTimeout(kbT);kbT=setTimeout(searchKB,700)};
async function searchKB(){const q=$("#q").value.trim(),k=$("#kr");
  if(!q){k.innerHTML='<div class="chips" style="margin-top:18px">'+["Fotosintez qaysi darsda tushuntirilgan?","Nyuton qonunlari haqida dars","Amir Temur davri mavzusi"].map(t=>'<button class="chip" data-q="'+esc(t)+'">'+esc(t)+"</button>").join("")+"</div>";$$("[data-q]").forEach(b=>b.onclick=()=>{$("#q").value=b.dataset.q;searchKB()});return}
  k.innerHTML='<div class="ai">AI darslarni qidiryapti…</div>';
  try{const r=await api("/search",{method:"POST",body:{q}});if($("#q").value.trim()!==q)return;
    k.innerHTML='<div class="ai"><b>AI javobi.</b> '+esc(r.answer)+"</div>";
    r.lessons.forEach(l=>{const d=document.createElement("div");d.className="card";d.style.marginBottom="10px";d.innerHTML='<div class="row"><div style="flex:1;min-width:0"><b>'+esc(l.topic)+'</b><div class="muted">'+fmtDate(l.created)+(l.subject?" · "+esc(l.subject):"")+'</div></div><button class="btn sec sm">Konspektni ochish</button></div>';d.querySelector("button").onclick=()=>openLesson(l.id);k.append(d)})}
  catch(e){k.innerHTML='<div class="ai">'+esc(e.message)+"</div>"}}

/* ---------- profil ---------- */
let PROF=null,ST=null,PREP=null,tab="fb";
const initials=n=>String(n||"?").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase();
async function loadProfile(){try{PROF=await api("/profile")}catch(e){return}paintProfile()}
let MEA=null;
function paintProfile(){if(!PROF)return;
  $$(".av[data-me]").forEach(a=>{a.innerHTML=MEA&&MEA.avatar?'<img src="'+esc(MEA.avatar)+'" alt="">':esc(initials(PROF.name));a.classList.toggle("av-img",!!(MEA&&MEA.avatar))});
  $("#whoName").textContent=PROF.name;$("#whoRole").textContent=PROF.department||PROF.title||"";
  $("#crumb").textContent=[PROF.department,PROF.group].filter(Boolean).join(" · ");
  if(!MEA)return;$("#phero").outerHTML='<div id="phero">'+ACC.card(MEA)+"</div>";
  $("#accEdit").onclick=editProfile;$("#accOut").onclick=logout}
function editProfile(){const box=$("#phero");box.innerHTML='<div class="card">'+'<h2 style="font-size:20px;margin:0 0 14px">Profilni tahrirlash</h2><div id="accBox"></div></div>';
  ACC.editor($("#accBox"),MEA,(m,stay)=>{if(m){MEA=m;PROF=m.profile;paintProfile();if(stay)editProfile()}else paintProfile()},toast)}
async function drawProfile(){paintProfile();
  try{[ST,PREP]=await Promise.all([api("/stats"),api("/prepare")])}catch(e){toast(e.message);return}await loadLessons();
  const it=[["lessons","Oʻtilgan darslar"],["visuals","Doskadagi vizuallar"],["hours","Dars soatlari"],["quiz","Test savollari"]];
  $("#stats").innerHTML=it.map(i=>'<div class="card stat glow"><b data-k="'+i[0]+'">0</b><span>'+i[1]+"</span></div>").join("");
  $$("#stats b").forEach(b=>{const to=+ST[b.dataset.k]||0,t0=performance.now();(function f(n){const p=Math.min(1,(n-t0)/900),v=to*(1-Math.pow(1-p,3));b.textContent=to%1?v.toFixed(1):Math.round(v);if(p<1)requestAnimationFrame(f)})(t0)});
  const mx=Math.max(1,...ST.weeks),W=420,H=150,bw=W/8;
  $("#act").innerHTML='<svg viewBox="0 0 '+W+' '+(H+24)+'" style="width:100%;height:auto" role="img" aria-label="Haftalik darslar soni">'+[0,.5,1].map(g=>'<line x1="0" x2="'+W+'" y1="'+(H-g*(H-16)).toFixed(1)+'" y2="'+(H-g*(H-16)).toFixed(1)+'" stroke="var(--line)"/>').join("")+
    ST.weeks.map((v,i)=>{const h=v/mx*(H-16),x=i*bw+bw*.2;return'<rect x="'+x.toFixed(1)+'" y="'+(H-h).toFixed(1)+'" width="'+(bw*.6).toFixed(1)+'" height="'+Math.max(h,2).toFixed(1)+'" rx="5" fill="'+(i===7?"var(--acc)":"color-mix(in srgb,var(--acc) 35%,transparent)")+'"/>'+(v?'<text x="'+(x+bw*.3).toFixed(1)+'" y="'+(H-h-5).toFixed(1)+'" text-anchor="middle" class="cv">'+v+"</text>":"")+'<text x="'+(x+bw*.3).toFixed(1)+'" y="'+(H+17)+'" text-anchor="middle" class="cl">'+(i===7?"Shu hafta":(7-i)+" h. oldin")+"</text>"}).join("")+"</svg>";
  const tot=ST.subjects.reduce((a,b)=>a+b[1],0)||1;
  $("#subs").innerHTML=ST.subjects.length?ST.subjects.map(([s,n])=>'<div class="sub"><div class="row" style="justify-content:space-between"><span>'+esc(s)+'</span><b>'+n+'</b></div><div class="bar"><i style="width:'+(n/tot*100).toFixed(0)+'%;background:var(--acc)"></i></div></div>').join("")+'<p class="muted" style="margin:12px 0 0;font-size:13px">Oʻrtacha dars: '+ST.avg_min+" daqiqa · "+ST.keywords+" kalit tushuncha</p>":'<p class="muted">Hali dars yoʻq.</p>';
  drawTab()}
$$(".tab[data-t]").forEach(b=>b.onclick=()=>{tab=b.dataset.t;$$(".tab[data-t]").forEach(x=>x.classList.toggle("on",x===b));drawTab()});
function prepHTML(p){const tot=p.segments.reduce((a,s)=>a+s.min,0)||1,col=["var(--acc)","var(--wb-red)","var(--ok)","var(--warn)","var(--wb-blue)","var(--mut)"],done=p.checklist.filter(c=>c.done).length;
  const ul=a=>'<ul class="ul">'+a.map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul>";
  return'<div class="card" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;align-items:flex-start"><div style="min-width:0;flex:1"><p class="eyebrow">Keyingi dars · '+esc(p.subject)+'</p><h2 style="font-size:22px;margin:4px 0 6px">'+esc(p.topic)+'</h2><p class="muted" style="margin:0;max-width:65ch">'+esc(p.goal)+'</p></div><span class="pill">'+tot+' daq</span></div>'+
    '<div class="bar" style="height:12px;margin-top:16px">'+p.segments.map((s,i)=>'<i title="'+esc(s.name)+'" style="width:'+(s.min/tot*100).toFixed(1)+'%;background:'+col[i%6]+'"></i>').join("")+'</div><div class="segs">'+p.segments.map((s,i)=>'<span><i style="background:'+col[i%6]+'"></i>'+esc(s.name)+' <b>'+s.min+"</b></span>").join("")+"</div>"+
    (p.review?'<div class="ai" style="margin:16px 0 0"><b>Takrorlash.</b> '+esc(p.review)+"</div>":"")+"</div>"+
    '<div class="two"><div class="card"><h2>Tayyorgarlik roʻyxati <span class="muted" id="cp">'+done+"/"+p.checklist.length+"</span></h2>"+p.checklist.map((c,i)=>'<label class="ck"><input type="checkbox" data-i="'+i+'"'+(c.done?" checked":"")+"><span>"+esc(c.text)+"</span></label>").join("")+'</div>'+
    '<div class="card"><h2>Doskaga tayyorlanadigan vizuallar</h2>'+ul(p.visuals)+'<h2 style="margin-top:16px">Hayotiy misollar</h2>'+ul(p.examples)+'<h2 style="margin-top:16px">Talabalarga savollar</h2>'+ul(p.questions)+"</div></div>"}
async function makePrep(){const b=$("#pgo"),t=$("#ptopic").value.trim();b.disabled=true;b.textContent="AI reja tuzyapti…";
  try{PREP=await api("/prepare",{method:"POST",body:{topic:t}});toast("Reja tayyor");drawTab()}catch(e){toast(e.message);b.disabled=false;b.textContent="AI reja tuzsin"}}
function drawTab(){const p=$("#pt");if(!ST)return;
  if(tab==="fb"){const h=ST.feedback_history;p.innerHTML=h.length?h.map((f,i)=>'<div class="card" style="margin-bottom:12px"><h2>'+esc(f.topic)+' <span class="muted" style="font-weight:500;font-size:13px">'+(i===0?"Soʻnggi dars · ":"")+fmtDate(f.created)+"</span></h2>"+fbHTML(f.items)+"</div>").join(""):
    '<div class="card empty-state"><b>AI feedback hali yoʻq</b><p class="muted">Jonli darsni tugatib saqlaganingizdan keyin AI tushuntirish ketma-ketligi, misollar va keyingi dars boʻyicha tavsiyalarni shu yerda beradi.</p><button class="btn primary" onclick="go(\'live\')">Jonli darsni boshlash</button></div>'}
  if(tab==="pr"){const plan=PREP&&PREP.plan;
    p.innerHTML='<form class="card row" id="pform" style="margin-bottom:14px"><input class="inp" id="ptopic" placeholder="Keyingi mavzu (boʻsh qoldirsangiz, AI oʻtilgan darslar davomini tanlaydi)" autocomplete="off"'+(plan?' value="'+esc(plan.topic)+'"':"")+'><button class="btn primary" id="pgo">'+(plan?"Qayta tuzish":"AI reja tuzsin")+"</button></form>"+
      (plan?prepHTML(plan)+'<p class="muted" style="font-size:12px;margin:10px 0 0">Reja tuzilgan: '+fmtDate(PREP.updated)+"</p>":'<div class="card empty-state"><b>Keyingi dars rejasi</b><p class="muted">AI soʻnggi darslaringiz va tavsiyalar asosida vaqt taqsimoti, vizuallar, misollar va tayyorgarlik roʻyxatini tuzadi.</p></div>');
    $("#pform").onsubmit=e=>{e.preventDefault();makePrep()};
    $$("#pt .ck input").forEach(c=>c.onchange=async()=>{const i=+c.dataset.i;plan.checklist[i].done=c.checked;$("#cp").textContent=plan.checklist.filter(x=>x.done).length+"/"+plan.checklist.length;
      try{await api("/prepare/check",{method:"POST",body:{i,done:c.checked}})}catch(e){toast(e.message)}})}
  if(tab==="mt")drawMaterials();
  if(tab==="hs"){p.innerHTML=LESSONS.length?'<div class="card list" id="hl"></div>':'<div class="card empty-state"><b>Darslar tarixi boʻsh</b></div>';LESSONS.forEach(l=>{const d=document.createElement("div");d.className="li";d.innerHTML="<div><b>"+esc(l.topic)+"</b><small>"+fmtDate(l.created)+" · "+fmtDur(l.dur_sec)+" · "+l.keywords.length+" kalit tushuncha"+(l.subject?" · "+esc(l.subject):"")+'</small></div><button class="btn sec sm">Ochish</button>';d.querySelector("button").onclick=()=>openLesson(l.id);$("#hl").append(d)})}}

/* ---------- doska koʻrinishi va joylashuvi ---------- */
let LOOK=wbLook((()=>{try{return JSON.parse(localStorage.getItem("asista_look")||"null")}catch(_){return null}})());
function look(v,save){LOOK=wbLook({...LOOK,...v});setLook($("#board"),LOOK,$("#board").parentElement);hintArt();if(save)try{localStorage.setItem("asista_look",JSON.stringify(LOOK))}catch(_){}}
const gridIcon=g=>'<svg viewBox="0 0 48 30" aria-hidden="true">'+({avto:[[2,2,14,11],[18,2,14,17],[34,2,12,11],[2,16,14,12],[18,22,14,6],[34,16,12,12]],bir:[[2,2,44,7],[2,12,44,7],[2,22,44,6]],ikki:[[2,2,21,12],[25,2,21,12],[2,16,21,12],[25,16,21,12]],uch:[[2,2,13,12],[17,2,14,12],[33,2,13,12],[2,16,13,12],[17,16,14,12],[33,16,13,12]],diqqat:[[2,2,44,16],[2,21,13,7],[17,21,14,7],[33,21,13,7]],konspekt:[[2,2,14,12],[18,2,14,12],[2,16,14,12],[18,16,14,12],[35,2,11,26]]}[g]||[]).map(r=>'<rect x="'+r[0]+'" y="'+r[1]+'" width="'+r[2]+'" height="'+r[3]+'" rx="2"/>').join("")+"</svg>";
function lookSheet(){
  const opt=(k,list,inner)=>'<div class="lyg ly-'+k+'" role="radiogroup">'+list.map(([v,n])=>'<button type="button" role="radio" class="lyo" data-k="'+k+'" data-v="'+v+'" aria-checked="'+(LOOK[k]===v)+'">'+inner(v)+"<span>"+n+"</span></button>").join("")+"</div>";
  sheet('<h2 style="margin:0 0 4px">Doska koʻrinishi</h2><p class="muted" style="margin:0 0 12px;font-size:13px">Tanlaganingiz talabalar ekranida ham shunday chiqadi.</p>'+
    opt("skin",WB_SKINS,v=>'<i class="lyp" data-skin="'+v+'"><b>Aa</b><em></em></i>')+
    '<h2 style="margin:18px 0 10px;font-size:16px">Shrift</h2>'+opt("font",WB_FONTS,v=>'<i class="lyp lyf" data-skin="'+LOOK.skin+'" data-font="'+v+'"><b>Aa Bb</b></i>')+
    '<h2 style="margin:18px 0 10px;font-size:16px">Kartochkalar joylashuvi</h2>'+opt("grid",WB_GRIDS,gridIcon)+
    '<button class="btn primary" id="lyx" style="width:100%;margin-top:18px">Tayyor</button>',true);
  $$("#sheet .lyo").forEach(b=>b.onclick=()=>{look({[b.dataset.k]:b.dataset.v},true);$$("#sheet .lyf").forEach(i=>i.dataset.skin=LOOK.skin);$$("#sheet .lyo").forEach(x=>x.setAttribute("aria-checked",String(LOOK[x.dataset.k]===x.dataset.v)))});
  $("#lyx").onclick=close}
$("#lyb").onclick=$("#pjly").onclick=lookSheet;boardAuto($("#board"));
/* gologramma: boʻsh doskada yon panel namunadagi fanga mos chizma koʻrsatadi */
const HART={Biologiya:'<path d="M22 84C18 40 50 16 98 18c2 46-22 78-62 72M22 104c8-34 30-54 56-66M45 70l-4-22M58 56l22 2"/>',Matematika:'<path d="M20 98V18l82 80zM20 84h14v14"/><text x="4" y="62">a</text><text x="52" y="118">b</text><text x="68" y="50">c</text>',Fizika:'<rect x="14" y="54" width="44" height="40" rx="3"/><path d="M4 95h112M58 74h46M92 64l12 10-12 10"/><text x="30" y="80">m</text><text x="76" y="58">F</text>',Tarix:'<path d="M10 100h100M16 92h88M24 92V52M44 92V52M76 92V52M96 92V52M16 50h88L60 18z"/>',"Ingliz tili":'<path d="M14 22h92v60H58L36 102V82H14z"/><text x="36" y="62">Aa</text>'};
function hintArt(){const p=$("#hart"),d=HDEMO[(Math.max(hIdx,1)-1)%HDEMO.length];p.innerHTML='<svg viewBox="0 0 120 122">'+HART[d.s]+"</svg><span>"+esc(d.b)+"</span>"}
/* ---------- doska holati va jonli efir ---------- */
function boardState(page){const sdOn=!$("#chartc").hidden;return{topic:S.topic,cards:[...S.cards.values()].map(x=>x.c).filter(c=>!page||c.pg===S.pg),notes:S.notes,
  sd:sdOn?{d:+$("#sd").value,s:+$("#ss").value,eq:$("#eqg").classList.contains("on")}:null,layout:LOOK}}
let LIVE=null,liveLast="",liveBeat=0,pushing=false,liveNext=0;
/* oyna belgisi: sahifa yangilansa saqlanadi, yangi (yoki nusxa) oynada boshqacha — ikki oyna bir-birining doskasini bosib ketmaydi */
let TAB="";try{TAB=sessionStorage.getItem("asista_tab")||"";sessionStorage.removeItem("asista_tab")}catch(_){}
if(!TAB)TAB="t"+Math.random().toString(36).slice(2)+Date.now().toString(36);
addEventListener("pagehide",()=>{try{sessionStorage.setItem("asista_tab",TAB)}catch(_){}});
addEventListener("pageshow",e=>{if(e.persisted)try{sessionStorage.removeItem("asista_tab")}catch(_){}});
const timeLimit=ms=>window.AbortSignal&&AbortSignal.timeout?AbortSignal.timeout(ms):undefined;
function liveUI(){const b=$("#live");b.classList.toggle("on",!!LIVE);b.innerHTML=LIVE?(LIVE.lost?'<span class="rdot"></span>Qayta ulanmoqda…':'<span class="rdot"></span>Efirda · '+LIVE.viewers+" talaba"):'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="2"/><path class="w1" d="M16.2 7.8a6 6 0 010 8.4M7.8 16.2a6 6 0 010-8.4"/><path class="w2" d="M19.1 4.9a10 10 0 010 14.2M4.9 19.1a10 10 0 010-14.2"/></svg>Talabalarga efir'}
async function livePush(force){const L=LIVE;if(!L||pushing||Date.now()<liveNext)return;
  /* "Namuna dars" — faqat oʻqituvchi uchun koʻrgazma; dars haqiqatan boshlanmaguncha talabalarga boʻsh doska ("Dars boshlanishi kutilmoqda") */
  const priv=S.demo||!S.started;
  const st=JSON.stringify({board:priv?{layout:LOOK}:boardState(true),lines:priv?[]:S.lines.slice(-4),on:priv?false:S.run,share:""});
  if(!force&&st===liveLast&&Date.now()-liveBeat<20000)return;liveLast=st;liveBeat=Date.now();
  /* bir vaqtda faqat bitta yuborish: eski holat yangisidan keyin yetib borib, doskani orqaga qaytarmasin */
  pushing=true;
  try{const r=await api("/live/"+L.code,{method:"POST",signal:timeLimit(15000),body:{...JSON.parse(st),tab:TAB,seq:Date.now()}});if(LIVE!==L)return;L.lost=0;applyAud(r)}
  catch(e){if(LIVE!==L)return;liveLast="";
    if(e.status===409){liveOff();toast("Efir boshqa oynada davom etmoqda");return}
    L.lost=(L.lost||0)+1;liveNext=Date.now()+2000;liveUI();
    /* efir serverda yoʻqolgan boʻlsa, oʻsha kod bilan qayta ochamiz; tarmoq xatosida keyingi urinishni kutamiz */
    if(e.status===404)try{const r=await api("/live",{method:"POST",body:{code:L.code,tab:TAB,resume:true,group_id:(AUD&&AUD.group)||0}});if(LIVE!==L)return;
      if(r.code!==L.code){L.code=r.code;toast("Efir yangi kod bilan tiklandi: "+r.code)}L.lost=0;liveNext=0;liveUI()}
    catch(x){if(x.status===410&&LIVE===L){liveOff();toast("Efir yakunlangan")}}}
  finally{pushing=false}}
setInterval(()=>livePush(),800);
/* ---------- efirni davom ettirish: sahifa yangilansa yoki boshqa qurilmadan ---------- */
const boardFull=b=>!!b&&!!((b.cards||[]).length||b.sd||(b.notes||[]).length||b.topic);
function restoreBoard(st){if(S.started||S.lines.length||S.demo||!st||!boardFull(st.board))return false;
  restoreLesson({topic:st.board.topic,lines:st.lines||[],notes:st.board.notes,kw:[],board:st.board});return true}
async function claimLive(r,own){const st=await api("/live",{method:"POST",body:{code:r.code,tab:TAB,resume:true}});
  const d=own&&readDraft();
  if(d&&!S.lines.length&&!S.demo)restoreLesson(d);else restoreBoard(st.state);
  $$(".draft").forEach(x=>x.remove());LIVE=st;liveLast="";liveUI();livePush(true);toast("Efir davom etmoqda: "+st.code)}
async function resumeLive(){let r;if(!await flushEnd())return;
  try{r=await api("/live")}catch(_){return}
  if(!r.code||LIVE)return;
  if(r.tab===TAB){try{await claimLive(r,true)}catch(e){toast(e.message)}return}
  const box=document.createElement("div");box.className="draft";box.innerHTML='<b>Jonli efiringiz ochiq</b><span>Efir kodi <span data-noi18n>'+esc(r.code)+"</span></span>"+'<div class="row"><button class="btn primary sm" id="lvY">Shu yerda davom ettirish</button><button class="btn ghost sm" id="lvN">Efirni toʻxtatish</button></div>';
  $("#hint").prepend(box);
  $("#lvY").onclick=async()=>{try{await claimLive(r)}catch(e){toast(e.message)}};
  $("#lvN").onclick=()=>{box.remove();LIVE=LIVE||{code:r.code,viewers:r.viewers};endLive().then(()=>toast("Efir toʻxtatildi"))}}
function liveSheet(){const url=location.origin+"/asista/l/"+LIVE.code;
  sheet('<p class="eyebrow">Jonli efir</p><h2 style="font-size:22px;margin:4px 0 6px">Talabalar doskani telefonida koʻradi</h2><p class="muted" style="margin:0 0 16px">QR kodni skanerlashsin yoki havolani oching. Doskadagi har bir oʻzgarish ularga darhol boradi.</p>'+
    '<div class="share"><div class="qr big">'+qrSVG(url,6)+'</div><div style="flex:1;min-width:0"><span class="muted" style="font-size:13px">Efir kodi</span><div class="code">'+LIVE.code+'</div><div class="row" style="margin-top:8px"><input class="inp" readonly value="'+esc(url)+'" aria-label="Efir havolasi"><button class="btn sec sm" id="lc">Nusxalash</button></div><p class="muted" style="margin:10px 0 0;font-size:13px" id="lv">Ulangan talabalar: '+LIVE.viewers+"</p></div></div>"+
    '<label class="fld" style="margin-top:16px"><span>Guruh uchun dars (aʼzolarga eslatma boradi)</span><select class="inp" id="lgrp"><option value="0">Guruhsiz, kod bilan har kim kiradi</option></select></label>'+
    '<div class="row" style="margin-top:20px;justify-content:space-between"><button class="btn red" id="lstop">Efirni toʻxtatish</button><button class="btn primary" id="cx">Davom etish</button></div>');
  $("#lc").onclick=()=>copyText(url);$("#cx").onclick=close;
  api("/groups").then(gs=>{const sel=$("#lgrp");if(!sel)return;gs.forEach(g=>{const o=document.createElement("option");o.value=g.id;o.textContent=g.name+" · "+g.members+" aʼzo"+(g.members_only?" · faqat aʼzolar":"");sel.append(o)});
    sel.value=(AUD&&AUD.group)||0;sel.onchange=async()=>{try{const r=await api("/live/"+LIVE.code+"/group",{method:"POST",body:{group_id:+sel.value}});applyAud(r);toast(+sel.value?"Guruhga bogʻlandi, aʼzolarga eslatma ketdi":"Guruhdan ajratildi")}catch(e){toast(e.message)}}}).catch(()=>{});
  $("#lstop").onclick=async()=>{await endLive();close();toast("Efir toʻxtatildi")}}
/* efirni yakunlash: talabalar "Dars yakunlandi" oynasini koʻradi; dars saqlangan boʻlsa — konspekt havolasi bilan */
function liveOff(){LIVE=null;liveUI();$("#aud").hidden=true;$("#pollBtn").hidden=true;$$(".vc .cf").forEach(b=>b.remove())}
const endKey=()=>"asista_end_u"+ME_ID;
function pendEnd(v){try{v?localStorage.setItem(endKey(),JSON.stringify(v)):localStorage.removeItem(endKey())}catch(_){}pendEnd.v=v}
/* yakunlash yetib bormagan boʻlsa (internet uzilgan) — yetib borguncha qayta yuboriladi; true: kutilayotgani yoʻq */
async function flushEnd(){let v=pendEnd.v;if(v===undefined)try{v=JSON.parse(localStorage.getItem(endKey())||"null")}catch(_){}
  if(!v)return true;
  try{await api("/live/"+v.code+(v.share?"?share="+encodeURIComponent(v.share):""),{method:"DELETE",signal:timeLimit(15000)})}
  catch(e){if(e.status!==404){pendEnd.v=v;return false}}
  pendEnd(null);return true}
setInterval(()=>{if(booted&&pendEnd.v&&!LIVE)flushEnd()},5000);
/* avval LIVE oʻchiriladi: yoʻldagi yuborish efirni qayta tiklab qoʻymasin */
async function endLive(share){const L=LIVE;if(!L)return;liveOff();pendEnd({code:L.code,share:share||""});
  if(!await flushEnd())toast("Internet yoʻq: efir aloqa tiklanganda yakunlanadi")}
/* ---------- auditoriya: tushunmadim, savollar, tezkor soʻrovnoma ---------- */
let AUD=null;
setInterval(async()=>{const L=LIVE;if(!L||L.lost)return;try{const a=await api("/live/"+L.code+"/audience");if(LIVE===L)applyAud(a)}catch(_){}},3000);
function applyAud(a){if(!LIVE)return;AUD=a;if($("#lv"))$("#lv").textContent="Ulangan talabalar: "+a.viewers;LIVE.viewers=a.viewers;liveUI();$("#aud").hidden=!LIVE;$("#pollBtn").hidden=!LIVE;
  const conf=a.confused||{},all=conf._all||0;
  $("#audh").innerHTML=(a.hands||[]).length?'<div class="row" style="justify-content:space-between"><b style="font-size:13px">✋ Qoʻl koʻtarganlar</b><button class="btn ghost sm" id="hclr">Tushirish</button></div><div class="hands">'+(a.hands_p||a.hands.map(n=>({name:n}))).map(p=>'<button type="button" class="chip"'+(p.sid?' data-person="s:'+esc(p.sid)+'"':"")+' data-noi18n>'+esc(p.name)+"</button>").join("")+"</div>":"";
  if($("#hclr"))$("#hclr").onclick=async()=>{try{applyAud(await api("/live/"+LIVE.code+"/hands",{method:"DELETE"}))}catch(e){toast(e.message)}};
  $("#audr").innerHTML=a.roster?'<div class="roster"><b style="font-size:13px">«'+esc(a.roster.name)+'»: '+a.roster.present.length+" / "+(a.roster.present.length+a.roster.absent.length)+" keldi</b>"+(a.roster.absent.length?"<small>Kelmaganlar: "+(a.roster.absent_p||a.roster.absent.map(n=>({name:n}))).map(p=>p.uid?'<a href="#" class="plink" data-person="u:'+p.uid+'" data-noi18n>'+esc(p.name)+"</a>":esc(p.name)).join(", ")+"</small>":"<small>Hamma keldi ✓</small>")+"</div>":"";
  $("#audv").textContent=a.viewers+" ulangan";const at=a.attendees||[];$("#auda").innerHTML=at.length?"<summary>Davomat: "+at.length+" nafar</summary>"+(a.attendees_p||at.map(n=>({name:n}))).map(p=>'<button type="button" class="chip"'+(p.sid?' data-person="s:'+esc(p.sid)+'"':"")+' data-noi18n>'+esc(p.name)+"</button>").join(""):"<summary>Davomat: hali hech kim</summary>";$("#audc").textContent=all?all+" talaba umuman tushunmayapti":"";$("#audc").hidden=!all;
  /* kartochkalardagi "tushunmadi" belgisi */
  const mark=(el,title)=>{if(!el)return;const n=conf[title]||0,h=el.querySelector("header");let b=h.querySelector(".cf");
    if(!n){b&&b.remove();return}if(!b){b=document.createElement("span");b.className="cf";h.querySelector("span").after(b)}b.textContent=n+" tushunmadi"};
  S.cards.forEach(x=>mark(x.el,x.c.title));mark($("#chartc"),"Talab va taklif grafigi");
  const qs=a.questions||[];$("#audq").innerHTML=qs.length?qs.map(q=>'<div class="aq"><p>'+(q.name?"<b>"+esc(q.name)+":</b> ":"")+esc(q.text)+'</p><div class="row"><button class="btn sec sm" data-ai="'+q.id+'">AI doskada tushuntirsin</button><button class="btn ghost sm" data-x="'+q.id+'">Yopish</button></div></div>').join(""):'<p class="muted" style="margin:0;font-size:13px">Talabalar savollari shu yerda chiqadi.</p>';
  $$("#audq [data-ai]").forEach(b=>b.onclick=()=>{const q=qs.find(x=>x.id==b.dataset.ai);const p=addLine();p.className="sq";p.innerHTML="<b>Talaba savoli:</b> "+esc(q.text);
    heard("Talaba soʻradi: "+q.text+" Shu savolga javob beruvchi tushuntirishni doskaga chiz.",true,p);qDone(q.id)});
  $$("#audq [data-x]").forEach(b=>b.onclick=()=>qDone(+b.dataset.x));
  const pl=a.poll,box=$("#audp");if(!pl){box.innerHTML="";return}
  const tot=pl.counts.reduce((x,y)=>x+y,0)||1;
  box.innerHTML='<p class="eyebrow" style="margin:0 0 4px">Tezkor savol · '+pl.votes+' javob</p><b>'+esc(pl.q)+"</b>"+pl.options.map((o,i)=>'<div class="pb'+(pl.reveal!==null&&i===pl.answer?" ok":"")+'"><span>'+esc(o)+(i===pl.answer?" ✓":"")+'</span><b>'+pl.counts[i]+'</b><i style="width:'+(pl.counts[i]/tot*100).toFixed(0)+'%"></i></div>').join("")+
    '<div class="row" style="margin-top:8px">'+(pl.reveal===null?'<button class="btn primary sm" id="prv">Javobni ochish</button>':"")+'<button class="btn ghost sm" id="pcl">Yopish</button></div>';
  const rv=$("#prv");if(rv)rv.onclick=async()=>{try{applyAud(await api("/live/"+LIVE.code+"/poll/reveal",{method:"POST"}))}catch(e){toast(e.message)}};
  $("#pcl").onclick=async()=>{try{applyAud(await api("/live/"+LIVE.code+"/poll",{method:"DELETE"}))}catch(e){toast(e.message)}}}
async function qDone(id){try{await api("/live/"+LIVE.code+"/questions/"+id+"/done",{method:"POST"});applyAud(await api("/live/"+LIVE.code+"/audience"))}catch(e){toast(e.message)}}
$("#pollBtn").onclick=async()=>{if(!LIVE)return;sheet('<p class="eyebrow">Tezkor savol</p><h2 style="font-size:20px;margin:4px 0 6px">AI soʻnggi gaplaringizdan savol tuzyapti…</h2><div class="spin"></div>');
  try{const p=await api("/live/"+LIVE.code+"/poll/suggest",{method:"POST",body:{lines:S.lines.slice(-10)}});
    sheet('<p class="eyebrow">Tezkor savol</p><h2 style="font-size:20px;margin:4px 0 12px">Talabalarga yuborishdan oldin tekshiring</h2><form id="pf2" class="form"><label class="fld"><span>Savol</span><input class="inp" id="pq" value="'+esc(p.q)+'"></label>'+
      p.options.map((o,i)=>'<label class="fld pr"><span><input type="radio" name="pa" value="'+i+'"'+(i===p.answer?" checked":"")+'> '+(i===p.answer?"Toʻgʻri javob":"Variant "+(i+1))+'</span><input class="inp po" value="'+esc(o)+'"></label>').join("")+
      '<p class="muted" style="margin:0;font-size:13px">Toʻgʻri javobni doiracha bilan belgilang.</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="cx">Bekor qilish</button><button type="button" class="btn ghost" id="prg">Boshqa savol</button><button class="btn primary">Talabalarga yuborish</button></div></form>');
    $$('input[name="pa"]').forEach(r=>r.onchange=()=>$$("#pf2 .pr span").forEach((sp,i)=>sp.lastChild.textContent=" "+(i===+r.value?"Toʻgʻri javob":"Variant "+(i+1))));
    $("#cx").onclick=close;$("#prg").onclick=()=>$("#pollBtn").click();
    $("#pf2").onsubmit=async e=>{e.preventDefault();try{applyAud(await api("/live/"+LIVE.code+"/poll",{method:"POST",body:{q:$("#pq").value,options:$$(".po").map(x=>x.value),answer:+(($('input[name="pa"]:checked')||{}).value||0)}}));close();toast("Savol talabalarga yuborildi")}catch(er){toast(er.message)}}}
  catch(e){sheet('<h2 style="font-size:20px;margin:0 0 8px">Savol tuzilmadi</h2><p>'+esc(e.message)+'</p><div class="row" style="justify-content:flex-end"><button class="btn primary" id="cx">Yopish</button></div>');$("#cx").onclick=close}};
async function startLive(groupId){try{if(!await flushEnd())throw new Error("Server bilan aloqa yoʻq. Qayta urinib koʻring");const st=await api("/live",{method:"POST",body:{tab:TAB,group_id:groupId||0}});
    if(st.existing&&restoreBoard(st.state))toast("Ochiq efiringiz davom ettirildi");AUD=null;LIVE=st;$$(".draft").forEach(x=>S.started&&x.remove());liveLast="";liveUI();livePush(true);go("live");liveSheet();if(groupId)toast("Guruh aʼzolariga eslatma yuborildi")}catch(e){toast(e.message)}}
$("#live").onclick=()=>LIVE?liveSheet():startLive(0);

/* ---------- kirish / roʻyxatdan oʻtish ---------- */
let booted=false,authMode="login",regRole="teacher";
const booted_=()=>document.documentElement.classList.remove("booting");
const APPM=window.ASISTA_APP||null;
function showAuth(){booted_();if(APPM)regRole=APPM;if(location.hash==="#reg"){authMode="reg";regRole=APPM||"student";history.replaceState(null,"","#")}$("#auth").hidden=false;drawAuth();if(window.AuthLens)AuthLens.start($("#auth"))}
function drawAuth(){const reg=authMode==="reg";
  $("#authBox").innerHTML='<div class="auth-top">'+(window.ASISTA_THEME_BTN||"")+(window.I18N?I18N.switcher():"")+'</div><img src="logo.png" alt="" width="52" height="52"><h1>'+(reg?"Akkaunt yaratish":"ASISTA ga kirish")+'</h1><p class="muted">'+(reg?"Oʻqituvchi sifatida roʻyxatdan oʻting. Darslaringiz faqat sizga koʻrinadi.":"Siz gapirasiz, AI doskaga chizadi.")+'</p>'+
    '<form id="af" class="form">'+(reg?'<div class="role-sw" role="radiogroup" aria-label="Kim sifatida"><button type="button" role="radio" data-r="teacher" aria-checked="'+(regRole==="teacher")+'">Oʻqituvchi</button><button type="button" role="radio" data-r="student" aria-checked="'+(regRole==="student")+'">Talaba</button><i></i></div>'+
      '<label class="fld"><span>Ism familiya</span><input class="inp" id="aName" autocomplete="name" required></label><label class="fld"><span id="aDepL">'+(regRole==="student"?"Guruh (ixtiyoriy)":"Kafedra (ixtiyoriy)")+'</span><input class="inp" id="aDep"></label>':"")+
    '<label class="fld"><span>Login yoki email</span><input class="inp" id="aLogin" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="masalan: ism@gmail.com" required></label><label class="fld"><span>Parol</span><input class="inp" id="aPw" type="password" autocomplete="'+(reg?"new-password":"current-password")+'" required></label><p class="ferr" id="aerr"></p>'+
    '<button class="btn primary" id="ago" style="width:100%;padding:12px">'+(reg?"Roʻyxatdan oʻtish":"Kirish")+'</button></form><p class="muted" style="margin:14px 0 0;font-size:14px">'+(reg?"Akkauntingiz bormi? ":"Akkauntingiz yoʻqmi? ")+'<button class="lnk" id="asw">'+(reg?"Kirish":"Roʻyxatdan oʻtish")+"</button></p><a class=\"join-cta\" href=\"/asista/l/\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M8 12h8\"/></svg>Darsga qoʻshilish · QR yoki kod</a>";
  $("#asw").onclick=()=>{authMode=reg?"login":"reg";drawAuth()};
  if(APPM){const sw=$("#authBox .role-sw");if(sw)sw.hidden=true;const t=$("#authBox h1");if(t&&!reg)t.textContent=APPM==="teacher"?"ASISTA Teacher":"ASISTA Student";if(APPM==="teacher"){const j=$("#authBox .join-cta");if(j)j.remove()}}
  $$("#authBox .role-sw [data-r]").forEach(b=>b.onclick=()=>{regRole=b.dataset.r;$$("#authBox .role-sw [data-r]").forEach(x=>x.setAttribute("aria-checked",x===b));$("#authBox .role-sw").dataset.r=regRole;$("#aDepL").textContent=regRole==="student"?"Guruh (ixtiyoriy)":"Kafedra (ixtiyoriy)"});
  const rs=$("#authBox .role-sw");if(rs)rs.dataset.r=regRole;
  $("#af").onsubmit=async e=>{e.preventDefault();$("#ago").disabled=true;$("#aerr").textContent="";
    try{const body={login:$("#aLogin").value,password:$("#aPw").value};if(reg){body.name=$("#aName").value;body.role=regRole;if(regRole==="student")body.group=$("#aDep").value;else body.department=$("#aDep").value}
      const me=await api(reg?"/auth/register":"/auth/login",{method:"POST",body});if(wrongApp(me))return;if(me.role==="student"){location.replace("/asista/l/");return}PROF=me.profile;MEA=me;ME_ID=me.id;setRole(me.role);$("#auth").hidden=true;boot();if(reg)toast("Xush kelibsiz, "+PROF.name)}
    catch(er){$("#aerr").textContent=er.message;$("#ago").disabled=false}};
  setTimeout(()=>(reg?$("#aName"):$("#aLogin")).focus(),50)}
/* ilova va akkaunt turi mos kelmasa (Teacher ilovasida talaba yoki aksincha) — kirish toʻxtatiladi */
function wrongApp(me){const isStu=me.role==="student";if(!APPM||(APPM==="student")===isStu)return false;
  booted_();$("#auth").hidden=false;$("#authBox").innerHTML='<div class="auth-top">'+(window.ASISTA_THEME_BTN||"")+(window.I18N?I18N.switcher():"")+'</div><img src="logo.png" alt="" width="52" height="52"><h1>'+(APPM==="teacher"?"Bu ilova oʻqituvchilar uchun":"Bu ilova talabalar uchun")+'</h1><p class="muted">'+
    (APPM==="teacher"?"Siz talaba akkaunti bilan kirdingiz. Talabalar uchun <b>ASISTA Student</b> ilovasini oʻrnating.":"Siz oʻqituvchi akkaunti bilan kirdingiz. Oʻqituvchilar uchun <b>ASISTA Teacher</b> ilovasini oʻrnating.")+'</p><button class="btn primary" id="wa" style="width:100%;padding:12px">Boshqa akkaunt bilan kirish</button>';
  $("#wa").onclick=async()=>{try{await fetch(API+"/auth/logout",{method:"POST"})}catch(_){}location.replace(location.pathname)};return true}
async function logout(){clearDraft();try{await api("/auth/logout",{method:"POST"})}catch(_){}location.hash="";location.reload()}
function changePw(){sheet('<h2 style="font-size:20px;margin:0 0 14px">Parolni oʻzgartirish</h2><form id="pwf" class="form"><label class="fld"><span>Joriy parol</span><input class="inp" id="pwo" type="password" autocomplete="current-password" required></label><label class="fld"><span>Yangi parol (kamida 6 belgi)</span><input class="inp" id="pwn" type="password" autocomplete="new-password" required></label><p class="ferr" id="pwe"></p><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="cx">Bekor qilish</button><button class="btn primary">Saqlash</button></div></form>');
  $("#cx").onclick=close;$("#pwf").onsubmit=async e=>{e.preventDefault();try{await api("/auth/password",{method:"POST",body:{old:$("#pwo").value,new:$("#pwn").value}});close();toast("Parol oʻzgartirildi")}catch(er){$("#pwe").textContent=er.message}}}

/* ---------- rahbariyat paneli ---------- */
function setRole(r){ROLE=r||"teacher";$('.nav[data-go="admin"]').hidden=ROLE!=="admin"}
function barsSVG(arr){const mx=Math.max(1,...arr),W=420,H=150,bw=W/arr.length;
  return'<svg viewBox="0 0 '+W+' '+(H+24)+'" style="width:100%;height:auto" role="img" aria-label="Haftalik darslar">'+[0,.5,1].map(g=>'<line x1="0" x2="'+W+'" y1="'+(H-g*(H-16)).toFixed(1)+'" y2="'+(H-g*(H-16)).toFixed(1)+'" stroke="var(--line)"/>').join("")+
  arr.map((v,i)=>{const h=v/mx*(H-16),x=i*bw+bw*.2;return'<rect x="'+x.toFixed(1)+'" y="'+(H-h).toFixed(1)+'" width="'+(bw*.6).toFixed(1)+'" height="'+Math.max(h,2).toFixed(1)+'" rx="5" fill="'+(i===arr.length-1?"var(--acc)":"color-mix(in srgb,var(--acc) 35%,transparent)")+'"/>'+(v?'<text x="'+(x+bw*.3).toFixed(1)+'" y="'+(H-h-5).toFixed(1)+'" text-anchor="middle" class="cv">'+v+"</text>":"")+'<text x="'+(x+bw*.3).toFixed(1)+'" y="'+(H+17)+'" text-anchor="middle" class="cl">'+(i===arr.length-1?"Shu hafta":(arr.length-1-i)+" h. oldin")+"</text>"}).join("")+"</svg>"}
async function drawAdmin(){$("#ownl").hidden=!(MEA&&MEA.owner);let A;try{A=await api("/admin/overview")}catch(e){$("#adt").innerHTML='<div class="card empty-state" style="grid-column:1/-1"><b>'+esc(e.message)+"</b></div>";return}
  const T=A.totals,it=[[T.teachers,"Oʻqituvchilar"],[T.lessons,"Oʻtilgan darslar"],[T.hours,"Dars soatlari"],[T.avg_score==null?"—":T.avg_score+"%","Oʻrtacha test natijasi"]];
  $("#adt").innerHTML=it.map(i=>'<div class="card stat glow"><b>'+i[0]+"</b><span>"+i[1]+"</span></div>").join("");
  $("#adw").innerHTML='<div id="act">'+barsSVG(A.weeks)+"</div>";
  const tot=A.subjects.reduce((a,b)=>a+b[1],0)||1;
  $("#ads").innerHTML=A.subjects.length?A.subjects.map(([s,n])=>'<div class="sub"><div class="row" style="justify-content:space-between"><span>'+esc(s)+"</span><b>"+n+'</b></div><div class="bar"><i style="width:'+(n/tot*100).toFixed(0)+'%;background:var(--acc)"></i></div></div>').join("")+(T.live?'<p class="muted" style="margin:12px 0 0;font-size:13px">Hozir jonli efirda: '+T.live+" ta dars</p>":""):'<p class="muted">Hali dars yoʻq.</p>';
  $("#adn").textContent=A.teachers.length+" nafar";
  const sc=v=>v==null?'<span class="muted">—</span>':'<span class="meter"><i style="width:'+v+'%;background:'+(v>=70?"var(--ok)":v>=50?"var(--warn)":"var(--bad)")+'"></i></span>'+v+"%";
  $("#adtab").innerHTML='<thead><tr><th>Oʻqituvchi</th><th class="n">Darslar</th><th class="n">Shu hafta</th><th class="n">Soat</th><th class="n">Vizual</th><th class="n">Test topshirgan</th><th>Oʻrtacha natija</th><th>Oxirgi dars</th></tr></thead><tbody>'+
    A.teachers.map(t=>'<tr><td><div class="who2"><div class="av">'+esc(initials(t.name))+'</div><div><b>'+esc(t.name)+(t.role==="admin"?' <span class="pill" style="font-size:10px;padding:1px 7px">admin</span>':"")+"</b><small>"+esc([t.title,t.department].filter(Boolean).join(" · ")||"—")+'</small></div></div></td><td class="n">'+t.lessons+'</td><td class="n">'+t.week+'</td><td class="n">'+t.hours+'</td><td class="n">'+t.visuals+'</td><td class="n">'+t.attempts+"</td><td>"+sc(t.avg_score)+"</td><td>"+(t.last?fmtDate(t.last):'<span class="muted">hali yoʻq</span>')+"</td></tr>").join("")+"</tbody>";
  $("#adr").innerHTML=A.recent.length?A.recent.map(l=>'<div class="li"><div><b>'+esc(l.topic)+"</b><small>"+esc(l.teacher)+(l.subject?" · "+esc(l.subject):"")+"</small></div><span class=\"muted\" style=\"font-size:13px\">"+fmtDate(l.created)+"</span></div>").join(""):'<p class="muted">Hali dars yoʻq.</p>'}

/* ---------- klaviatura: M — mikrofon, P — proyektor, N — namuna dars ---------- */
addEventListener("keydown",e=>{if(e.ctrlKey||e.metaKey||e.altKey||/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)||$("#ov").classList.contains("on")||!$("#auth").hidden)return;
  if(!$("#s-live").classList.contains("on"))return;const k=e.key.toLowerCase();
  if(k==="m"){e.preventDefault();$("#mic").click()}else if(k==="p"){e.preventDefault();$("#pjb").click()}
  else if(k==="arrowright"||k==="pagedown"){e.preventDefault();goPage(S.pg+1)}else if(k==="arrowleft"||k==="pageup"){e.preventDefault();goPage(S.pg-1)}});

/* ---------- qoralama: sahifa yangilansa ham dars yoʻqolmaydi ---------- */
let ME_ID=0;const draftKey=()=>"asista_draft_u"+ME_ID;
function saveDraft(){if(!booted||!S.lines.length||S.demo)return;try{localStorage.setItem(draftKey(),JSON.stringify({t:Date.now(),topic:S.topic,subject:S.subject,lines:S.lines.slice(-200),notes:S.notes,kw:[...S.kw],secs:S.secs,vis:S.vis,pg:S.pg,board:boardState()}))}catch(_){}}
function clearDraft(){try{localStorage.removeItem(draftKey())}catch(_){}}
setInterval(saveDraft,3000);addEventListener("pagehide",saveDraft);
function readDraft(){let d;try{d=JSON.parse(localStorage.getItem(draftKey())||"null")}catch(_){}
  return d&&Date.now()-d.t<=12*3600e3&&d.lines&&d.lines.length?d:null}
function restoreLesson(d){if(d.board&&d.board.layout)look(d.board.layout);Object.assign(S,{topic:d.topic||"",subject:d.subject||"",lines:d.lines.slice(),secs:d.secs||0,vis:d.vis||0,started:true});(d.kw||[]).forEach(k=>S.kw.add(k));
    if(S.topic){$("#wbt").dataset.t=S.topic;$("#wbt").textContent=tex(S.topic)}
    $("#tr").innerHTML="";d.lines.slice(-30).forEach(t=>{const p=addLine();p.innerHTML=hl(t)});
    (d.notes||[]).forEach(note);{const cs=(d.board||{}).cards||[];cs.forEach(c=>addCard(c));goPage(d.pg!=null?d.pg:Math.max(0,...cs.map(c=>c.pg||0)),true)}S.vis=d.vis||S.vis;
    if(d.board&&d.board.sd){$("#sd").value=d.board.sd.d;$("#ss").value=d.board.sd.s;chart();["#ld","#ls"].forEach(i=>$(i).classList.add("on"));if(d.board.sd.eq)$("#eqg").classList.add("on");upd()}
    $("#timer").textContent=String(Math.floor(S.secs/60)).padStart(2,"0")+":"+String(S.secs%60).padStart(2,"0");draw()}
function offerDraft(){const d=readDraft();if(!d||S.lines.length||S.started||$(".draft"))return;
  const box=document.createElement("div");box.className="draft";box.innerHTML='<b>Tugallanmagan dars topildi</b><span>«<span data-noi18n>'+esc(d.topic||"Mavzusiz")+"</span>» · "+d.lines.length+" gap · "+new Date(d.t).toLocaleTimeString("uz",{hour:"2-digit",minute:"2-digit"})+'</span><div class="row"><button class="btn primary sm" id="drY">Davom ettirish</button><button class="btn ghost sm" id="drN">Oʻchirish</button></div>';
  $("#hint").prepend(box);
  $("#drN").onclick=()=>{clearDraft();box.remove()};
  $("#drY").onclick=()=>{box.remove();restoreLesson(d);toast("Dars tiklandi")}}

/* ---------- guruhlar ---------- */
const fmtWhen=ts=>new Date(ts*1000).toLocaleString("uz",{weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
async function drawGroups(){const box=$("#grl");let gs=[];try{gs=await api("/groups")}catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+"</p>";return}
  box.innerHTML='<div class="row" style="justify-content:space-between;margin-bottom:14px"><p class="muted" style="margin:0">Guruh oching, talabalarni havola yoki QR bilan taklif qiling va guruhga dars oʻting.</p><button class="btn primary" id="gnew">+ Yangi guruh</button></div>'+
    (gs.length?'<div class="grp-grid">'+gs.map(g=>'<button class="card grp glow" data-g="'+g.id+'">'+(g.subject?'<span class="pill">'+esc(g.subject)+"</span>":"")+"<h2>"+esc(g.name)+'</h2><span class="meta">'+g.members+" aʼzo"+(g.members_only?" · faqat aʼzolar":"")+"</span>"+
      (g.live?'<span class="live-tag">Dars ketmoqda · '+esc(g.live)+"</span>":g.next?'<span class="meta">Keyingi dars: '+esc(fmtWhen(g.next.start))+"</span>":"")+"</button>").join("")+"</div>":
      '<div class="card empty-state"><b>Hali guruh yoʻq</b><p class="muted">Guruh ochsangiz, talabalar taklif havolasi orqali qoʻshiladi. Guruhga dars boshlaganingizda hammasiga eslatma boradi.</p></div>');
  $("#gnew").onclick=newGroup;$$("#grl [data-g]").forEach(b=>b.onclick=()=>openGroup(+b.dataset.g))}
function newGroup(){sheet('<h2 style="font-size:20px;margin:0 0 14px">Yangi guruh</h2><form id="gf" class="form"><label class="fld"><span>Guruh nomi</span><input class="inp" id="gn" placeholder="Masalan: IQ-21 Mikroiqtisodiyot" required></label><label class="fld"><span>Fan (ixtiyoriy)</span><input class="inp" id="gs" value="'+esc((PROF.subjects||[])[0]||"")+'"></label><p class="ferr" id="ge"></p><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="cx">Bekor qilish</button><button class="btn primary">Yaratish</button></div></form>');
  $("#cx").onclick=close;setTimeout(()=>$("#gn").focus(),50);$("#gf").onsubmit=async e=>{e.preventDefault();try{const g=await api("/groups",{method:"POST",body:{name:$("#gn").value,subject:$("#gs").value}});toast("Guruh yaratildi");drawGroups();openGroup(g.id)}catch(er){$("#ge").textContent=er.message}}}
async function openGroup(id){let g;try{g=await api("/groups/"+id)}catch(e){return toast(e.message)}
  const url=location.origin+"/asista/g/"+g.code,here=new Set(g.present||[]);
  sheet('<div class="sheet-wide"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><p class="eyebrow">'+esc(g.subject||"Guruh")+" · "+g.members+' aʼzo</p><h2 style="font-size:24px;margin:4px 0 0">'+esc(g.name)+'</h2></div><div class="row">'+
      (g.live?'<button class="btn primary" id="gjoin">Efirga qaytish</button>':'<button class="btn primary" id="gstart">Guruhga dars boshlash</button>')+"</div></div>"+
    '<div class="share"><div class="qr">'+qrSVG(url)+'</div><div style="flex:1;min-width:0"><b>Taklif havolasi</b><p class="muted" style="margin:2px 0 8px;font-size:13px">Talaba havolani ochsa yoki QR ni skanerlasa, akkaunti bilan guruhga qoʻshiladi. Kod: <b>'+esc(g.code)+'</b></p><div class="row"><input class="inp" readonly value="'+esc(url)+'"><button class="btn sec sm" id="gcp">Nusxalash</button><button class="btn ghost sm" id="grc" title="Eski havola ishlamay qoladi">Yangi havola</button></div>'+
      '<label class="ck" style="padding-bottom:0"><input type="checkbox" id="gmo"'+(g.members_only?" checked":"")+'><span>Guruh darslariga faqat aʼzolar kira oladi</span></label></div></div>'+
    '<div class="two" style="margin-top:16px;align-items:start"><div><h2>Aʼzolar <span class="muted" style="font-weight:500;font-size:13px">'+g.members+'</span></h2><div class="row" style="flex-wrap:nowrap;margin-bottom:6px"><input class="inp" id="gq" placeholder="Talabani qidirish: ism, login, email yoki telefon" autocomplete="off"></div><div id="gres"></div>'+
      '<div class="list" id="gmem">'+(g.members_list.length?g.members_list.map(m=>'<div class="mem" data-u="'+m.id+'">'+ACC.avatar(m.name,m.avatar,40)+"<div><b>"+esc(m.name)+"</b><small>"+esc([m.group,m.attended+" ta darsda qatnashgan",m.avg!=null?"test "+m.avg+"%":""].filter(Boolean).join(" · "))+"</small></div>"+(here.has(m.id)?'<span class="here" title="Hozir darsda"></span>':"")+"</div>").join(""):'<p class="muted">Hali aʼzo yoʻq. Taklif havolasini ulashing yoki qidirib qoʻshing.</p>')+"</div></div>"+
      '<div><h2>Dars jadvali</h2><div class="list">'+(g.schedule.length?g.schedule.map(sc=>'<div class="li"><div><b>'+esc(sc.title)+"</b><small>"+esc(fmtWhen(sc.start))+" · "+sc.dur_min+' daq</small></div><button class="btn ghost sm" data-sdel="'+sc.id+'">Oʻchirish</button></div>').join(""):'<p class="muted" style="margin:0 0 8px">Rejalashtirilgan dars yoʻq.</p>')+"</div>"+
      '<form id="gsf" class="form" style="margin-top:10px;gap:8px"><input class="inp" id="gst" placeholder="Dars mavzusi"><div class="row" style="flex-wrap:nowrap"><input class="inp" type="datetime-local" id="gsd"><input class="inp" type="number" id="gsm" value="'+(PROF.lesson_min||80)+'" min="10" max="300" style="max-width:90px" aria-label="Davomiylik, daqiqa"></div><button class="btn sec">Jadvalga qoʻshish</button><small class="muted">Aʼzolarga darhol, 10 daqiqa oldin va dars vaqtida eslatma boradi.</small></form></div></div>'+
    '<div class="row" style="margin-top:20px;justify-content:space-between"><div class="row"><button class="btn red" id="gdel">Guruhni oʻchirish</button><button class="btn ghost" id="gren">Nomini oʻzgartirish</button></div><button class="btn primary" id="cx">Yopish</button></div></div>',true);
  $("#cx").onclick=close;$("#gcp").onclick=()=>copyText(url);
  $("#grc").onclick=async()=>{try{await api("/groups/"+id+"/code",{method:"POST"});toast("Yangi havola yaratildi");openGroup(id)}catch(e){toast(e.message)}};
  $("#gmo").onchange=async e=>{try{await api("/groups/"+id,{method:"PATCH",body:{members_only:e.target.checked}});toast("Saqlandi")}catch(er){toast(er.message)}};
  if($("#gstart"))$("#gstart").onclick=()=>{close();startLive(id)};if($("#gjoin"))$("#gjoin").onclick=()=>{close();go("live")};
  $("#gren").onclick=async()=>{const n=prompt("Guruh nomi",g.name);if(!n)return;try{await api("/groups/"+id,{method:"PATCH",body:{name:n}});openGroup(id);drawGroups()}catch(e){toast(e.message)}};
  $("#gdel").onclick=async()=>{const b=$("#gdel");if(!b.dataset.c){b.dataset.c=1;b.textContent="Rostdan oʻchirilsinmi? Yana bosing";return}try{await api("/groups/"+id,{method:"DELETE"});close();toast("Guruh oʻchirildi");drawGroups()}catch(e){toast(e.message)}};
  $$("#gmem .mem").forEach(m=>m.onclick=()=>memberProfile(+m.dataset.u,id));
  $$("[data-sdel]").forEach(b=>b.onclick=async()=>{try{await api("/schedule/"+b.dataset.sdel,{method:"DELETE"});openGroup(id)}catch(e){toast(e.message)}});
  const d=new Date(Date.now()+86400e3);d.setMinutes(0,0,0);$("#gsd").value=new Date(d-d.getTimezoneOffset()*60e3).toISOString().slice(0,16);
  $("#gsf").onsubmit=async e=>{e.preventDefault();const t=new Date($("#gsd").value).getTime()/1000;if(!t)return toast("Vaqtni tanlang");
    try{await api("/groups/"+id+"/schedule",{method:"POST",body:{title:$("#gst").value,start:t,dur_min:+$("#gsm").value}});toast("Jadvalga qoʻshildi, aʼzolarga xabar ketdi");openGroup(id)}catch(er){toast(er.message)}};
  let st;$("#gq").oninput=()=>{clearTimeout(st);st=setTimeout(async()=>{const v=$("#gq").value.trim();if(v.length<2){$("#gres").innerHTML="";return}
    try{const r=await api("/users/search?q="+encodeURIComponent(v));const mem=new Set(g.members_list.map(m=>m.id));
      $("#gres").innerHTML=r.length?'<div class="list" style="margin-bottom:8px">'+r.map(u=>'<div class="mem">'+ACC.avatar(u.name,u.avatar,36)+"<div><b>"+esc(u.name)+"</b><small>@"+esc(u.login)+(u.group?" · "+esc(u.group):"")+"</small></div>"+(mem.has(u.id)?'<span class="muted" style="font-size:12px">aʼzo</span>':'<button class="btn sec sm" data-add="'+u.id+'">Qoʻshish</button>')+"</div>").join("")+"</div>":'<p class="muted" style="font-size:13px">Talaba topilmadi. Talaba avval ASISTA da roʻyxatdan oʻtishi kerak.</p>';
      $$("#gres [data-add]").forEach(b=>b.onclick=async()=>{try{await api("/groups/"+id+"/members",{method:"POST",body:{user_id:+b.dataset.add}});toast("Guruhga qoʻshildi");openGroup(id)}catch(er){toast(er.message)}})}catch(er){toast(er.message)}},350)}}
async function memberProfile(su,gid){let p;try{p=await api("/members/"+su)}catch(e){return toast(e.message)}const st=p.stats;
  sheet('<div class="mp-head">'+ACC.avatar(p.name,p.avatar,96)+"<h2>"+esc(p.name)+'</h2><span class="muted">Talaba'+(p.group?" · "+esc(p.group):"")+" · @"+esc(p.login)+"</span>"+
    '<div class="chips">'+(p.email?'<span class="chip">✉ '+esc(p.email)+"</span>":"")+(p.phone?'<span class="chip">☎ '+esc(p.phone)+"</span>":"")+p.groups.map(x=>'<span class="chip">'+esc(x.name)+"</span>").join("")+"</div></div>"+
    (p.bio?'<p class="bio" style="white-space:pre-wrap">'+esc(p.bio)+"</p>":"")+
    '<div class="mp-stats"><div><b>'+st.attended+"/"+st.lessons+'</b><span>Darslarda qatnashgan</span></div><div><b>'+st.tests+'</b><span>Test topshirgan</span></div><div><b>'+(st.avg==null?"—":st.avg+"%")+'</b><span>Oʻrtacha natija</span></div></div>'+
    (st.recent.length?'<h2>Soʻnggi darslari</h2><div class="list">'+st.recent.map(r=>'<div class="li"><div><b>'+esc(r.topic)+"</b><small>"+fmtDate(r.created)+"</small></div>"+(r.score!=null?'<span class="pill '+(r.score/r.total>=.6?"ok":"warn")+'">'+r.score+"/"+r.total+"</span>":'<span class="muted" style="font-size:12px">test yoʻq</span>')+"</div>").join("")+"</div>":"")+
    '<div class="row" style="margin-top:18px;justify-content:space-between">'+(gid?'<button class="btn red" id="mrm">Guruhdan chiqarish</button>':"<span></span>")+'<button class="btn primary" id="cx">'+(gid?"Orqaga":"Yopish")+"</button></div>");
  $("#cx").onclick=()=>gid?openGroup(gid):close();
  if($("#mrm"))$("#mrm").onclick=async()=>{const b=$("#mrm");if(!b.dataset.c){b.dataset.c=1;b.textContent="Rostdan chiqarilsinmi? Yana bosing";return}try{await api("/groups/"+gid+"/members/"+su,{method:"DELETE"});toast("Guruhdan chiqarildi");openGroup(gid)}catch(e){toast(e.message)}}}

/* ---------- talabalar xabarlari ---------- */
let inFilt="open";
async function inboxCount(){try{const r=await api("/inbox/count");const b=$("#nbadge");b.hidden=!r.open;b.textContent=r.open>99?"99+":r.open}catch(_){}}
setInterval(()=>{if(booted)inboxCount()},30000);
let CHATT=null;
function drawInbox(){inboxCount();if(CHATT){CHATT.refresh();return}
  CHATT=ACC.chat($("#inl"),{me:"t",key:t=>t.sid,toast,person:sid=>"s:"+sid,none:"Talabalar yozganda yoki saqlangan joydan savol berganda suhbatlar shu yerda chiqadi.",
    threads:()=>api("/chat"),open:async sid=>{const d=await api("/chat/"+encodeURIComponent(sid));inboxCount();return{peer:{name:d.student.name,avatar:d.student.avatar,sub:"Talaba"},messages:d.messages}},
    send:(sid,text)=>api("/chat/"+encodeURIComponent(sid)+"/send",{method:"POST",body:{text}}),draft:sid=>api("/chat/"+encodeURIComponent(sid)+"/draft",{method:"POST"}),
    audio:id=>API+"/chat/note/"+id+"/audio",viewing:(sid,on)=>api("/chat/"+encodeURIComponent(sid)+"/viewing",{method:"POST",body:{on}})})}

/* ---------- boʻsh doska: boʻr bilan yozish va jonli namuna izohi ---------- */
/* boʻsh doskada turli fanlardan namunalar navbat bilan "yoziladi" */
const HDEMO=[
  {s:"Biologiya",say:"«Fotosintez qanday kechadi?»",t:"Fotosintez",b:"6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂",c:"g"},
  {s:"Matematika",say:"«Pifagor teoremasini eslaymiz»",t:"Pifagor teoremasi",b:"c² = a² + b²",c:"r"},
  {s:"Fizika",say:"«Kuch nimaga teng?»",t:"Nyutonning 2-qonuni",b:"F = m · a",c:"b"},
  {s:"Tarix",say:"«Temuriylar davlati qachon tuzilgan?»",t:"Amir Temur davlati",b:"1370 → Samarqand poytaxt",c:"g"},
  {s:"Ingliz tili",say:"«Present Perfect qanday yasaladi?»",t:"Present Perfect",b:"have / has + V3",c:"b"}];
let hcapT=[],hIdx=0;look({});
function hintAnim(){if($("#hint").hidden)return;const big=$("#hbig");{const t=s=>window.I18N?I18N.t(s):s;big.innerHTML=t("Siz gapiring.")+"<br>"+t("Doska chizadi.")}if(window.FX)FX.chalk(big,55);
  hcapT.forEach(clearTimeout);hcapT=[];const cap=$("#hcap"),box=$("#hdemo");
  const cycle=()=>{if($("#hint").hidden)return;const d=HDEMO[hIdx++%HDEMO.length];cap.textContent="Ustoz: "+d.say;hintArt();
    box.innerHTML='<span class="hd-sub">'+esc(d.s)+'</span><b class="hd-t hd-c'+d.c+'"></b><span class="hd-b"></span><span class="hd-ok">AI doskaga yozdi ✓</span>';box.classList.remove("done");
    hcapT.push(setTimeout(()=>{if(window.FX)write(box.querySelector(".hd-t"),d.t,45);else box.querySelector(".hd-t").textContent=d.t},900));
    hcapT.push(setTimeout(()=>write(box.querySelector(".hd-b"),d.b,55),900+d.t.length*45+250));
    hcapT.push(setTimeout(()=>box.classList.add("done"),900+d.t.length*45+d.b.length*55+600));
    hcapT.push(setTimeout(cycle,6500))};cycle()}
new MutationObserver(()=>{if(!$("#hint").hidden&&!$("#hbig").classList.contains("chalking"))hintAnim()}).observe($("#hint"),{attributes:true,attributeFilter:["hidden"]});

/* ---------- real-time: yangi savollar va bildirishnomalar shu zahoti ---------- */
let ES=null;
function startStream(){if(ES)return;ES=new EventSource(API+"/me/stream");
  ES.onmessage=e=>{let d;try{d=JSON.parse(e.data)}catch(_){return}
    if(d.type==="chat"||d.type==="chat_seen"){if(CHATT)CHATT.onEvent(d.sid,d);
      if(d.type==="chat"){inboxCount();const open=$("#s-inbox").classList.contains("on")&&CHATT&&CHATT.current()===d.sid;if(!open){toast("Yangi xabar: "+(d.name||"Talaba"));ACC.sfx("notify");if(window.ASISTA_HAPTIC)ASISTA_HAPTIC(60)}}}
    if(d.type==="notif_sync")ACC.refresh();
    if(d.type==="notif"){ACC.refresh();if(d.kind==="start"||d.kind==="soon")toast(d.title)}}}

/* ---------- start ---------- */
function boot(){booted_();if(booted){paintProfile();return go(TT[location.hash.slice(1)]?location.hash.slice(1):"live")}booted=true;
  go(TT[location.hash.slice(1)]?location.hash.slice(1):"live");paintProfile();resumeLive().catch(()=>{}).then(offerDraft);inboxCount();ACC.bell($("#bellBtn"),$("#bellPanel"),toast);ACC.autoPush();startStream();
  if(window.FX){FX.rail($(".side"));FX.dock($(".side"))}hintAnim();
  api("/health").then(h=>{if(!h.ai)toast("AI kaliti sozlanmagan, oddiy rejimda ishlayapti")}).catch(()=>{})}
$("#home").onclick=()=>go("live");$("#who").onclick=()=>go("profile");
addEventListener("hashchange",()=>{const n=location.hash.slice(1);if(booted&&TT[n]&&!$("#s-"+n).classList.contains("on"))go(n)});
upd();draw();micUI();liveUI();
fetch(API+"/auth/me").then(r=>r.ok?r.json():Promise.reject(r)).then(m=>{if(wrongApp(m))return;if(m.role==="student"){location.replace("/asista/l/");return}PROF=m.profile;MEA=m;ME_ID=m.id;setRole(m.role);boot()}).catch(r=>{if(r&&r.status===401)showAuth();else{booted_();toast("Server bilan aloqa yoʻq. Sahifani yangilang")}});

/* foydalanuvchi profili: s:<sid> yoki u:<uid> — ochiladi, "Xabar yozish" suhbatga olib boradi */
window.ASISTA_PERSON=async key=>{const i=key.indexOf(":"),k=key.slice(0,i),v=key.slice(i+1);let p;
  try{p=await api("/people/card?"+(k==="u"?"uid=":"sid=")+encodeURIComponent(v))}catch(e){return toast(e.message)}
  ACC.person(p,{message:()=>{go("inbox");setTimeout(()=>{if(typeof CHATT!=="undefined"&&CHATT)CHATT.open(p.key)},150)}})};

/* iPhone uslubidagi surish (orqaga / dock boʻlimlari) */
if(window.FX&&FX.swipe)FX.swipe();
/* yuqori panel: tugmalar ikonka ko‘rinishida, sichqoncha kelganda yozuv silliq ochiladi */
(()=>{const wrap=b=>{if(!b)return;b.classList.add("xb");
  for(const n of [...b.childNodes])if(n.nodeType===3&&n.textContent.trim()){const s=document.createElement("span");s.className="lbl";s.textContent=n.textContent;n.replaceWith(s)}
  const t=b.querySelector(".lbl")?.textContent.trim();if(t){b.setAttribute("aria-label",t);b.title=t}};
 const all=()=>["#mic","#pollBtn","#live","#go","#rs","#fin"].forEach(s=>wrap($(s)));
 all();const mo=new MutationObserver(all);["#mic","#pollBtn","#live","#go","#rs","#fin"].forEach(s=>{const b=$(s);if(b)mo.observe(b,{childList:true})})})();
