/* स्वतः निर्मित (build_mock.js) — ऑफ़लाइन उपयोग के लिए सभी फ़ाइलें कैश करता है */
const CACHE = 'uptgt-mock-96abe7a5eb';
const FILES = [
 "./",
 "./index.html",
 "./app.css",
 "./app.js",
 "./data.js",
 "./manifest.webmanifest",
 "./icon.svg",
 "./icon-192.png",
 "./icon-512.png",
 "./icon-maskable.png",
 "./katex/katex.min.css",
 "./katex/fonts/KaTeX_AMS-Regular.woff2",
 "./katex/fonts/KaTeX_Caligraphic-Bold.woff2",
 "./katex/fonts/KaTeX_Caligraphic-Regular.woff2",
 "./katex/fonts/KaTeX_Fraktur-Bold.woff2",
 "./katex/fonts/KaTeX_Fraktur-Regular.woff2",
 "./katex/fonts/KaTeX_Main-Bold.woff2",
 "./katex/fonts/KaTeX_Main-BoldItalic.woff2",
 "./katex/fonts/KaTeX_Main-Italic.woff2",
 "./katex/fonts/KaTeX_Main-Regular.woff2",
 "./katex/fonts/KaTeX_Math-BoldItalic.woff2",
 "./katex/fonts/KaTeX_Math-Italic.woff2",
 "./katex/fonts/KaTeX_SansSerif-Bold.woff2",
 "./katex/fonts/KaTeX_SansSerif-Italic.woff2",
 "./katex/fonts/KaTeX_SansSerif-Regular.woff2",
 "./katex/fonts/KaTeX_Script-Regular.woff2",
 "./katex/fonts/KaTeX_Size1-Regular.woff2",
 "./katex/fonts/KaTeX_Size2-Regular.woff2",
 "./katex/fonts/KaTeX_Size3-Regular.woff2",
 "./katex/fonts/KaTeX_Size4-Regular.woff2",
 "./katex/fonts/KaTeX_Typewriter-Regular.woff2"
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('uptgt-mock-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
