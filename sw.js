// Woarg : garde l'app disponible hors ligne. Les données passent toujours par le script Google.
// Rappels : l'app laisse la liste de ses rappels dans le cache « woarg-data » ; le navigateur réveille ce fichier
// quelques fois par jour (Chrome Android ou Windows, app installée) et il affiche les rappels du jour.
const CACHE = 'woarg-v4';
const DATA = 'woarg-data';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon-32.png', './favicon-16.png',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || /script\.google/.test(req.url)) return; // données : jamais en cache
  // Réseau d'abord pour la page (mises à jour), cache si hors ligne ; cache d'abord pour le reste.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return r; }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return r; })));
});

// ---- Rappels
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number), x = new Date(y, m - 1, d + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const diff = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 864e5); };
const hh = t => { if (!t) return ''; const [h, m] = t.split(':'); return (+h) + ' h' + (m !== '00' ? ' ' + m : ''); };
const money = v => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(v);
async function checkReminders() {
  const c = await caches.open(DATA), r = await c.match('./rappels.json'); if (!r) return;
  const list = await r.json(), t = today(), sr = await c.match('./vus.json'), seen = sr ? await sr.json() : {};
  let changed = false;
  for (const p of list) {
    if (p.date < t || addDays(p.date, -p.remind) > t) continue;
    const k = p.id + '|' + t; if (seen[k]) continue;
    const n = diff(t, p.date), when = n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : 'Dans ' + n + ' jours';
    const body = when + (p.time ? ' à ' + hh(p.time) : '') + (p.amount ? ' · ' + (p.kind === 'rev' ? '+' : '~') + money(p.amount) : '');
    await self.registration.showNotification(p.desc || (p.kind === 'rev' ? 'Revenu prévu' : 'Dépense prévue'), { body, tag: 'woarg-' + p.id, icon: 'icon-192.png', badge: 'favicon-32.png', data: { url: './#jour' } });
    seen[k] = 1; changed = true;
  }
  if (changed) await c.put('./vus.json', new Response(JSON.stringify(seen)));
}
self.addEventListener('periodicsync', e => { if (e.tag === 'woarg-rappels') e.waitUntil(checkReminders()); });
self.addEventListener('message', e => { if (e.data === 'check-reminders') e.waitUntil(checkReminders()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './#jour';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(x => 'focus' in x); if (w) { w.navigate ? w.navigate(url).catch(() => {}) : null; return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
