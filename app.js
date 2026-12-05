/* UP TGT गणित — मॉक टेस्ट वेब-ऐप
 * बिना किसी बाहरी लाइब्रेरी के। प्रश्न data.js (window.MOCK_TESTS) से आते हैं — गणित पहले से KaTeX में रेंडर है।
 * प्रगति इसी ब्राउज़र के localStorage में सेव होती है। टेस्ट स्क्रीन से बाहर जाने पर टाइमर रुक जाता है।
 */
(function () {
  'use strict';

  var TESTS = Array.isArray(window.MOCK_TESTS) ? window.MOCK_TESTS : [];
  var app = document.getElementById('app');
  var L = ['A', 'B', 'C', 'D'];
  var PREF_KEY = 'uptgt.prefs';
  function stateKey(id) { return 'uptgt.mock.' + id + '.state'; }
  function histKey(id) { return 'uptgt.mock.' + id + '.history'; }

  /* ------------------------------------------------------------ सहायक */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function load(k, d) {
    try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; }
  }
  function store(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* निजी मोड या भरा स्टोरेज */ }
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 3600) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
  }
  function fmtShort(sec) {
    return '⏱ ' + (sec < 60 ? sec + ' सेकंड' : Math.floor(sec / 60) + ' मिनट ' + (sec % 60) + ' सेकंड');
  }
  function dateTxt(ts) {
    try {
      return new Date(ts).toLocaleString('hi-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3500);
  }

  /* ---------------------------------------------------- पसंद (थीम/अक्षर) */
  var prefs = Object.assign({ theme: 'auto', font: 17 }, load(PREF_KEY, {}));
  var darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var THEME_ICON = { auto: '◐', dark: '☾', light: '☀' };
  var THEME_LABEL = { auto: 'थीम: अपने-आप', dark: 'थीम: डार्क', light: 'थीम: लाइट' };
  function applyPrefs() {
    var dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && darkMQ && darkMQ.matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.style.setProperty('--fs', prefs.font + 'px');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#10233a' : '#1f4e79');
  }
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', applyPrefs);

  /* ------------------------------------------------------- ऐप की स्थिति */
  var T = null;          // चालू टेस्ट
  var S = null;          // चालू प्रयास
  var view = 'home';
  var ticker = null;
  var ticks = 0;
  var qEnter = 0;        // वर्तमान प्रश्न पर आने का समय
  var sheetOpen = false;
  var reviewFilter = 'all';
  var reviewSec = -1;
  var installEvt = null;

  function newState(t, mode) {
    var n = t.questions.length;
    function arr(v) { var a = []; for (var i = 0; i < n; i++) a.push(v); return a; }
    return {
      v: 1, mode: mode, ans: arr(null), mark: arr(false), seen: arr(false), tsec: arr(0), cur: 0,
      remaining: t.minutes * 60000, elapsed: 0, runningSince: null, paused: false,
      done: false, startedAt: Date.now(), finishedAt: null, timeTaken: 0,
    };
  }
  function validState(t, s) {
    return !!(s && s.v === 1 && Array.isArray(s.ans) && s.ans.length === t.questions.length);
  }
  function findTest(id) {
    for (var i = 0; i < TESTS.length; i++) if (TESTS[i].id === id) return TESTS[i];
    return null;
  }

  /* -------------------------------------------------------------- घड़ी */
  function clockMs() {
    var run = S.runningSince ? Date.now() - S.runningSince : 0;
    return S.mode === 'exam' ? S.remaining - run : S.elapsed + run;
  }
  function settle() {
    if (!S || !S.runningSince) return;
    var now = Date.now();
    var run = now - S.runningSince;
    if (S.mode === 'exam') S.remaining = Math.max(0, S.remaining - run);
    else S.elapsed += run;
    S.runningSince = now;
  }
  function pauseClock() { settle(); if (S) S.runningSince = null; }
  function runClock() { if (S && !S.done && !S.paused) S.runningSince = Date.now(); }

  function leaveQ() {
    if (qEnter && S) S.tsec[S.cur] += Math.round((Date.now() - qEnter) / 1000);
    qEnter = 0;
  }
  function enterQ() {
    if (S && !S.done && !S.paused && view === 'test') { qEnter = Date.now(); S.seen[S.cur] = true; }
  }
  function persist() {
    if (!T || !S) return;
    settle();
    if (qEnter) { leaveQ(); enterQ(); }
    store(stateKey(T.id), Object.assign({}, S, { runningSince: null }));
  }
  function startTicker() { stopTicker(); ticker = setInterval(tick, 1000); tick(); }
  function stopTicker() { if (ticker) clearInterval(ticker); ticker = null; }
  function tick() {
    if (!S || view !== 'test' || S.done) return;
    var ms = clockMs();
    var el = document.getElementById('clock');
    if (el) {
      el.textContent = fmtClock(ms);
      el.classList.toggle('warn', S.mode === 'exam' && ms <= 600000 && ms > 300000);
      el.classList.toggle('danger', S.mode === 'exam' && ms <= 300000);
    }
    if (S.mode === 'exam' && ms <= 0 && !S.paused) { submit(true); return; }
    if (++ticks % 5 === 0) persist();
  }

  /* -------------------------------------------------------------- गणना */
  function kindOf(i) {
    var a = S.ans[i];
    return a === null ? 'u' : a === T.questions[i].a ? 'c' : 'w';
  }
  function answeredIn(from, to) {
    var k = 0;
    for (var i = from; i <= to; i++) if (S.ans[i] !== null) k++;
    return k;
  }
  function stats() {
    var sec = T.sections.map(function (s) { return { name: s.name, n: s.to - s.from + 1, c: 0, w: 0, u: 0 }; });
    var top = T.topics.map(function (name) { return { name: name, n: 0, c: 0, w: 0, u: 0 }; });
    var r = { n: T.questions.length, c: 0, w: 0, u: 0 };
    T.questions.forEach(function (q, i) {
      var k = kindOf(i);
      r[k]++; sec[q.s][k]++; top[q.t][k]++; top[q.t].n++;
    });
    r.score = r.c * T.marks - r.w * T.negative;
    r.max = r.n * T.marks;
    r.sec = sec;
    r.top = top;
    return r;
  }

  /* ------------------------------------------------------------ साझा UI */
  function topbar(title) {
    return '<header class="topbar"><div class="brand">' + esc(title || 'TGT गणित • मॉक टेस्ट') + '</div><div class="tools">'
      + '<button class="ibtn" data-act="font" data-arg="-1" aria-label="अक्षर छोटे करें">A−</button>'
      + '<button class="ibtn" data-act="font" data-arg="1" aria-label="अक्षर बड़े करें">A+</button>'
      + '<button class="ibtn" data-act="theme" aria-label="' + THEME_LABEL[prefs.theme] + '" title="' + THEME_LABEL[prefs.theme] + '">' + THEME_ICON[prefs.theme] + '</button>'
      + '</div></header>';
  }
  var modalOk = null;
  function confirmBox(title, bodyHtml, okLabel, onOk) {
    closeModal();
    modalOk = onOk;
    var m = document.createElement('div');
    m.className = 'overlay';
    m.id = 'modal';
    m.innerHTML = '<div class="mbox" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h3>' + esc(title) + '</h3>' + bodyHtml
      + '<div class="row"><button class="btn ghost" data-m="no">रद्द करें</button><button class="btn primary" data-m="ok">' + esc(okLabel) + '</button></div></div>';
    m.addEventListener('click', function (e) {
      var b = e.target.closest('[data-m]');
      if (b) {
        var f = b.getAttribute('data-m') === 'ok' ? modalOk : null;
        closeModal();
        if (f) f();
      } else if (e.target === m) closeModal();
    });
    document.body.appendChild(m);
    m.querySelector('[data-m="ok"]').focus();
  }
  function closeModal() {
    var m = document.getElementById('modal');
    if (m) m.parentNode.removeChild(m);
    modalOk = null;
  }

  /* ---------------------------------------------------------------- होम */
  function renderHome() {
    view = 'home';
    stopTicker();
    var marks = TESTS[0] ? TESTS[0].marks : 4;
    var cards = TESTS.map(function (t) {
      var saved = load(stateKey(t.id), null);
      var st = validState(t, saved) ? saved : null;
      var hist = load(histKey(t.id), []);
      var n = t.questions.length;
      var secs = t.sections.map(function (x) { return esc(x.name) + ' (' + x.from + '–' + x.to + ')'; }).join(' • ');
      var body;
      if (st && !st.done) {
        var answered = st.ans.filter(function (a) { return a !== null; }).length;
        var timeTxt = st.mode === 'exam' ? 'शेष समय ' + fmtClock(st.remaining) : 'बीता समय ' + fmtClock(st.elapsed);
        body = '<div class="resume"><div class="rtop"><b>अधूरा टेस्ट — ' + (st.mode === 'exam' ? 'परीक्षा मोड' : 'अभ्यास मोड') + '</b><span>' + timeTxt + '</span></div>'
          + '<div class="progress"><i style="width:' + Math.round((answered / n) * 100) + '%"></i></div>'
          + '<div class="muted small">' + answered + ' / ' + n + ' प्रश्नों के उत्तर दिए</div>'
          + '<div class="row"><button class="btn primary" data-act="resume" data-arg="' + t.id + '">जारी रखें ▶</button>'
          + '<button class="btn ghost" data-act="restart" data-arg="' + t.id + '">नए सिरे से शुरू करें</button></div></div>';
      } else {
        body = '<div class="modes" role="radiogroup" aria-label="मोड चुनें">'
          + '<label class="mode"><input type="radio" name="mode-' + t.id + '" value="exam" checked><span><b>परीक्षा मोड</b><small>' + t.minutes + ' मिनट का टाइमर; उत्तर और हल अंत में</small></span></label>'
          + '<label class="mode"><input type="radio" name="mode-' + t.id + '" value="practice"><span><b>अभ्यास मोड</b><small>टाइमर नहीं; हर प्रश्न के बाद तुरंत उत्तर और हल</small></span></label></div>'
          + '<button class="btn primary block" data-act="start" data-arg="' + t.id + '">टेस्ट शुरू करें</button>'
          + (st && st.done ? '<button class="btn ghost block" data-act="showResult" data-arg="' + t.id + '">पिछला परिणाम देखें</button>' : '');
      }
      var histHtml = hist.length ? '<details class="hist"><summary>पिछले प्रयास (' + hist.length + ')</summary><ul>'
        + hist.map(function (h) {
          return '<li><span>' + dateTxt(h.at) + ' • ' + (h.mode === 'exam' ? 'परीक्षा' : 'अभ्यास') + '</span><b>' + h.score + '/' + h.max + '</b>'
            + '<small>सही ' + h.c + ' • गलत ' + h.w + ' • छोड़े ' + h.u + ' • समय ' + fmtClock(h.time) + '</small></li>';
        }).join('') + '</ul></details>' : '';
      return '<section class="card test-card"><h2>' + esc(t.title) + '</h2>'
        + '<ul class="facts"><li><b>' + n + '</b>प्रश्न</li><li><b>' + t.minutes + '</b>मिनट</li><li><b>' + n * t.marks + '</b>अंक</li><li><b>' + (t.negative ? '−' + t.negative : '0') + '</b>ऋणात्मक</li></ul>'
        + '<p class="muted small">' + secs + '</p>' + body + histHtml + '</section>';
    }).join('');

    app.innerHTML = topbar() + '<div class="wrap">'
      + '<section class="hero"><h1>UP TGT गणित <small>(विषय कोड-07)</small></h1><p>उत्तर प्रदेश शिक्षा सेवा चयन आयोग के पाठ्यक्रम पर आधारित पूर्ण-लंबाई मॉक टेस्ट — उत्तर और हल सहित</p></section>'
      + (cards || '<p class="card">कोई टेस्ट नहीं मिला — data.js फ़ाइल इसी फ़ोल्डर में होनी चाहिए।</p>')
      + '<details class="card instr"><summary>निर्देश</summary><ol>'
      + '<li>हर प्रश्न के चार विकल्पों में से केवल एक सही है। सही उत्तर पर ' + marks + ' अंक मिलते हैं, गलत उत्तर पर अंक नहीं कटते — इसलिए कोई प्रश्न न छोड़ें।</li>'
      + '<li>प्रश्न बदलने के लिए “अगला/पिछला” बटन, प्रश्न-सूची (☰) या बाएँ-दाएँ स्वाइप करें। कंप्यूटर पर ← → तथा 1–4 कुंजियाँ भी चलती हैं।</li>'
      + '<li>किसी प्रश्न पर बाद में लौटने के लिए “चिह्नित करें” दबाएँ।</li>'
      + '<li>प्रगति इसी फ़ोन/ब्राउज़र में अपने-आप सेव होती है। टेस्ट स्क्रीन से बाहर जाने पर टाइमर रुक जाता है और लौटने पर वहीं से चलता है।</li>'
      + '<li>परीक्षा मोड में समय समाप्त होते ही टेस्ट अपने-आप सबमिट हो जाता है।</li>'
      + '</ol></details>'
      + (installEvt ? '<button class="btn ghost block" data-act="install">📲 इसे ऐप की तरह फ़ोन में इंस्टॉल करें</button>' : '')
      + '<p class="foot muted small">पाठ्यक्रम: UPESSC, प्रयागराज • परीक्षा का पैटर्न आधिकारिक विज्ञापन से अवश्य मिलाएँ।</p></div>';
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------ टेस्ट */
  function statusClass(i) {
    var a = S.ans[i];
    var c;
    if (a !== null) c = S.mode === 'practice' ? (a === T.questions[i].a ? 'ok' : 'bad') : 'ans';
    else c = S.seen[i] ? 'nans' : 'nv';
    if (S.mark[i]) c += ' mk';
    return c;
  }
  function paletteHtml() {
    var n = T.questions.length;
    var a = 0, v = 0, m = 0;
    for (var i = 0; i < n; i++) {
      if (S.ans[i] !== null) a++; else if (S.seen[i]) v++;
      if (S.mark[i]) m++;
    }
    var html = '<div class="legend"><span><i class="pn ans"></i>' + a + ' उत्तर दिए</span><span><i class="pn nans"></i>' + v + ' छोड़े</span>'
      + '<span><i class="pn mk"></i>' + m + ' चिह्नित</span><span><i class="pn nv"></i>' + (n - a - v) + ' नहीं देखे</span></div>';
    T.sections.forEach(function (s) {
      var g = '';
      for (var j = s.from - 1; j < s.to; j++) {
        g += '<button class="pn ' + statusClass(j) + (j === S.cur ? ' cur' : '') + '" data-act="goto" data-arg="' + j + '" aria-label="प्रश्न ' + (j + 1) + '">' + (j + 1) + '</button>';
      }
      html += '<h4>' + esc(s.name) + ' <small>(' + s.from + '–' + s.to + ')</small></h4><div class="grid">' + g + '</div>';
    });
    return html + '<button class="btn primary block" data-act="submitAsk">टेस्ट सबमिट करें</button>';
  }
  function questionHtml() {
    var i = S.cur;
    var q = T.questions[i];
    var a = S.ans[i];
    var shown = S.mode === 'practice' && a !== null;
    var opts = q.o.map(function (o, k) {
      var c = '';
      if (shown) c = k === q.a ? 'right' : k === a ? 'wrong' : 'dim';
      else if (k === a) c = 'sel';
      return '<button class="opt ' + c + '" data-act="opt" data-arg="' + k + '" role="radio" aria-checked="' + (k === a) + '"' + (shown ? ' aria-disabled="true"' : '') + '>'
        + '<span class="ol">' + L[k] + '</span><span class="ot">' + o + '</span></button>';
    }).join('');
    var extra = '';
    if (S.mode === 'exam' && a !== null) extra = '<button class="link" data-act="clear">✕ उत्तर हटाएँ</button>';
    if (shown) {
      var ok = a === q.a;
      extra = '<div class="exp ' + (ok ? 'ok' : 'bad') + '"><b>' + (ok ? '✓ सही उत्तर!' : '✗ गलत — सही उत्तर (' + L[q.a] + ')') + '</b><div>' + q.e + '</div></div>';
    }
    return '<div class="qhead"><span class="qno">प्रश्न ' + (i + 1) + '<small> / ' + T.questions.length + '</small></span>'
      + '<span class="tag">' + esc(T.topics[q.t]) + '</span>' + (S.mark[i] ? '<span class="star" title="चिह्नित">★</span>' : '') + '</div>'
      + '<div class="qtext">' + q.q + '</div><div class="opts" role="radiogroup" aria-label="विकल्प">' + opts + '</div>' + extra
      + (i === 0 && !S.seen[1] ? '<p class="hint">संकेत: बाएँ/दाएँ स्वाइप करके भी प्रश्न बदल सकते हैं।</p>' : '');
  }
  function pausedHtml() {
    return '<div class="overlay paused"><div class="mbox"><h3>टेस्ट रुका हुआ है</h3>'
      + '<p>' + (S.mode === 'exam' ? 'शेष समय: ' : 'बीता समय: ') + '<b>' + fmtClock(clockMs()) + '</b></p>'
      + '<p class="muted small">प्रश्न छिपा दिए गए हैं। “जारी रखें” दबाने पर टाइमर वहीं से चलेगा।</p>'
      + '<div class="row"><button class="btn primary" data-act="unpause">जारी रखें ▶</button><button class="btn ghost" data-act="home">होम पर जाएँ</button></div></div></div>';
  }
  function renderTest() {
    view = 'test';
    var n = T.questions.length;
    var i = S.cur;
    var last = i === n - 1;
    var curSec = T.questions[i].s;
    var answered = S.ans.filter(function (x) { return x !== null; }).length;
    var secs = T.sections.map(function (s, k) {
      return '<button class="sec' + (k === curSec ? ' on' : '') + '" data-act="section" data-arg="' + k + '">' + esc(s.name)
        + ' <b>' + answeredIn(s.from - 1, s.to - 1) + '/' + (s.to - s.from + 1) + '</b></button>';
    }).join('');
    var pal = paletteHtml();
    app.innerHTML = '<div class="test"><div class="thead"><header class="tbar">'
      + '<button class="ibtn" data-act="pause" aria-label="टेस्ट रोकें" title="रोकें">❚❚</button>'
      + '<div class="ttl">' + esc(T.title) + '<small>' + (S.mode === 'exam' ? 'परीक्षा मोड' : 'अभ्यास मोड') + '</small></div>'
      + '<div id="clock" class="clock" aria-label="' + (S.mode === 'exam' ? 'शेष समय' : 'बीता समय') + '">' + fmtClock(clockMs()) + '</div>'
      + '<button class="ibtn palbtn" data-act="sheet" aria-label="प्रश्न सूची">☰ <span>' + answered + '/' + n + '</span></button>'
      + '</header><nav class="secs">' + secs + '</nav></div>'
      + '<div class="tmain"><div class="qcol"><main class="qwrap" id="qwrap">' + questionHtml() + '</main>'
      + '<footer class="tfoot"><button class="btn ghost" data-act="prev"' + (i === 0 ? ' disabled' : '') + '>◀ पिछला</button>'
      + '<button class="btn ' + (S.mark[i] ? 'mkon' : 'ghost') + '" data-act="mark">' + (S.mark[i] ? '★ चिह्नित' : '☆ चिह्नित करें') + '</button>'
      + '<button class="btn primary" data-act="' + (last ? 'submitAsk' : 'next') + '">' + (last ? 'सबमिट ✓' : 'अगला ▶') + '</button></footer></div>'
      + '<aside class="side"><div class="pal">' + pal + '</div></aside></div>'
      + '<div class="sheet' + (sheetOpen ? ' open' : '') + '" data-act="sheetBg"><div class="panel" role="dialog" aria-label="प्रश्न सूची">'
      + '<div class="phead"><b>प्रश्न सूची</b><button class="ibtn" data-act="sheet" aria-label="बंद करें">✕</button></div><div class="pal">' + pal + '</div></div></div>'
      + (S.paused ? pausedHtml() : '') + '</div>';
    bindSwipe();
  }
  function openTest() {
    sheetOpen = false;
    view = 'test';
    S.paused = false;
    S.seen[S.cur] = true;
    runClock();
    renderTest();
    enterQ();
    startTicker();
    window.scrollTo(0, 0);
  }
  function goQ(i) {
    if (!S || S.paused || i < 0 || i >= T.questions.length) return;
    leaveQ();
    S.cur = i;
    S.seen[i] = true;
    renderTest();
    enterQ();
    persist();
    window.scrollTo(0, 0);
  }
  function submit(auto) {
    if (!S || S.done) return;
    closeModal();
    leaveQ();
    pauseClock();
    S.done = true;
    S.paused = false;
    S.finishedAt = Date.now();
    S.timeTaken = S.mode === 'exam' ? T.minutes * 60000 - S.remaining : S.elapsed;
    var st = stats();
    var hist = load(histKey(T.id), []);
    hist.unshift({ at: S.finishedAt, mode: S.mode, score: st.score, max: st.max, c: st.c, w: st.w, u: st.u, time: S.timeTaken });
    store(histKey(T.id), hist.slice(0, 20));
    persist();
    stopTicker();
    sheetOpen = false;
    renderResult();
    if (auto) toast('समय समाप्त! टेस्ट अपने-आप सबमिट हो गया।');
  }

  /* ------------------------------------------------------------ परिणाम */
  function renderResult() {
    view = 'result';
    stopTicker();
    var st = stats();
    var pct = st.max ? Math.round((st.score / st.max) * 1000) / 10 : 0;
    var att = st.c + st.w;
    var acc = att ? Math.round((st.c / att) * 100) : 0;
    var secRows = st.sec.map(function (s) {
      return '<tr><td>' + esc(s.name) + '</td><td class="c">' + s.c + '</td><td class="w">' + s.w + '</td><td>' + s.u + '</td><td><b>'
        + (s.c * T.marks - s.w * T.negative) + '</b>/' + s.n * T.marks + '</td></tr>';
    }).join('');
    var tops = st.top.filter(function (x) { return x.n; }).map(function (x) {
      return { name: x.name, n: x.n, c: x.c, p: Math.round((x.c / x.n) * 100) };
    }).sort(function (a, b) { return a.p - b.p || b.n - a.n; });
    var topRows = tops.map(function (x) {
      return '<li class="' + (x.p < 50 ? 'weak' : x.p >= 80 ? 'strong' : '') + '"><div class="tl"><span>' + esc(x.name) + '</span><b>' + x.c + '/' + x.n + '</b></div>'
        + '<div class="bar"><i style="width:' + x.p + '%"></i></div></li>';
    }).join('');
    app.innerHTML = topbar(T.title + ' • परिणाम') + '<div class="wrap">'
      + '<section class="card score"><div class="ring" style="--p:' + Math.max(0, pct) + '"><div><b>' + st.score + '</b><small>/ ' + st.max + '</small></div></div>'
      + '<div class="sinfo"><h2>' + pct + '% अंक</h2><p class="muted small">' + (S.mode === 'exam' ? 'परीक्षा मोड' : 'अभ्यास मोड') + ' • ' + dateTxt(S.finishedAt) + '</p>'
      + '<ul class="chips"><li class="c">सही ' + st.c + '</li><li class="w">गलत ' + st.w + '</li><li>छोड़े ' + st.u + '</li><li>सटीकता ' + acc + '%</li><li>समय ' + fmtClock(S.timeTaken) + '</li></ul></div></section>'
      + '<section class="card"><h3>खंड-वार परिणाम</h3><div class="tscroll"><table class="tbl"><tr><th>खंड</th><th>सही</th><th>गलत</th><th>छोड़े</th><th>अंक</th></tr>' + secRows + '</table></div></section>'
      + '<section class="card"><h3>टॉपिक-वार विश्लेषण <small class="muted">(कमज़ोर टॉपिक सबसे ऊपर)</small></h3><ul class="topics">' + topRows + '</ul></section>'
      + '<div class="row stack"><button class="btn primary" data-act="review" data-arg="all">सभी प्रश्नों के उत्तर व हल देखें</button>'
      + '<button class="btn ghost" data-act="review" data-arg="w">केवल गलत प्रश्न देखें</button>'
      + '<button class="btn ghost" data-act="retake">फिर से टेस्ट दें</button><button class="btn ghost" data-act="toHome">होम</button></div></div>';
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------- उत्तर व हल */
  function renderReview() {
    view = 'review';
    var qs = T.questions;
    var counts = { all: qs.length, c: 0, w: 0, u: 0, m: 0 };
    qs.forEach(function (q, i) { counts[kindOf(i)]++; if (S.mark[i]) counts.m++; });
    function pass(i) {
      if (reviewSec >= 0 && qs[i].s !== reviewSec) return false;
      if (reviewFilter === 'all') return true;
      if (reviewFilter === 'm') return S.mark[i];
      return kindOf(i) === reviewFilter;
    }
    var F = [['all', 'सभी'], ['w', 'गलत'], ['u', 'छोड़े'], ['c', 'सही'], ['m', 'चिह्नित']];
    var chips = F.map(function (f) {
      return '<button class="chip' + (reviewFilter === f[0] ? ' on' : '') + '" data-act="review" data-arg="' + f[0] + '">' + f[1] + ' <b>' + counts[f[0]] + '</b></button>';
    }).join('');
    var secChips = '<button class="chip' + (reviewSec < 0 ? ' on' : '') + '" data-act="rsec" data-arg="-1">सभी खंड</button>'
      + T.sections.map(function (s, k) {
        return '<button class="chip' + (reviewSec === k ? ' on' : '') + '" data-act="rsec" data-arg="' + k + '">' + esc(s.name) + '</button>';
      }).join('');
    var cards = '';
    qs.forEach(function (q, i) {
      if (!pass(i)) return;
      var a = S.ans[i];
      var k = kindOf(i);
      var opts = q.o.map(function (o, j) {
        return '<div class="opt ' + (j === q.a ? 'right' : j === a ? 'wrong' : 'dim') + '"><span class="ol">' + L[j] + '</span><span class="ot">' + o + '</span>'
          + (j === a ? '<em>आपका उत्तर</em>' : '') + '</div>';
      }).join('');
      var badge = k === 'c' ? '<span class="badge c">✓ सही</span>' : k === 'w' ? '<span class="badge w">✗ गलत</span>' : '<span class="badge u">छोड़ा</span>';
      cards += '<article class="card rcard ' + k + '"><div class="qhead"><span class="qno">प्रश्न ' + (i + 1) + '</span><span class="tag">' + esc(T.topics[q.t]) + '</span>'
        + badge + (S.mark[i] ? '<span class="star">★</span>' : '') + '<span class="time">' + (S.tsec[i] ? fmtShort(S.tsec[i]) : '') + '</span></div>'
        + '<div class="qtext">' + q.q + '</div><div class="opts">' + opts + '</div><div class="exp"><b>हल:</b> ' + q.e + '</div></article>';
    });
    app.innerHTML = topbar('उत्तर व हल') + '<div class="wrap">'
      + '<div class="row"><button class="btn ghost" data-act="backResult">◀ परिणाम</button></div>'
      + '<div class="chips-row">' + chips + '</div><div class="chips-row">' + secChips + '</div>'
      + (cards || '<p class="card muted">इस श्रेणी में कोई प्रश्न नहीं है।</p>')
      + '<div class="row"><button class="btn ghost" data-act="backResult">◀ परिणाम पर लौटें</button></div></div>';
  }

  function rerender() {
    if (view === 'test' && S) renderTest();
    else if (view === 'result' && S) renderResult();
    else if (view === 'review' && S) renderReview();
    else renderHome();
  }

  /* ------------------------------------------------------------ क्रियाएँ */
  var ACT = {
    theme: function () {
      prefs.theme = { auto: 'dark', dark: 'light', light: 'auto' }[prefs.theme] || 'auto';
      store(PREF_KEY, prefs);
      applyPrefs();
      rerender();
      toast(THEME_LABEL[prefs.theme]);
    },
    font: function (d) {
      prefs.font = Math.min(22, Math.max(14, prefs.font + Number(d)));
      store(PREF_KEY, prefs);
      applyPrefs();
    },
    install: function () {
      if (!installEvt) return;
      installEvt.prompt();
      var done = function () { installEvt = null; rerender(); };
      if (installEvt.userChoice) installEvt.userChoice.then(done, done); else done();
    },
    start: function (id) {
      T = findTest(id);
      if (!T) return;
      var sel = app.querySelector('input[name="mode-' + id + '"]:checked');
      S = newState(T, sel ? sel.value : 'exam');
      persist();
      openTest();
    },
    resume: function (id) {
      T = findTest(id);
      var s = load(stateKey(id), null);
      if (!T || !validState(T, s) || s.done) { renderHome(); return; }
      S = s;
      openTest();
    },
    restart: function (id) {
      confirmBox('नए सिरे से शुरू करें?', '<p>अधूरे टेस्ट के सभी उत्तर मिट जाएँगे।</p>', 'हाँ, मिटाएँ', function () {
        try { localStorage.removeItem(stateKey(id)); } catch (e) { /* अनदेखा */ }
        T = null; S = null;
        renderHome();
      });
    },
    showResult: function (id) {
      T = findTest(id);
      var s = load(stateKey(id), null);
      if (!T || !validState(T, s) || !s.done) { renderHome(); return; }
      S = s;
      renderResult();
    },
    opt: function (k) {
      k = Number(k);
      if (!S || S.paused || S.done || isNaN(k) || k < 0 || k > 3) return;
      if (S.mode === 'practice' && S.ans[S.cur] !== null) return;
      S.ans[S.cur] = k;
      persist();
      renderTest();
      if (S.mode === 'practice') {
        var e = app.querySelector('.exp');
        if (e && e.scrollIntoView) e.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    },
    clear: function () { if (S.mode !== 'exam') return; S.ans[S.cur] = null; persist(); renderTest(); },
    mark: function () { S.mark[S.cur] = !S.mark[S.cur]; persist(); renderTest(); },
    prev: function () { goQ(S.cur - 1); },
    next: function () { goQ(S.cur + 1); },
    goto: function (i) { sheetOpen = false; goQ(Number(i)); },
    section: function (k) { goQ(T.sections[Number(k)].from - 1); },
    sheet: function () { sheetOpen = !sheetOpen; renderTest(); },
    sheetBg: function (arg, el, e) { if (e.target === el) { sheetOpen = false; renderTest(); } },
    pause: function () { leaveQ(); pauseClock(); S.paused = true; persist(); renderTest(); },
    unpause: function () { S.paused = false; runClock(); renderTest(); enterQ(); },
    home: function () { leaveQ(); pauseClock(); S.paused = false; persist(); renderHome(); },
    submitAsk: function () {
      sheetOpen = false;
      var rows = T.sections.map(function (s) {
        var k = answeredIn(s.from - 1, s.to - 1);
        var n = s.to - s.from + 1;
        return '<tr><td>' + esc(s.name) + '</td><td>' + k + '</td><td>' + (n - k) + '</td></tr>';
      }).join('');
      var marked = S.mark.filter(Boolean).length;
      confirmBox('टेस्ट सबमिट करें?',
        '<table class="mini"><tr><th>खंड</th><th>उत्तर दिए</th><th>बाकी</th></tr>' + rows + '</table>'
        + (marked ? '<p class="muted small">' + marked + ' प्रश्न समीक्षा के लिए चिह्नित हैं।</p>' : '')
        + '<p class="muted small">सबमिट करने के बाद उत्तर नहीं बदले जा सकेंगे।</p>',
        'हाँ, सबमिट करें', function () { submit(false); });
      if (view === 'test') renderTest();
    },
    review: function (f) { reviewFilter = f; renderReview(); window.scrollTo(0, 0); },
    rsec: function (k) { reviewSec = Number(k); renderReview(); },
    backResult: function () { renderResult(); },
    retake: function () {
      confirmBox('फिर से टेस्ट दें?', '<p>इस प्रयास के उत्तर मिट जाएँगे (परिणाम “पिछले प्रयास” में सुरक्षित रहेगा)।</p>', 'हाँ, फिर से दें', function () {
        try { localStorage.removeItem(stateKey(T.id)); } catch (e) { /* अनदेखा */ }
        S = null;
        renderHome();
      });
    },
    toHome: function () { renderHome(); },
  };

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    var f = ACT[el.getAttribute('data-act')];
    if (f) f(el.getAttribute('data-arg'), el, e);
  });

  /* ------------------------------------------------- स्वाइप व कीबोर्ड */
  function bindSwipe() {
    var el = document.getElementById('qwrap');
    if (!el) return;
    var x0 = null, y0 = 0, t0 = 0, skip = false;
    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { x0 = null; return; }
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      t0 = Date.now();
      skip = !!e.target.closest('.katex-display, table, .ot');
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 === null || skip || !S || S.paused) { x0 = null; return; }
      var dx = e.changedTouches[0].clientX - x0;
      var dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 60 && Date.now() - t0 < 700) {
        if (dx < 0) ACT.next(); else ACT.prev();
      }
    }, { passive: true });
  }
  document.addEventListener('keydown', function (e) {
    if (view !== 'test' || !S || S.paused || S.done || sheetOpen || document.getElementById('modal')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (k === 'ArrowRight') ACT.next();
    else if (k === 'ArrowLeft') ACT.prev();
    else if (/^[1-4]$/.test(k)) ACT.opt(Number(k) - 1);
    else if (/^[a-dA-D]$/.test(k)) ACT.opt('abcd'.indexOf(k.toLowerCase()));
    else if (k === 'm' || k === 'M') ACT.mark();
    else return;
    e.preventDefault();
  });

  /* ------------------------------------- पृष्ठ छोड़ने पर टाइमर रोकें */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) return;
    if (view === 'test' && S && !S.done && !S.paused) {
      leaveQ();
      pauseClock();
      S.paused = true;
      persist();
      renderTest();
    } else {
      persist();
    }
  });
  window.addEventListener('pagehide', persist);

  /* -------------------------------------------- इंस्टॉल / ऑफ़लाइन */
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installEvt = e;
    if (view === 'home') renderHome();
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* ऑफ़लाइन मोड वैकल्पिक */ }); });
  }

  applyPrefs();
  renderHome();
})();
