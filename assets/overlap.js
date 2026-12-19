// 다른 학생의 글과 같은 구절 찾기 — 생기부 초안 점검용 공용 코드입니다.
//
// 글에서 띄어쓰기와 문장부호를 뺀 글자를 SAME_LEN 개씩 끊어(창) 학생별 색인을 만들고,
// 이 학생의 글에서 다른 학생 글과 같은 창이 줄지어 이어진 구간을 '같은 구절' 로 봅니다.
// 온라인 학습지 시스템의 세특 점검(setukOverlap)과 같은 방식입니다. 거기서는 띄어쓰기를 하나로
// 줄인 20자를 보는데, 여기서는 "수업 시간에" 와 "수업시간에" 처럼 띄어쓰기만 다른 같은 말을
// 놓치지 않으려고 공백을 아예 빼고 16자를 봅니다 (공백 포함 20자쯤 = 공백 뺀 16자쯤).
//
// 색인과 글은 모두 { id, text } 로 다룹니다. id 는 학생 id 입니다.

export const SAME_LEN = 16;

// 띄어쓰기 · 줄바꿈 · 문장부호 · 기호는 견줄 때 무시합니다.
const IGNORED = /[\s\p{P}\p{S}]/u;

/** 견줄 글자만 남기고, 남은 글자가 원문 몇 번째였는지(at)도 함께 돌려줍니다. */
function squash(text){
  const s = String(text ?? '');
  let flat = '';
  const at = [];
  for(let i = 0; i < s.length; i++){
    if(IGNORED.test(s[i])) continue;
    flat += s[i];
    at.push(i);
  }
  return { s, flat, at };
}

/** entries: [{ id, text }] → Map(창 → 그 창이 들어 있는 학생 id 들) */
export function buildIndex(entries){
  const L = SAME_LEN, index = new Map();
  for(const { id, text } of entries || []){
    const { flat } = squash(text);
    for(let i = 0; i + L <= flat.length; i++){
      const key = flat.slice(i, i + L);
      let who = index.get(key);
      if(!who) index.set(key, who = new Set());
      who.add(id);
    }
  }
  return index;
}

/** 이 글에서 다른 학생(selfId 는 뺌) 글과 같은 구간 — 글 순서대로.
 *  i · j 는 구간을 이루는 창의 첫 번호와 끝 번호(끝은 포함 안 함)로, 묶어 보는 쪽(groupSame)이 씁니다. */
function spansOf(text, index, selfId){
  const L = SAME_LEN, { s, flat, at } = squash(text), spans = [];
  if(!index || !index.size) return { flat, spans };
  const sharers = i => {
    const who = index.get(flat.slice(i, i + L));
    let out = null;
    if(who) for(const k of who) if(k !== selfId) (out ||= []).push(k);
    return out;
  };
  let i = 0;
  while(i + L <= flat.length){
    let w = sharers(i);
    if(!w){ i++; continue; }
    const ids = new Set(w);
    let j = i + 1;
    for(; j + L <= flat.length && (w = sharers(j)); j++) w.forEach(k => ids.add(k));
    // 창 i … j-1 이 모두 같았으므로 글자는 flat[i, j-1+L) 까지입니다.
    const from = at[i], to = at[j - 2 + L] + 1;
    spans.push({ i, j, from, to, len: j - 1 + L - i, text: s.slice(from, to), ids: [...ids] });
    i = j;
  }
  return { flat, spans };
}

/** 이 글이 다른 학생 글과 같은 구절 — [{ from, to, text, len, ids }]
 *  from·to 는 원문 글자 번호(text.slice(from, to)), len 은 띄어쓰기 뺀 글자 수, ids 는 같은 구절을 가진 다른 학생들.
 *  여러 명이 같이 쓴 것, 긴 것부터 돌려줍니다. */
export function findSame(text, index, selfId){
  return spansOf(text, index, selfId).spans
    .map(({ from, to, text, len, ids }) => ({ from, to, text, len, ids }))
    .sort((a, b) => b.ids.length - a.ids.length || b.len - a.len);
}

/** 전체 글을 서로 견줘 '같은 구절' 별로 묶습니다 — [{ text, len, ids }], 여러 명이 쓴 것부터.
 *  한 구절을 어떤 학생은 더 길게 써도 하나로 묶고, text 는 그중 가장 긴 글을 보여 줍니다. */
export function groupSame(entries){
  const L = SAME_LEN, index = buildIndex(entries);
  const nodes = [], parent = [], first = new Map();
  const root = x => { while(parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  for(const { id, text } of entries || []){
    const { flat, spans } = spansOf(text, index, id);
    for(const sp of spans){
      const n = nodes.length;
      nodes.push({ id, text:sp.text, len:sp.len });
      parent.push(n);
      // 같은 창을 가진 구간끼리는 같은 구절입니다.
      for(let k = sp.i; k < sp.j; k++){
        const key = flat.slice(k, k + L);
        if(first.has(key)) parent[root(n)] = root(first.get(key));
        else first.set(key, n);
      }
    }
  }
  const groups = new Map();
  nodes.forEach((nd, n) => {
    const r = root(n);
    let g = groups.get(r);
    if(!g) groups.set(r, g = { text:nd.text, len:nd.len, ids:new Set() });
    g.ids.add(nd.id);
    if(nd.len > g.len){ g.text = nd.text; g.len = nd.len; }
  });
  return [...groups.values()]
    .map(g => ({ text:g.text, len:g.len, ids:[...g.ids] }))
    .sort((a, b) => b.ids.length - a.ids.length || b.len - a.len);
}
