/* 选题领航 topic-pilot —— MVP v1.4
 * 链路：PDF → 逐篇抽取 → 矩阵 → 缺口 → 选题 → 导出
 * v1.1：刷新恢复、非 JSON 重试、分批、选题补足、重算回滚、中止、缓存提示
 * v1.2：选题失败不再静默通过；样例不覆盖真实运行；选题最多补三轮，凑不齐就报错
 */
(function () {
  'use strict';

  var P = window.TP_PROMPTS;
  var SAMPLE = window.SAMPLE;

  var PRICES = { deepseek: 1.0, openrouter: 5.0, openai: 15.0, custom: 1.0 };
  var CONF_NOTE = '置信度说明：高＝多数文献一致支持该判断；中＝部分支持，存在反例；低＝仅个别线索。这不是统计意义上的置信度。';
  var CACHE_KEY = 'tp.cache.v1';

  var state = {
    route: 'home',
    mode: 'sample',
    config: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', key: '', model: 'deepseek-chat' },
    connected: false,
    direction: '',
    dirText: '',
    files: [],
    papers: [],
    failed: [],
    gaps: [],
    topics: [],
    prev: null,
    changedIds: [],
    openIds: {},
    selectedRef: null,
    tokens: { in: 0, out: 0 },
    elapsed: 0,
    startedAt: 0,
    abort: false,
    restored: false
  };

  /* ============================ 工具 ============================ */

  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function fmtSize(n) {
    if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function money(v) { return '¥' + v.toFixed(2); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function stamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  }
  function shortLabel(label) {
    var parts = String(label).split('·');
    return parts.length > 1 ? parts[0] + '·' + parts[1] : String(label).slice(0, 10);
  }
  function gapLabel(id) { return '缺口' + String(id).replace(/^G/, ''); }
  function topicLabel(id) { return '建议选题' + String(id).replace(/^T/, ''); }
  function costOf() { return (state.tokens.in + state.tokens.out) / 1000000 * (PRICES[state.config.provider] || 1) * 1.6; }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  function modal(title, html, actions) {
    var box = $('modal-box');
    box.innerHTML = '<h3>' + esc(title) + '</h3><div class="body">' + html + '</div>' +
      '<div class="foot">' + (actions || []).map(function (a, i) {
        return '<button class="btn ' + (a.primary ? 'primary' : '') + '" data-mi="' + i + '">' + esc(a.label) + '</button>';
      }).join('') + '</div>';
    $('modal').classList.add('show');
    $$('#modal-box .foot button').forEach(function (b) {
      b.onclick = function () {
        var a = actions[+b.dataset.mi];
        closeModal();
        if (a && a.onClick) a.onClick();
      };
    });
  }
  function closeModal() { $('modal').classList.remove('show'); }

  function showPage(name) {
    state.route = name;
    ['home', 'run', 'result', 'failed'].forEach(function (p) {
      var el = $('page-' + p);
      if (el) el.classList.toggle('hidden', p !== name);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function parseJson(text) {
    if (!text) throw { code: 'empty', message: '模型返回空内容' };
    var t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) t = t.slice(a, b + 1);
    try { return JSON.parse(t); }
    catch (e) { throw { code: 'json', message: '返回内容不是合法 JSON' }; }
  }

  function pool(items, limit, worker) {
    return new Promise(function (resolve) {
      if (!items.length) { resolve([]); return; }
      var i = 0, active = 0, done = 0, results = new Array(items.length);
      function launch() {
        while (active < limit && i < items.length) {
          (function (idx) {
            active++;
            Promise.resolve().then(function () { return worker(items[idx], idx); })
              .then(function (r) { results[idx] = r; })
              .catch(function (e) { results[idx] = { __error: e }; })
              .then(function () {
                active--; done++;
                if (done === items.length) resolve(results); else launch();
              });
          })(i++);
        }
      }
      launch();
    });
  }

  /* ============================ 模型调用 ============================ */

  async function chat(system, user, maxTokens, temperature) {
    var cfg = state.config;
    if (!cfg.key) throw { code: 'auth', message: '还没填 API Key' };
    if (!cfg.baseUrl) throw { code: 'config', message: '还没填接口地址' };
    var url = cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions';
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 120000);
    var res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
        body: JSON.stringify({
          model: cfg.model,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          temperature: temperature == null ? 0.2 : temperature,
          max_tokens: maxTokens || 2000
        }),
        signal: ctrl.signal
      });
    } catch (e) {
      clearTimeout(timer);
      throw { code: 'network', message: '连不上接口：检查网络、接口地址，或该服务是否允许浏览器直连' };
    }
    clearTimeout(timer);

    if (res.status === 401) throw { code: 'auth', message: 'Key 无效（401），检查是否复制完整' };
    if (res.status === 403) throw { code: 'auth', message: '没有权限（403），检查 Key 的额度或模型权限' };
    if (res.status === 429) throw { code: 'rate', message: '被限流（429）' };
    if (!res.ok) {
      var body = '';
      try { body = await res.text(); } catch (e2) { }
      throw { code: 'http', message: '接口返回 ' + res.status + (body ? '：' + body.slice(0, 120) : '') };
    }
    var data;
    try { data = await res.json(); } catch (e3) { throw { code: 'json', message: '接口返回的不是 JSON' }; }
    var c = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!c) throw { code: 'empty', message: '模型没有返回内容' };

    if (data.usage) {
      state.tokens.in += data.usage.prompt_tokens || 0;
      state.tokens.out += data.usage.completion_tokens || 0;
    } else {
      // 有些兼容端点不返回 usage，按字符数粗估，至少让计数不是 0
      state.tokens.in += Math.round((system.length + user.length) / 2);
      state.tokens.out += Math.round(String(c).length / 2);
    }
    return c;
  }

  function isRetryable(err) {
    return err && (err.code === 'rate' || err.code === 'network' || err.code === 'http' || err.code === 'json' || err.code === 'empty');
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  async function chatRetry(system, user, maxTokens, temperature) {
    var lastErr;
    for (var i = 0; i < 3; i++) {
      try { return await chat(system, user, maxTokens, temperature); }
      catch (e) {
        lastErr = e;
        if (!isRetryable(e)) throw e;
        if (i < 2) await sleep(i === 0 ? 1000 : 4000);
      }
    }
    throw lastErr;
  }

  /* 调用 + 解析 + 解析失败重试一次（AC-13） */
  async function chatJson(system, user, maxTokens, temperature) {
    var raw = await chatRetry(system, user, maxTokens, temperature);
    try {
      return parseJson(raw);
    } catch (e) {
      raw = await chat(system, user, maxTokens, temperature);
      return parseJson(raw);
    }
  }

  /* ============================ PDF 解析 ============================ */

  var PDF_VER = '3.11.174';
  var CDNS = [
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDF_VER + '/build/',
    'https://unpkg.com/pdfjs-dist@' + PDF_VER + '/build/'
  ];

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('脚本加载失败：' + src)); };
      document.head.appendChild(s);
    });
  }

  async function ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    var lastErr;
    for (var i = 0; i < CDNS.length; i++) {
      try {
        await loadScript(CDNS[i] + 'pdf.min.js');
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = CDNS[i] + 'pdf.worker.min.js';
        return window.pdfjsLib;
      } catch (e) { lastErr = e; }
    }
    throw { code: 'pdfjs', message: '解析库加载失败，检查网络或换一个网络环境' };
  }

  async function readPdf(file) {
    var lib = await ensurePdfJs();
    var buf = await file.arrayBuffer();
    var doc = await lib.getDocument({ data: buf }).promise;
    var parts = [], total = 0;
    var max = Math.min(doc.numPages, 20);
    for (var i = 1; i <= max; i++) {
      var page = await doc.getPage(i);
      var tc = await page.getTextContent();
      var s = tc.items.map(function (it) { return it.str; }).join(' ');
      parts.push(s);
      total += s.length;
      if (total > 9000) break;
    }
    return parts.join('\n').replace(/[ \t]+/g, ' ');
  }

  /* ============================ 缓存 ============================ */

  function fingerprint(f) { return f.name + '|' + f.size + '|' + (f.lastModified || 0); }

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeCache(map) {
    try {
      var keys = Object.keys(map);
      if (keys.length > 200) keys.slice(0, keys.length - 200).forEach(function (k) { delete map[k]; });
      localStorage.setItem(CACHE_KEY, JSON.stringify(map));
    } catch (e) { /* 配额满或禁用，忽略 */ }
  }
  function cacheGet(fp) { var m = readCache(); return m[fp] || null; }
  function cachePut(fp, row) { var m = readCache(); m[fp] = row; writeCache(m); }

  var STORAGE_OK = (function () {
    try { localStorage.setItem('__tp', '1'); localStorage.removeItem('__tp'); return true; }
    catch (e) { return false; }
  })();

  function saveConfig() {
    if (!STORAGE_OK) return;
    try { localStorage.setItem('tp.config', JSON.stringify(state.config)); } catch (e) { }
  }
  function loadConfig() {
    if (!STORAGE_OK) return;
    try {
      var c = JSON.parse(localStorage.getItem('tp.config') || 'null');
      if (c && c.baseUrl) {
        state.config = c;
        $('provider').value = c.provider || 'deepseek';
        $('baseUrl').value = c.baseUrl;
        $('model').value = c.model || '';
        $('apiKey').value = c.key || '';
      }
    } catch (e) { }
  }

  function saveRun() {
    if (!STORAGE_OK) return;
    if (state.mode === 'sample') return; // 样例不覆盖真实运行
    try {
      localStorage.setItem('tp.lastRun', JSON.stringify({
        at: Date.now(),
        mode: state.mode,
        dirText: state.dirText,
        papers: state.papers,
        failed: state.failed,
        gaps: state.gaps,
        topics: state.topics,
        tokens: state.tokens,
        elapsed: state.elapsed
      }));
    } catch (e) { }
  }
  function loadRun() {
    if (!STORAGE_OK) return null;
    try {
      var r = JSON.parse(localStorage.getItem('tp.lastRun') || 'null');
      return r && r.papers && r.papers.length ? r : null;
    } catch (e) { return null; }
  }

  /* ============================ 首页 ============================ */

  function initHome() {
    $('brand-home').onclick = function () { showPage('home'); };
    $('btn-sample').onclick = openSample;
    $('preview-open').onclick = openSample;
    $$('.gcard[data-open]').forEach(function (c) { c.onclick = openSample; });

    $('btn-own').onclick = function () {
      $('form-area').classList.remove('hidden');
      $('btn-own').classList.add('hidden');
      $('form-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    $('provider').onchange = function () {
      var map = {
        deepseek: ['https://api.deepseek.com/v1', 'deepseek-chat'],
        openrouter: ['https://openrouter.ai/api/v1', 'deepseek/deepseek-chat'],
        openai: ['https://api.openai.com/v1', 'gpt-4o-mini'],
        custom: ['', '']
      };
      var v = this.value;
      $('baseUrl').value = map[v][0];
      $('model').value = map[v][1];
      state.config.provider = v;
      resetConnection('换服务商后要重新测试连接');
      updateEstimate();
    };

    ['apiKey', 'baseUrl', 'model'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        syncConfig();
        if (state.connected) { state.connected = false; setTestStatus('', '配置已改动，请重新测试连接'); }
        updateStart();
      });
    });

    $('btn-key-eye').onclick = function () {
      var inp = $('apiKey');
      var on = inp.type === 'password';
      inp.type = on ? 'text' : 'password';
      this.textContent = on ? '隐藏' : '显示';
    };

    $('btn-key-help').onclick = function () {
      modal('怎么拿到 API Key', [
        '<p>工具不替你付费，调用费用由你自己的 Key 承担。一次 20 篇大致几毛到一块钱。</p>',
        '<ul>',
        '<li><b>DeepSeek</b>：platform.deepseek.com 注册，在「API keys」新建，复制 <span class="mono">sk-</span> 开头那串。</li>',
        '<li><b>OpenRouter</b>：openrouter.ai 登录，在「Keys」新建，充少量即可；它对浏览器直连最友好。</li>',
        '</ul>',
        '<p>没有 Key 也能看样例，首页的样例结果不需要任何配置。</p>'
      ].join(''), [{ label: '知道了', primary: true }]);
    };

    $('btn-test').onclick = async function () {
      syncConfig();
      if (!state.config.baseUrl) { setTestStatus('danger', '请先填接口地址（在高级设置里）'); return; }
      if (!state.config.model) { setTestStatus('danger', '请先填模型名（在高级设置里）'); return; }
      if (!state.config.key) { setTestStatus('danger', '先填 API Key'); return; }

      var btn = this;
      btn.disabled = true;
      btn.textContent = '测试中…';
      setTestStatus('', '正在发一个最小请求…');
      try {
        await chat('你是连通性测试助手。', '只回复两个字：可用', 8, 0);
        state.connected = true;
        saveConfig();
        setTestStatus('ok', '连接成功，模型 ' + state.config.model + ' 可用');
      } catch (e) {
        state.connected = false;
        setTestStatus('danger', e.message || '连接失败');
      } finally {
        btn.disabled = false;
        btn.textContent = '测试连接';
        updateStart();
      }
    };

    var dir = $('direction');
    dir.oninput = function () {
      state.direction = this.value;
      $('char-count').textContent = this.value.length + ' / 200';
      $('char-count').style.color = this.value.length > 200 ? 'var(--danger)' : '';
      updateStart();
    };
    $$('.chip[data-dir]').forEach(function (c) {
      c.onclick = function () {
        dir.value = c.dataset.dir;
        dir.dispatchEvent(new Event('input'));
      };
    });

    var dz = $('dropzone');
    var fi = $('file-input');
    dz.onclick = function () { fi.click(); };
    dz.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    dz.ondragover = function (e) { e.preventDefault(); dz.classList.add('hover'); };
    dz.ondragleave = function () { dz.classList.remove('hover'); };
    dz.ondrop = function (e) { e.preventDefault(); dz.classList.remove('hover'); addFiles(e.dataTransfer.files); };
    fi.onchange = function () { addFiles(this.files); this.value = ''; };

    $('btn-start').onclick = function () { startRun('own'); };

    syncConfig();
    resetConnection('');
    updateEstimate();
    updateStart();
  }

  function syncConfig() {
    state.config.key = $('apiKey').value.trim();
    state.config.baseUrl = $('baseUrl').value.trim();
    state.config.model = $('model').value.trim();
  }

  function resetConnection(msg) {
    state.connected = false;
    setTestStatus('', msg || '');
    updateStart();
  }

  function setTestStatus(kind, text) {
    var el = $('test-status');
    el.className = 'notice' + (kind ? ' ' + kind : '');
    el.textContent = text || '尚未测试。会真的发一个最小请求，花不到一分钱。';
  }

  function addFiles(fileList) {
    var incoming = Array.prototype.slice.call(fileList || []);
    var notPdf = 0, over = 0, dup = 0, big = 0;
    incoming.forEach(function (f) {
      var isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      if (!isPdf) { notPdf++; return; }
      if (state.files.length >= 60) { over++; return; }
      if (f.size > 20 * 1024 * 1024) { big++; return; }
      if (state.files.some(function (x) { return x.name === f.name && x.size === f.size; })) { dup++; return; }
      state.files.push(f);
    });
    renderFiles(); updateEstimate(); updateStart();
    if (notPdf) toast('只收 PDF，' + notPdf + ' 个非 PDF 没有收进来');
    if (over) toast('一次最多 60 篇，多出的 ' + over + ' 个没有收进来');
    if (big) toast(big + ' 个文件超过 20 MB，没有收进来');
    if (dup) toast('已忽略 ' + dup + ' 个重复文件');
  }

  function renderFiles() {
    $('filelist').innerHTML = state.files.map(function (f, i) {
      return '<div class="fileitem"><span class="name">' + esc(f.name) + '</span>' +
        '<span class="size">' + fmtSize(f.size) + '</span>' +
        '<button class="rm" data-i="' + i + '" title="移除">×</button></div>';
    }).join('');
    $$('#filelist .rm').forEach(function (b) {
      b.onclick = function () {
        state.files.splice(+b.dataset.i, 1);
        renderFiles(); updateEstimate(); updateStart();
      };
    });
    $('file-count').textContent = state.files.length ? '已选 ' + state.files.length + ' 篇' : '';
  }

  function updateEstimate() {
    var n = state.files.length;
    if (!n) {
      $('est-count').textContent = '0 篇';
      $('est-token').textContent = '—';
      $('est-cost').textContent = '—';
      $('est-time').textContent = '—';
      return;
    }
    var tokens = n * 6000 + 18000;
    var cost = tokens / 1000000 * (PRICES[state.config.provider] || 1) * 1.6;
    $('est-count').textContent = n + ' 篇';
    $('est-token').textContent = (tokens / 1000).toFixed(0) + 'k';
    $('est-cost').textContent = money(cost);
    $('est-time').textContent = '约 ' + Math.max(1, Math.ceil(n * 0.4)) + ' 分钟';
  }

  function updateStart() {
    var reason = '';
    if (!state.connected) reason = '先完成接口配置并点「测试连接」';
    else if (!state.direction.trim()) reason = '填写研究方向';
    else if (state.direction.length > 200) reason = '研究方向超过 200 字';
    else if (!state.files.length) reason = '至少选 1 篇文献';
    $('btn-start').disabled = !!reason;
    $('start-tip').textContent = reason || '逐篇抽取用 5 路并发，可随时中止';
  }

  /* ============================ 样例 ============================ */

  function openSample() {
    state.mode = 'sample';
    state.restored = false;
    state.dirText = SAMPLE.direction;
    state.papers = SAMPLE.papers.slice();
    state.failed = SAMPLE.failed.slice();
    state.gaps = SAMPLE.gaps.slice();
    state.topics = SAMPLE.topics.slice();
    state.prev = null;
    state.changedIds = [];
    state.openIds = { G1: true };
    state.tokens = { in: 124500, out: 8600 };
    state.elapsed = 468;
    renderResult();
    showPage('result');
  }

  /* ============================ 运行 ============================ */

  async function startRun(mode) {
    if (mode !== 'own') return openSample();
    syncConfig();
    if (!state.connected) { toast('先测试连接'); return; }

    state.mode = 'own';
    state.dirText = state.direction.trim();
    state.papers = [];
    state.failed = [];
    state.gaps = [];
    state.topics = [];
    state.prev = null;
    state.changedIds = [];
    state.openIds = {};
    state.tokens = { in: 0, out: 0 };
    state.startedAt = Date.now();
    state.abort = false;

    showPage('run');
    renderSkeleton();

    var total = state.files.length;
    var done = 0;
    var okCount = 0;

    var total = state.files.length;
    var done = 0;
    var okCount = 0;

    async function worker(file, idx) {
      var id = 'p' + pad(idx + 1);
      try {
        var fp = fingerprint(file);
        var cached = cacheGet(fp);
        var row;
        if (cached) {
          row = cached;
          row.id = id;
          row.label = row.label || file.name.replace(/\.pdf$/i, '');
        } else {
          var text = await readPdf(file);
          if (!text || text.replace(/\s/g, '').length < 200) {
            throw { code: 'notext', message: '读不出文字，可能是扫描件' };
          }
          var obj = await chatJson(P.extractSystem, P.extractUser(state.dirText, file.name, text.slice(0, 8000)), 700, 0.1);
          row = {
            id: id,
            label: file.name.replace(/\.pdf$/i, ''),
            object: obj.object || '未提及',
            data: obj.data || '未提及',
            method: obj.method || '未提及',
            finding: obj.finding || '未提及',
            limitation: obj.limitation || '未提及',
            chars: text.length
          };
          cachePut(fp, row);
        }
        state.papers.push(row);
        okCount++;
        fillRow(row);
      } catch (err) {
        state.failed.push({ id: id, label: file.name, reason: err.message || '解析失败' });
        markFailedRow(id, err.message || '解析失败');
      } finally {
        done++;
        $('run-done').textContent = done;
        $('bar').style.width = Math.round(done / total * 100) + '%';
        $('run-token').textContent = ((state.tokens.in + state.tokens.out) / 1000).toFixed(0) + 'k';
        $('run-left').textContent = done < total ? '约 ' + Math.ceil((total - done) * 0.4) + ' 分钟' : '收尾中';
        saveRun();
      }
    }

    // F6：20 篇一批，批内 5 路并行，批间串行
    for (var b = 0; b < state.files.length; b += 20) {
      if (state.abort) break;
      var chunk = state.files.slice(b, b + 20);
      await pool(chunk, 5, function (file, i) { return worker(file, b + i); });
    }

    state.papers.sort(function (a, bb) { return a.id < bb.id ? -1 : a.id > bb.id ? 1 : 0; });

    if (state.abort) return;

    if (!okCount) {
      showFailed('一篇都没能解析。多半是 PDF 是扫描件，或者接口不可用。');
      return;
    }

    try {
      $('run-phase').textContent = '归纳缺口';
      await runSynthesis();
      if (state.abort) return;
      $('run-phase').textContent = '生成选题';
      await runTopics();
    } catch (e) {
      if (state.abort) return;
      showFailed(e.message || '合成阶段失败');
      return;
    }

    state.elapsed = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));
    renderResult();
    showPage('result');
    if (state.papers.length < 8) toast('有效文献少于 8 篇，结论只能当方向参考');
  }

  async function runSynthesis() {
    var rows = state.papers.map(function (p) {
      return { id: p.id, 文献: p.label, 研究对象: p.object, 数据: p.data, 方法: p.method, 结论: p.finding, 局限: p.limitation };
    });
    var valid = rows.map(function (r) { return r.id; });
    var gaps = null;

    for (var attempt = 0; attempt < 2 && !gaps; attempt++) {
      var obj = await chatJson(P.gapSystem, P.gapUser(state.dirText, rows), 3000, 0.3);
      var list = Array.isArray(obj.gaps) ? obj.gaps : [];
      var cleaned = list.map(function (g, i) {
        var refs = (Array.isArray(g.refs) ? g.refs : []).filter(function (r) { return valid.indexOf(r) >= 0; });
        return {
          id: 'G' + (i + 1),
          type: g.type || '数据缺口',
          claim: g.claim || '',
          evidence: g.evidence || '',
          refs: refs,
          implication: g.implication || '',
          queries: Array.isArray(g.queries) ? g.queries.slice(0, 3) : [],
          confidence: g.confidence === '高' || g.confidence === '低' ? g.confidence : '中'
        };
      }).filter(function (g) { return g.refs.length > 0 && g.claim; });

      var dropped = list.length - cleaned.length;
      if (dropped > 0 && attempt === 0) { toast('有 ' + dropped + ' 条缺口引用了不存在的编号，正在重试'); continue; }
      gaps = cleaned;
      if (dropped > 0) toast('已丢弃 ' + dropped + ' 条无法溯源的缺口');
    }

    if (!gaps || !gaps.length) throw { code: 'gaps', message: '没能生成有效缺口，可换个模型再试' };

    if (gaps.length < 5) {
      try {
        var raw2 = await chatJson(P.gapSystem, P.gapUser(state.dirText, rows) + '\n\n再补充 3 条，类型不要重复。', 3000, 0.4);
        var more = (raw2.gaps || []).map(function (g, i) {
          var refs = (Array.isArray(g.refs) ? g.refs : []).filter(function (r) { return valid.indexOf(r) >= 0; });
          return {
            id: '', type: g.type || '数据缺口', claim: g.claim || '', evidence: g.evidence || '',
            refs: refs, implication: g.implication || '',
            queries: Array.isArray(g.queries) ? g.queries.slice(0, 3) : [],
            confidence: g.confidence === '高' || g.confidence === '低' ? g.confidence : '中'
          };
        }).filter(function (g) { return g.refs.length > 0 && g.claim; });
        gaps = gaps.concat(more);
      } catch (e) { /* 补跑失败就用现有的 */ }
    }

    gaps = gaps.slice(0, 8).map(function (g, i) { g.id = 'G' + (i + 1); return g; });
    state.gaps = gaps;
    state.openIds = {}; state.openIds[gaps[0].id] = true;
  }

  function mapTopics(arr) {
    return (arr || []).map(function (t) {
      return {
        id: '',
        gapId: t.gapId,
        title: t.title || '',
        question: t.question || '',
        hypothesis: t.hypothesis || '',
        dataSource: t.dataSource || '',
        method: t.method || '',
        novelty: t.novelty || '',
        risk: t.risk || '',
        feas: {
          data: clamp(t.feas && t.feas.data),
          method: clamp(t.feas && t.feas.method),
          effort: clamp(t.feas && t.feas.effort)
        }
      };
    }).filter(function (t) {
      return t.title && state.gaps.some(function (g) { return g.id === t.gapId; });
    });
  }

  async function fetchTopics(gaps) {
    var brief = gaps.map(function (g) { return { id: g.id, type: g.type, claim: g.claim }; });
    var obj = await chatJson(P.topicSystem, P.topicUser(state.dirText, brief), 4000, 0.4);
    return mapTopics(obj.topics);
  }

  async function runTopics() {
    var all = [];
    var rounds = 0;
    while (rounds < 3) {
      var missing = state.gaps.filter(function (g) {
        return all.filter(function (t) { return t.gapId === g.id; }).length < 2;
      });
      if (!missing.length) break;
      var got = await fetchTopics(missing);
      all = all.concat(got);
      rounds++;
      if (!got.length) break;
    }

    var final = [];
    state.gaps.forEach(function (g) {
      final = final.concat(all.filter(function (t) { return t.gapId === g.id; }).slice(0, 2));
    });
    final.forEach(function (t, i) { t.id = 'T' + (i + 1); });

    var short = state.gaps.filter(function (g) {
      return final.filter(function (t) { return t.gapId === g.id; }).length < 2;
    }).length;
    if (short) throw { code: 'topics', message: '有 ' + short + ' 个缺口没能生成 2 个选题，重试后仍未凑齐' };
    state.topics = final;
  }

  function clamp(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return 3;
    return Math.min(5, Math.max(1, n));
  }

  function renderSkeleton() {
    $('run-title').textContent = '正在分析你上传的文献';
    $('run-dir').textContent = state.dirText;
    $('run-total').textContent = state.files.length;
    $('run-done').textContent = '0';
    $('run-left').textContent = '约 ' + Math.max(1, Math.ceil(state.files.length * 0.4)) + ' 分钟';
    $('run-token').textContent = '0';
    $('run-phase').textContent = '解析 PDF 并逐篇抽取';
    $('bar').style.width = '0%';
    $('run-tbody').innerHTML = state.files.map(function (f, i) {
      return '<tr class="pending" data-id="p' + pad(i + 1) + '"><td>' + esc(f.name) + '</td>' +
        '<td><span class="bar"></span></td><td><span class="bar"></span></td><td><span class="bar"></span></td>' +
        '<td><span class="bar"></span></td><td><span class="bar"></span></td></tr>';
    }).join('');
  }

  function fillRow(p) {
    var tr = document.querySelector('#run-tbody tr[data-id="' + p.id + '"]');
    if (!tr) return;
    tr.classList.remove('pending');
    tr.innerHTML = '<td>' + esc(p.label) + '</td><td>' + esc(p.object) + '</td><td>' + esc(p.data) +
      '</td><td>' + esc(p.method) + '</td><td>' + esc(p.finding) + '</td><td>' + esc(p.limitation) + '</td>';
  }

  function markFailedRow(id, reason) {
    var tr = document.querySelector('#run-tbody tr[data-id="' + id + '"]');
    if (!tr) return;
    tr.classList.remove('pending');
    tr.classList.add('failed');
    tr.innerHTML = '<td colspan="6">✕ ' + esc(reason) + '（已跳过，不影响其余篇目）</td>';
  }

  function cancelRun() {
    if (state.route !== 'run') return;
    modal('要中止吗', '<p>已经解析完成的篇目会留在本地缓存，下次直接复用，不重复花钱。</p>', [
      { label: '继续跑', primary: true },
      {
        label: '中止', onClick: function () {
          state.abort = true;
          showPage('home');
          toast('已中止，缓存保留');
        }
      }
    ]);
  }

  /* ============================ 结果渲染 ============================ */

  function renderResult() {
    var total = state.papers.length + state.failed.length;
    $('sum-dir').textContent = state.dirText || '（未填写研究方向）';
    $('sum-meta').textContent = total + ' 篇 · 成功 ' + state.papers.length + ' 篇 · 用时 ' +
      Math.floor(state.elapsed / 60) + ' 分 ' + (state.elapsed % 60) + ' 秒 · ' + state.config.model +
      ' · ' + ((state.tokens.in + state.tokens.out) / 1000).toFixed(0) + 'k token · ' + money(costOf());

    $('small-banner').classList.toggle('hidden', state.papers.length >= 8);
    $('sample-banner').classList.toggle('hidden', state.mode !== 'sample');

    var demo = $('demo-banner');
    if (!STORAGE_OK) {
      demo.textContent = '本浏览器不支持本地缓存（或已被禁用），刷新后需要重跑，结果也不会自动保存。';
      demo.classList.remove('hidden');
    } else if (state.restored) {
      demo.textContent = '已恢复上次结果（' + state.papers.length + ' 篇）。要续跑剩余篇目，请重新选择同一批文件。';
      demo.classList.remove('hidden');
    } else {
      demo.classList.add('hidden');
    }

    saveRun();
    renderGaps();
    renderMatrix();
    updateToolbar();
  }

  function gapRefChip(id) {
    var p = null;
    for (var i = 0; i < state.papers.length; i++) if (state.papers[i].id === id) { p = state.papers[i]; break; }
    return '<span class="refchip" data-ref="' + id + '" title="' + esc(p ? p.label : id) + '">' + id + ' ' +
      esc(p ? shortLabel(p.label) : '') + '</span>';
  }

  function renderGaps() {
    $('gaps-list').innerHTML = state.gaps.map(function (g) {
      var topics = state.topics.filter(function (t) { return t.gapId === g.id; });
      var open = state.openIds[g.id] ? ' open' : '';
      var changed = state.changedIds.indexOf(g.id) >= 0;
      return '<div class="gap' + open + '" data-gap="' + g.id + '">' +
        '<div class="gap-head">' +
          '<div class="gap-top"><span class="gap-id">' + gapLabel(g.id) + '</span>' +
            '<span class="badge type">' + esc(g.type) + '</span>' +
            '<span class="badge ' + (g.confidence === '高' ? 'ok' : g.confidence === '中' ? '' : 'gray') + '" title="' + esc(CONF_NOTE) + '">置信度 ' + esc(g.confidence) + '</span>' +
            (changed ? '<span class="badge warn">已更新</span>' : '') +
          '</div>' +
          '<p class="gap-claim">' + esc(g.claim) + '</p>' +
          '<div class="gap-foot"><span class="caret">▸</span> 依据与选题（' + topics.length + ' 个）· 涉及 ' + g.refs.length + ' 篇文献</div>' +
        '</div>' +
        '<div class="gap-body">' +
          '<div class="evidence">' + esc(g.evidence) + '</div>' +
          '<div class="kv"><span class="k">为什么算缺口</span>' + esc(g.implication) + '</div>' +
          '<div class="kv"><span class="k">涉及文献</span>' + g.refs.map(gapRefChip).join('') + '</div>' +
          '<div class="kv"><span class="k">自查检索式</span><div class="queries">' + g.queries.map(function (q) {
            return '<span class="query">' + esc(q) + '</span>';
          }).join('') + '</div></div>' +
          '<div class="topics">' + topics.map(renderTopic).join('') + '</div>' +
          '<div class="gap-actions"><button class="btn sm ghost" data-copy="' + g.id + '">复制本条</button></div>' +
        '</div>' +
      '</div>';
    }).join('');

    $$('#gaps-list .gap-head').forEach(function (h) {
      h.onclick = function () {
        var card = h.parentNode;
        card.classList.toggle('open');
        state.openIds[card.dataset.gap] = card.classList.contains('open');
      };
    });
    $$('#gaps-list .refchip').forEach(function (c) {
      c.onclick = function (e) { e.stopPropagation(); jumpToRef(c.dataset.ref); };
    });
    $$('#gaps-list [data-copy]').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); copyText(gapMarkdown(b.dataset.copy)); };
    });
  }

  function renderTopic(t) {
    return '<div class="topic"><h4><span class="badge gray">' + topicLabel(t.id) + '</span> ' + esc(t.title) + '</h4>' +
      '<p class="q">研究问题：' + esc(t.question) + '</p>' +
      '<p class="q">核心假设：' + esc(t.hypothesis) + '</p>' +
      '<div class="grid">' +
        '<div><span class="k">数据来源：</span>' + esc(t.dataSource) + '</div>' +
        '<div><span class="k">研究方法：</span>' + esc(t.method) + '</div>' +
        '<div><span class="k">创新点：</span>' + esc(t.novelty) + '</div>' +
        '<div><span class="k">主要风险：</span>' + esc(t.risk) + '</div>' +
      '</div>' +
      '<div class="feas"><span class="pill">数据可得 ' + t.feas.data + '/5</span>' +
      '<span class="pill">方法可控 ' + t.feas.method + '/5</span>' +
      '<span class="pill">工作量 ' + t.feas.effort + '/5（越高越重）</span></div></div>';
  }

  function renderMatrix() {
    $('matrix-tbody').innerHTML = state.papers.map(function (p) {
      return '<tr data-id="' + p.id + '"><td class="mono">' + esc(p.id) + '</td><td>' + esc(p.label) + '</td>' +
        ['object', 'data', 'method', 'finding', 'limitation'].map(function (f) {
          return '<td contenteditable="true" data-field="' + f + '">' + esc(p[f]) + '</td>';
        }).join('') + '</tr>';
    }).join('') + state.failed.map(function (f) {
      return '<tr class="failed" data-id="' + f.id + '"><td class="mono">' + esc(f.id) + '</td><td>' +
        esc(f.label) + '</td><td colspan="5">✕ ' + esc(f.reason) + '</td></tr>';
    }).join('');

    if (state.selectedRef) {
      var tr = document.querySelector('#matrix-tbody tr[data-id="' + state.selectedRef + '"]');
      if (tr) tr.classList.add('selected');
    }

    $$('#matrix-tbody td[contenteditable="true"]').forEach(function (td) {
      td.oninput = function () {
        var tr = td.parentNode;
        var p = state.papers.filter(function (x) { return x.id === tr.dataset.id; })[0];
        if (!p) return;
        p[td.dataset.field] = td.textContent.trim();
        tr.classList.add('edited');
        updateToolbar();
      };
      td.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); td.blur(); } };
    });
  }

  function jumpToRef(id) {
    $('layer-matrix').classList.remove('hidden');
    $('btn-toggle-matrix').textContent = '收起文献矩阵';
    state.selectedRef = id;
    $$('#matrix-tbody tr.selected').forEach(function (t) { t.classList.remove('selected'); });
    var tr = document.querySelector('#matrix-tbody tr[data-id="' + id + '"]');
    if (!tr) { toast('矩阵里没有 ' + id); return; }
    tr.classList.add('selected');
    tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function updateToolbar() {
    var edited = $$('#matrix-tbody tr.edited').length;
    $('btn-recalc').disabled = edited === 0 || state.mode === 'sample';
    $('btn-undo').disabled = !state.prev;
    $('recalc-tip').textContent = state.mode === 'sample'
      ? '样例不能重算；换成自己的文献后可用'
      : (edited ? '已修改 ' + edited + ' 行，重算只重跑合成与选题（2 次调用）' : '矩阵未修改；点开任意单元格即可编辑');
  }

  async function doRecalc() {
    if (state.mode === 'sample') return;
    var overlay = $('recalc');
    overlay.classList.add('show');
    $('recalc-text').textContent = '正在重算缺口…';
    var snap = { gaps: JSON.parse(JSON.stringify(state.gaps)), topics: JSON.parse(JSON.stringify(state.topics)) };
    try {
      await runSynthesis();
      $('recalc-text').textContent = '正在重算选题…';
      await runTopics();
      var changed = [];
      state.gaps.forEach(function (g, i) {
        var old = snap.gaps[i];
        if (!old || old.confidence !== g.confidence || old.evidence !== g.evidence) changed.push(g.id);
      });
      state.prev = snap;
      state.changedIds = changed;
      overlay.classList.remove('show');
      renderResult();
      $('gaps-list').scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(changed.length ? '重算完成：' + changed.map(gapLabel).join('、') + ' 有更新' : '重算完成：没有条目发生变化');
    } catch (e) {
      state.gaps = snap.gaps;
      state.topics = snap.topics;
      overlay.classList.remove('show');
      renderResult();
      toast('重算失败：' + (e.message || '接口异常') + '，已回到重算前的结果');
    }
  }

  function doUndo() {
    if (!state.prev) return;
    state.gaps = state.prev.gaps;
    state.topics = state.prev.topics;
    state.prev = null;
    state.changedIds = [];
    renderResult();
    toast('已撤销上一次重算');
  }

  /* ============================ 导出 ============================ */

  function cell(v) { return String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\n/g, ' '); }

  function gapMarkdown(id) {
    var g = state.gaps.filter(function (x) { return x.id === id; })[0];
    if (!g) return '';
    var topics = state.topics.filter(function (t) { return t.gapId === id; });
    var L = ['## ' + gapLabel(g.id) + '（' + g.type + '，置信度 ' + g.confidence + '）', '', g.claim, ''];
    L.push('- 依据：' + g.evidence);
    L.push('- 涉及文献：' + g.refs.join('、'));
    L.push('- 为什么算缺口：' + g.implication);
    L.push('- 自查检索式：' + g.queries.join('；'));
    topics.forEach(function (t) {
      L.push('', '### ' + topicLabel(t.id) + '　' + t.title, '');
      L.push('- 研究问题：' + t.question);
      L.push('- 核心假设：' + t.hypothesis);
      L.push('- 数据来源：' + t.dataSource);
      L.push('- 研究方法：' + t.method);
      L.push('- 创新点：' + t.novelty);
      L.push('- 主要风险：' + t.risk);
      L.push('- 可行性：数据 ' + t.feas.data + '/5，方法 ' + t.feas.method + '/5，工作量 ' + t.feas.effort + '/5（越高越重）');
    });
    return L.join('\n');
  }

  function buildMarkdown() {
    var L = ['# 选题领航 · 分析报告', ''];
    L.push('- 研究方向：' + (state.dirText || '（未填写）'));
    L.push('- 文献：' + (state.papers.length + state.failed.length) + ' 篇（成功 ' + state.papers.length + ' 篇）');
    L.push('- 模型：' + state.config.model + '　token：' + ((state.tokens.in + state.tokens.out) / 1000).toFixed(0) + 'k');
    L.push('- 生成时间：' + new Date().toLocaleString('zh-CN'), '');
    L.push('## 一、研究缺口与候选选题', '');
    state.gaps.forEach(function (g) { L.push(gapMarkdown(g.id), ''); });
    L.push('## 二、附录：文献清单', '');
    L.push('| 编号 | 文献 | 状态 |', '| --- | --- | --- |');
    state.papers.forEach(function (p) { L.push('| ' + p.id + ' | ' + cell(p.label) + ' | 已解析 |'); });
    state.failed.forEach(function (f) { L.push('| ' + f.id + ' | ' + cell(f.label) + ' | 失败：' + cell(f.reason) + ' |'); });
    L.push('', '## 三、附录：文献矩阵', '');
    L.push('| 编号 | 文献 | 研究对象 | 数据 | 方法 | 主要结论 | 自陈局限 |', '| --- | --- | --- | --- | --- | --- | --- |');
    state.papers.forEach(function (p) {
      L.push('| ' + [p.id, p.label, p.object, p.data, p.method, p.finding, p.limitation].map(cell).join(' | ') + ' |');
    });
    L.push('', '> 缺口判断仅基于所上传文献，不代表该方向无人研究，请用检索式自行核对。');
    return L.join('\n');
  }

  function download(name, text) {
    var blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制'); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('浏览器不允许复制'); }
    ta.remove();
  }

  /* ============================ 失败 ============================ */

  function showFailed(summary) {
    state.abort = true;
    showPage('failed');
    $('fail-summary').textContent = summary || '分析没有跑完。';
    var items = state.failed.length ? state.failed : state.files.map(function (f, i) {
      return { id: 'p' + pad(i + 1), label: f.name, reason: '未能处理' };
    });
    $('fail-list').innerHTML = items.map(function (p) {
      return '<div class="fail-item"><b>' + esc(p.label) + '</b><span class="reason">' + esc(p.reason) + '</span></div>';
    }).join('');
  }

  /* ============================ 事件 ============================ */

  function initResult() {
    $('btn-toggle-matrix').onclick = function () {
      var box = $('layer-matrix');
      box.classList.toggle('hidden');
      this.textContent = box.classList.contains('hidden') ? '展开文献矩阵' : '收起文献矩阵';
    };
    $('btn-recalc').onclick = doRecalc;
    $('btn-undo').onclick = doUndo;
    $('btn-export').onclick = function () {
      var name = '选题领航-' + stamp() + '.md';
      download(name, buildMarkdown());
      toast('已导出 ' + name);
    };
    $('btn-copy').onclick = function () { copyText(buildMarkdown()); };
    $('btn-print').onclick = function () { window.print(); };
    $('btn-restart').onclick = function () {
      state.files = []; state.direction = ''; state.papers = []; state.failed = [];
      state.gaps = []; state.topics = []; state.prev = null; state.changedIds = []; state.selectedRef = null;
      $('direction').value = ''; $('char-count').textContent = '0 / 200';
      $('apiKey').value = ''; $('apiKey').type = 'password'; $('btn-key-eye').textContent = '显示';
      resetConnection(''); renderFiles(); updateEstimate();
      $('form-area').classList.add('hidden'); $('btn-own').classList.remove('hidden');
      showPage('home');
    };
  }

  function initFailed() {
    $('btn-back-config').onclick = function () {
      showPage('home');
      $('form-area').classList.remove('hidden');
      $('btn-own').classList.add('hidden');
      setTimeout(function () { $('form-area').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    };
    $('btn-retry-all').onclick = function () {
      if (state.mode === 'own' && state.files.length) startRun('own');
      else openSample();
    };
  }

  function initFootbar() {
    $('link-about').onclick = function () {
      modal('关于这个 MVP', [
        '<p>链路：读 PDF → 逐篇抽取六列 → 汇总找缺口 → 给带数据的选题。</p>',
        '<ul>',
        '<li>PDF 在浏览器内解析，原文不上传；只有单篇文本片段发给模型。</li>',
        '<li>Key 存在本机 localStorage，刷新还在，清除浏览器数据即消失。</li>',
        '<li>样例不需要 Key，也不花钱。</li>',
        '<li>扫描件、Word、CAJ 不支持；单次最多 60 篇。</li>',
        '</ul>'
      ].join(''), [
        {
          label: '校验样例数据',
          onClick: function () {
            var ok = SAMPLE && Array.isArray(SAMPLE.papers) && SAMPLE.papers.length >= 8
              && Array.isArray(SAMPLE.gaps) && SAMPLE.gaps.length >= 5
              && Array.isArray(SAMPLE.topics) && SAMPLE.topics.length >= SAMPLE.gaps.length * 2;
            var ids = {};
            if (ok) {
              SAMPLE.papers.forEach(function (p) {
                ['id', 'label', 'object', 'data', 'method', 'finding', 'limitation'].forEach(function (k) {
                  if (!p[k]) ok = false;
                });
                ids[p.id] = 1;
              });
              SAMPLE.gaps.forEach(function (g) {
                if (!ids[g.id] && g.id) { /* gap id 不必在论文里 */ }
                (g.refs || []).forEach(function (r) { if (!ids[r]) ok = false; });
                ['claim', 'evidence', 'implication'].forEach(function (k) { if (!g[k]) ok = false; });
              });
            }
            toast(ok ? '样例数据校验通过：' + SAMPLE.papers.length + ' 篇 / ' + SAMPLE.gaps.length + ' 缺口 / ' + SAMPLE.topics.length + ' 选题'
              : '样例数据校验未通过，检查字段完整性');
          }
        },
        { label: '知道了', primary: true }
      ]);
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadConfig();
    initHome(); initResult(); initFailed(); initFootbar();
    $('btn-cancel').onclick = cancelRun;

    var last = loadRun();
    if (last) {
      state.mode = last.mode || 'own';
      state.dirText = last.dirText || '';
      state.papers = last.papers || [];
      state.papers.sort(function (a, bb) { return a.id < bb.id ? -1 : a.id > bb.id ? 1 : 0; });
      state.failed = last.failed || [];
      state.gaps = last.gaps || [];
      state.topics = last.topics || [];
      state.tokens = last.tokens || { in: 0, out: 0 };
      state.elapsed = last.elapsed || 0;
      state.restored = true;
      if (state.papers.length) {
        state.openIds = state.gaps.length ? {} : {};
        if (state.gaps.length) state.openIds[state.gaps[0].id] = true;
        renderResult();
        showPage('result');
        return;
      }
    }
    showPage('home');
  });
})();
