// ─────────────────────────────────────────────────────────────
// 학급 관리 시스템 — 설정
//
// ⚠ TEACHER_EMAILS 를 고치면 firestore.rules 의 isTeacher() 목록도
//   똑같이 고치고 Firebase 콘솔에서 다시 [게시] 해야 합니다.
//   이 두 곳이 어긋나면 "권한 없음" 오류가 납니다.
// ─────────────────────────────────────────────────────────────

// 처음 한 번 쓰이는 기본 학급입니다. 그 뒤로는 Firestore 의 config/active 가 기준이고,
// 새 학년이 되면 홈 화면에서 새 학급을 만들면 됩니다. 여기를 고칠 일은 없습니다.
export const CLASS_ID    = '2026-1-2';
export const CLASS_TITLE = '1학년 2반';
export const SCHOOL_YEAR = 2026;

// 학생 아이디 뒤에 붙는 학교 도메인. 학생 등록에서 아이디만 적으면 이게 붙습니다.
export const STUDENT_DOMAIN = 'snu-g.ms.kr';

export const TEACHER_EMAILS = [
  'rapidwing@snu-g.ms.kr',
];

// Firebase 콘솔 > 프로젝트 설정 > 내 앱 > 웹 앱 의 firebaseConfig 를 그대로 붙여넣으세요.
export const FIREBASE_CONFIG = {
  apiKey:            'AIzaSyD0awKzQAyg1UoSFoYJY22sM2w9nTlBkWk',
  authDomain:        'homeroom-aeabb.firebaseapp.com',
  projectId:         'homeroom-aeabb',
  storageBucket:     'homeroom-aeabb.firebasestorage.app',
  messagingSenderId: '574203349014',
  appId:             '1:574203349014:web:a49a15111cbaec9b1bcd37',
};

// 생기부 초안 생성용 Apps Script 웹앱 주소.
// 배포 후 .../exec 로 끝나는 주소를 붙여넣으세요. (Gemini 키는 여기 넣지 않습니다)
export const AI_ENDPOINT = 'https://script.google.com/macros/s/AKfycbwCmh0Q3uqquE53k0gCt3fgEnbCW2_fitGqLq3hm8EucU2VKZlz_OK9AAINO2Z-pOav/exec';

export const FIREBASE_READY = !String(FIREBASE_CONFIG.apiKey).startsWith('PASTE');
export const AI_READY = /^https:\/\/script\.google\.com\/.+\/exec/.test(AI_ENDPOINT);
