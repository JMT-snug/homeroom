# 학급 관리 시스템

1학년 2반 학급 홈페이지. 정적 HTML + Firebase(Auth · Firestore)로 돌아가고 GitHub Pages로 배포합니다.
생기부 초안만 Apps Script를 거쳐 Gemini를 부릅니다.

설계 배경과 결정 사항은 [설계.md](설계.md) 에 있습니다.

---

## ⚠ 가장 먼저 알아둘 두 가지

1. **교사 이메일은 두 곳에 있습니다.** `assets/config.js` 의 `TEACHER_EMAILS` 와
   `firestore.rules` 의 `isTeacher()`. 하나만 고치면 "권한 없음" 오류가 납니다.
2. **보안 규칙은 파일을 고쳐도 적용되지 않습니다.** Firebase 콘솔에서 직접 [게시]해야 합니다.

---

## 처음 세팅

### 1. Firebase
1. [Firebase 콘솔](https://console.firebase.google.com) → 프로젝트 추가 → 이름 `homeroom`
2. **Authentication** → 시작하기 → Google 로그인 사용 설정
3. **Firestore Database** → 데이터베이스 만들기 → 위치 `asia-northeast3` (서울) → 프로덕션 모드
4. 프로젝트 설정 ⚙ → 내 앱 → **웹 앱 추가** → 나온 `firebaseConfig` 복사
5. `assets/config.js` 의 `FIREBASE_CONFIG` 에 붙여넣기

### 2. GitHub Pages
1. GitHub에서 저장소 `homeroom` 생성 (공개)
2. 이 폴더를 push
3. Settings → Pages → Source: `main` / `/ (root)` → 저장
4. 생긴 주소(`https://jmt-snug.github.io/homeroom/`)를
   Firebase → Authentication → 설정 → **승인된 도메인**에 `jmt-snug.github.io` 로 추가

### 3. 보안 규칙
Firebase 콘솔 → Firestore → 규칙 탭 → `firestore.rules` 내용 전체 붙여넣기 → **게시**

### 4. 학생 명단
배포된 주소로 교사 계정 로그인 → **학생 등록** → 한 명씩 추가하거나 `명단 붙여넣기`
(엑셀에서 `번호 / 이름 / 이메일` 세 열을 복사해 붙여넣으면 됩니다)

### 5. 생기부 초안 (Apps Script + Gemini)
1. [script.google.com](https://script.google.com) → 새 프로젝트 → 이름 `homeroom-draft`
2. `appsscript/Code.gs` 내용을 통째로 붙여넣기
3. 프로젝트 설정 ⚙ → **스크립트 속성** 에 추가
   | 속성 | 값 |
   |---|---|
   | `GEMINI_KEY` | Gemini API 키 |
   | `SHARED_TOKEN` | 아무 긴 문자열 (예: `homeroom-9f3a...`) |
   | `MODEL` | (선택) 기본 `gemini-2.5-flash` |
4. 배포 → 새 배포 → 유형 **웹 앱**
   · 실행 계정: **나**  · 액세스 권한: **모든 사용자** → 배포
5. 나온 `.../exec` 주소를 `assets/config.js` 의 `AI_ENDPOINT` 에 붙여넣기
6. Firestore 콘솔에서 문서 하나 만들기
   경로 `config / ai` (루트 컬렉션), 필드 `token` (문자열) = 3번의 `SHARED_TOKEN` 과 **같은 값**
   학급 밖에 두었으므로 학년이 바뀌어도 이 문서는 그대로 씁니다.

> **왜 이렇게 하나요?** GitHub Pages는 누구나 소스를 볼 수 있어서 페이지에 API 키를 두면 그대로 털립니다.
> 키는 Apps Script 서버에만 두고, 웹앱 주소를 아는 사람이 함부로 쓰지 못하도록
> 교사만 읽을 수 있는 Firestore 문서의 토큰으로 한 번 더 막습니다.

### 6. 로컬에서 미리보기 (선택)
GitHub 에 올리기 전에 내 컴퓨터에서 확인하고 싶을 때:

```powershell
node tools/serve.mjs
```

브라우저에서 `http://localhost:8787` 을 엽니다. Firebase 는 `localhost` 를 기본으로 승인하므로
구글 로그인까지 그대로 동작합니다. 끄려면 터미널에서 Ctrl-C.

---

## 페이지

| 파일 | 하는 일 | 누가 |
|---|---|---|
| `index.html` | 홈. 이번 달 현황과 페이지 카드 | 모두 |
| `student.html` | 학생 추가 · 수정 · 삭제, 명단 붙여넣기 | 교사 |
| `monthly.html` | 달 고르기, 지난 달 설정 가져오기 | 모두 |
| `seating.html?m=YYYY-MM` | 자리 배치. 선착순 선택 · 교사 배정 · 인쇄 | 모두 |
| `cleaning.html?m=YYYY-MM` | 청소 구역. 자동 순환 · 무작위 · 직접 배정 · 인쇄 | 모두 |
| `counseling.html` | 상담 신청(학생) / 상담 기록(교사) | 모두 |
| `events.html` | 행사 만들기, 학생 소감 · 교사 관찰 | 모두 |
| `records.html` | 자율 · 진로 · 종합 생기부 초안 | 교사 |

공용 코드는 `assets/` 에 있습니다 (`config` 설정, `db` 경로, `auth` 로그인, `ui` 화면 조각, `ai` 초안 호출).

---

## 운영 중 자주 하는 일

**새 달을 열 때** — 월별 활동에서 그 달로 이동 → `지난 달 설정 가져오기` → 자리 배치에서 `선택 방식`을
`시간 예약`으로 두고 여는 시각을 정합니다. 청소는 `자동 순환 배정`을 누르면 지난 달과 겹치지 않게 돌아갑니다.

**자리 선택을 열 때** — 학생에게 이름을 가리고 싶으면 `학생에게 모든 이름 공개`를 꺼 둡니다.
학생에게는 "선택됨"으로만 보이고, 선택이 끝난 뒤 켜면 전체가 보입니다.

**생기부를 쓸 때** — 학급 이벤트에서 영역을 `자율`/`진로`로 둔 행사를 만들고 기록을 쌓아두면,
생기부 자료 페이지에서 학생별로 저절로 모입니다. 초안은 읽고 반드시 고쳐 쓰세요.

---

## 내년에 새 학급으로 넘어갈 때

한 해가 끝나면 다음 세 가지만 하면 됩니다. Firebase · GitHub · Apps Script · 토큰은 손대지 않습니다.

1. `assets/config.js` 에서 세 줄을 고칩니다.
   ```js
   export const CLASS_ID    = '2027-3-1';   // 새 학년-반
   export const CLASS_TITLE = '3학년 1반';
   export const SCHOOL_YEAR = 2027;
   ```
2. 커밋하고 푸시합니다. 1~2분 뒤 같은 주소에 반영됩니다.
3. 학생 등록에서 새 명단을 넣습니다.

올해 자료는 `classes/2026-1-2` 아래에 그대로 남습니다. `CLASS_ID` 를 되돌리면 다시 보입니다.
생기부를 쓰려고 작년 기록을 봐야 할 때 쓸모가 있으니 지우지 마세요.

보안 규칙은 `{classId}` 로 모든 학급에 적용되므로 다시 게시할 필요가 없습니다.
담임이 바뀌어 교사 계정이 달라질 때만 `config.js` 와 `firestore.rules` 를 함께 고치고 규칙을 다시 게시하세요.

---

## 알려진 제한

- 자리 선택이 열렸는지(시간)는 **화면에서만** 막습니다. 보안 규칙은 시각을 보지 않습니다.
  개발자 도구를 쓸 줄 아는 학생이라면 마감 뒤에도 빈 자리를 만들 수 있습니다.
  엄격히 막으려면 선택 기간이 아닐 때 `선택 방식`을 `닫힘`으로 두는 것이 아니라
  규칙에 월 문서의 `mode` 를 읽는 조건을 추가해야 합니다.
- 학부모는 학교 Google 계정이 없어 직접 신청할 수 없습니다. 교사가 상담 기록에 대신 적습니다.
- 생기부 초안은 Gemini가 만든 글입니다. 사실과 다른 문장이 섞일 수 있습니다.
  학생 이름·이메일은 보내지 않고 번호만 보냅니다.
