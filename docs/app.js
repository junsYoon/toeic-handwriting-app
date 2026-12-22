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
// 하루는 새벽 4시에 바뀐다(0~4시는 아직 전날). 과제 파일은 그 전(새벽 3시쯤)에 올라온다.
const DAY_START_HOUR = 4;
const appNow = () => new Date(Date.now() - DAY_START_HOUR * 3600 * 1000);
const today = () => ymd(appNow());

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
// 미리보기: 내일 과제를 저장하지 않고 잠깐 열어 본다. 미리 쓴 필기는 따로 두어 실제 과제·백업·제출에 섞이지 않는다.
let preview = null;
const isPreview = date => !!preview && preview.date === date;
const taskOf = date => isPreview(date) ? preview : store.tasks[date];
const inkKey = date => (isPreview(date) ? 'pvink:' : 'ink:') + date;
async function openPreview() {
  const d = appNow(); d.setDate(d.getDate() + 1);
  const date = ymd(d);
  if (store.tasks[date]) { preview = null; go('study', {date}); return; }
  try {
    const task = await getJSON('tasks/task_' + date + '.json');
    if (!task || task.date !== date || !Array.isArray(task.test)) throw new Error('bad');
    preview = task;
    go('study', {date});
  } catch (e) { toast('내일 과제가 아직 올라오지 않았어요.'); }
}
function dayNumber(date) {
  const task = taskOf(date);
  if (task && Number.isInteger(task.day)) return task.day;
  const dates = taskDates(), i = dates.indexOf(date);
  return i >= 0 ? i + 1 : dates.filter(d => d < date).length + 1;
}
const titleFor = date => 'Day ' + dayNumber(date) + ' · ' + dotted(date);

const SECTIONS = [
  {key: 'words_basic', title: '왕기초 영단어', short: '왕기초'},
  {key: 'words_noraengi', title: '노랭이', short: '노랭이'},
  {key: 'sentences', title: '기초 문장', short: '문장'},
  {key: 'grammar', title: '기초 문법', short: '문법'},
  {key: 'lc', title: 'LC 듣기', short: 'LC'}
];
// LC는 {minutes, steps, links, sentences} 묶음이라 개수는 따라 말할 문장 수로 센다.
const sectionItems = (task, key) => { const v = (task.study || {})[key]; return key === 'lc' ? ((v && v.sentences) || []) : (v || []); };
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
const PAPER = {w: 595, h: 842, left: 50, right: 50, top: 54, bottom: 50};
PAPER.cw = PAPER.w - PAPER.left - PAPER.right;
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const INK = '#111111', PAPER_COLOR = '#F4F8F1', RULE = '#BDBDBD', RED = '#C0392B';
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

// 시험지 글자 크기·간격. OLD_STYLE은 예전 배치로 쓴 필기를 새 배치로 옮길 때만 쓴다.
const OLD_STYLE = {title: [22, 28, 4], date: [14, 19, 26], partHd: [16, 22, 5], partIns: [13, 18, 22], partGap: 8,
  ins: [12, 16, 4], prompt: [18, 27], indent: 36, choice: [17, 25], choiceIndent: 36, rowMin: 22, rowPad: 12, rowTop: 6,
  wordH: 36, wordFb: 22, sentH: 72, sentFb: 36, choiceFb: 24, gap: 4, choiceGap: 8, blockGap: 12};
const STYLE = {title: [17, 22, 2], date: [11, 15, 14], partHd: [13, 18, 3], partIns: [10.5, 14, 12], partGap: 6,
  ins: [10, 13, 2], prompt: [13.5, 19], indent: 26, choice: [13, 18], choiceIndent: 28, rowMin: 18, rowPad: 5, rowTop: 3,
  wordH: 32, wordFb: 15, sentH: 64, sentFb: 28, choiceFb: 15, gap: 3, choiceGap: 4, blockGap: 8, wordCols: 2, mixedCols: 2, colGap: 26, fullLine: true};

function buildLayout(task, L) {
  L = L || STYLE;
  const pages = [{texts: [], rules: []}];
  const boxes = [];
  let y = PAPER.top, number = 1;
  const limit = PAPER.h - PAPER.bottom;
  const cur = () => pages[pages.length - 1];
  const ensure = hh => { if (y + hh > limit) { pages.push({texts: [], rules: []}); y = PAPER.top; } };
  const put = (lines, x, yy, size, weight, lineH) => cur().texts.push({lines, x, y: yy, size, weight, lineH});
  const block = (text, size, weight, lineH, width) => { const lines = wrapText(text, size, weight, width); return {lines, h: lines.length * lineH}; };

  put(['TOEIC Daily Test'], PAPER.left, y, L.title[0], 700, L.title[1]); y += L.title[1] + L.title[2];
  put([titleFor(task.date)], PAPER.left, y, L.date[0], 400, L.date[1]); y += L.date[1] + L.date[2];

  const test = task.test || [];
  const words = seededShuffle(test.filter(q => q.type === 'word_write'), task.date + '#words');
  const mixed = seededShuffle(test.filter(q => q.type !== 'word_write'), task.date + '#mixed');
  const indent = L.indent;

  function partHeader(text, instruction) {
    const hd = block(text, L.partHd[0], 700, L.partHd[1], PAPER.cw), ins = block(instruction, L.partIns[0], 400, L.partIns[1], PAPER.cw);
    if (y > PAPER.top + 1) y += L.partGap;
    ensure(hd.h + ins.h + 26 + 150);
    put(hd.lines, PAPER.left, y, L.partHd[0], 700, L.partHd[1]); y += hd.h + L.partHd[2];
    put(ins.lines, PAPER.left, y, L.partIns[0], 400, L.partIns[1]); y += ins.h + L.partIns[2];
  }

  // 한 문항의 높이를 잰다(폭 width 안에서).
  function measure(q, instruction, width) {
    const tw = width - indent;
    const ins = instruction ? block(instruction, L.ins[0], 400, L.ins[1], tw) : null;
    const insH = ins ? ins.h + L.ins[2] : 0;
    const prompt = block(q.prompt || '', L.prompt[0], 600, L.prompt[1], tw);
    const parts = q.type === 'grammar_choice'
      ? (q.choices || []).map((c, i) => { const s = splitChoice(c, i); const b = block(s.body, L.choice[0], 400, L.choice[1], tw - L.choiceIndent); return {letter: s.letter, lines: b.lines, h: b.h}; })
      : [];
    let answerH, feedbackH;
    if (q.type === 'word_write') { answerH = L.wordH; feedbackH = L.wordFb; }
    else if (q.type === 'sentence') { answerH = L.sentH; feedbackH = L.sentFb; }
    else { answerH = parts.reduce((s, p) => s + Math.max(p.h, L.rowMin) + L.rowPad, 0); feedbackH = L.choiceFb; }
    const gap = q.type === 'grammar_choice' ? L.choiceGap : L.gap;
    return {ins, insH, prompt, parts, answerH, feedbackH, gap, tw, h: insH + prompt.h + gap + answerH + feedbackH + L.blockGap};
  }
  // 잰 문항을 (x0, y0)에 놓는다. 답 쓰는 줄은 promptH 아래에 맞춘다(옆 칸과 줄을 맞추려고).
  function place(q, m, x0, y0, promptH) {
    const textX = x0 + indent, textW = m.tw, choiceX = textX + L.choiceIndent;
    let yy = y0;
    if (m.ins) put(m.ins.lines, textX, yy, L.ins[0], 400, L.ins[1]);
    yy += m.insH + (m.pad || 0);
    put([number + '.'], x0, yy, L.prompt[0], 600, L.prompt[1]);
    put(m.prompt.lines, textX, yy, L.prompt[0], 600, L.prompt[1]);
    yy += promptH + m.gap;
    // 답 쓰는 줄은 번호의 왼쪽 끝에서 시작해 칸 끝까지(좌우 여백이 같게). 보기는 문제 글에 맞춘다.
    const lineX = L.fullLine && q.type !== 'grammar_choice' ? x0 : textX, lineW = textX + textW - lineX;
    const rect = [lineX, yy, lineW, m.answerH];
    const choiceRects = [], letters = [];
    if (q.type === 'word_write') {
      cur().rules.push([lineX, yy + m.answerH - 1, lineW]);
    } else if (q.type === 'sentence') {
      cur().rules.push([lineX, yy + m.answerH / 2 - 1, lineW], [lineX, yy + m.answerH - 1, lineW]);
    } else {
      let rowY = yy;
      for (const p of m.parts) {
        const rowH = Math.max(p.h, L.rowMin) + L.rowPad;
        put(['(' + p.letter + ')'], textX, rowY + L.rowTop, L.choice[0], 400, L.choice[1]);
        put(p.lines, choiceX, rowY + L.rowTop, L.choice[0], 400, L.choice[1]);
        choiceRects.push([textX, rowY, textW, rowH]);
        letters.push(p.letter);
        rowY += rowH;
      }
    }
    yy += m.answerH;
    const feedbackRect = [lineX, yy + 2, lineW, m.feedbackH - 2];
    boxes.push({id: q.id, type: q.type, number, page: pages.length, rect, choiceRects, letters, feedbackRect, prompt: q.prompt || '', answer: q.answer || ''});
    number++;
  }
  function addQuestion(q, instruction) {
    const m = measure(q, instruction, PAPER.cw);
    ensure(m.h);
    place(q, m, PAPER.left, y, m.prompt.h);
    y += m.h;
  }
  // 단어는 좌우 여러 단으로 놓는다(1 2 / 3 4 … 순서).
  function addRows(list, cols, insOf) {
    if (!cols || cols < 2) { list.forEach(q => addQuestion(q, insOf(q))); return; }
    const colW = (PAPER.cw - L.colGap * (cols - 1)) / cols;
    for (let i = 0; i < list.length; i += cols) {
      const row = list.slice(i, i + cols), ms = row.map(q => measure(q, insOf(q), colW));
      const ih = Math.max(...ms.map(m => m.insH));
      ms.forEach(m => { m.h += ih - m.insH; m.pad = ih - m.insH; });
      const ph = Math.max(...ms.map(m => m.prompt.h)), rowH = Math.max(...ms.map(m => m.h - m.prompt.h)) + ph;
      ensure(rowH);
      row.forEach((q, k) => place(q, ms[k], PAPER.left + k * (colW + L.colGap), y, ph));
      y += rowH;
    }
  }

  let part = 1;
  if (words.length) {
    partHeader('Part ' + part + '. Words (단어)', '영어 단어를 쓰세요.');
    part++;
    addRows(words, L.wordCols, () => null);
  }
  if (mixed.length) {
    partHeader('Part ' + part + '. Grammar & Sentences (문법·문장)', '문제마다 위의 지시문을 따르세요.');
    addRows(mixed, L.mixedCols, q => q.lc ? 'LC 확인: 알맞은 것에 동그라미' : q.type === 'grammar_choice' ? '알맞은 답에 동그라미' : '영어로 옮기세요');
  }
  return {date: task.date, pages, boxes};
}

// 저장된 필기를 읽는다. 예전 배치(큰 글자)로 쓴 필기는 문제 칸을 따라 새 배치로 옮긴다.
const INK_V = 5;
const INK_STYLES = {1: OLD_STYLE, 2: Object.assign({}, STYLE, {wordCols: 1, mixedCols: 1, fullLine: false}), 3: Object.assign({}, STYLE, {mixedCols: 1, fullLine: false}), 4: Object.assign({}, STYLE, {fullLine: false})};
async function loadInk(task, layout) {
  const saved = await idbGet(inkKey(task.date));
  const out = layout.pages.map(() => []);
  if (!saved) return out;
  const ver = Array.isArray(saved) ? 1 : saved.v, pagesIn = Array.isArray(saved) ? saved : (saved.pages || []);
  if (!INK_STYLES[ver]) { pagesIn.forEach((p, i) => { if (out[i]) out[i] = p; }); return out; }
  const old = buildLayout(task, INK_STYLES[ver]);
  const span = b => [b.rect[1] - 30, b.feedbackRect[1] + b.feedbackRect[3]];
  pagesIn.forEach((list, pi) => {
    const cands = old.boxes.filter(b => b.page === pi + 1);
    for (const s of (list || [])) {
      if (!s.pts || !s.pts.length || !cands.length) continue;
      const cy = s.pts.reduce((a, p) => a + p[1], 0) / s.pts.length;
      let best = null, bd = Infinity;
      for (const b of cands) {
        const sp = span(b), d = cy < sp[0] ? sp[0] - cy : cy > sp[1] ? cy - sp[1] : 0;
        if (d < bd) { bd = d; best = b; }
      }
      const nb = layout.boxes.find(b => b.id === best.id);
      if (!nb) continue;
      let from = best.rect, to = nb.rect;
      if (best.type === 'grammar_choice') {   // 동그라미는 보기 줄 단위로 옮긴다
        let k = 0, kd = Infinity;
        best.choiceRects.forEach((r, i) => { const d = Math.abs(r[1] + r[3] / 2 - cy); if (d < kd) { kd = d; k = i; } });
        if (nb.choiceRects[k]) { from = best.choiceRects[k]; to = nb.choiceRects[k]; }
      }
      const fy = to[3] / from[3], fx = Math.min(1, to[2] / from[2]);
      out[nb.page - 1].push({pts: s.pts.map(p => { const q = [r2(to[0] + (p[0] - from[0]) * fx), r2(to[1] + (p[1] - from[1]) * fy)]; if (p[2] != null) q.push(p[2]); return q; })});
    }
  });
  await idbSet(inkKey(task.date), {v: INK_V, pages: out});
  return out;
}
const r2 = v => Math.round(v * 100) / 100;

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

// 획 그리기(잉크펜 느낌): 선을 굵기가 있는 "띠"로 채워 그린다. 점 사이는 곡선으로 잇고,
// 굵기(p[2], 0~1: 느리게·세게 쓰면 굵게)는 띠를 따라 부드럽게 변한다. 선 굵기를 토막마다 바꾸는 방식보다 매끈하다.
const PEN_W = 1.85;
const widthAt = (p, base) => base * (0.38 + 1.15 * (p[2] == null ? 0.5 : p[2]));
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// a → (c를 지나는 곡선) → b 를 굵기 wA → wB 로 채운다. c가 없으면 직선.
function ribbon(ctx, a, c, b, wA, wB) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + (c ? Math.hypot(c[0] - (a[0] + b[0]) / 2, c[1] - (a[1] + b[1]) / 2) : 0);
  const n = Math.max(2, Math.min(14, Math.ceil(len / Math.max(0.35, Math.min(wA, wB) * 0.4))));
  const L = [], R = [];
  let nx = 0, ny = 0;
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = 1 - t;
    let x, y, dx, dy;
    if (c) {
      x = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0]; y = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
      dx = 2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]); dy = 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]);
    } else { x = a[0] + (b[0] - a[0]) * t; y = a[1] + (b[1] - a[1]) * t; dx = b[0] - a[0]; dy = b[1] - a[1]; }
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) { nx = -dy / d; ny = dx / d; }
    const hw = (wA + (wB - wA) * t) / 2;
    L.push([x + nx * hw, y + ny * hw]); R.push([x - nx * hw, y - ny * hw]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let k = 1; k <= n; k++) ctx.lineTo(L[k][0], L[k][1]);
  for (let k = n; k >= 0; k--) ctx.lineTo(R[k][0], R[k][1]);
  ctx.closePath();
  // 이음매와 끝은 둥글게 덮는다
  ctx.moveTo(a[0] + wA / 2, a[1]); ctx.arc(a[0], a[1], wA / 2, 0, Math.PI * 2);
  ctx.moveTo(b[0] + wB / 2, b[1]); ctx.arc(b[0], b[1], wB / 2, 0, Math.PI * 2);
  ctx.fill();
  // 토막끼리 맞닿는 곳에 가는 틈(계단)이 보이지 않게 가장자리를 한 픽셀쯤 덧칠한다.
  ctx.strokeStyle = ctx.fillStyle; ctx.lineJoin = 'round';
  ctx.lineWidth = 1.2 / (ctx.getTransform().a || 1);
  ctx.stroke();
}
// i번째 점을 지나는 토막(앞 점과의 중간 → 뒤 점과의 중간). i = 0 은 첫 반 토막, i = n-1 은 마지막 반 토막.
function strokeSegment(ctx, p, i, base) {
  const n = p.length, w = k => widthAt(p[k], base);
  if (i === 0) ribbon(ctx, p[0], null, mid(p[0], p[1]), w(0), (w(0) + w(1)) / 2);
  else if (i === n - 1) ribbon(ctx, mid(p[n - 2], p[n - 1]), null, p[n - 1], (w(n - 2) + w(n - 1)) / 2, w(n - 1));
  else ribbon(ctx, mid(p[i - 1], p[i]), p[i], mid(p[i], p[i + 1]), (w(i - 1) + w(i)) / 2, (w(i) + w(i + 1)) / 2);
}
function drawStroke(ctx, stroke, width) {
  const p = stroke.pts, base = width || PEN_W;
  if (!p.length) return;
  ctx.fillStyle = stroke.c || INK;
  if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], widthAt(p[0], base) * 0.55, 0, Math.PI * 2); ctx.fill(); return; }
  for (let i = 0; i < p.length; i++) strokeSegment(ctx, p, i, base);
}

function drawFeedback(ctx, layout, index, result, recognized) {
  if (index === 0) {
    ctx.fillStyle = RED; ctx.font = fontOf(22, 700); ctx.textAlign = 'right';
    ctx.fillText(result.score + ' / ' + result.total, PAPER.w - PAPER.right, PAPER.top + 19);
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
        const m = {x: r[0] - 4, y: r[1] + 1, w: 28, h: r[3] - 2};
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
    const maxLines = Math.max(1, Math.floor(f[3] / 13));
    const lines = wrapText(text, 10.5, 500, f[2]).slice(0, maxLines);
    ctx.fillStyle = RED; ctx.font = fontOf(10.5, 500);
    lines.forEach((line, i) => ctx.fillText(line, f[0], f[1] + 10 + i * 13));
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
const APP_VERSION = 'v28';   // 내부 버전(화면에는 보이지 않는다)
const PDF_PX = 1785;   // 쪽 가로 픽셀(A4 기준 약 216dpi)
function dataURLBytes(url) {
  const bin = atob(url.split(',')[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function buildPDF(canvases) {   // canvases: 캔버스를 돌려주는 함수들(한 장씩 만들고 바로 비운다)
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
  canvases.forEach((make, i) => {
    const pageNo = 3 + i * 3, contentNo = pageNo + 1, imageNo = pageNo + 2;
    const c = make();
    const jpg = dataURLBytes(c.toDataURL('image/jpeg', 0.92));
    const cw = c.width, ch = c.height;
    c.width = c.height = 0;
    const content = 'q ' + PAPER.w + ' 0 0 ' + PAPER.h + ' 0 0 cm /Im0 Do Q';
    obj(pageNo, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAPER.w + ' ' + PAPER.h + '] /Resources << /XObject << /Im0 ' + imageNo + ' 0 R >> >> /Contents ' + contentNo + ' 0 R >>'));
    obj(contentNo, () => push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
    obj(imageNo, () => {
      push('<< /Type /XObject /Subtype /Image /Width ' + cw + ' /Height ' + ch + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n');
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

// ───────────────────────── 과제 자동 받기 ─────────────────────────
// 같은 주소의 tasks/ 에 날짜별 과제가 올라온다. 앱을 열 때(그리고 다시 화면에 돌아올 때) 없는 날짜 것을 받아 둔다.
// results/ 에 채점 결과가 올라와 있으면 그것도 받는다. 실패해도(오프라인 등) 조용히 넘어간다.
let syncing = false;
async function getJSON(path) {
  const res = await fetch(path, {cache: 'no-store'});
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
async function syncTasks() {
  if (syncing || !/^https?:$/.test(location.protocol)) return;
  syncing = true;
  let changed = false;
  try {
    const t = today();
    let dates = [t];
    try { dates = ((await getJSON('tasks/index.json')).dates || []).filter(d => d <= t).slice(-14).concat(t); } catch (e) {}
    dates = Array.from(new Set(dates)).sort();
    const recent = dates.slice(-3);
    for (const d of dates) {
      if (!parseDate(d)) continue;
      const have = store.tasks[d];
      if (have && !recent.includes(d)) continue;
      try {
        const task = await getJSON('tasks/task_' + d + '.json');
        if (!task || task.date !== d || !Array.isArray(task.test) || JSON.stringify(task) === JSON.stringify(have)) continue;
        const st = store.states[d] || {};
        const started = st.submitted || (st.studied && st.studied.length);
        // 이미 시작한 과제는 시험 문항이 그대로일 때만(공부 내용만 바뀐 경우) 새 것으로 바꾼다.
        if (have && started && JSON.stringify(task.test) !== JSON.stringify(have.test)) continue;
        store.tasks[d] = task; changed = true;
      } catch (e) {}
    }
    for (const d of Object.keys(store.states)) {
      if (!store.states[d].submitted || store.results[d]) continue;
      try {
        const r = await getJSON('results/result_' + d + '.json');
        if (r && typeof r.score === 'number') { r.total = r.total || 0; r.wrong = r.wrong || []; store.results[d] = r; LS.set('results', store.results); changed = true; }
      } catch (e) {}
    }
    if (preview && store.tasks[preview.date]) preview = null;   // 날이 바뀌어 실제 과제가 됐으면 미리보기를 끝낸다
    if (changed) { LS.set('tasks', store.tasks); if (!exam) render(); }
  } finally { syncing = false; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncTasks(); });

const ratio = s => h('div', {class: 'ratio'}, h('span', null, TYPE_LABEL[s.type]),
  h('div', {class: 'bar'}, h('i', {style: 'width:' + (s.total ? 100 * s.correct / s.total : 0) + '%'})),
  h('span', null, s.correct + '/' + s.total));

// ───────────────────────── 홈 ─────────────────────────
function homeView() {
  // ‹ › 로 지난 과제를 넘겨 본다. view.date가 없으면 오늘(가장 최근) 과제.
  const latest = currentTask();
  const task = (view.date && store.tasks[view.date]) || latest;
  const past = !!task && task.date !== latest.date;
  const dates = taskDates().filter(d => d <= today());
  const prev = task && dates.filter(d => d < task.date).pop();
  const next = task && dates.find(d => d > task.date);
  const arrow = (mark, label, date) => h('button', {class: 'daynav', 'aria-label': label, disabled: !date,
    onclick: () => go('home', {date})}, mark);
  const root = h('div', {class: 'wrap'}, h('h1', null, '토익 손글씨 과제'));
  if (task) {
    const secs = sectionsOf(task), done = studiedCount(task), complete = studyComplete(task), submitted = stateOf(task.date).submitted;
    root.append(h('div', {class: 'card'},
      h('div', {class: 'label'}, past ? '지난 과제' : '오늘의 과제'),
      h('div', {class: 'dayhead'},
        arrow('‹', '전날 과제', prev),
        h('div', {class: 'title'}, titleFor(task.date)),
        arrow('›', '다음 날 과제', next)),
      !past && task.date !== today() && h('div', {class: 'sub'}, '오늘(' + dotted(today()) + ') 과제가 아직 올라오지 않아서, 가장 최근 과제를 보여주고 있어요.'),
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
      !complete && h('div', {class: 'sub', style: 'margin-top:12px'}, '섹션을 모두 "다 봤어요"로 체크하면 시험 보기가 열려요.')));
  } else {
    root.append(h('div', {class: 'card'}, h('div', {class: 'label'}, '오늘의 과제'), h('div', {class: 'sub'}, '아직 과제가 없어요. 인터넷에 연결된 상태로 앱을 다시 열면 오늘 과제가 자동으로 들어와요.')));
  }

  root.append(h('button', {class: 'back', style: 'margin:2px 4px 14px', onclick: openPreview}, '내일 과제 미리 보기 ›'));
  const notice = window.backupNotice ? backupNotice() : null;
  if (notice) root.append(notice);
  const r = latestResult();
  root.append(h('div', {class: 'card'},
    h('div', {class: 'label'}, '최근 결과'),
    r ? [
      h('div', {style: 'font-size:17px;font-weight:500'}, titleFor(r.date)),
      h('div', {class: 'score'}, r.score, h('small', null, ' / ' + r.total)),
      sectionScores(r.date).map(ratio),
      h('div', {class: 'btns'}, h('button', {class: 'btn', onclick: () => go('record', {date: r.date})}, '자세히 보기'))
    ] : h('div', {class: 'sub'}, '아직 돌려받은 결과가 없어요. 결과 파일(result_날짜.json, result_날짜.pdf)을 가져오면 여기에 요약이 나와요.')));

  root.append(h('details', {class: 'more'},
    h('summary', null, '⚙︎ 설정'),
    h('div', {class: 'sub'}, '과제는 매일 아침 자동으로 들어옵니다. 파일로 직접 넣어야 할 때만 쓰세요 (task_날짜.json, result_날짜.json / .pdf).'),
    h('div', {class: 'btns'}, h('button', {class: 'btn', onclick: () => $file.click()}, '파일 직접 가져오기')),
    window.backupSettings ? backupSettings() : null));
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
  const task = taskOf(view.date), pv = isPreview(view.date);
  const secs = sectionsOf(task);
  if (!view.sec || !secs.some(s => s.key === view.sec)) {
    view.sec = (secs.find(s => !isStudied(task.date, s.key)) || secs[0] || {}).key;
  }
  const sec = secs.find(s => s.key === view.sec);
  const root = h('div', {class: 'wrap'},
    h('button', {class: 'back', onclick: () => go('home', {date: pv ? undefined : task.date})}, '‹ 홈'),
    h('div', {class: 'sub', style: 'margin-bottom:12px'}, (pv ? '내일 과제 미리보기 · ' : '') + titleFor(task.date)),
    h('div', {class: 'seg'}, secs.map(s => h('button', {class: s.key === view.sec ? 'on' : '', onclick: () => go('study', {date: task.date, sec: s.key, hide: view.hide})},
      s.short + (isStudied(task.date, s.key) ? ' ✓' : '')))));
  if (!sec) return root;
  const items = sectionItems(task, sec.key);
  const isWords = sec.key.startsWith('words');
  root.append(h('div', {class: 'sechead'}, h('b', null, sec.title), h('span', {class: 'num'}, items.length + '개'),
    isWords && h('label', null, h('input', {type: 'checkbox', checked: !!view.hide, onchange: e => { view.hide = e.target.checked; render(); }}), ' 뜻 가리기')));
  // 블록 없이 노트처럼: 가는 줄로만 나눈 목록
  const barSlot = h('div');
  root.append(barSlot);
  if (isWords) {
    root.append(h('div', {class: 'list'}, items.map((w, i) => {
      const ko = h('span', {class: 'ko' + (view.hide ? ' hide' : '')}, view.hide ? '뜻 보기' : w.ko);
      return h('div', {class: 'wrow', onclick: () => { if (view.hide) { const shut = ko.classList.toggle('hide'); ko.textContent = shut ? '뜻 보기' : w.ko; } }},
        h('span', {class: 'n'}, i + 1),
        h('span', {class: 'en'}, w.en, speakBtn(w.en)),
        ko,
        h('span', {class: 'ex'}, w.ex ? [w.ex, w.ex_ko && h('small', null, w.ex_ko)] : ''));
    })));
    prefetchAudio(items.map(w => w.en));
  } else if (sec.key === 'lc') {
    const lc = task.study.lc;
    root.append(h('div', {class: 'list'},
      h('div', {class: 'grow2'},
        h('h3', null, (lc.title || '오늘의 LC') + (lc.minutes ? ' · ' + lc.minutes + '분' : '')),
        (lc.steps || []).length ? h('ul', {class: 'pts'}, lc.steps.map(x => h('li', null, x))) : null,
        (lc.links || []).map(l => h('div', {style: 'margin:8px 0'}, h('a', {href: l.url, target: '_blank', rel: 'noopener', class: 'lnk'}, l.label + ' ↗')))),
      h('div', {class: 'grow2', style: 'padding-bottom:6px'}, h('h3', null, '따라 말하기 · 받아쓰기'),
        h('p', null, '소리 내어 세 번씩 따라 말한 뒤, 뜻만 보고 옆에 펜슬로 받아써 보세요.')),
      items.map((x, i) => h('div', {class: 'srow'}, h('span', {class: 'n'}, i + 1), h('div', null, h('div', {class: 'en'}, x.en), h('div', {class: 'ko'}, x.ko))))));
  } else if (sec.key === 'sentences') {
    root.append(h('div', {class: 'list'}, items.map((x, i) => h('div', {class: 'srow'},
      h('span', {class: 'n'}, i + 1), h('div', null, h('div', {class: 'en'}, x.en), h('div', {class: 'ko'}, x.ko))))));
  } else {
    root.append(h('div', {class: 'list'}, items.map((g, i) => h('div', {class: 'grow2'},
      h('h3', null, (i + 1) + '. ' + (g.title || '')),
      String(g.explain || '').split('\n').map(p => h('p', null, p)),
      (g.points || []).length ? h('ul', {class: 'pts'}, g.points.map(p => h('li', null, p))) : null,
      (g.words || []).length ? h('div', {class: 'gw'}, g.words.map(w => h('span', null, h('b', null, w.en), h('small', null, w.ko)))) : null,
      h('div', {class: 'exs'}, (g.examples || []).map(x => typeof x === 'string'
        ? h('div', {class: 'exl'}, h('div', {class: 'en'}, x))
        : h('div', {class: 'exl'}, h('div', {class: 'en'}, x.en), x.ko && h('div', {class: 'ko'}, x.ko), x.note && h('div', {class: 'note'}, x.note))))))));
  }
  const listEl = root.querySelector('.list');
  if (listEl) barSlot.replaceWith(noteBar(noteLayer(listEl, (pv ? 'pvnote:' : 'note:') + task.date + ':' + sec.key)));
  if (pv) {
    root.append(h('div', {style: 'margin-top:20px'},
      h('div', {class: 'sub', style: 'margin-bottom:10px'}, '내일 과제 미리보기예요. 여기서 본 것과 쓴 것은 내일 실제 과제에 남지 않아요.'),
      h('button', {class: 'btn primary block', onclick: () => openExam(task)}, '시험지 미리 보기')));
    return root;
  }
  const studied = isStudied(task.date, sec.key);
  root.append(h('div', {style: 'margin-top:20px'},
    h('button', {class: 'btn primary block', style: studied ? 'opacity:.55' : '', onclick: () => {
      setStudied(task.date, sec.key, !studied);
      const next = secs.find(s => !isStudied(task.date, s.key));
      if (!studied && next) go('study', {date: task.date, sec: next.key, hide: view.hide}); else render();
    }}, studied ? '다 봤어요 (체크됨)' : '다 봤어요'),
    studyComplete(task) ? h('div', {class: 'sub', style: 'margin-top:10px;color:var(--accent)'}, '섹션을 모두 봤어요. 홈으로 돌아가면 "시험 보기"가 열려 있어요.')
      : studied && h('div', {class: 'sub', style: 'margin-top:10px'}, '다시 누르면 체크가 풀려요.')));
  return root;
}

// ───────────────────────── 시험 ─────────────────────────
let exam = null;
async function openExam(task) {
  const layout = layoutFor(task);
  const strokes = await loadInk(task, layout);
  exam = {task, layout, strokes, history: [], eraser: false, finger: false, canvases: [], near: new Set(), saveTimer: null};

  const penBtn = h('button', {class: 'on', onclick: () => setTool(false)}, '펜');
  const eraserBtn = h('button', {onclick: () => setTool(true)}, '지우개');
  function setTool(eraser) { exam.eraser = eraser; penBtn.className = eraser ? '' : 'on'; eraserBtn.className = eraser ? 'on' : ''; }
  const pagesEl = h('div', {class: 'pages'});
  const sheet = h('div', {class: 'sheet'}, pagesEl,
    isPreview(task.date) ? h('div', {class: 'sub', style: 'text-align:center;padding:24px'}, '미리보기라서 제출은 없어요.')
      : h('div', {class: 'submitrow'}, h('button', {onclick: submitExam}, '제출')));
  const bar = h('div', {class: 'xbar'},
    h('button', {class: 'plain', onclick: closeExam}, '✕ 닫기'),
    h('span', {class: 't'}, (isPreview(task.date) ? '미리보기 · ' : '') + titleFor(task.date)),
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
  // 화면 근처에 있는 쪽만 선명한 캔버스를 유지한다(전체 쪽을 다 크게 잡으면 아이패드 메모리가 모자란다).
  const ex = exam;
  if ('IntersectionObserver' in window) {
    ex.observer = new IntersectionObserver(entries => {
      for (const en of entries) { const i = ex.canvases.indexOf(en.target); if (en.isIntersecting) ex.near.add(i); else ex.near.delete(i); }
      if (exam === ex) sizeCanvases();
    }, {root: sheet, rootMargin: '100% 0px'});
    ex.canvases.forEach(c => ex.observer.observe(c));
  } else ex.canvases.forEach((_, i) => ex.near.add(i));
  sizeCanvases();
}

// 두 손가락으로 확대했을 때도 선이 또렷하게, 확대 배율만큼 캔버스 해상도를 올린다.
const zoomScale = () => Math.max(1, Math.min(2.5, (window.visualViewport && window.visualViewport.scale) || 1));
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { clearTimeout(sizeCanvases.t); sizeCanvases.t = setTimeout(sizeCanvases, 250); });
function sizeCanvases() {
  if (!exam) return;
  exam.canvases.forEach((c, i) => {
    const w = c.clientWidth;
    if (!w) return;
    // 기기 픽셀에 1:1로 맞춘다(레티나에서 흐려지지 않게). 멀리 있는 쪽은 비워 둔다.
    const px = exam.near.has(i) ? Math.min(3200, Math.round(w * Math.min(3, window.devicePixelRatio || 1) * zoomScale())) : 2;
    if (c.width === px) return;
    c.width = px; c.height = Math.max(2, Math.round(px * PAPER.h / PAPER.w));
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
  e.saveTimer = setTimeout(() => idbSet(inkKey(e.task.date), {v: INK_V, pages: e.strokes}), 600);
}

function eraseStrokes(list, p, R) {
  let changed = false;
  for (let i = list.length - 1; i >= 0; i--) {
    const pts = list[i].pts;
    // 점 사이를 촘촘히 채운 뒤, 지우개 원 밖에 있는 구간만 남긴다.
    const dense = [pts[0]];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(d / (R / 4)));
      for (let t = 1; t <= steps; t++) {
        const q = [a[0] + (b[0] - a[0]) * t / steps, a[1] + (b[1] - a[1]) * t / steps];
        if (a[2] != null && b[2] != null) q.push(a[2] + (b[2] - a[2]) * t / steps);
        dense.push(q);
      }
    }
    if (!dense.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < R)) continue;
    const pieces = [];
    let run = [];
    for (const q of dense) {
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < R) { if (run.length > 1) pieces.push(Object.assign({}, list[i], {pts: run})); run = []; }
      else run.push(q.map(r2));
    }
    if (run.length > 1) pieces.push(Object.assign({}, list[i], {pts: run}));
    list.splice(i, 1, ...pieces);
    changed = true;
  }
  return changed;
}
// 펜 점 하나를 만든다. st: 쓰는 중인 획의 상태, q: 펜 위치, k: 좌표 단위 크기(시험지 1, 화면 px는 더 큼)
function penStep(st, q, e, k) {
  const last = st.pts[st.pts.length - 1];
  // 손떨림 보정: 펜 위치를 앞 점 쪽으로 당겨 잔떨림을 없앤다(값이 작을수록 매끈하고, 펜 끝을 조금 늦게 따라온다).
  const x = st.sx + (q[0] - st.sx) * 0.36, y = st.sy + (q[1] - st.sy) * 0.36;
  // 속도: 한꺼번에 들어온 점들은 시간이 같게 찍히기도 해서, 간격을 최소 4ms로 보고 앞 값과 섞어 튀지 않게 한다.
  const dt = Math.max(4, e.timeStamp - st.t), v0 = Math.hypot(q[0] - st.rx, q[1] - st.ry) / dt;
  const v = st.v = (st.v == null ? v0 : st.v * 0.7 + v0 * 0.3);
  let f = 1 / (1 + v * 3 / k);
  if (e.pointerType === 'pen' && e.pressure > 0) f = f * 0.3 + Math.min(1, e.pressure * 1.7) * 0.7;
  f = last[2] * 0.82 + f * 0.18;
  st.sx = x; st.sy = y; st.rx = q[0]; st.ry = q[1]; st.t = e.timeStamp;
  return [r2(x), r2(y), r2(f)];
}
// 획을 마무리한다: 덜 따라온 끝점을 채우고 끝을 가늘게 뺀다.
function penFinish(st) {
  const pts = st.pts, lastP = pts[pts.length - 1];
  if (Math.hypot(st.rx - lastP[0], st.ry - lastP[1]) > 0.25) pts.push([r2(st.rx), r2(st.ry), lastP[2]]);
  const n = pts.length;
  // 손을 뗀 뒤 한 번 더 다듬는다: 위치는 이웃 점과 살짝 평균 내고, 굵기는 다섯 점 평균으로 고르게.
  for (let pass = 0; pass < 2 && n > 4; pass++) {
    const src = pts.map(p => p.slice());
    for (let i = 1; i < n - 1; i++) {
      pts[i][0] = r2((src[i - 1][0] + 2 * src[i][0] + src[i + 1][0]) / 4);
      pts[i][1] = r2((src[i - 1][1] + 2 * src[i][1] + src[i + 1][1]) / 4);
      let sum = 0, cnt = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { sum += src[j][2]; cnt++; }
      pts[i][2] = r2(sum / cnt);
    }
  }
  if (n > 3) [0.2, 0.4, 0.65, 0.85].forEach((m, i) => { const p = pts[n - 1 - i]; if (n - 1 - i > 0) p[2] = r2(p[2] * m); });
  return pts;
}
// 쓰는 중에 새로 정해진 토막 하나를 그린다(완성본과 같은 방식이라 손을 떼도 모양이 바뀌지 않는다).
function drawLive(ctx, pts, base, color) {
  ctx.fillStyle = color || INK;
  const n = pts.length;
  if (n === 2) strokeSegment(ctx, pts, 0, base);
  else strokeSegment(ctx, pts.slice(-3), 1, base);
}

// ───────────────────────── 공부 화면 필기 ─────────────────────────
// 공부 목록 위에 투명한 캔버스를 겹쳐 펜슬로 체크·메모한다. 손가락은 그대로 스크롤·누르기.
const NOTE_COLORS = [['검정', '#111111'], ['빨강', '#D64541'], ['파랑', '#2F5FA8'], ['하늘', '#4FA8DE']];
let note = {color: NOTE_COLORS[0][1], eraser: false};
// ---- 단어 발음: 원어민 녹음(사전 API) 우선, 없으면 기기 음성 ----
// 저장 꼴: {단어: '주소'} 또는 {단어: 숫자(녹음이 없다고 확인한 시각)}. "없음"은 7일 뒤 다시 찾아본다.
const AUDIO_KEY = 'tp.audio2', AUDIO_RETRY = 7 * 864e5;
let audioMap = null, audioEl = null;
const audioWaiting = new Map(), audioFail = new Map();   // audioFail: 이번에 못 찾은 이유('net')
try { localStorage.removeItem('tp.audio'); } catch (e) {}   // 예전 기록(빈 값이 영구 저장되던 것)은 한 번 비운다
function audioCache() {
  if (!audioMap) { try { audioMap = JSON.parse(localStorage.getItem(AUDIO_KEY)) || {}; } catch (e) { audioMap = {}; } }
  return audioMap;
}
// 알고 있는 녹음 주소. 없다고 확인된 단어는 '', 아직 모르면 undefined.
function audioKnown(k) {
  const v = audioCache()[k];
  if (typeof v === 'string' && v) return v;
  if (typeof v === 'number' && Date.now() - v < AUDIO_RETRY) return '';
  return undefined;
}
function audioSave(k, v) {
  audioCache()[k] = v;
  try { localStorage.setItem(AUDIO_KEY, JSON.stringify(audioMap)); } catch (e) {}
}
// ① 무료 사전(Free Dictionary API)의 녹음. 돌려주는 값: 주소 / ''(없음). 접속이 안 되면 오류.
function dictAudio(k) {
  return withTimeout(fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(k)), 8000).then(res => {
    if (res.status === 404) return [];
    if (!res.ok) throw new Error('http ' + res.status);
    return res.json();
  }).then(list => {
    const urls = [];
    for (const e of Array.isArray(list) ? list : []) for (const ph of e.phonetics || []) if (ph.audio) urls.push(ph.audio.startsWith('//') ? 'https:' + ph.audio : ph.audio);
    return urls.find(u => /-us\.mp3/i.test(u)) || urls[0] || '';
  });
}
// ② 구글 사전의 옥스퍼드 미국식 녹음(주소가 단어로 정해져 있다). 실제로 열리는지 소리 없이 확인만 한다.
function probeAudio(url) {
  return new Promise((ok, no) => {
    const a = new Audio();
    const t = setTimeout(() => { a.src = ''; no(new Error('timeout')); }, 8000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => { clearTimeout(t); ok(true); };
    a.onerror = () => { clearTimeout(t); ok(false); };
    a.src = url;
  });
}
function oxfordAudio(k) {
  if (!/^[a-z]+(-[a-z]+)*$/.test(k)) return Promise.resolve('');   // 한 단어만
  const url = 'https://ssl.gstatic.com/dictionary/static/sounds/oxford/' + k + '--_us_1.mp3';
  return probeAudio(url).then(found => found ? url : '');
}
function findAudio(word) {
  const k = word.trim().toLowerCase(), known = audioKnown(k);
  if (known !== undefined) return Promise.resolve(known);
  if (audioWaiting.has(k)) return audioWaiting.get(k);
  let netFail = false;
  const p = dictAudio(k).catch(() => { netFail = true; return ''; })
    .then(url => url || oxfordAudio(k).catch(() => { netFail = true; return ''; }))
    .then(url => {
      if (url) { audioFail.delete(k); audioSave(k, url); }
      else if (netFail) audioFail.set(k, 'net');           // 접속 문제는 기억하지 않는다 → 다음에 다시 찾는다
      else { audioFail.delete(k); audioSave(k, Date.now()); }
      return url;
    }).finally(() => audioWaiting.delete(k));
  audioWaiting.set(k, p);
  return p;
}
// 공부 화면을 열 때 그날 단어의 녹음 주소를 미리 찾아 둔다(4개씩) → 첫 탭부터 녹음이 나온다.
function prefetchAudio(words) {
  const todo = words.map(w => w.trim().toLowerCase()).filter(k => audioKnown(k) === undefined);
  let i = 0;
  const next = () => { if (i >= todo.length) return; const k = todo[i++]; findAudio(k).catch(() => {}).then(next); };
  for (let n = 0; n < 4; n++) next();
}
// iPad Safari는 "누른 그 순간" 바로 시작한 소리만 허락한다. 그래서 버튼을 누르면 기다리지 않고 곧바로 소리를 낸다:
// 녹음 주소를 이미 알면 녹음을, 아직 모르면 기기 음성을(녹음 주소는 뒤에서 찾아 두고 다음부터 쓴다).
let ttsLast = null, speakSeq = 0;
function ttsSpeak(word, seq, why) {
  if (!('speechSynthesis' in window)) { toast('이 기기에서는 발음을 들을 수 없어요.'); return; }
  try {
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    if (speechSynthesis.paused) speechSynthesis.resume();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = 'en-US'; u.rate = 0.9; u.volume = 1;
    let started = false;
    u.onstart = () => { started = true; };
    u.onend = () => { started = true; };
    u.onerror = e => { started = true; if (e.error !== 'interrupted' && e.error !== 'canceled') toast('기기 음성이 재생되지 않았어요 (' + (e.error || '알 수 없음') + ').'); };
    ttsLast = u;                                   // 참조를 잡아 둔다(읽는 도중 사라지는 Safari 버그)
    speechSynthesis.speak(u);
    toast('🔊 ' + word + ' · 기기 음성' + (why ? ' (' + why + ')' : ''));
    setTimeout(() => { if (!started && seq === speakSeq) toast('소리가 시작되지 않았어요. 음량과 무음 모드(제어 센터의 종 모양)를 확인해 주세요.'); }, 2500);
  } catch (err) { toast('기기 음성 오류: ' + err.message); }
}
function speakWord(word) {
  const k = word.trim().toLowerCase(), seq = ++speakSeq, url = audioKnown(k);
  if (!url) {
    const why = url === '' ? '녹음 없음' : audioFail.get(k) === 'net' ? '녹음 사이트 접속 안 됨' : '녹음 찾는 중';
    ttsSpeak(word, seq, why);                      // 누른 순간 바로
    if (url === undefined) findAudio(word).catch(() => {});   // 녹음 주소는 뒤에서 찾아 둔다
    return;
  }
  if (!audioEl) { audioEl = new Audio(); audioEl.preload = 'auto'; }
  let done = false;
  const fallback = why => { if (done || seq !== speakSeq) return; done = true; ttsSpeak(word, seq, why); };
  audioEl.onplaying = () => { if (seq === speakSeq) { done = true; toast('🔊 ' + word + ' · 원어민 녹음'); } };
  audioEl.onerror = () => { delete audioCache()[k]; fallback('녹음 파일 열기 실패'); };   // 다음에 다시 찾는다
  try { if ('speechSynthesis' in window && speechSynthesis.speaking) speechSynthesis.cancel(); } catch (e) {}
  audioEl.src = url;
  const pr = audioEl.play();
  if (pr && pr.catch) pr.catch(err => { if (err && err.name === 'AbortError') return; fallback('녹음 재생 막힘'); });
}
function speakBtn(word) {
  return h('button', {class: 'spk', title: '발음 듣기', 'aria-label': word + ' 발음 듣기', onclick: e => { e.stopPropagation(); const b = e.currentTarget; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 500); speakWord(word); }}, '🔊');
}

function noteLayer(host, key) {
  const canvas = h('canvas', {class: 'notecv'}), ring = h('div', {class: 'ering'});
  ring.hidden = true;
  host.classList.add('notehost');
  host.append(canvas, ring);
  const R = 15, BASE = 2.9;
  let strokes = [], history = [], active = null, scale = 1, saveT = null;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => idbSet(key, {w: host.clientWidth, strokes}), 500); };
  function redraw() {
    const w = host.clientWidth, hh = host.clientHeight;
    if (!w || !hh) return;
    scale = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(12e6 / (w * hh)));
    const pw = Math.round(w * scale), ph = Math.round(hh * scale);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pw, ph);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const s of strokes) drawStroke(ctx, s, BASE);
  }
  idbGet(key).then(saved => {
    if (saved && saved.strokes) {
      const k = saved.w ? host.clientWidth / saved.w : 1;   // 화면 폭이 달라졌으면 같은 비율로 맞춘다
      strokes = Math.abs(k - 1) < 0.01 ? saved.strokes : saved.strokes.map(s => Object.assign({}, s, {pts: s.pts.map(p => [r2(p[0] * k), r2(p[1] * k), p[2]])}));
    }
    redraw();
  });
  if ('ResizeObserver' in window) new ResizeObserver(redraw).observe(host);
  const raw = e => { const r = host.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const showRing = e => { const q = raw(e); ring.style.width = ring.style.height = R * 2 + 'px'; ring.style.left = (q[0] - R) + 'px'; ring.style.top = (q[1] - R) + 'px'; ring.hidden = false; };
  const guard = e => { if (e.target.closest && e.target.closest('.spk')) return; for (const t of e.changedTouches) if (t.touchType === 'stylus') { e.preventDefault(); return; } };
  host.addEventListener('touchstart', guard, {passive: false});
  host.addEventListener('touchmove', guard, {passive: false});
  let penAt = 0;
  host.addEventListener('click', e => { if (Date.now() - penAt < 500) { e.stopPropagation(); e.preventDefault(); } }, true);
  host.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'pen' || active) return;
    if (e.target.closest && e.target.closest('.spk')) return;   // 발음 버튼은 펜슬로도 눌린다
    e.preventDefault();
    try { host.setPointerCapture(e.pointerId); } catch (err) {}
    const q = raw(e);
    if (note.eraser) { active = {id: e.pointerId, erase: true, before: strokes.slice()}; showRing(e); if (eraseStrokes(strokes, q, R)) { active.changed = true; redraw(); } return; }
    active = {id: e.pointerId, stroke: {pts: [[r2(q[0]), r2(q[1]), 0.35]], sx: q[0], sy: q[1], rx: q[0], ry: q[1], t: e.timeStamp}};
  });
  host.addEventListener('pointermove', e => {
    if (note.eraser && e.pointerType === 'pen') showRing(e);
    if (!active || e.pointerId !== active.id) return;
    e.preventDefault();
    const ev = e.getCoalescedEvents ? e.getCoalescedEvents() : [], list = ev.length ? ev : [e];
    if (active.erase) { let ch = false; list.forEach(x => { if (eraseStrokes(strokes, raw(x), R)) ch = true; }); if (ch) { active.changed = true; redraw(); } return; }
    const ctx = canvas.getContext('2d'), pts = active.stroke.pts;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const x of list) {
      const p = penStep(active.stroke, raw(x), x, 1.7), last = pts[pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.4) continue;
      pts.push(p);
      drawLive(ctx, pts, BASE, note.color);
    }
  });
  const finish = e => {
    if (!active || e.pointerId !== active.id) return;
    const a = active; active = null; penAt = Date.now(); ring.hidden = true;
    if (a.erase) { if (a.changed) { history.push({before: a.before}); save(); } return; }
    const stroke = {pts: penFinish(a.stroke), c: note.color};
    strokes.push(stroke); history.push({stroke});
    redraw(); save();
  };
  host.addEventListener('pointerup', finish);
  host.addEventListener('pointercancel', finish);
  host.addEventListener('pointerleave', () => { ring.hidden = true; });
  return {
    undo() {
      const op = history.pop();
      if (!op) return;
      if (op.stroke) { const i = strokes.indexOf(op.stroke); if (i >= 0) strokes.splice(i, 1); } else strokes = op.before;
      redraw(); save();
    },
    clear() { if (!strokes.length) return; history.push({before: strokes.slice()}); strokes = []; redraw(); save(); }
  };
}
function noteBar(layer) {
  const dots = NOTE_COLORS.map(([name, c]) => h('button', {class: 'dotc', title: name, 'aria-label': name, style: 'background:' + c, onclick: () => { note.color = c; note.eraser = false; sync(); }}));
  const er = h('button', {class: 'mini', onclick: () => { note.eraser = !note.eraser; sync(); }}, '지우개');
  function sync() { dots.forEach((d, i) => d.classList.toggle('on', !note.eraser && NOTE_COLORS[i][1] === note.color)); er.classList.toggle('on', note.eraser); }
  sync();
  return h('div', {class: 'notebar'}, h('span', {class: 'lbl'}, '펜슬 필기'), dots, er,
    h('button', {class: 'mini', onclick: () => layer.undo()}, '되돌리기'),
    h('button', {class: 'mini', onclick: () => layer.clear()}, '모두 지우기'));
}

const ERASE_R = 9;   // 지우개 반지름(시험지 단위)
function attachInk(canvas, pageIndex) {
  let active = null; // {id, stroke}
  const raw = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * PAPER.w, (e.clientY - r.top) / r.height * PAPER.h];
  };
  const pos = e => raw(e).map(r2);
  // 펜 점 하나: 손떨림을 줄이려고 앞 점 쪽으로 살짝 당기고, 굵기(0~1)는 빠르면 가늘게·느리면 굵게,
  // 애플펜슬이면 필압도 섞는다. 만년필로 쓴 것처럼 굵기가 자연스럽게 변한다.
  const penPoint = e => penStep(active.stroke, raw(e), e, 1);
  // 지우개가 지우는 범위를 점선 원으로 보여준다.
  const ring = h('div', {class: 'ering'});
  ring.hidden = true;
  canvas.parentNode.append(ring);
  const showRing = e => {
    const r = canvas.getBoundingClientRect(), d = ERASE_R * 2 * r.width / PAPER.w;
    ring.style.width = ring.style.height = d + 'px';
    ring.style.left = (e.clientX - r.left - d / 2) + 'px'; ring.style.top = (e.clientY - r.top - d / 2) + 'px';
    ring.hidden = false;
  };
  canvas.addEventListener('pointerleave', () => { ring.hidden = true; });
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
  function eraseAt(p) {
    const changed = eraseStrokes(exam.strokes[pageIndex], p, ERASE_R);
    if (changed) { active.changed = true; redrawInk(pageIndex); scheduleSave(); }
  }

  canvas.addEventListener('pointerdown', e => {
    if (!drawsWith(e) || active) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    const p = pos(e);
    if (exam.eraser) { active = {id: e.pointerId, erase: true, before: exam.strokes[pageIndex].slice()}; showRing(e); eraseAt(p); return; }
    const q = raw(e);
    active = {id: e.pointerId, stroke: {pts: [[p[0], p[1], 0.35]], sx: q[0], sy: q[1], rx: q[0], ry: q[1], t: e.timeStamp}};
  });
  canvas.addEventListener('pointermove', e => {
    if (exam.eraser && (active || e.pointerType !== 'touch' || exam.finger)) showRing(e); else ring.hidden = true;
    if (!active || e.pointerId !== active.id) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const list = events.length ? events : [e];
    if (active.erase) { list.forEach(ev => eraseAt(pos(ev))); return; }
    if (!active.stroke) return;
    const pts = active.stroke.pts, ctx = inkCtx(pageIndex);
    for (const ev of list) {
      const p = penPoint(ev), last = pts[pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.25) continue;
      pts.push(p);
      drawLive(ctx, pts, PEN_W);
    }
  });
  const finish = e => {
    if (!active || e.pointerId !== active.id) return;
    const a = active; active = null;
    if (a.erase) { if (e.pointerType !== 'mouse') ring.hidden = true; if (a.changed) exam.history.push({type: 'snap', page: pageIndex, before: a.before}); return; }
    const pts = penFinish(a.stroke);
    const stroke = {pts};
    exam.strokes[pageIndex].push(stroke);
    exam.history.push({type: 'add', page: pageIndex, stroke});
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
  if (exam) { clearTimeout(exam.saveTimer); await idbSet(inkKey(exam.task.date), {v: INK_V, pages: exam.strokes}); }
  if (exam && exam.observer) exam.observer.disconnect();
  exam = null;
  $overlay.hidden = true; $overlay.textContent = '';
  render();
}

async function submitExam() {
  if (!(await ask('제출할까요?', '제출 파일(PDF + JSON)을 만듭니다. 제출한 뒤에도 고쳐서 다시 제출할 수 있어요.', '제출', '계속 쓰기'))) return;
  const {task, layout, strokes} = exam;
  clearTimeout(exam.saveTimer);
  await idbSet(inkKey(task.date), {v: INK_V, pages: strokes});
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
  const pdf = buildPDF(layout.pages.map((_, i) => () => renderPageCanvas(layout, i, strokes, PDF_PX)));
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
  const strokes = await loadInk(task, layout);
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
      const pdf = buildPDF(layout.pages.map((_, i) => () => renderPageCanvas(layout, i, strokes, PDF_PX, result, rec)));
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
syncTasks();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(reg => reg.update()).catch(() => {});
  // 새 버전이 깔리면 한 번 새로 연다(시험지를 쓰는 중이면 건드리지 않는다).
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !exam && !window.__reloaded) { window.__reloaded = true; location.reload(); } });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
