// 로그인 흐름 + 지금 학급 — 각 페이지는 boot() 하나만 부르면 됩니다.
import { FIREBASE_READY, CLASS_TITLE, SCHOOL_YEAR, CLASS_ID } from './config.js';
import { auth, provider, signInWithPopup, signOut, onAuthStateChanged,
         isTeacherEmail, findStudentByEmail, studentRef, classRef, classRefOf, classesCol,
         activeRef, setActiveClass, schoolYearNow, helperRef,
         getDoc, getDocs, setDoc } from './db.js';
import { setApp, esc, loadingHtml, setClassLabel } from './ui.js';

const GOOGLE_SVG = `<svg width="20" height="20" viewBox="0 0 24 24">
  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
</svg>`;

// 학생에게 따로 줄 수 있는 쓰기 권한. 선생님은 언제나 모두 가집니다.
export const ALL_PERMS = ['schedule'];
/** 이 사람이 그 일을 할 수 있나요? */
export const can = (ctx, perm) => !!ctx && (ctx.teacher || (ctx.perms || []).includes(perm));

const SKIP_KEY = 'homeroom.skipRollover';   // 이번 접속에서만 "나중에 하기"
const VIEW_KEY = 'homeroom.viewClass';      // 교사가 지난 학급을 들여다보는 중

export function doSignOut(){ if(auth) signOut(auth); }

/* ───────────────────────── 학급 ───────────────────────── */

const idOf    = (y, g, c) => `${y}-${g}-${c}`;
const titleOf = (g, c)    => `${g}학년 ${c}반`;

let current = null;          // 지금 화면이 쓰는 학급
let active  = null;          // config/active 에 적힌 진짜 지금 학급
let viewing = false;         // 지난 학급을 들여다보는 중인가

/** 지금 화면이 쓰는 학급 { classId, title, year, grade, classNo } */
export const currentClass = () => current;
/** 지난 학급을 들여다보는 중이면 true */
export const isViewingPast = () => viewing;

function fallbackClass(){
  const [y, g, c] = String(CLASS_ID).split('-');
  return { classId: CLASS_ID, title: CLASS_TITLE, year: Number(y) || SCHOOL_YEAR,
           grade: Number(g) || null, classNo: Number(c) || null };
}

function use(cls, past = false){
  current = cls;
  viewing = past;
  setActiveClass(cls.classId);
  setClassLabel(cls.title, cls.year);
}

/** config/active 를 읽어 지금 학급을 정합니다. 없으면 config.js 값으로 한 번 만듭니다. */
async function loadActive(teacher){
  let data = null;
  try{
    const s = await getDoc(activeRef());
    if(s.exists() && s.data().classId) data = s.data();
  }catch(e){ console.warn('지금 학급을 읽지 못했습니다', e); }

  if(!data){
    data = fallbackClass();
    if(teacher){ try{ await setDoc(activeRef(), data); }catch(e){ console.warn(e); } }
  }
  active = data;
  use(data);
}

// 학급 문서를 만들어 둡니다. 없어도 하위 컬렉션은 동작하지만,
// 문서가 하나도 없으면 Firestore 콘솔에서 경로 자체가 보이지 않아 헷갈립니다.
async function ensureClassDoc(){
  try{
    await setDoc(classRef(), {
      title: current.title, year: current.year,
      grade: current.grade, classNo: current.classNo,
    }, { merge:true });
  }catch(e){ console.warn('학급 문서를 만들지 못했습니다', e); }
}

/** 지금까지 만든 학급을 최근 학년도부터 돌려줍니다. */
export async function listClasses(){
  const snap = await getDocs(classesCol());
  return snap.docs
    .map(d => ({ classId:d.id, ...d.data() }))
    .sort((a, b) => String(b.classId).localeCompare(String(a.classId)));
}

/**
 * 새 학급으로 넘어갑니다.
 * 지금까지의 자료는 classes/{예전 ID} 아래에 그대로 남고, 명단은 빈 상태로 시작합니다.
 */
export async function startNewClass({ year, grade, classNo }){
  const data = {
    classId: idOf(year, grade, classNo),
    title:   titleOf(grade, classNo),
    year, grade, classNo,
    startedAt: new Date().toISOString(),
  };
  await setDoc(activeRef(), data);
  active = data;
  use(data);
  await ensureClassDoc();
  sessionStorage.removeItem(SKIP_KEY);
  sessionStorage.removeItem(VIEW_KEY);
  return data;
}

/** 지난 학급을 들여다봅니다(교사 전용). 지금 학급 자체는 그대로입니다. */
export function viewClass(classId){
  if(!classId || classId === active?.classId) sessionStorage.removeItem(VIEW_KEY);
  else sessionStorage.setItem(VIEW_KEY, classId);
  location.href = 'index.html';
}

/* ───────────────────────── 화면 ───────────────────────── */

function renderSetupNeeded(){
  setApp(`<div class="screen"><div class="card-center">
    <div class="big-icon">🔧</div>
    <div class="brand" style="font-size:24px">설정이 필요합니다</div>
    <div class="sub">아직 Firebase 프로젝트가 연결되지 않았습니다.</div>
    <div class="setup-list">
      1. Firebase 콘솔에서 프로젝트 <code>homeroom</code> 만들기<br>
      2. Authentication → Google 로그인 켜기<br>
      3. Firestore 만들기 (<code>asia-northeast3</code>)<br>
      4. 웹 앱 추가 후 <code>firebaseConfig</code> 복사<br>
      5. <code>assets/config.js</code> 의 <code>FIREBASE_CONFIG</code> 에 붙여넣기<br>
      6. 배포 주소를 Authentication → 승인된 도메인에 추가
    </div>
    <div class="sub" style="margin-top:16px;font-size:12px">자세한 순서는 README.md 에 있습니다.</div>
  </div></div>`);
}

function renderLogin(){
  setApp(`<div class="screen"><div class="card-center">
    <div class="big-icon">🏫</div>
    <div class="brand">${esc(CLASS_TITLE)}</div>
    <div class="sub" style="margin-bottom:34px">학급 관리 시스템<br>학교 Google 계정으로 로그인하세요</div>
    <button class="btn-google" id="btnLogin">${GOOGLE_SVG} Google 계정으로 로그인</button>
  </div></div>`);
  document.getElementById('btnLogin').addEventListener('click', async () => {
    try{ await signInWithPopup(auth, provider); }
    catch(e){
      const m = String(e?.code || e);
      if(m.includes('popup-closed') || m.includes('cancelled-popup')) return;
      if(m.includes('unauthorized-domain'))
        alert('이 주소가 Firebase 승인된 도메인에 없습니다.\nFirebase 콘솔 > Authentication > 설정 > 승인된 도메인에 추가하세요.');
      else alert('로그인 실패: ' + m);
    }
  });
}

function renderBlocked({ icon, title, body }){
  setApp(`<div class="screen"><div class="card-center">
    <div class="big-icon">${icon}</div>
    <div class="brand" style="font-size:22px">${esc(title)}</div>
    <div class="sub" style="margin-bottom:28px">${body}</div>
    <button class="btn btn-primary btn-lg" id="btnOut">로그아웃</button>
  </div></div>`);
  document.getElementById('btnOut').addEventListener('click', doSignOut);
}

/** 3월이 지났는데 지난 학년도 학급을 쓰고 있을 때 교사에게 보여 줍니다. */
function renderRollover(onDone){
  const year = schoolYearNow();
  setApp(`<div class="screen"><div class="card-center" style="max-width:460px">
    <div class="big-icon">🌱</div>
    <div class="brand" style="font-size:24px">${year}학년도가 시작되었습니다</div>
    <div class="sub">지금 쓰는 학급은 <strong>${esc(active.title)}</strong> (${active.year}학년도) 입니다.<br>
      새 학급을 만들면 명단은 빈 상태로 시작하고,<br>
      ${active.year}학년도 자료는 지워지지 않고 그대로 보관됩니다.</div>
    <div class="field-row" style="margin:22px 0 6px;text-align:left">
      <div style="max-width:120px;min-width:100px"><label class="field small muted">학년도</label>
        <input type="number" id="rvYear" value="${year}" min="2020" max="2100"></div>
      <div style="max-width:92px;min-width:80px"><label class="field small muted">학년</label>
        <input type="number" id="rvGrade" min="1" max="6" placeholder="1"></div>
      <div style="max-width:92px;min-width:80px"><label class="field small muted">반</label>
        <input type="number" id="rvClass" min="1" max="30" placeholder="2"></div>
    </div>
    <div class="sub" id="rvMsg" style="min-height:18px;color:#FCA5A5"></div>
    <button class="btn btn-primary btn-lg" id="rvGo" style="width:100%">새 학급 시작하기</button>
    <button class="btn btn-ghost" id="rvLater" style="width:100%;margin-top:8px">나중에 하기</button>
  </div></div>`);

  document.getElementById('rvLater').addEventListener('click', () => {
    sessionStorage.setItem(SKIP_KEY, '1');
    onDone();
  });
  document.getElementById('rvGo').addEventListener('click', async () => {
    const y = Number(document.getElementById('rvYear').value);
    const g = Number(document.getElementById('rvGrade').value);
    const c = Number(document.getElementById('rvClass').value);
    const msg = document.getElementById('rvMsg');
    if(!y || !g || !c){ msg.textContent = '학년도 · 학년 · 반을 모두 적어 주세요.'; return; }
    const btn = document.getElementById('rvGo');
    btn.disabled = true; btn.textContent = '만드는 중...';
    try{
      await startNewClass({ year:y, grade:g, classNo:c });
      location.href = 'student.html';       // 바로 명단 등록으로
    }catch(e){
      msg.textContent = '만들지 못했습니다: ' + (e?.message || e);
      btn.disabled = false; btn.textContent = '새 학급 시작하기';
    }
  });
}

/* ───────────────────────── boot ───────────────────────── */

/**
 * boot({ teacherOnly, onReady })
 *  onReady({ user, teacher, student, perms })  — student 는 교사일 때 null
 */
export function boot({ teacherOnly = false, onReady }){
  if(!FIREBASE_READY){ renderSetupNeeded(); return; }
  setApp(loadingHtml());

  onAuthStateChanged(auth, async user => {
    if(!user){ renderLogin(); return; }
    const teacher = isTeacherEmail(user.email);

    await loadActive(teacher);

    if(teacher){
      // 교사가 지난 학급을 들여다보는 중이면 그쪽으로 맞춥니다.
      const want = sessionStorage.getItem(VIEW_KEY);
      if(want && want !== active.classId){
        try{
          const s = await getDoc(classRefOf(want));
          if(s.exists()) use({ classId:want, ...s.data() }, true);
          else sessionStorage.removeItem(VIEW_KEY);
        }catch(e){ console.warn('지난 학급을 열지 못했습니다', e); }
      }
      // 3월이 지났는데 아직 지난 학년도 학급이면 새 학급을 권합니다.
      if(!viewing && active.year < schoolYearNow() && !sessionStorage.getItem(SKIP_KEY)){
        renderRollover(() => { ensureClassDoc(); onReady({ user, teacher:true, student:null, perms:ALL_PERMS }); });
        return;
      }
      if(!viewing) ensureClassDoc();    // 보관된 학급에는 쓰지 않습니다
      onReady({ user, teacher:true, student:null, perms:ALL_PERMS });
      return;
    }

    if(teacherOnly){
      renderBlocked({ icon:'🔒', title:'교사 전용 페이지',
        body:`<strong>${esc(user.email)}</strong><br>이 페이지는 담임 선생님만 볼 수 있습니다.` });
      return;
    }

    const student = await findStudentByEmail(user.email);
    if(!student){
      renderBlocked({ icon:'⛔', title:'등록되지 않은 계정',
        body:`<strong>${esc(user.email)}</strong> 은<br>${esc(current.title)} 명단에 없는 이메일입니다.<br><br>선생님께 등록을 요청하세요.` });
      return;
    }
    // 첫 로그인이면 내 문서에 uid 를 붙여 둡니다 (보안 규칙이 1회만 허용).
    // 선생님이 아이디만 넣어 둔 경우에는 Google 계정 이름도 이때 같이 채워집니다.
    if(!student.uid){
      const patch = { uid:user.uid };
      const idPart = String(student.email || '').split('@')[0];
      if(user.displayName && (!student.name || student.name === idPart)) patch.name = user.displayName;
      try{
        await setDoc(studentRef(student.id), patch, { merge:true });
        Object.assign(student, patch);
      }catch(e){ console.warn('uid 연결 실패', e); }
    }
    // 선생님이 쓰기 권한을 준 학생(도우미)인지 봅니다.
    let perms = [];
    try{
      const h = await getDoc(helperRef(user.uid));
      if(h.exists()) perms = h.data().perms || [];
    }catch(e){ console.warn('도우미 권한을 읽지 못했습니다', e); }

    onReady({ user, teacher:false, student, perms });
  });
}
