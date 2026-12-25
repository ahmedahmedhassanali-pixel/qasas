(function () {
  'use strict';

  var D = window.QASAS;
  var FAV_KEY = 'qasas.favs.v1';
  var view = document.getElementById('view');
  var topbar = document.getElementById('topbar');
  var tbTitle = document.getElementById('tb-title');
  var btnBack = document.getElementById('btn-back');
  var btnSearch = document.getElementById('btn-search');
  var btnFav = document.getElementById('btn-fav');
  var audiobar = document.getElementById('audiobar');
  var abPlay = document.getElementById('ab-play');
  var abLabel = document.getElementById('ab-label');
  var abPrev = document.getElementById('ab-prev');
  var abNext = document.getElementById('ab-next');

  var favs = [];
  try { favs = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) { favs = []; }
  if (!Array.isArray(favs)) favs = [];

  var audio = { chapterId: null, prophetId: null, playing: false, utter: null };

  var ORN = '<svg class="orn" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width=".9" stroke-linejoin="round">' +
    '<rect x="27.5" y="27.5" width="45" height="45" rx="1.5"/>' +
    '<rect x="27.5" y="27.5" width="45" height="45" rx="1.5" transform="rotate(45 50 50)"/>' +
    '<circle cx="50" cy="50" r="15.5" stroke-dasharray="1.3 3.2"/>' +
    '<circle cx="50" cy="50" r="34" opacity=".5"/>' +
    '</svg>';

  var STAR = '<svg viewBox="0 0 24 24" width="20" height="20" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.8l5.9-.9z"/></svg>';

  /* ---------------- quran state ---------------- */
  var quran = { loaded: false, tafsirKind: 'muyassar', surah: null, tafOpen: {}, ibn: {} };
  try { var tk = localStorage.getItem('qasas.tafsir'); if (tk) quran.tafsirKind = tk; } catch (e) {}

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var el = document.createElement('script');
      el.src = src;
      el.onload = function () { res(); };
      el.onerror = function () { rej(new Error('load ' + src)); };
      document.head.appendChild(el);
    });
  }

  function ensureQuran() {
    if (window.QURAN_DATA) { quran.loaded = true; return Promise.resolve(); }
    return loadScript('quran.js').then(function () { quran.loaded = true; });
  }

  function ensureMuyassar() {
    if (window.TAFSIR_MUYASSAR) return Promise.resolve();
    return loadScript('tafsir-muyassar.js');
  }

  function surahName(n) { return window.QURAN_DATA ? window.QURAN_DATA.names[n - 1] : ''; }
  function surahCount(n) { return window.QURAN_DATA ? window.QURAN_DATA.ayahs[n - 1].length - 1 : 0; }
  function surahType(n) { return window.QURAN_DATA && window.QURAN_DATA.types[n - 1] ? 'مكية' : 'مدنية'; }

  function tafsirFor(n, a) {
    if (quran.tafsirKind === 'ibnkathir') {
      var arr = quran.ibn[n];
      return arr ? (arr[a - 1] || '') : null;
    }
    var t = window.TAFSIR_MUYASSAR;
    return t && t[n] ? (t[n][a] || '') : '';
  }

  function loadIbnKathir(n) {
    var url = 'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-tafsir-ibn-kathir/' + n + '.json';
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (d) {
        quran.ibn[n] = d.map(function (x) { return (x && x.text) || ''; });
        return quran.ibn[n];
      });
  }

  function ar(n) {
    return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; });
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function norm(s) {
    return String(s)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g, '')
      .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648')
      .replace(/\u0626/g, '\u064A')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function prophet(id) {
    for (var i = 0; i < D.prophets.length; i++) if (D.prophets[i].id === id) return D.prophets[i];
    return null;
  }

  function findChapter(pid, cid) {
    var p = prophet(pid);
    if (!p) return null;
    for (var i = 0; i < p.chapters.length; i++) if (p.chapters[i].id === cid) return p.chapters[i];
    return null;
  }

  function chapterIndex(pid, cid) {
    var p = prophet(pid);
    if (!p) return -1;
    for (var i = 0; i < p.chapters.length; i++) if (p.chapters[i].id === cid) return i;
    return -1;
  }

  function favHas(id) { return favs.indexOf(id) !== -1; }
  function favToggle(id) {
    var i = favs.indexOf(id);
    if (i === -1) favs.push(id); else favs.splice(i, 1);
    try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch (e) {}
  }

  /* ---------------- audio ---------------- */
  var synth = window.speechSynthesis;

  function speechText(ch) {
    var t = ch.verses.map(function (v) { return v.t; }).join(' . ') + ' . ' + ch.body;
    return t
      .replace(/[\u06D6-\u06ED\u08D3-\u08FF\u0670\u06E5\u06E6]/g, '')
      .replace(/\u0671/g, '\u0627')
      .replace(/\u0640/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function pickVoice() {
    if (!synth) return null;
    var vs = synth.getVoices() || [];
    for (var i = 0; i < vs.length; i++) {
      var l = (vs[i].lang || '').toLowerCase();
      if (l.indexOf('ar') === 0) return vs[i];
    }
    return null;
  }

  function nativeSpeak(text, done) {
    try {
      if (!(window.AndroidTTS && window.AndroidTTS.ready && window.AndroidTTS.ready())) return false;
      window.__onTtsEnd = function () { window.__onTtsEnd = null; done(); };
      window.AndroidTTS.speak(text);
      return true;
    } catch (e) { return false; }
  }

  function stopAudio() {
    try { if (window.AndroidTTS && window.AndroidTTS.stop) window.AndroidTTS.stop(); } catch (e) {}
    if (synth) { try { synth.cancel(); } catch (e) {} }
    audio.playing = false;
    audio.utter = null;
    audio.mode = null;
    renderAudioState();
  }

  function playChapter(pid, cid) {
    if (!synth) return;
    var ch = findChapter(pid, cid);
    if (!ch) return;
    try { synth.cancel(); } catch (e) {}
    audio.prophetId = pid;
    audio.chapterId = cid;
    var u = new SpeechSynthesisUtterance(speechText(ch));
    var v = pickVoice();
    if (v) u.voice = v;
    u.lang = v ? v.lang : 'ar-SA';
    u.rate = 0.95;
    u.pitch = 1;
    var afterEnd = function () {
      var p = prophet(audio.prophetId);
      var idx = chapterIndex(audio.prophetId, audio.chapterId);
      audio.utter = null;
      audio.playing = false;
      renderAudioState();
      if (p && idx > -1 && idx < p.chapters.length - 1) {
        var next = p.chapters[idx + 1];
        gotoChapter(p.id, next.id, false);
        playChapter(p.id, next.id);
      }
    };
    if (nativeSpeak(speechText(ch), afterEnd)) {
      audio.prophetId = pid; audio.chapterId = cid; audio.playing = true; audio.mode = 'prophet';
      renderAudioState();
      return;
    }
    u.onend = function () {
      if (audio.utter !== u) return;
      afterEnd();
    };
    u.onerror = function () {
      if (audio.utter !== u) return;
      audio.utter = null;
      audio.playing = false;
      renderAudioState();
    };
    audio.utter = u;
    audio.playing = true;
    synth.speak(u);
    renderAudioState();
  }

  function playSurah(n) {
    if (!synth || !window.QURAN_DATA) return;
    var ayahs = window.QURAN_DATA.ayahs[n - 1];
    var text = ayahs.slice(1).map(function (t) { return t; }).join(' . ');
    text = text.replace(/[\u06D6-\u06ED\u08D3-\u08FF\u0670\u06E5\u06E6]/g, '')
      .replace(/\u0671/g, '\u0627').replace(/\u0640/g, '').replace(/\s+/g, ' ').trim();
    try { synth.cancel(); } catch (e) {}
    var done = function () { audio.utter = null; audio.playing = false; renderAudioState(); };
    if (nativeSpeak(text, done)) {
      audio.playing = true; audio.mode = 'surah'; audio.surah = n;
      renderAudioState();
      return;
    }
    var u = new SpeechSynthesisUtterance(text);
    var v = pickVoice();
    if (v) u.voice = v;
    u.lang = v ? v.lang : 'ar-SA';
    u.rate = 0.95;
    u.onend = function () { if (audio.utter !== u) return; audio.utter = null; audio.playing = false; renderAudioState(); };
    u.onerror = function () { if (audio.utter !== u) return; audio.utter = null; audio.playing = false; renderAudioState(); };
    audio.utter = u; audio.playing = true; audio.mode = 'surah'; audio.surah = n;
    synth.speak(u);
    renderAudioState();
  }

  function renderAudioState() {
    if (!audiobar) return;
    if (current.view === 'surah') {
      audiobar.hidden = false;
      abLabel.textContent = 'سورة ' + surahName(current.surah);
      var sp = audio.playing && audio.mode === 'surah' && audio.surah === current.surah;
      abPlay.querySelector('.i-play').hidden = sp;
      abPlay.querySelector('.i-pause').hidden = !sp;
      abPlay.setAttribute('aria-label', sp ? 'إيقاف' : 'تشغيل');
      abPrev.disabled = true;
      abNext.disabled = true;
      return;
    }
    var onProphet = current.pid && current.view === 'prophet';
    audiobar.hidden = !onProphet;
    if (!onProphet) return;
    var p = prophet(current.pid);
    var cid = audio.chapterId && chapterIndex(current.pid, audio.chapterId) > -1 ? audio.chapterId : (p && p.chapters[0] ? p.chapters[0].id : null);
    var ch = cid ? findChapter(current.pid, cid) : null;
    abLabel.textContent = ch ? ch.title : 'تشغيل الصوت';
    var isPlaying = audio.playing && audio.chapterId === cid;
    abPlay.querySelector('.i-play').hidden = isPlaying;
    abPlay.querySelector('.i-pause').hidden = !isPlaying;
    abPlay.setAttribute('aria-label', isPlaying ? 'إيقاف' : 'تشغيل');
    var idx = cid ? chapterIndex(current.pid, cid) : -1;
    abPrev.disabled = !(idx > 0);
    abNext.disabled = !(p && idx > -1 && idx < p.chapters.length - 1);
  }

  abPlay.addEventListener('click', function () {
    if (current.view === 'surah') {
      if (audio.playing && audio.mode === 'surah' && audio.surah === current.surah) { stopAudio(); return; }
      playSurah(current.surah);
      return;
    }
    if (!current.pid) return;
    var p = prophet(current.pid);
    var cid = audio.chapterId && chapterIndex(current.pid, audio.chapterId) > -1 ? audio.chapterId : (p.chapters[0] && p.chapters[0].id);
    if (audio.playing && audio.chapterId === cid) { stopAudio(); return; }
    playChapter(current.pid, cid);
  });

  abPrev.addEventListener('click', function () {
    if (!current.pid) return;
    var idx = chapterIndex(current.pid, audio.chapterId);
    if (idx > 0) {
      var ch = prophet(current.pid).chapters[idx - 1];
      audio.chapterId = ch.id;
      if (audio.playing) playChapter(current.pid, ch.id); else renderAudioState();
      gotoChapter(current.pid, ch.id, true);
    }
  });

  abNext.addEventListener('click', function () {
    if (!current.pid) return;
    var p = prophet(current.pid);
    var idx = chapterIndex(current.pid, audio.chapterId);
    if (idx > -1 && idx < p.chapters.length - 1) {
      var ch = p.chapters[idx + 1];
      audio.chapterId = ch.id;
      if (audio.playing) playChapter(current.pid, ch.id); else renderAudioState();
      gotoChapter(current.pid, ch.id, true);
    }
  });

  /* ---------------- views ---------------- */
  var current = { view: 'home', pid: null, cid: null };

  function setBar(opts) {
    tbTitle.textContent = opts.title;
    tbTitle.classList.toggle('small', !!opts.small);
    btnBack.hidden = !opts.back;
    var inQuran = opts.view === 'quran' || opts.view === 'surah';
    btnSearch.hidden = opts.view === 'search' || inQuran;
    var bi = document.getElementById('btn-info');
    if (bi) bi.hidden = opts.view !== 'home';
    btnFav.hidden = opts.view === 'favs' || inQuran;
  }

  function renderHome() {
    var h = '<div class="home">' +
      '<button class="qcard" data-act="open-quran">' +
        '<span class="qi"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v16h5.5A2.5 2.5 0 0 1 20 21.5z"/></svg></span>' +
        '<span class="qt">القرآن الكريم<span class="qs">١١٤ سورة · مع التفسير</span></span>' +
        '<span class="qc"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></span>' +
      '</button>' +
      '<div class="grid">';
    D.prophets.forEach(function (p) {
      var len = p.name.replace(/\s/g, '').length;
      var cls = len >= 7 ? ' len7' : (len === 6 ? ' len6' : '');
      h += '<button class="medallion" data-act="open-prophet" data-pid="' + p.id + '" aria-label="' + esc(p.name) + '">' +
        '<span class="disc">' + ORN + '<span class="pname' + cls + '">' + esc(p.name) + '</span></span>' +
        '</button>';
    });
    h += '</div></div>';
    view.innerHTML = h;
  }

  function chapterHTML(p, ch, idx) {
    var vh = ch.verses.map(function (v) {
      return '<span class="ayah">' + esc(v.t) + '<span class="num">' + ar(v.n) + '</span></span>';
    }).join('');
    return '<section class="chapter" id="ch-' + ch.id + '" data-cid="' + ch.id + '">' +
      '<div class="ch-head">' +
        '<span class="ch-num">' + ar(idx + 1) + '</span>' +
        '<h2 class="ch-title">' + esc(ch.title) + '</h2>' +
        '<button class="ch-star' + (favHas(ch.id) ? ' on' : '') + '" data-act="fav" data-cid="' + ch.id + '" aria-label="مفضلة">' + STAR + '</button>' +
      '</div>' +
      '<div class="vblock">' + vh + '</div>' +
      '<div class="src"><span>سورة ' + esc(ch.surah) + '</span><span class="dot"></span><span>' + esc(ch.range) + '</span></div>' +
      '<p class="body">' + esc(ch.body) + '</p>' +
      '</section>';
  }

  function renderProphet(pid, cid) {
    var p = prophet(pid);
    if (!p) { location.hash = '#/'; return; }
    var h = '<div class="ppage"><div class="chips">';
    p.chapters.forEach(function (ch, i) {
      h += '<button class="chip' + (ch.id === cid ? ' active' : '') + '" data-act="jump" data-cid="' + ch.id + '">' + esc(ch.title) + '</button>';
    });
    h += '</div>';
    if (p.hadith && p.hadith.length) {
      p.hadith.forEach(function (hd) {
        h += '<div class="hadith"><div class="h-label">حديث</div>' +
          '<p class="h-text">' + esc(hd.t) + '</p>' +
          '<div class="h-src">' + esc(hd.src) + '</div></div>';
      });
    }
    p.chapters.forEach(function (ch, i) { h += chapterHTML(p, ch, i); });
    h += '</div>';
    view.innerHTML = h;
    if (!audio.chapterId || chapterIndex(pid, audio.chapterId) === -1) {
      audio.prophetId = pid;
      audio.chapterId = cid || p.chapters[0].id;
    }
    renderAudioState();
    if (cid) {
      var activeChip = document.querySelector('.chip.active');
      if (activeChip) { try { activeChip.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {} }
      var target = document.getElementById('ch-' + cid);
      if (target) {
        var top = target.getBoundingClientRect().top + window.pageYOffset - 66;
        window.scrollTo({ top: top, behavior: 'auto' });
      }
    } else {
      window.scrollTo(0, 0);
    }
  }

  function renderSearch(q) {
    var query = norm(q || '');
    var h = '<div class="search-wrap"><div class="search-box">' +
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>' +
      '<input id="q" type="search" inputmode="search" autocomplete="off" placeholder="ابحث في القصص والآيات" value="' + esc(q || '') + '">' +
      '</div></div><div class="results" id="results"></div>';
    view.innerHTML = h;
    var input = document.getElementById('q');
    input.addEventListener('input', function () { paintResults(input.value); });
    input.addEventListener('search', function () { paintResults(input.value); });
    paintResults(q || '');
    if (!q) input.focus();
  }

  function paintResults(q) {
    var box = document.getElementById('results');
    if (!box) return;
    var query = norm(q);
    if (query.length < 2) { box.innerHTML = ''; return; }
    var chapters = [], verses = [];
    D.prophets.forEach(function (p) {
      p.chapters.forEach(function (ch) {
        var hay = norm(ch.title + ' ' + p.name + ' ' + ch.surah + ' ' + ch.body);
        if (hay.indexOf(query) !== -1) chapters.push({ p: p, ch: ch });
        ch.verses.forEach(function (v) {
          if (norm(v.t).indexOf(query) !== -1) verses.push({ p: p, ch: ch, v: v });
        });
      });
    });
    var h = '';
    if (chapters.length) {
      h += '<div class="rgroup">الفصول</div>';
      chapters.forEach(function (r) {
        h += '<button class="rrow" data-act="open-chapter" data-pid="' + r.p.id + '" data-cid="' + r.ch.id + '">' +
          '<div class="rt">' + esc(r.ch.title) + ' · ' + esc(r.p.name) + '</div>' +
          '<div class="rs">' + esc(r.ch.body.slice(0, 110)) + '…</div></button>';
      });
    }
    if (verses.length) {
      h += '<div class="rgroup">الآيات</div>';
      verses.slice(0, 40).forEach(function (r) {
        h += '<button class="rrow" data-act="open-chapter" data-pid="' + r.p.id + '" data-cid="' + r.ch.id + '">' +
          '<div class="rt">سورة ' + esc(r.ch.surah) + ' · ' + ar(r.v.n) + ' · ' + esc(r.ch.title) + '</div>' +
          '<div class="rs q">' + esc(r.v.t) + '</div></button>';
      });
    }
    if (!h) h = '<div class="empty">مفيش نتائج</div>';
    box.innerHTML = h;
  }

  function renderQuranList() {
    view.innerHTML = '<div class="qsearch"><div class="search-box">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>' +
      '<input id="sq" type="search" autocomplete="off" placeholder="ابحث عن سورة" value=""></div></div>' +
      '<div class="seg">' +
        '<button data-act="taf-kind" data-kind="muyassar" class="' + (quran.tafsirKind === 'muyassar' ? 'on' : '') + '">التفسير الميسر</button>' +
        '<button data-act="taf-kind" data-kind="ibnkathir" class="' + (quran.tafsirKind === 'ibnkathir' ? 'on' : '') + '">ابن كثير</button>' +
      '</div>' +
      '<div class="slist" id="slist"></div>';
    var input = document.getElementById('sq');
    input.addEventListener('input', function () { paintSurahs(input.value); });
    ensureQuran().then(function () { paintSurahs(''); });
  }

  function paintSurahs(q) {
    var box = document.getElementById('slist');
    if (!box || !window.QURAN_DATA) return;
    var query = norm(q || '');
    var h = '';
    for (var n = 1; n <= 114; n++) {
      var name = surahName(n);
      if (query && norm(name).indexOf(query) === -1 && String(n) !== query) continue;
      h += '<button class="srow" data-act="open-surah" data-n="' + n + '">' +
        '<span class="sn">' + ar(n) + '</span>' +
        '<span class="sm"><span class="st">' + esc(name) + '</span>' +
        '<span class="ss">' + surahType(n) + ' · ' + ar(surahCount(n)) + ' آية</span></span>' +
        '<span class="sa"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></span>' +
        '</button>';
    }
    box.innerHTML = h || '<div class="empty">مفيش سورة بالاسم ده</div>';
  }

  function renderSurah(n) {
    view.innerHTML = '<div class="empty">بيحمّل…</div>';
    var pre = ensureQuran();
    if (quran.tafsirKind === 'muyassar') pre = pre.then(ensureMuyassar);
    pre.then(function () {
      if (quran.tafsirKind === 'ibnkathir' && !quran.ibn[n]) {
        paintSurah(n);
        return;
      }
      paintSurah(n);
    }).catch(function () {
      view.innerHTML = '<div class="empty">محتاج نت أول مرة</div>';
    });
  }

  function paintSurah(n) {
    if (!window.QURAN_DATA) return;
    tbTitle.textContent = 'سورة ' + surahName(n);
    var ayahs = window.QURAN_DATA.ayahs[n - 1];
    var h = '<div class="surah-page">';
    if (n !== 1 && n !== 9) h += '<div class="basmala">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>';
    for (var a = 1; a < ayahs.length; a++) {
      var taf = tafsirFor(n, a);
      var open = quran.tafOpen[n + ':' + a] !== false;
      h += '<div class="ayahq" id="ay-' + n + '-' + a + '">' +
        '<span class="at">' + esc(ayahs[a]) + '<span class="num">' + ar(a) + '</span></span>';
      if (taf === null) {
        h += '<div class="tafstate">تفسير ابن كثير للسورة دي محتاج تحميل مرة واحدة.</div>' +
             '<button class="dlbtn" data-act="dl-ibn" data-n="' + n + '">تحميل تفسير السورة</button>';
      } else if (taf) {
        if (open) {
          h += '<div class="taf">' + esc(taf) + '</div>' +
               '<button class="tafbtn" data-act="taf-toggle" data-n="' + n + '" data-a="' + a + '">إخفاء التفسير</button>';
        } else {
          h += '<button class="tafbtn" data-act="taf-toggle" data-n="' + n + '" data-a="' + a + '">إظهار التفسير</button>';
        }
      }
      h += '</div>';
    }
    h += '</div>';
    view.innerHTML = h;
    window.scrollTo(0, 0);
    renderAudioState();
  }

  function renderAbout() {
    var h = '<div class="about">' +
      '<div class="ab-title">قصص الأنبياء</div>' +
      '<div class="ab-ver">الإصدار ١.٢</div>' +
      '<div class="ab-block"><div class="ab-h">نص القرآن</div>' +
        '<p>الرسم العثماني من <b>Tanzil Quran Text</b> — حقوق ٢٠٠٧–٢٠٢١ مشروع تنزيل، رخصة المشاع الإبداعي النسب ٣.٠ (CC BY 3.0). النص منقول كما هو بدون تعديل.</p>' +
        '<a class="ab-link" href="https://tanzil.net" target="_blank" rel="noopener">tanzil.net</a></div>' +
      '<div class="ab-block"><div class="ab-h">التفسير</div>' +
        '<p>التفسير الميسر وتفسير ابن كثير من موارد <b>Quran.com / Quranic Universal Library</b>. تفسير ابن كثير نص كلاسيكي لابن كثير (ت ٧٧٤هـ).</p>' +
        '<a class="ab-link" href="https://quran.com" target="_blank" rel="noopener">quran.com</a></div>' +
      '<div class="ab-block"><div class="ab-h">الأحاديث</div>' +
        '<p>من صحيح البخاري، وكل حديث مذكور معه رقمه في الصحيح.</p></div>' +
      '<div class="ab-block"><div class="ab-h">الصوت</div>' +
        '<p>الصوت بصوت الجهاز نفسه (تحويل نص إلى كلام). الأبلكيشن مافيهوش ملفات تلاوة مسجّلة.</p></div>' +
      '<div class="ab-block"><div class="ab-h">الخطوط</div>' +
        '<p>Cairo و Amiri و Scheherazade New — رخصة الخطوط المفتوحة (SIL OFL).</p></div>' +
      '</div>';
    view.innerHTML = h;
  }

  function renderFavs() {
    var items = [];
    favs.forEach(function (cid) {
      D.prophets.forEach(function (p) {
        p.chapters.forEach(function (ch) { if (ch.id === cid) items.push({ p: p, ch: ch }); });
      });
    });
    var h = '<div class="fav-list">';
    if (!items.length) {
      h += '<div class="empty">مفيش فصول في المفضلة</div>';
    } else {
      items.forEach(function (r) {
        h += '<div class="fav-item">' +
          '<button class="fi-main" data-act="open-chapter" data-pid="' + r.p.id + '" data-cid="' + r.ch.id + '" style="background:none;text-align:right;padding:0">' +
            '<div class="fi-t">' + esc(r.ch.title) + '</div>' +
            '<div class="fi-p">' + esc(r.p.name) + ' · سورة ' + esc(r.ch.surah) + '</div>' +
          '</button>' +
          '<button class="ch-star on fi-star" data-act="fav" data-cid="' + r.ch.id + '" aria-label="إزالة">' + STAR + '</button>' +
          '</div>';
      });
    }
    h += '</div>';
    view.innerHTML = h;
  }

  /* ---------------- routing ---------------- */
  function gotoChapter(pid, cid, keepPlaying) {
    location.hash = '#/p/' + pid + '/' + cid;
    if (!keepPlaying) { /* keep audio as is */ }
  }

  function route() {
    var hash = location.hash || '#/';
    var parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    var prevPid = current.pid;
    if (parts[0] === 'p' && parts[1]) {
      current = { view: 'prophet', pid: parts[1], cid: parts[2] || null };
      var p = prophet(current.pid);
      setBar({ title: p ? p.name : 'قصص الأنبياء', back: true, small: true, view: 'prophet' });
      if (prevPid !== current.pid) { audio.chapterId = null; audio.playing = false; if (synth) { try { synth.cancel(); } catch (e) {} } audio.utter = null; }
      renderProphet(current.pid, current.cid);
    } else if (parts[0] === 'search') {
      current = { view: 'search', pid: null, cid: null };
      setBar({ title: 'بحث', back: true, small: true, view: 'search' });
      stopAudio();
      var q = parts[1] ? decodeURIComponent(parts[1]) : '';
      renderSearch(q);
    } else if (parts[0] === 'quran') {
      if (parts[1]) {
        current = { view: 'surah', pid: null, cid: null, surah: parseInt(parts[1], 10) };
        setBar({ title: 'سورة ' + (window.QURAN_DATA ? surahName(current.surah) : ''), back: true, small: true, view: 'surah' });
        stopAudio();
        renderSurah(current.surah);
      } else {
        current = { view: 'quran', pid: null, cid: null };
        setBar({ title: 'القرآن الكريم', back: true, small: true, view: 'quran' });
        stopAudio();
        renderQuranList();
      }
    } else if (parts[0] === 'about') {
      current = { view: 'about', pid: null, cid: null };
      setBar({ title: 'عن الأبلكيشن', back: true, small: true, view: 'about' });
      stopAudio();
      renderAbout();
    } else if (parts[0] === 'favs') {
      current = { view: 'favs', pid: null, cid: null };
      setBar({ title: 'المفضلة', back: true, small: true, view: 'favs' });
      stopAudio();
      renderFavs();
    } else {
      current = { view: 'home', pid: null, cid: null };
      setBar({ title: 'قصص الأنبياء', back: false, small: false, view: 'home' });
      stopAudio();
      renderHome();
    }
  }

  view.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'open-prophet') {
      location.hash = '#/p/' + btn.getAttribute('data-pid');
    } else if (act === 'open-chapter') {
      location.hash = '#/p/' + btn.getAttribute('data-pid') + '/' + btn.getAttribute('data-cid');
    } else if (act === 'jump') {
      var cid = btn.getAttribute('data-cid');
      var p = prophet(current.pid);
      var ch = findChapter(current.pid, cid);
      if (ch) { audio.chapterId = cid; renderAudioState(); }
      document.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('active', c.getAttribute('data-cid') === cid); });
      var el = document.getElementById('ch-' + cid);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.pageYOffset - 66, behavior: 'smooth' });
    } else if (act === 'open-quran') {
      location.hash = '#/quran';
    } else if (act === 'open-surah') {
      location.hash = '#/quran/' + btn.getAttribute('data-n');
    } else if (act === 'taf-kind') {
      quran.tafsirKind = btn.getAttribute('data-kind');
      try { localStorage.setItem('qasas.tafsir', quran.tafsirKind); } catch (e) {}
      renderQuranList();
    } else if (act === 'taf-toggle') {
      var key = btn.getAttribute('data-n') + ':' + btn.getAttribute('data-a');
      quran.tafOpen[key] = quran.tafOpen[key] === false;
      paintSurah(parseInt(btn.getAttribute('data-n'), 10));
    } else if (act === 'dl-ibn') {
      var sn = parseInt(btn.getAttribute('data-n'), 10);
      btn.textContent = 'بيحمّل…';
      btn.disabled = true;
      loadIbnKathir(sn).then(function () { paintSurah(sn); })
        .catch(function () { btn.textContent = 'محتاج نت — جرّب تاني'; btn.disabled = false; });
    } else if (act === 'fav') {
      var id = btn.getAttribute('data-cid');
      favToggle(id);
      var on = favHas(id);
      document.querySelectorAll('[data-act="fav"][data-cid="' + id + '"]').forEach(function (b) {
        b.classList.toggle('on', on);
      });
      if (current.view === 'favs') renderFavs();
    }
  });

  btnBack.addEventListener('click', function () {
    if (current.view === 'prophet' || current.view === 'search' || current.view === 'favs') {
      if (history.length > 1) history.back(); else location.hash = '#/';
    }
  });

  btnSearch.addEventListener('click', function () { location.hash = '#/search'; });
  btnFav.addEventListener('click', function () { location.hash = '#/favs'; });
  var btnInfo = document.getElementById('btn-info');
  if (btnInfo) btnInfo.addEventListener('click', function () { location.hash = '#/about'; });

  var scrollTick = false;
  window.addEventListener('scroll', function () {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(function () {
      scrollTick = false;
      if (current.view !== 'prophet' || audio.playing) return;
      var best = null, bestD = 1e9;
      document.querySelectorAll('.chapter').forEach(function (sec) {
        var r = sec.getBoundingClientRect();
        if (r.bottom < 120) return;
        var d = Math.abs(r.top - 96);
        if (d < bestD) { bestD = d; best = sec; }
      });
      if (!best) return;
      var cid = best.getAttribute('data-cid');
      if (cid && audio.chapterId !== cid) {
        audio.chapterId = cid;
        renderAudioState();
        document.querySelectorAll('.chip').forEach(function (c) {
          c.classList.toggle('active', c.getAttribute('data-cid') === cid);
        });
      }
    });
  }, { passive: true });

  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', function () { if (synth) { try { synth.cancel(); } catch (e) {} } });

  if (synth && synth.onvoiceschanged !== undefined) {
    synth.onvoiceschanged = function () { /* voices ready */ };
  }

  window.__canBack = function () {
    return !!(current.view && current.view !== 'home');
  };
  window.__goBack = function () {
    if (history.length > 1) history.back(); else location.hash = '#/';
  };

  route();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
