/* ASISTA: telefonda ilovani bosh ekranga oʻrnatishga undovchi toʻliq ekranli oyna.
   Brauzer va versiya aniqlanadi, har biriga oʻz koʻrsatmasi va oʻsha tugmaga qaragan strelka:
   Safari iOS 26+ (≡ menyu manzil satrida), Safari iOS ≤18 (pastda Ulashish), iPad, Chrome/Firefox/Edge iOS,
   Chrome/Edge Android (tizim oynasi), Samsung Internet, Yandex, Firefox, Opera; ilova ichidagi brauzerlar. */
/* ASISTA Teacher / ASISTA Student ilovalari (Android TWA): ilova oʻzini ?app= orqali tanitadi.
   Teacher ilovasi talaba sahifalariga, Student ilovasi oʻqituvchi sahifalariga kirmaydi. */
(function(){
  var APP=null,m=location.search.match(/[?&]app=(teacher|student)/),ref=document.referrer||"";
  try{if(window.AsistaApp)APP=AsistaApp.role()}catch(_){}               /* native Android ilova */
  if(APP);else if(m)APP=m[1];else if(/^android-app:\/\/uz\.asista\.teacher/.test(ref))APP="teacher";else if(/^android-app:\/\/uz\.asista\.student/.test(ref))APP="student";
  try{if(APP)sessionStorage.setItem("asista_app",APP);else APP=sessionStorage.getItem("asista_app")}catch(_){}
  window.ASISTA_APP=APP;
  var inApp=!!window.AsistaApp||matchMedia("(display-mode: standalone)").matches||navigator.standalone===true||!!APP;
  if(inApp)document.documentElement.classList.add("in-app");
  var p=location.pathname,studentPage=/^\/asista\/(l|s|g)\//.test(p);
  if(APP==="teacher"&&studentPage)location.replace("/asista/");
  if(m&&history.replaceState)history.replaceState(null,"",location.pathname+location.hash);
})();
/* kirish animatsiyasi: sessiyada bir marta — logotip sakrab tushadi, toʻlqin tarqaladi, "ASISTA" yoziladi */
(function(){
  var seen=false;try{seen=sessionStorage.getItem("asista_splash")}catch(_){}
  if(seen||matchMedia("(prefers-reduced-motion:reduce)").matches||/\/404|nima/.test(location.pathname))return;
  try{sessionStorage.setItem("asista_splash","1")}catch(_){}
  document.documentElement.classList.add("splashing");
  function mount(){var d=document.createElement("div");d.id="splash";d.setAttribute("aria-hidden","true");
    d.innerHTML='<div class="sp-in"><div class="sp-mark"><span class="sp-ring"></span><span class="sp-ring r2"></span><span class="sp-ring r3"></span><img src="/asista/logo.png" alt="" class="sp-logo" draggable="false"></div><div class="sp-word">'+"ASISTA".split("").map(function(c){return"<span>"+c+"</span>"}).join("")+"</div></div>";
    /* ilova (APK) ichida: telefon splash'i bilan bir xil oq fon — oʻtishda rang sakramasin */
    var app=null;try{app=sessionStorage.getItem("asista_app")||(/[?&]app=/.test(location.search)?"1":null)}catch(_){}
    if(app||/android-app:/.test(document.referrer))d.classList.add("in-app");
    document.body.appendChild(d);
    setTimeout(function(){try{navigator.vibrate&&navigator.vibrate(18)}catch(_){}},260);   /* logotip "qoʻnganda" (brauzer ruxsat bersa) */
    setTimeout(function(){d.classList.add("out");document.documentElement.classList.remove("splashing")},1450);
    setTimeout(function(){d.remove()},1900)}
  if(document.body)mount();else addEventListener("DOMContentLoaded",mount);
})();
(function(){
  var W=window.__asPWA={evt:null};
  addEventListener("beforeinstallprompt",function(e){e.preventDefault();W.evt=e;var b=document.getElementById("pwaInstall");if(b){b.hidden=false;var m=document.getElementById("pwaManual");if(m)m.classList.add("pg-alt")}});
  addEventListener("appinstalled",function(){var g=document.getElementById("pwaGate");if(g)g.querySelector(".pg-body").innerHTML='<h2>Oʻrnatildi ✓</h2><p>Endi ASISTA ni bosh ekrandagi belgidan oching.</p>'});
  var standalone=matchMedia("(display-mode: standalone)").matches||matchMedia("(display-mode: fullscreen)").matches||navigator.standalone===true;
  var ua=navigator.userAgent||"";
  var iPadOS=/Macintosh/.test(ua)&&navigator.maxTouchPoints>1;
  var ios=/iPhone|iPod|iPad/.test(ua)||iPadOS, ipad=/iPad/.test(ua)||iPadOS, android=/Android/i.test(ua);
  if(standalone||window.ASISTA_APP||!(ios||android))return;
  try{if(sessionStorage.getItem("asista_skip_install")||localStorage.getItem("asista_skip_install"))return}catch(_){}

  /* --- brauzerni aniqlash --- */
  var B="other";
  if(/Telegram|FBAN|FBAV|Instagram|Line\/|; wv\)|MicroMessenger|TikTok/i.test(ua))B="inapp";
  else if(ios){B=/CriOS/.test(ua)?"ios-chrome":/FxiOS/.test(ua)?"ios-firefox":/EdgiOS/.test(ua)?"ios-edge":/YaBrowser/.test(ua)?"ios-yandex":/Safari/.test(ua)?"ios-safari":"inapp"}
  else if(android){B=/SamsungBrowser/.test(ua)?"samsung":/YaBrowser|YaSearchBrowser/.test(ua)?"yandex":/OPR|Opera/.test(ua)?"opera":/Firefox/.test(ua)?"firefox":/EdgA/.test(ua)?"edge":/MiuiBrowser|HeyTapBrowser|UCBrowser/.test(ua)?"oem":/Chrome/.test(ua)?"chrome":"other"}
  var sv=+((ua.match(/Version\/(\d+)/)||[])[1]||0);           /* Safari versiyasi: 26 = yangi "suyuq shisha" interfeysi */
  var student=/^\/asista\/(l|s|g)\//.test(location.pathname);
  var m=location.pathname.match(/^\/asista\/l\/([A-Z0-9]{5})/i);
  if(m){try{localStorage.setItem("asista_pending",JSON.stringify({code:m[1].toUpperCase(),t:Date.now()}))}catch(_){}}

  /* --- ikonkalar (brauzerlardagi koʻrinishiga oʻxshatilgan) --- */
  var I={
    share:'<svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/></svg>',
    add:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
    menu:'<svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h9"/></svg>',
    dots:'<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/></svg>',
    hdots:'<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>',
    burger:'<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    more:'<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    phone:'<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    open:'<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/></svg>',
    logo:'<img src="/asista/icon-180.png" alt="" width="22" height="22">'
  };
  var HS='<b>«Add to Home Screen»</b> <small>(«На экран Домой» / «Bosh ekranga»)</small>';
  var HSa='<b>«Add to Home screen»</b> yoki <b>«Install app»</b> <small>(«Установить приложение»)</small>';
  /* har bir brauzer: qadamlar [ikonka, matn] va strelka joyi (bl/bc/br/tr) */
  var G={
    "ios-safari": sv>=26 ?
      {arrow:ipad?"tr":"bl",steps:[["menu","Manzil satridagi <b>≡</b> (yoki <b>⋯</b>) tugmasini bosing"],["share","<b>«Share»</b> <small>(«Поделиться»)</small> ni tanlang"],["more","Roʻyxatdan "+HS+" ni toping. Koʻrinmasa, <b>«View More»</b> ni bosing"],["add","Oʻng yuqoridagi <b>«Add»</b> ni bosing"]]}:
      {arrow:ipad?"tr":"bc",steps:[["share",(ipad?"Yuqori oʻngdagi":"Pastdagi")+" <b>Ulashish</b> <span class=\"pg-inl\">"+I.share+"</span> tugmasini bosing"],["add","Roʻyxatni pastga surib, "+HS+" ni tanlang"],["add","Oʻng yuqoridagi <b>«Add»</b> ni bosing"]]},
    "ios-chrome":{arrow:"tr",steps:[["share","Manzil satridagi <b>ulashish</b> <span class=\"pg-inl\">"+I.share+"</span> belgisini bosing"],["add",HS+" ni tanlang"],["add","<b>«Add»</b> ni bosing"]]},
    "ios-firefox":{arrow:"br",steps:[["burger","Pastdagi <b>≡</b> menyuni bosing"],["share","<b>«Share»</b> ni tanlang"],["add",HS+" ni tanlang"]]},
    "ios-edge":{arrow:"bc",steps:[["hdots","Pastdagi <b>⋯</b> menyuni bosing"],["share","<b>«Share»</b> ni tanlang"],["add",HS+" ni tanlang"]]},
    "ios-yandex":{arrow:"br",steps:[["hdots","Menyuni oching va <b>«Поделиться»</b> ni bosing"],["add",HS+" ni tanlang"]]},
    "chrome":{arrow:"tr",steps:[["dots","Oʻng yuqoridagi <b>⋮</b> menyuni bosing"],["phone",HSa+" ni tanlang"],["add","<b>«Install»</b> / <b>«Add»</b> ni tasdiqlang"]]},
    "edge":{arrow:"bc",steps:[["hdots","Pastdagi <b>⋯</b> menyuni bosing"],["phone","<b>«Add to phone»</b> yoki "+HSa+" ni tanlang"]]},
    "samsung":{arrow:"br",steps:[["burger","Pastdagi <b>≡</b> menyuni bosing"],["add","<b>«Add page to»</b> <small>(«Добавить страницу»)</small> ni tanlang"],["phone","<b>«Home screen»</b> <small>(«Главный экран»)</small> ni tanlang"]]},
    "yandex":{arrow:"br",steps:[["dots","Pastdagi <b>⋮</b> menyuni bosing"],["add","<b>«Добавить ярлык»</b> / <b>«Add shortcut»</b> ni tanlang"],["add","<b>«Добавить»</b> ni tasdiqlang"]]},
    "firefox":{arrow:"br",steps:[["dots","<b>⋮</b> menyuni bosing"],["phone","<b>«Install»</b> yoki <b>«Add to Home screen»</b> ni tanlang"]]},
    "opera":{arrow:"br",steps:[["dots","Pastdagi <b>⋮</b> menyuni bosing"],["add","<b>«Add to…»</b> → <b>«Home screen»</b> ni tanlang"]]},
    "oem":{arrow:"br",steps:[["burger","Brauzer menyusini oching"],["add","<b>«Add to Home screen»</b> / <b>«Ярлык»</b> ni tanlang"],["open","Koʻrinmasa, havolani <b>Chrome</b> da oching"]]},
    "other":{arrow:"tr",steps:[["dots","Brauzer menyusini oching"],["phone",HSa+" ni tanlang"]]}
  };

  function el(h){var d=document.createElement("div");d.innerHTML=h;return d.firstChild}
  function show(){
    var lead=student?"Darsni qulay kuzatish, ovozli saqlash va katta ekran uchun ASISTA ni telefoningizga oʻrnating.":"Doskani toʻliq ekranda, brauzer panellarisiz ishlatish uchun ASISTA ni telefoningizga oʻrnating.";
    var body,arrow="";
    if(B==="inapp"){
      body='<h2>Brauzerda oching</h2><p>Bu ilova ichidagi brauzerda ASISTA ni oʻrnatib boʻlmaydi. Havolani '+(ios?"Safari":"Chrome")+' da oching.</p>'+
        '<div class="pg-url">'+location.href.replace(/[<"]/g,"")+'</div><button class="pg-btn" id="pwaCopy">Havolani nusxalash</button>'+
        '<ol class="pg-steps"><li><span class="pg-ico">'+I.hdots+'</span>Yuqoridagi <b>⋯</b> yoki <b>⋮</b> menyuni bosing</li><li><span class="pg-ico">'+I.open+'</span><b>«Brauzerda ochish»</b> <small>(«Открыть в браузере»)</small> ni tanlang</li></ol>';
      arrow="tr";
    }else if(android){
      /* Android: bepul ngrok domenida Chrome manifest/ikonkalarni ololmaydi ("Bu ilova oʻrnatilmaydi") — native ilovani taklif qilamiz */
      arrow="none";var apk=student?"ASISTA-Student.apk":"ASISTA-Teacher.apk";
      body='<h2>ASISTA ilovasini oʻrnating</h2><p>Androidda ASISTA alohida ilova sifatida ishlaydi: toʻliq ekran, tez, brauzersiz.</p>'+
        '<a class="pg-btn" href="/asista/download/'+apk+'" download>📥 '+(student?"ASISTA Student":"ASISTA Teacher")+' yuklab olish</a>'+
        '<ol class="pg-steps"><li><span class="pg-ico">'+I.add+'</span>Yuklangan faylni oching va <b>«Oʻrnatish»</b> ni bosing</li>'+
        '<li><span class="pg-ico">'+I.add+'</span>Telefon <b>«Nomaʼlum manbalar»</b> ruxsatini soʻrasa — ruxsat bering</li>'+
        '<li><span class="pg-ico">'+I.logo+'</span>Bosh ekrandagi <b>ASISTA</b> belgisidan oching</li></ol>';
    }else{
      var g=G[B]||G.other;arrow=g.arrow;
      var canPrompt=!ios;
      body='<h2>ASISTA ilovasini oʻrnating</h2><p>'+lead+'</p>'+
        (canPrompt?'<button class="pg-btn" id="pwaInstall"'+(W.evt?"":" hidden")+'>Oʻrnatish</button>':"")+
        '<ol class="pg-steps'+(canPrompt&&W.evt?" pg-alt":"")+'" id="pwaManual">'+g.steps.map(function(s){return'<li><span class="pg-ico">'+I[s[0]]+'</span>'+s[1]+'</li>'}).join("")+
        '<li><span class="pg-ico">'+I.logo+'</span>Bosh ekrandagi <b>ASISTA</b> belgisidan oching</li></ol>';
    }
    if(m)body+='<div class="pg-code">Efir kodi: <b>'+m[1].toUpperCase()+'</b><small>Ilovani ochib shu kodni kiriting</small></div>';
    var gate=el('<div id="pwaGate" role="dialog" aria-modal="true" aria-label="Ilovani oʻrnatish"><div class="pg-card"><img class="pg-logo" src="/asista/icon-192.png" alt="" width="72" height="72"><div class="pg-body">'+body+'</div><button class="pg-skip" id="pwaSkip" hidden>Hozircha brauzerda davom etish</button></div>'+
      '<div class="pg-arrow pg-'+arrow+'" aria-hidden="true"><span>'+(arrow[0]==="t"?"↑":"↓")+'</span></div></div>');
    /* qadam matnini bitta boʻlakka yigʻamiz (qalin soʻzlar flex ichida boʻlinib ketmasin) */
    [].forEach.call(gate.querySelectorAll(".pg-steps li"),function(li){var sp=document.createElement("span");[].slice.call(li.childNodes).forEach(function(n){if(!(n.classList&&n.classList.contains("pg-ico")))sp.appendChild(n)});li.appendChild(sp)});
    document.body.appendChild(gate);document.documentElement.classList.add("pwa-gated");
    var ib=document.getElementById("pwaInstall");
    if(ib)ib.onclick=function(){if(!W.evt)return;W.evt.prompt();W.evt.userChoice.then(function(c){W.evt=null;if(c.outcome==="accepted"){ib.hidden=true}else{ib.hidden=true;var mm=document.getElementById("pwaManual");if(mm)mm.classList.remove("pg-alt")}})};
    var cp=document.getElementById("pwaCopy");
    if(cp)cp.onclick=function(){var u=location.href;(navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(function(){cp.textContent="Nusxalandi ✓"},function(){prompt("Havolani nusxalang:",u)})};
    setTimeout(function(){var s=document.getElementById("pwaSkip");if(s)s.hidden=false},android?0:20000);
    /* "brauzerda davom etish" — shu qurilmada qayta soʻralmaydi */
    document.getElementById("pwaSkip").onclick=function(){try{sessionStorage.setItem("asista_skip_install","1");localStorage.setItem("asista_skip_install","1")}catch(_){}gate.remove();document.documentElement.classList.remove("pwa-gated")};
  }
  if(document.body)show();else addEventListener("DOMContentLoaded",show);
})();
