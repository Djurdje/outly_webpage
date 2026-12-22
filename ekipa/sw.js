/* Service worker ekipa.outly.si: SAMO potisna obvestila. Namenoma NIMA `fetch` in ne predpomni nicesar (stran, koda in API gredo vedno po omrezju),
   zato ne more mesati starih in novih modulov. Vsebino poslje backend (push_web.js): { title, body, task_id, id, unread }. */
"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", ev => ev.waitUntil(self.clients.claim()));

const okna = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

self.addEventListener("push", ev => {
  let d = {};
  try { d = (ev.data && ev.data.json()) || {}; } catch { /* prikazemo splosno obvestilo: Safari ob tihem pushu odvzame dovoljenje */ }
  const naloga = Number.isInteger(d.task_id) ? d.task_id : null;
  ev.waitUntil((async () => {
    await self.registration.showNotification(String(d.title || "Ekipa Outly"), {
      body: String(d.body || "Imaš novo obvestilo."), icon: "/ikone/ikona-192.png", badge: "/ikone/znacka-96.png", lang: "sl",
      tag: Number.isInteger(d.id) ? "obvestilo-" + d.id : "ekipa", data: { naloga }
    });
    if (Number.isInteger(d.unread) && self.navigator.setAppBadge) await self.navigator.setAppBadge(d.unread).catch(() => {});
    for (const o of await okna()) o.postMessage({ tip: "obvestilo" });
  })());
});

/* Klik: odpri nalogo. Pot sestavimo sami iz stevilke, nikoli iz URL-ja v sporocilu. */
self.addEventListener("notificationclick", ev => {
  ev.notification.close();
  const naloga = ev.notification.data && ev.notification.data.naloga;
  const pot = Number.isInteger(naloga) ? "#/naloga/" + naloga : "#/obvestila";
  ev.waitUntil((async () => {
    const [okno] = await okna();
    if (okno) {
      try { await okno.focus(); okno.postMessage({ tip: "odpri", pot }); return; } catch { /* okna ni mogoce prikazati: odpri novo */ }
    }
    await self.clients.openWindow("/" + pot);
  })());
});
