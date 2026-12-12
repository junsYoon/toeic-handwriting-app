'use strict';
/* 토익 손글씨 과제 — 웹앱. 외부 라이브러리 없음. 데이터는 이 기기(브라우저)에만 저장한다. */

// ───────────────────────── 기본 도구 ─────────────────────────
const $app = document.getElementById('app');
const $overlay = document.getElementById('overlay');
const $file = document.getElementById('file');

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

let toastTimer = null;
function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = h('div', {class: 'toast'}, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3800);
}

// ───────────────────────── 날짜 ─────────────────────────
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const pad2 = n => String(n).padStart(2, '0');
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  return isNaN(d) ? null : d;
}
function dotted(s) {
  const d = parseDate(s);
  if (!d) return s;
  return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' (' + WD[d.getDay()] + ')';
}
const today = () => ymd(new Date());

// ───────────────────────── 저장소 ─────────────────────────
// 작은 데이터(과제, 진행, 결과)는 localStorage, 큰 데이터(손글씨, PDF)는 IndexedDB.
const LS = {
  get(key, fallback) {
    try { const v = localStorage.getItem('tp.' + key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('tp.' + key, JSON.stringify(value)); } catch (e) { toast('저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
  }
};
const memory = new Map();
let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open('toeic-pen', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }
  return dbPromise;
}
async function idbGet(key) {
  const d = await db();
  if (!d) return memory.get(key);
  return new Promise(resolve => {
    try {
      const r = d.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    } catch (e) { resolve(memory.get(key)); }
  });
}
async function idbSet(key, value) {
  memory.set(key, value);
  const d = await db();
  if (!d) return false;
  return new Promise(resolve => {
    try {
      const tx = d.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

const store = {
  tasks: LS.get('tasks', {}),     // date → 과제
  states: LS.get('states', {}),   // date → {studied:[], submitted:bool}
  results: LS.get('results', {}), // date → 결과
  submits: LS.get('submits', {}), // date → 제출 JSON
  meta: LS.get('meta', {})        // date → {resultPdf:true}
};
if (!Object.keys(store.tasks).length && window.SAMPLE_TASK) {
  store.tasks[window.SAMPLE_TASK.date] = window.SAMPLE_TASK;
  LS.set('tasks', store.tasks);
}
const taskDates = () => Object.keys(store.tasks).sort();
function currentTask() {
  const t = today(), dates = taskDates();
  if (store.tasks[t]) return store.tasks[t];
  const past = dates.filter(d => d <= t);
  return store.tasks[past.length ? past[past.length - 1] : dates[0]] || null;
}
function dayNumber(date) {
  const task = store.tasks[date];
  if (task && Number.isInteger(task.day)) return task.day;
  const dates = taskDates(), i = dates.indexOf(date);
  return i >= 0 ? i + 1 : dates.filter(d => d < date).length + 1;
}
const titleFor = date => 'Day ' + dayNumber(date) + ' · ' + dotted(date);

const SECTIONS = [
  {key: 'words_basic', title: '왕기초 영단어', short: '왕기초'},
  {key: 'words_noraengi', title: '노랭이', short: '노랭이'},
  {key: 'sentences', title: '기초 문장', short: '문장'},
  {key: 'grammar', title: '기초 문법', short: '문법'}
];
const sectionItems = (task, key) => ((task.study || {})[key]) || [];
const sectionsOf = task => SECTIONS.filter(s => sectionItems(task, s.key).length > 0);
const stateOf = date => store.states[date] || {studied: [], submitted: false};
const isStudied = (date, key) => stateOf(date).studied.includes(key);
function setStudied(date, key, done) {
  const st = stateOf(date);
  st.studied = st.studied.filter(k => k !== key);
  if (done) st.studied.push(key);
  store.states[date] = st;
  LS.set('states', store.states);
}
const studiedCount = task => sectionsOf(task).filter(s => isStudied(task.date, s.key)).length;
const studyComplete = task => studiedCount(task) === sectionsOf(task).length;

const TYPE_LABEL = {word_write: '단어', grammar_choice: '문법', sentence: '영작'};
function sectionScores(date) {
  const task = store.tasks[date], result = store.results[date];
  if (!task || !result) return [];
  const wrong = new Set((result.wrong || []).map(w => w.id));
  return ['word_write', 'grammar_choice', 'sentence'].map(type => {
    const qs = (task.test || []).filter(q => q.type === type);
    return {type, total: qs.length, correct: qs.filter(q => !wrong.has(q.id)).length};
  }).filter(s => s.total > 0);
}
function latestResult() {
  const dates = Object.keys(store.results).sort();
  return dates.length ? store.results[dates[dates.length - 1]] : null;
}

// ───────────────────────── 시험지 배치 ─────────────────────────
const PAPER = {w: 595, h: 842, left: 50, right: 50, top: 54, bottom: 62};
PAPER.cw = PAPER.w - PAPER.left - PAPER.right;
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const INK = '#111111', PAPER_COLOR = '#FBF7EE', RULE = '#BDBDBD', RED = '#C0392B';
const mctx = document.createElement('canvas').getContext('2d');
const fontOf = (size, weight) => weight + ' ' + size + 'px ' + FONT;

function wrapText(text, size, weight, width) {
  mctx.font = fontOf(size, weight);
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const tok of para.split(/(\s+)/)) {
      if (!tok) continue;
      if (mctx.measureText(line + tok).width <= width) { line += tok; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; }
      if (!tok.trim()) continue;
      if (mctx.measureText(tok).width <= width) { line = tok; continue; }
      // 한 낱말이 줄보다 길면 글자 단위로 자른다.
      for (const ch of tok) {
        if (mctx.measureText(line + ch).width > width && line) { out.push(line); line = ''; }
        line += ch;
      }
    }
    out.push(line.trimEnd());
  }
  return out.length ? out : [''];
}

// 날짜로 고정되는 섞기: 같은 과제는 언제 열어도 같은 순서·같은 좌표.
function seededShuffle(items, seedText) {
  const M = (1n << 64n) - 1n;
  let hash = 0xCBF29CE484222325n;
  for (const b of new TextEncoder().encode(seedText)) { hash ^= BigInt(b); hash = (hash * 0x100000001B3n) & M; }
  let state = hash === 0n ? 0x9E3779B97F4A7C15n : hash;
  const next = () => {
    state = (state + 0x9E3779B97F4A7C15n) & M;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
    return z ^ (z >> 31n);
  };
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Number(next() % BigInt(i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function splitChoice(raw, index) {
  const letter = 'ABCDEF'[index] || String(index + 1);
  const text = String(raw).trim();
  for (const p of ['(' + letter + ')', letter + '.', letter + ')', letter + ' ', letter + ':']) {
    if (text.startsWith(p)) return {letter, body: text.slice(p.length).trim()};
  }
  return {letter, body: text};
}

const layoutCache = {};
function layoutFor(task) {
  const key = task.date + '|' + dayNumber(task.date) + '|' + (task.test || []).length;
  if (!layoutCache[key]) layoutCache[key] = buildLayout(task);
  return layoutCache[key];
}

function buildLayout(task) {
  const pages = [{texts: [], rules: []}];
  const boxes = [];
  let y = PAPER.top, number = 1;
  const limit = PAPER.h - PAPER.bottom;
  const cur = () => pages[pages.length - 1];
  const ensure = hh => { if (y + hh > limit) { pages.push({texts: [], rules: []}); y = PAPER.top; } };
  const put = (lines, x, yy, size, weight, lineH) => cur().texts.push({lines, x, y: yy, size, weight, lineH});
  const block = (text, size, weight, lineH, width) => { const lines = wrapText(text, size, weight, width); return {lines, h: lines.length * lineH}; };

  put(['TOEIC Daily Test'], PAPER.left, y, 22, 700, 28); y += 28 + 4;
  put([titleFor(task.date)], PAPER.left, y, 14, 400, 19); y += 19 + 26;

  const test = task.test || [];
  const words = seededShuffle(test.filter(q => q.type === 'word_write'), task.date + '#words');
  const mixed = seededShuffle(test.filter(q => q.type !== 'word_write'), task.date + '#mixed');
  const indent = 36, textX = PAPER.left + indent, textW = PAPER.cw - indent;

  function partHeader(text, instruction) {
    const hd = block(text, 16, 700, 22, PAPER.cw), ins = block(instruction, 13, 400, 18, PAPER.cw);
    if (y > PAPER.top + 1) y += 8;
    ensure(hd.h + ins.h + 26 + 150);
    put(hd.lines, PAPER.left, y, 16, 700, 22); y += hd.h + 5;
    put(ins.lines, PAPER.left, y, 13, 400, 18); y += ins.h + 22;
  }

  function addQuestion(q, instruction) {
    const ins = instruction ? block(instruction, 12, 400, 16, textW) : null;
    const insH = ins ? ins.h + 4 : 0;
    const prompt = block(q.prompt || '', 18, 600, 27, textW);
    const choiceX = textX + 36, choiceW = textW - 36;
    const parts = q.type === 'grammar_choice'
      ? (q.choices || []).map((c, i) => { const s = splitChoice(c, i); const b = block(s.body, 17, 400, 25, choiceW); return {letter: s.letter, lines: b.lines, h: b.h}; })
      : [];
    let answerH, feedbackH;
    if (q.type === 'word_write') { answerH = 36; feedbackH = 22; }
    else if (q.type === 'sentence') { answerH = 72; feedbackH = 36; }
    else { answerH = parts.reduce((s, p) => s + Math.max(p.h, 22) + 12, 0); feedbackH = 24; }
    const gap = q.type === 'grammar_choice' ? 8 : 4;
    ensure(insH + prompt.h + gap + answerH + feedbackH + 12);

    if (ins) { put(ins.lines, textX, y, 12, 400, 16); y += insH; }
    put([number + '.'], PAPER.left, y, 18, 600, 27);
    put(prompt.lines, textX, y, 18, 600, 27);
    y += prompt.h + gap;

    const rect = [textX, y, textW, answerH];
    const choiceRects = [], letters = [];
    if (q.type === 'word_write') {
      cur().rules.push([textX, y + answerH - 1, textW]);
    } else if (q.type === 'sentence') {
      cur().rules.push([textX, y + 35, textW], [textX, y + answerH - 1, textW]);
    } else {
      let rowY = y;
      for (const p of parts) {
        const rowH = Math.max(p.h, 22) + 12;
        put(['(' + p.letter + ')'], textX, rowY + 6, 17, 400, 25);
        put(p.lines, choiceX, rowY + 6, 17, 400, 25);
        choiceRects.push([textX, rowY, textW, rowH]);
        letters.push(p.letter);
        rowY += rowH;
      }
    }
    y += answerH;
    const feedbackRect = [textX, y + 2, textW, feedbackH - 2];
    y += feedbackH + 12;
    boxes.push({id: q.id, type: q.type, number, page: pages.length, rect, choiceRects, letters, feedbackRect, prompt: q.prompt || '', answer: q.answer || ''});
    number++;
  }

  let part = 1;
  if (words.length) {
    partHeader('Part ' + part + '. Words (단어)', 'Write the word in English. (영어 단어를 쓰세요)');
    part++;
    words.forEach(q => addQuestion(q, null));
  }
  if (mixed.length) {
    partHeader('Part ' + part + '. Grammar & Sentences (문법·문장)', 'Follow the instruction above each question. (문제마다 위의 지시문을 따르세요)');
    mixed.forEach(q => addQuestion(q, q.type === 'grammar_choice'
      ? 'Circle the correct answer. (알맞은 답에 동그라미)'
      : 'Translate into English. (영어로 옮기세요)'));
  }
  return {date: task.date, pages, boxes};
}

// 화면용: 한 쪽을 SVG로 (글자가 또렷하고 메모리를 거의 안 쓴다)
function pageSVG(layout, index) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + PAPER.w + ' ' + PAPER.h);
  const page = layout.pages[index];
  const addText = (str, x, y, size, weight, anchor) => {
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', x); t.setAttribute('y', y);
    t.setAttribute('font-size', size); t.setAttribute('font-weight', weight);
    t.setAttribute('fill', INK); t.setAttribute('font-family', FONT);
    if (anchor) t.setAttribute('text-anchor', anchor);
    t.setAttribute('xml:space', 'preserve');
    t.textContent = str;
    svg.append(t);
  };
  for (const t of page.texts) {
    t.lines.forEach((line, i) => addText(line, t.x, t.y + i * t.lineH + t.size * 0.98, t.size, t.weight));
  }
  for (const r of page.rules) {
    const l = document.createElementNS(NS, 'rect');
    l.setAttribute('x', r[0]); l.setAttribute('y', r[1]); l.setAttribute('width', r[2]); l.setAttribute('height', 1);
    l.setAttribute('fill', RULE);
    svg.append(l);
  }
  addText((index + 1) + ' / ' + layout.pages.length, PAPER.w / 2, PAPER.h - 30, 10, 400, 'middle');
  return svg;
}

// PDF·피드백용: 같은 배치를 캔버스에 그린다.
function drawPaper(ctx, layout, index) {
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, PAPER.w, PAPER.h);
  const page = layout.pages[index];
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (const t of page.texts) {
    ctx.font = fontOf(t.size, t.weight);
    t.lines.forEach((line, i) => ctx.fillText(line, t.x, t.y + i * t.lineH + t.size * 0.98));
  }
  ctx.fillStyle = RULE;
  for (const r of page.rules) ctx.fillRect(r[0], r[1], r[2], 1);
  ctx.fillStyle = INK;
  ctx.font = fontOf(10, 400);
  ctx.textAlign = 'center';
  ctx.fillText((index + 1) + ' / ' + layout.pages.length, PAPER.w / 2, PAPER.h - 30);
  ctx.textAlign = 'left';
}

function drawStroke(ctx, stroke, width) {
  const p = stroke.pts;
  if (!p.length) return;
  ctx.strokeStyle = INK; ctx.fillStyle = INK;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width || 1.5;
  if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], (width || 1.5) * 0.6, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.beginPath();
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) {
    ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
  }
  ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
  ctx.stroke();
}

function drawFeedback(ctx, layout, index, result, recognized) {
  if (index === 0) {
    ctx.fillStyle = RED; ctx.font = fontOf(26, 700); ctx.textAlign = 'right';
    ctx.fillText(result.score + ' / ' + result.total, PAPER.w - PAPER.right, PAPER.top + 22);
    ctx.textAlign = 'left';
  }
  for (const w of (result.wrong || [])) {
    const box = layout.boxes.find(b => b.id === w.id);
    if (!box || box.page !== index + 1) continue;
    ctx.strokeStyle = RED; ctx.lineWidth = 1.6;
    if (box.type === 'grammar_choice') {
      const picked = String(recognized[box.id] || '').toUpperCase();
      const correct = String(box.answer).trim().toUpperCase();
      box.letters.forEach((letter, i) => {
        const r = box.choiceRects[i];
        const m = {x: r[0] - 3, y: r[1] + 3, w: 36, h: 28};
        if (letter === correct) {
          ctx.beginPath(); ctx.ellipse(m.x + m.w / 2, m.y + m.h / 2, m.w / 2, m.h / 2, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (letter === picked) {
          ctx.beginPath();
          ctx.moveTo(m.x + 4, m.y + 4); ctx.lineTo(m.x + m.w - 4, m.y + m.h - 4);
          ctx.moveTo(m.x + m.w - 4, m.y + 4); ctx.lineTo(m.x + 4, m.y + m.h - 4);
          ctx.stroke();
        }
      });
    }
    const text = String(w.feedback || '').trim() || ('정답: ' + box.answer);
    const f = box.feedbackRect;
    const maxLines = Math.max(1, Math.floor(f[3] / 14));
    const lines = wrapText(text, 11.5, 500, f[2]).slice(0, maxLines);
    ctx.fillStyle = RED; ctx.font = fontOf(11.5, 500);
    lines.forEach((line, i) => ctx.fillText(line, f[0], f[1] + 11 + i * 14));
  }
}

// 한 쪽을 통째로 그린 캔버스(가로 px 지정)
function renderPageCanvas(layout, index, strokes, pxWidth, result, recognized) {
  const c = document.createElement('canvas');
  c.width = pxWidth; c.height = Math.round(pxWidth * PAPER.h / PAPER.w);
  const ctx = c.getContext('2d');
  ctx.scale(pxWidth / PAPER.w, pxWidth / PAPER.w);
  drawPaper(ctx, layout, index);
  for (const s of (strokes[index] || [])) drawStroke(ctx, s);
  if (result) drawFeedback(ctx, layout, index, result, recognized || {});
  return c;
}

// ───────────────────────── PDF 만들기 (쪽마다 JPEG 한 장) ─────────────────────────
function dataURLBytes(url) {
  const bin = atob(url.split(',')[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function buildPDF(canvases) {
  const enc = new TextEncoder();
  const chunks = [], offsets = [];
  let length = 0;
  const push = part => { const b = typeof part === 'string' ? enc.encode(part) : part; chunks.push(b); length += b.length; };
  const obj = (n, body) => { offsets[n] = length; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = canvases.length;
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  const kids = canvases.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');
  obj(2, () => push('<< /Type /Pages /Kids [' + kids + '] /Count ' + n + ' >>'));
  canvases.forEach((c, i) => {
    const pageNo = 3 + i * 3, contentNo = pageNo + 1, imageNo = pageNo + 2;
    const jpg = dataURLBytes(c.toDataURL('image/jpeg', 0.9));
    const content = 'q ' + PAPER.w + ' 0 0 ' + PAPER.h + ' 0 0 cm /Im0 Do Q';
    obj(pageNo, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAPER.w + ' ' + PAPER.h + '] /Resources << /XObject << /Im0 ' + imageNo + ' 0 R >> >> /Contents ' + contentNo + ' 0 R >>'));
    obj(contentNo, () => push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
    obj(imageNo, () => {
      push('<< /Type /XObject /Subtype /Image /Width ' + c.width + ' /Height ' + c.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n');
      push(jpg);
      push('\nendstream');
    });
  });
  const total = 2 + n * 3;
  const xref = length;
  let table = 'xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= total; i++) table += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(table + 'trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, {type: 'application/pdf'});
}

// ───────────────────────── 객관식: 동그라미 친 보기 찾기 ─────────────────────────
function circledChoice(box, strokes) {
  const counts = box.choiceRects.map(() => 0);
  for (const s of (strokes[box.page - 1] || [])) {
    const p = s.pts;
    for (let i = 0; i < p.length; i++) {
      const pts = [[p[i][0], p[i][1]]];
      if (i > 0) {
        const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
        const steps = Math.floor(Math.hypot(dx, dy) / 3);
        for (let k = 1; k < steps; k++) pts.push([p[i - 1][0] + dx * k / steps, p[i - 1][1] + dy * k / steps]);
      }
      for (const q of pts) {
        box.choiceRects.forEach((r, ci) => {
          if (q[0] >= r[0] && q[0] <= r[0] + r[2] && q[1] >= r[1] && q[1] < r[1] + r[3]) counts[ci]++;
        });
      }
    }
  }
  let best = -1, bestCount = 0;
  counts.forEach((c, i) => { if (c > bestCount) { bestCount = c; best = i; } });
  return best >= 0 && bestCount >= 4 ? box.letters[best] : '';
}
function boxHasInk(box, strokes) {
  const r = box.rect, x0 = r[0] - 4, y0 = r[1] - 8, x1 = r[0] + r[2] + 4, y1 = r[1] + r[3] + 10;
  return (strokes[box.page - 1] || []).some(s => s.pts.some(p => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1));
}
const round1 = arr => arr.map(v => Math.round(v * 10) / 10);

// ───────────────────────── 손글씨 읽기 (기기 안에서만, Tesseract.js) ─────────────────────────
// docs/ocr/ 에 들어 있는 파일만 쓰고, 손글씨를 외부로 보내지 않는다. 제출할 때 처음 불러온다.
let ocrPromise = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('load ' + src));
    document.head.append(s);
  });
}
function getOCR() {
  if (!ocrPromise) {
    ocrPromise = (async () => {
      if (!window.Tesseract) await loadScript('ocr/tesseract.min.js');
      const base = new URL('ocr/', location.href).href;
      // 인식 데이터는 ocr/eng.json 안에 들어 있고, worker-wrap.js가 꺼내 준다.
      const worker = await window.Tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker-wrap.js', corePath: base, langPath: base, gzip: false, workerBlobURL: false, cacheMethod: 'none'
      });
      await worker.setParameters({
        tessedit_char_whitelist: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,'?!-:",
        preserve_interword_spaces: '0'
      });
      return worker;
    })();
    ocrPromise.catch(() => { ocrPromise = null; });
  }
  return ocrPromise;
}
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// 답 칸의 손글씨만 흰 바탕에 크게 그린 그림
function boxImage(box, strokes) {
  const r = box.rect, x0 = r[0] - 4, y0 = r[1] - 8, w = r[2] + 8, hh = r[3] + 18;
  const scale = 4, padding = 24;
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale + padding * 2); c.height = Math.round(hh * scale + padding * 2);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(padding, padding); ctx.scale(scale, scale); ctx.translate(-x0, -y0);
  ctx.beginPath(); ctx.rect(x0, y0, w, hh); ctx.clip();
  for (const s of (strokes[box.page - 1] || [])) {
    if (!s.pts.some(p => p[0] >= x0 && p[0] <= x0 + w && p[1] >= y0 && p[1] <= y0 + hh)) continue;
    drawStroke(ctx, s, 2.2);
  }
  return c;
}

// 단어·영작 칸을 읽는다. 실패하면 빈 결과를 돌려준다(제출은 계속된다).
async function readHandwriting(layout, strokes, onProgress) {
  const targets = layout.boxes.filter(b => b.type !== 'grammar_choice' && boxHasInk(b, strokes));
  const out = {};
  if (!targets.length) return {texts: out, ok: true};
  let worker;
  try { worker = await withTimeout(getOCR(), 90000); } catch (e) { return {texts: out, ok: false}; }
  let done = 0;
  for (const b of targets) {
    try {
      await worker.setParameters({tessedit_pageseg_mode: b.type === 'sentence' ? '6' : '7'});
      const res = await withTimeout(worker.recognize(boxImage(b, strokes)), 30000);
      out[b.id] = String(res.data.text || '').replace(/\s+/g, ' ').trim();
    } catch (e) { out[b.id] = ''; }
    done++;
    if (onProgress) onProgress(done, targets.length);
  }
  return {texts: out, ok: true};
}

// ───────────────────────── 화면: 공통 ─────────────────────────
let view = {name: 'home'};
function go(name, extra) { view = Object.assign({name}, extra || {}); render(); window.scrollTo(0, 0); }

function render() {
  $app.textContent = '';
  if (view.name === 'study') $app.append(studyView());
  else if (view.name === 'history') $app.append(historyView());
  else if (view.name === 'record') $app.append(recordScreen());
  else $app.append(homeView());
  if (view.name === 'home' || view.name === 'history') {
    $app.append(h('div', {class: 'tabs'},
      h('button', {class: view.name === 'home' ? 'on' : '', onclick: () => go('home')}, '홈'),
      h('button', {class: view.name === 'history' ? 'on' : '', onclick: () => go('history', {month: view.month, sel: view.sel})}, '기록')));
  }
}

const ratio = s => h('div', {class: 'ratio'}, h('span', null, TYPE_LABEL[s.type]),
  h('div', {class: 'bar'}, h('i', {style: 'width:' + (s.total ? 100 * s.correct / s.total : 0) + '%'})),
  h('span', null, s.correct + '/' + s.total));

// ───────────────────────── 홈 ─────────────────────────
function homeView() {
  const task = currentTask();
  const root = h('div', {class: 'wrap'}, h('h1', null, '토익 손글씨 과제'));
  if (task) {
    const secs = sectionsOf(task), done = studiedCount(task), complete = studyComplete(task), submitted = stateOf(task.date).submitted;
    root.append(h('div', {class: 'card'},
      h('div', {class: 'label'}, '오늘의 과제'),
      h('div', {class: 'title'}, titleFor(task.date)),
      task.date !== today() && h('div', {class: 'sub'}, '오늘(' + dotted(today()) + ') 날짜의 과제 파일이 아직 없어서, 가장 가까운 과제를 보여주고 있어요.'),
      secs.map(s => h('div', {class: 'row'},
        h('span', {class: 'dot' + (isStudied(task.date, s.key) ? ' on' : '')}),
        h('span', {class: 'grow'}, s.title),
        h('span', {class: 'num'}, sectionItems(task, s.key).length + '개'),
        h('span', {class: 'num', style: 'width:70px;text-align:right'}, isStudied(task.date, s.key) ? '다 봤어요' : '아직'))),
      h('div', {class: 'row'}, h('div', {class: 'bar'}, h('i', {style: 'width:' + (secs.length ? 100 * done / secs.length : 0) + '%'})), h('span', {class: 'num'}, done + '/' + secs.length)),
      h('div', {class: 'sub'}, '시험: ' + (task.test || []).length + '문항' + (submitted ? ' · 제출함' : '')),
      h('div', {class: 'btns'},
        h('button', {class: 'btn', onclick: () => go('study', {date: task.date})}, '공부하기'),
        h('button', {class: 'btn primary', disabled: !complete, onclick: () => openExam(task)}, submitted ? '시험지 다시 열기' : '시험 보기')),
      !complete && h('div', {class: 'sub', style: 'margin-top:12px'}, '네 섹션을 모두 "다 봤어요"로 체크하면 시험 보기가 열려요.')));
  } else {
    root.append(h('div', {class: 'card'}, h('div', {class: 'label'}, '오늘의 과제'), h('div', {class: 'sub'}, '아직 과제가 없어요. 아래 "파일 가져오기"로 task_YYYY-MM-DD.json을 가져오세요.')));
  }

  const r = latestResult();
  root.append(h('div', {class: 'card'},
    h('div', {class: 'label'}, '최근 결과'),
    r ? [
      h('div', {style: 'font-size:17px;font-weight:500'}, titleFor(r.date)),
      h('div', {class: 'score'}, r.score, h('small', null, ' / ' + r.total)),
      sectionScores(r.date).map(ratio),
      h('div', {class: 'btns'}, h('button', {class: 'btn', onclick: () => go('record', {date: r.date})}, '자세히 보기'))
    ] : h('div', {class: 'sub'}, '아직 돌려받은 결과가 없어요. 결과 파일(result_날짜.json, result_날짜.pdf)을 가져오면 여기에 요약이 나와요.')));

  root.append(h('div', {class: 'card'},
    h('div', {class: 'label'}, '파일 가져오기'),
    h('div', {class: 'sub', style: 'color:var(--ink);font-size:16px'}, '파일 앱(iCloud Drive, 구글 드라이브)에서 과제와 결과 파일을 고르세요. 여러 개를 한 번에 골라도 됩니다.'),
    h('div', {class: 'mono', style: 'margin-top:8px'}, '과제  task_YYYY-MM-DD.json', h('br'), '결과  result_YYYY-MM-DD.json / result_YYYY-MM-DD.pdf'),
    h('div', {class: 'btns'}, h('button', {class: 'btn', onclick: () => $file.click()}, '파일 가져오기'))));
  return root;
}

// ───────────────────────── 파일 가져오기 ─────────────────────────
$file.addEventListener('change', async () => {
  const files = Array.from($file.files || []);
  $file.value = '';
  const msgs = [], pdfs = [];
  let batchDate = null;
  for (const f of files) {
    const buf = new Uint8Array(await f.arrayBuffer());
    if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) { pdfs.push({name: f.name, blob: new Blob([buf], {type: 'application/pdf'})}); continue; }
    let obj = null;
    try { obj = JSON.parse(new TextDecoder().decode(buf)); } catch (e) {}
    if (obj && Array.isArray(obj.test) && parseDate(obj.date)) {
      store.tasks[obj.date] = obj; LS.set('tasks', store.tasks);
      msgs.push('과제를 가져왔어요: ' + titleFor(obj.date));
    } else if (obj && typeof obj.score === 'number' && obj.date) {
      obj.total = obj.total || 0; obj.wrong = obj.wrong || [];
      store.results[obj.date] = obj; LS.set('results', store.results);
      batchDate = obj.date;
      msgs.push('결과를 저장했어요: ' + titleFor(obj.date) + ' · ' + obj.score + '/' + obj.total);
    } else msgs.push('과제나 결과 파일이 아니에요: ' + f.name);
  }
  for (const p of pdfs) {
    const m = /\d{4}-\d{2}-\d{2}/.exec(p.name);
    const date = m ? m[0] : batchDate;
    if (!date) { msgs.push('날짜를 알 수 없어요. 파일 이름을 result_YYYY-MM-DD.pdf로 해 주세요: ' + p.name); continue; }
    await idbSet('resultpdf:' + date, p.blob);
    store.meta[date] = Object.assign({}, store.meta[date], {resultPdf: true}); LS.set('meta', store.meta);
    msgs.push('피드백 PDF를 저장했어요: ' + titleFor(date));
  }
  render();
  if (msgs.length) toast(msgs.join('\n'));
});

// ───────────────────────── 공부 ─────────────────────────
function studyView() {
  const task = store.tasks[view.date];
  const secs = sectionsOf(task);
  if (!view.sec || !secs.some(s => s.key === view.sec)) {
    view.sec = (secs.find(s => !isStudied(task.date, s.key)) || secs[0] || {}).key;
  }
  const sec = secs.find(s => s.key === view.sec);
  const root = h('div', {class: 'wrap'},
    h('button', {class: 'back', onclick: () => go('home')}, '‹ 홈'),
    h('div', {class: 'sub', style: 'margin-bottom:12px'}, titleFor(task.date)),
    h('div', {class: 'seg'}, secs.map(s => h('button', {class: s.key === view.sec ? 'on' : '', onclick: () => go('study', {date: task.date, sec: s.key, hide: view.hide})},
      s.short + (isStudied(task.date, s.key) ? ' ✓' : '')))));
  if (!sec) return root;
  const items = sectionItems(task, sec.key);
  const isWords = sec.key.startsWith('words');
  root.append(h('div', {class: 'sechead'}, h('b', null, sec.title), h('span', {class: 'num'}, items.length + '개'),
    isWords && h('label', null, h('input', {type: 'checkbox', checked: !!view.hide, onchange: e => { view.hide = e.target.checked; render(); }}), ' 뜻 가리기')));
  if (isWords) {
    root.append(h('div', {class: 'grid'}, items.map((w, i) => {
      const ko = h('div', {class: 'ko' + (view.hide ? ' hide' : '')}, view.hide ? '눌러서 뜻 보기' : w.ko);
      return h('div', {class: 'word', onclick: () => { if (view.hide) { const open = ko.classList.toggle('hide'); ko.textContent = open ? '눌러서 뜻 보기' : w.ko; } }},
        h('div', {class: 'n'}, i + 1), h('div', {class: 'en'}, w.en), ko);
    })));
  } else if (sec.key === 'sentences') {
    items.forEach((s, i) => root.append(h('div', {class: 'item'}, h('div', {class: 'en'}, (i + 1) + '. ' + s.en), h('div', {class: 'ko'}, s.ko))));
  } else {
    items.forEach((g, i) => root.append(h('div', {class: 'item'}, h('h3', null, (i + 1) + '. ' + (g.title || '')), h('p', null, g.explain || ''),
      h('ul', null, (g.examples || []).map(x => h('li', null, x))))));
  }
  const studied = isStudied(task.date, sec.key);
  root.append(h('div', {style: 'margin-top:20px'},
    h('button', {class: 'btn primary block', style: studied ? 'opacity:.55' : '', onclick: () => {
      setStudied(task.date, sec.key, !studied);
      const next = secs.find(s => !isStudied(task.date, s.key));
      if (!studied && next) go('study', {date: task.date, sec: next.key, hide: view.hide}); else render();
    }}, studied ? '다 봤어요 (체크됨)' : '다 봤어요'),
    studyComplete(task) ? h('div', {class: 'sub', style: 'margin-top:10px;color:var(--accent)'}, '네 섹션을 모두 봤어요. 홈으로 돌아가면 "시험 보기"가 열려 있어요.')
      : studied && h('div', {class: 'sub', style: 'margin-top:10px'}, '다시 누르면 체크가 풀려요.')));
  return root;
}

// ───────────────────────── 시험 ─────────────────────────
let exam = null;
async function openExam(task) {
  const layout = layoutFor(task);
  const saved = await idbGet('ink:' + task.date);
  const strokes = layout.pages.map((_, i) => (saved && saved[i]) ? saved[i] : []);
  exam = {task, layout, strokes, history: [], eraser: false, finger: false, canvases: [], saveTimer: null};

  const penBtn = h('button', {class: 'on', onclick: () => setTool(false)}, '펜');
  const eraserBtn = h('button', {onclick: () => setTool(true)}, '지우개');
  function setTool(eraser) { exam.eraser = eraser; penBtn.className = eraser ? '' : 'on'; eraserBtn.className = eraser ? 'on' : ''; }
  const pagesEl = h('div', {class: 'pages'});
  const sheet = h('div', {class: 'sheet'}, pagesEl,
    h('div', {class: 'submitrow'}, h('button', {onclick: submitExam}, '제출')));
  const bar = h('div', {class: 'xbar'},
    h('button', {class: 'plain', onclick: closeExam}, '✕ 닫기'),
    h('span', {class: 't'}, titleFor(task.date)),
    h('span', {class: 'sp'}),
    h('label', null, h('input', {type: 'checkbox', onchange: e => { exam.finger = e.target.checked; sheet.classList.toggle('finger', exam.finger); }}), ' 손가락으로 쓰기'),
    penBtn, eraserBtn,
    h('button', {onclick: undo}, '되돌리기'));
  $overlay.textContent = '';
  $overlay.append(bar, sheet);
  $overlay.hidden = false;

  layout.pages.forEach((_, i) => {
    const canvas = document.createElement('canvas');
    const page = h('div', {class: 'page'}, pageSVG(layout, i), canvas);
    pagesEl.append(page);
    exam.canvases.push(canvas);
    attachInk(canvas, i);
  });
  sizeCanvases();
}

function sizeCanvases() {
  if (!exam) return;
  exam.canvases.forEach((c, i) => {
    const w = c.clientWidth;
    if (!w) return;
    const px = Math.min(1400, Math.round(w * (window.devicePixelRatio || 1)));
    if (c.width !== px) { c.width = px; c.height = Math.round(px * PAPER.h / PAPER.w); }
    redrawInk(i);
  });
}
window.addEventListener('resize', () => { clearTimeout(sizeCanvases.t); sizeCanvases.t = setTimeout(sizeCanvases, 150); });

function inkCtx(i) {
  const c = exam.canvases[i], ctx = c.getContext('2d');
  ctx.setTransform(c.width / PAPER.w, 0, 0, c.width / PAPER.w, 0, 0);
  return ctx;
}
function redrawInk(i) {
  const c = exam.canvases[i], ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  const k = inkCtx(i);
  for (const s of exam.strokes[i]) drawStroke(k, s);
}
function scheduleSave() {
  clearTimeout(exam.saveTimer);
  const e = exam;
  e.saveTimer = setTimeout(() => idbSet('ink:' + e.task.date, e.strokes), 600);
}

function attachInk(canvas, pageIndex) {
  let active = null; // {id, stroke}
  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / r.width * PAPER.w * 10) / 10, Math.round((e.clientY - r.top) / r.height * PAPER.h * 10) / 10];
  };
  const drawsWith = e => e.pointerType === 'pen' || e.pointerType === 'mouse' || (exam.finger && e.pointerType === 'touch');

  // 펜슬이 닿으면 화면이 스크롤되지 않게 막는다(손가락은 그대로 스크롤).
  const guard = e => {
    for (const t of e.changedTouches) {
      if (t.touchType === 'stylus' || (exam && exam.finger && e.touches.length === 1)) { e.preventDefault(); return; }
    }
  };
  canvas.addEventListener('touchstart', guard, {passive: false});
  canvas.addEventListener('touchmove', guard, {passive: false});

  // 부분 지우개: 지우개가 닿은 부분만 지우고, 획의 나머지는 남긴다.
  const ERASE_R = 5;
  function eraseAt(p) {
    const list = exam.strokes[pageIndex];
    let changed = false;
    for (let i = list.length - 1; i >= 0; i--) {
      const pts = list[i].pts;
      // 점 사이를 촘촘히 채운 뒤, 지우개 원 밖에 있는 구간만 남긴다.
      const dense = [pts[0]];
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(d / 1.2));
        for (let t = 1; t <= steps; t++) dense.push([a[0] + (b[0] - a[0]) * t / steps, a[1] + (b[1] - a[1]) * t / steps]);
      }
      if (!dense.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < ERASE_R)) continue;
      const pieces = [];
      let run = [];
      for (const q of dense) {
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) < ERASE_R) { if (run.length > 1) pieces.push({pts: run}); run = []; }
        else run.push([Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
      }
      if (run.length > 1) pieces.push({pts: run});
      list.splice(i, 1, ...pieces);
      changed = true;
    }
    if (changed) { active.changed = true; redrawInk(pageIndex); scheduleSave(); }
  }

  canvas.addEventListener('pointerdown', e => {
    if (!drawsWith(e) || active) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    const p = pos(e);
    if (exam.eraser) { active = {id: e.pointerId, erase: true, before: exam.strokes[pageIndex].slice()}; eraseAt(p); return; }
    active = {id: e.pointerId, stroke: {pts: [p]}};
  });
  canvas.addEventListener('pointermove', e => {
    if (!active || e.pointerId !== active.id) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const list = events.length ? events : [e];
    if (active.erase) { list.forEach(ev => eraseAt(pos(ev))); return; }
    const pts = active.stroke.pts, ctx = inkCtx(pageIndex);
    ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 1.5;
    for (const ev of list) {
      const p = pos(ev), last = pts[pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.3) continue;
      ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      pts.push(p);
    }
  });
  const finish = e => {
    if (!active || e.pointerId !== active.id) return;
    const a = active; active = null;
    if (a.erase) { if (a.changed) exam.history.push({type: 'snap', page: pageIndex, before: a.before}); return; }
    exam.strokes[pageIndex].push(a.stroke);
    exam.history.push({type: 'add', page: pageIndex, stroke: a.stroke});
    redrawInk(pageIndex);
    scheduleSave();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
}

function undo() {
  const op = exam.history.pop();
  if (!op) return;
  const list = exam.strokes[op.page];
  if (op.type === 'add') { const i = list.indexOf(op.stroke); if (i >= 0) list.splice(i, 1); }
  else if (op.type === 'snap') list.splice(0, list.length, ...op.before);
  redrawInk(op.page);
  scheduleSave();
}

async function closeExam() {
  if (exam) { clearTimeout(exam.saveTimer); await idbSet('ink:' + exam.task.date, exam.strokes); }
  exam = null;
  $overlay.hidden = true; $overlay.textContent = '';
  render();
}

async function submitExam() {
  if (!(await ask('제출할까요?', '제출 파일(PDF + JSON)을 만듭니다. 제출한 뒤에도 고쳐서 다시 제출할 수 있어요.', '제출', '계속 쓰기'))) return;
  const {task, layout, strokes} = exam;
  clearTimeout(exam.saveTimer);
  await idbSet('ink:' + task.date, strokes);
  const status = h('div', {class: 'toast'}, '손글씨를 읽는 중…');
  document.querySelectorAll('.toast').forEach(t => t.remove());
  document.body.append(status);
  await new Promise(r => setTimeout(r, 30));

  const read = await readHandwriting(layout, strokes, (d, n) => { status.textContent = '손글씨를 읽는 중… ' + d + '/' + n; });
  const answers = layout.boxes.map(b => {
    const a = {id: b.id, number: b.number, type: b.type,
      recognized: b.type === 'grammar_choice' ? circledChoice(b, strokes) : (read.texts[b.id] || ''),
      written: b.type === 'grammar_choice' ? undefined : boxHasInk(b, strokes),
      box: round1(b.rect), page: b.page};
    if (b.type === 'grammar_choice') a.choices = b.choiceRects.map(round1);
    a.feedback_box = round1(b.feedbackRect);
    return a;
  });
  const submit = {date: task.date, day: dayNumber(task.date), page_size: [PAPER.w, PAPER.h], page_count: layout.pages.length,
    coord: 'box = [x, y, w, h] in pt, origin at top-left of each page, page starts at 1',
    note: 'web version: recognized is an on-device OCR guess of the handwriting (often wrong) or, when edited is true, text the student corrected by hand. Grade from the handwriting in the PDF.',
    ocr: read.ok ? 'on-device' : 'failed',
    answers};
  status.textContent = '제출 파일을 만드는 중…';
  await new Promise(r => setTimeout(r, 30));
  const pdf = buildPDF(layout.pages.map((_, i) => renderPageCanvas(layout, i, strokes, 1190)));
  status.remove();

  store.submits[task.date] = submit; LS.set('submits', store.submits);
  const st = stateOf(task.date); st.submitted = true; store.states[task.date] = st; LS.set('states', store.states);
  await idbSet('submitpdf:' + task.date, pdf);
  showSubmitDone(task, pdf, submit, read.ok);
}

// 파일 내보내기. Claude 페이지 안에서는 페이지의 저장 기능(아이패드 Claude 앱에서는 공유 창)을 쓰고,
// 일반 웹 주소에서는 브라우저 다운로드를 쓴다.
let claudeDownloads;
async function getClaudeDownloads() {
  if (claudeDownloads !== undefined) return claudeDownloads;
  if (!window.claude || !window.claude.use) return (claudeDownloads = null);
  try {
    claudeDownloads = await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]);
  } catch (e) { claudeDownloads = null; }
  return claudeDownloads;
}
async function downloadBlob(blob, name) {
  const dl = await getClaudeDownloads();
  if (dl) {
    try { await dl.save({filename: name, data: blob}); return true; }
    catch (e) {
      if (e && e.code === 'declined') return false;
      toast('파일을 저장하지 못했어요' + (e && e.code ? ' (' + e.code + ')' : '') + '. 잠시 뒤 다시 눌러 주세요.');
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', {href: url, download: name});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
// 확인 창(브라우저 기본 confirm은 Claude 페이지 안에서 막혀 있다)
function ask(title, message, okLabel, cancelLabel) {
  return new Promise(resolve => {
    const close = v => { back.remove(); resolve(v); };
    const back = h('div', {class: 'modal'}, h('div', {class: 'box'},
      h('div', {style: 'font-size:20px;font-weight:700;margin-bottom:8px'}, title),
      h('div', {class: 'sub'}, message),
      h('div', {class: 'btns', style: 'justify-content:flex-end'},
        h('button', {class: 'btn', onclick: () => close(false)}, cancelLabel),
        h('button', {class: 'btn primary', onclick: () => close(true)}, okLabel))));
    document.body.append(back);
  });
}
async function shareFiles(files, title) {
  try {
    if (navigator.canShare && navigator.canShare({files})) { await navigator.share({files, title}); return true; }
  } catch (e) { if (e && e.name === 'AbortError') return true; }
  return false;
}

function showSubmitDone(task, pdf, submit, ocrOk) {
  const answers = submit.answers;
  const pdfName = 'submit_' + task.date + '.pdf', jsonName = 'submit_' + task.date + '.json';
  const blank = answers.filter(a => a.type === 'grammar_choice' ? !a.recognized : !a.written).length;
  const jsonBlob = () => new Blob([JSON.stringify(submit, null, 2)], {type: 'application/json'});
  const saveSubmit = () => { store.submits[task.date] = submit; LS.set('submits', store.submits); };

  const rows = answers.slice().sort((x, y) => x.number - y.number).map(a => {
    const row = h('div', {class: 'ans'}, h('span', {class: 'n'}, a.number + '.'));
    if (a.type === 'grammar_choice') {
      row.append(h('span', {class: 'v'}, a.recognized || '(표시 없음)'));
    } else if (!a.written) {
      row.append(h('span', {class: 'v', style: 'color:var(--sub)'}, '(빈 칸)'));
    } else {
      row.append(h('input', {type: 'text', value: a.recognized, placeholder: '못 읽었어요 — 직접 적어도 됩니다',
        autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false',
        onchange: e => { a.recognized = e.target.value.trim(); a.edited = true; saveSubmit(); }}));
    }
    return row;
  });

  const panel = h('div', {class: 'panel'}, h('div', {class: 'wrap'},
    h('h1', null, '제출 준비 완료'),
    h('div', {class: 'card'},
      h('div', {class: 'title', style: 'font-size:22px'}, titleFor(task.date)),
      h('div', {class: 'sub'}, '제출 파일 2개가 준비됐어요. 아래 버튼으로 메일에 첨부해 보내세요.'),
      h('div', {class: 'mono', style: 'margin-top:8px'}, pdfName, h('br'), jsonName),
      blank > 0 && h('div', {class: 'sub', style: 'margin-top:8px;color:var(--red)'}, '아직 비어 있는 답 칸이 ' + blank + '개 있어요.'),
      h('div', {class: 'btns'},
        h('button', {class: 'btn primary', onclick: async () => {
          const files = [new File([pdf], pdfName, {type: 'application/pdf'}), new File([jsonBlob()], jsonName, {type: 'application/json'})];
          if (await shareFiles(files, titleFor(task.date))) return;
          if (await shareFiles([files[0]], titleFor(task.date))) { toast('PDF만 공유했어요. JSON은 "JSON 저장"으로 따로 보내 주세요.'); return; }
          // 공유 창을 못 여는 곳(Claude 페이지 등)에서는 두 파일을 차례로 내보낸다.
          if (await downloadBlob(pdf, pdfName)) await downloadBlob(jsonBlob(), jsonName);
        }}, '메일·공유로 보내기'),
        h('button', {class: 'btn', onclick: () => downloadBlob(pdf, pdfName)}, 'PDF 저장'),
        h('button', {class: 'btn', onclick: () => downloadBlob(jsonBlob(), jsonName)}, 'JSON 저장'))),
    h('div', {class: 'card'},
      h('div', {class: 'label'}, '앱이 읽은 내 답'),
      h('div', {class: 'sub', style: 'margin-bottom:10px'}, ocrOk
        ? '손글씨를 이 기기 안에서 읽은 결과예요. 틀리게 읽힌 칸은 눌러서 고칠 수 있어요(펜슬로 칸에 써도 글자로 바뀝니다). 채점은 PDF의 손글씨를 기준으로 하니 그대로 보내도 괜찮아요.'
        : '손글씨 읽기를 불러오지 못했어요. 필요하면 칸을 눌러 직접 적어 주세요. 채점은 PDF의 손글씨를 기준으로 하니 그대로 보내도 괜찮아요.'),
      rows),
    h('div', {class: 'btns'},
      h('button', {class: 'btn', onclick: () => { panel.remove(); bar.hidden = false; sheet.hidden = false; }}, '시험지로 돌아가기'),
      h('button', {class: 'btn primary', onclick: closeExam}, '완료'))));
  const bar = $overlay.querySelector('.xbar'), sheet = $overlay.querySelector('.sheet');
  bar.hidden = true; sheet.hidden = true;
  $overlay.append(panel);
}

// ───────────────────────── 기록 ─────────────────────────
function historyView() {
  if (!view.month) {
    const r = latestResult(), t = currentTask();
    const focus = (r && r.date) || (t && t.date) || today();
    view.month = focus.slice(0, 7); view.sel = focus;
  }
  const [yy, mm] = view.month.split('-').map(Number);
  const first = new Date(yy, mm - 1, 1, 12), count = new Date(yy, mm, 0).getDate();
  const shift = d => { const n = new Date(yy, mm - 1 + d, 1, 12); view.month = ymd(n).slice(0, 7); render(); };
  const cal = h('div', {class: 'cal'}, WD.map(w => h('div', {class: 'wd'}, w)));
  for (let i = 0; i < first.getDay(); i++) cal.append(h('div'));
  for (let d = 1; d <= count; d++) {
    const date = view.month + '-' + pad2(d), r = store.results[date];
    cal.append(h('button', {class: (date === today() ? 'today ' : '') + (date === view.sel ? 'sel' : ''), onclick: () => { view.sel = date; render(); }},
      d, h('small', null, r ? r.score + '/' + r.total : (store.tasks[date] ? '○' : ''))));
  }
  return h('div', {class: 'wrap'}, h('h1', null, '기록'),
    h('div', {class: 'card'},
      h('div', {class: 'cal-head'}, h('button', {onclick: () => shift(-1)}, '‹'), h('b', null, yy + '.' + pad2(mm)), h('button', {onclick: () => shift(1)}, '›')),
      cal,
      h('div', {class: 'sub', style: 'margin-top:10px;font-size:13px'}, '26/30 결과 있음   ○ 과제만 있음')),
    view.sel ? recordCard(view.sel) : h('div', {class: 'card'}, h('div', {class: 'sub'}, '날짜를 누르면 그날의 점수와 피드백을 볼 수 있어요.')),
    h('div', {class: 'btns'}, h('button', {class: 'btn', onclick: () => $file.click()}, '결과 파일 가져오기')));
}

function recordScreen() {
  return h('div', {class: 'wrap'}, h('button', {class: 'back', onclick: () => go('home')}, '‹ 홈'), recordCard(view.date));
}

function recordCard(date) {
  const result = store.results[date], task = store.tasks[date];
  const hasPdf = !!(store.meta[date] && store.meta[date].resultPdf);
  const submitted = stateOf(date).submitted;
  const card = h('div', {class: 'card'}, h('div', {class: 'title', style: 'font-size:22px'}, titleFor(date)));
  if (result) {
    card.append(h('div', {class: 'score'}, result.score, h('small', null, ' / ' + result.total)), ...sectionScores(date).map(ratio));
  } else if (task) {
    card.append(h('div', {class: 'sub'}, submitted ? '제출했어요. 결과 파일(result_' + date + '.json / .pdf)을 가져오면 점수와 피드백이 여기에 나와요.' : '아직 제출하지 않은 과제예요.'));
  } else if (!hasPdf) {
    card.append(h('div', {class: 'sub'}, '이 날짜에는 기록이 없어요.'));
  }
  const btns = h('div', {class: 'btns'});
  if (result && task) btns.append(h('button', {class: 'btn primary', onclick: () => showPaper(date, true)}, '피드백 보기'));
  if (hasPdf) btns.append(h('button', {class: 'btn', onclick: () => openStoredPDF('resultpdf:' + date, 'result_' + date + '.pdf')}, '받은 피드백 PDF'));
  if (submitted && task) btns.append(h('button', {class: 'btn', onclick: () => showPaper(date, false)}, '제출한 시험지'));
  if (btns.children.length) card.append(btns);
  if (result && (result.wrong || []).length) {
    const layout = task ? layoutFor(task) : null;
    const rec = {};
    ((store.submits[date] || {}).answers || []).forEach(a => { rec[a.id] = a.recognized; });
    card.append(h('hr'), h('div', {style: 'font-size:17px;font-weight:700'}, '틀린 문제'));
    for (const w of result.wrong) {
      const box = layout && layout.boxes.find(b => b.id === w.id);
      card.append(h('div', {class: 'wrong'},
        h('b', null, box ? box.number + '. ' + box.prompt : w.id),
        box && h('div', {class: 'sub'}, '내 답(앱이 읽음): ' + (rec[w.id] || '(없음)') + '    정답: ' + box.answer),
        w.feedback && h('div', {class: 'fb'}, w.feedback)));
    }
  }
  return card;
}

async function openStoredPDF(key, name) {
  const blob = await idbGet(key);
  if (!blob) { toast('이 기기에 저장된 PDF를 찾지 못했어요. 다시 가져와 주세요.'); return; }
  const file = new File([blob], name, {type: 'application/pdf'});
  if (await shareFiles([file], name)) return;
  await downloadBlob(blob, name);
}

// 내 손글씨 시험지(+빨간 피드백)를 앱 안에서 보여준다.
async function showPaper(date, withFeedback) {
  const task = store.tasks[date], layout = layoutFor(task);
  const saved = (await idbGet('ink:' + date)) || [];
  const strokes = layout.pages.map((_, i) => saved[i] || []);
  const result = withFeedback ? store.results[date] : null;
  const rec = {};
  ((store.submits[date] || {}).answers || []).forEach(a => { rec[a.id] = a.recognized; });
  const pagesEl = h('div', {class: 'pages'});
  const name = (withFeedback ? 'feedback_' : 'submit_') + date + '.pdf';
  const bar = h('div', {class: 'xbar'},
    h('button', {class: 'plain', onclick: () => { $overlay.hidden = true; $overlay.textContent = ''; }}, '✕ 닫기'),
    h('span', {class: 't'}, (withFeedback ? '피드백 · ' : '제출한 시험지 · ') + titleFor(date)),
    h('span', {class: 'sp'}),
    h('button', {onclick: async () => {
      const pdf = buildPDF(layout.pages.map((_, i) => renderPageCanvas(layout, i, strokes, 1190, result, rec)));
      if (!(await shareFiles([new File([pdf], name, {type: 'application/pdf'})], name))) downloadBlob(pdf, name);
    }}, 'PDF로 내보내기'));
  $overlay.textContent = '';
  $overlay.append(bar, h('div', {class: 'sheet'}, pagesEl));
  $overlay.hidden = false;
  const px = Math.min(1400, Math.round(Math.min(920, window.innerWidth) * (window.devicePixelRatio || 1)));
  layout.pages.forEach((_, i) => {
    const c = renderPageCanvas(layout, i, strokes, px, result, rec);
    c.style.touchAction = 'auto';
    pagesEl.append(h('div', {class: 'page'}, c));
  });
}

// ───────────────────────── 시작 ─────────────────────────
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
