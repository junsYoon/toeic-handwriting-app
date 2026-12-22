'use strict';
// 백업: 필기·진행·결과를 한 파일로 묶어 (1) 구글 드라이브의 앱 전용 폴더에 자동으로 올리거나 (2) 파일로 내보낸다.
// 구글 드라이브는 이 앱이 만든 백업 파일만 볼 수 있는 가장 좁은 권한(drive.appdata)을 쓴다. 서버는 없다.
// 클라이언트 ID는 비밀이 아니다. 아래에 적어 두면 사파리 데이터를 지운 뒤에도 "연결"만 누르면 복원된다.
const GDRIVE_CLIENT_ID = '202301996729-a6qp1mpgl7kccnsgv891h8fug0opfb6b.apps.googleusercontent.com';
const GD = {
  name: 'toeic-pen-backup.json',
  scope: 'https://www.googleapis.com/auth/drive.appdata',
  clientId: () => GDRIVE_CLIENT_ID || LS.get('gd.client', ''),
  script: () => LS.get('sb', null),     // {url, key}: 로그인 없는 백업 창구(tools/backup_apps_script.gs)
  token() { if (GD.script()) return 'script'; const t = LS.get('gd.token', null); return t && t.exp > Date.now() + 30000 ? t.value : null; },
  on: () => !!GD.script() || !!LS.get('gd.on', false)
};
const BACKUP_LS = ['tasks', 'states', 'results', 'submits', 'meta'];
const isBackupKey = k => typeof k === 'string' && (k.startsWith('ink:') || k.startsWith('note:'));

async function idbKeys() {
  const d = await db();
  if (!d) return Array.from(memory.keys());
  return new Promise(resolve => {
    try { const r = d.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => resolve(r.result || []); r.onerror = () => resolve([]); }
    catch (e) { resolve([]); }
  });
}
async function makeBackup() {
  const out = {app: 'toeic-pen', version: 1, savedAt: Date.now(), ls: {}, idb: {}};
  for (const k of BACKUP_LS) out.ls[k] = LS.get(k, {});
  for (const k of await idbKeys()) if (isBackupKey(k)) out.idb[k] = await idbGet(k);
  return out;
}
async function applyBackup(b) {
  if (!b || b.app !== 'toeic-pen' || !b.ls) throw new Error('백업 파일이 아니에요.');
  for (const k of BACKUP_LS) if (b.ls[k]) rawLSSet(k, b.ls[k]);
  for (const k of Object.keys(b.idb || {})) if (isBackupKey(k)) await rawIdbSet(k, b.idb[k]);
  rawLSSet('bk.synced', b.savedAt || Date.now());
  localStorage.removeItem('tp.bk.dirty');
}
const hasLocalWork = () => Object.values(LS.get('states', {})).some(s => s.submitted || (s.studied && s.studied.length)) || !!localStorage.getItem('tp.bk.dirty');

// 저장이 일어날 때마다 "바뀜" 표시를 하고, 드라이브가 연결돼 있으면 잠시 뒤 올린다.
const rawLSSet = LS.set.bind(LS), rawIdbSet = idbSet;
let backupTimer = null;
function markDirty() {
  try { localStorage.setItem('tp.bk.dirty', String(Date.now())); } catch (e) {}
  if (!GD.on()) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => driveUpload().catch(() => {}), 8000);
}
LS.set = (k, v) => { rawLSSet(k, v); if (BACKUP_LS.includes(k) && k !== 'tasks') markDirty(); };   // 과제는 서버에서 다시 받으면 되니 '바뀜'으로 치지 않는다
idbSet = async (k, v) => { const r = await rawIdbSet(k, v); if (isBackupKey(k)) markDirty(); return r; };
document.addEventListener('visibilitychange', () => { if (document.hidden && GD.on() && localStorage.getItem('tp.bk.dirty')) driveUpload().catch(() => {}); });

// ── 구글 드라이브 ──
// 백업 창구 호출. Content-Type을 text/plain으로 둬야 사전 요청(CORS preflight) 없이 Apps Script가 받는다.
async function scriptCall(cfg, action, data) {
  const res = await fetch(cfg.url, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({key: cfg.key, action, data})});
  const r = await res.json();
  if (!r.ok) throw new Error(r.error || 'script');
  return r;
}
async function scriptConnect(url, key) {
  url = url.trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { toast('주소는 https://script.google.com/… 로 시작해 /exec 로 끝나야 해요.'); return; }
  if (key.length < 8) { toast('암호는 8자 이상으로 정해 주세요.'); return; }
  try { await scriptCall({url, key}, 'load'); }
  catch (e) { toast(e.message === 'key' ? '암호가 처음 등록한 것과 달라요.' : '창구에 연결하지 못했어요. 주소와 배포 설정을 확인해 주세요.'); return; }
  rawLSSet('sb', {url, key});
  rawLSSet('bk.synced', 0);
  rawLSSet('gd.on', false);
  localStorage.removeItem('tp.gd.token');
  await driveSync(true);
  render();
}
async function gfetch(url, opt) {
  const token = GD.token();
  if (!token) throw new Error('auth');
  const res = await fetch(url, Object.assign({}, opt, {headers: Object.assign({Authorization: 'Bearer ' + token}, (opt || {}).headers)}));
  if (res.status === 401) { localStorage.removeItem('tp.gd.token'); throw new Error('auth'); }
  if (!res.ok) throw new Error('drive ' + res.status);
  return res;
}
async function driveFind() {
  const q = encodeURIComponent("name='" + GD.name + "'");
  const r = await (await gfetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,modifiedTime)&q=' + q)).json();
  return (r.files || [])[0] || null;
}
let uploading = false;
async function driveUpload() {
  if (uploading || !GD.token()) return false;
  uploading = true;
  try {
    const data = await makeBackup(), body = JSON.stringify(data);
    const cfg = GD.script();
    const file = cfg ? null : await driveFind();
    if (cfg) await scriptCall(cfg, 'save', body);
    else if (file) {
      await gfetch('https://www.googleapis.com/upload/drive/v3/files/' + file.id + '?uploadType=media', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body});
    } else {
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({name: GD.name, parents: ['appDataFolder']})], {type: 'application/json'}));
      form.append('file', new Blob([body], {type: 'application/json'}));
      await gfetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {method: 'POST', body: form});
    }
    rawLSSet('bk.synced', data.savedAt);
    localStorage.removeItem('tp.bk.dirty');
    refreshBackupUI();
    return true;
  } finally { uploading = false; }
}
async function driveDownload() {
  const cfg = GD.script();
  if (cfg) { const r = await scriptCall(cfg, 'load'); return r.data ? JSON.parse(r.data) : null; }
  const file = await driveFind();
  if (!file) return null;
  return (await gfetch('https://www.googleapis.com/drive/v3/files/' + file.id + '?alt=media')).json();
}
function driveConnect() {
  const id = GD.clientId();
  if (!id) { toast('먼저 구글 클라이언트 ID를 넣어 주세요.'); return; }
  const redirect = location.origin + location.pathname;
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?response_type=token&client_id=' + encodeURIComponent(id) +
    '&redirect_uri=' + encodeURIComponent(redirect) + '&scope=' + encodeURIComponent(GD.scope) + '&state=gdrive&include_granted_scopes=true';
}
// 연결 직후(또는 앱을 열었을 때): 드라이브 백업과 이 기기를 맞춘다.
async function driveSync(justConnected) {
  if (!GD.on() || !GD.token()) return;
  try {
    const remote = await driveDownload();
    const synced = LS.get('bk.synced', 0), dirty = !!localStorage.getItem('tp.bk.dirty');
    if (remote && remote.savedAt > synced) {
      // 드라이브 쪽이 더 새롭다. 이 기기에 쓴 것이 없으면 바로 복원, 있으면 물어본다.
      if (!hasLocalWork() || await ask('드라이브 백업을 불러올까요?', '구글 드라이브에 더 최근 백업이 있어요 (' + new Date(remote.savedAt).toLocaleString('ko-KR') + '). 불러오면 이 기기의 필기와 기록이 백업 내용으로 바뀝니다.', '불러오기', '이 기기 것 유지')) {
        await applyBackup(remote);
        toast('드라이브 백업을 불러왔어요.');
        setTimeout(() => location.reload(), 600);
        return;
      }
      await driveUpload();
    } else if (dirty || !remote) await driveUpload();
    if (justConnected) toast('구글 드라이브 백업을 켰어요.');
  } catch (e) { if (justConnected) toast('드라이브에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.'); }
  refreshBackupUI();
}
// 구글 로그인에서 돌아왔을 때 주소 끝에 붙은 토큰을 받는다.
(function takeToken() {
  if (!/state=gdrive/.test(location.hash)) { if (GD.on() && GD.token()) driveSync(false); return; }
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  if (p.get('access_token')) {
    rawLSSet('gd.token', {value: p.get('access_token'), exp: Date.now() + (parseInt(p.get('expires_in'), 10) || 3600) * 1000});
    rawLSSet('gd.on', true);
    driveSync(true);
  } else toast('구글 드라이브 연결이 취소됐어요.');
})();

// ── 파일로 내보내기 / 불러오기 ──
async function exportBackup() {
  const blob = new Blob([JSON.stringify(await makeBackup())], {type: 'application/json'});
  const name = 'toeic-pen-backup_' + today() + '.json';
  const file = new File([blob], name, {type: 'application/json'});
  if (navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file]}); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  await downloadBlob(blob, name);
}
const $backupFile = h('input', {type: 'file', accept: '.json,application/json', style: 'display:none', onchange: async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const b = JSON.parse(await f.text());
    if (!(await ask('백업을 불러올까요?', '이 기기의 필기와 기록이 백업 파일 내용으로 바뀝니다.', '불러오기', '취소'))) return;
    await applyBackup(b);
    location.reload();
  } catch (err) { toast('백업 파일을 읽지 못했어요.'); }
}});
document.body.append($backupFile);

// ── 설정 화면 ──
let backupBox = null;
function backupSettings() {
  backupBox = h('div', {class: 'bk'});
  refreshBackupUI();
  return backupBox;
}
function refreshBackupUI() {
  if (!backupBox) return;
  const synced = LS.get('bk.synced', 0), on = GD.on(), token = GD.token(), dirty = !!localStorage.getItem('tp.bk.dirty');
  const status = !on ? '꺼짐' : !token ? '다시 연결이 필요해요 (구글 연결은 1시간마다 끊깁니다)' : dirty ? '올릴 변경 사항이 있어요' : '백업됨';
  backupBox.textContent = '';
  const cfg = GD.script();
  const field = 'margin-top:8px;width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);font-size:14px';
  const url = h('input', {style: field, placeholder: '백업 창구 주소 (https://script.google.com/…/exec)', autocomplete: 'off'});
  const key = h('input', {style: field, type: 'password', placeholder: '백업 암호 (8자 이상)'});
  backupBox.append(...[
    h('div', {class: 'label', style: 'margin-top:18px'}, '백업'),
    h('div', {class: 'sub'}, '구글 드라이브: ' + status + (synced ? ' · 마지막 백업 ' + new Date(synced).toLocaleString('ko-KR') : '')),
    !GDRIVE_CLIENT_ID && h('input', {style: 'margin-top:8px;width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);font-size:14px', placeholder: '구글 클라이언트 ID (….apps.googleusercontent.com)', value: LS.get('gd.client', ''),
      onchange: e => rawLSSet('gd.client', e.target.value.trim())}),
    cfg ? h('div', {class: 'btns'},
      h('button', {class: 'btn', onclick: () => driveSync(true)}, '지금 백업 확인'),
      h('button', {class: 'btn', onclick: () => { localStorage.removeItem('tp.sb'); refreshBackupUI(); }}, '끄기'))
    : [h('div', {class: 'btns'},
        h('button', {class: 'btn', onclick: driveConnect}, on && !token ? '구글 드라이브 다시 연결' : on ? '지금 백업 확인' : '구글 드라이브 연결'),
        on && h('button', {class: 'btn', onclick: () => { rawLSSet('gd.on', false); localStorage.removeItem('tp.gd.token'); refreshBackupUI(); }}, '끄기')),
      h('div', {class: 'sub', style: 'margin-top:14px'}, '로그인 없이 백업: 창구 주소와 암호를 한 번만 넣으면 돼요.'),
      url, key,
      h('div', {class: 'btns'}, h('button', {class: 'btn', onclick: () => scriptConnect(url.value, key.value)}, '로그인 없이 연결'))],
    h('div', {class: 'btns'},
      h('button', {class: 'btn', onclick: exportBackup}, '백업 파일 내보내기'),
      h('button', {class: 'btn', onclick: () => $backupFile.click()}, '백업 파일 불러오기'))
  ].flat().filter(Boolean));
}
// 홈에 한 줄 알림: 백업이 켜져 있는데 연결이 끊겼을 때
function backupNotice() {
  if (!GD.on() || GD.token()) return null;
  return h('div', {class: 'card', style: 'padding:14px 18px'}, h('div', {class: 'sub'}, '구글 드라이브 백업 연결이 끊겼어요. 눌러서 다시 연결하면 그동안의 필기가 올라갑니다.'),
    h('div', {class: 'btns', style: 'margin-top:8px'}, h('button', {class: 'btn', onclick: driveConnect}, '다시 연결')));
}
render();
