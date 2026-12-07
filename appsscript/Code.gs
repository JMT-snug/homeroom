/**
 * 학급 관리 시스템 — 생기부 초안 생성 프록시
 *
 * 이 파일은 저장소에 "기록용"으로만 둡니다.
 * 실제 반영은 Apps Script 편집기(script.google.com)에 붙여넣고 [배포 > 새 배포] 해야 합니다.
 *
 * ── 스크립트 속성 (프로젝트 설정 > 스크립트 속성) ──────────────
 *   GEMINI_KEY    Gemini API 키            ← 절대 저장소에 넣지 마세요
 *   SHARED_TOKEN  임의의 긴 문자열          ← Firestore 의 config/ai.token 과 같은 값
 *   MODEL         (선택) 기본 gemini-2.5-flash
 *
 * ── 배포 ─────────────────────────────────────────────────────
 *   실행 계정: 나,  액세스 권한: 모든 사용자
 *   주소(.../exec)를 assets/config.js 의 AI_ENDPOINT 에 넣습니다.
 */

var API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

function doGet() {
  return json({ ok: true, msg: '학급 관리 시스템 초안 생성기가 살아 있습니다.' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();

    var expected = props.getProperty('SHARED_TOKEN');
    if (!expected) return json({ ok: false, error: '서버에 SHARED_TOKEN 이 설정되지 않았습니다.' });
    if (body.token !== expected) return json({ ok: false, error: '토큰이 맞지 않습니다. Firestore 의 토큰과 스크립트 속성을 같게 맞춰주세요.' });

    // 학교 주소록 조회 (학생 등록에서 이름 ↔ ID 찾기)
    if (body.action === 'directory') return json(lookupDirectory(body.q));

    var key = props.getProperty('GEMINI_KEY');
    if (!key) return json({ ok: false, error: '서버에 GEMINI_KEY 가 설정되지 않았습니다.' });

    var items = body.items || [];
    if (!items.length) return json({ ok: false, error: '보낼 자료가 없습니다.' });

    var model = props.getProperty('MODEL') || 'gemini-2.5-flash';
    var text = callGemini(key, model, buildPrompt(body));
    if (!text) return json({ ok: false, error: '모델이 빈 응답을 돌려주었습니다. 잠시 뒤 다시 시도해주세요.' });

    return json({ ok: true, text: text });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/**
 * 학교 주소록에서 사람을 찾습니다. 이름으로도, 아이디(이메일 앞부분)로도 찾습니다.
 * 쓰려면 Apps Script 편집기에서 [서비스 +] → People API 를 추가해야 합니다.
 * 관리자가 주소록 공유를 막아 둔 경우에는 결과가 비어 있을 수 있습니다.
 */
function lookupDirectory(q) {
  q = String(q || '').trim();
  if (!q) return { ok: false, error: '찾을 이름이나 아이디를 적어주세요.' };
  if (typeof People === 'undefined')
    return { ok: false, error: 'People API 가 꺼져 있습니다. Apps Script 편집기에서 [서비스 +] → People API 를 추가하세요.' };
  try {
    var opts = {
      query: q,
      readMask: 'names,emailAddresses',
      sources: ['DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE'],
      pageSize: 20
    };
    // 첫 호출은 색인을 깨우는 용도라 빈 결과가 올 수 있어, 비면 한 번 더 부릅니다.
    var res = People.People.searchDirectoryPeople(opts);
    if (!res || !res.people || !res.people.length) res = People.People.searchDirectoryPeople(opts);

    var out = [];
    ((res && res.people) || []).forEach(function (p) {
      var name = (p.names && p.names.length) ? p.names[0].displayName : '';
      var mail = (p.emailAddresses && p.emailAddresses.length) ? p.emailAddresses[0].value : '';
      if (mail) out.push({ name: name, email: mail });
    });
    return { ok: true, people: out };
  } catch (err) {
    return { ok: false, error: '주소록을 읽지 못했습니다: ' + err };
  }
}

/** 생기부 영역별 작성 지침 */
function areaGuide(area) {
  if (area === '자율') {
    return '자율·자치 활동 특기사항입니다. 학급 안에서 맡은 역할, 공동체에 기여한 모습, 스스로 정하고 실천한 점이 드러나게 씁니다.';
  }
  if (area === '진로') {
    return '진로 활동 특기사항입니다. 관심 분야를 탐색한 과정, 활동을 통해 알게 된 점, 진로 계획이 구체화된 흐름이 드러나게 씁니다.';
  }
  return '행동특성 및 종합의견입니다. 한 해 동안의 전반적인 모습과 변화, 관계 맺는 방식, 성장한 지점을 균형 있게 씁니다.';
}

function buildPrompt(b) {
  var area = b.area || '종합';
  var chars = b.chars || 500;
  var tone = b.tone || '담백한 관찰 기록체';

  var lines = [];
  lines.push('당신은 대한민국 중·고등학교 담임교사의 생활기록부 작성을 돕는 조수입니다.');
  lines.push('아래 자료만 근거로 ' + area + ' 영역 초안을 써 주세요.');
  lines.push('');
  lines.push('[작성 지침]');
  lines.push('- ' + areaGuide(area));
  lines.push('- 분량: 공백 포함 ' + chars + '자 내외. 한 문단으로 이어 쓰되 너무 길면 두 문단까지 허용합니다.');
  lines.push('- 문체: ' + tone + '. 문장은 "~함", "~음", "~됨" 같은 개조식 종결로 끝맺습니다.');
  lines.push('- 학생 이름, 번호, 학교명, 날짜는 본문에 쓰지 않습니다. 주어는 생략합니다.');
  lines.push('- 자료에 없는 사실, 수상 실적, 수치는 절대 지어내지 않습니다.');
  lines.push('- 추측성 평가("~일 것으로 보임")나 과장된 수식어는 쓰지 않습니다.');
  lines.push('- 구체적인 행동과 그 결과를 함께 적어 관찰 가능한 사실 중심으로 씁니다.');
  lines.push('- 결과물은 본문만 출력합니다. 제목, 머리말, 따옴표, 설명을 붙이지 않습니다.');
  lines.push('');
  lines.push('[자료]');

  (b.items || []).forEach(function (it, i) {
    lines.push('');
    lines.push((i + 1) + '. [' + (it.kind || '') + '] ' + (it.title || '') + (it.date ? ' (' + it.date + ')' : ''));
    if (it.desc) lines.push('   활동 설명: ' + it.desc);
    if (it.student) lines.push('   학생 소감: ' + it.student);
    if (it.teacher) lines.push('   교사 관찰: ' + it.teacher);
    if (it.keywords && it.keywords.length) lines.push('   키워드: ' + it.keywords.join(', '));
  });

  return lines.join('\n');
}

function callGemini(key, model, prompt) {
  var res = UrlFetchApp.fetch(API_BASE + model + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    }),
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  var raw = res.getContentText();
  if (code !== 200) throw new Error('Gemini 오류 ' + code + ': ' + raw.slice(0, 300));

  var data = JSON.parse(raw);
  var parts = data && data.candidates && data.candidates[0] &&
              data.candidates[0].content && data.candidates[0].content.parts;
  if (!parts) return '';
  return parts.map(function (p) { return p.text || ''; }).join('').trim();
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
