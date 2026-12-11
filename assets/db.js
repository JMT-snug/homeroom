// Firebase 초기화와 Firestore 경로 — 모든 페이지가 여기만 바라봅니다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, doc, collection, getDoc, getDocs, setDoc, addDoc, updateDoc,
         deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction, writeBatch }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { FIREBASE_CONFIG, FIREBASE_READY, CLASS_ID, TEACHER_EMAILS } from './config.js';

export { doc, collection, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot,
         query, where, orderBy, limit, runTransaction, writeBatch,
         signInWithPopup, signOut, onAuthStateChanged };

export const app  = FIREBASE_READY ? initializeApp(FIREBASE_CONFIG) : null;
export const auth = app ? getAuth(app) : null;
export const db   = app ? getFirestore(app) : null;
export const provider = new GoogleAuthProvider();

// ── 경로 ────────────────────────────────────────────────────
// 지금 보고 있는 학급. config.js 의 CLASS_ID 는 처음 한 번의 기본값일 뿐이고,
// 실제 값은 Firestore 의 config/active 에서 와서 auth.js 가 넣어 줍니다.
let ACTIVE = CLASS_ID;
export const activeClassId  = ()   => ACTIVE;
export const setActiveClass = id   => { if(id) ACTIVE = id; };

// 학년도는 3월 1일에 바뀝니다. 1~2월은 아직 지난 학년도입니다.
export function schoolYearNow(){
  const d = new Date();
  return d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1;
}

const C = (...p) => collection(db, 'classes', ACTIVE, ...p);
const D = (...p) => doc(db, 'classes', ACTIVE, ...p);

export const classRef    = ()        => doc(db, 'classes', ACTIVE);
export const classesCol  = ()        => collection(db, 'classes');
export const classRefOf  = (id)      => doc(db, 'classes', id);
export const activeRef   = ()        => doc(db, 'config', 'active');
export const studentsCol = ()        => C('students');
export const studentRef  = id        => D('students', id);
export const monthsCol   = ()        => C('months');
export const monthRef    = ym        => D('months', ym);
export const seatsCol    = ym        => C('months', ym, 'seats');
export const seatRef     = (ym, id)  => D('months', ym, 'seats', id);
export const claimsCol   = ym        => C('months', ym, 'seatClaims');
export const claimRef    = (ym, sid) => D('months', ym, 'seatClaims', sid);
export const slotsCol    = ()        => C('counselSlots');
export const slotRef     = id        => D('counselSlots', id);
export const resvCol     = ()        => C('counselResv');
export const resvRef     = id        => D('counselResv', id);
export const logsCol     = ()        => C('counselLogs');
export const logRef      = id        => D('counselLogs', id);
// 학급 설정. 지금은 Chat 알림 주소(webhook)만 들어 있습니다.
// 학급마다 채팅방이 다르니 학급 안에 둡니다. 교사만 읽고 씁니다.
export const chatCfgRef  = ()        => D('settings', 'chat');
export const draftCfgRef = ()        => D('settings', 'draft');   // 글쓰기 지침 (교사 전용)
export const schedCol    = ()        => C('schedule');
export const schedRef    = id        => D('schedule', id);
// 도우미(쓰기 권한을 받은 학생). 문서 id 는 그 학생의 로그인 uid 입니다.
// 보안 규칙이 uid 하나로 바로 찾아볼 수 있어야 해서 학생 문서와 따로 둡니다.
export const helpersCol  = ()        => C('helpers');
export const helperRef   = uid       => D('helpers', uid);
export const eventsCol   = ()        => C('events');
export const eventRef    = id        => D('events', id);
export const evRecCol    = eid       => C('events', eid, 'records');
export const evRecRef    = (eid,sid) => D('events', eid, 'records', sid);
export const evNoteCol   = eid       => C('events', eid, 'teacherNotes');
export const evNoteRef   = (eid,sid) => D('events', eid, 'teacherNotes', sid);
export const draftsCol   = ()        => C('drafts');
export const draftRef    = sid       => D('drafts', sid);
// 공유 토큰은 학급과 무관한 앱 전체 설정이라 학급 밖(루트)에 둡니다.
// 이렇게 해야 내년에 CLASS_ID 를 바꿔도 다시 만들 필요가 없습니다.
export const secretRef   = ()        => doc(db, 'config', 'ai');

// ── 공통 조회 ───────────────────────────────────────────────
export const isTeacherEmail = e =>
  !!e && TEACHER_EMAILS.some(t => t.toLowerCase() === String(e).toLowerCase());

// 학생 문서 id 는 번호와 상관없이 고정입니다. 번호는 안의 필드일 뿐이라,
// 명단 순서를 바꿔도 자리·상담·행사 기록이 따라 움직일 필요가 없습니다.
export const newStudentId = () => 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const studentIdOf = n => 'student_' + String(n).padStart(2, '0');   // 예전 형식 (읽기용)
export const nowIso = () => new Date().toISOString();

export async function loadStudents(){
  try{
    const s = await getDocs(query(studentsCol(), orderBy('number')));
    return s.docs.map(d => ({ id:d.id, ...d.data() }));
  }catch(e){ console.error(e); return []; }
}

export async function findStudentByEmail(email){
  try{
    const s = await getDocs(query(studentsCol(), where('email','==',String(email).toLowerCase())));
    if(s.empty) return null;
    const d = s.docs[0];
    return { id:d.id, ...d.data() };
  }catch(e){ console.error(e); return null; }
}

// 저장 실패 사유를 사람 말로
export function saveErr(e){
  const m = String(e?.code || e?.message || e);
  if(m.includes('permission-denied'))
    return '권한이 없습니다. firestore.rules 의 교사 이메일 목록이 config.js 와 같은지 확인하세요.';
  if(m.includes('unavailable') || m.includes('network'))
    return '네트워크 문제로 저장하지 못했습니다. 잠시 뒤 다시 시도하세요.';
  return '저장 실패: ' + m;
}
