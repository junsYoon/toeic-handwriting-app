# 토익 손글씨 과제 앱 (ToeicPen)

아이패드에서 매일 토익 과제를 공부하고, A4 시험지에 애플 펜슬로 답을 써서 제출하고, 빨간 피드백이 달린 시험지를 돌려받아 달력에 쌓는 개인용 앱입니다.
맥·Xcode 없이 **아이패드의 Swift Playgrounds 앱**에서 바로 열어 실행합니다.

## 웹앱 (`docs/`)

**과제는 매일 자동으로 들어옵니다.** 앱을 열면 `docs/tasks/task_오늘날짜.json`을 스스로 받아 옵니다.
그날 파일은 Claude 예약 작업이 매일 새벽 3시쯤(한국 시간) 만들어 `main`에 올립니다. 앱의 하루는 새벽 4시에 바뀝니다(0~4시는 아직 전날 과제). 규칙은 [`tools/DAILY_TASK.md`](tools/DAILY_TASK.md).
파일을 손으로 넣는 버튼은 홈 맨 아래 "설정" 안에 있습니다.

**백업.** 필기와 기록은 이 기기의 사파리 저장 공간에만 있어서, 사파리 웹사이트 데이터를 지우면 사라집니다.
홈 맨 아래 "설정"에서 두 가지로 백업할 수 있습니다.

- 구글 드라이브 자동 백업: 한 번 연결하면 필기가 바뀔 때마다 드라이브의 앱 전용 숨김 폴더에 올라갑니다
  (이 앱이 만든 백업 파일 하나만 볼 수 있는 `drive.appdata` 권한). 데이터가 지워진 뒤에는 "구글 드라이브 연결"만 누르면 복원됩니다.
  구글 연결은 1시간마다 끊겨서, 끊기면 홈에 뜨는 "다시 연결"을 한 번 눌러야 합니다(서버 없이 하는 방식의 한계).
  쓰려면 구글 클라우드 콘솔에서 OAuth 클라이언트 ID(웹 애플리케이션)를 하나 만들어야 합니다:
  승인된 자바스크립트 원본 `https://junsyoon.github.io`, 승인된 리디렉션 URI `https://junsyoon.github.io/toeic-handwriting-app/`.
  만든 ID를 설정 칸에 붙여 넣거나 `docs/backup.js`의 `GDRIVE_CLIENT_ID`에 적습니다.
- 로그인 없이 자동 백업: `tools/backup_apps_script.gs`를 Apps Script 웹 앱으로 배포하고, 설정에 `/exec` 주소와 암호를 한 번 넣습니다.
  내 드라이브의 `toeic-pen-backup.json`에 저장되고, 매일 다시 로그인할 필요가 없습니다.
- 백업 파일 내보내기/불러오기: 설정 없이 바로 됩니다. 공유 창에서 구글 드라이브나 파일 앱에 저장합니다.

제출 PDF와 피드백 PDF는 백업에 들어가지 않습니다(제출 PDF는 필기에서 다시 만들 수 있습니다).

Swift Playgrounds가 iPadOS 27에서 자체 오류("CurrentUser.txt")로 앱을 실행하지 못해, 같은 앱을 사파리에서 여는 웹앱으로도 만들었습니다. `docs/` 폴더가 통째로 웹앱이며, 손글씨 읽기용 Tesseract.js(`docs/ocr/`, Apache-2.0)만 함께 들어 있습니다.

- 여는 법: 웹 주소로 올린 뒤 아이패드 사파리에서 열고, 공유 → **홈 화면에 추가**. 그 뒤로는 홈 화면 아이콘으로만 여세요(사파리와 홈 화면 앱은 저장 공간이 서로 다릅니다).
- 기능: 홈·공부·시험지(펜슬 필기, 지우개, 되돌리기, 자동 저장)·제출(PDF + JSON을 공유 창으로 메일에 첨부)·결과 가져오기·기록 달력·피드백 보기.
- 기록은 그 기기의 브라우저 저장소에만 저장됩니다. 사파리 "방문 기록 및 웹 사이트 데이터 지우기"를 하면 지워집니다.
- 손글씨 읽기: 제출할 때 단어·영작 칸의 손글씨를 **기기 안에서** 글자로 읽어 제출 JSON의 `recognized`에 넣습니다(`docs/ocr/`의 Tesseract.js, 외부로 아무것도 보내지 않음). 인쇄체용 인식기라 손글씨는 자주 틀리게 읽습니다. 제출 화면의 "앱이 읽은 내 답"에서 칸을 눌러 고칠 수 있고(펜슬로 칸에 쓰면 iPadOS 스크리블이 글자로 바꿔 줍니다), 고친 칸은 `edited: true`가 붙습니다. 채점 기준은 여전히 PDF의 손글씨입니다.
- 받은 `result_날짜.pdf`가 없어도 결과 JSON만 가져오면 앱이 내 시험지 위에 빨간 피드백을 그려 보여줍니다.

## 아이패드에서 받는 법 (Swift Playgrounds 버전)

1. **사파리에서 ZIP 다운로드**
   사파리로 이 저장소 페이지를 열고 초록색 **Code** 버튼 → **Download ZIP**을 누릅니다.
   (바로 받는 주소: `https://github.com/junsYoon/toeic-handwriting-app/archive/refs/heads/main.zip`)
2. **파일 앱에서 압축 풀기**
   파일 앱 → 다운로드 폴더에서 `toeic-handwriting-app-main.zip`을 한 번 누르면 같은 이름의 폴더가 생깁니다.
3. **`.swiftpm`을 Swift Playgrounds로 열기**
   그 폴더 안의 **`ToeicPen.swiftpm`** 을 누르면 Swift Playgrounds에서 열립니다.
   - Swift Playgrounds가 없으면 App Store에서 먼저 설치하세요(무료, 4.4 이상 · iPadOS 16 이상 권장).
   - 누르면 폴더처럼 안이 열리기만 할 때: `ToeicPen.swiftpm`을 길게 눌러 **공유 → Swift Playgrounds**(또는 **다음으로 열기**)를 고르세요.
4. **실행**
   Swift Playgrounds 위쪽의 ▶ 버튼을 누릅니다. 샘플 과제(Day 1 · 2026.12.12 (토), 30문항)가 들어 있어서 켜자마자 써 볼 수 있습니다.

> 앱은 Swift Playgrounds 안에서 실행됩니다. 실행 화면의 전체 화면 버튼을 누르면 일반 앱처럼 화면 전체로 쓸 수 있습니다.
> 내 데이터(가져온 과제, 손글씨, 기록)는 Playgrounds의 이 프로젝트 안에 저장되므로, **프로젝트를 지우면 기록도 지워집니다.** 새 버전으로 바꿀 때는 기존 프로젝트를 지우지 말고 바뀐 `.swift` 파일만 덮어쓰는 편이 안전합니다.

## 하루 사용법

1. **과제 받기** — 홈의 **파일 가져오기**로 `task_YYYY-MM-DD.json`을 고릅니다(iCloud Drive·구글 드라이브·메일에서 저장한 파일 모두 파일 앱에서 고를 수 있습니다).
2. **공부하기** — 왕기초 영단어 / 노랭이 / 기초 문장 / 기초 문법을 보고 섹션 끝의 **다 봤어요**를 누릅니다.
3. **시험 보기** — 네 섹션을 다 보면 버튼이 열립니다. A4 시험지가 전체 화면으로 뜨고 펜슬로 바로 씁니다. 손가락은 스크롤, 펜슬은 쓰기입니다. 시간 제한은 없고, 쓰는 중에 자동 저장됩니다.
4. **제출** — 마지막 장 끝의 **제출** → 앱이 답 칸마다 글씨를 읽어 `submit_YYYY-MM-DD.pdf`(손글씨가 합쳐진 시험지)와 `submit_YYYY-MM-DD.json`을 만들고, **메일·공유로 보내기**로 공유 시트를 엽니다.
5. **결과 받기** — 돌려받은 `result_YYYY-MM-DD.json`과 `result_YYYY-MM-DD.pdf`를 파일 앱에 저장한 뒤 **파일 가져오기**로 함께 고릅니다.
6. **기록** — 기록 탭 달력에서 날짜를 누르면 점수, 유형별 정답률, 틀린 문제와 피드백, 피드백 PDF를 볼 수 있습니다.

`samples/` 폴더에 흐름을 끝까지 시험해 볼 파일이 있습니다.

- `samples/task_2026-12-12.json` — 앱에 들어 있는 샘플 과제와 같은 파일
- `samples/result_2026-12-12.json` — 샘플 결과(26/30). 이 파일만 가져와도 달력과 피드백 화면을 확인할 수 있습니다.

## 파일 형식

### 과제 `task_YYYY-MM-DD.json`

```json
{
  "date": "2026-12-14",
  "day": 3,
  "study": {
    "words_basic": [{"en": "apply", "ko": "지원하다"}],
    "words_noraengi": [{"en": "resume", "ko": "이력서"}],
    "sentences": [{"ko": "나는 그 직책에 지원했다.", "en": "I applied for the position."}],
    "grammar": [{"title": "be동사", "explain": "…", "examples": ["I am a new employee."]}]
  },
  "test": [
    {"id": "q1", "type": "word_write", "prompt": "지원하다", "answer": "apply"},
    {"id": "q2", "type": "sentence", "prompt": "나는 그 직책에 지원했다.", "answer": "I applied for the position."},
    {"id": "q3", "type": "grammar_choice", "prompt": "The office ____ closed.", "choices": ["A am", "B is", "C are", "D be"], "answer": "B", "review": true}
  ]
}
```

- `day`는 없어도 됩니다(아래 "정한 것" 참고). 분량은 파일에 든 만큼 그대로 보여줍니다.
- `type`은 `word_write` / `sentence` / `grammar_choice` 세 가지입니다.

### 제출 `submit_YYYY-MM-DD.json`

```json
{
  "date": "2026-12-12",
  "day": 1,
  "page_size": [595, 842],
  "page_count": 6,
  "coord": "box = [x, y, w, h] in pt, origin at top-left of each page, page starts at 1",
  "answers": [
    {"id": "q7", "number": 1, "type": "word_write", "recognized": "payment",
     "box": [86, 187, 459, 36], "page": 1, "feedback_box": [86, 225, 459, 20]},
    {"id": "q17", "number": 15, "type": "grammar_choice", "recognized": "B",
     "box": [86, 300, 459, 136], "page": 3,
     "choices": [[86, 300, 459, 34], [86, 334, 459, 34], [86, 368, 459, 34], [86, 402, 459, 34]],
     "feedback_box": [86, 438, 459, 22]}
  ]
}
```

- **좌표**: A4 595×842pt, 각 쪽의 **왼쪽 위가 원점**, y는 아래로 커집니다. `page`는 1부터.
  PDF 라이브러리는 보통 왼쪽 아래가 원점이므로 `y_pdf = 842 - y - h`로 바꿔 쓰면 됩니다.
- `number`는 시험지에 인쇄된 번호, `id`는 과제 파일의 id입니다(시험지에서는 순서가 섞입니다).
- `recognized`: 단어·영작은 Vision이 읽은 글자(자동 교정 끔), 객관식은 동그라미 친 보기 글자. 못 읽었거나 안 썼으면 `""`.
- `feedback_box`: 답 칸 바로 아래 여백. 빨간 피드백을 여기에 쓰면 다른 글자와 겹치지 않습니다.
- `choices`: 객관식 보기 A~D 각 줄의 영역. 고른 것과 정답에 표시할 때 씁니다(글자는 각 영역 왼쪽 34pt 안에 있습니다).

### 결과 `result_YYYY-MM-DD.json` / `.pdf`

```json
{"date": "2026-12-12", "score": 26, "total": 30, "wrong": [{"id": "q2", "feedback": "철자: receipt (p가 들어가요)"}]}
```

`result_YYYY-MM-DD.pdf`는 `submit_…pdf` 위에 빨간 피드백을 얹은 파일입니다. 날짜는 파일 이름에서 읽습니다.

### Claude에게 채점을 맡길 때

`submit_….pdf`, `submit_….json`, 그날의 `task_….json`을 함께 주고 이렇게 부탁하면 됩니다.

> task의 answer와 비교해 채점해 줘. submit JSON의 recognized는 참고만 하고 PDF의 손글씨를 직접 보고 판단해. 결과는 result_YYYY-MM-DD.json(형식: date, score, total, wrong[{id, feedback}])과, submit PDF 위에 틀린 문제의 feedback_box 위치에 빨간 글씨로 피드백을 쓴 result_YYYY-MM-DD.pdf로 줘. 객관식은 choices 좌표로 내가 고른 것에 X, 정답에 동그라미를 그리고 이유를 한 줄 써 줘. 좌표는 쪽 왼쪽 위가 원점이야.

## 기획서에 없어서 정한 것

| 항목 | 고른 값 |
| --- | --- |
| 앱 이름·환경 | `ToeicPen`, iPadOS 16 이상, Swift 5 모드(`swift-tools-version: 5.6`), 외부 패키지 없음 |
| Day 번호 | 과제 JSON에 `day`가 있으면 그 값. 없으면 앱이 가져온 과제를 날짜순으로 세어 붙임 |
| "오늘의 과제" | 오늘 날짜 과제가 있으면 그것, 없으면 가장 최근(오늘 이전) 과제를 보여주고 그 사실을 카드에 적음 |
| 샘플 과제 | 과제가 하나도 없을 때(첫 실행)만 `task_2026-12-12.json`을 넣음 |
| 섹션 수 | 과제에 항목이 0개인 섹션은 건너뜀(남은 섹션만 다 보면 시험이 열림) |
| 시험지 구성 | Part 1 단어 → Part 2 문법·영작 섞음. 번호는 1부터 이어서. 첫 장에 제목과 "Day · 날짜", 각 장 아래에 쪽 번호 |
| 문제 순서 | 유형별로 무작위로 섞되 날짜를 씨앗으로 써서, 같은 과제는 다시 열어도 순서와 좌표가 같음. `review` 문제는 표시 없이 섞임 |
| Part 2 지시문 | 유형이 섞여 있어 문제마다 위에 작은 글씨로 지시문을 붙임 |
| 답 칸 크기 | 단어 1줄 36pt, 영작 2줄 72pt, 답 칸 아래 피드백 여백 22~36pt |
| 좌표 기준 | 쪽 왼쪽 위 원점, pt, 쪽 번호 1부터(위 "제출" 참고) |
| 제출 JSON 추가 항목 | 기획서 항목(id, recognized, box, page)에 `number`, `type`, `choices`, `feedback_box`, `day`, `page_size`, `page_count`, `coord`를 더함 |
| 글자 인식 | Vision `accurate`, 영어(en-US), 철자 실수를 그대로 남기려고 자동 교정 끔 |
| 객관식 인식 | Vision 대신 펜 획 좌표로 판단: 획이 가장 많이 지나간 보기 줄을 고른 답으로 봄 |
| 펜·지우개 | 펜은 검정 한 가지, 지우개는 획 단위, 실행 취소 버튼 추가 |
| 손가락 | 기본은 펜슬만 쓰기(손가락은 스크롤). 펜슬이 없을 때를 위해 "손가락으로 쓰기" 스위치를 둠(켜면 두 손가락으로 스크롤) |
| 저장 | 쓰는 중 자동 저장. 닫았다가 다시 열어 이어 쓸 수 있고, 제출 후에도 고쳐서 다시 제출 가능 |
| 제출 전 확인 | 제출을 누르면 확인 창 → 앱이 읽은 답 목록을 보여준 뒤 공유 시트 |
| 제출 버튼 | 마지막 장 끝에 파란 테두리 버튼 하나. PDF에는 인쇄되지 않음 |
| 가로 화면 | 종이 폭은 최대 920pt로 두고 가운데 배치(양옆도 같은 종이색) |
| 가져오기 | 한 버튼으로 과제·결과를 모두 가져옴. 내용으로 종류를 구분하고 여러 파일을 한 번에 고를 수 있음. 같은 날짜는 덮어씀 |
| 결과 PDF가 없을 때 | 결과 JSON만 있으면 앱이 내 손글씨 위에 빨간 피드백을 직접 그려서 보여줌(객관식은 정답에 동그라미, 고른 오답에 X) |
| 유형별 정답률 | 단어 / 문법 / 영작 세 가지로 계산(그날 과제 파일이 앱에 있을 때) |
| PDF 만들기 | 생성은 UIKit의 PDF 렌더러, 보기는 PDFKit |
| 저장소 | 공개 (웹앱 주소: https://junsyoon.github.io/toeic-handwriting-app/) |
| 웹앱 시험지 글자 | 기획서(문제 18pt·보기 17pt)보다 작게: 문제 13.5pt·보기 13pt, 간격도 줄임 (화면을 너무 차지한다는 요청 반영). Swift 버전은 기획서 크기 그대로 |
| 웹앱 펜 | 기기 픽셀에 맞춘 캔버스, 곡선 보간, 애플펜슬 필압 반영. 제출 PDF는 쪽당 1785px(약 216dpi) |

## 프로젝트 구조

```
ToeicPen.swiftpm/
  Package.swift        Swift Playgrounds 앱 정의(iOSApplication)
  MyApp.swift          앱 시작점, 탭(홈·기록), 라이트 모드 고정
  Theme.swift          색, 날짜 표기, 공통 카드·버튼
  Models.swift         과제·제출·결과 JSON 모델
  Store.swift          저장·불러오기·가져오기(앱 Documents 폴더)
  SampleTask.swift     내장 샘플 과제
  HomeView.swift       홈(오늘의 과제, 최근 결과, 가져오기)
  StudyView.swift      공부 화면
  ExamLayout.swift     시험지 배치와 답 칸 좌표, 쪽 그리기
  ExamCanvas.swift     시험지 + PencilKit 캔버스
  ExamView.swift       시험 화면, 제출, 공유 시트
  Recognizer.swift     답 칸별 인식(Vision, 객관식 판별)
  ExamPDF.swift        합본 PDF, 피드백 PDF
  HistoryView.swift    기록 달력, 결과 상세, PDF 보기
  Resources/task_2026-12-12.json
samples/               과제·결과 예시 파일
```

## 확인하지 못한 것

이 프로젝트는 아이패드 빌드를 돌릴 수 없는 환경에서 작성했습니다. 문법 검사와 코드 검토는 했지만 **실제 기기에서 컴파일·실행해 본 적은 없습니다.** Swift Playgrounds에서 빨간 오류가 뜨면 오류 문구와 파일 이름을 알려 주세요.
