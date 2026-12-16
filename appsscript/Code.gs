/**
 * 학급 관리 시스템 — 생기부 초안 생성 프록시
 *
 * 이 파일은 저장소에 "기록용"으로만 둡니다.
 * 실제 반영은 Apps Script 편집기(script.google.com)에 붙여넣고 [배포 > 새 배포] 해야 합니다.
 *
 * ── 스크립트 속성 (프로젝트 설정 > 스크립트 속성) ──────────────
 *   GEMINI_KEY    Gemini API 키            ← 절대 저장소에 넣지 마세요
 *   SHARED_TOKEN  임의의 긴 문자열          ← Firestore 의 config/ai.token 과 같은 값
 *
 *   ── 어떤 모델을 쓸지 (모두 선택 사항) ──
 *   모델 이름(버전)은 코드에 적어 두지 않습니다. 쓸 때마다 Gemini 에게
 *   "지금 쓸 수 있는 모델"을 물어보고, 아래 우선순위대로 고릅니다.
 *   MODEL_PREFS   우선순위. 쉼표로 구분한 '이름 조각' 입니다.
 *                 기본값: flash-latest, flash, pro-latest, pro
 *                 버전 숫자는 적지 마세요. 같은 조각 안에서는 최신 버전이 뽑힙니다.
 *                 예) 'pro, flash' 로 두면 품질 우선, 'flash-lite, flash' 면 저렴함 우선
 *   MODEL_PREVIEW on 이면 preview · exp(실험용) 모델도 후보에 넣습니다. 기본은 끔
 *   MODEL         특정 모델로 못 박고 싶을 때만 적습니다. 적으면 그것을 가장 먼저 쓰고,
 *                 그 모델이 사라졌으면 우선순위대로 넘어갑니다. 평소에는 비워 두세요.
 *
 * ── 알림을 쓰려면 (학급 일정 하루 전 · 내일 상담 안내) ────────
 *   FIREBASE_PROJECT      Firebase 프로젝트 id (예: homeroom-aeabb)
 *   SA_JSON               Firebase 서비스 계정 키 JSON 전체 (프로젝트 설정 > 서비스 계정 > 새 비공개 키)
 *   한 번만: 편집기에서 setupDailyTrigger 함수를 실행하면 알림이 자동으로 나갑니다.
 *     · 매일 저녁 6시대  — 내일 일정 · 내일 상담 안내 (채팅방 공지)
 *     · 5분마다          — 오늘 아침 7시 30분 상담 안내 + 상담 5분 전 알림
 *
 * ── 학생에게 개인 쪽지를 보내려면 ────────────────────────────
 *   편집기 [서비스 +] → Google Chat API 를 추가합니다. (식별자 Chat)
 *   쪽지는 선생님 계정으로 나가서, 학생에게는 선생님이 보낸 1:1 채팅으로 보입니다.
 *
 *   Chat 채팅방 주소는 여기 적지 않습니다. 학급마다 다르기 때문에
 *   홈페이지의 [학급 일정 > ⚙ 알림 설정] 에서 선생님이 넣고, Firestore 의
 *   classes/{학급}/settings/chat 에 저장됩니다. (CHAT_WEBHOOK 속성이 있으면 그걸 예비로 씁니다)
 *
 * ── 배포 ─────────────────────────────────────────────────────
 *   실행 계정: 나,  액세스 권한: 모든 사용자
 *   주소(.../exec)를 assets/config.js 의 AI_ENDPOINT 에 넣습니다.
 */

var API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/';
var API_BASE = API_ROOT + 'models/';
/** 우선순위 기본값 — 버전 숫자는 일부러 적지 않습니다. */
var DEFAULT_MODEL_PREFS = 'flash-latest, flash, pro-latest, pro';
var MODEL_CACHE_KEY = 'gemini_models_v1';
var MODEL_CACHE_SEC = 6 * 60 * 60;        // 목록은 6시간 동안 다시 묻지 않습니다
var MODEL_TRIES = 3;                      // 모델을 몇 개까지 시도할지 (오래 매달리지 않게)
var NOTHINK_SEC = 24 * 60 * 60;           // '이 모델은 생각 끄기를 안 받는다' 를 기억해 두는 시간
var MODEL_BUDGET_MS = 100 * 1000;         // 전체 시도 시간. 넘으면 그만둡니다
/** 글 쓰는 모델이 아닌 것들 — 이름으로 걸러냅니다. */
var NOT_TEXT = /image|imagen|audio|tts|speech|live|embedding|veo|robotics|computer-use/;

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

    // 내일 일정 · 상담 안내를 지금 보내기 (설정 확인용)
    if (body.action === 'notify') return json(notifyTomorrow());

    // 오늘 상담 알림을 지금 교사에게만 보내보기 (설정 확인용)
    if (body.action === 'counsel') return json(counselTest());

    var key = props.getProperty('GEMINI_KEY');
    if (!key) return json({ ok: false, error: '서버에 GEMINI_KEY 가 설정되지 않았습니다.' });

    // 지금 쓸 수 있는 모델과 고른 순서를 그대로 보여 줍니다 (설정 확인용)
    if (body.action === 'models') return json(modelReport(key, props, body.refresh === true));

    // 선생님이 고친 자리에서 글쓰기 지침 뽑기
    if (body.action === 'rules') {
      var pairs = body.pairs || [];
      if (!pairs.length)
        return json({ ok: false, error: '고쳐서 저장한 글이 아직 없습니다. 초안을 만들어 고치고 저장한 뒤에 다시 눌러주세요.' });
      var r = generate(key, props, buildRulesPrompt(body), 0.4);
      return json({ ok: true, text: r.text, model: r.model });
    }

    var items = body.items || [];
    if (!items.length) return json({ ok: false, error: '보낼 자료가 없습니다.' });

    var began = Date.now();
    // 학급 공통 자료만 있는 글은 서로 닮기 쉬우므로 조금 더 자유롭게 씁니다.
    var out = generate(key, props, buildPrompt(body), body.vary ? 0.95 : 0.7);
    return json({ ok: true, text: out.text, model: out.model, ms: Date.now() - began });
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
/**
 * 개인 기록이 없어 '학급 공통' 자료만 있는 학생들의 글이 서로 똑같아지지 않도록,
 * 글의 짜임을 돌려 가며 씁니다. 사실을 바꾸는 것이 아니라 순서와 표현만 달리합니다.
 */
var SHAPES = [
  '활동의 목적을 먼저 밝히고, 이어서 무엇을 했는지 적고, 참여한 사실로 맺습니다.',
  '언제 어떤 활동에 참여했는지를 앞에 두고, 그 활동에서 다룬 내용을 뒤에 풀어 씁니다.',
  '활동 내용을 중심에 두고, 그 활동에서 무엇을 다루었는지로 맺습니다.',
  '활동이 진행된 차례대로 적고, 마지막에 참여한 사실을 덧붙입니다.',
  '활동에서 다룬 주제를 앞세우고, 참여한 사실은 문장 안에 자연스럽게 넣습니다.',
  '행사의 성격을 한 문장으로 소개한 뒤, 활동 내용과 참여 사실을 이어 붙입니다.',
];

function areaGuide(area) {
  if (area === '자율') {
    return '자율·자치 활동 특기사항입니다. 학급 안에서 맡은 역할, 공동체에 기여한 모습, 스스로 정하고 실천한 점이 드러나게 씁니다.';
  }
  if (area === '진로') {
    return '진로 활동 특기사항입니다. 관심 분야를 탐색한 과정, 활동을 통해 알게 된 점, 진로 계획이 구체화된 흐름이 드러나게 씁니다.';
  }
  return '행동특성 및 종합의견입니다. 한 해 동안의 전반적인 모습과 변화, 관계 맺는 방식, 성장한 지점을 '
    + '균형 있게 씁니다. 행사를 하나씩 나열하는 칸이 아니라, 여러 자리에서 거듭 보인 모습을 묶어 적는 칸입니다.';
}

/** 행사 영역 '일반' 은 화면에서 '학급 행사' 로 부릅니다. 프롬프트에도 그 이름으로 보입니다. */
function kindName(kind) {
  return kind === '일반' ? '학급 행사' : (kind || '');
}
/** 자율·진로 영역의 행사 자료인지. 종합에서는 그 활동 내용을 쓰지 않습니다. */
function areaEvent(it) {
  return it.kind === '자율' || it.kind === '진로';
}

/** 이 학생 개인의 기록(소감·관찰·키워드)이 있는 자료인지 */
function personal(it) {
  return !!(it.student || it.teacher || (it.keywords && it.keywords.length));
}
function hasCommon(items) {
  return (items || []).some(function (it) { return !personal(it); });
}
/** 활동 설명이 달린 자료가 하나라도 있는지. 설명을 바탕으로 쓰라고 이를 때만 씁니다.
 *  종합에서는 자율·진로 행사의 설명을 쓰지 않으므로 학급 행사 등 나머지만 셉니다. */
function hasDesc(items, area) {
  return (items || []).some(function (it) {
    return !!it.desc && !(area === '종합' && areaEvent(it));
  });
}

/** 선생님이 고친 자리에서 "다음부터 이렇게 써라" 를 뽑아내는 프롬프트 */
function buildRulesPrompt(b) {
  var pairs = b.pairs || [];
  var lines = [];
  lines.push('당신은 대한민국 중·고등학교 담임교사의 생활기록부 작성을 돕는 조수입니다.');
  lines.push('아래에는 AI 가 만든 초안과, 그것을 담임교사가 고쳐서 확정한 글이 짝으로 있습니다.');
  lines.push('교사가 무엇을 어떻게 고쳤는지 살펴, 다음부터 초안을 쓸 때 지킬 지침을 뽑아 주세요.');
  lines.push('');
  lines.push('[뽑는 방법]');
  lines.push('- 쓰는 방식만 봅니다. 어떤 학생이 무엇을 했는지 같은 내용·사실은 지침에 넣지 않습니다.');
  lines.push('- 말투, 종결 어미, 문장의 길이와 수, 글의 짜임, 즐겨 쓰거나 지우는 낱말·표현, 분량 감각을 봅니다.');
  lines.push('- 한 번만 나온 고침은 버리고, 여러 짝에서 되풀이되는 것만 지침으로 삼습니다.');
  lines.push('- 각 줄은 "- " 로 시작하는 한 문장으로 쓰고, 모두 6줄에서 10줄 사이로 맞춥니다.');
  lines.push('- 지침 줄만 출력합니다. 머리말, 번호, 설명, 따옴표를 붙이지 않습니다.');
  lines.push('- 되풀이되는 고침이 없어 뽑을 것이 없으면 "- (아직 뽑을 만한 규칙이 없습니다)" 한 줄만 출력합니다.');
  pairs.forEach(function (p, i) {
    lines.push('');
    lines.push('=== ' + (i + 1) + '번째 짝 [' + (p.area || '') + '] ===');
    lines.push('[AI 초안]');
    lines.push(String(p.ai || ''));
    lines.push('[교사가 고쳐 확정한 글]');
    lines.push(String(p.text || ''));
  });
  return lines.join('\n');
}

function buildPrompt(b) {
  var area = b.area || '종합';
  var chars = b.chars || 500;
  var bytes = b.bytes || 0;          // NEIS 기준 바이트 (한글 3, 영문·숫자·공백 1)
  var tone = b.tone || '담백한 관찰 기록체';

  var lines = [];
  lines.push('당신은 대한민국 중·고등학교 담임교사의 생활기록부 작성을 돕는 조수입니다.');
  lines.push('아래 자료만 근거로 ' + area + ' 영역 초안을 써 주세요.');
  lines.push('');
  lines.push('[작성 지침]');
  lines.push('- ' + areaGuide(area));
  if (area === '진로' && b.career) {
    lines.push('- 이 학생이 밝힌 진로 희망 분야는 "' + b.career + '" 입니다. 자료에 있는 활동을 이 분야와 '
      + '이어 읽어, 관심이 어디로 뻗어 가는지 드러나게 씁니다. 다만 희망 분야를 근거 삼아 하지 않은 활동이나 '
      + '세우지 않은 계획을 지어내지는 않습니다. 희망 분야만 따로 알리는 문장("희망 분야는 ~임")은 쓰지 않습니다.');
  }
  lines.push(bytes
    ? '- 분량: 공백 포함 ' + bytes + '바이트(= 한글 약 ' + chars + '자) 안쪽으로 씁니다. '
      + 'NEIS 는 한글 한 글자를 3바이트, 영문·숫자·띄어쓰기를 1바이트로 셉니다. 넘기면 잘리므로 조금 모자라게 씁니다. '
      + '한 문단으로 이어 쓰되 너무 길면 두 문단까지 허용합니다.'
    : '- 분량: 공백 포함 ' + chars + '자 내외. 한 문단으로 이어 쓰되 너무 길면 두 문단까지 허용합니다.');
  lines.push('- 문체: ' + tone + '. 문장은 "~함", "~음", "~됨" 같은 개조식 종결로 끝맺습니다.');
  lines.push('- 학생 이름, 번호, 학교명은 본문에 쓰지 않습니다. 주어는 생략합니다.');
  if (area === '종합') {
    // 행동특성 및 종합의견은 한 해를 통틀어 본 모습을 적는 칸입니다.
    // 행사 이름과 날짜를 늘어놓으면 자율·진로 칸을 되풀이하게 되므로 아예 쓰지 않습니다.
    lines.push('- 행사나 활동의 이름과 날짜는 본문에 쓰지 않습니다. 자료에 날짜가 붙어 있어도 옮기지 않습니다. '
      + '어느 행사였는지 대신, 그 자리에서 이 학생이 보인 모습과 그것이 한 해 동안 어떻게 이어졌는지를 씁니다.');
    lines.push('- 근거의 중심은 교사 관찰 기록과 상담 내용입니다. 여러 자료에서 거듭 보이는 모습을 먼저 잡고, '
      + '그것을 뒷받침하는 쪽으로 글을 엮습니다.');
    lines.push('- 학생이 쓴 소감은 참고만 합니다. 소감에만 있는 다짐·느낌을 사실처럼 옮기지 말고, '
      + '교사가 지켜본 사실과 맞닿는 부분에 한해 씁니다.');
    // 자율·진로 활동은 그 칸에 이미 구체적으로 적힙니다. 종합에서 또 풀어 쓰면 되풀이가 됩니다.
    if ((b.items || []).some(areaEvent)) {
      lines.push('- [자율]·[진로] 자료는 자율활동·진로활동 칸에 이미 따로 적히는 활동입니다. 그 활동에서 '
        + '무엇을 다루었는지, 무엇을 만들고 발표하고 조사했는지, 어떤 주제·분야였는지 같은 구체적인 내용은 '
        + '이 칸에 쓰지 않습니다. 그 자리에서 드러난 이 학생의 태도·성품·관계 맺는 방식만 읽어 내어, '
        + '다른 자료에서 보인 모습과 묶어 씁니다. 예: "모둠 활동에서 맡은 일을 끝까지 해내는 책임감을 보임" 처럼 '
        + '어떤 활동이었는지 알 수 없게 씁니다.');
    }
    if ((b.items || []).some(function (it) { return it.kind === '일반'; })) {
      lines.push('- [학급 행사] 자료는 학급 안에서 함께한 행사로, 이 칸에만 반영됩니다. 행사 이름과 날짜는 쓰지 '
        + '않되, 그런 자리에서 이 학생이 어떻게 참여하고 어울렸는지를 학급 생활의 모습으로 녹여 씁니다.');
    }
  } else {
    lines.push('- 행사를 가리킬 때는 자료에 적힌 이름과 괄호 안 날짜를 한 글자도 바꾸지 말고 그대로 옮겨 적습니다. '
      + '예: 문화체험(2026.12.13), 체험학습(2016.11.12.-13.) 처럼 씁니다.');
    lines.push('- 그 괄호 표기 말고는 날짜를 따로 쓰지 않습니다. 날짜를 다른 형식으로 바꾸지도 않습니다.');
  }
  // 활동 설명은 '무엇을 한 활동인지' 의 바탕입니다. 소감·관찰이 있으면 모델이 그쪽만 보고
  // 활동 자체를 빠뜨리는 일이 있어, 설명을 깔고 그 위에 개인 기록을 얹으라고 따로 이릅니다.
  if (hasDesc(b.items, area)) {
    lines.push('- 각 자료의 "활동 설명" 은 그 활동이 무엇이었는지 알려 주는 바탕입니다. '
      + '"학생 소감" 이나 "교사 관찰" 이 있어도 활동 설명을 빼지 마세요. 무엇을 한 활동인지는 설명에서 '
      + '가져와 적고, 그 위에 이 학생이 거기서 무엇을 했고 어떤 모습을 보였는지를 얹습니다.'
      + (area === '종합' ? ' 다만 행사 이름과 날짜는 앞서 이른 대로 쓰지 않습니다.' : ''));
  }
  lines.push('- 자료에 없는 사실, 수상 실적, 수치는 절대 지어내지 않습니다.');
  lines.push('- 추측성 평가("~일 것으로 보임")나 과장된 수식어는 쓰지 않습니다.');
  lines.push('- "반 전체가", "우리 반 모두", "학급 공통으로", "다 함께", "전원이" 처럼 여럿이 한 일임을 '
    + '드러내는 말은 쓰지 않습니다. 참여한 사실은 "참여함", "활동함" 처럼 담백하게, 그 학생 한 사람을 '
    + '주어로 두고 적습니다.'
    + (area === '종합' ? '' : ' (행사 이름은 자료에 적힌 그대로 씁니다.)'));
  lines.push('- 구체적인 행동과 그 결과를 함께 적어 관찰 가능한 사실 중심으로 씁니다.');
  if (b.vary) {
    var shape = SHAPES[(Number(b.variant) || 0) % SHAPES.length];
    lines.push('- 이 학생은 개인 기록이 없어 활동 자체만 자료로 있습니다. '
      + '같은 활동을 쓰는 다른 학생의 글과 문장이 똑같아지지 않도록 이렇게 씁니다 — ' + shape);
    lines.push('- 같은 뜻이라도 낱말을 달리 고르고(참여함 · 활동함 · 체험함 · ~에 임함 등), 문장 수와 길이도 바꿔 봅니다. '
      + '다만 자료에 없는 역할·태도·변화를 지어내서는 안 됩니다. 사실은 그대로 두고 쓰는 방식만 달리합니다.');
  }
  if (hasCommon(b.items))
    lines.push('- 자료에 붙은 "학급 공통" 표시는 교사만 보는 표시입니다. 본문에 옮기지 마세요. '
      + '그 자료는 이 학생 개인 기록이 없다는 뜻이므로, 활동 내용과 참여한 사실까지만 쓰고 '
      + '그 학생이 맡은 역할·태도·변화는 지어내지 않습니다.');
  lines.push('- 결과물은 본문만 출력합니다. 제목, 머리말, 따옴표, 설명을 붙이지 않습니다.');

  // 선생님이 고친 글에서 뽑았거나 직접 적어 둔 지침. 위 기본 지침보다 앞세웁니다.
  var memo = String(b.memo || '').trim();
  if (memo) {
    lines.push('');
    lines.push('[이 선생님이 쓰는 방식 — 위 지침과 어긋나면 이쪽을 따릅니다]');
    lines.push(memo);
  }

  // 선생님이 본보기로 골라 둔 글. 문체만 따르고 내용은 가져오면 안 됩니다.
  var samples = b.samples || [];
  if (samples.length) {
    lines.push('');
    lines.push('[본보기 — 이 선생님이 마무리한 ' + area + ' 글입니다]');
    lines.push('말투, 종결 어미, 문장 길이와 수, 글의 짜임만 본보기로 삼습니다. '
      + '여기 적힌 활동·사실·표현을 지금 학생의 글로 옮겨 오면 안 됩니다.');
    samples.forEach(function (t, i) {
      lines.push('');
      lines.push('본보기 ' + (i + 1) + ') ' + t);
    });
  }

  lines.push('');
  lines.push('[자료]');

  (b.items || []).forEach(function (it, i) {
    lines.push('');
    // label 은 본문에 그대로 쓸 표기입니다 (행사명(날짜)). 상담처럼 표기가 없으면 제목만 씁니다.
    // 종합의견에는 행사명·날짜를 쓰지 않으므로, 괄호 날짜가 붙은 표기를 아예 보여 주지 않습니다.
    // 종합에서 자율·진로 행사는 이름도 설명도 보여 주지 않습니다. 무슨 활동이었는지 모르게 해야
    // 그 내용을 되풀이하지 않고 학생이 보인 모습만 가져다 씁니다.
    var hide = (area === '종합') && areaEvent(it);
    var head = hide
      ? it.kind + ' 활동 (활동 내용은 쓰지 않고 이 학생의 모습만 참고)'
      : (area === '종합')
        ? (it.title || '기록')
        : (it.label || ((it.title || '') + (it.date ? ' (' + it.date + ')' : '')));
    lines.push((i + 1) + '. [' + kindName(it.kind) + '] ' + head
      + (personal(it) ? '' : ' — 학급 공통 (이 학생 개인 기록 없음)'));
    if (it.desc && !hide) lines.push('   활동 설명: ' + it.desc);
    if (it.student) lines.push('   학생 소감' + (area === '종합' ? '(참고용)' : '') + ': ' + it.student);
    if (it.teacher) lines.push('   교사 관찰: ' + it.teacher);
    if (it.keywords && it.keywords.length) lines.push('   키워드: ' + it.keywords.join(', '));
  });

  return lines.join('\n');
}

/* ── 모델 고르기 ─────────────────────────────────────────────
 * 모델 이름을 코드에 박아 두면 그 버전이 내려가는 날 초안 생성이 멈춥니다.
 * 그래서 Gemini 에게 지금 쓸 수 있는 목록을 받아 와서, 선생님이 정한
 * 우선순위(MODEL_PREFS)대로 줄을 세우고 앞에서부터 씁니다.
 * ──────────────────────────────────────────────────────────── */

/** 지금 쓸 수 있는 모델 목록 (글을 만들 수 있는 것만). 6시간 캐시. */
function listModels(key, force) {
  var cache = CacheService.getScriptCache();
  if (!force) {
    var hit = cache.get(MODEL_CACHE_KEY);
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  }
  var out = [], token = '', guard = 0;
  do {
    var url = API_ROOT + 'models?pageSize=200' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
    var res = UrlFetchApp.fetch(url, {
      method: 'get', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200)
      throw new Error('모델 목록을 불러오지 못했습니다 (' + res.getResponseCode() + '): '
        + res.getContentText().slice(0, 200));
    var data = JSON.parse(res.getContentText());
    (data.models || []).forEach(function (m) {
      if ((m.supportedGenerationMethods || []).indexOf('generateContent') < 0) return;
      out.push(String(m.name || '').replace(/^models\//, ''));
    });
    token = data.nextPageToken || '';
  } while (token && ++guard < 10);
  cache.put(MODEL_CACHE_KEY, JSON.stringify(out), MODEL_CACHE_SEC);
  return out;
}

/** 'gemini-2.5-flash' → 2.5 . 이름 안의 버전 숫자를 뽑습니다. */
function modelVersion(name) {
  var m = String(name).match(/-(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
}

/** 선생님이 정한 우선순위. 쉼표로 구분한 이름 조각입니다. */
function modelPrefs(props) {
  var raw = props.getProperty('MODEL_PREFS') || DEFAULT_MODEL_PREFS;
  return raw.split(',').map(function (s) { return s.trim().toLowerCase(); })
            .filter(function (s) { return !!s; });
}

/**
 * 우선순위대로 줄 세웁니다. 앞에 있을수록 먼저 씁니다.
 *   1) MODEL_PREFS 에 적힌 순서   2) 같은 순서면 높은 버전
 *   3) 같은 버전이면 -latest 를 먼저  4) 날짜가 붙은 이름은 뒤로
 */
function rankModels(models, prefs, allowPreview) {
  var scored = [];
  models.forEach(function (name) {
    var n = String(name).toLowerCase();
    if (n.indexOf('gemini') < 0) return;
    if (NOT_TEXT.test(n)) return;
    if (!allowPreview && /preview|experimental|(^|-)exp(-|$)/.test(n)) return;
    var rank = prefs.length;
    for (var i = 0; i < prefs.length; i++) {
      if (n.indexOf(prefs[i]) >= 0) { rank = i; break; }
    }
    var isLatest = /-latest$/.test(n);
    scored.push({
      name: name,
      rank: rank,
      // '-latest' 는 늘 그 종류의 최신을 가리키므로 가장 높은 버전으로 봅니다.
      ver: isLatest ? Infinity : modelVersion(n),
      latest: isLatest ? 0 : 1,
      dated: /-\d{3,}$/.test(n) ? 1 : 0
    });
  });
  scored.sort(function (a, b) {
    return a.rank - b.rank || b.ver - a.ver || a.latest - b.latest
        || a.dated - b.dated || a.name.length - b.name.length
        || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  });
  return scored.map(function (s) { return s.name; });
}

/** 이번에 쓸 후보들. 앞에서부터 시도합니다. */
function modelCandidates(key, props, force) {
  var fixed = String(props.getProperty('MODEL') || '').trim();
  var list = [], err = '';
  try {
    list = rankModels(listModels(key, force), modelPrefs(props),
      String(props.getProperty('MODEL_PREVIEW') || '').toLowerCase() === 'on');
  } catch (e) { err = String(e.message || e); }
  if (fixed) {
    list = [fixed].concat(list.filter(function (n) { return n !== fixed; }));
  }
  return { list: list, error: err };
}

/** 지금 상태를 사람이 읽게 (action: 'models') */
function modelReport(key, props, force) {
  var c = modelCandidates(key, props, force);
  return {
    ok: !!c.list.length,
    error: c.list.length ? '' : (c.error || '쓸 수 있는 모델을 찾지 못했습니다.'),
    prefs: modelPrefs(props),
    fixed: String(props.getProperty('MODEL') || '').trim(),
    preview: String(props.getProperty('MODEL_PREVIEW') || '').toLowerCase() === 'on',
    models: c.list,
    note: c.error || ''
  };
}

/** 후보를 앞에서부터 시도해 초안을 받아 옵니다. */
function generate(key, props, prompt, temp) {
  var c = modelCandidates(key, props, false);
  if (!c.list.length)
    throw new Error(c.error || '쓸 수 있는 Gemini 모델을 찾지 못했습니다. GEMINI_KEY 와 MODEL_PREFS 를 확인하세요.');

  var tried = [], last = '', started = Date.now();
  for (var i = 0; i < c.list.length && i < MODEL_TRIES; i++) {
    // 한 번 더 시도하다 브라우저가 기다리다 지치는 일이 없도록 시간을 봅니다.
    if (i && Date.now() - started > MODEL_BUDGET_MS) { last += ' (시간이 모자라 더 시도하지 않았습니다)'; break; }
    var r = callGemini(key, c.list[i], prompt, false, temp);
    if (r.ok) return { text: r.text, model: c.list[i] };
    tried.push(c.list[i]);
    last = r.error;
    // 목록에 있었는데 없다고 하면 캐시가 낡은 것입니다. 다음 번에 다시 받아 옵니다.
    if (r.code === 404) CacheService.getScriptCache().remove(MODEL_CACHE_KEY);
    if (!r.retry) break;
  }
  throw new Error(last + ' (시도한 모델: ' + tried.join(' → ') + ')');
}

/**
 * 모델 한 번 호출. 던지지 않고 성공 여부를 돌려줍니다.
 * 요즘 모델은 '생각(thinking)' 에 토큰을 먼저 쓰기 때문에, 끄지 않으면
 * 출력 한도를 생각으로 다 써 버리고 빈 답을 주는 일이 있습니다. 그래서 꺼서 보내고,
 * 끌 수 없다는 모델(400)이면 그 모델에 한해 다시 그냥 보냅니다.
 */
function callGemini(key, model, prompt, noThinking, temp) {
  var cache = CacheService.getScriptCache();
  var memo = 'nothink_' + model;
  // 전에 이 모델이 '생각 끄기' 를 거절했다면 처음부터 빼고 보냅니다.
  if (!noThinking && cache.get(memo)) noThinking = true;

  var cfg = { temperature: temp || 0.7, maxOutputTokens: 8192 };
  if (!noThinking) cfg.thinkingConfig = { thinkingBudget: 0 };

  var res = UrlFetchApp.fetch(API_BASE + model + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: cfg
    }),
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  var raw = res.getContentText();

  // 400 은 '보낸 것 중에 못 알아듣는 게 있다' 는 뜻입니다. 모델마다 생각을 끄는 방법이
  // 다르고(그래서 thinkingBudget 을 거절하는 모델이 있습니다) 오류 글에 이유가 안 나올
  // 때가 많으므로, 400 이면 일단 그 옵션을 빼고 그 모델로 한 번 더 해 봅니다.
  if (code === 400 && !noThinking) {
    cache.put(memo, '1', NOTHINK_SEC);
    return callGemini(key, model, prompt, true, temp);
  }

  if (code !== 200) {
    return {
      ok: false, code: code,
      error: (code === 429 ? '사용량 한도에 걸렸습니다 (429). ' : 'Gemini 오류 ' + code + ': ') + raw.slice(0, 300),
      // 모델 탓일 수 있는 것만 다음 후보로 넘어갑니다 (키·권한 문제는 넘어가도 같습니다)
      retry: code === 404 || code === 429 || code === 500 || code === 503
    };
  }

  var data = JSON.parse(raw);
  var cand = data && data.candidates && data.candidates[0];
  var parts = cand && cand.content && cand.content.parts;
  var text = parts ? parts.map(function (p) { return p.text || ''; }).join('').trim() : '';
  if (text) return { ok: true, text: text };

  var why = (cand && cand.finishReason) || (data && data.promptFeedback && data.promptFeedback.blockReason) || '이유 없음';
  // 생각만 하다 한도를 넘긴 경우엔 그 모델로 다시 해도 같습니다. 다음 후보로 넘어갑니다.
  return {
    ok: false, code: 200, retry: why !== 'SAFETY' && why !== 'PROHIBITED_CONTENT',
    error: model + ' 이(가) 빈 응답을 돌려주었습니다 (' + why + ').'
  };
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}


/* ════════════════════════════════════════════════════════════
 * 알림 — 내일 일정과 내일 상담을 Google Chat 으로 보냅니다.
 * 하루 한 번 자동으로 돌리려면 편집기에서 setupDailyTrigger 를 한 번 실행하세요.
 * ════════════════════════════════════════════════════════════ */

/** 매일 저녁 6시에 알림이 나가도록 트리거를 만듭니다. (편집기에서 한 번만 실행) */
function setupDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'dailyNotify' || f === 'counselTick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyNotify').timeBased().atHour(18).everyDays(1).create();
  ScriptApp.newTrigger('counselTick').timeBased().everyMinutes(5).create();
  Logger.log('매일 저녁 6시대에 dailyNotify, 5분마다 counselTick 이 돕니다.');
}

/** 트리거가 부르는 함수 */
function dailyNotify() {
  var r = notifyTomorrow();
  Logger.log(JSON.stringify(r));
}

/** 내일 치 알림을 만들어 보냅니다. { ok, msg } 를 돌려줍니다. */
function notifyTomorrow() {
  try {
    var props = PropertiesService.getScriptProperties();
    var token = fsToken_();
    var active = fsDoc_(token, 'config/active');
    if (!active) return { ok: false, error: 'Firestore 에서 config/active 를 읽지 못했습니다.' };
    var classId = active.classId;

    // 채팅방 주소는 학급마다 다릅니다. 선생님이 홈페이지에서 넣은 값을 먼저 봅니다.
    var cfg = fsDoc_(token, 'classes/' + classId + '/settings/chat') || {};
    var hookClass = chatHook_(cfg.classHook || props.getProperty('CHAT_WEBHOOK'));
    var hookTeach = chatHook_(cfg.teacherHook || props.getProperty('CHAT_WEBHOOK_TEACHER'));
    if (!hookClass && !hookTeach)
      return { ok: false, error: '채팅방 주소가 없습니다. 학급 일정 페이지의 [⚙ 알림 설정] 에서 넣어주세요.' };
    var day = tomorrowStr_();
    var sent = [];

    // ── 내일 일정 ──
    var sched = fsList_(token, 'classes/' + classId + '/schedule').filter(function (it) {
      var last = it.endDate || it.date;
      return it.notify !== false && it.date <= day && day <= last;
    });
    if (sched.length && hookClass) {
      var lines = sched.map(function (it) {
        var head = '• *' + it.title + '*  [' + (it.kind || '일정') + ']';
        if (it.time) head += ' ' + it.time;
        if (it.place) head += ' · ' + it.place;
        if (it.subject) head += ' · ' + it.subject;
        if (it.detail) head += '\n   ' + String(it.detail).split('\n').join('\n   ');
        return head;
      });
      postChat_(hookClass, '📅 *내일(' + krDate_(day) + ') 일정*\n' + lines.join('\n'));
      sent.push('일정 ' + sched.length + '건');
    }

    // ── 내일 상담 ──
    var slots = fsList_(token, 'classes/' + classId + '/counselSlots').filter(function (s) {
      return s.date === day && s.taken;
    });
    if (slots.length) {
      var times = slots.map(function (s) { return s.time; }).sort();
      if (hookClass) {
        postChat_(hookClass,
          '💬 *내일(' + krDate_(day) + ') 상담이 있습니다*\n• 시간: ' + times.join(', ') +
          '\n신청한 사람은 시간을 잊지 마세요. (취소는 상담 페이지에서)');
      }
      if (hookTeach) {
        var resv = fsList_(token, 'classes/' + classId + '/counselResv').filter(function (r) { return r.date === day; });
        var byTime = {};
        resv.forEach(function (r) { byTime[r.time] = (r.number ? r.number + '번 ' : '') + (r.name || ''); });
        postChat_(hookTeach, '💬 *내일(' + krDate_(day) + ') 상담 명단*\n' +
          times.map(function (t) { return '• ' + t + '  ' + (byTime[t] || '(이름 없음)'); }).join('\n'));
      }
      sent.push('상담 ' + slots.length + '건');
    }

    return sent.length
      ? { ok: true, msg: '내일(' + krDate_(day) + ') ' + sent.join(' · ') + ' 을 보냈습니다.' }
      : { ok: true, msg: '내일(' + krDate_(day) + ') 은 보낼 일정도 상담도 없습니다.' };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/* ── Google Chat ─────────────────────────────────────────── */
/** Chat 웹훅 주소가 맞는지 봅니다. 엉뚱한 주소로 내용이 새 나가지 않게 하는 빗장입니다. */
function chatHook_(v) {
  v = String(v || '').trim();
  return v.indexOf('https://chat.googleapis.com/') === 0 ? v : '';
}

function postChat_(webhook, text) {
  var res = UrlFetchApp.fetch(webhook, {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({ text: text }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Chat 발송 실패: ' + res.getContentText());
}

/* ── Firestore REST (서비스 계정) ────────────────────────── */
function fsToken_() {
  var raw = PropertiesService.getScriptProperties().getProperty('SA_JSON');
  if (!raw) throw new Error('스크립트 속성에 SA_JSON (서비스 계정 키) 이 없습니다.');
  var sa = JSON.parse(raw);
  var now = Math.floor(Date.now() / 1000);
  var b64 = function (o) { return Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, ''); };
  var unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600, iat: now
  });
  var sig = Utilities.base64EncodeWebSafe(
    Utilities.computeRsaSha256Signature(unsigned, sa.private_key)).replace(/=+$/, '');
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + sig },
    muteHttpExceptions: true
  });
  var body = JSON.parse(res.getContentText());
  if (!body.access_token) throw new Error('서비스 계정 인증 실패: ' + res.getContentText());
  return body.access_token;
}

function fsUrl_(path) {
  var pid = PropertiesService.getScriptProperties().getProperty('FIREBASE_PROJECT');
  if (!pid) throw new Error('스크립트 속성에 FIREBASE_PROJECT 가 없습니다.');
  return 'https://firestore.googleapis.com/v1/projects/' + pid + '/databases/(default)/documents/' + path;
}

function fsFetch_(token, url) {
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Firestore 읽기 실패: ' + res.getContentText());
  return JSON.parse(res.getContentText());
}

/** 문서 하나를 읽어 평범한 객체로 돌려줍니다. 없으면 null. */
function fsDoc_(token, path) {
  try { return fsPlain_(fsFetch_(token, fsUrl_(path)).fields); }
  catch (e) { return null; }
}

/** 컬렉션 하나를 통째로 읽습니다. (학급 자료는 많아야 수백 건이라 넉넉합니다) */
function fsList_(token, path) {
  var out = [], pageToken = '';
  do {
    var url = fsUrl_(path) + '?pageSize=300' + (pageToken ? '&pageToken=' + pageToken : '');
    var body = fsFetch_(token, url);
    (body.documents || []).forEach(function (d) {
      var o = fsPlain_(d.fields);
      o.id = d.name.split('/').pop();
      out.push(o);
    });
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return out;
}

/** Firestore REST 의 값 표현을 보통 값으로 바꿉니다. */
function fsPlain_(fields) {
  var o = {};
  Object.keys(fields || {}).forEach(function (k) { o[k] = fsVal_(fields[k]); });
  return o;
}
function fsVal_(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return fsPlain_(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal_);
  return null;
}

/* ── 날짜 ────────────────────────────────────────────────── */
function tomorrowStr_() {
  var tz = Session.getScriptTimeZone() || 'Asia/Seoul';
  var d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
}
function krDate_(ds) {
  var p = ds.split('-');
  var dow = ['일', '월', '화', '수', '목', '금', '토'][new Date(p[0], p[1] - 1, p[2]).getDay()];
  return Number(p[1]) + '월 ' + Number(p[2]) + '일 (' + dow + ')';
}


/* ════════════════════════════════════════════════════════════
 * 상담 알림 — 오늘 상담을 아침 7시 30분과 5분 전에 알립니다.
 *
 *   · 선생님  : 오늘 예약 전체를 아침에 한 번, 그리고 상담마다 5분 전에
 *               교사 전용 채팅방으로 (홈페이지 [⚙ 알림 설정] 에서 넣은 주소)
 *   · 학생    : 학생 상담인 경우에만, 본인에게 1:1 개인 쪽지로 같은 두 번
 *   · 학부모  : 따로 가는 알림이 없습니다. (학생이 집에 전합니다)
 *
 * 5분마다 도는 트리거 하나로 둘 다 처리합니다. 보낸 내역은 스크립트 속성에
 * 하루치만 적어 두어 같은 알림이 두 번 가지 않게 합니다.
 * ════════════════════════════════════════════════════════════ */

var COUNSEL_KEY = 'COUNSEL_TODAY';

/** 5분마다 도는 함수 (setupDailyTrigger 가 만들어 둡니다) */
function counselTick() {
  try {
    var tz = Session.getScriptTimeZone() || 'Asia/Seoul';
    var now = new Date();
    var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
    var nowMin = Number(Utilities.formatDate(now, tz, 'H')) * 60 +
                 Number(Utilities.formatDate(now, tz, 'm'));
    if (nowMin < 7 * 60 || nowMin > 21 * 60) return;   // 밤에는 쉽니다

    var st = counselState_(today, nowMin);
    if (!st) return;

    // (1) 아침 7시 30분 — 오늘 상담 한눈에
    if (!st.morning && nowMin >= 7 * 60 + 30) {
      st.morning = true;
      saveCounsel_(st);
      if (st.list.length) {
        teacherMsg_(st, '💬 *오늘(' + krDate_(today) + ') 상담 ' + st.list.length + '건*\n' +
          st.list.map(function (r) { return '• ' + r.time + '  ' + personOf_(r); }).join('\n'));
        st.list.forEach(function (r) {
          if (r.who === 'parent') return;
          r.people.forEach(function (x) {
            if (!x.email) return;
            dmChat_(x.email, '💬 오늘 ' + r.time + ' 에 선생님과 상담이 있습니다. 시간 맞춰 와 주세요.');
          });
        });
      }
    }

    // (2) 상담 5분 전
    st.list.forEach(function (r) {
      if (st.sent.indexOf(r.time) >= 0) return;
      var left = hmToMin_(r.time) - nowMin;
      if (left < 0 || left > 6) return;
      st.sent.push(r.time);
      saveCounsel_(st);
      var when = left <= 1 ? '잠시 뒤' : left + '분 뒤';
      teacherMsg_(st, '⏰ *' + when + ' ' + r.time + ' 상담* — ' + personOf_(r));
      if (r.who !== 'parent') r.people.forEach(function (x) {
        if (x.email) dmChat_(x.email, '⏰ ' + when + ' ' + r.time + ' 에 상담입니다. 이제 선생님께 가 주세요.');
      });
    });
  } catch (err) {
    Logger.log('counselTick 실패: ' + err);
  }
}

/** 홈페이지의 [📢 오늘 상담 알림 보기] 가 부릅니다. 학생에게는 보내지 않습니다. */
function counselTest() {
  var tz = Session.getScriptTimeZone() || 'Asia/Seoul';
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var st;
  try { st = buildCounsel_(today); }
  catch (err) { return { ok: false, error: String(err && err.message || err) }; }
  if (!st.hooks.teach)
    return { ok: false, error: '교사 전용 채팅방 주소가 없습니다. [학급 일정 > ⚙ 알림 설정] 에서 넣어주세요.' };
  if (!st.list.length)
    return { ok: true, msg: '오늘(' + krDate_(today) + ') 은 예약된 상담이 없습니다. 주소는 제대로 설정되어 있습니다.' };

  teacherMsg_(st, '💬 *[시험 삼아 보냄] 오늘(' + krDate_(today) + ') 상담 ' + st.list.length + '건*\n' +
    st.list.map(function (r) { return '• ' + r.time + '  ' + personOf_(r); }).join('\n'));
  var dm = 0;
  st.list.forEach(function (r) {
    if (r.who === 'parent') return;
    r.people.forEach(function (x) { if (x.email) dm++; });
  });
  return { ok: true, msg: '교사 채팅방으로 오늘 상담 ' + st.list.length + '건을 보냈습니다. ' +
    '실제 알림 때는 이 가운데 학생 ' + dm + '명에게 개인 쪽지도 함께 갑니다.' };
}

/** 오늘 자료를 들고 옵니다. 30분 지났으면 Firestore 에서 다시 읽습니다. */
function counselState_(today, nowMin) {
  var props = PropertiesService.getScriptProperties();
  var st = null;
  try { st = JSON.parse(props.getProperty(COUNSEL_KEY) || 'null'); } catch (e) { st = null; }
  if (st && st.date === today && (nowMin - st.at) < 30) return st;

  var fresh = null;
  try { fresh = buildCounsel_(today); }
  catch (err) { Logger.log('상담 자료를 읽지 못했습니다: ' + err); }
  if (!fresh) return (st && st.date === today) ? st : null;   // 읽기 실패 — 있던 자료로 버팁니다
  if (st && st.date === today) { fresh.morning = st.morning; fresh.sent = st.sent; }
  fresh.at = nowMin;
  saveCounsel_(fresh);
  return fresh;
}

function saveCounsel_(st) {
  PropertiesService.getScriptProperties().setProperty(COUNSEL_KEY, JSON.stringify(st));
}

/** Firestore 에서 오늘 예약을 읽어 알림에 필요한 만큼만 추립니다. */
function buildCounsel_(today) {
  var token = fsToken_();
  var active = fsDoc_(token, 'config/active');
  if (!active || !active.classId)
    throw new Error('Firestore 의 config/active 를 읽지 못했습니다. ' +
      'FIREBASE_PROJECT 가 맞는지, 서비스 계정이 이 프로젝트의 것인지 보세요.');
  var classId = active.classId;

  var props = PropertiesService.getScriptProperties();
  var cfg = fsDoc_(token, 'classes/' + classId + '/settings/chat') || {};
  var hooks = {
    cls:   chatHook_(cfg.classHook   || props.getProperty('CHAT_WEBHOOK')),
    teach: chatHook_(cfg.teacherHook || props.getProperty('CHAT_WEBHOOK_TEACHER'))
  };

  var mail = {};
  fsList_(token, 'classes/' + classId + '/students').forEach(function (p) { mail[p.id] = p.email || ''; });

  var list = fsList_(token, 'classes/' + classId + '/counselResv')
    .filter(function (r) { return r.date === today && r.time; })
    .map(function (r) {
      // 여러 명이 함께 오는 상담은 people 에 들어 있습니다. 한 명만 적던 예전 형식도 읽습니다.
      var ps = (r.people && r.people.length) ? r.people
             : [{ sid: r.studentId, number: r.number, name: r.name }];
      return {
        time: r.time,
        who: r.who === 'parent' ? 'parent' : 'student',   // 예전 예약은 학생 상담으로 봅니다
        people: ps.map(function (x) {
          return { number: x.number || '', name: x.name || '', email: mail[x.sid] || '' };
        })
      };
    })
    .sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });

  return { date: today, at: 0, morning: false, sent: [], hooks: hooks, list: list };
}

/** 선생님께. 이름이 들어가므로 교사 전용 채팅방에만 보냅니다. */
function teacherMsg_(st, text) {
  if (st.hooks && st.hooks.teach) { postChat_(st.hooks.teach, text); return true; }
  Logger.log('교사 전용 채팅방 주소가 없어 보내지 못했습니다: ' + text);
  return false;
}

/** 학생에게 1:1 개인 쪽지. 편집기 [서비스 +] → Google Chat API 가 필요합니다. */
function dmChat_(email, text) {
  if (typeof Chat === 'undefined') {
    Logger.log('Chat API 가 꺼져 있어 개인 쪽지를 보내지 못했습니다. [서비스 +] → Google Chat API');
    return false;
  }
  try {
    var space = Chat.Spaces.setup({
      space: { spaceType: 'DIRECT_MESSAGE' },
      memberships: [{ member: { name: 'users/' + email, type: 'HUMAN' } }]
    });
    Chat.Spaces.Messages.create({ text: text }, space.name);
    return true;
  } catch (err) {
    Logger.log(email + ' 에게 쪽지를 보내지 못했습니다: ' + err);
    return false;
  }
}

function personOf_(r) {
  var names = (r.people || []).map(function (x) {
    return (x.number ? x.number + '번 ' : '') + (x.name || '이름 없음');
  }).join(', ');
  return (names || '이름 없음') + ' (' + (r.who === 'parent' ? '학부모' : '학생') + ')';
}
function hmToMin_(t) {
  var p = String(t).split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}
