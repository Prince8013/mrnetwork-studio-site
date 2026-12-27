/* MrNetwork Studio — front-end engine
   كل شيء يعمل محلياً: توليد مشاهد، ستوري بورد، إيقاع، صوت (Web Audio)، وتصدير فيديو (Canvas + MediaRecorder). */
(function () {
  'use strict';

  /* ============ helpers ============ */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const rand = (n) => Math.floor(Math.random() * n);
  const pick = (a) => a[rand(a.length)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ============ زيكو — التعليق التفاعلي ============ */
  function zikoSay(kind, custom) {
    const bubble = $('#zikoBubble');
    if (!bubble) return;
    let txt = custom;
    if (!txt) {
      const pool = (window.MrComedy && window.MrComedy.ziko && window.MrComedy.ziko[kind]) || ['...'];
      txt = pool[Math.floor(Math.random() * pool.length)];
    }
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.textContent = txt;
    bubble.classList.add('pop');
  }
  window.zikoSay = zikoSay;

  /* ============ nav / mobile ============ */
  const burger = $('#burger');
  const navLinks = $('#navLinks');
  if (burger && navLinks) {
    burger.addEventListener('click', () => {
      const open = navLinks.classList.toggle('open');
      burger.setAttribute('aria-expanded', String(open));
    });
    $$('a', navLinks).forEach((a) =>
      a.addEventListener('click', () => {
        navLinks.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
      })
    );
  }

  /* ============ tabs ============ */
  const tabs = $$('.tab');
  function activate(name) {
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', String(on));
    });
    $$('.tabpane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + name));
    if (name === 'board') drawBoard();
    if (name === 'rhythm') drawChart();
    if (name === 'export') drawPreview();
  }
  tabs.forEach((t) => t.addEventListener('click', () => activate(t.dataset.tab)));
  $$('[data-goto]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      activate(a.dataset.goto);
      $('#studio').scrollIntoView({ behavior: 'smooth', block: 'start' });
    })
  );

  /* ============ characters ============ */
  const AVATARS = ['🧔', '👩', '👨‍🦳', '🧑‍🎤', '👵', '🧑‍💼', '👨‍🔧', '👩‍🎨'];
  const chars = [
    { id: 'c1', name: 'عم صابر', age: '60+', look: 'شارب كبير', voice: 'جهوري بطيء', quirk: 'بيقول «يعني» قبل كل جملة', av: '🧔', seed: 481920 },
    { id: 'c2', name: 'نوسة', age: '20–30', look: 'نضارة سميكة', voice: 'سريع متوتر', quirk: 'بتتكلم بالإنجليزي غلط', av: '👩', seed: 730415 },
    { id: 'c3', name: 'الأسطى رجب', age: '45–60', look: 'صلع لامع', voice: 'هادي ساخر', quirk: 'بيصلّح كل حاجة إلا المشكلة', av: '🧑‍🔧', seed: 295108 }
  ];

  function renderChars() {
    const list = $('#charList');
    const sel = $('#charSel');
    if (!list) return;
    list.innerHTML = chars
      .map(
        (c) => `<div class="char-card">
          <div class="char-ava">${c.av}</div>
          <div>
            <b>${c.name}</b>
            <small>${c.age} · ${c.look} · ${c.voice}</small>
            <small>${c.quirk}</small>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;align-items:flex-end">
            <span class="seed">#${c.seed}</span>
            <button class="char-del" data-del="${c.id}" aria-label="حذف ${c.name}">×</button>
          </div>
        </div>`
      )
      .join('');
    $$('[data-del]', list).forEach((b) =>
      b.addEventListener('click', () => {
        const i = chars.findIndex((c) => c.id === b.dataset.del);
        if (i > -1) chars.splice(i, 1);
        renderChars();
      })
    );
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = chars.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
      if (chars.some((c) => c.id === prev)) sel.value = prev;
    }
  }
  renderChars();

  const addCharBtn = $('#addChar');
  if (addCharBtn)
    addCharBtn.addEventListener('click', () => {
      const name = ($('#cName').value || '').trim() || 'شخصية ' + (chars.length + 1);
      const c = {
        id: 'c' + Date.now(),
        name,
        age: $('#cAge').value,
        look: $('#cLook').value,
        voice: $('#cVoice').value,
        quirk: ($('#cQuirk').value || '').trim() || 'بيسكت في أهم لحظة',
        av: pick(AVATARS),
        seed: 100000 + rand(899999)
      };
      chars.push(c);
      $('#cName').value = '';
      renderChars();
      addCharBtn.textContent = '✓ تمت الإضافة';
      setTimeout(() => (addCharBtn.textContent = '+ أضف الشخصية'), 1400);
    });

  /* ============ scene generation ============ */
  const GENRES = {
    deadpan: { ar: 'ساخر بلا تعبير', beat: 'تعبير محايد تماماً بينما الدنيا بتقع' },
    slapstick: { ar: 'غلتة جسدية', beat: 'وقع / تعثّر / فوضى بصرية' },
    mockumentary: { ar: 'وثائقي كاذب', beat: 'مقابلة مباشرة للكاميرا بجدية تامة' },
    absurd: { ar: 'عبثي', beat: 'حاجة مستحيلة بتتعامل معاها كأنها طبيعية' },
    observational: { ar: 'ملاحظة يومية', beat: 'حقيقة صغيرة يعرفها كل مصري' }
  };
  const SHOTS = ['لقطة واسعة (Wide)', 'لقطة متوسطة (Medium)', 'لقطة قريبة (Close-up)', 'لقطة تفاصيل (Insert)', 'لقطة من فوق (High)', 'لقطة منخفضة (Low)'];
  const CAMS = ['ثابت — Tripod', 'دolly بطيء داخل', 'Handheld خفيف', 'Pan يمين', 'Push-in مفاجئ', 'Tilt down'];

  const BUILD = [
    (s, g, ch) => `${ch.name} واقف في ${s.setting}، بيبص للكاميرا بثقة زيادة عن اللزوم.`,
    (s, g, ch) => `بيقول: «${s.subject}». الكاميرا بتقرّب.`,
    (s, g, ch) => `الدنيا بتبدأ تتلخبط — ${GENRES[g].beat}.`,
    (s, g, ch) => `${ch.quirk}. سكوت. بعدين ${ch.name} بيبص لجنبه كأن حد تاني قالها.`,
    (s, g, ch) => `لقطة إضافية: ${ch.name} بيحاول يصلّح الموقف، وبيبوّظه أكتر.`,
    (s, g, ch) => `الضربة الأخيرة: ${ch.name} بيقول الجملة الافتتاحية تاني — بس بجدية أكتر.`
  ];

  let scene = null;

  /* ---- توليد عبر الطابور: المهمة بتتحوّل لـqueued بدل ما الشاشة تتعلّق ---- */
  function generate() {
    const subject = ($('#subject').value || '').trim() || 'مشهد كوميدي';
    const setting = $('#setting').value;
    const genre = $('#genre').value;
    const tone = $('#tone').value;
    const n = parseInt($('#beats').value, 10);
    const ch = chars.find((c) => c.id === $('#charSel').value) || chars[0] || { name: 'البطل', quirk: 'بيقول «يعني»', seed: 1, voice: 'هادي ساخر' };

    if (!window.MrQueue) { buildSceneNow(subject, setting, genre, tone, n, ch); return; }

    const out = $('#sceneOut');
    const btn = $('#genBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ في الطابور…'; }
    if (out) out.innerHTML = '<div class="empty">⏳ المهمة اتضافت للطابور — التوليد شغّال في الخلفية.<br><small style="color:var(--muted)">تقدر تكمّل تصفّح الموقع، والنتيجة هتظهر هنا.</small></div>';

    const id = window.MrQueue.add('scene', 'مشهد — ' + subject.slice(0, 30), {
      opts: { subject, setting, genre, tone, beats: n, char: ch, genreAr: (window.MrComedy && window.MrComedy.GENRES[genre] ? window.MrComedy.GENRES[genre].ar : genre) }
    });

    const iv = setInterval(() => {
      const t = window.MrQueue.find(id);
      if (!t) { clearInterval(iv); if (btn) { btn.disabled = false; btn.textContent = '◆ ولّد المشهد'; } return; }
      if (t.status === 'done') {
        clearInterval(iv);
        if (btn) { btn.disabled = false; btn.textContent = '◆ ولّد المشهد'; }
        buildSceneNow(subject, setting, genre, tone, n, ch);
        if (t.result && t.result.live && t.result.raw) {
          const meta = $('#sceneMeta');
          if (meta) meta.insertAdjacentHTML('beforeend', '<i>● نموذج حقيقي · ' + (t.result.model || '') + ' · ' + t.result.ms + 'ms</i>');
        }
      } else if (t.status === 'failed' || t.status === 'cancelled') {
        clearInterval(iv);
        if (btn) { btn.disabled = false; btn.textContent = '◆ ولّد المشهد'; }
        if (out) out.innerHTML = '<div class="empty" style="color:#F0796A">' +
          (t.status === 'cancelled' ? 'أُلغيت المهمة.' : 'فشل التوليد: ' + ((t.error && t.error.ar) || 'خطأ')) +
          '<br><small style="color:var(--muted)">افتح لوحة الطابور في قسم الإعدادات لإعادة المحاولة.</small></div>';
      } else if (t.status === 'retrying') {
        if (out) out.innerHTML = '<div class="empty">⏳ محاولة ' + t.attempts + ' من ' + t.maxAttempts +
          ' — إعادة بعد ' + Math.max(0, (t.nextAt - Date.now()) / 1000).toFixed(1) + ' ثانية…</div>';
      }
    }, 200);
  }

  function buildSceneNow(subject, setting, genre, tone, n, ch) {

    /* المحرك الموسّع: 13 نوع كوميديا + سيناريو متعدد الضربات بحوار وتوقيت */
    if (window.MrComedy && window.MrComedy.buildScene) {
      const other = chars.find((c) => c.id !== ch.id) || { name: 'صاحبه' };
      scene = window.MrComedy.buildScene({
        subject: subject, setting: setting, genre: genre, tone: tone,
        beats: n, char: ch, other: other
      });
      scene.created = new Date();
      renderScene();
      drawBoard();
      drawChart();
      drawPreview();
      if (window.MrAudio && window.MrAudio.punch) window.MrAudio.punch();
      if (window.MrComedy.confetti) window.MrComedy.confetti({ count: 55 });
      zikoSay('generate');
      return;
    }

    const beats = [];
    for (let i = 0; i < n; i++) {
      const text = BUILD[Math.min(i, BUILD.length - 1)]({ subject, setting }, genre, ch);
      beats.push({
        no: i + 1,
        text,
        shot: SHOTS[i % SHOTS.length],
        cam: CAMS[(i * 2 + rand(2)) % CAMS.length],
        dur: i === 0 ? 2.8 : i === n - 1 ? 2.2 : 1.6,
        accent: i === Math.max(1, n - 2)
      });
    }
    scene = {
      subject, setting, genre, tone, n,
      genreAr: GENRES[genre].ar,
      char: ch,
      title: subject.length > 42 ? subject.slice(0, 42) + '…' : subject,
      beats,
      created: new Date()
    };
    renderScene();
    drawBoard();
    drawChart();
    drawPreview();
  }

  function renderScene() {
    const out = $('#sceneOut');
    if (!out || !scene) return;
    const lines = [
      `<span class="k">TITLE:</span> <span class="v">${esc(scene.title)}</span>`,
      `<span class="k">GENRE:</span> <span class="v">${scene.genreAr}</span>  <span class="k">TONE:</span> <span class="v">${esc(scene.tone)}</span>`,
      `<span class="k">CHARACTER:</span> <span class="v">${esc(scene.char.name)}</span> <span class="d">#seed ${scene.char.seed}</span>`,
      `<span class="k">VOICE:</span> <span class="v">${esc(scene.char.voice)}</span>`,
      '',
      ...scene.beats.map(
        (b) =>
          `<span class="k">SCENE ${String(b.no).padStart(2, '0')}</span>  <span class="d">[${b.kindAr ? b.kindAr + ' · ' : ''}${b.shot} · ${b.cam} · ${b.dur}s]</span>\n<span class="v">${esc(b.text)}</span>`
      ),
      '',
      `<span class="k">CTA:</span> <span class="v">لو ضحكت، ابعت الفيديو للي بيقول «أنا مش بضحك».</span>`
    ];
    out.innerHTML = lines.join('\n');
    const meta = $('#sceneMeta');
    if (meta)
      meta.innerHTML = [
        ['لقطات', scene.n],
        ['كلمات', countWords(scene)],
        ['مدة تقديرية', totalDur() + 's'],
        ['النوع', scene.genreAr]
      ]
        .map((x) => `<i>${x[0]} <b>${x[1]}</b></i>`)
        .join('');
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function countWords(s) {
    return s.beats.reduce((a, b) => a + b.text.split(/\s+/).length, 0);
  }
  function totalDur() {
    return scene ? scene.beats.reduce((a, b) => a + b.dur, 0).toFixed(1) : '0';
  }

  const genBtn = $('#genBtn');
  if (genBtn) genBtn.addEventListener('click', generate);

  const copyBtn = $('#copyScene');
  if (copyBtn)
    copyBtn.addEventListener('click', async () => {
      if (!scene) return;
      const txt = $('#sceneOut').innerText;
      try {
        await navigator.clipboard.writeText(txt);
        copyBtn.textContent = '✓ تم النسخ';
      } catch {
        copyBtn.textContent = 'فشل النسخ';
      }
      setTimeout(() => (copyBtn.textContent = 'نسخ السكربت'), 1600);
    });

  ['#beats'].forEach((id) => {
    const el = $(id);
    if (el)
      el.addEventListener('input', () => {
        const v = $('#beatsVal');
        if (v) v.textContent = el.value;
      });
  });

  /* ============ storyboard ============ */
  const FIGS = ['🎬', '😐', '😵', '🪑', '☕', '🚶', '🎤', '🤡'];
  function drawBoard() {
    const grid = $('#boardGrid');
    if (!grid) return;
    if (!scene) {
      grid.innerHTML = '<div class="empty" style="grid-column:1/-1">لسه مفيش مشهد — روح تبويب «توليد المشهد» وابدأ.</div>';
      return;
    }
    grid.innerHTML = scene.beats
      .map(
        (b, i) => `<div class="frame" data-i="${i}" role="button" tabindex="0">
        <div class="thumb">
          <span class="shot">${b.shot.split(' ')[0].toUpperCase()}</span>
          <span class="fig">${FIGS[i % FIGS.length]}</span>
          <span class="num">${String(b.no).padStart(2, '0')}</span>
          ${b.accent ? '<span class="beat-bar"></span>' : ''}
        </div>
        <div class="body">
          <b>لقطة ${b.no}</b>
          <span>${esc(b.text.slice(0, 62))}${b.text.length > 62 ? '…' : ''}</span>
          <span class="cam">${b.cam} · ${b.dur}s</span>
        </div>
      </div>`
      )
      .join('');
    $$('.frame', grid).forEach((f) => {
      f.addEventListener('click', () => openFrameEditor(parseInt(f.dataset.i, 10)));
      f.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') openFrameEditor(parseInt(f.dataset.i, 10));
      });
    });
  }

  /* frame editor modal */
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `<div class="modal-card">
    <h3>تعديل اللقطة</h3>
    <p class="hint">غيّر الوصف أو نوع اللقطة — الستوري بورد والفيديو بيتحدّثوا فوراً.</p>
    <div class="field"><label for="mText">الوصف</label><textarea id="mText"></textarea></div>
    <div class="two-col">
      <div class="field"><label for="mShot">نوع اللقطة</label><select id="mShot"></select></div>
      <div class="field"><label for="mDur">المدة (ثانية)</label><input type="range" id="mDur" min="0.8" max="4" step="0.2"></div>
    </div>
    <div class="row">
      <button class="btn btn-gold btn-sm" id="mSave">حفظ</button>
      <button class="btn btn-ghost btn-sm" id="mClose">إلغاء</button>
    </div>
  </div>`;
  document.body.appendChild(modal);

  let editIdx = -1;
  function openFrameEditor(i) {
    if (!scene || !scene.beats[i]) return;
    editIdx = i;
    const b = scene.beats[i];
    $('#mText').value = b.text;
    $('#mShot').innerHTML = SHOTS.map((s) => `<option ${s === b.shot ? 'selected' : ''}>${s}</option>`).join('');
    $('#mDur').value = b.dur;
    modal.classList.add('on');
  }
  const closeModal = () => modal.classList.remove('on');
  $('#mClose').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  $('#mSave').addEventListener('click', () => {
    if (scene && scene.beats[editIdx]) {
      scene.beats[editIdx].text = $('#mText').value.trim() || scene.beats[editIdx].text;
      scene.beats[editIdx].shot = $('#mShot').value;
      scene.beats[editIdx].dur = parseFloat($('#mDur').value);
      renderScene();
      drawBoard();
      drawChart();
      drawPreview();
    }
    closeModal();
  });

  const rebuild = $('#rebuildBoard');
  if (rebuild) rebuild.addEventListener('click', generate);

  const dlBoard = $('#downloadBoard');
  if (dlBoard)
    dlBoard.addEventListener('click', () => {
      if (!scene) return;
      downloadBlob(JSON.stringify(scene, null, 2), 'mrnetwork-storyboard.json', 'application/json');
    });

  /* ============ rhythm ============ */
  function rhythmVals() {
    return {
      setup: parseFloat($('#setup').value),
      punch: parseFloat($('#punch').value),
      gap: parseFloat($('#gap').value),
      cb: parseInt($('#callbacks').value, 10)
    };
  }
  function drawChart() {
    const chart = $('#chart');
    if (!chart) return;
    const r = rhythmVals();
    const n = scene ? scene.n : 4;
    const cols = [];
    // build a laugh curve: setup rises, punch spikes, gap dips
    for (let i = 0; i < n; i++) {
      let h, type;
      if (i < n - 2) {
        h = 22 + (i / Math.max(1, n - 2)) * (34 * (r.setup / 5));
        type = 'تأسيس';
      } else if (i === n - 2) {
        h = 58 + r.punch * 12;
        type = 'ضربة';
      } else {
        h = Math.max(8, 44 - r.gap * 7);
        type = 'أرضية';
      }
      cols.push({ h: clamp(h, 8, 100), type, t: r.setup.toFixed(1) + 's' });
    }
    chart.innerHTML = cols
      .map(
        (c, i) =>
          `<div class="col" data-t="${c.type}" style="height:${c.h}%;background:${
            c.type === 'ضربة' ? 'linear-gradient(180deg,#F26A57,var(--red))' : c.type === 'أرضية' ? 'linear-gradient(180deg,#63C4AC,var(--jade))' : 'linear-gradient(180deg,#F0C062,var(--gold-2))'
          }"><span>${i + 1}</span></div>`
      )
      .join('');
    const v = $('#rhythmVerdict');
    if (v) {
      const best = r.setup >= 2 && r.setup <= 4 && r.punch <= 1.4 && r.gap >= 1 && r.gap <= 2.2;
      const slow = r.setup > 4.5;
      v.className = 'rhythm-verdict ' + (best ? 'good' : slow ? 'warn' : '');
      v.textContent = best
        ? `✓ إيقاع متوازن: تأسيس ${r.setup.toFixed(1)}s ثم ضربة ${r.punch.toFixed(1)}s وفجوة ${r.gap.toFixed(1)}s — ده النطاق اللي الضحكة بتحصل فيه غالباً.`
        : slow
        ? `⚠ التأسيس طويل (${r.setup.toFixed(1)}s): الجمهور هيفقد التركيز قبل الضربة. جرّب تقلّله لـ 3s أو أقل.`
        : `◆ جرّب تقصير الفجوة لـ 1.2–1.8s أو تعديل الضربة — الإيقاع الحالي مقبول لكنه مش مثالي.`;
    }
  }
  ['setup', 'punch', 'gap', 'callbacks'].forEach((id) => {
    const el = $('#' + id);
    if (el)
      el.addEventListener('input', () => {
        const map = { setup: 'setupVal', punch: 'punchVal', gap: 'gapVal', callbacks: 'callbacksVal' };
        const out = $('#' + map[id]);
        if (out) out.textContent = id === 'callbacks' ? el.value : parseFloat(el.value).toFixed(1) + 's';
        drawChart();
      });
  });

  /* ============ SFX (Web Audio) ============ */
  let actx = null;
  const getCtx = () => {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  };
  function tone(freq, dur, type, gain, when, sweepTo) {
    const ctx = getCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.18, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }
  function noise(dur, gain, when, hp) {
    const ctx = getCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp || 900;
    const g = ctx.createGain();
    g.gain.value = gain || 0.16;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
  }

  const SFX = [
    { id: 'budum', em: '🥁', n: 'Ba-Dum-Tss', d: 'علامة نهاية السكتش', fn: () => { tone(180, 0.16, 'sine', 0.24, 0); tone(140, 0.16, 'sine', 0.22, 0.2); noise(0.5, 0.12, 0.38, 5000); tone(1100, 0.12, 'triangle', 0.05, 0.4, 2400); } },
    { id: 'whoosh', em: '💨', n: 'Whoosh', d: 'انتقال بين المشاهد', fn: () => { noise(0.42, 0.13, 0, 400); tone(420, 0.4, 'sine', 0.07, 0, 90); } },
    { id: 'pop', em: '🎈', n: 'Pop', d: 'لحظة المفاجأة', fn: () => { tone(700, 0.1, 'sine', 0.2, 0, 250); } },
    { id: 'record', em: '💿', n: 'Scratch', d: 'توقف مفاجئ', fn: () => { noise(0.14, 0.2, 0, 1800); tone(300, 0.1, 'sawtooth', 0.1, 0.02, 120); } },
    { id: 'boing', em: '🪀', n: 'Boing', d: 'غلتة جسدية', fn: () => { tone(240, 0.5, 'triangle', 0.18, 0, 900); } },
    { id: 'drum', em: '♩', n: 'Rimshot', d: 'ضربة ختامية حادة', fn: () => { noise(0.07, 0.22, 0, 2400); tone(320, 0.07, 'square', 0.09, 0); } },
    { id: 'crickets', em: '🦗', n: 'Crickets', d: 'الضحكة اللي مجتش', fn: () => { for (let i = 0; i < 5; i++) tone(4200 + rand(300), 0.03, 'sine', 0.05, i * 0.16); } },
    { id: 'gasp', em: '😮', n: 'Gasp', d: 'صدمة كوميدية', fn: () => { noise(0.32, 0.1, 0, 1400); tone(500, 0.3, 'sine', 0.06, 0, 800); } },
    { id: 'laugh', em: '😂', n: 'Laugh', d: 'ضحكة الجمهور', fn: () => { const s = [740, 660, 780, 620, 700, 560, 640]; s.forEach((f, i) => tone(f, 0.075, 'triangle', 0.045, i * 0.075)); noise(0.14, 0.018, 0.02, 1800); } },
    { id: 'applause', em: '👏', n: 'Applause', d: 'تصفيق', fn: () => { for (let i = 0; i < 16; i++) noise(0.05 + Math.random() * 0.03, 0.024, i * 0.052 + Math.random() * 0.02, 1400); } },
    { id: 'bubbles', em: '🫧', n: 'Bubbles', d: 'فقاعات مرحة', fn: () => { for (let i = 0; i < 6; i++) tone(520 + i * 150, 0.07, 'sine', 0.05, i * 0.062, 900 + i * 180); } },
    { id: 'tada', em: '🎉', n: 'Ta-Da', d: 'نجاح درامي', fn: () => { tone(523.25, 0.16, 'triangle', 0.07); tone(659.25, 0.16, 'triangle', 0.065, 0.10); tone(783.99, 0.22, 'triangle', 0.06, 0.20); tone(1046.5, 0.34, 'sine', 0.055, 0.30); noise(0.28, 0.02, 0.30, 5200); } }
  ];
  const sfxGrid = $('#sfxGrid');
  if (sfxGrid)
    sfxGrid.innerHTML = SFX.map(
      (s) => `<button class="sfx" data-sfx="${s.id}"><span class="em">${s.em}</span><b>${s.n}</b><small>${s.d}</small></button>`
    ).join('');
  $$('[data-sfx]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const s = SFX.find((x) => x.id === btn.dataset.sfx);
      if (!s) return;
      /* احترام زر الكتم العام — نفس منظومة cinematic.js */
      try {
        if (window.MrAudio) {
          if (window.MrAudio.unlock) window.MrAudio.unlock();
          if (window.MrAudio.isMuted && window.MrAudio.isMuted()) {
            btn.classList.add('playing');
            setTimeout(() => btn.classList.remove('playing'), 700);
            return;
          }
        }
      } catch (e) {}
      s.fn();
      $$('.sfx').forEach((b) => b.classList.remove('playing'));
      btn.classList.add('playing');
      setTimeout(() => btn.classList.remove('playing'), 700);
    })
  );

  /* ============ canvas preview + export ============ */
  const RATIOS = { '16:9': [640, 360], '9:16': [360, 640], '1:1': [480, 480] };
  function ratio() {
    const sel = $('#exRatio');
    return sel ? sel.value : '16:9';
  }
  function drawPreview() {
    const cv = $('#preview');
    if (!cv) return;
    const [w, h] = RATIOS[ratio()];
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const ctx = cv.getContext('2d');
    paintFrame(ctx, w, h, 0, 0);
  }

  function paintFrame(ctx, w, h, idx, progress) {
    // background
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0B0D11');
    g.addColorStop(0.55, '#141821');
    g.addColorStop(1, '#08090B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // spotlight
    const spot = ctx.createRadialGradient(w * 0.5, h * 0.34, 10, w * 0.5, h * 0.34, w * 0.62);
    spot.addColorStop(0, 'rgba(227,167,63,0.22)');
    spot.addColorStop(1, 'rgba(227,167,63,0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    // film grain-ish dots
    ctx.globalAlpha = 0.05;
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = '#FFF';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.2, 1.2);
    }
    ctx.globalAlpha = 1;

    if (!scene) {
      ctx.fillStyle = 'rgba(243,236,224,.45)';
      ctx.font = `${Math.round(w * 0.028)}px Cairo, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('ولّد مشهداً أولاً لتظهر المعاينة', w / 2, h / 2);
      return;
    }

    const b = scene.beats[idx] || scene.beats[0];
    const pad = w * 0.07;

    // top label
    ctx.fillStyle = 'rgba(227,167,63,.9)';
    ctx.font = `600 ${Math.round(w * 0.019)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText('MRNETWORK STUDIO  ·  SCENE ' + String(b.no).padStart(2, '0') + '/' + String(scene.n).padStart(2, '0'), w - pad, pad * 0.72);

    // title
    ctx.fillStyle = '#F3ECE0';
    ctx.font = `800 ${Math.round(w * 0.052)}px Tajawal, Cairo, sans-serif`;
    ctx.textAlign = 'right';
    wrapText(ctx, scene.title, w - pad, pad * 0.72 + h * 0.1, w - pad * 2, Math.round(w * 0.062), 2);

    // character circle
    const cx = w * 0.22, cy = h * 0.56, r = Math.min(w, h) * 0.115;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(243,236,224,.06)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(227,167,63,.5)';
    ctx.stroke();
    ctx.fillStyle = '#F3ECE0';
    ctx.font = `${Math.round(r * 1.05)}px Cairo, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(scene.char.av || '🎭', cx, cy + r * 0.36);

    // scene text
    ctx.fillStyle = 'rgba(243,236,224,.92)';
    ctx.font = `${Math.round(w * 0.027)}px Cairo, sans-serif`;
    ctx.textAlign = 'right';
    wrapText(ctx, b.text, w - pad, h * 0.62, w - pad * 2 - r * 1.1, Math.round(w * 0.042), 3);

    // shot / cam tag
    ctx.fillStyle = 'rgba(63,158,134,.95)';
    ctx.font = `600 ${Math.round(w * 0.018)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(b.shot + '  ·  ' + b.cam, w - pad, h - pad * 1.35);

    // beat bar
    const bw = (w - pad * 2) * (progress || 0);
    ctx.fillStyle = 'rgba(210,65,47,.95)';
    ctx.fillRect(w - pad - bw, h - pad * 0.7, bw, Math.max(3, h * 0.008));

    // watermark
    ctx.fillStyle = 'rgba(243,236,224,.28)';
    ctx.font = `600 ${Math.round(w * 0.016)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('MrNetwork Studio', pad, h - pad * 0.72);
  }

  function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
    const words = String(text).split(/\s+/);
    let line = '';
    let lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y + lines * lineH);
        line = words[i];
        lines++;
        if (lines >= maxLines - 1) {
          line = words.slice(i).join(' ');
          break;
        }
      } else {
        line = test;
      }
    }
    if (lines < maxLines) ctx.fillText(line, x, y + lines * lineH);
  }

  const ratioSel = $('#exRatio');
  if (ratioSel)
    ratioSel.addEventListener('change', () => {
      drawPreview();
    });
  const secsEl = $('#exSecs');
  if (secsEl)
    secsEl.addEventListener('input', () => {
      const v = $('#exSecsVal');
      if (v) v.textContent = parseFloat(secsEl.value).toFixed(0) + 's';
    });

  /* ---- recording: moved to assets/export.js (WebM + MP4 + audio) ---- */
  /* الجسر اللي محرك التصدير (export.js) بيستخدمه */
  window.MrStudio = {
    getScene: () => scene,
    dims: () => RATIOS[ratio()],
    paint: (ctx, w, h, idx, p) => paintFrame(ctx, w, h, idx, p),
    playSfx: (id) => {
      const s = SFX.find((x) => x.id === id);
      if (s) { try { s.fn(); } catch (e) {} }
    }
  };

  /* ---- downloads ---- */
  function downloadBlob(text, name, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  const srtBtn = $('#srtBtn');
  if (srtBtn)
    srtBtn.addEventListener('click', () => {
      if (!scene) return;
      let t = 0;
      let out = '';
      scene.beats.forEach((b, i) => {
        const s = t;
        const e = t + b.dur;
        out += `${i + 1}\n${ts(s)} --> ${ts(e)}\n${b.text}\n\n`;
        t = e;
      });
      downloadBlob(out, 'mrnetwork-scene.srt', 'text/plain;charset=utf-8');
    });
  function ts(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);
    const p = (n, l) => String(n).padStart(l, '0');
    return `${p(h, 2)}:${p(m, 2)}:${p(s, 2)},${p(ms, 3)}`;
  }

  const jsonBtn = $('#jsonBtn');
  if (jsonBtn)
    jsonBtn.addEventListener('click', () => {
      if (!scene) return;
      downloadBlob(
        JSON.stringify({ platform: 'MrNetwork Studio', version: '1.0', rhythm: rhythmVals(), scene }, null, 2),
        'mrnetwork-project.json',
        'application/json'
      );
    });

  /* ============ comparison simulator ============ */
  const logEl = $('#log');
  const simResult = $('#simResult');
  const segBad = $('#segBad');
  const segGood = $('#segGood');
  const rerun = $('#rerun');
  let simTimers = [];

  const BAD_STEPS = [
    ['in', 'POST /invokeLLM  →  prompt: "اعملي إعلان عن شرم الشيخ"'],
    ['wa', 'waiting…  no timeout set  (no AbortController)'],
    ['wa', 'waiting…  12s  ·  UI still shows "زيكو جاهز"'],
    ['wa', 'waiting…  31s  ·  user thinks it froze'],
    ['er', '429 Too Many Requests  ← upstream rate limit'],
    ['er', 'catch { show "حصل خطأ بسيط، جرّب تاني" }'],
    ['er', 'no retry  ·  no error code  ·  no queue'],
    ['wa', 'user retries → 2 more requests burned'],
    ['er', 'REPEAT_UNTIL: the same generic message']
  ];
  const GOOD_STEPS = [
    ['in', 'POST /invokeLLM  →  task_id: mt_8f21  ·  timeout: 45s'],
    ['ok', 't=0.0s  request accepted  ·  quota reserved (1 of 7)'],
    ['wa', 't=0.8s  429 rate_limit  →  classify() = RATE_LIMIT'],
    ['ok', 't=0.8s  backoff 15s (retry-after honoured)  ·  attempt 2/3'],
    ['ok', 't=1.9s  provider failover → secondary model'],
    ['ok', 't=2.4s  first token streamed to UI  ·  user sees progress'],
    ['ok', 't=6.1s  200 OK  ·  JSON validated  ·  quota settled'],
    ['ok', 'scene queued → storyboard built in background'],
    ['ok', 'DONE  ·  request_id: rq_77af  ·  latency p95 6.4s']
  ];

  function clearSim() {
    simTimers.forEach(clearTimeout);
    simTimers = [];
    if (logEl) logEl.innerHTML = '';
    if (simResult) simResult.innerHTML = '';
  }
  function runSim(mode) {
    clearSim();
    const steps = mode === 'bad' ? BAD_STEPS : GOOD_STEPS;
    stepAt(steps, 0);
  }
  function stepAt(steps, i) {
    if (i >= steps.length) {
      const bad = steps === BAD_STEPS;
      if (simResult)
        simResult.innerHTML = bad
          ? `<div class="result-box bad"><b>النتيجة: توقف</b>المستخدم شاف رسالة عامة، مفيش سبب، مفيش مرجع، والحصة اتحرقت على محاولات مكررة. ده بالظبط اللي حصل في الصورة.</div>`
          : `<div class="result-box good"><b>النتيجة: نجاح + شفافية</b>الطلب اتعالج في 6.4 ثانية مع محاولة إضافية وتحويل للمزوّد البديل، والمستخدم شاف تقدماً من أول ثانية. مفيش «توقف».</div>`;
      return;
    }
    const [cls, txt] = steps[i];
    if (logEl) {
      const line = document.createElement('span');
      line.className = 'l ' + cls;
      line.textContent = '› ' + txt;
      logEl.appendChild(line);
      logEl.scrollTop = logEl.scrollHeight;
    }
    simTimers.push(setTimeout(() => stepAt(steps, i + 1), steps === BAD_STEPS ? 620 : 560));
  }
  if (segBad)
    segBad.addEventListener('click', () => {
      segBad.classList.add('on');
      segGood.classList.remove('on');
      runSim('bad');
    });
  if (segGood)
    segGood.addEventListener('click', () => {
      segGood.classList.add('on');
      segBad.classList.remove('on');
      runSim('good');
    });
  if (rerun)
    rerun.addEventListener('click', () => runSim(segGood.classList.contains('on') ? 'good' : 'bad'));

  /* ============ boot ============ */
  /* أول تحميل: نبني المشهد محلياً فوراً (بدون طابور) عشان الصفحة تفتح مليانة */
  (function bootScene() {
    const ch0 = chars.find((c) => c.id === ($('#charSel') && $('#charSel').value)) || chars[0];
    if (!ch0) return;
    buildSceneNow(
      ($('#subject') && $('#subject').value || '').trim() || 'مشهد كوميدي',
      $('#setting') ? $('#setting').value : 'قهوة شعبية',
      $('#genre') ? $('#genre').value : 'deadpan',
      $('#tone') ? $('#tone').value : 'مصري شعبي',
      $('#beats') ? parseInt($('#beats').value, 10) : 4,
      ch0
    );
  })();
  drawChart();
  drawPreview();
  if (logEl) runSim('bad');
})();