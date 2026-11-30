/* ASISTA talaba sahifasi: /asista/s/<token> — saqlangan dars, /asista/l/<kod> — jonli efir. */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const API="/asista/api/public";
const MON=["yan","fev","mar","apr","may","iyun","iyul","avg","sen","okt","noy","dek"];
const fmtDate=ts=>{const d=new Date(ts*1000),L=(window.I18N&&I18N.lang)||"uz";if(L!=="uz")try{return d.toLocaleDateString(L==="ru"?"ru-RU":"en-GB",{day:"numeric",month:"short",year:"numeric"})}catch(_){}return d.getDate()+"-"+MON[d.getMonth()]+" "+d.getFullYear()};
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.i);toast.i=setTimeout(()=>t.classList.remove("on"),2600)}
async function get(path,opt){const r=await fetch(API+path,opt);const d=await r.json().catch(()=>({error:"Server javobi notoʻgʻri"}));if(!r.ok)throw Object.assign(new Error(d.error||"Xatolik"),{status:r.status,data:d});return d}
$("#theme").onclick=()=>window.ASISTA_THEME&&ASISTA_THEME();
let SID;try{SID=localStorage.getItem("asista_sid");if(!SID){SID="s"+crypto.getRandomValues(new Uint32Array(3)).join("");localStorage.setItem("asista_sid",SID)}}catch(_){SID="s"+Math.random().toString(36).slice(2)+Date.now()}
const root=$("#root"),[,,mode,arg]=location.pathname.split("/");
function fail(msg,link){root.innerHTML='<div class="card empty-state"><b>'+esc(msg)+'</b><p class="muted">Havolani oʻqituvchingizdan qayta soʻrang yoki efir kodini kiriting.</p>'+(link?'<a class="btn primary" href="/asista/l/">Efir kodini kiritish</a>':"")+"</div>"}

/* ---------- saqlangan dars ---------- */
async function lessonPage(token){showScreen("room","Dars");let L;try{L=await get("/lesson/"+encodeURIComponent(token))}catch(e){return fail(e.message,true)}
  $("#ttl").textContent=L.topic;
  document.title=L.topic+" · ASISTA";
  try{const k="asista_shares",a=JSON.parse(localStorage.getItem(k)||"[]").filter(x=>x!==token);a.unshift(token);localStorage.setItem(k,JSON.stringify(a.slice(0,100)))}catch(_){}const b=L.board||{},hasBoard=(b.cards||[]).length||b.sd;
  root.innerHTML='<section class="card shead"><p class="eyebrow">'+esc([L.subject,fmtDate(L.created)].filter(Boolean).join(" · "))+'</p><h1>'+esc(L.topic)+'</h1><p class="muted" style="margin:0">'+esc([L.teacher,L.teacher_title,L.department].filter(Boolean).join(" · "))+'</p><div class="row noprint" style="margin-top:14px"><button class="btn ghost sm" onclick="print()">Chop etish yoki PDF</button></div></section>'+
    '<section class="card sec"><h2>Konspekt</h2><p class="summary">'+esc(L.summary)+'</p><div class="chips" style="justify-content:flex-start">'+L.keywords.map(k=>'<span class="chip">'+esc(k)+"</span>").join("")+"</div></section>"+
    (L.homework&&L.homework.length?'<section class="card sec"><h2>Uyga vazifa</h2><ol class="ul" style="font-size:16px">'+L.homework.map(h=>"<li>"+esc(h)+"</li>").join("")+"</ol></section>":"")+
    (hasBoard?'<section class="sec"><h2 style="font-size:13px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);margin:22px 0 14px">Darsdagi doska</h2><div class="board"'+lookAttr(b)+' data-noi18n>'+boardHTML(b)+'</div></section>':
      (L.notes.length?'<section class="card sec"><h2>Muhim fikrlar</h2><ul class="ul">'+L.notes.map(n=>"<li>"+esc(n)+"</li>").join("")+"</ul></section>":""))+
    (L.quiz.length?'<section class="card sec noprint" id="qz"><h2>Mini-test</h2><label class="fld" style="max-width:340px;margin-bottom:6px"><span>Ism familiyangiz</span><input class="inp" id="nm" autocomplete="name" maxlength="60"></label>'+
      L.quiz.map((q,i)=>'<div class="q" data-i="'+i+'"><b>'+(i+1)+". "+esc(q.q)+"</b>"+q.options.map((o,j)=>'<button class="opt" data-j="'+j+'">'+esc(o)+"</button>").join("")+"</div>").join("")+
      '<p class="ferr" id="qe"></p><button class="btn primary" id="qs">Javoblarni yuborish</button></section>':"");
  try{$("#nm").value=localStorage.getItem("asista_name")||""}catch(_){}
  adSlot(root,"lesson",SID);const ans=L.quiz.map(()=>-1);
  $$(".q").forEach(q=>q.querySelectorAll(".opt").forEach(o=>o.onclick=()=>{if(q.dataset.done)return;ans[+q.dataset.i]=+o.dataset.j;q.querySelectorAll(".opt").forEach(x=>x.classList.toggle("sel",x===o))}));
  const qs=$("#qs");if(qs)qs.onclick=async()=>{const name=$("#nm").value.trim();if(!name){$("#qe").textContent="Ismingizni yozing, natija oʻqituvchiga shu ism bilan boradi";$("#nm").focus();return}
    if(ans.includes(-1)){$("#qe").textContent="Hamma savolga javob bering";return}
    qs.disabled=true;$("#qe").textContent="";try{localStorage.setItem("asista_name",name)}catch(_){}
    try{const r=await get("/lesson/"+encodeURIComponent(token)+"/attempt",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,answers:ans,sid:SID})});
      const my=r.answers||ans;$$(".q").forEach((q,i)=>{q.dataset.done=1;q.querySelectorAll(".opt").forEach((o,j)=>{o.disabled=true;o.classList.remove("sel");if(j===r.correct[i])o.classList.add("good");else if(j===my[i])o.classList.add("bad")})});
      if(r.score===r.total&&!r.repeat&&window.FX){const b=qs.getBoundingClientRect();FX.hearts(b.left+b.width/2,b.top,16)}
      qs.outerHTML='<div class="row" style="gap:16px;margin-top:8px"><span class="score">'+r.score+"/"+r.total+'</span><span class="muted">'+(r.repeat?"Siz bu testni avval topshirgansiz, birinchi natijangiz saqlangan. ":"")+(r.score===r.total?"Barakalla, hammasi toʻgʻri.":"Toʻgʻri javoblar yashil bilan belgilandi.")+(r.repeat?"":" Natija oʻqituvchiga yuborildi.")+"</span></div>"}
    catch(e){$("#qe").textContent=e.message;qs.disabled=false}}}

/* ---------- jonli efir ---------- */
/* ---------- talaba ilovasi: boʻlimlar ---------- */
const TTS={join:"Darsga qoʻshilish",groups:"Guruhlarim",chat:"Xabarlar",my:"Darslarim",saved:"Saqlanganlar",prof:"Profil"};
const inRoom=()=>((mode==="l"||mode==="s"||mode==="g")&&arg);
function showScreen(n,title){$$(".screen").forEach(x=>x.classList.toggle("on",x.id==="s-"+n));
  const act=n==="room"?(mode==="s"?"my":"join"):n;$$(".nav").forEach(b=>b.classList.toggle("on",b.dataset.go===act));
  $("#ttl").textContent=title||TTS[n]||"ASISTA";$(".screens").scrollTop=0;
  if(TTS[n]){if(location.hash.slice(1)!==n)history.replaceState(null,"","#"+n);document.title=TTS[n]+" · ASISTA"}
  if(n!=="join")stopScan();if(n!=="chat"&&typeof CHAT!=="undefined"&&CHAT)CHAT.leave();if(n==="join"){renderJoin();adSlot($("#s-join"),"join",SID)}if(n==="my")loadMy();if(n==="groups")loadGroups();if(n==="chat")initChat();if(n==="saved")loadNotes();if(n==="prof")renderProf()}
/* darsdan chiqishni tasdiqlash (dock tugmasi, orqaga, tabni yopish) */
let leaveGuard=false;
function confirmLeave(go){if(document.querySelector(".leave-ov"))return;const m=document.createElement("div");m.className="leave-ov";m.setAttribute("role","dialog");m.setAttribute("aria-modal","true");
  m.innerHTML='<div class="leave-card"><div class="jg-ico" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg></div><h2>Darsdan chiqmoqchimisiz?</h2><p class="muted">Dars davom etmoqda. Chiqsangiz, doskadagi oʻzgarishlar va oʻqituvchi tushuntirishini kuzatmay qolasiz. Qaytib kirsangiz, davomat qayta soʻraladi.</p><div class="row" style="justify-content:center"><button class="btn primary" data-n>Darsda qolish</button><button class="btn red" data-y>Chiqish</button></div></div>';
  document.body.appendChild(m);m.querySelector("[data-n]").focus();
  const esc=e=>{if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();m.remove();document.removeEventListener("keydown",esc,true)}};document.addEventListener("keydown",esc,true);
  m.querySelector("[data-n]").onclick=()=>m.remove();m.querySelector("[data-y]").onclick=()=>{leaveGuard=false;m.remove();go()};
  m.onclick=e=>{if(e.target===m)m.remove()}}
function sgo(n){if(inRoom()){const go=()=>{location.href="/asista/l/#"+n};if(leaveGuard)confirmLeave(go);else go();return}showScreen(n)}
addEventListener("popstate",()=>{if(!leaveGuard)return;history.pushState({asistaRoom:1},"",location.href);confirmLeave(()=>{location.href="/asista/l/#join"})});
addEventListener("beforeunload",e=>{if(leaveGuard){e.preventDefault();e.returnValue=""}});
document.addEventListener("click",e=>{const a=e.target.closest&&e.target.closest('a[href^="/asista/s/"]');if(a)leaveGuard=false},true);
$$(".nav[data-go]").forEach(b=>b.onclick=()=>sgo(b.dataset.go));$("#home").onclick=()=>sgo("join");$("#who").onclick=()=>sgo("prof");
addEventListener("hashchange",()=>{const n=location.hash.slice(1);if(!inRoom()&&TTS[n])showScreen(n)});
const initials=n=>String(n||"?").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase()||"?";
function paintWho(){let nm="";try{nm=localStorage.getItem("asista_name")||""}catch(_){}const name=ME?ME.profile.name:(nm||"Mehmon");
  $("#whoName").textContent=name;const wa=$("#wav");wa.innerHTML=ME&&ME.avatar?'<img src="'+esc(ME.avatar)+'" alt="">':esc(initials(name));wa.classList.toggle("av-img",!!(ME&&ME.avatar));$("#whoRole").textContent=ME?("Talaba"+(ME.profile.group?" · "+ME.profile.group:"")):"Akkauntsiz";
  $("#crumb").textContent=ME?("Talaba"+(ME.profile.group?" · "+ME.profile.group:"")):"Talaba"}
function codeForm(){try{const p=JSON.parse(localStorage.getItem("asista_pending")||"null");localStorage.removeItem("asista_pending");if(p&&Date.now()-p.t<3*3600e3&&/^[A-Z0-9]{5}$/.test(p.code)){location.replace("/asista/l/"+p.code);return}}catch(_){}
  const n=location.hash.slice(1);showScreen(TTS[n]?n:"join")}
function renderJoin(){const box=$("#s-join");if(box.dataset.r){initScanner(true);return}box.dataset.r=1;
  box.innerHTML=(ME?'<div class="hello"><p class="eyebrow">Xush kelibsiz</p><h2>Salom, '+esc((ME.profile.name||"").split(" ")[0])+'!</h2></div>':"")+
    '<section class="card joinc"><button class="scan-btn" id="scanBtn"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M7 12h10"/></svg><span><b>QR kodni skanerlash</b><small>Oʻqituvchi ekranidagi QR ga kamerani tuting</small></span></button>'+
    '<div class="scanner" id="scanner" hidden><video id="scv" playsinline muted></video><div class="scan-frame"><i></i></div><button class="ib scan-x" id="scanX" aria-label="Skanerni yopish"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button><p class="scan-hint" id="scanHint">QR kodni ramka ichiga joylang</p></div>'+
    '<div class="or"><span>yoki kodni kiriting</span></div><form id="cf" class="row" style="justify-content:center;flex-wrap:nowrap"><input class="inp codein" id="code" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="ABCDE" aria-label="Efir yoki guruh kodi"><button class="btn primary">Ulanish</button></form></section>'+
    (ME?"":'<a class="join-cta" href="/asista/#reg">Talaba akkauntini yarating: darslaringiz barcha qurilmalarda saqlanadi</a>');
  $("#cf").onsubmit=e=>{e.preventDefault();const c=parseCode($("#code").value);if(c)location.href=c.path;else toast("Efir kodi 5 belgi, guruh kodi 6 belgi")};
  initScanner()}
function loadMy(){let shares=[];try{shares=JSON.parse(localStorage.getItem("asista_shares")||"[]")}catch(_){}
  get("/my",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,shares})}).then(list=>{MYL=list;
    $("#my").innerHTML=list.length?'<div class="lgrid">'+list.map(l=>'<a class="card lc mine glow" href="/asista/s/'+encodeURIComponent(l.share)+'">'+(l.subject?'<span class="pill">'+esc(l.subject)+"</span>":"")+"<h2>"+esc(l.topic)+'</h2><span class="meta">'+esc(l.teacher)+" · "+fmtDate(l.created)+'</span><div class="chips" style="justify-content:flex-start;margin-top:10px">'+
      (l.present?'<span class="chip ok">Qatnashgan</span>':"")+(l.quiz?(l.score!=null?'<span class="chip '+(l.score/l.total>=.6?"ok":"warn")+'">Test: '+l.score+"/"+l.total+"</span>":'<span class="chip warn">Test topshirilmagan</span>'):"")+(l.homework.length?'<span class="chip">Vazifa: '+l.homework.length+"</span>":"")+"</div></a>").join("")+"</div>":
      '<div class="card empty-state"><b>Hali dars yoʻq</b><p class="muted">Jonli darsga qoʻshilsangiz yoki oʻqituvchi yuborgan havolani ochsangiz, darslaringiz shu yerda saqlanib boradi.</p><button class="btn primary" onclick="sgo(\'join\')">Darsga qoʻshilish</button></div>'}).catch(e=>{$("#my").innerHTML='<p class="muted">'+esc(e.message)+"</p>"})}
let MYL=null,NOTESL=null;
async function renderProf(){const box=$("#s-prof");
  if(!ME){box.innerHTML='<div class="card empty-state"><b>Talaba akkaunti</b><p class="muted">Akkaunt yaratsangiz, darslaringiz, test natijalari va saqlanganlaringiz istalgan telefonda koʻrinadi, guruhlarga qoʻshila olasiz. Hozirgi telefondagilar ham akkauntga oʻtkaziladi.</p><div class="row" style="justify-content:center"><a class="btn primary" href="/asista/#reg">Roʻyxatdan oʻtish</a><a class="btn ghost" href="/asista/">Kirish</a></div></div>';return}
  box.innerHTML='<div id="phero">'+ACC.card(ME)+'</div><div class="grid4" id="pst"><div class="card stat glow"><b>…</b><span>Darslar</span></div></div>';
  const openEd=()=>{$("#phero").innerHTML='<div class="card"><h2 style="font-size:20px;margin:0 0 14px">Profilni tahrirlash</h2><div id="accBox"></div></div>';
    ACC.editor($("#accBox"),ME,(m,stay)=>{if(m){ME=m;try{localStorage.setItem("asista_name",m.profile.name)}catch(_){}paintWho()}if(stay&&m)openEd();else renderProf()},toast)};
  $("#accEdit").onclick=openEd;
  $("#accOut").onclick=async()=>{try{await fetch("/asista/api/auth/logout",{method:"POST"})}catch(_){}try{localStorage.removeItem("asista_sid");localStorage.removeItem("asista_name")}catch(_){}location.replace("/asista/")};
  try{const [my,notes]=await Promise.all([get("/my",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,shares:[]})}),get("/notes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID})})]);
    const tests=my.filter(l=>l.score!=null),avg=tests.length?Math.round(tests.reduce((a,l)=>a+l.score/l.total,0)/tests.length*100):null;
    $("#pst").innerHTML=[[my.filter(l=>l.present).length,"Qatnashgan darslar"],[tests.length,"Topshirilgan testlar"],[avg==null?"—":avg+"%","Oʻrtacha natija"],[notes.length,"Saqlangan joylar"]].map(x=>'<div class="card stat glow"><b>'+x[0]+"</b><span>"+x[1]+"</span></div>").join("")}catch(_){}}
/* ---------- guruhlarim ---------- */
const fmtWhen=ts=>new Date(ts*1000).toLocaleString("uz",{weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
async function loadGroups(){const box=$("#sgr");
  if(!ME){box.innerHTML='<div class="card empty-state"><b>Guruhlar talaba akkaunti bilan ishlaydi</b><p class="muted">Oʻqituvchingiz guruhiga qoʻshilish, dars boshlanganda eslatma olish uchun akkaunt yarating.</p><div class="row" style="justify-content:center"><a class="btn primary" href="/asista/#reg">Roʻyxatdan oʻtish</a><a class="btn ghost" href="/asista/">Kirish</a></div></div>';return}
  let gs=[];try{gs=await ACC.call("/student/groups")}catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+"</p>";return}
  box.innerHTML='<form id="gjf" class="card row" style="flex-wrap:nowrap;margin-bottom:14px"><input class="inp" id="gjc" maxlength="6" placeholder="Guruh kodi (6 belgi) yoki havola" autocomplete="off" style="min-width:0"><button class="btn primary">Qoʻshilish</button></form>'+
    (gs.length?'<div class="grp-grid">'+gs.map(g=>'<div class="card grp">'+(g.subject?'<span class="pill">'+esc(g.subject)+"</span>":"")+"<h2>"+esc(g.name)+'</h2><button type="button" class="row plain-person" style="flex-wrap:nowrap"'+(g.teacher_id?' data-person="t:'+g.teacher_id+'"':"")+'>'+ACC.avatar(g.teacher,g.teacher_avatar,30)+'<span class="meta"><span data-noi18n>'+esc(g.teacher)+"</span> · "+g.members+" aʼzo</span></button>"+
      (g.live?'<a class="btn primary" href="/asista/l/'+esc(g.live)+'"><span class="rdot" style="background:#fff"></span>Dars ketmoqda · Kirish</a>':g.next?'<span class="meta">Keyingi dars: <b>'+esc(fmtWhen(g.next.start))+"</b> · "+esc(g.next.title)+"</span>":'<span class="meta">Rejalashtirilgan dars yoʻq</span>')+
      '<button class="btn ghost sm" data-leave="'+g.id+'" style="align-self:flex-start">Guruhdan chiqish</button></div>').join("")+"</div>":
      '<div class="card empty-state"><b>Hali guruhda emassiz</b><p class="muted">Oʻqituvchi bergan havolani oching yoki guruh kodini yuqoriga kiriting.</p></div>')+
    '<div class="card row" style="margin-top:14px;justify-content:space-between"><div><b>Dars eslatmalari</b><div class="muted" style="font-size:13px">Guruhda dars boshlanganda telefoningizga xabar keladi</div></div><button class="btn ghost sm" id="gpush">Yoqish</button></div>';
  $("#gjf").onsubmit=async e=>{e.preventDefault();const v=$("#gjc").value.trim(),m=v.match(/\/g\/([A-Z0-9]{6})/i),code=(m?m[1]:v).toUpperCase();
    try{const r=await ACC.call("/student/groups/join",{method:"POST",body:{code}});toast("«"+r.name+"» guruhiga qoʻshildingiz");loadGroups()}catch(er){toast(er.message)}};
  $$("#sgr [data-leave]").forEach(b=>b.onclick=async()=>{if(!b.dataset.c){b.dataset.c=1;b.textContent="Tasdiqlang";return}try{await ACC.call("/student/groups/"+b.dataset.leave,{method:"DELETE"});toast("Guruhdan chiqdingiz");loadGroups()}catch(e){toast(e.message)}});
  const gp=$("#gpush");if(window.Notification&&Notification.permission==="granted")gp.textContent="Yoqilgan ✓";gp.onclick=async()=>{try{await ACC.enablePush(true);gp.textContent="Yoqilgan ✓";toast("Eslatmalar yoqildi")}catch(e){toast(e.message)}}}
/* ---------- taklif havolasi: /asista/g/KOD ---------- */
async function groupInvite(code){showScreen("room","Guruhga taklif");let g;
  try{g=await get("/group/"+encodeURIComponent(code))}catch(e){return fail(e.message,false)}
  root.innerHTML='<div class="card empty-state join-gate">'+ACC.avatar(g.teacher,g.teacher_avatar,72)+'<p class="eyebrow" style="margin-top:12px">'+esc(g.subject||"Guruh")+" · "+g.members+' aʼzo</p><h2>'+esc(g.name)+'</h2><p class="muted">Oʻqituvchi: '+esc(g.teacher)+'</p>'+
    (ME?'<button class="btn primary" id="gok">Guruhga qoʻshilish</button>':'<p style="margin:0 0 12px">Guruhga qoʻshilish uchun talaba akkaunti kerak.</p><div class="row" style="justify-content:center"><a class="btn primary" href="/asista/#reg">Roʻyxatdan oʻtish</a><a class="btn ghost" href="/asista/">Kirish</a></div>')+"</div>";
  try{sessionStorage.setItem("asista_ginv",code)}catch(_){}
  if($("#gok"))$("#gok").onclick=async()=>{try{await ACC.call("/student/groups/join",{method:"POST",body:{code}});try{sessionStorage.removeItem("asista_ginv")}catch(_){}toast("Guruhga qoʻshildingiz");location.replace("/asista/l/#groups")}catch(e){toast(e.message)}}}

function setPill(t,cls){$("#pill").innerHTML='<span class="pill livepill '+(cls||"")+'">'+esc(t)+"</span>";const sp=$("#spjp");if(sp){sp.textContent=t;sp.className="pill livepill "+(cls||"")}}
function liveView(code){document.title="Jonli dars · ASISTA";showScreen("room","Jonli dars");
  root.innerHTML='<section class="card shead"><div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:nowrap"><div style="min-width:0"><p class="eyebrow">Jonli dars · kod '+esc(code)+'</p><h1 id="lt">Dars boshlanishi kutilmoqda</h1><p class="muted" id="lteach" style="margin:0"></p></div>'+
    '</div></section>'+
    '<section class="sec" id="lstage"><button class="spj-open" id="spjon" title="Katta ekran: doskani butun ekranda, monitordek yotiq koʻrish" aria-label="Katta ekran"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>Katta ekran</span></button><div class="board" id="lb"><div class="hint" id="lh"><h2 class="big">Doska boʻsh</h2><p>Oʻqituvchi gapira boshlaganda shu yerda paydo boʻladi.</p></div><div class="wbt" id="lwbt"></div><div id="lsd" hidden></div><div id="lcards" style="display:contents"></div><div id="lnotes" style="display:contents"></div></div>'+
    '<div class="spj-bar"><span class="pill livepill" id="spjp">Jonli</span><button class="btn primary sm" id="spjbm">Saqlab qoʻyish</button><button class="ib" id="spjx" aria-label="Katta ekrandan chiqish"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></section>'+
    '<section class="card sec" id="lsec" hidden><h2>Oʻqituvchi hozir aytmoqda</h2><div class="lines" id="lines" data-noi18n></div></section>';
    root.insertAdjacentHTML("beforeend",'<div class="askbar noprint"><button class="btn primary" id="bm" title="Doskani va oʻqituvchi tushuntirishini saqlab qoʻyish"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg><span>Saqlab qoʻyish</span></button><button class="btn ghost" id="lost" aria-pressed="false">Tushunmadim</button><button class="btn ghost" id="hand" aria-pressed="false" title="Qoʻl koʻtarish"><span aria-hidden="true">✋</span><span class="hl">Qoʻl</span></button><form id="askf"><input class="inp" id="askq" maxlength="300" placeholder="Oʻqituvchiga savol yozing…" autocomplete="off" aria-label="Savol"><button class="btn primary">Yuborish</button></form></div>');
  $(".shead").insertAdjacentHTML("afterend",'<section class="card sec" id="pollbox" hidden></section>');boardAuto($("#lb"),true);
  let memOnly=false;const seen={sd:"",notes:"",lines:"",poll:""};let ended=false;const mine=new Set();let voted={};try{voted=JSON.parse(localStorage.getItem("asista_votes")||"{}")}catch(_){}
  const post=(path,b)=>get("/live/"+encodeURIComponent(code)+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,...b})});
  function cfBtn(n,title){const h=n.querySelector("header");if(!h||h.querySelector(".cfb"))return;const b=document.createElement("button");b.className="cfb";b.textContent=mine.has(title)?"Belgilandi":"Tushunmadim";b.classList.toggle("on",mine.has(title));
    b.onclick=async()=>{const on=!mine.has(title);try{await post("/react",{card:title,on});on?mine.add(title):mine.delete(title);b.classList.toggle("on",on);b.textContent=on?"Belgilandi":"Tushunmadim";if(on)toast("Oʻqituvchi buni koʻradi")}catch(e){toast(e.message)}};h.append(b)}
  $("#hand").onclick=async()=>{const b=$("#hand"),on=b.getAttribute("aria-pressed")!=="true";try{await post("/hand",{on});b.setAttribute("aria-pressed",on);b.classList.toggle("on",on);toast(on?"Qoʻlingiz koʻtarildi, oʻqituvchi koʻradi":"Qoʻl tushirildi")}catch(e){toast(e.message)}};
  $("#lost").onclick=async()=>{const b=$("#lost"),on=b.getAttribute("aria-pressed")!=="true";try{await post("/react",{card:"_all",on});b.setAttribute("aria-pressed",on);b.classList.toggle("on",on);b.textContent=on?"Tushunmadim · belgilandi":"Tushunmadim";if(on)toast("Oʻqituvchiga bildirildi")}catch(e){toast(e.message)}};
  $("#askf").onsubmit=async e=>{e.preventDefault();const t=$("#askq").value.trim();if(t.length<3)return;let name="";try{name=localStorage.getItem("asista_name")||""}catch(_){}
    try{await post("/ask",{text:t,name});$("#askq").value="";toast("Savolingiz oʻqituvchiga yuborildi")}catch(er){toast(er.message)}};
  const pollGone=new Set();
  function renderPoll(p){if(p&&pollGone.has(p.id))p=null;const box=$("#pollbox"),k=JSON.stringify(p);if(k===seen.poll)return;seen.poll=k;box.hidden=!p;if(!p)return;
    const tot=(p.counts||[]).reduce((a,b)=>a+b,0)||1,my=voted[p.id];
    box.innerHTML='<h2>Tezkor savol</h2><b class="pq">'+esc(p.q)+"</b>"+p.options.map((o,i)=>{const rv=p.reveal!==null&&p.reveal!==undefined;
      return'<button class="opt'+(rv?(i===p.reveal?" good":i===my?" bad":""):i===my?" sel":"")+'" data-i="'+i+'"'+(rv||my!==undefined?" disabled":"")+'>'+esc(o)+(rv?'<span class="pc">'+Math.round(p.counts[i]/tot*100)+"%</span>":"")+"</button>"}).join("")+
      '<p class="muted" style="margin:10px 0 0;font-size:13px">'+(p.reveal!==null&&p.reveal!==undefined?(my===p.reveal?"Toʻgʻri topdingiz!":my===undefined?"Toʻgʻri javob yashil bilan belgilandi.":"Toʻgʻri javob yashil bilan belgilandi."):my!==undefined?"Javobingiz qabul qilindi. Natija tez orada ochiladi.":"Javobni tanlang.")+"</p>";
    box.querySelectorAll(".opt:not([disabled])").forEach(o=>o.onclick=async()=>{const all=box.querySelectorAll(".opt");if(o.disabled)return;all.forEach(x=>x.disabled=true);try{const rr=o.getBoundingClientRect(),d=await post("/vote",{poll:p.id,choice:+o.dataset.i});if(window.FX)FX.hearts(rr.left+rr.width/2,rr.top+rr.height/2,6,"✓");voted[p.id]=d&&d.choice!==undefined?d.choice:+o.dataset.i;try{localStorage.setItem("asista_votes",JSON.stringify(voted))}catch(_){}seen.poll="";renderPoll(p)}catch(e){all.forEach(x=>x.disabled=false);toast(e.message)}});
    if(p.reveal!==null&&p.reveal!==undefined&&!box.dataset.closing){box.dataset.closing=p.id;box.classList.add("poll-done");
      if(window.FX&&my===p.reveal){const r=box.getBoundingClientRect();FX.hearts(r.left+r.width/2,r.top+40,10,"✓")}
      setTimeout(()=>{pollGone.add(p.id);box.classList.add("poll-out");setTimeout(()=>{box.hidden=true;box.classList.remove("poll-out","poll-done");delete box.dataset.closing;seen.poll="null"},450)},7000)}
    if(my===undefined&&p.reveal==null)box.scrollIntoView({behavior:"smooth",block:"center"})}
  function render(st){const b=st.board||{};setLook($("#lb"),b.layout,$("#lstage"));$("#lteach").innerHTML=(st.teacher?"Oʻqituvchi: "+(st.teacher_id?'<a href="#" class="plink" data-person="t:'+st.teacher_id+'" data-noi18n>'+esc(st.teacher)+"</a>":'<span data-noi18n>'+esc(st.teacher)+"</span>"):"")+(st.group_name?' · «<span data-noi18n>'+esc(st.group_name)+"</span>» guruhi":"");
    $("#lt").textContent=tex(b.topic)||"Dars boshlanishi kutilmoqda";$("#lwbt").textContent=tex(b.topic);
    const sdk=b.sd?JSON.stringify(b.sd):"";if(sdk!==seen.sd){seen.sd=sdk;$("#lsd").outerHTML='<div id="lsd" '+(b.sd?'class="vc"':"hidden")+'>'+(b.sd?'<header><span>Talab va taklif grafigi</span></header>'+sdSVG(b.sd):"")+"</div>";if(b.sd)cfBtn($("#lsd"),"Talab va taklif grafigi")}
    /* oʻzgarmagan kartochka joyida qoladi: bittasi oʻchirilsa qolganlari qayta chizilib miltillamaydi */
    const box=$("#lcards"),cards=(b.cards||[]).filter(c=>c.type!=="supply_demand"),pool=new Map();
    [...box.children].forEach(n=>pool.set(n._h,[...(pool.get(n._h)||[]),n]));
    const list=cards.map(c=>{const h=cardHTML(c),o=(pool.get(h)||[]).shift();if(o)return o;const t=document.createElement("div");t.innerHTML=h;const n=t.firstChild;n._h=h;cfBtn(n,c.title);return n});
    pool.forEach(ns=>ns.forEach(n=>n.remove()));
    list.forEach((n,i)=>{if(box.children[i]!==n)box.insertBefore(n,box.children[i]||null)});
    renderPoll(st.poll||null);
    const nk=JSON.stringify(b.notes||[]);if(nk!==seen.notes){seen.notes=nk;$("#lnotes").innerHTML=(b.notes||[]).length?'<div class="vc nb"><header><span>Muhim fikrlar</span></header><div class="notes">'+b.notes.map(n=>'<div class="note">'+esc(n)+"</div>").join("")+"</div></div>":""}
    $("#lh").hidden=!!(cards.length||b.sd||(b.notes||[]).length);
    const lk=JSON.stringify(st.lines||[]);if(lk!==seen.lines){seen.lines=lk;$("#lsec").hidden=!(st.lines||[]).length;$("#lines").innerHTML=(st.lines||[]).map(l=>"<p>"+esc(l)+"</p>").join("");$("#lines").scrollTop=1e5}
    setPill(st.on?"Jonli":"Efir ochiq",st.on?"ok":"");memOnly=!!st.members_only;
    if(!st.share&&$("#done"))$("#done").remove();
    if(st.share&&$("#done")&&$("#done").dataset.s!==st.share)$("#done").remove();
    if(st.share&&!$("#done")){const d=document.createElement("section");d.id="done";d.dataset.s=st.share;d.className="card sec";d.innerHTML='<h2>Dars yakunlandi</h2><p style="margin:0 0 14px">Oʻqituvchi darsni saqladi. Konspektni oʻqing va mini-testni topshiring.</p><a class="btn primary" href="/asista/s/'+encodeURIComponent(st.share)+'">Konspekt va testni ochish</a>';root.querySelector(".shead").after(d);toast("Konspekt va test tayyor")}}
  let myName=ME&&ME.profile.name||"";if(!myName)try{myName=localStorage.getItem("asista_name")||""}catch(_){}
  let joined=false;
  const join=()=>joined&&myName?post("/join",{name:myName}).catch(()=>{}):Promise.resolve();
  /* davomatdan oʻtmaguncha dars (doska, savol, saqlash) koʻrinmaydi */
  function askName(msg){document.body.classList.add("need-join");if($("#namebox"))return;const box=document.createElement("section");box.className="card sec join-gate";box.id="namebox";
    box.innerHTML='<div class="jg-ico" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M17 11l2 2 4-4"/></svg></div><h2>Davomatdan oʻting</h2><p style="margin:0 0 14px">'+(msg?esc(msg):"Dars davomatdan oʻtgach ochiladi. Ism familiyangizni yozing, oʻqituvchi sizni shu ism bilan koʻradi.")+'</p><form id="nf" class="row" style="flex-wrap:nowrap"><input class="inp" id="nfn" maxlength="60" autocomplete="name" placeholder="Masalan: Aziza Karimova" style="min-width:0" value="'+esc(myName)+'"><button class="btn primary">Darsga kirish</button></form>';
    $(".shead").after(box);$("#nf").onsubmit=async e=>{e.preventDefault();const n=$("#nfn").value.trim();if(n.length<2)return toast("Ism familiyangizni yozing");
      try{await post("/join",{name:n});myName=n;joined=true;if(!leaveGuard){leaveGuard=true;history.pushState({asistaRoom:1},"",location.href)}try{localStorage.setItem("asista_name",n)}catch(_){}box.remove();document.body.classList.remove("need-join");if(memOnly)connect();toast("Davomatga yozildingiz, dars ochildi")}catch(er){toast(er.message)}}}
  askName();
  /* "Saqlab qoʻyish": doska shu lahzada saqlanadi, telefon oʻqituvchi tushuntirishini 90 soniyagacha yozib oladi. Darsga xalaqit bermaydi. */
  let recSt=null;
  const AMIME=["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus"].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(m))||"";
  async function upNote(id,blob){const fd=new FormData();fd.append("sid",SID);if(blob&&blob.size>1500){const t=blob.type.split(";")[0]||"audio/webm";fd.append("audio",new Blob([blob],{type:t}),"note."+(t.includes("mp4")?"m4a":t.includes("ogg")?"ogg":"webm"))}
    try{const r=await fetch(API+"/notes/"+id+"/audio",{method:"POST",body:fd});const d=await r.json();if(!r.ok)throw new Error(d.error);toast(d.audio?"Saqlandi: doska va ovozli tushuntirish. «Mening darslarim»da topasiz":"Doska saqlandi")}catch(e){toast("Ovoz saqlanmadi: "+e.message)}}
  function bmUI(){const sb=$("#spjbm");if(sb){sb.classList.toggle("rec",!!recSt);sb.textContent=recSt?"Yozilmoqda · toʻxtatish":"Saqlab qoʻyish"}const b=$("#bm");b.classList.toggle("rec",!!recSt);b.querySelector("span").textContent=recSt?"Yozilmoqda "+Math.floor((Date.now()-recSt.t0)/60000)+":"+String(Math.floor((Date.now()-recSt.t0)/1000)%60).padStart(2,"0")+" · toʻxtatish":"Saqlab qoʻyish"}
  function stopRec(){if(!recSt)return;clearInterval(recSt.tick);clearTimeout(recSt.auto);try{recSt.rec.state!=="inactive"&&recSt.rec.stop()}catch(_){}recSt=null;bmUI()}
  $("#bm").onclick=async()=>{if(recSt)return stopRec();const b=$("#bm");b.disabled=true;let id;
    try{id=(await post("/note",{name:myName})).id}catch(e){b.disabled=false;return toast(e.message)}
    b.disabled=false;
    try{if(!navigator.mediaDevices||!window.MediaRecorder)throw 0;const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:true,autoGainControl:true}});
      const rec=new MediaRecorder(stream,AMIME?{mimeType:AMIME}:{}),parts=[];rec.ondataavailable=e=>e.data.size&&parts.push(e.data);
      rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());upNote(id,new Blob(parts,{type:rec.mimeType||AMIME||"audio/webm"}))};
      rec.start(1000);recSt={rec,t0:Date.now(),tick:setInterval(bmUI,500),auto:setTimeout(stopRec,90000)};bmUI();toast("Doska saqlandi, tushuntirish yozilmoqda")}
    catch(_){upNote(id,null);toast("Doska saqlandi. Ovoz yozilmadi: mikrofonga ruxsat bering")}};
  addEventListener("pagehide",stopRec);
  /* Katta ekran: monitordek yotiq. Aylanishni qulflash boʻlmasa (iPhone, qulflangan aylanish) doska 90° burib koʻrsatiladi. */
  let spjLocked=false;
  /* aniq oʻlcham JS bilan: iOS da 100vh/dvh ishonchsiz (manzil paneli), shuning uchun innerWidth/innerHeight dan olamiz */
  function spjFit(){const on=document.body.classList.contains("spj"),st=$("#lstage"),rot=on&&!spjLocked&&innerHeight>innerWidth;
    document.body.classList.toggle("rot",rot);if(!st)return;
    const vw=(window.visualViewport&&visualViewport.width)||innerWidth,vh=(window.visualViewport&&visualViewport.height)||innerHeight;
    if(rot){st.style.width=vh+"px";st.style.height=vw+"px";st.style.left=vw+"px";st.style.top="0px"}else{st.style.width=st.style.height=st.style.left=st.style.top=""}
    st.style.transform=rot?"rotate(90deg)":"";st.style.transition="";}
  if(window.visualViewport)visualViewport.addEventListener("resize",()=>spjFit());
  /* YouTube kabi: katta ekranni pastga tortsangiz kichrayib, oddiy koʻrinishga qaytadi */
  (function(){const st=$("#lstage"),lb=$("#lb");let sx=0,sy=0,drag=false,d=0,pid=null;
    const down=(dx,dy)=>document.body.classList.contains("rot")?-dx:dy; /* burilganda "past" ekranning chap tomoni */
    const base=()=>document.body.classList.contains("rot")?"rotate(90deg) ":"";
    st.addEventListener("pointerdown",e=>{if(!document.body.classList.contains("spj")||e.target.closest(".spj-bar,button,input,a"))return;
      if(lb.scrollTop>4)return;sx=e.clientX;sy=e.clientY;drag=false;d=0;pid=e.pointerId},{passive:true});
    st.addEventListener("pointermove",e=>{if(pid!==e.pointerId)return;const v=down(e.clientX-sx,e.clientY-sy),side=document.body.classList.contains("rot")?Math.abs(e.clientY-sy):Math.abs(e.clientX-sx);
      if(!drag){if(v>14&&v>side*1.2){drag=true;try{st.setPointerCapture(pid)}catch(_){}}else if(Math.abs(v)>14||side>14){pid=null;return}else return}
      d=Math.max(0,v);const k=Math.max(.55,1-d/900);st.style.transition="none";st.style.transform=base()+"translateY("+d+"px) scale("+k+")";st.style.borderRadius=Math.min(24,d/6)+"px";st.style.opacity=Math.max(.5,1-d/700)},{passive:true});
    const end=e=>{if(pid!==e.pointerId)return;pid=null;if(!drag)return;drag=false;st.style.transition="transform .3s cubic-bezier(.2,.8,.2,1),opacity .3s,border-radius .3s";
      if(d>110){st.style.transform=base()+"translateY(60%) scale(.4)";st.style.opacity="0";setTimeout(()=>{st.style.opacity="";st.style.borderRadius="";spjOff();$("#lstage").scrollIntoView({block:"start"})},280)}
      else{st.style.transform=base();st.style.opacity="";st.style.borderRadius=""}};
    st.addEventListener("pointerup",end);st.addEventListener("pointercancel",end)})();
  let SFIT=null;
  async function spjOn(){if(window.FX){SFIT=SFIT||FX.fit($("#lb"),$("#lstage"),.62);SFIT.start()}document.body.classList.add("spj");spjLocked=false;const el=document.documentElement;
    try{if(el.requestFullscreen)await el.requestFullscreen({navigationUI:"hide"});else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen()}catch(_){}
    try{if(screen.orientation&&screen.orientation.lock){await screen.orientation.lock("landscape");spjLocked=true}}catch(_){}
    spjFit();setTimeout(spjFit,400)}
  function spjOff(){if(SFIT)SFIT.stop();document.body.classList.remove("spj","rot");const st=$("#lstage");if(st){st.style.cssText=""};try{screen.orientation&&screen.orientation.unlock&&screen.orientation.unlock()}catch(_){}
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})}
  $("#spjon").onclick=spjOn;$("#spjx").onclick=spjOff;$("#spjbm").onclick=()=>$("#bm").click();
  addEventListener("resize",spjFit);addEventListener("orientationchange",()=>setTimeout(spjFit,300));
  document.addEventListener("fullscreenchange",()=>{if(!document.fullscreenElement&&document.body.classList.contains("spj")&&spjLocked)spjOff()});
  addEventListener("keydown",e=>{if(e.key==="Escape")spjOff()});
  let es=null,lastMsg=0,rt=0,lastBoard={};
  /* telefon uxlasa yoki tarmoq almashsa brauzer uzilganini sezmay "Jonli" deb turaveradi: server har 15 soniyada "hb" yuboradi, jim qolsa qayta ulanamiz */
  function connect(){clearTimeout(rt);if(ended)return;if(es)es.close();join();lastMsg=Date.now();
    const me=es=new EventSource(API+"/live/"+encodeURIComponent(code)+"/stream?v=2");
    me.onmessage=e=>{if(me!==es)return;lastMsg=Date.now();fails=0;if($("#retry"))$("#retry").remove();
      try{const d=JSON.parse(e.data);if(d.same)d.board=lastBoard;else lastBoard=d.board;render(d)}catch(x){console.error("doska:",x)}};
    me.addEventListener("hb",()=>{if(me===es)lastMsg=Date.now()});
    me.addEventListener("end",e=>{if(me!==es)return;let share="";try{share=JSON.parse(e.data||"{}").share||""}catch(_){}finish(share)});
    /* uzilsa qayta ulanadi; faqat oʻqituvchi efirni yakunlasa ("end") toʻxtaydi */
    me.onerror=()=>{if(ended||me!==es)return;me.close();es=null;setPill("Qayta ulanmoqda…","warn");fails++;
      if(fails>12&&!$("#retry")){const r=document.createElement("section");r.id="retry";r.className="card sec";r.innerHTML='<h2>Aloqa uzildi</h2><p style="margin:0 0 12px">Oʻqituvchi efiri hozircha topilmadi. Internetni tekshirib, qayta urinib koʻring.</p><button class="btn primary">Qayta ulanish</button>';r.querySelector("button").onclick=()=>{r.remove();fails=0;connect()};$(".shead").after(r)}
      rt=setTimeout(connect,fails>12?15000:Math.min(10000,1000*fails)+Math.random()*500)}}
  function finish(share){ended=true;leaveGuard=false;clearTimeout(rt);if(es)es.close();es=null;setPill("Efir tugadi","warn");lessonOver(share)}
  const wake=ms=>{if(started&&!ended&&(!es||Date.now()-lastMsg>ms)){setPill("Qayta ulanmoqda…","warn");connect()}};
  setInterval(()=>{if(es)wake(40000)},5000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)wake(17000)});
  addEventListener("pageshow",e=>{if(e.persisted)wake(0)});addEventListener("online",()=>wake(0));
  addEventListener("offline",()=>{if(started&&!ended)setPill("Qayta ulanmoqda…","warn")});
  /* oʻqituvchi efirni yakunladi: katta ekran yopiladi, doska oʻrniga "Dars yakunlandi" (konspekt va Darslarim) */
  function lessonOver(share){try{spjOff()}catch(_){}if(window.ASISTA_HAPTIC)ASISTA_HAPTIC(30);if(window.ACC&&ACC.sfx)ACC.sfx("notify");
    const t=$("#lteach")?$("#lteach").innerHTML:"",topic=$("#lt")?$("#lt").textContent:"";
    root.innerHTML='<section class="card empty-state lesson-over"><div class="lo-ic">✓</div><p class="eyebrow">Jonli dars · kod '+esc(code)+'</p><h1>Dars yakunlandi</h1>'+
      (topic&&topic!=="Dars boshlanishi kutilmoqda"?'<p class="lo-topic" data-noi18n>'+esc(topic)+"</p>":"")+(t?'<p class="muted">'+t+"</p>":"")+
      '<p class="muted">Oʻqituvchi efirni yakunladi. '+(share?"Darsning konspekti, doskasi va mini-testi saqlandi.":"Dars konspekti tayyor boʻlsa, «Darslarim»da paydo boʻladi.")+"</p>"+
      '<div class="row" style="justify-content:center;flex-wrap:wrap;margin-top:8px">'+(share?'<a class="btn primary" href="/asista/s/'+encodeURIComponent(share)+'">📖 Dars konspektini ochish</a>':"")+
      '<a class="btn '+(share?"ghost":"primary")+'" href="/asista/l/#my">Darslarim</a><a class="btn ghost" href="/asista/l/#join">Boshqa darsga qoʻshilish</a></div></section>';
    adSlot(root,"end",SID);try{root.scrollIntoView({block:"start"})}catch(_){}}
  let fails=0,started=false;
  (function load(){get("/live/"+encodeURIComponent(code)).then(st=>{lastBoard=st.board;render(st);started=true;connect()}).catch(e=>{
    if(e.status===410){document.body.classList.remove("need-join");if(e.data.topic)$("#lt").textContent=tex(e.data.topic);if(e.data.teacher)$("#lteach").textContent="Oʻqituvchi: "+e.data.teacher;return finish(e.data.share||"")}
    /* tarmoq yoki server lahzalik yoʻq — kutib qayta urinamiz; efir haqiqatan topilmasa xabar */
    if(!e.status||e.status>=500||e.status===429){setPill("Qayta ulanmoqda…","warn");return setTimeout(load,2000)}
    document.body.classList.remove("need-join");leaveGuard=false;fail(e.message,true)})})()}

let ME=null;
(async()=>{try{const r=await fetch("/asista/api/auth/me");if(r.ok){const m=await r.json();if(m.role==="student"&&m.sid){
    const old=SID;ME=m;SID=m.sid;try{localStorage.setItem("asista_sid",m.sid);if(m.profile.name)localStorage.setItem("asista_name",m.profile.name)}catch(_){}
    if(old&&old!==m.sid)fetch("/asista/api/auth/claim",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:old})}).catch(()=>{})}}}catch(_){}
  paintWho();if(window.FX){FX.rail($(".side"));FX.dock($(".side"))}
  /* real-time: oʻqituvchi javobi va bildirishnomalar shu zahoti */
  try{const ES=new EventSource(API+"/stream?sid="+encodeURIComponent(SID));ES.onmessage=e=>{let d;try{d=JSON.parse(e.data)}catch(_){return}
    if(d.type==="chat"||d.type==="chat_seen"){const key=String(d.teacher);if(CHAT)CHAT.onEvent(key,d);
      if(d.type==="chat"){const open=$("#s-chat").classList.contains("on")&&CHAT&&CHAT.current()===key;if(!open){toast("Yangi xabar: "+(d.teacher_name||"Oʻqituvchi"));ACC.sfx("notify");if(window.ASISTA_HAPTIC)ASISTA_HAPTIC(60);
        const b=$("#mbadge");b.hidden=false;b.textContent=(+b.textContent||0)+1}}}
    if(d.type==="notif_sync"&&window.ACC&&ACC.refresh)ACC.refresh();
    if(d.type==="reply"){toast(d.teacher+" javob berdi: «"+d.text+"»");if(window.ASISTA_HAPTIC)ASISTA_HAPTIC(60);
      if($("#s-saved").classList.contains("on"))loadNotes();else{const b=$("#sbadge");b.hidden=false;b.textContent=(+b.textContent||0)+1}}
    if(d.type==="notif"){if(window.ACC&&ACC.refresh)ACC.refresh();if(d.kind==="live"&&!(mode==="l"&&arg))ACC.banner({title:d.title,body:d.body,link:d.link})}}}catch(_){}
  if(ME){$("#bellBtn").hidden=false;ACC.bell($("#bellBtn"),$("#bellPanel"),toast);ACC.autoPush();
    /* roʻyxatdan oʻtishdan oldin taklif havolasi ochilgan boʻlsa — endi qoʻshilamiz */
    let gi=null;try{gi=sessionStorage.getItem("asista_ginv")}catch(_){}if(gi&&mode!=="g"){try{sessionStorage.removeItem("asista_ginv")}catch(_){}location.replace("/asista/g/"+gi);return}}
  if(mode==="s"&&arg)lessonPage(arg);else if(mode==="l"&&arg)liveView(arg.toUpperCase());else if(mode==="g"&&arg)groupInvite(arg.toUpperCase());else codeForm()})();

/* ---------- saqlanganlarim: doska + ovoz + oʻqituvchidan soʻrash ---------- */
async function loadNotes(){const box=$("#notes");let list;
  const keep={};$$("#notes .note-c").forEach(c=>{const t=c.querySelector("textarea");if(t&&t.value)keep[c.dataset.id]=t.value});
  try{list=await get("/notes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID})})}catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+"</p>";return}
  if(!list.length){box.innerHTML='<div class="card empty-state"><b>Hali saqlangan joy yoʻq</b><p class="muted">Jonli darsda tushunmagan joyingizda «Saqlab qoʻyish» tugmasini bosing. Doska va oʻqituvchining tushuntirishi shu yerga saqlanadi.</p></div>';return}
  let name="";try{name=localStorage.getItem("asista_name")||""}catch(_){}
  box.innerHTML=list.map(n=>'<article class="card note-c" data-id="'+n.id+'"><div class="row" style="justify-content:space-between;align-items:flex-start"><div style="min-width:0"><p class="eyebrow">'+esc(fmtDate(n.created))+" · "+new Date(n.created*1000).toLocaleTimeString("uz",{hour:"2-digit",minute:"2-digit"})+(n.teacher?" · "+esc(n.teacher):"")+'</p><h3 class="nt">'+esc(n.topic||"Dars")+'</h3></div><button class="btn red sm" data-del>Oʻchirish</button></div>'+
    '<div class="board mini"'+lookAttr(n.board)+'>'+(boardHTML(n.board)?'<div data-noi18n style="display:contents">'+boardHTML(n.board)+"</div>":'<p class="muted">Doska boʻsh edi</p>')+"</div>"+
    (n.audio?'<div class="aud-p"><span class="muted">Oʻqituvchi tushuntirishi'+(n.dur?" · "+n.dur+" s":"")+'</span><audio controls preload="none" src="'+API+"/notes/"+n.id+"/audio?sid="+encodeURIComponent(SID)+'"></audio></div>':'<p class="muted" style="margin:10px 0 0;font-size:13px">Ovoz yozilmagan.</p>')+
    (n.lines.length?'<details class="lines-d"><summary>Oʻqituvchi aytgan gaplar ('+n.lines.length+")</summary>"+n.lines.map(l=>"<p>"+esc(l)+"</p>").join("")+"</details>":"")+
    (n.messages.length?'<button type="button" class="btn ghost sm" data-chat="'+n.teacher_id+'" style="align-self:flex-start">💬 '+esc(n.teacher||"Oʻqituvchi")+' bilan suhbatni ochish</button>':"")+
    '<form class="askn"><textarea class="inp" rows="2" maxlength="1000" placeholder="Baribir tushunmadingizmi? Oʻqituvchidan soʻrang…" aria-label="Savol"></textarea><button class="btn primary">Oʻqituvchidan soʻrash</button></form></article>').join("");
  Object.entries(keep).forEach(([id,v])=>{const t=$('#notes .note-c[data-id="'+id+'"] textarea');if(t)t.value=v});
  const sb=$("#sbadge");if(sb)sb.hidden=true;
  $$("#notes .note-c").forEach(c=>{const id=c.dataset.id;
    c.querySelector(".askn").onsubmit=async e=>{e.preventDefault();const t=c.querySelector("textarea").value.trim();if(t.length<3)return toast("Savolingizni yozing");
      try{const r=await get("/notes/"+id+"/ask",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,text:t,name})});toast("Savolingiz oʻqituvchiga yuborildi");c.querySelector("textarea").value="";openChatWith(r.teacher_id)}catch(er){toast(er.message)}};
    const cb=c.querySelector("[data-chat]");if(cb)cb.onclick=()=>openChatWith(+cb.dataset.chat);
    const d=c.querySelector("[data-del]");d.onclick=async()=>{if(!d.dataset.c){d.dataset.c=1;d.textContent="Tasdiqlang";return}
      try{await get("/notes/"+id+"/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID})});loadNotes()}catch(er){toast(er.message)}}})}

/* ---------- QR skaner: kamera ruxsati bir marta soʻraladi, keyin skaner oʻzi ochiladi ---------- */
let scanStream=null,scanRaf=0;
/* ASISTA ning har qanday QR/havola/kodi: jonli efir (5 belgi), guruh taklifi (6 belgi), saqlangan dars — qayerga oʻtishni qaytaradi */
function parseCode(t){t=String(t).trim();let m;
  if((m=t.match(/\/asista\/l\/([A-Z0-9]{5})(?![A-Z0-9])/i)))return{path:"/asista/l/"+m[1].toUpperCase(),kind:"live"};
  if((m=t.match(/\/asista\/g\/([A-Z0-9]{6})(?![A-Z0-9])/i)))return{path:"/asista/g/"+m[1].toUpperCase(),kind:"group"};
  if((m=t.match(/\/asista\/s\/([A-Za-z0-9_-]{6,64})/)))return{path:"/asista/s/"+m[1],kind:"lesson"};
  if((m=t.match(/^([A-Z0-9]{5})$/i)))return{path:"/asista/l/"+m[1].toUpperCase(),kind:"live"};
  if((m=t.match(/^([A-Z0-9]{6})$/i)))return{path:"/asista/g/"+m[1].toUpperCase(),kind:"group"};
  return null}
let scanTok=0;
function stopScan(){scanTok++;cancelAnimationFrame(scanRaf);if(scanStream)scanStream.getTracks().forEach(t=>t.stop());scanStream=null;const sc=$("#scanner");if(sc)sc.hidden=true;const b=$("#scanBtn");if(b)b.hidden=false}
let QRW=null,QRW_FAIL=false,qrSeq=0,qrBusy=0;
function qrDecode(img){
  if(!QRW&&!QRW_FAIL){try{const src='importScripts("https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js");onmessage=e=>{const d=e.data;let r=null;try{r=jsQR(new Uint8ClampedArray(d.b),d.w,d.h,{inversionAttempts:"attemptBoth"})}catch(_){}postMessage({id:d.id,r:r?r.data:null})}';
    QRW=new Worker(URL.createObjectURL(new Blob([src],{type:"text/javascript"})));QRW.onerror=()=>{QRW_FAIL=true;QRW=null}}catch(_){QRW_FAIL=true}}
  if(!QRW){const r=jsQR(img.data,img.width,img.height,{inversionAttempts:"dontInvert"});return Promise.resolve(r?r.data:null)}
  /* oldingi kadr hali tahlil qilinayotgan boʻlsa — yangisini navbatga qoʻymaymiz; javob soʻrov raqami bilan moslanadi */
  if(qrBusy)return Promise.resolve(null);
  return new Promise(ok=>{const w=QRW,id=++qrSeq;qrBusy=1;const t=setTimeout(()=>{if(qrSeq===id)qrBusy=0;ok(null)},1500);
    w.onmessage=e=>{const d=e.data||{};if(d.id===qrSeq)qrBusy=0;if(d.id!==id)return;clearTimeout(t);ok(d.r)};
    w.postMessage({id,b:img.data.buffer,w:img.width,h:img.height},[img.data.buffer])})}
async function loadJsQR(){if(window.jsQR)return;await new Promise((ok,no)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js";s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
async function startScan(){const v=$("#scv"),sc=$("#scanner");if(!v||scanStream||startScan.busy)return;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast("Bu brauzerda kamera ishlamaydi, kodni kiriting");return}
  /* kamera ochilayotganda ikkinchi marta bosilsa yoki skaner yopilsa — ortiqcha oqim qolmasin */
  const tok=++scanTok;startScan.busy=1;let st=null;
  try{st=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280}},audio:false})}
  catch(e){startScan.busy=0;try{localStorage.removeItem("asista_cam_ok")}catch(_){}toast(e.name==="NotAllowedError"?"Kameraga ruxsat berilmadi. Sozlamalardan ruxsat bering yoki kodni kiriting":"Kamera ochilmadi");return}
  startScan.busy=0;
  if(tok!==scanTok||!$("#s-join").classList.contains("on")){st.getTracks().forEach(t=>t.stop());return}
  scanStream=st;
  try{localStorage.setItem("asista_cam_ok","1")}catch(_){}
  $("#scanBtn").hidden=true;sc.hidden=false;v.classList.remove("live");
  /* kamera oʻlchamlari kelib, kadr chiqqandan keyingina koʻrsatamiz — tor vertikal holat koʻrinmasin */
  const reveal=()=>{if(!v.videoWidth||!v.videoHeight)return;const show=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>v.classList.add("live")));
    if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(show);else show()};
  v.onplaying=reveal;v.onresize=reveal;v.onloadeddata=reveal;v.srcObject=scanStream;try{await v.play()}catch(_){}
  let det=null;if("BarcodeDetector" in window){try{const f=await BarcodeDetector.getSupportedFormats();if(f.includes("qr_code"))det=new BarcodeDetector({formats:["qr_code"]})}catch(_){}}
  if(!det){try{await loadJsQR()}catch(_){$("#scanHint").textContent="Skaner yuklanmadi, kodni kiriting";return}}
  if(!det)qrDecode(new ImageData(8,8)).catch(()=>{});   /* fon oqimini oldindan isitib qoʻyamiz */
  const cv=document.createElement("canvas"),cx=cv.getContext("2d",{willReadFrequently:true});let busy=false,last=0;
  const hit=code=>{stopScan();if(window.ASISTA_HAPTIC)ASISTA_HAPTIC(60);if(window.FX){const r=$("#cf").getBoundingClientRect();FX.hearts(r.left+r.width/2,r.top,8,"✓")}toast(code.kind==="group"?"Guruhga qoʻshilmoqda…":code.kind==="lesson"?"Dars ochilmoqda…":"Darsga ulanmoqda…");setTimeout(()=>location.href=code.path,250)};
  const tick=async now=>{if(!scanStream)return;scanRaf=requestAnimationFrame(tick);if(busy||now-last<120||v.readyState<2)return;busy=true;last=now;
    try{let txt=null;if(det){const r=await det.detect(v);if(r[0])txt=r[0].rawValue}
      else{/* faqat markaziy ramka qismi, 420px gacha kichraytirib; tahlil fon oqimida (Worker) */
        const vw=v.videoWidth,vh=v.videoHeight,side=Math.min(vw,vh)*.8,sx=(vw-side)/2,sy=(vh-side)/2,n=Math.min(420,Math.round(side));
        cv.width=n;cv.height=n;cx.drawImage(v,sx,sy,side,side,0,0,n,n);const img=cx.getImageData(0,0,n,n);
        txt=await qrDecode(img)}
      if(txt){const c=parseCode(txt);if(c)return hit(c);$("#scanHint").textContent="Bu ASISTA kodi emas"}}catch(_){}finally{busy=false}};
  scanRaf=requestAnimationFrame(tick)}
async function initScanner(){$("#scanBtn").onclick=startScan;$("#scanX").onclick=stopScan;addEventListener("pagehide",stopScan);
  /* avval ruxsat berilgan boʻlsa — skaner oʻzi ochiladi (qayta soʻramaydi) */
  let granted=false;try{if(navigator.permissions){const p=await navigator.permissions.query({name:"camera"});granted=p.state==="granted"}}catch(_){}
  try{if(!granted&&localStorage.getItem("asista_cam_ok")&&(matchMedia("(display-mode: standalone)").matches||navigator.standalone))granted=true}catch(_){}
  /* kamerani dock animatsiyasi tugagach yoqamiz — oʻtishda qotmasin */
  if(granted){clearTimeout(initScanner.t);initScanner.t=setTimeout(()=>{if($("#s-join").classList.contains("on")&&!scanStream)startScan()},420)}}

/* ---------- xabarlar: oʻqituvchilar bilan suhbat ---------- */
let CHAT=null;
function initChat(){if(CHAT){CHAT.refresh();return CHAT}const nm=()=>{try{return(ME&&ME.profile.name)||localStorage.getItem("asista_name")||""}catch(_){return""}};
  CHAT=ACC.chat($("#chatbox"),{me:"s",key:t=>String(t.teacher_id),toast,person:k=>"t:"+k,empty:"Savol yoki fikringizni yozing",none:"Darsga qoʻshilsangiz yoki guruhga kirsangiz, oʻqituvchilaringiz shu yerda chiqadi.",
    threads:()=>get("/chat/threads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID})}).then(l=>{const n=l.reduce((a,t)=>a+t.unread,0),b=$("#mbadge");b.hidden=!n;b.textContent=n;return l}),
    open:async k=>{const d=await get("/chat/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,teacher_id:+k})});return{peer:{name:d.teacher.name,avatar:d.teacher.avatar,sub:d.teacher.title||"Oʻqituvchi"},messages:d.messages}},
    send:(k,text)=>get("/chat/send",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,teacher_id:+k,text,name:nm()})}),
    audio:id=>API+"/notes/"+id+"/audio?sid="+encodeURIComponent(SID),
    viewing:(k,on)=>get("/chat/viewing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,teacher_id:+k,on})})});return CHAT}
function openChatWith(tid){if(inRoom()){location.href="/asista/l/#chat";return}showScreen("chat");setTimeout(()=>initChat().open(String(tid)),50)}
/* oʻqilmagan xabarlar sonini menyuda koʻrsatish */
setTimeout(()=>get("/chat/threads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID})}).then(l=>{const n=l.reduce((a,t)=>a+t.unread,0),b=$("#mbadge");if(b){b.hidden=!n;b.textContent=n}}).catch(()=>{}),1500);

/* oʻqituvchi profili: t:<id> — "Xabar yozish" suhbatni ochadi */
window.ASISTA_PERSON=async key=>{const tid=key.split(":")[1];let p;
  try{p=await get("/people/teacher",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:SID,teacher_id:+tid})})}catch(e){return toast(e.message)}
  ACC.person(p,{message:()=>openChatWith(tid)})};

/* iPhone uslubidagi surish: jonli darsda / saqlangan dars sahifasida "orqaga" — darsdan chiqish (tasdiqlash bilan) */
if(window.FX&&FX.swipe)FX.swipe({canBack:()=>inRoom(),back:()=>{if(mode==="s"||mode==="g")location.href="/asista/l/#"+(mode==="s"?"my":"groups");else if(leaveGuard)history.back();else location.href="/asista/l/#join"}});
