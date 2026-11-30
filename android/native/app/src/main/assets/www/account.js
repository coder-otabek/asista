/* ASISTA: oʻqituvchi va talaba uchun umumiy profil boshqaruvi, bildirishnomalar (qoʻngʻiroqcha) va Web Push. */
window.ACC=(function(){
const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
async function call(path,opt={}){const o={...opt,headers:{...(opt.headers||{})}};if(o.body&&!(o.body instanceof FormData)){o.headers["Content-Type"]="application/json";o.body=JSON.stringify(o.body)}
  const r=await fetch("/asista/api"+path,o);const d=await r.json().catch(()=>({error:"Server javobi notoʻgʻri"}));if(!r.ok)throw new Error(d.error||"Xatolik");return d}
const initials=n=>String(n||"?").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase()||"?";
/* avatar: rasm boʻlsa rasm, boʻlmasa bosh harflar */
function avatar(name,url,size,cls){const st='style="width:'+size+'px;height:'+size+'px;font-size:'+Math.round(size*.36)+'px"';
  return url?'<span class="av av-img '+(cls||"")+'" '+st+'><img src="'+esc(url)+'" alt="" loading="lazy"></span>':'<span class="av '+(cls||"")+'" '+st+'>'+esc(initials(name))+"</span>"}
function pill(ok,txt){return'<span class="pill '+(ok?"ok":"warn")+'">'+(ok?"Tasdiqlangan":(txt||"Tasdiqlanmagan"))+"</span>"}

/* ---------- kontakt: email / telefon (bor boʻlsa — koʻrsatiladi va almashtiriladi, yoʻq boʻlsa — biriktirish soʻraladi) ---------- */
function contactBox(kind,me){const em=kind==="email",val=em?me.email:me.phone,ok=em?me.email_verified:me.phone_verified,isLogin=me.login_kind===kind;
  const label=em?"Email":"Telefon raqami";
  const field=newv=>em?'<div class="cin"><input class="inp" type="email" autocomplete="email" spellcheck="false" autocapitalize="none" placeholder="'+(newv?"Yangi email":"ism@gmail.com")+'" data-in><span class="cok" aria-hidden="true"></span></div>':
    '<div class="cin phone-in"><span class="cc">🇺🇿 +998</span><input class="inp" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="90 123 45 67" data-in><span class="cok" aria-hidden="true"></span></div>';
  const social=em?'<div class="row soc"><button type="button" class="btn ghost sm g-btn" disabled title="Tez kunda"><svg width="16" height="16" viewBox="0 0 48 48"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2.1 5-4.4 6.6v5.5h7.1c4.2-3.9 6.5-9.6 6.5-16.1z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.4l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8.1 41.1 15.5 46 24 46z"/><path fill="#FBBC05" d="M11.8 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2v-5.7H4.5C3 17.1 2 20.4 2 24s1 6.9 2.5 9.9l7.3-5.7z"/><path fill="#EA4335" d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14.1l7.3 5.7c1.7-5.2 6.5-9 12.2-9z"/></svg>Google bilan bogʻlash · tez kunda</button></div>':"";
  return'<div class="acc-sec" data-kind="'+kind+'"><div class="row" style="justify-content:space-between"><b>'+label+'</b>'+(val?pill(ok):"")+'</div>'+
    (val?'<div class="cval"><span>'+esc(val)+'</span>'+(isLogin?'<span class="chip">kirish uchun</span>':"")+'<button type="button" class="btn ghost sm" data-chg>Almashtirish</button>'+(!ok?'<button type="button" class="btn ghost sm" data-verify="'+kind+'">Tasdiqlash</button>':"")+'</div>'+
      '<div class="crow" hidden>'+field(true)+'<div class="cbtns"><button type="button" class="btn primary sm" data-send disabled>Kod yuborish</button><button type="button" class="btn ghost sm" data-x>Bekor</button></div><small class="cerr" data-err></small></div>':
     '<p class="cask">'+(em?"Email biriktiring: tasdiqlangach u bilan ham kira olasiz va xabarnomalar oladi.":"Telefon raqamini biriktiring: tasdiqlangach raqam bilan ham kira olasiz.")+'</p><div class="crow">'+field(false)+'<div class="cbtns"><button type="button" class="btn primary sm" data-send disabled>Biriktirish</button></div><small class="cerr" data-err></small></div>')+
    social+'<small class="muted">'+(em?"Tasdiqlangan email bilan login qilish mumkin.":"Tasdiqlanmagan raqam faqat profilda koʻrinadi, login uchun ishlamaydi.")+'</small></div>'}

/* ---------- profil tahriri (toʻliq) ---------- */
function editor(box,me,onSaved,toast){const p=me.profile,teacher=me.role!=="student";
  const f=(id,label,v,ph,extra)=>'<label class="fld"><span>'+label+'</span><input class="inp" id="'+id+'" value="'+esc(v||"")+'" placeholder="'+esc(ph||"")+'" '+(extra||"")+'></label>';
  box.innerHTML='<form id="accF" class="form acc">'+
    '<div class="acc-photo">'+avatar(p.name,me.avatar,96,"acc-av")+'<div class="row"><label class="btn ghost sm" for="accFile">Rasm yuklash</label><input type="file" id="accFile" accept="image/*" hidden>'+(me.avatar?'<button type="button" class="btn red sm" id="accDel">Rasmni oʻchirish</button>':"")+'</div><small class="muted">JPG, PNG yoki WEBP · markazidan kvadrat qilib qirqiladi</small></div>'+
    '<div class="two">'+f("accName","Ism familiya",p.name,"","autocomplete=\"name\"")+(teacher?f("accTitle","Lavozim",p.title,"Dotsent"):f("accGroup","Guruh",p.group,"Masalan: IQ-21"))+"</div>"+
    (teacher?'<div class="two">'+f("accDep","Kafedra",p.department)+f("accUni","Universitet",p.university,"Masalan: TDIU")+'</div><div class="two">'+f("accSubs","Fanlar (vergul bilan)",(p.subjects||[]).join(", "))+f("accMin","Bitta dars, daqiqa",p.lesson_min,"80","type=\"number\" min=\"20\" max=\"240\"")+"</div>":"")+
    '<label class="fld"><span>Avtobiografiya</span><textarea class="inp" id="accBio" rows="5" maxlength="2000" placeholder="Oʻzingiz haqingizda: taʼlim, tajriba, qiziqishlar…">'+esc(p.bio||"")+'</textarea><small class="muted" id="accBioN"></small></label>'+
    contactBox("email",me)+contactBox("phone",me)+
    '<div class="verify" id="accVer" hidden><b id="accVerT"></b><div class="row" style="flex-wrap:nowrap"><input class="inp" id="accCode" inputmode="numeric" maxlength="6" placeholder="6 xonali kod"><button type="button" class="btn primary" id="accCheck">Tasdiqlash</button></div></div>'+
    '<div class="acc-sec"><div class="row" style="justify-content:space-between"><b>Bildirishnomalar</b><span class="pill" id="accPushS"></span></div><small class="muted">Guruhda dars boshlanganda yoki dars vaqti yaqinlashganda telefoningizga xabar keladi.</small><div class="row"><button type="button" class="btn ghost sm" id="accPush">Bildirishnomalarni yoqish</button></div></div>'+
    '<div class="acc-sec"><div class="row" style="justify-content:space-between;align-items:center"><b>Ilova tili</b>'+(window.I18N?I18N.switcher():"")+'</div></div>'+'<div class="acc-sec"><b>Parolni oʻzgartirish</b><div class="two"><label class="fld"><span>Joriy parol</span><input class="inp" type="password" id="accOld" autocomplete="current-password"></label><label class="fld"><span>Yangi parol (kamida 6 belgi)</span><input class="inp" type="password" id="accNew" autocomplete="new-password"></label></div><div class="row"><button type="button" class="btn ghost sm" id="accPwSave">Parolni yangilash</button></div></div>'+
    '<p class="ferr" id="accErr"></p><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="accCancel">Bekor qilish</button><button class="btn primary" id="accSave">Saqlash</button></div></form>';
  q("#accPwSave").onclick=async()=>{const o=q("#accOld").value,n=q("#accNew").value;if(!o||!n){q("#accErr").textContent="Joriy va yangi parolni yozing";return}
    try{await call("/auth/password",{method:"POST",body:{old:o,new:n}});q("#accOld").value=q("#accNew").value="";q("#accErr").textContent="";toast("Parol yangilandi. Boshqa qurilmalardagi sessiyalar yopildi")}catch(er){q("#accErr").textContent=er.message}};
  const bio=q("#accBio"),bn=()=>q("#accBioN").textContent=bio.value.length+" / 2000";bio.oninput=bn;bn();
  pushState();q("#accPush").onclick=async()=>{try{await enablePush(true);toast("Bildirishnomalar yoqildi")}catch(e){toast(e.message)}pushState()};
  q("#accFile").onchange=async e=>{const file=e.target.files[0];if(!file)return;const fd=new FormData();fd.append("file",file,file.name);
    try{const m=await call("/me/avatar",{method:"POST",body:fd});toast("Rasm yangilandi");onSaved(m,true)}catch(er){toast(er.message)}};
  const del=q("#accDel");if(del)del.onclick=async()=>{try{const m=await call("/me/avatar",{method:"DELETE"});toast("Rasm oʻchirildi");onSaved(m,true)}catch(er){toast(er.message)}};
  const EMAIL_RX=/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/,PHONE_RX=/^\d{2} \d{3} \d{2} \d{2}$/;
  const fmtPhone=v=>{let d=v.replace(/\D/g,"");if(d.startsWith("998")&&d.length>9)d=d.slice(3);d=d.slice(0,9);return[d.slice(0,2),d.slice(2,5),d.slice(5,7),d.slice(7,9)].filter(Boolean).join(" ")};
  qa("#accF .acc-sec[data-kind]").forEach(sec=>{const kind=sec.dataset.kind,row=sec.querySelector(".crow"),chg=sec.querySelector("[data-chg]"),x=sec.querySelector("[data-x]");
    const inp=row.querySelector("[data-in]"),btn=row.querySelector("[data-send]"),er=row.querySelector("[data-err]"),ok=row.querySelector(".cok");
    const valid=()=>kind==="phone"?PHONE_RX.test(inp.value):EMAIL_RX.test(inp.value.trim());
    inp.addEventListener("input",()=>{if(kind==="phone"){const c=inp.selectionStart===inp.value.length;inp.value=fmtPhone(inp.value);if(c)inp.selectionStart=inp.selectionEnd=inp.value.length}
      const v=valid(),has=inp.value.trim().length>0;btn.disabled=!v;ok.textContent=v?"✓":"";row.classList.toggle("bad",has&&!v);
      er.textContent=!has||v?"":kind==="phone"?"9 ta raqam kiriting: operator kodi va raqam, masalan 90 123 45 67":(!inp.value.includes("@")?"Emailda @ belgisi boʻlishi kerak":"Email toʻliq emas, masalan: ism@gmail.com")});
    inp.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();if(!btn.disabled)btn.click()}});
    if(chg)chg.onclick=()=>{row.hidden=false;chg.hidden=true;row.querySelector("input").focus()};if(x)x.onclick=()=>{row.hidden=true;chg.hidden=false};
    btn.onclick=async e=>{const b=e.currentTarget;if(!valid())return;const v=kind==="phone"?"+998"+inp.value.replace(/\D/g,""):inp.value.trim();b.disabled=true;q("#accErr").textContent="";
      try{const r=await call("/me/contact",{method:"POST",body:{kind,value:v}});
        if(r.pending){vk=kind;q("#accVer").hidden=false;q("#accVerT").textContent=kind==="phone"?"Yangi raqamga SMS orqali kelgan kodni kiriting":"Yangi emailga kelgan kodni kiriting";q("#accCode").focus()}
        else{toast(r.note||"Saqlandi");onSaved(r,true)}}catch(er){q("#accErr").textContent=er.message}b.disabled=false}});
  let vk="";qa("#accF [data-verify]").forEach(b=>b.onclick=async()=>{vk=b.dataset.verify;b.disabled=true;
    try{await call("/me/verify/send",{method:"POST",body:{kind:vk}});q("#accVer").hidden=false;q("#accVerT").textContent=vk==="phone"?"SMS orqali kelgan kodni kiriting":"Emailga kelgan kodni kiriting";q("#accCode").focus()}
    catch(er){q("#accErr").textContent=er.message}b.disabled=false});
  q("#accCheck").onclick=async()=>{try{const m=await call("/me/verify/check",{method:"POST",body:{kind:vk,code:q("#accCode").value}});toast("Tasdiqlandi");onSaved(m,true)}catch(er){q("#accErr").textContent=er.message}};
  q("#accCancel").onclick=()=>onSaved(null,false);
  q("#accF").onsubmit=async e=>{e.preventDefault();const b={name:q("#accName").value,bio:bio.value};
    if(teacher){Object.assign(b,{title:q("#accTitle").value,department:q("#accDep").value,university:q("#accUni").value,subjects:q("#accSubs").value,lesson_min:q("#accMin").value})}else b.group=q("#accGroup").value;
    q("#accSave").disabled=true;try{const m=await call("/me/profile",{method:"PUT",body:b});toast("Profil saqlandi");onSaved(m,false)}catch(er){q("#accErr").textContent=er.message;q("#accSave").disabled=false}}}

/* ---------- profil kartasi (koʻrish) ---------- */
function card(me){const p=me.profile;
  /* ixcham: rasm, ism, rol va bio; kontaktlar "Profilni tahrirlash" ichida */
  return'<div class="card acc-card">'+avatar(p.name,me.avatar,72)+'<div class="ac-main"><h2>'+esc(p.name)+'</h2><div class="muted">'+esc(me.role==="student"?("Talaba"+(p.group?" · "+p.group:"")):[p.title,p.department,p.university].filter(Boolean).join(" · "))+"</div>"+
    (p.bio?'<p class="bio">'+esc(p.bio)+"</p>":"")+"</div>"+
    '<div class="ac-acts"><button class="btn ghost sm" id="accEdit">Tahrirlash</button><button class="btn red sm" id="accOut">Chiqish</button></div></div>'}

/* ---------- Web Push ---------- */
const b64=s=>{const p="=".repeat((4-s.length%4)%4),r=atob((s+p).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))};
async function enablePush(ask){if(!("serviceWorker" in navigator)||!("PushManager" in window)||!window.Notification)throw new Error(/iPhone|iPad/.test(navigator.userAgent)?"iPhoneʼda bildirishnoma uchun ASISTA ni bosh ekranga oʻrnating":"Bu brauzer bildirishnomalarni qoʻllamaydi");
  let perm=Notification.permission;if(perm==="default"&&ask)perm=await Notification.requestPermission();if(perm!=="granted")throw new Error("Bildirishnomaga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering");
  const reg=await navigator.serviceWorker.register("/asista/sw.js",{scope:"/asista/"});await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();if(!sub){const {key}=await call("/public/push-key");if(!key)throw new Error("Server bildirishnomaga sozlanmagan");sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(key)})}
  await call("/me/push",{method:"POST",body:{subscription:sub.toJSON()}});return true}
function pushState(){const s=q("#accPushS"),b=q("#accPush");if(!s)return;const p=window.Notification?Notification.permission:"unsupported";
  s.textContent=p==="granted"?"Yoqilgan":p==="denied"?"Bloklangan":p==="unsupported"?"Qoʻllanmaydi":"Oʻchiq";s.className="pill "+(p==="granted"?"ok":"warn");if(b)b.hidden=p==="granted"||p==="unsupported"}
/* ruxsat allaqachon berilgan boʻlsa — jim obuna (har kirishda yangilanadi).
   Ruxsat brauzer sozlamalaridan oʻzgartirilsa ham holat va obuna oʻzi yangilanadi. */
function autoPush(){try{if(window.Notification&&Notification.permission==="granted")enablePush(false).catch(()=>{})}catch(_){}
  try{if(navigator.permissions&&!autoPush.w){autoPush.w=1;navigator.permissions.query({name:"notifications"}).then(st=>{st.onchange=()=>{pushState();if(st.state==="granted")enablePush(false).catch(()=>{})}}).catch(()=>{})}}catch(_){}
  if(!autoPush.v){autoPush.v=1;document.addEventListener("visibilitychange",()=>{if(!document.hidden){pushState();if(window.Notification&&Notification.permission==="granted")enablePush(false).catch(()=>{})}})}}

/* ---------- qoʻngʻiroqcha: ilova ichidagi bildirishnomalar ---------- */
let lastTop=0,refreshFn=null;
function bell(btn,panel,toast){if(!btn)return;let open=false,items=[];
  async function load(){try{const d=await call("/me/notifications");items=d.items;const n=btn.querySelector(".bcount");n.hidden=!d.unread;n.textContent=d.unread>9?"9+":d.unread;
      const top=items[0];if(top&&!top.read&&top.created>lastTop&&lastTop&&top.kind==="live")banner(top);if(top)lastTop=Math.max(lastTop,top.created);if(!lastTop)lastTop=Date.now()/1000;if(open)render()}catch(_){}}
  function render(){panel.innerHTML='<div class="row" style="justify-content:space-between;margin-bottom:6px"><b>Bildirishnomalar</b><button class="btn ghost sm" id="bellAll">Hammasini oʻqildi</button></div>'+
      (items.length?items.map(i=>'<a class="nt-i'+(i.read?"":" unread")+'" href="'+esc(i.link||"#")+'"><span class="nt-k nt-'+esc(i.kind)+'"></span><span><b>'+esc(i.title)+"</b><small>"+esc(i.body)+" · "+new Date(i.created*1000).toLocaleString("uz",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+"</small></span></a>").join(""):'<p class="muted" style="margin:8px 0">Hozircha bildirishnoma yoʻq.</p>');
    q("#bellAll").onclick=async()=>{await call("/me/notifications/read",{method:"POST"}).catch(()=>{});items.forEach(i=>i.read=1);load()}}
  btn.onclick=e=>{e.stopPropagation();open=!open;panel.hidden=!open;if(open){render();call("/me/notifications/read",{method:"POST"}).then(()=>setTimeout(load,800)).catch(()=>{})}};
  document.addEventListener("click",e=>{if(open&&!panel.contains(e.target)){open=false;panel.hidden=true}});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&open){open=false;panel.hidden=true;e.stopImmediatePropagation()}},true);
  refreshFn=load;load();setInterval(load,60000)}
function banner(n){ACC.sfx("notify");const b=document.createElement("div");b.className="live-banner";b.innerHTML='<span class="rdot"></span><div><b>'+esc(n.title)+"</b><small>"+esc(n.body)+'</small></div><a class="btn primary sm" href="'+esc(n.link)+'">Kirish</a><button class="ib" aria-label="Yopish">×</button>';
  b.querySelector("button").onclick=()=>b.remove();document.body.appendChild(b);setTimeout(()=>b.remove(),30000);if(navigator.vibrate)navigator.vibrate([80,60,80])}
return{call,avatar,initials,editor,card,enablePush,pushState,autoPush,bell,banner,refresh:()=>refreshFn&&refreshFn()};
})();

/* ---------- foydalanuvchi profili oynasi (Telegram kabi): ism yoki rasm ustiga bosilganda ---------- */
ACC.person=function(p,o){o=o||{};const esc=x=>String(x==null?"":x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);const old=document.querySelector(".ps-ov");if(old)old.remove();
  const m=document.createElement("div");m.className="ps-ov";
  const chips=a=>'<div class="chips" style="justify-content:center">'+a.map(x=>'<span class="chip" data-noi18n>'+esc(x)+"</span>").join("")+"</div>";
  m.innerHTML='<div class="ps" role="dialog" aria-modal="true" aria-label="Profil"><button type="button" class="ib ps-x" aria-label="Yopish">✕</button>'+
    '<div class="ps-av">'+ACC.avatar(p.name,p.avatar,112)+'</div><h2 data-noi18n>'+esc(p.name)+'</h2><div class="muted ps-sub">'+esc(p.sub||"")+"</div>"+
    (p.bio?'<p class="ps-bio" data-noi18n>'+esc(p.bio)+"</p>":"")+
    ((p.subjects||[]).length?'<div class="ps-sec"><small class="muted">Fanlar</small>'+chips(p.subjects)+"</div>":"")+
    ((p.groups||[]).length?'<div class="ps-sec"><small class="muted">Guruhlar</small>'+chips(p.groups.map(g=>g.name))+"</div>":"")+
    (p.can_message&&o.message?'<button type="button" class="btn primary ps-msg">Xabar yozish</button>':"")+"</div>";
  const close=()=>{m.classList.add("out");document.removeEventListener("keydown",esc_,true);setTimeout(()=>m.remove(),200)};
  const esc_=e=>{if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();close()}};
  m.onclick=e=>{if(e.target===m||e.target.closest(".ps-x"))close()};
  document.addEventListener("keydown",esc_,true);document.body.appendChild(m);
  const b=m.querySelector(".ps-msg");if(b)b.onclick=()=>{close();o.message(p)};
  (b||m.querySelector(".ps-x")).focus()};
/* [data-person] ustiga bosish — sahifa oʻz ochuvchisini window.ASISTA_PERSON ga beradi */
document.addEventListener("click",e=>{const el=e.target.closest&&e.target.closest("[data-person]");if(!el||!window.ASISTA_PERSON)return;
  e.preventDefault();e.stopPropagation();window.ASISTA_PERSON(el.dataset.person)},true);

/* ---------- ovoz effektlari (Telegram uslubida, fayl yuklamasdan — WebAudio sintez) ---------- */
ACC.sfx=(function(){let ctx=null;const get=()=>{if(!ctx){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;try{ctx=new C()}catch(_){return null}}return ctx};
  /* ovoz tizimini foydalanuvchi harakatida "ochamiz": Safari faqat click/touchend/keydown ni hisoblaydi; ochilmaguncha har safar urinamiz */
  const EV=["click","touchend","keydown","pointerup"];
  const unlock=()=>{const c=get();if(!c)return;
    try{const b=c.createBuffer(1,1,22050),s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start(0)}catch(_){}
    const p=c.state!=="running"?c.resume():Promise.resolve();
    Promise.resolve(p).then(()=>{if(c.state==="running")EV.forEach(ev=>removeEventListener(ev,unlock,true))}).catch(()=>{})};
  EV.forEach(ev=>addEventListener(ev,unlock,{capture:true,passive:true}));
  function tone(c,f0,f1,t0,dur,vol,type){const o=c.createOscillator(),g=c.createGain();o.type=type||"sine";o.frequency.setValueAtTime(f0,c.currentTime+t0);if(f1)o.frequency.exponentialRampToValueAtTime(f1,c.currentTime+t0+dur);
    g.gain.setValueAtTime(0.0001,c.currentTime+t0);g.gain.exponentialRampToValueAtTime(vol,c.currentTime+t0+.012);g.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+t0+dur);o.connect(g).connect(c.destination);o.start(c.currentTime+t0);o.stop(c.currentTime+t0+dur+.02)}
  function play(c,kind){
    if(kind==="send")tone(c,520,1180,0,.14,.12,"sine");                              /* yuborildi: yuqoriga "whoosh" */
    else if(kind==="recv"){tone(c,880,660,0,.09,.11);tone(c,1320,990,.06,.1,.07)}     /* ochiq suhbatda keldi: yumshoq "pop" */
    else if(kind==="notify"){tone(c,1047,0,0,.18,.12,"triangle");tone(c,1568,0,.13,.28,.1,"triangle")} /* bildirishnoma: "ding-dong" */
  }
  return function(kind){try{if(localStorage.getItem("asista_mute")==="1")return}catch(_){}const c=get();if(!c)return;
    if(c.state==="running")return play(c,kind);
    c.resume().then(()=>{if(c.state==="running")play(c,kind)}).catch(()=>{})}})();

/* ---------- suhbat komponenti (oʻqituvchi va talaba uchun umumiy) ----------
   opts: {me:"s"|"t", threads():Promise<[]>, open(key):Promise<{peer,messages}>, send(key,text):Promise<msg>,
          key(t), audio(noteId), draft?(key), empty, toast} */
ACC.chat=function(box,o){let list=[],cur=null,curPeer=null,msgs=[];
  const time=ts=>{const d=new Date(ts*1000),now=new Date();return d.toDateString()===now.toDateString()?d.toLocaleTimeString("uz",{hour:"2-digit",minute:"2-digit"}):d.toLocaleDateString("uz",{day:"2-digit",month:"2-digit"})+" "+d.toLocaleTimeString("uz",{hour:"2-digit",minute:"2-digit"})};
  box.innerHTML='<div class="chat"><aside class="ch-list"><div class="ch-head"><b>Suhbatlar</b></div><div class="ch-items" id="chItems"><div class="spin"></div></div></aside>'+
    '<section class="ch-main" id="chMain"><div class="ch-empty"><div class="jg-ico" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg></div><p class="muted">Suhbatni tanlang</p></div></section></div>';
  const root=box.querySelector(".chat");
  function item(t){const k=o.key(t),l=t.last;return'<button class="ch-it'+(k===cur?" on":"")+'" data-k="'+esc(k)+'">'+ACC.avatar(t.name,t.avatar,44)+'<span class="ch-tx"><span class="row" style="justify-content:space-between;flex-wrap:nowrap"><b>'+esc(t.name)+'</b><small>'+(l?time(l.created):"")+'</small></span>'+
    '<span class="row" style="justify-content:space-between;flex-wrap:nowrap"><small class="ch-pre">'+(l?(l.from===o.me?"Siz: ":"")+(l.note?"📌 ":"")+esc(l.text):esc(o.empty||"Suhbatni boshlang"))+'</small>'+(t.unread?'<span class="ch-un">'+t.unread+"</span>":"")+"</span></span></button>"}
  async function loadList(){try{list=await o.threads()}catch(e){box.querySelector("#chItems").innerHTML='<p class="muted" style="padding:12px">'+esc(e.message)+"</p>";return}
    const el=box.querySelector("#chItems");el.innerHTML=list.length?list.map(item).join(""):'<p class="muted" style="padding:14px">'+esc(o.none||"Hali suhbat yoʻq.")+"</p>";
    el.querySelectorAll("[data-k]").forEach(b=>b.onclick=()=>openThread(b.dataset.k))}
  function noteHTML(n){if(!n)return"";const aud=n.audio?'<audio controls preload="none" src="'+esc(o.audio(n.id))+'"></audio>':"";
    return'<details class="ch-note"><summary>📌 Saqlangan joy: <b>'+esc(n.topic||"Dars")+'</b></summary><div class="board mini">'+(boardHTML(n.board)||'<p class="muted">Doska boʻsh edi</p>')+"</div>"+aud+(n.lines&&n.lines.length?'<div class="ch-lines">'+n.lines.slice(-6).map(l=>"<p>"+esc(l)+"</p>").join("")+"</div>":"")+"</details>"}
  function bubble(m){return'<div class="bub2 '+(m.from===o.me?"me":"them")+'" data-id="'+m.id+'">'+noteHTML(m.note)+'<div class="bt">'+esc(m.text)+'</div><span class="bm">'+time(m.created)+(m.from===o.me?(m.seen?" · ✓✓":" · ✓"):"")+"</span></div>"}
  function paintMsgs(){const el=box.querySelector("#chMsgs");if(!el)return;const atBottom=el.scrollHeight-el.scrollTop-el.clientHeight<80;
    el.innerHTML=msgs.length?msgs.map(bubble).join(""):'<p class="muted ch-hint">Birinchi xabarni yozing.</p>';if(atBottom||!el.dataset.init){el.scrollTop=el.scrollHeight;el.dataset.init=1}}
  async function openThread(k){if(cur&&cur!==k)view(cur,false);cur=k;root.classList.add("open");box.querySelectorAll(".ch-it").forEach(b=>b.classList.toggle("on",b.dataset.k===k));
    const main=box.querySelector("#chMain");main.innerHTML='<div class="spin"></div>';let d;try{d=await o.open(k)}catch(e){main.innerHTML='<p class="muted" style="padding:16px">'+esc(e.message)+"</p>";return}
    curPeer=d.peer;msgs=d.messages;
    main.innerHTML='<header class="ch-top"><button class="ib ch-back" aria-label="Orqaga">‹</button><button type="button" class="ch-peer"'+(o.person?' data-person="'+esc(o.person(k))+'"':"")+'>'+ACC.avatar(d.peer.name,d.peer.avatar,38)+'<div style="min-width:0"><b>'+esc(d.peer.name)+'</b><small class="muted">'+esc(d.peer.sub||"")+'</small></div></button></header>'+
      '<div class="ch-msgs" id="chMsgs"></div><form class="ch-form" id="chForm"><textarea class="inp" id="chIn" rows="1" maxlength="3000" placeholder="Xabar yozing…" aria-label="Xabar"></textarea>'+(o.draft?'<button type="button" class="btn ghost sm" id="chAI" title="AI javob qoralamasi">AI</button>':"")+'<button class="btn primary" id="chSend" aria-label="Yuborish">➤</button></form>';
    paintMsgs();const t=main.querySelector("#chIn");const grow=()=>{t.style.height="auto";t.style.height=Math.min(140,t.scrollHeight)+"px"};t.oninput=grow;
    t.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!/Mobi|Android/i.test(navigator.userAgent)){e.preventDefault();main.querySelector("#chForm").requestSubmit()}};
    main.querySelector(".ch-back").onclick=()=>{view(cur,false);root.classList.remove("open");cur=null;loadList()};
    main.querySelector("#chForm").onsubmit=async e=>{e.preventDefault();const v=t.value.trim();if(!v)return;t.value="";grow();
      try{const m=await o.send(k,v);if(!msgs.some(x=>x.id===m.id))msgs.push(m);paintMsgs();ACC.sfx("send");loadList()}catch(er){t.value=v;o.toast(er.message)}};
    const ai=main.querySelector("#chAI");if(ai)ai.onclick=async()=>{ai.disabled=true;ai.textContent="…";try{const r=await o.draft(k);t.value=r.reply;grow();t.focus()}catch(er){o.toast(er.message)}ai.disabled=false;ai.textContent="AI"};
    t.focus();view(k,true);const it=list.find(x=>o.key(x)===k);if(it)it.unread=0;loadList()}
  /* real-time hodisa: yangi xabar yoki "oʻqildi" */
  /* koʻrinib turibdimi: position:fixed (telefondagi toʻliq ekran suhbat) uchun offsetParent null boʻladi — shuning uchun getClientRects */
  const looking=()=>!document.hidden&&root.isConnected&&root.getClientRects().length>0&&getComputedStyle(root).visibility!=="hidden";
  const view=(k,on)=>{if(k&&o.viewing)o.viewing(k,on).catch(()=>{})};
  setInterval(()=>{if(cur&&looking())view(cur,true)},20000);
  async function onEvent(key,ev){if(ev.type==="chat"){
      if(key===cur&&looking()){if(!msgs.some(x=>x.id===ev.msg.id)){msgs.push(ev.msg);paintMsgs()}ACC.sfx("recv");
        if(!ev.msg.seen){try{await o.open(key)}catch(_){}}}   /* avval "oʻqildi" serverga yetadi, keyin roʻyxat */
      else if(key===cur&&!msgs.some(x=>x.id===ev.msg.id)){msgs.push(ev.msg);paintMsgs()}
      loadList()}
    if(ev.type==="chat_seen"&&key===cur){msgs.forEach(m=>{if(m.from===o.me)m.seen=true});paintMsgs()}}
  /* foydalanuvchi qaytib suhbatni koʻrsa — oʻqildi deb belgilanadi */
  document.addEventListener("visibilitychange",()=>{if(!cur)return;if(looking()){view(cur,true);o.open(cur).then(()=>loadList()).catch(()=>{})}else view(cur,false)});
  addEventListener("pagehide",()=>{if(cur)view(cur,false)});
  /* Esc — orqaga: ochiq suhbatni yopib roʻyxatga qaytaradi */
  document.addEventListener("keydown",e=>{if(e.key!=="Escape"||!cur||!looking())return;if(document.querySelector("#ov.on,.leave-ov,.bell-panel:not([hidden])"))return;
    e.preventDefault();view(cur,false);leave();loadList()});
  function leave(){view(cur,false);cur=null;root.classList.remove("open");box.querySelectorAll(".ch-it.on").forEach(b=>b.classList.remove("on"));
    const main=box.querySelector("#chMain");main.innerHTML='<div class="ch-empty"><p class="muted">Suhbatni tanlang</p></div>'}
  /* klaviatura ochilganda koʻrinadigan maydon (visualViewport) boʻyicha suhbat balandligi */
  const vv=window.visualViewport;if(vv){const fitVV=()=>{root.style.setProperty("--vvh",vv.height+"px");root.style.setProperty("--vvt",vv.offsetTop+"px");
      if(root.classList.contains("open")){const m=box.querySelector(".ch-msgs");if(m)m.scrollTop=m.scrollHeight}};vv.addEventListener("resize",fitVV);vv.addEventListener("scroll",fitVV);fitVV()}
  loadList();return{refresh:loadList,open:openThread,onEvent,leave,current:()=>looking()?cur:null}};
