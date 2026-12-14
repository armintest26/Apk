// Service worker للوحة الإدارة بس: عشان المتصفح يعتبر الصفحة تطبيق قابل للتثبيت.
// مفيش أي كاش: كل الطلبات بتروح للشبكة مباشرة عشان البيانات تفضل لحظية.
// طلبات Apps Script (الشيت) من دومين تاني، فمابنتدخلش فيها خالص.
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (event) {
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request));
});
