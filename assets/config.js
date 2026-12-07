// ─────────────────────────────────────────────────────────────
// 학급 관리 시스템 — 설정
//
// ⚠ TEACHER_EMAILS 를 고치면 firestore.rules 의 isTeacher() 목록도
//   똑같이 고치고 Firebase 콘솔에서 다시 [게시] 해야 합니다.
//   이 두 곳이 어긋나면 "권한 없음" 오류가 납니다.
// ─────────────────────────────────────────────────────────────

export const CLASS_ID    = '2026-1-2';   // 내년에는 '2027-?-?' 로 하나 더 만들면 됩니다
export const CLASS_TITLE = '1학년 2반';
export const SCHOOL_YEAR = 2026;

export const TEACHER_EMAILS = [
  'rapidwing@snu-g.ms.kr',
];

// Firebase 콘솔 > 프로젝트 설정 > 내 앱 > 웹 앱 의 firebaseConfig 를 그대로 붙여넣으세요.
export const FIREBASE_CONFIG = {
  apiKey:            'PASTE_API_KEY',
  authDomain:        'PASTE_PROJECT.firebaseapp.com',
  projectId:         'PASTE_PROJECT_ID',
  storageBucket:     'PASTE_PROJECT.firebasestorage.app',
  messagingSenderId: 'PASTE_SENDER_ID',
  appId:             'PASTE_APP_ID',
};

// 생기부 초안 생성용 Apps Script 웹앱 주소.
// 배포 후 .../exec 로 끝나는 주소를 붙여넣으세요. (Gemini 키는 여기 넣지 않습니다)
export const AI_ENDPOINT = '';

export const FIREBASE_READY = !String(FIREBASE_CONFIG.apiKey).startsWith('PASTE');
export const AI_READY = /^https:\/\/script\.google\.com\/.+\/exec/.test(AI_ENDPOINT);
