/* IPA Garden — Service Worker, served from the web root. */
const PREFIX = "ipa-garden-";
const VERSION = "v1";
const CORE_CACHE = `${PREFIX}core-${VERSION}`;
const IMAGE_CACHE = `${PREFIX}images-${VERSION}`;
const KEEP = new Set([CORE_CACHE, IMAGE_CACHE]);
const SCOPE = new URL(self.registration.scope);
const CORE = ["./", "./index.html", "./css/style.css", "./js/app.js", "./js/config.js", "./js/state.js", "./js/shop.js", "./js/fx.js", "./js/speech.js", "./phonemes.json", "./asset/value.json", "./manifest.webmanifest"];
const relative = url => url.pathname.slice(SCOPE.pathname.length);
const inScope = url => url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname);
const isImage = url => /\.(png|webp|jpe?g|svg|gif|avif|ico)$/i.test(url.pathname);
const isAPI = url => /^api(?:\/|$)/.test(relative(url));
function cacheable(response, kind) {
  if (!response.ok || response.status !== 200 || response.type === "opaque") return false;
  const mime = response.headers.get("content-type") || "";
  if (kind === "image") return /^image\//i.test(mime);
  if (kind === "json") return /json/i.test(mime);
  if (kind === "js") return /javascript|ecmascript/i.test(mime);
  if (kind === "css") return /text\/css/i.test(mime);
  return /text\/html/i.test(mime);
}
function kindFor(url, request) {
  if (isImage(url)) return "image";
  if (/\.json$|\.webmanifest$/i.test(url.pathname)) return "json";
  if (/\.js$/i.test(url.pathname)) return "js";
  if (/\.css$/i.test(url.pathname)) return "css";
  if (request?.mode === "navigate" || relative(url) === "" || /\.html$/i.test(url.pathname)) return "html";
  return null;
}
async function store(cacheName, request, response, kind) {
  if (!cacheable(response, kind)) return;
  try { const cache = await caches.open(cacheName); await cache.put(request, response.clone()); }
  catch (err) { console.warn("[SW] Cache write:", err); }
}
async function find(cacheName, request) {
  try { return await (await caches.open(cacheName)).match(request); }
  catch { return undefined; }
}

// Lưu phần lõi; lỗi một file không làm toàn bộ SW cài đặt thất bại.
self.addEventListener("install", event => {
  event.waitUntil(Promise.allSettled(CORE.map(async path => {
    const url = new URL(path, SCOPE);
    const req = new Request(url.href, { cache: "reload" });
    const response = await fetch(req);
    await store(CORE_CACHE, req, response, kindFor(url, req));
  })));
  // Không skipWaiting: tránh đổi worker giữa một phiên đang học.
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && !KEEP.has(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// HTML, JS, CSS và JSON: ưu tiên phiên bản mạng, cache dự phòng khi offline.
async function networkFirst(request, kind) {
  try {
    const response = await fetch(request, { cache: "no-cache" });
    if (response.status >= 500) {
      const cached = await find(CORE_CACHE, request);
      if (cached) return cached;
    }
    await store(CORE_CACHE, request, response, kind);
    return response;
  } catch (err) {
    const cached = await find(CORE_CACHE, request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const page = await find(CORE_CACHE, new URL("./index.html", SCOPE).href);
      if (page) return page;
    }
    throw err;
  }
}

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  // Không can thiệp vào POST, Azure API, audio blob hay request bên ngoài.
  if (req.method !== "GET" || !inScope(url) || isAPI(url) || req.headers.has("range")) return;
  const kind = kindFor(url, req);
  if (!kind) return;
  if (kind === "image") {
    // Stale-while-revalidate: hiện ảnh cũ ngay; kiểm tra ảnh mới ngầm.
    const cached = find(IMAGE_CACHE, req);
    const network = fetch(req, { cache: "no-cache" }).then(async response => {
      await store(IMAGE_CACHE, req, response, "image");
      return response;
    });
    event.waitUntil(network.catch(() => {}));
    event.respondWith(cached.then(hit => hit || network));
  } else {
    event.respondWith(networkFirst(req, kind));
  }
});

// Tải bổ sung các ảnh đã xuất hiện trước khi SW kiểm soát trang.
self.addEventListener("message", event => {
  if (event.data?.type !== "WARM_IMAGES" || !Array.isArray(event.data.urls)) return;
  const urls = [...new Set(event.data.urls)].slice(0, 500);
  event.waitUntil((async () => {
    let next = 0;
    async function worker() {
      while (next < urls.length) {
        try {
          const url = new URL(urls[next++], SCOPE);
          if (!inScope(url) || isAPI(url) || !isImage(url)) continue;
          if (await find(IMAGE_CACHE, url.href)) continue;
          const response = await fetch(url.href);
          await store(IMAGE_CACHE, url.href, response, "image");
        } catch {}
      }
    }
    await Promise.all(Array.from({ length: Math.min(5, urls.length) }, worker));
  })());
});
