// 토익 앱 백업 창구 (Google Apps Script). 구글 로그인 없이 앱이 백업을 내 드라이브에 저장한다.
// 배포: script.google.com → 새 프로젝트 → 이 코드 붙여넣기 → 배포 → 새 배포 → 웹 앱
//       실행 계정 "나", 액세스 "모든 사용자". 나온 /exec 주소를 앱 설정에 넣는다.
// 암호는 코드에 적지 않는다. 처음 연결할 때 넣은 암호가 등록되고(해시만 저장), 이후 같은 암호만 받는다.
const FILE_NAME = 'toeic-pen-backup.json';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    if (!req.key || req.key.length < 8) return reply({ok: false, error: 'key'});
    const hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, req.key, Utilities.Charset.UTF_8));
    const saved = props.getProperty('KEY');
    if (!saved) props.setProperty('KEY', hash);
    else if (saved !== hash) return reply({ok: false, error: 'key'});

    let file = null;
    const id = props.getProperty('FILE_ID');
    if (id) { file = DriveApp.getFileById(id); if (file.isTrashed()) file = null; }

    if (req.action === 'save') {
      if (file) file.setContent(req.data);
      else props.setProperty('FILE_ID', DriveApp.createFile(FILE_NAME, req.data, 'application/json').getId());
      return reply({ok: true});
    }
    if (req.action === 'load') return reply({ok: true, data: file ? file.getBlob().getDataAsString('UTF-8') : null});
    return reply({ok: false, error: 'action'});
  } finally { lock.releaseLock(); }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
