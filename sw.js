// IPA Garden: worker gỡ bản cũ. Không đăng ký lại, không có fetch handler.
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.allSettled(keys
        .filter(key => key.startsWith("ipa-garden-"))
        .map(key => caches.delete(key)));
    } finally {
      await self.registration.unregister();
    }
  })());
});
