/**
 * 떠난 사람 (v1.69.0) — VN 무대에서 누가 언제 내려가나. 그림을 모르는 규칙뿐이다(무대는 vn.js).
 *
 * 전에는 한번 선 사람이 다른 사람에게 자리를 빼앗길 때까지 서 있었다. 생산실에서 인사만 하고 헤어진 사람이 놀이공원까지 따라왔다(유저 실기 2026-12-27).
 * 모델에게는 아무것도 안 시킨다 — 글은 다 와 있으니 뒤를 미리 보면 안다:
 *   · 장면이 바뀌는 자리(구분선 · 장소 이동 · 무대 지시)에서, 다음 장면에 그림도 이름도 안 나오는 사람은 내려간다. 같이 간 사람은 나오니까 남는다.
 *   · 장면이 그대로여도 다른 사람의 그림만 GAP장 넘게 이어지는 동안 그림도 이름도 없으면, 그 AFTER번째 그림에서 비킨다 — 같은 방이지만 이야기가 옮겨 갔다.
 * '이름'은 서술에 나온 것만 친다. 대사로 남의 이야기를 하는 것은 그 자리에 있는 것이 아니다.
 * 숫자는 유저의 채팅 열세 개 · 글 33개에 대 보고 골랐다: 셋이면 듣고만 있던 사람이 들락거리고(17번), 다섯이면 비킬 사람이 남는다.
 */
const GAP = 4, AFTER = 2;

/** 혼자 있는 줄이 장면 구분선인가 — *** · --- · ◇ ◇ ◇ · ※ · <hr> */
const TURN_RE = /^\s*(?:(?:[-*_=~─━—·•○●☆★#]\s*){3,}|(?:[◇◆※⁂❖✦✧☆★]\s*)+|<hr\b[^<>]*>)\s*$/i;

/** 줄에서 서술만 — 대사(따옴표 안)와 태그를 뺀다. 닫는 따옴표를 빠뜨린 대사는 줄 끝까지 대사다 */
const narration = (line) => String(line).replace(/<[^<>]*>/g, ' ').replace(/“[^”]*(?:”|$)|"[^"]*(?:"|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)/g, ' ');

/**
 * events = 글에 나온 순서의 일들: { k:'img', who } 그림 · { k:'say', of:[who…] } 서술 한 줄(이름이 나온 사람들) · { k:'turn' } 장면이 바뀌는 자리.
 * max = 무대에 서는 사람 수, here = 글이 시작할 때 서 있던 사람들, live = 아직 쓰는 중인 글(끝 장면은 그림이 나올 때까지 아무도 안 내린다).
 * 반환: Map(일 번호 → 그때 내려가는 사람들)
 */
function exitPlan(events, { max = 2, here = [], live = false } = {}) {
  const out = new Map(), on = [...here];   // 서 있는 사람 — 뒤가 요즘 말한 사람
  const acts = (e, w) => (e.k === 'img' ? e.who === w : e.k === 'say' && e.of.includes(w));
  const pics = (a, b) => events.slice(a, b).filter((e) => e.k === 'img').length;
  const go = (i, w) => { on.splice(on.indexOf(w), 1); out.set(i, [...(out.get(i) || []), w]); };
  events.forEach((e, i) => {
    if (e.k === 'turn') {
      const at = events.findIndex((x, j) => j > i && x.k === 'turn'), next = events.slice(i + 1, at < 0 ? events.length : at);
      if (!next.length || (live && at < 0 && !next.some((x) => x.k === 'img'))) return;
      for (const w of [...on]) if (!next.some((x) => acts(x, w))) go(i, w);
    } else if (e.k === 'img') {
      const at = on.indexOf(e.who);
      if (at >= 0) on.splice(at, 1); else if (on.length >= max) on.shift();   // 자리가 없으면 가장 오래 조용한 사람과 바뀐다 (stageLayers와 같다)
      on.push(e.who);
      for (const w of on.slice(0, -1)) {
        let a = i, b = i + 1;
        while (a > 0 && !acts(events[a - 1], w)) a--;
        while (b < events.length && !acts(events[b], w)) b++;
        if (pics(a, b) >= GAP && pics(a, i + 1) >= AFTER) go(i, w);
      }
    }
  });
  return out;
}

module.exports = { exitPlan, narration, TURN_RE, GAP, AFTER };
