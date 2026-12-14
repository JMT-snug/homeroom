// 화면 공통 조각 — 헤더, 네비, 토스트, 모달, 날짜 도우미
import { CLASS_TITLE, SCHOOL_YEAR } from './config.js';

// 활성 학급 이름 — auth.js 가 로그인 직후 넣어 줍니다.
let CLS = { title: CLASS_TITLE, year: SCHOOL_YEAR };
export const setClassLabel = (title, year) => { CLS = { title: title || CLASS_TITLE, year: year || SCHOOL_YEAR }; };
export const classTitle = () => CLS.title;
export const classYear  = () => CLS.year;

export const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const pad = n => String(n).padStart(2, '0');

export function setApp(html){ document.getElementById('app').innerHTML = html; }
export function appEl(){ return document.getElementById('app'); }
export const $  = sel => document.querySelector(sel);
export const $$ = sel => Array.from(document.querySelectorAll(sel));
export const on = (sel, ev, fn) => { const el = $(sel); if(el) el.addEventListener(ev, fn); return el; };

export function loadingHtml(msg = '불러오는 중...'){
  return `<div class="loading-screen"><div class="spinner"></div><div class="small">${esc(msg)}</div></div>`;
}

let toastT = null;
export function showToast(msg, dur = 2600){
  let el = document.getElementById('toast');
  if(!el){ el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), dur);
}

function modalRoot(){
  let r = document.getElementById('modalRoot');
  if(!r){ r = document.createElement('div'); r.id = 'modalRoot'; document.body.appendChild(r); }
  return r;
}
export function closeModal(){
  modalRoot().innerHTML = '';
  // 창이 열려 있는 동안에는 화면을 다시 그리지 않으므로(입력이 날아가니까),
  // 닫히는 순간 각 페이지가 다시 그리도록 알려 줍니다.
  document.dispatchEvent(new CustomEvent('modal:closed'));
}
export function openModal(innerHtml, { large = false, wide = false } = {}){
  const size = wide ? ' modal-xl' : large ? ' modal-lg' : '';
  modalRoot().innerHTML = `<div class="modal-bg" id="modalBg"><div class="modal${size}">
    <button class="modal-x" id="modalX" title="닫기" aria-label="닫기">✕</button>
    <div class="modal-body">${innerHtml}</div></div></div>`;
  // 바깥을 눌러도 닫지 않습니다. 잘못 눌러서 쓰던 글이 날아가지 않도록, 닫기는 ✕ 로만 합니다.
  document.getElementById('modalX').addEventListener('click', closeModal);
}
export function confirmBox({ title, message = '', okLabel = '확인', danger = false }){
  return new Promise(resolve => {
    // 버튼을 눌러도 closeModal() 이 'modal:closed' 를 보냅니다. 그래서 먼저 답을 정해
    // 두고 닫아야 합니다. 닫기 신호로 답이 덮어써지면 '확인' 이 '취소' 가 돼 버립니다.
    let answered = false;
    const finish = v => {
      if(answered) return;            // 먼저 정해진 답만 씁니다
      answered = true;
      document.removeEventListener('modal:closed', onClosed);
      resolve(v);
    };
    // ✕ 로 닫으면 '취소' 와 같게 봅니다 (답을 기다리던 쪽이 멈춰 있지 않도록).
    const onClosed = () => finish(false);
    document.addEventListener('modal:closed', onClosed);

    openModal(`
      <div class="modal-title">${esc(title)}</div>
      <div class="modal-sub">${message}</div>
      <div class="modal-acts">
        <button class="btn btn-ghost" id="cbNo">취소</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cbYes">${esc(okLabel)}</button>
      </div>`);
    document.getElementById('cbNo').onclick  = () => { finish(false); closeModal(); };
    document.getElementById('cbYes').onclick = () => { finish(true);  closeModal(); };
  });
}

// ── 네비게이션 ──────────────────────────────────────────────
export const NAV = [
  { href:'index.html',      label:'🏠 홈',        teacher:false },
  { href:'monthly.html',    label:'🧹 청소/자리', teacher:false },
  { href:'schedule.html',   label:'🗓 학급 일정', teacher:false },
  { href:'counseling.html', label:'💬 상담',      teacher:false },
  { href:'events.html',     label:'🎪 학교 행사', teacher:false },
  { href:'records.html',    label:'📘 생기부',    teacher:true  },
  { href:'student.html',    label:'👥 학생 등록', teacher:true  },
];
const here = () => (location.pathname.split('/').pop() || 'index.html');

export function navHtml(teacher){
  const items = NAV.filter(n => teacher || !n.teacher);
  const cur = here();
  return `<nav class="nav">${items.map(n =>
    `<a href="${n.href}"${n.href === cur ? ' class="on"' : ''}>${n.label}</a>`).join('')}</nav>`;
}

/** 이 페이지를 언제 올렸는지. tools/stamp.mjs 가 <meta name="version"> 에 찍어 둡니다. */
export const appVersion = () => document.querySelector('meta[name="version"]')?.content || '';

/** v261209.0812 → "2026년 12월 9일 08:12" (읽을 수 없는 값이면 빈 글자) */
export function verLabel(v = appVersion()){
  const m = /^v(\d{2})(\d{2})(\d{2})\.(\d{2})(\d{2})$/.exec(v || '');
  if(!m) return '';
  const [, y, mo, d, h, mi] = m;
  return `20${y}년 ${Number(mo)}월 ${Number(d)}일 ${h}:${mi}`;
}

export function headerHtml({ title, sub, teacher, user, student }){
  const name = teacher ? (user?.displayName || '선생님') : (student?.name || '');
  // 버전은 페이지마다 다릅니다 (고친 페이지에만 새로 찍히니까요). 그래서 각 페이지 헤더에 붙입니다.
  const v = appVersion(), when = verLabel(v);
  return `<div class="header">
    <div class="header-left">
      <div>
        <div class="header-title">${title}</div>
        <div class="header-sub">${esc(sub || `${CLS.title} · ${CLS.year}학년도`)}${v
          ? `<span class="ver" title="${esc(when ? when + ' 에 올린 화면입니다' : '이 화면을 올린 시각')}">${esc(v)}</span>`
          : ''}</div>
      </div>
      ${teacher ? '<span class="badge-teacher">교사</span>' : ''}
    </div>
    <div class="header-right">
      ${navHtml(teacher)}
      ${user?.photoURL ? `<img class="user-avatar" src="${user.photoURL}" referrerpolicy="no-referrer" alt="">` : ''}
      <span class="user-name">${esc(name)}</span>
      <button class="btn btn-ghost btn-sm" id="btnSignOut">로그아웃</button>
    </div>
  </div>`;
}
export function bindHeader(onSignOut){ on('#btnSignOut', 'click', onSignOut); }

// ── 날짜 ────────────────────────────────────────────────────
const DOW = ['일','월','화','수','목','금','토'];
export const dstr = (y,m,d) => `${y}-${pad(m)}-${pad(d)}`;
export function todayStr(){ const t = new Date(); return dstr(t.getFullYear(), t.getMonth()+1, t.getDate()); }
export function curYM(){ const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth()+1)}`; }
export function ymLabel(ym){ const [y,m] = ym.split('-'); return `${y}년 ${Number(m)}월`; }
export function addYM(ym, delta){
  const [y,m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}`;
}
export function ymFromQuery(){
  const v = new URLSearchParams(location.search).get('m');
  return /^\d{4}-\d{2}$/.test(v || '') ? v : curYM();
}
export function fmtDate(ds){
  if(!ds) return '';
  const [y,m,d] = ds.split('-').map(Number);
  return `${m}월 ${d}일 (${DOW[new Date(y, m-1, d).getDay()]})`;
}
export function fmtDateFull(ds){
  if(!ds) return '';
  const [y,m,d] = ds.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일 (${DOW[new Date(y, m-1, d).getDay()]})`;
}
/**
 * 생기부 본문에 쓰는 날짜 표기.
 *   하루          2026.12.13
 *   같은 달 며칠   2016.11.12.-13.
 *   달이 바뀌면    2026.11.30.-12.02.
 *   해가 바뀌면    2025.12.30.-2026.01.02.
 */
export function dotDate(a, b){
  if(!a) return '';
  const [y1,m1,d1] = a.split('-');
  if(!b || b === a) return `${y1}.${m1}.${d1}`;
  const [y2,m2,d2] = b.split('-');
  if(y1 !== y2)  return `${y1}.${m1}.${d1}.-${y2}.${m2}.${d2}.`;
  if(m1 !== m2)  return `${y1}.${m1}.${d1}.-${m2}.${d2}.`;
  return `${y1}.${m1}.${d1}.-${d2}.`;
}

/** 화면에 보여 주는 기간. 하루면 그냥 그 날짜입니다. */
export function fmtRange(a, b){
  if(!a) return '';
  return !b || b === a ? fmtDateFull(a) : `${fmtDateFull(a)} ~ ${fmtDate(b)}`;
}

/**
 * NEIS 가 세는 방식의 바이트 수.
 *   한글·한자처럼 아스키가 아닌 글자  3바이트
 *   영문·숫자·기호·띄어쓰기·줄바꿈     1바이트
 */
export function byteLen(s){
  let n = 0;
  for(const ch of String(s ?? '')) n += ch.codePointAt(0) < 128 ? 1 : 3;
  return n;
}

export function fmtWhen(iso){
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d)) return '';
  return d.toLocaleString('ko-KR', { month:'long', day:'numeric', hour:'2-digit', minute:'2-digit' });
}
export const toMin  = t => { const [h,m] = String(t).split(':').map(Number); return h*60 + m; };
export const toTime = m => pad(Math.floor(m/60)) + ':' + pad(m%60);
export function addDays(ds, n){
  const [y,m,d] = ds.split('-').map(Number);
  const t = new Date(y, m-1, d + n);
  return dstr(t.getFullYear(), t.getMonth()+1, t.getDate());
}

export async function copyText(text){
  try{ await navigator.clipboard.writeText(text); return true; }
  catch{
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try{ ok = document.execCommand('copy'); }catch{}
    ta.remove(); return ok;
  }
}

// 인쇄: 용지 방향을 지정해 .print-only 영역만 출력
export function printSheet(html, dir = 'portrait'){
  let root = document.getElementById('printRoot');
  if(!root){ root = document.createElement('div'); root.id = 'printRoot'; root.className = 'print-only'; document.body.appendChild(root); }
  let st = document.getElementById('printPage');
  if(!st){ st = document.createElement('style'); st.id = 'printPage'; document.head.appendChild(st); }
  st.textContent = `@page{size:A4 ${dir};margin:8mm;}`;
  root.innerHTML = html;
  window.print();
}

// 좌석 id("분단-줄-열") → 사람이 읽는 이름
export const seatLabel = id => {
  const [b,r,c] = String(id).split('-');
  return `${b}분단 ${r}줄 ${c}번`;
};
