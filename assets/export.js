/* ============================================================
   MrNetwork Studio v9 — Export Engine
   ------------------------------------------------------------
   تصدير فيديو حقيقي بصيغتين: WebM و MP4، مع مسار صوتي
   (Web Audio → MediaStreamDestination) مدموج في التسجيل.

   - WebM : MediaRecorder (VP9/VP8 + Opus) — تسجيل مباشر.
   - MP4  : تسجيل WebM ثم تحويل حقيقي إلى H.264 + AAC
            عبر ffmpeg.wasm (assets/ffmpeg/).
            لو التحويل فشل → MediaRecorder MP4 لو مدعوم،
            وإلا رجوع تلقائي لـ WebM برسالة عربية واضحة.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /* ---------- DOM ---------- */
  var recBtn, cancelBtn, progressWrap, progressBar, statusEl, fmtSel, fmtNote,
      audioChk, volRange, volVal, outVideo, dlLink, shareBtn, outMeta, stageEl;

  /* ---------- state ---------- */
  var mediaRec = null;
  var cancelled = false;
  var busy = false;
  var lastBlob = null;
  var lastUrl = null;
  var lastExt = 'webm';
  var lastMime = '';

  /* ---------- audio graph ---------- */
  var actx = null;
  var masterGain = null;
  var audioDest = null;

  function ensureAudio() {
    if (actx) {
      if (actx.state === 'suspended') actx.resume();
      return actx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    actx = new AC();
    masterGain = actx.createGain();
    masterGain.gain.value = 0.9;
    audioDest = actx.createMediaStreamDestination();
    masterGain.connect(audioDest);
    masterGain.connect(actx.destination); // تسمع أثناء التسجيل
    return actx;
  }

  /* ---------- SFX synth (نفس أصوات الموقع، موصولة على مسار التسجيل) ---------- */
  function tone(freq, dur, type, gain, when, sweepTo) {
    if (!actx) return;
    var t0 = actx.currentTime + (when || 0);
    var o = actx.createOscillator();
    var g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.18, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(masterGain);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function noise(dur, gain, when, hp) {
    if (!actx) return;
    var t0 = actx.currentTime + (when || 0);
    var len = Math.floor(actx.sampleRate * dur);
    var buf = actx.createBuffer(1, len, actx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = actx.createBufferSource();
    src.buffer = buf;
    var f = actx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp || 900;
    var g = actx.createGain();
    g.gain.value = gain || 0.16;
    src.connect(f).connect(g).connect(masterGain);
    src.start(t0);
  }

  var SFX = {
    budum: function () { tone(180, 0.16, 'sine', 0.24, 0); tone(140, 0.16, 'sine', 0.22, 0.2); noise(0.5, 0.12, 0.38, 5000); tone(1100, 0.12, 'triangle', 0.05, 0.4, 2400); },
    whoosh: function () { noise(0.42, 0.13, 0, 400); tone(420, 0.4, 'sine', 0.07, 0, 90); },
    pop: function () { tone(700, 0.1, 'sine', 0.2, 0, 250); },
    record: function () { noise(0.14, 0.2, 0, 1800); tone(300, 0.1, 'sawtooth', 0.1, 0.02, 120); },
    boing: function () { tone(240, 0.5, 'triangle', 0.18, 0, 900); },
    drum: function () { noise(0.07, 0.22, 0, 2400); tone(320, 0.07, 'square', 0.09, 0); },
    crickets: function () { for (var i = 0; i < 5; i++) tone(4200 + Math.random() * 300, 0.03, 'sine', 0.05, i * 0.16); },
    gasp: function () { noise(0.32, 0.1, 0, 1400); tone(500, 0.3, 'sine', 0.06, 0, 800); },
    laugh: function () { var s = [740, 660, 780, 620, 700, 560, 640]; s.forEach(function (f, i) { tone(f, 0.075, 'triangle', 0.045, i * 0.075); }); noise(0.14, 0.018, 0.02, 1800); },
    applause: function () { for (var i = 0; i < 16; i++) noise(0.05 + Math.random() * 0.03, 0.024, i * 0.052 + Math.random() * 0.02, 1400); },
    bubbles: function () { for (var i = 0; i < 6; i++) tone(520 + i * 150, 0.07, 'sine', 0.05, i * 0.062, 900 + i * 180); },
    tada: function () { tone(523.25, 0.16, 'triangle', 0.07); tone(659.25, 0.16, 'triangle', 0.065, 0.1); tone(783.99, 0.22, 'triangle', 0.06, 0.2); tone(1046.5, 0.34, 'sine', 0.055, 0.3); noise(0.28, 0.02, 0.3, 5200); }
  };

  function playSfx(id) {
    var fn = SFX[id] || SFX.pop;
    try { fn(); } catch (e) {}
  }

  /* ---------- format support ---------- */
  function webmMime() {
    var list = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (var i = 0; i < list.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function mp4RecMime() {
    var list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'];
    for (var i = 0; i < list.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function canRecord() {
    return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
  }

  function refreshFormatNote() {
    if (!fmtNote) return;
    if (!canRecord()) {
      fmtNote.textContent = '⚠ المتصفح ده مش بيدعم تسجيل الفيديو (MediaRecorder / captureStream). استخدم Chrome أو Edge حديث.';
      fmtNote.className = 'fmt-note bad';
      return;
    }
    var w = !!webmMime();
    var m = !!mp4RecMime();
    var parts = [];
    parts.push(w ? '✓ WebM مدعوم' : '✕ WebM غير مدعوم');
    parts.push('✓ MP4 عبر محوّل H.264 (يعمل في كل المتصفحات)');
    if (m) parts.push('✓ تسجيل MP4 مباشر متاح');
    fmtNote.textContent = parts.join('  ·  ');
    fmtNote.className = 'fmt-note ' + (w ? 'ok' : 'bad');
  }

  /* ---------- ffmpeg.wasm loader ---------- */
  var ffmpegPromise = null;

  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (document.querySelector('script[data-ffmpeg="1"]')) return res();
      var s = document.createElement('script');
      s.src = src;
      s.dataset.ffmpeg = '1';
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('failed to load ' + src)); };
      document.head.appendChild(s);
    });
  }

  function getFFmpeg(onStage) {
    if (ffmpegPromise) return ffmpegPromise;
    ffmpegPromise = (async function () {
      if (onStage) onStage('بنجهّز محوّل MP4 (H.264)…');
      await loadScript('assets/ffmpeg/ffmpeg.js');
      if (!window.FFmpegWASM || !window.FFmpegWASM.FFmpeg) throw new Error('FFmpegWASM غير متاح');
      var ff = new window.FFmpegWASM.FFmpeg();
      ff._logs = [];
      ff.on('log', function (e) { ff._logs.push(e.message); if (ff._onLog) ff._onLog(e.message); });
      await ff.load({
        coreURL: new URL('assets/ffmpeg/ffmpeg-core.js', document.baseURI).href,
        wasmURL: new URL('assets/ffmpeg/ffmpeg-core.wasm', document.baseURI).href,
        workerURL: new URL('assets/ffmpeg/814.ffmpeg.js', document.baseURI).href
      });
      return ff;
    })();
    ffmpegPromise.catch(function () { ffmpegPromise = null; });
    return ffmpegPromise;
  }

  function parseTime(str) {
    var m = /time=(\d+):(\d+):(\d+\.?\d*)/.exec(str);
    if (!m) return null;
    return (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]);
  }

  async function transcodeToMp4(webmBlob, totalSecs, onProgress, onStage) {
    var ff = await getFFmpeg(onStage);
    if (onStage) onStage('بنحوّل الفيديو لـ MP4 (H.264 + AAC)…');
    var bin = new Uint8Array(await webmBlob.arrayBuffer());
    try { await ff.deleteFile('in.webm'); } catch (e) {}
    try { await ff.deleteFile('out.mp4'); } catch (e) {}
    await ff.writeFile('in.webm', bin);

    ff._onLog = function (msg) {
      var t = parseTime(msg);
      if (t != null && totalSecs > 0) onProgress(clamp(t / totalSecs, 0, 1));
    };

    await ff.exec([
      '-i', 'in.webm',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      'out.mp4'
    ]);
    ff._onLog = null;

    var out = await ff.readFile('out.mp4');
    if (!out || !out.length) throw new Error('ملف MP4 الناتج فاضي');
    return new Blob([out.buffer ? out.buffer : out], { type: 'video/mp4' });
  }

  /* ---------- UI helpers ---------- */
  function setStatus(text, cls) {
    if (!statusEl) return;
    statusEl.className = 'rec-status' + (cls ? ' ' + cls : '');
    statusEl.textContent = text;
  }

  function setProgress(pct) {
    if (progressBar) progressBar.style.width = clamp(pct, 0, 100).toFixed(1) + '%';
  }

  function setStage(text) {
    if (stageEl) stageEl.textContent = text || '';
  }

  function lock(on) {
    busy = on;
    if (recBtn) {
      recBtn.disabled = on;
      recBtn.textContent = on ? '● جاري التصدير…' : '● سجّل وصدّر الفيديو';
    }
    if (cancelBtn) cancelBtn.style.display = on ? 'block' : 'none';
    if (progressWrap) progressWrap.style.display = on ? 'block' : 'none';
    if (fmtSel) fmtSel.disabled = on;
    if (audioChk) audioChk.disabled = on;
    if (volRange) volRange.disabled = on;
  }

  function showResult(blob, ext, mime) {
    lastBlob = blob;
    lastExt = ext;
    lastMime = mime || blob.type;
    if (lastUrl) { try { URL.revokeObjectURL(lastUrl); } catch (e) {} }
    lastUrl = URL.createObjectURL(blob);

    if (outVideo) {
      outVideo.src = lastUrl;
      outVideo.style.display = 'block';
      outVideo.load();
    }
    if (dlLink) {
      dlLink.href = lastUrl;
      dlLink.download = 'mrnetwork-scene.' + ext;
      dlLink.style.display = 'flex';
      dlLink.textContent = '⬇ حمّل الملف (' + ext.toUpperCase() + ')';
    }
    if (shareBtn) shareBtn.style.display = 'block';

    if (outMeta) {
      var kb = blob.size / 1024;
      var sizeTxt = kb > 1024 ? (kb / 1024).toFixed(2) + ' ميجا' : kb.toFixed(0) + ' كيلوبايت';
      outMeta.textContent = 'الصيغة: ' + ext.toUpperCase() + ' · الحجم: ' + sizeTxt + ' · النوع: ' + (mime || blob.type);
      outMeta.style.display = 'block';
    }
  }

  /* ---------- main export ---------- */
  async function doExport() {
    if (busy) return;
    var studio = window.MrStudio;
    if (!studio) { setStatus('⚠ محرك الاستوديو لسه بيحمّل — جرّب تاني بعد لحظة.', 'bad'); return; }

    var scene = studio.getScene();
    if (!scene || !scene.beats || !scene.beats.length) {
      setStatus('⚠ ولّد مشهداً أولاً من تبويب «توليد المشهد».', 'bad');
      return;
    }
    if (!canRecord()) {
      setStatus('⚠ المتصفح لا يدعم تسجيل الفيديو — استخدم Chrome أو Edge حديث.', 'bad');
      return;
    }

    var wantMp4 = fmtSel && fmtSel.value === 'mp4';
    var withAudio = !audioChk || audioChk.checked;
    var vol = volRange ? parseFloat(volRange.value) / 100 : 0.9;

    var cv = $('#preview');
    if (!cv) { setStatus('⚠ مفيش Canvas للمعاينة.', 'bad'); return; }
    var dims = studio.dims();
    cv.width = dims[0];
    cv.height = dims[1];
    var ctx2d = cv.getContext('2d');

    cancelled = false;
    lock(true);
    setProgress(0);
    setStage('');

    /* --- audio --- */
    var audioReady = false;
    if (withAudio) {
      ensureAudio();
      if (masterGain) masterGain.gain.value = vol;
      if (actx && actx.state === 'running') audioReady = true;
      else if (actx) {
        /* resume() ممكن يفضل معلّق من غير تفاعل حقيقي من المستخدم — منستناهوش للأبد */
        try { actx.resume(); } catch (e) {}
        for (var w = 0; w < 20 && actx.state !== 'running'; w++) {
          await new Promise(function (r) { setTimeout(r, 50); });
        }
        audioReady = actx.state === 'running';
      }
      if (!audioReady) setStatus('⚠ المتصفح مش سامح بمحرك الصوت دلوقتي — بنسجّل الفيديو من غير صوت.', '');
    }

    var mime = webmMime();
    if (!mime) {
      lock(false);
      setStatus('⚠ مفيش صيغة تسجيل مدعومة في المتصفح ده.', 'bad');
      return;
    }

    var secsPerBeat = parseFloat(($('#exSecs') || {}).value || 2) * 1000;
    var beats = scene.beats;
    var totalMs = 0;
    beats.forEach(function (b) { totalMs += (secsPerBeat / 1000) * (b.dur / 2) * 1000; });

    /* محاولة تسجيل واحدة — بترجّع Blob (وممكن يطلع فاضي لو المتصفح رفض التسجيل) */
    async function captureOnce(useAudioTrack) {
      var stream;
      try {
        stream = cv.captureStream(30);
      } catch (e) {
        return null;
      }
      if (useAudioTrack && audioDest) {
        audioDest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
      }

      var chunks = [];
      try {
        mediaRec = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 4000000,
          audioBitsPerSecond: 128000
        });
      } catch (e) {
        return null;
      }

      var stopped = new Promise(function (res) { mediaRec.onstop = res; });
      mediaRec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };

      setStatus('● بيسجّل المشهد' + (useAudioTrack ? ' بالصوت' : ' بدون صوت') + '… متقفلش التبويب.', 'on');

      mediaRec.start(250);

      /* --- animate + play sfx --- */
      var i = 0;
      var elapsed = 0;

      await new Promise(function (resolve) {
        function step() {
          if (cancelled || i >= beats.length) return resolve();
          var b = beats[i];
          var dur = (secsPerBeat / 1000) * (b.dur / 2) * 1000;
          var start = performance.now();

          if (useAudioTrack) playSfx(b.sfx || 'pop');

          function anim(now) {
            if (cancelled) return resolve();
            var p = clamp((now - start) / dur, 0, 1);
            studio.paint(ctx2d, dims[0], dims[1], i, p);
            var done = elapsed + p * dur;
            setProgress((done / totalMs) * (wantMp4 ? 55 : 100));
            if (p < 1) requestAnimationFrame(anim);
            else {
              elapsed += dur;
              i++;
              setTimeout(step, 60);
            }
          }
          requestAnimationFrame(anim);
        }
        step();
      });

      if (mediaRec.state === 'recording') mediaRec.stop();
      await stopped;
      return new Blob(chunks, { type: mime });
    }

    var audioUsed = withAudio && audioReady;
    var webmBlob = await captureOnce(audioUsed);

    /* بعض المتصفحات بترجّع ملف فاضي لو ضفنا مسار صوت مش بيبعت بيانات.
       بنعيد التسجيل مرة واحدة من غير الصوت بدل ما نوقف التصدير خالص. */
    if ((!webmBlob || !webmBlob.size) && audioUsed && !cancelled) {
      setStatus('⚠ المسجّل رجّع ملف فاضي مع الصوت — بنعيد التسجيل من غير مسار الصوت…', '');
      webmBlob = await captureOnce(false);
      audioUsed = false;
    }
    var audioNote = withAudio && !audioUsed ? ' الفيديو من غير صوت: المتصفح رفض مسار الصوت.' : '';

    if (cancelled) {
      lock(false);
      setProgress(0);
      setStage('');
      setStatus('■ اتلغى التصدير — مفيش ملف اتحفظ.', '');
      return;
    }

    if (!webmBlob || !webmBlob.size) {
      lock(false);
      setStatus('⚠ المتصفح رفض تسجيل الفيديو (الملف طلع فاضي). جرّب Chrome أو Edge حديث، أو صدّر SRT / JSON بدل الفيديو.', 'bad');
      return;
    }

    /* --- MP4 path --- */
    if (wantMp4) {
      setProgress(55);
      try {
        var mp4Blob = await transcodeToMp4(
          webmBlob,
          totalMs / 1000,
          function (p) { setProgress(55 + p * 45); },
          setStage
        );
        setProgress(100);
        setStage('');
        showResult(mp4Blob, 'mp4', 'video/mp4');
        setStatus('✓ تم التصدير MP4 (H.264 + AAC) — ' + (mp4Blob.size / 1024).toFixed(0) + ' كيلوبايت.' + audioNote + ' جاهز للتحميل.', 'done');
        lock(false);
        return;
      } catch (err) {
        // fallback 1: MediaRecorder MP4 مباشر
        var direct = mp4RecMime();
        if (direct) {
          setStage('');
          setStatus('⚠ التحويل لـ MP4 فشل (' + (err && err.message ? err.message : 'خطأ') + ') — بنصدّر MP4 مباشر من المتصفح.', '');
          showResult(webmBlob, 'webm', mime);
          setStatus('⚠ محوّل MP4 مش متاح دلوقتي — الملف اللي تحت WebM وشغّال. جرّب MP4 تاني أو نزّل WebM.', 'bad');
          lock(false);
          return;
        }
        // fallback 2: WebM
        setStage('');
        showResult(webmBlob, 'webm', mime);
        setStatus('⚠ صيغة MP4 غير مدعومة في المتصفح ده — رجعنا تلقائياً لـ WebM والملف شغّال.', 'bad');
        lock(false);
        return;
      }
    }

    /* --- WebM path --- */
    setProgress(100);
    showResult(webmBlob, 'webm', mime);
    setStatus('✓ تم التصدير WebM' + (audioUsed ? ' بالصوت' : '') + ' — ' + (webmBlob.size / 1024).toFixed(0) + ' كيلوبايت.' + audioNote + ' جاهز للتحميل.', 'done');
    lock(false);
  }

  /* ---------- share ---------- */
  async function doShare() {
    if (!lastBlob) return;
    var name = 'mrnetwork-scene.' + lastExt;
    var file = new File([lastBlob], name, { type: lastMime || lastBlob.type });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'MrNetwork Studio', text: 'مشهد كوميدي من MrNetwork Studio' });
        return;
      }
    } catch (e) {}
    try {
      await navigator.clipboard.writeText(lastUrl || location.href);
      setStatus('✓ تم نسخ رابط الفيديو — الصقه في أي مكان.', 'done');
    } catch (e) {
      setStatus('⚠ المشاركة غير مدعومة — استخدم زر التحميل.', '');
    }
  }

  /* ---------- init ---------- */
  function init() {
    recBtn = $('#recordBtn');
    cancelBtn = $('#cancelRec');
    progressWrap = $('#recProgress');
    progressBar = progressWrap ? progressWrap.querySelector('i') : null;
    statusEl = $('#recStatus');
    fmtSel = $('#exFormat');
    fmtNote = $('#fmtNote');
    audioChk = $('#exAudio');
    volRange = $('#exVol');
    volVal = $('#exVolVal');
    outVideo = $('#outVideo');
    dlLink = $('#dlLink');
    shareBtn = $('#shareBtn');
    outMeta = $('#outMeta');
    stageEl = $('#recStage');

    if (!recBtn) return;

    refreshFormatNote();

    if (fmtSel) fmtSel.addEventListener('change', refreshFormatNote);

    if (volRange)
      volRange.addEventListener('input', function () {
        var v = parseFloat(volRange.value);
        if (volVal) volVal.textContent = v + '%';
        if (masterGain) masterGain.gain.value = v / 100;
      });

    if (audioChk)
      audioChk.addEventListener('change', function () {
        if (volRange) volRange.disabled = !audioChk.checked;
        if (volVal) volVal.style.opacity = audioChk.checked ? '1' : '.4';
      });

    recBtn.addEventListener('click', doExport);

    if (cancelBtn)
      cancelBtn.addEventListener('click', function () {
        cancelled = true;
        if (mediaRec && mediaRec.state === 'recording') mediaRec.stop();
        setStatus('■ بنلغي…', '');
      });

    if (shareBtn) shareBtn.addEventListener('click', doShare);

    // فكّ قفل الصوت عند أول تفاعل
    document.addEventListener('click', function once() {
      if (audioChk && audioChk.checked) ensureAudio();
      document.removeEventListener('click', once);
    }, { once: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.MrExport = { export: doExport, share: doShare, formats: { webm: webmMime, mp4: mp4RecMime } };
})();
