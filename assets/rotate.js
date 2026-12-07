// 지난 기록과 겹치지 않게 사람을 나누는 공용 코드입니다.
// 청소 구역 배정과 자리 배치가 함께 씁니다.
//
// 번호순으로 한 칸씩 미는 방식은 "구역은 바뀌지만 같은 사람끼리 계속 같은 조"가 됩니다.
// 그래서 여기서는 지난 몇 달 기록을 보고
//   ① 전에 맡았던 구역(앉았던 자리)
//   ② 전에 같은 조였던 짝
// 둘 다 피하도록 여러 번 섞어 보고 가장 덜 겹치는 것을 고릅니다.

// 바로 지난 달이 가장 무겁고, 오래될수록 가볍게 봅니다.
const WEIGHTS = [8, 5, 3, 2, 1, 1];
export const histWeight = k => WEIGHTS[k] ?? 1;
export const MAX_MONTHS = WEIGHTS.length;

// 두 사람 묶음을 늘 같은 이름으로 적기 위한 열쇠입니다.
export const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

export function shuffle(arr){
  const a = [...arr];
  for(let i = a.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 겹침이 가장 적은 배정을 찾습니다.
 *
 * slots     배정할 칸 목록. 순서대로 사람이 들어갑니다. (청소는 구역 id 가 필요 인원만큼 반복)
 * people    학생 목록
 * groupOf   칸 → 같은 조로 볼 묶음 이름. (청소는 구역, 자리는 '분단-줄' = 짝꿍)
 * slotCost  (사람, 칸) → 그 칸에 가는 것이 얼마나 겹치는지
 * pairCost  (사람A, 사람B) → 둘이 같은 조가 되는 것이 얼마나 겹치는지
 * reuse     칸이 사람보다 많을 때 true 면 몇 사람이 두 칸을 맡고, false 면 칸을 비웁니다.
 * tries     처음에 무작위로 섞어 보는 횟수
 *
 * 반환 { pick, cost } — pick[i] 가 slots[i] 를 맡을 사람 (없으면 undefined)
 */
export function arrange({ slots, people, groupOf, slotCost, pairCost, reuse = false, tries = 200 }){
  const m = slots.length, n = people.length;
  if(!m || !n) return { pick: [], cost: 0 };

  // 칸이 더 많으면 빈칸(또는 한 번 더 맡을 사람)으로 길이를 맞춥니다.
  // 이렇게 해 두면 자리를 맞바꿀 때 사람이 목록 밖으로 밀려나지 않습니다.
  const pool = [...people];
  if(m > n) for(let i = n; i < m; i++) pool.push(reuse ? people[i % n] : null);

  const len = pool.length;            // max(m, n)
  const SAME = 1000;                  // 한 조에 같은 사람이 두 번 들어가는 것은 막습니다

  // 같은 조가 되는 칸끼리 묶어 둡니다. 혼자인 묶음은 짝 점수가 없으니 뺍니다.
  const groups = {};
  if(groupOf) for(let i = 0; i < m; i++){
    const g = groupOf(slots[i]);
    if(g == null) continue;
    (groups[g] ||= []).push(i);
  }
  const glist = Object.values(groups).filter(ix => ix.length > 1);

  const costOf = pick => {
    let c = 0;
    for(let i = 0; i < m; i++){ const p = pick[i]; if(p) c += slotCost(p, slots[i]); }
    for(const ix of glist)
      for(let a = 0; a < ix.length; a++){
        const pa = pick[ix[a]];
        if(!pa) continue;
        for(let b = a + 1; b < ix.length; b++){
          const pb = pick[ix[b]];
          if(!pb) continue;
          c += (pa === pb) ? SAME : (pairCost ? pairCost(pa, pb) : 0);
        }
      }
    return c;
  };

  // 무작위로 섞어 고른 뒤 다듬는 일을 여러 판 되풀이하고, 그중 가장 나은 것을 씁니다.
  // (한 판만 하면 '더 바꿀 데가 없지만 사실은 더 나은 답이 있는' 곳에 걸리기 쉽습니다)
  const rounds = 6, perRound = Math.max(1, Math.ceil(tries / rounds));
  let best = null, bestC = Infinity;

  for(let r = 0; r < rounds && bestC > 0; r++){
    // ① 여러 번 섞어 보고 가장 나은 것에서 시작합니다.
    let cur = shuffle(pool), curC = costOf(cur);
    for(let t = 1; t < perRound && curC > 0; t++){
      const p2 = shuffle(pool), c2 = costOf(p2);
      if(c2 < curC){ cur = p2; curC = c2; }
    }
    // ② 두 사람씩 자리를 바꿔 보며 더 나아지지 않을 때까지 다듬습니다.
    for(let sweep = 0; sweep < 30 && curC > 0; sweep++){
      let moved = false;
      for(let i = 0; i < len - 1; i++)
        for(let j = i + 1; j < len; j++){
          if(i >= m && j >= m) continue;      // 둘 다 배정 밖이면 바꿔도 같습니다
          if(cur[i] === cur[j]) continue;
          const t2 = [...cur];
          [t2[i], t2[j]] = [t2[j], t2[i]];
          const c = costOf(t2);
          if(c < curC){ cur = t2; curC = c; moved = true; }
        }
      if(!moved) break;
    }
    if(curC < bestC){ best = cur; bestC = curC; }
  }

  return { pick: best, cost: bestC };
}
