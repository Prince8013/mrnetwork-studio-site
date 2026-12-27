/* ============================================================
   MrNetwork Studio v6 — API Layer (MrAPI)
   طبقة اتصال قابلة للتهيئة: OpenAI-compatible / Anthropic / Gemini
   - لا مفتاح مكتوب داخل الكود: يُقرأ من localStorage أو من نافذة الإعدادات
   - محوّل (adapter) لكل مزوّد يرجّع نفس الشكل الموحّد
   - تصنيف أخطاء + مهلة عبر AbortController + قراءة Retry-After
   ============================================================ */
(function () {
  'use strict';

  var LS_KEY = 'mrnetwork.api.v2';

  var PROVIDERS = {
    openai: {
      ar: 'OpenAI-compatible',
      note: 'أي خدمة تتكلم صيغة /chat/completions — OpenAI، OpenRouter، Groq، Together، DeepSeek، Ollama، LM Studio.',
      endpoint: 'https://api.openai.com/v1',
      models: [
        { id: 'gpt-4o-mini', ar: 'GPT-4o mini', speed: 'سريع جداً', cost: 'منخفض', note: 'أفضل توازن سعر/سرعة للمشاهد القصيرة' },
        { id: 'gpt-4.1', ar: 'GPT-4.1', speed: 'متوسط', cost: 'متوسط', note: 'حوار أذكى والتزام أفضل بالتعليمات' },
        { id: 'gpt-4.1-mini', ar: 'GPT-4.1 mini', speed: 'سريع', cost: 'منخفض', note: 'بديل اقتصادي لـ4.1' },
        { id: 'llama-3.3-70b-versatile', ar: 'Llama 3.3 70B (Groq)', speed: 'فائق السرعة', cost: 'منخفض جداً', note: 'عبر Groq — أسرع استجابة' },
        { id: 'deepseek-chat', ar: 'DeepSeek Chat', speed: 'سريع', cost: 'منخفض جداً', note: 'عربي جيد وسعر منخفض' }
      ]
    },
    anthropic: {
      ar: 'Anthropic Messages',
      note: 'صيغة /v1/messages — Claude. يحتاج ترويسة anthropic-version.',
      endpoint: 'https://api.anthropic.com',
      models: [
        { id: 'claude-sonnet-4-20250514', ar: 'Claude Sonnet 4', speed: 'متوسط', cost: 'متوسط', note: 'أفضل صياغة كوميدية عربية' },
        { id: 'claude-3-5-haiku-20241022', ar: 'Claude 3.5 Haiku', speed: 'سريع', cost: 'منخفض', note: 'سريع ورخيص للمسودات' }
      ]
    },
    gemini: {
      ar: 'Google Gemini',
      note: 'صيغة :generateContent — Gemini. المفتاح يمرّ في query string.',
      endpoint: 'https://generativelanguage.googleapis.com',
      models: [
        { id: 'gemini-2.0-flash', ar: 'Gemini 2.0 Flash', speed: 'فائق السرعة', cost: 'منخفض جداً', note: 'الأسرع والأرخص' },
        { id: 'gemini-1.5-pro', ar: 'Gemini 1.5 Pro', speed: 'متوسط', cost: 'متوسط', note: 'سياق أطول ونص أعمق' }
      ]
    }
  };

  var DEFAULTS = {
    provider: 'openai',
    endpoint: '',
    apiKey: '',
    fallbackEnabled: false,
    fallbackProvider: '',
    fallbackEndpoint: '',
    fallbackApiKey: '',
    fallbackModel: '',
    model: 'gpt-4o-mini',
    timeout: 45000,
    temperature: 0.95,
    maxTokens: 1400,
    enabled: false
  };

  var cfg = null;

  function load() {
    if (cfg) return cfg;
    var base = {};
    for (var k in DEFAULTS) base[k] = DEFAULTS[k];
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        for (var j in saved) if (saved[j] !== undefined && saved[j] !== null) base[j] = saved[j];
      }
    } catch (e) {}
    if (!base.endpoint) base.endpoint = PROVIDERS[base.provider] ? PROVIDERS[base.provider].endpoint : '';
    cfg = base;
    return cfg;
  }

  function save(patch) {
    var c = load();
    for (var k in patch) c[k] = patch[k];
    try { localStorage.setItem(LS_KEY, JSON.stringify(c)); } catch (e) {}
    return c;
  }

  function reset() {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    cfg = null;
    return load();
  }

  function isLive() {
    var c = load();
    return !!(c.enabled && c.apiKey && c.apiKey.length > 8 && c.endpoint);
  }

  function status() {
    var c = load();
    return {
      live: isLive(),
      provider: c.provider,
      providerAr: PROVIDERS[c.provider] ? PROVIDERS[c.provider].ar : c.provider,
      model: c.model,
      endpoint: c.endpoint,
      fallbackEnabled: !!c.fallbackEnabled,
      fallbackEndpoint: c.fallbackEndpoint || '',
      hasFallbackKey: !!c.fallbackApiKey,
      hasKey: !!c.apiKey,
      keyHint: c.apiKey ? c.apiKey.slice(0, 4) + '…' + c.apiKey.slice(-4) : '',
      timeout: c.timeout
    };
  }

  /* ---------------- error classification ---------------- */
  function classify(status, err, bodyText) {
    var msg = '';
    if (bodyText) {
      try {
        var j = JSON.parse(bodyText);
        msg = (j.error && (j.error.message || j.error.type)) || j.message || '';
      } catch (e) { msg = String(bodyText).slice(0, 180); }
    }
    if (err && err.name === 'AbortError') {
      return { kind: 'timeout', retryable: true, ar: 'انتهت المهلة قبل رد المزوّد', detail: 'الطلب أُلغي بعد ' + Math.round(load().timeout / 1000) + ' ثانية' };
    }
    if (err && (err.name === 'TypeError' || /Failed to fetch|NetworkError|Load failed/i.test(err.message || ''))) {
      return { kind: 'network', retryable: true, ar: 'تعذّر الوصول للمزوّد (شبكة أو CORS)', detail: 'تحقّق من الاتصال ومن سماح المزوّد بالطلبات من المتصفح' };
    }
    if (status === 429) return { kind: 'rate', retryable: true, ar: 'تجاوزت حد الطلبات (429)', detail: msg || 'المزوّد يطلب التمهّل' };
    if (status === 408) return { kind: 'timeout', retryable: true, ar: 'المزوّد لم يستجب في الوقت (408)', detail: msg };
    if (status >= 500) return { kind: 'server', retryable: true, ar: 'خطأ من جهة المزوّد (' + status + ')', detail: msg || 'عطل مؤقت عند المزوّد' };
    if (status === 401) return { kind: 'auth', retryable: false, ar: 'المفتاح غير صالح أو منتهي (401)', detail: msg || 'راجع المفتاح في الإعدادات' };
    if (status === 403) return { kind: 'auth', retryable: false, ar: 'المفتاح لا يملك صلاحية على هذا الموديل (403)', detail: msg };
    if (status === 404) return { kind: 'badrequest', retryable: false, ar: 'المسار أو اسم الموديل غير موجود (404)', detail: msg || 'راجع الـendpoint واسم الموديل' };
    if (status === 400 || status === 422) return { kind: 'badrequest', retryable: false, ar: 'طلب غير صالح (' + status + ')', detail: msg };
    return { kind: 'unknown', retryable: false, ar: 'خطأ غير متوقع' + (status ? ' (' + status + ')' : ''), detail: msg || (err && err.message) || '' };
  }

  function parseRetryAfter(res) {
    if (!res || !res.headers) return 0;
    var v = res.headers.get('retry-after') || res.headers.get('x-ratelimit-reset-requests');
    if (!v) return 0;
    var n = parseFloat(v);
    if (!isNaN(n) && n < 1000) return Math.round(n * 1000);
    var d = Date.parse(v);
    if (!isNaN(d)) return Math.max(0, d - Date.now());
    return 0;
  }

  /* ---------------- adapters ---------------- */
  function buildRequest(c, messages, opts) {
    var sys = '';
    var msgs = [];
    messages.forEach(function (m) {
      if (m.role === 'system') sys += (sys ? '\n\n' : '') + m.content;
      else msgs.push(m);
    });
    var temp = opts.temperature != null ? opts.temperature : c.temperature;
    var maxTok = opts.maxTokens || c.maxTokens;
    var url, headers, body;

    if (c.provider === 'anthropic') {
      url = c.endpoint.replace(/\/+$/, '') + '/v1/messages';
      headers = {
        'content-type': 'application/json',
        'x-api-key': c.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      };
      body = { model: c.model, max_tokens: maxTok, temperature: temp, messages: msgs };
      if (sys) body.system = sys;
    } else if (c.provider === 'gemini') {
      var base = c.endpoint.replace(/\/+$/, '');
      url = base + '/v1beta/models/' + encodeURIComponent(c.model) + ':generateContent?key=' + encodeURIComponent(c.apiKey);
      headers = { 'content-type': 'application/json' };
      body = {
        contents: msgs.map(function (m) {
          return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
        }),
        generationConfig: { temperature: temp, maxOutputTokens: maxTok }
      };
      if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    } else {
      url = c.endpoint.replace(/\/+$/, '') + '/chat/completions';
      headers = { 'content-type': 'application/json', authorization: 'Bearer ' + c.apiKey };
      body = { model: c.model, messages: messages, temperature: temp, max_tokens: maxTok };
    }
    return { url: url, headers: headers, body: body };
  }

  function extract(c, json) {
    if (!json) return '';
    if (c.provider === 'anthropic') {
      if (Array.isArray(json.content)) {
        return json.content.filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('\n').trim();
      }
      return '';
    }
    if (c.provider === 'gemini') {
      var cand = (json.candidates || [])[0];
      if (cand && cand.content && Array.isArray(cand.content.parts)) {
        return cand.content.parts.map(function (p) { return p.text || ''; }).join('').trim();
      }
      return '';
    }
    var ch = (json.choices || [])[0];
    if (ch && ch.message) return String(ch.message.content || '').trim();
    return '';
  }

  function usageOf(c, json) {
    if (!json) return null;
    if (c.provider === 'anthropic') return json.usage || null;
    if (c.provider === 'gemini') return json.usageMetadata || null;
    return json.usage || null;
  }

  /* ---------------- قاطع الدائرة + عدّاد الجلسة ---------------- */
  /* 3 إخفاقات متتالية (قابلة لإعادة المحاولة) = توقف 60 ثانية قبل أي محاولة جديدة،
     بدل ما نضرب المزوّد وهو واقع. النجاح بيفتح الدائرة من جديد. */
  var BREAKER_LIMIT = 3;
  var BREAKER_COOLDOWN = 60000;
  var breaker = { fails: 0, openUntil: 0, lastKind: '' };
  var session = { calls: 0, ok: 0, fail: 0, tokens: 0, fallbackHits: 0, fallbackReason: '' };

  function originOf(url) {
    try { return new URL(url).origin; } catch (e) { return ''; }
  }

  /* ---------------- المزوّد البديل ----------------
     مقفول افتراضياً. مفتاح المزوّد الأساسي عمره ما بيتبعت لعنوان بدومين تاني:
     الطلب على دومين مختلف لازم يكون له مفتاحه الخاص (ومش نفس مفتاح الأساسي).
     إعادة استخدام مفتاح الأساسي مسموحة بس لو العنوان البديل على نفس الدومين. */
  function fallbackConfig(c) {
    if (!c.fallbackEnabled) return { cfg: null, reason: 'off' };
    var fbEndpoint = (c.fallbackEndpoint || '').trim();
    if (!fbEndpoint) return { cfg: null, reason: 'no-endpoint' };
    var o1 = originOf(fbEndpoint), o2 = originOf(c.endpoint || '');
    var sameOrigin = !!o1 && o1 === o2;
    var key = (c.fallbackApiKey || '').trim();
    if (!sameOrigin) {
      if (key.length < 8) return { cfg: null, reason: 'needs-own-key' };
      if (key === (c.apiKey || '').trim()) return { cfg: null, reason: 'same-key' };
    }
    var fb = {};
    for (var k in c) fb[k] = c[k];
    fb.endpoint = fbEndpoint;
    fb.provider = c.fallbackProvider || c.provider;
    fb.model = c.fallbackModel || c.model;
    fb.apiKey = sameOrigin ? (key || c.apiKey) : key;
    fb.fallbackEnabled = false;
    fb.fallbackEndpoint = '';
    fb.fallbackApiKey = '';
    return { cfg: fb, reason: sameOrigin ? 'same-origin' : 'own-credential' };
  }

  function breakerOpen() { return breaker.openUntil > Date.now(); }

  function noteOk(usage) {
    session.ok++;
    breaker.fails = 0;
    breaker.openUntil = 0;
    var t = usage ? (usage.total_tokens || usage.totalTokenCount || 0) : 0;
    if (t) session.tokens += t;
  }

  function noteFail(err) {
    session.fail++;
    if (err && err.retryable) {
      breaker.fails++;
      breaker.lastKind = err.kind || '';
      if (breaker.fails >= BREAKER_LIMIT) breaker.openUntil = Date.now() + BREAKER_COOLDOWN;
    }
  }

  function stats() {
    return {
      calls: session.calls,
      ok: session.ok,
      fail: session.fail,
      tokens: session.tokens,
      fallbackHits: session.fallbackHits,
      fallbackReason: session.fallbackReason || '',
      breakerOpen: breakerOpen(),
      openFor: breakerOpen() ? Math.ceil((breaker.openUntil - Date.now()) / 1000) : 0,
      consecutiveFails: breaker.fails,
      limit: BREAKER_LIMIT
    };
  }

  /* ---------------- محاولة واحدة على مزوّد واحد ---------------- */
  function attempt(c, opts) {
    var req = buildRequest(c, opts.messages, opts);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, c.timeout);
    if (opts.signal) {
      if (opts.signal.aborted) ctrl.abort();
      else opts.signal.addEventListener('abort', function () { ctrl.abort(); });
    }
    var t0 = performance.now();

    return fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(req.body),
      signal: ctrl.signal
    }).then(function (res) {
      return res.text().then(function (txt) {
        if (!res.ok) {
          var info = classify(res.status, null, txt);
          info.status = res.status;
          info.retryAfter = parseRetryAfter(res);
          throw info;
        }
        var json;
        try { json = JSON.parse(txt); } catch (e) {
          throw { kind: 'unknown', retryable: false, ar: 'رد المزوّد ليس JSON صالحاً', detail: txt.slice(0, 160) };
        }
        var text = extract(c, json);
        if (!text) {
          throw { kind: 'unknown', retryable: false, ar: 'رد فارغ من الموديل', detail: 'المزوّد رجّع 200 بدون نص' };
        }
        return {
          ok: true,
          text: text,
          provider: c.provider,
          model: c.model,
          ms: Math.round(performance.now() - t0),
          usage: usageOf(c, json)
        };
      });
    }).catch(function (err) {
      if (err && err.kind) throw err;
      throw classify(0, err, '');
    }).then(function (r) {
      clearTimeout(timer);
      return r;
    }, function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  /* ---------------- main call ---------------- */
  /* opts: {messages, temperature, maxTokens, signal, onProgress} */
  function call(opts) {
    var c = load();
    if (!isLive()) {
      return Promise.reject({
        kind: 'demo',
        retryable: false,
        ar: 'الموقع في وضع Demo — مفيش مفتاح API مضبوط',
        detail: 'افتح «الإعدادات والاتصال» وضع مفتاحك لتشغيل النموذج الحقيقي'
      });
    }
    if (breakerOpen()) {
      return Promise.reject({
        kind: 'circuit',
        retryable: false,
        ar: 'قاطع الدائرة مفتوح — ' + Math.ceil((breaker.openUntil - Date.now()) / 1000) + ' ثانية باقية',
        detail: 'آخر ' + BREAKER_LIMIT + ' محاولات فشلت، فبنستنى بدل ما نضرب المزوّد وهو واقع.'
      });
    }
    session.calls++;
    return attempt(c, opts).then(function (r) {
      noteOk(r.usage);
      return r;
    }).catch(function (err) {
      var fbInfo = fallbackConfig(c);
      if (err && err.retryable && fbInfo.cfg) {
        return attempt(fbInfo.cfg, opts).then(function (r2) {
          session.fallbackHits++;
          session.fallbackReason = fbInfo.reason;
          noteOk(r2.usage);
          r2.fallback = true;
          r2.endpoint = fbInfo.cfg.endpoint;
          return r2;
        }).catch(function (e2) {
          noteFail(e2);
          throw e2;
        });
      }
      if (err && err.retryable && fbInfo.reason && fbInfo.reason !== 'off') {
        session.fallbackReason = fbInfo.reason; // مقفول/ناقص — السبب بيتعرض في الواجهة
      }
      noteFail(err);
      throw err;
    });
  }

  /* ---------------- test connection ---------------- */
  function test() {
    var t0 = performance.now();
    return call({
      messages: [
        { role: 'system', content: 'أنت مساعد اختبار. أجب بكلمتين فقط.' },
        { role: 'user', content: 'اكتب: الاتصال ناجح' }
      ],
      maxTokens: 24,
      temperature: 0
    }).then(function (r) {
      return { ok: true, text: r.text, ms: r.ms, model: r.model, provider: r.provider, usage: r.usage };
    }).catch(function (e) {
      return { ok: false, error: e, ms: Math.round(performance.now() - t0) };
    });
  }

  /* ---------------- streaming (SSE) ---------------- */
  /* يبني طلب البث لكل مزوّد: OpenAI stream:true / Anthropic stream:true / Gemini streamGenerateContent?alt=sse */
  function buildStreamRequest(c, messages, opts) {
    var base = buildRequest(c, messages, opts);
    var url = base.url, body = base.body;
    if (c.provider === 'anthropic') {
      body.stream = true;
    } else if (c.provider === 'gemini') {
      url = url.replace(':generateContent', ':streamGenerateContent');
      url += (url.indexOf('?') > -1 ? '&' : '?') + 'alt=sse';
    } else {
      body.stream = true;
    }
    return { url: url, headers: base.headers, body: body };
  }

  /* يحوّل حدث SSE واحد إلى الشكل الموحّد {delta, done, usage} */
  function parseSSEChunk(c, data) {
    if (data === '[DONE]') return { done: true };
    var j;
    try { j = JSON.parse(data); } catch (e) { return null; }
    if (c.provider === 'anthropic') {
      if (j.type === 'content_block_delta' && j.delta && j.delta.text) return { delta: j.delta.text };
      if (j.type === 'message_delta' && j.usage) return { usage: j.usage };
      if (j.type === 'message_stop') return { done: true };
      if (j.type === 'error' && j.error) return { error: j.error.message || 'خطأ بث من Anthropic' };
      return null;
    }
    if (c.provider === 'gemini') {
      var cand = (j.candidates || [])[0];
      var t = '';
      if (cand && cand.content && Array.isArray(cand.content.parts)) {
        t = cand.content.parts.map(function (p) { return p.text || ''; }).join('');
      }
      return { delta: t, usage: j.usageMetadata };
    }
    var ch = (j.choices || [])[0];
    var d = ch && ch.delta ? (ch.delta.content || '') : '';
    return { delta: d, usage: j.usage };
  }

  /* opts: {messages, temperature, maxTokens, signal, onDelta, idleTimeout} */
  function stream(opts) {
    var c = load();
    if (!isLive()) {
      return Promise.reject({
        kind: 'demo', retryable: false,
        ar: 'الموقع في وضع Demo — مفيش مفتاح API مضبوط',
        detail: 'افتح «الإعدادات والاتصال» وضع مفتاحك لتشغيل البث الحقيقي'
      });
    }
    var req = buildStreamRequest(c, opts.messages, opts);
    var ctrl = new AbortController();
    var idle = opts.idleTimeout || 20000;
    var timer = null;
    function resetIdle() { if (timer) clearTimeout(timer); timer = setTimeout(function () { ctrl.abort(); }, idle); }
    if (opts.signal) {
      if (opts.signal.aborted) ctrl.abort();
      else opts.signal.addEventListener('abort', function () { ctrl.abort(); });
    }
    var t0 = performance.now();
    var ttfb = 0, chunks = 0, text = '', usage = null, buf = '';
    resetIdle();

    return fetch(req.url, {
      method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (txt) {
          var info = classify(res.status, null, txt);
          info.status = res.status;
          info.retryAfter = parseRetryAfter(res);
          throw info;
        });
      }
      /* المزوّد لا يدعم البث → fallback لطلب عادي */
      if (!res.body || !res.body.getReader) {
        return res.text().then(function (txt) {
          var j;
          try { j = JSON.parse(txt); } catch (e) { throw { kind: 'unknown', retryable: false, ar: 'رد غير صالح من المزوّد', detail: txt.slice(0, 160) }; }
          var full = extract(c, j);
          if (!full) throw { kind: 'unknown', retryable: false, ar: 'رد فارغ من الموديل', detail: '' };
          if (opts.onDelta) opts.onDelta(full);
          return { ok: true, text: full, usage: usageOf(c, j), ms: Math.round(performance.now() - t0), ttfb: 0, chunks: 1, model: c.model, provider: c.provider, streamed: false };
        });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder();

      function handleEvent(block) {
        var lines = block.split('\n');
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i];
          if (line.indexOf('data:') !== 0) continue;
          var data = line.slice(5).trim();
          if (!data) continue;
          var ev = parseSSEChunk(c, data);
          if (!ev) continue;
          if (ev.error) throw { kind: 'server', retryable: true, ar: 'خطأ بث من المزوّد', detail: ev.error };
          if (ev.usage) usage = ev.usage;
          if (ev.delta) {
            if (!ttfb) ttfb = Math.round(performance.now() - t0);
            chunks++;
            text += ev.delta;
            if (opts.onDelta) opts.onDelta(ev.delta);
          }
        }
      }
      function finish() {
        if (timer) clearTimeout(timer);
        if (!text) throw { kind: 'unknown', retryable: false, ar: 'رد فارغ من الموديل', detail: 'البث انتهى بدون نص' };
        return { ok: true, text: text, usage: usage, ms: Math.round(performance.now() - t0), ttfb: ttfb, chunks: chunks, model: c.model, provider: c.provider, streamed: true };
      }
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) { if (buf.trim()) handleEvent(buf); buf = ''; return finish(); }
          resetIdle();
          buf += dec.decode(r.value, { stream: true });
          var parts = buf.split('\n\n');
          buf = parts.pop();
          for (var i = 0; i < parts.length; i++) handleEvent(parts[i]);
          return pump();
        });
      }
      return pump();
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.kind) throw err;
      throw classify(0, err, '');
    });
  }

  window.MrAPI = {
    PROVIDERS: PROVIDERS,
    DEFAULTS: DEFAULTS,
    load: load,
    save: save,
    reset: reset,
    isLive: isLive,
    status: status,
    call: call,
    stream: stream,
    test: test,
    stats: stats,
    fallbackConfig: fallbackConfig,
    classify: classify
  };
})();
