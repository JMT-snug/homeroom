// 로그인 흐름 — 각 페이지는 boot() 하나만 부르면 됩니다.
import { FIREBASE_READY, CLASS_TITLE, SCHOOL_YEAR, CLASS_ID } from './config.js';
import { auth, provider, signInWithPopup, signOut, onAuthStateChanged,
         isTeacherEmail, findStudentByEmail, studentRef, classRef, setDoc } from './db.js';
import { setApp, esc, loadingHtml } from './ui.js';

const GOOGLE_SVG = `<svg width="20" height="20" viewBox="0 0 24 24">
  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
</svg>`;

export function doSignOut(){ if(auth) signOut(auth); }

// 학급 문서를 만들어 둡니다. 없어도 하위 컬렉션은 동작하지만,
// 문서가 하나도 없으면 Firestore 콘솔에서 경로 자체가 보이지 않아 헷갈립니다.
async function ensureClassDoc(){
  const [y, g, c] = String(CLASS_ID).split('-');
  try{
    await setDoc(classRef(), {
      title: CLASS_TITLE,
      year: Number(y) || SCHOOL_YEAR,
      grade: Number(g) || null,
      classNo: Number(c) || null,
    }, { merge:true });
  }catch(e){ console.warn('학급 문서를 만들지 못했습니다', e); }
}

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
    <div class="sub" style="margin-bottom:34px">${SCHOOL_YEAR}학년도 학급 관리 시스템<br>학교 Google 계정으로 로그인하세요</div>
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

/**
 * boot({ teacherOnly, onReady })
 *  onReady({ user, teacher, student })  — student 는 교사일 때 null
 */
export function boot({ teacherOnly = false, onReady }){
  if(!FIREBASE_READY){ renderSetupNeeded(); return; }
  setApp(loadingHtml());

  onAuthStateChanged(auth, async user => {
    if(!user){ renderLogin(); return; }

    if(isTeacherEmail(user.email)){
      ensureClassDoc();                 // 기다리지 않습니다
      onReady({ user, teacher:true, student:null });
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
        body:`<strong>${esc(user.email)}</strong> 은<br>${esc(CLASS_TITLE)} 명단에 없는 이메일입니다.<br><br>선생님께 등록을 요청하세요.` });
      return;
    }
    // 첫 로그인이면 내 문서에 uid 를 붙여 둡니다 (보안 규칙이 1회만 허용)
    if(!student.uid){
      try{ await setDoc(studentRef(student.id), { uid:user.uid }, { merge:true }); student.uid = user.uid; }
      catch(e){ console.warn('uid 연결 실패', e); }
    }
    onReady({ user, teacher:false, student });
  });
}
