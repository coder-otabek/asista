/* ASISTA service worker: ilova sifatida oʻrnatish va telefon bildirishnomalari (Web Push). Keshlamaydi. */
self.addEventListener("install",e=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",()=>{});
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(_){d={title:"ASISTA",body:e.data?e.data.text():""}}
  e.waitUntil(self.registration.showNotification(d.title||"ASISTA",{body:d.body||"",icon:"/asista/icon-192.png",badge:"/asista/icon-192.png",
    tag:d.tag||"asista",renotify:true,vibrate:[120,60,120],data:{link:d.link||"/asista/"}}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const url=new URL(e.notification.data&&e.notification.data.link||"/asista/",self.location.origin).href;
  e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(ws=>{for(const w of ws){if("focus" in w&&w.url.startsWith(self.location.origin+"/asista")){w.navigate(url).catch(()=>{});return w.focus()}}return self.clients.openWindow(url)}))});
