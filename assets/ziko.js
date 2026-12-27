/* ============================================================
   MrNetwork Studio v4 — Ziko Lab controller
   يربط محرك الكوميديا (comedy.js) بالواجهة:
   نكات · أسماء · عناوين · اقتباسات · تحدي «ضحّك زيكو» · فاجئني
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var M = window.MrComedy;
  if (!M) return;

  /* ---------------- sound helper (لا صوت قبل تفاعل) ---------------- */
  function snd(name) {
    try {
      if (!window.MrAudio) return;
      if (window.MrAudio.unlock) window.MrAudio.unlock();
      if (window.MrAudio[name]) window.MrAudio[name]();
    } catch (e) {}
  }

  /* ---------------- Ziko bubble + face ---------------- */
  var bubble = $('#zikoBubble');
  var face = $('#zikoFace');
  var talkTimer = null;

  function say(text, mood) {
    if (!bubble) return;
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.textContent = text;
    bubble.classList.add('pop');

    if (face) {
      face.classList.add('talking');
      clearTimeout(talkTimer);
      talkTimer = setTimeout(function () { face.classList.remove('talking'); }, Math.min(2600, 700 + text.length * 26));
      if (mood === 'laugh') {
        face.classList.add('laughing');
        setTimeout(function () { face.classList.remove('laughing'); }, 1600);
      }
    }
  }
  window.zikoSay = function (kind, custom) {
    if (custom) return say(custom);
    var pool = (M.ziko && M.ziko[kind]) || ['...'];
    say(pool[Math.floor(Math.random() * pool.length)], kind === 'win' ? 'laugh' : null);
  };

  function pickPool(kind) {
    var pool = (M.ziko && M.ziko[kind]) || ['...'];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ---------------- genre selects ---------------- */
  var jokeSel = $('#jokeGenre');
  var GEN_KEYS = Object.keys(M.GENRES);
  if (jokeSel) {
    jokeSel.innerHTML = GEN_KEYS.map(function (g) {
      var m = M.GENRES[g];
      return '<option value="' + g + '">' + m.em + ' ' + m.ar + '</option>';
    }).join('');
  }

  function fill(box) {
    if (box) box.classList.add('filled');
  }

  /* ---------------- jokes ---------------- */
  var jokeBtn = $('#jokeBtn');
  if (jokeBtn) jokeBtn.addEventListener('click', function () {
    var g = jokeSel ? jokeSel.value : null;
    var j = M.joke(g);
    var out = $('#jokeOut');
    if (!out) return;
    out.innerHTML =
      '<span class="j-setup">' + j.setup + '</span>' +
      '<span class="j-punch">' + j.punch + '</span>' +
      '<span class="j-genre">' + j.em + ' ' + j.genreAr + '</span>';
    fill(out);
    snd('budum');
    say(pickPool('generate'));
  });

  /* ---------------- character names ---------------- */
  var nameBtn = $('#nameBtn');
  if (nameBtn) nameBtn.addEventListener('click', function () {
    var c = M.charName();
    var out = $('#nameOut');
    if (!out) return;
    out.innerHTML =
      '<span class="n-name">' + c.name + '</span>' +
      '<span class="n-row"><b>' + c.nick + '</b></span>' +
      '<span class="n-row">' + c.quirk + '</span>' +
      '<span class="n-row">🎙️ ' + c.voice + '</span>' +
      '<span class="n-seed">SEED #' + c.seed + '</span>';
    fill(out);
    snd('pop');
    say(pickPool('genre'));
  });

  /* ---------------- titles ---------------- */
  var titleBtn = $('#titleBtn');
  if (titleBtn) titleBtn.addEventListener('click', function () {
    var el = $('#titleSubject');
    var sub = el ? String(el.value || '').trim() : '';
    if (!sub) {
      say('اكتب موضوع الأول. أنا مش هخترع لك حياة كاملة.');
      if (el) { el.focus(); el.classList.add('shake-once'); setTimeout(function(){ el.classList.remove('shake-once'); }, 600); }
      snd('err');
      return;
    }
    var t = M.title(sub);
    var out = $('#titleOut');
    if (!out) return;
    out.innerHTML =
      '<span class="t-title">' + t.title + '</span>' +
      '<span class="t-tag">' + t.tagline + '</span>' +
      '<span class="t-rate">' + t.rating + '</span>';
    fill(out);
    snd('swoosh');
    say('العنوان ده ممكن يشتغل. ممكن. مش وعد.');
  });

  /* ---------------- quotes ---------------- */
  var quoteBtn = $('#quoteBtn');
  var lastQuote = -1;
  function renderQuote() {
    var i = Math.floor(Math.random() * M.quotes.length);
    if (M.quotes.length > 1 && i === lastQuote) i = (i + 1) % M.quotes.length;
    lastQuote = i;
    var q = M.quotes[i];
    var out = $('#quoteOut');
    if (!out) return;
    out.innerHTML = '<span class="q-t">' + q.t + '</span><span class="q-a">— ' + q.a + '</span>';
    fill(out);
  }
  if (quoteBtn) quoteBtn.addEventListener('click', function () { renderQuote(); snd('click'); });
  /* املأ الاقتباس من البداية — القسم ما يبانش فاضي */
  renderQuote();

  /* ---------------- surprise me ---------------- */
  var surpriseBtn = $('#surpriseBtn');
  if (surpriseBtn) surpriseBtn.addEventListener('click', function () {
    var acts = [doSurpriseScene, doSurpriseJoke, doSurpriseName, doSurpriseQuote];
    var fn = acts[Math.floor(Math.random() * acts.length)];
    fn();
    M.confetti({ count: 80 });
    snd('tada');
  });

  function doSurpriseScene() {
    var subjects = ['التأخير على الشغل', 'القهوة اللي بتبرد', 'الشاحن اللي بيختفي',
      'الواتساب اللي مبتردش عليه', 'الجار اللي بيصلّح كل حاجة', 'الأكل اللي في التلاجة',
      'امتحان السواقة', 'الإنترنت لما يقطع في أهم لحظة'];
    var settings = ['كورنيش النيل', 'قهوة شعبية', 'مكتب صغير', 'سوق الخضار', 'استوديو تصوير', 'أسانسير عمارة'];
    var subjEl = $('#subject'), setEl = $('#setting'), genEl = $('#genre');
    if (subjEl) subjEl.value = M.pick(subjects);
    if (setEl) setEl.value = M.pick(settings);
    if (genEl) genEl.value = M.pick(GEN_KEYS);
    var genBtn = $('#genBtn');
    if (genBtn) genBtn.click();
    var studio = $('#studio');
    if (studio) studio.scrollIntoView({ behavior: 'smooth', block: 'start' });
    M.shake(document.body, 460);
    snd('punch');
    say('اخترت لك. متشكرش. أنا بستمتع.');
  }

  function doSurpriseJoke() {
    var g = M.pick(GEN_KEYS);
    if (jokeSel) jokeSel.value = g;
    if (jokeBtn) jokeBtn.click();
    var box = $('#jokeOut');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function doSurpriseName() {
    if (nameBtn) nameBtn.click();
    var box = $('#nameOut');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function doSurpriseQuote() {
    if (quoteBtn) quoteBtn.click();
    var box = $('#quoteOut');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ---------------- ziko talk ---------------- */
  var talkBtn = $('#zikoTalkBtn');
  if (talkBtn) talkBtn.addEventListener('click', function () {
    var kinds = ['idle', 'idle', 'genre', 'generate'];
    var pool = M.ziko[M.pick(kinds)] || M.ziko.idle;
    say(M.pick(pool));
    snd('bubbles');
  });

  /* ---------------- challenge ---------------- */
  var CH_TOTAL = 5;
  var chRound = 0, chScore = 0, chActive = false;
  var chSetupEl = $('#chSetup'), chOptsEl = $('#chOpts'), chFbEl = $('#chFb');
  var chRoundEl = $('#chRound'), chScoreEl = $('#chScore'), chStartBtn = $('#chStart');

  function betterPunch(setupGenre) {
    /* نجمع ٣ اختيارات: الصح + ٢ من أنواع تانية */
    var right = M.joke(setupGenre);
    var others = [];
    var tries = 0;
    while (others.length < 2 && tries < 40) {
      tries++;
      var g2 = M.pick(GEN_KEYS);
      if (g2 === setupGenre) continue;
      var v = M.joke(g2);
      if (v.punch === right.punch) continue;
      if (others.some(function (o) { return o.punch === v.punch; })) continue;
      others.push(v);
    }
    var all = [right].concat(others);
    /* ترتيب عشوائي */
    for (var i = all.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = all[i]; all[i] = all[j]; all[j] = t;
    }
    return { right: right, list: all };
  }

  function renderRound() {
    if (!chSetupEl || !chOptsEl) return;
    var g = M.pick(GEN_KEYS);
    var pack = betterPunch(g);
    chSetupEl.textContent = pack.right.setup;
    chOptsEl.innerHTML = '';
    pack.list.forEach(function (opt) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ch-opt';
      b.textContent = opt.punch;
      b.dataset.right = String(opt.punch === pack.right.punch);
      b.addEventListener('click', function () { answer(b, opt, pack); });
      chOptsEl.appendChild(b);
    });
    if (chFbEl) { chFbEl.className = 'ch-fb'; chFbEl.textContent = ''; }
    if (chRoundEl) chRoundEl.textContent = String(chRound + 1);
  }

  function answer(btn, opt, pack) {
    if (!chActive) return;
    var correct = btn.dataset.right === 'true';
    $$('.ch-opt').forEach(function (b) {
      b.disabled = true;
      if (b.dataset.right === 'true') b.classList.add('right');
      else if (b === btn) b.classList.add('wrong');
    });
    if (correct) {
      chScore += 20;
      if (chScoreEl) chScoreEl.textContent = String(chScore);
      if (chFbEl) { chFbEl.className = 'ch-fb good'; chFbEl.textContent = '✓ زيكو ضحك. ' + M.pick(M.ziko.win); }
      M.confetti({ count: 60 });
      snd('laugh');
    } else {
      if (chFbEl) {
        chFbEl.className = 'ch-fb bad';
        chFbEl.textContent = '✗ ' + M.pick(M.ziko.lose) + ' — الصح: «' + pack.right.punch + '»';
      }
      M.shake(document.body, 380);
      snd('crickets');
    }
    chRound++;
    setTimeout(function () {
      if (chRound >= CH_TOTAL) endChallenge();
      else renderRound();
    }, correct ? 1500 : 2100);
  }

  function endChallenge() {
    chActive = false;
    var verdict = chScore >= 80 ? 'إنت رسمياً مضحك.' : chScore >= 50 ? 'مقبول. محتاج إيقاع.' : 'مش مضحك. بس المحاولة محسوبة.';
    if (chSetupEl) chSetupEl.textContent = 'النتيجة النهائية: ' + chScore + ' / 100 — ' + verdict;
    if (chOptsEl) chOptsEl.innerHTML = '';
    if (chFbEl) { chFbEl.className = 'ch-fb ' + (chScore >= 50 ? 'good' : 'bad'); chFbEl.textContent = chScore >= 80 ? '🏆 زيكو بيسلّم عليك.' : 'جرّب تاني — الإيقاع.'; }
    if (chStartBtn) chStartBtn.textContent = '↻ العب تاني';
    if (chScore >= 50) { M.confetti({ count: 140 }); snd('applause'); say(M.pick(M.ziko.win), 'laugh'); }
    else { snd('crickets'); say(M.pick(M.ziko.lose)); }
  }

  if (chStartBtn) chStartBtn.addEventListener('click', function () {
    chRound = 0; chScore = 0; chActive = true;
    if (chScoreEl) chScoreEl.textContent = '0';
    chStartBtn.textContent = 'أعد المحاولة';
    renderRound();
    snd('swoosh');
    say('يلا. خمس جولات. أنا مش هساعدك.');
    if (chSetupEl) chSetupEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* ---------------- shake-once helper ---------------- */
  var st = document.createElement('style');
  st.textContent = '.shake-once{animation:fxShake .5s ease}';
  document.head.appendChild(st);

  /* ---------------- idle greeting ---------------- */
  var said = false;
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && !said) {
          said = true;
          setTimeout(function () { say(pickPool('idle')); }, 380);
          io.disconnect();
        }
      });
    }, { threshold: 0.35 });
    var zs = $('#ziko');
    if (zs) io.observe(zs);
  }
})();
