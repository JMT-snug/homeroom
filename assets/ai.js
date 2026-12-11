// 생기부 초안 생성 — Apps Script 웹앱을 거쳐 Gemini 를 부릅니다.
// Gemini API 키는 이 저장소 어디에도 없습니다. Apps Script 스크립트 속성에만 있습니다.
import { AI_ENDPOINT, AI_READY } from './config.js';
import { getDoc, secretRef } from './db.js';

let tokenCache = null;
let lastModel = '';
const CALL_TIMEOUT_MS = 150000;   // 이보다 오래 걸리면 화면이 멈춘 것처럼 보이므로 끊습니다

/** 가장 마지막 초안을 만든 모델 이름 (없으면 빈 문자열) */
export const draftModel = () => lastModel;

async function aiToken(){
  if(tokenCache) return tokenCache;
  const s = await getDoc(secretRef());               // config/ai — 교사만 읽을 수 있는 문서
  const t = s.exists() ? (s.data().token || '') : '';
  if(!t) throw new Error('공유 토큰이 없습니다. README 의 "Apps Script 배포" 6단계를 끝내주세요.');
  tokenCache = t;
  return t;
}

/**
 * generateDraft({ area, number, chars, tone, items })
 *   area   '자율' | '진로' | '종합'
 *   number 학생 번호 (이름·이메일은 보내지 않습니다)
 *   items  [{ kind, title, date, text }]
 */
/** Apps Script 웹앱에 한 번 다녀옵니다. 토큰은 여기서 붙입니다. */
async function callScript(payload){
  if(!AI_READY) throw new Error('config.js 의 AI_ENDPOINT 가 비어 있습니다. Apps Script 를 배포하고 주소를 넣어주세요.');
  const token = await aiToken();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), CALL_TIMEOUT_MS);
  let res;
  try{
    res = await fetch(AI_ENDPOINT, {
      method: 'POST',
      // Apps Script 는 OPTIONS(사전 요청)를 처리하지 못하므로 text/plain 으로 보냅니다
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, ...payload }),
      signal: stop.signal,
    });
  }catch(e){
    if(e.name === 'AbortError')
      throw new Error('너무 오래 걸려서 멈췄습니다. 잠시 뒤 다시 해보시고, 계속 그러면 Apps Script 속성 MODEL_PREFS 를 flash 쪽으로 바꿔주세요.');
    throw new Error('Apps Script 에 연결하지 못했습니다. 웹앱 주소와 배포 상태를 확인하세요.');
  }finally{
    clearTimeout(timer);
  }
  let data;
  try{ data = await res.json(); }
  catch{ throw new Error('Apps Script 응답을 읽지 못했습니다. 배포 설정(액세스: 모든 사용자)을 확인하세요.'); }
  if(!data.ok) throw new Error(data.error || '요청에 실패했습니다.');
  return data;
}

/**
 * generateDraft({ area, number, chars, tone, items })
 *   area   '자율' | '진로' | '종합'
 *   number 학생 번호 (이름·이메일은 보내지 않습니다)
 *   items  [{ kind, title, date, text }]
 */
export async function generateDraft({ area, number, chars = 500, bytes = 0, tone = '담백한 관찰 기록체',
                                      items = [], vary = false, variant = 0, career = '',
                                      memo = '', samples = [] }){
  if(!items.length) throw new Error('초안에 쓸 자료가 없습니다. 먼저 행사 기록이나 상담 기록을 남겨주세요.');
  const data = await callScript({ area, number, chars, bytes, tone, items, vary, variant, career, memo, samples });
  lastModel = data.model || '';
  return String(data.text || '').trim();
}

/** 선생님이 고친 자리에서 "다음부터 이렇게" 를 뽑아 옵니다. pairs = [{ area, ai, text }] */
export async function extractRules(pairs = []){
  if(!pairs.length) throw new Error('고쳐서 저장한 글이 아직 없습니다.');
  const data = await callScript({ action:'rules', pairs });
  lastModel = data.model || '';
  return String(data.text || '').trim();
}

/** 내일 일정 · 상담 안내를 지금 한 번 보냅니다 (설정이 잘 됐는지 확인용). */
export async function notifyNow(){
  const data = await callScript({ action:'notify' });
  return { msg: data.msg || '보냈습니다 ✓' };
}

/** 오늘 상담 알림을 교사 채팅방으로만 한 번 보내 봅니다 (학생에게는 가지 않습니다). */
export async function notifyCounsel(){
  const data = await callScript({ action:'counsel' });
  return { msg: data.msg || '보냈습니다 ✓' };
}

/**
 * 학교 주소록에서 사람을 찾습니다. 이름으로도, 아이디로도 찾습니다.
 * 돌려주는 값: [{ name, email }]
 */
export async function searchDirectory(q){
  const data = await callScript({ action:'directory', q });
  return data.people || [];
}

export function resetTokenCache(){ tokenCache = null; }
