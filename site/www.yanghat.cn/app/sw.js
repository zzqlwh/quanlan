const CACHE = 'kaiqiao-r6e8168b0563ed';
const ASSETS = ["./","./index.html","./manifest.webmanifest","./assets/calc-drill-DPORfvi9.js","./assets/calc-drill-Gme79m9y.js","./assets/circle-x-D0U1VpzG.js","./assets/classroom-IbTeNwqx.js","./assets/classroom-ZEfbn6L3.css","./assets/index-C0D_vM8B.js","./assets/index-CHL5CRVn.css","./assets/learning-DXloPVwH.js","./assets/print-panels-D2BqEM65.css","./assets/print-panels-D2xw3-Vj.js","./assets/ql-grade-1-Da4fyJR6.json","./assets/ql-grade-2-DVgU3Gno.json","./assets/ql-grade-3-9vNiA7HZ.json","./assets/ql-grade-4-I4RNmqTj.json","./assets/ql-grade-5-Cj8mizfN.json","./assets/ql-grade-6-CoHjTexw.json","./assets/refresh-cw-BbhkWaI4.js","./assets/report-BDWmFR3B.js","./assets/taxonomy-bank-0KjboNtH.css","./assets/taxonomy-bank-BGvCHvoF.js","./assets/topic-practice-C3g22FPV.js"];
const DIGESTS = {"./assets/ql-grade-1-Da4fyJR6.json":"488948e8d323b29317559716decabbd22e60e235c7e74e7a28a5251bab3ff117","./assets/ql-grade-2-DVgU3Gno.json":"de052b2dcf476036345c7af350c72d8e5d1c3384f5b2efe19430e698d9016dba","./assets/ql-grade-3-9vNiA7HZ.json":"da6db682ec811ff54f8659318cf7e390373e5756e8329e9b086fb155053c50a4","./assets/ql-grade-4-I4RNmqTj.json":"fb9b252883683864325cfc631e3853e4f825deed9b1acdf54455b2178074329f","./assets/ql-grade-5-Cj8mizfN.json":"e577507ccd1599112a0a46ac3bdfe77dc821ec603d278636a691f34a02ed4ee2","./assets/ql-grade-6-CoHjTexw.json":"ebb81ca3bcc3a57da3a7bae483f338dc5158dba46d27d1cbe7eecdec7b96e102"};
const READY = './__offline_ready_v2__';
const IS_APP_CACHE = /^kaiqiao-(?:r6)?[a-f0-9]{12}(?:-[A-Za-z0-9_-]+)?$/;
const VERSIONED = /^assets\/[\w-]+-[\w-]{8,}\.(?:js|css|json)$/;

function expectedType(asset) {
  if (asset === './' || asset.endsWith('.html')) return /^text\/html(?:;|$)/i;
  if (asset.endsWith('.js')) return /^(?:application|text)\/(?:javascript|ecmascript)(?:;|$)/i;
  if (asset.endsWith('.css')) return /^text\/css(?:;|$)/i;
  if (asset.endsWith('.json')) return /^application\/json(?:;|$)/i;
  if (asset.endsWith('.webmanifest')) return /^application\/(?:manifest\+json|json)(?:;|$)/i;
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      await cache.addAll(ASSETS.map(asset => new Request(new URL(asset, self.registration.scope), { cache: 'reload' })));
      // A Pages fallback may return HTTP 200 HTML for a missing asset. Do not activate that build.
      for (const asset of ASSETS) {
        const response = await cache.match(asset);
        const type = expectedType(asset);
        if (!response || !response.ok || (type && !type.test(response.headers.get('content-type') || ''))) {
          throw new Error('离线资源未就绪：' + asset);
        }
        const expected = DIGESTS[asset];
        if (expected) {
          const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.arrayBuffer()));
          const actual = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
          if (actual !== expected) throw new Error('离线题库校验失败：' + asset);
        }
      }
      await cache.put(READY, new Response('ok'));
    } catch (error) {
      // This cache is versioned by the worker policy and its hashed assets; never drop an old build.
      await caches.delete(CACHE);
      throw error;
    }
  })());
});
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

async function isComplete(name) {
  const cache = await caches.open(name);
  if (name.startsWith('kaiqiao-r6')) return !!(await cache.match(READY));
  // Existing versions used a single atomic addAll without a readiness marker.
  return !!(await cache.match('./index.html'));
}
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const previous = (await caches.keys()).filter(key => IS_APP_CACHE.test(key) && key !== CACHE);
    const complete = (await Promise.all(previous.map(async name => [name, await isComplete(name)]))).filter(([, ok]) => ok).map(([name]) => name);
    const keep = complete.at(-1);
    await Promise.all(previous.filter(name => name !== keep).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope) || request.headers.has('range')) return;
  const relative = request.url.slice(self.registration.scope.length);
  event.respondWith((async () => {
    const current = await caches.open(CACHE);
    if (request.mode === 'navigate') {
      const hit = await current.match('./') || await current.match('./index.html');
      // A redirect-followed response cannot be returned directly for a navigation.
      return hit ? new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers }) : fetch(request);
    }
    const found = await current.match(request);
    if (found) return found;
    // After a deliberate update, an already-open tab may ask for an older hashed module.
    // Never substitute unversioned data, videos, or a cache from another scope.
    if (VERSIONED.test(relative)) {
      for (const name of (await caches.keys()).reverse()) {
        if (name === CACHE || !IS_APP_CACHE.test(name) || !await isComplete(name)) continue;
        const previous = await caches.open(name);
        const hit = await previous.match(request);
        if (hit) return hit;
      }
    }
    return fetch(request);
  })());
});
