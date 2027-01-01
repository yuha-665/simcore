'use strict';
// 🔓 차례로 열리는 앱 — 새로 시작한 판의 태블릿에는 꼭 쓰는 아홉 개만 있고, 때가 되거나 갖추면 하나씩 열린다(유저 2026-12-30). schema.js가 부른다. 숫자는 numbers.js의 unlock
//   · 숨기는 것은 홈의 앱뿐이다 — 무엇이 어떻게 열리는지는 [게임 방법] 맨 위 판에 늘 다 적혀 있다(「못 하는 것은 숨기지 말고 까닭을 적는다」).
//   · 하던 판은 seq_on이 꺼진 채라 전부 열려 있다. 새 판은 첫 응답 뒤(start.js의 begin)에 켜지고, 그 전(prep)에도 닫힌 채 보인다.
//   · 앱만 닫지 않는다 — 그 앱을 가리키는 홈의 할 일도 같이 닫는다(gate). 방송은 live.js가 ready(un_cast)를 받아 홍보 담당과 스스로 켜는 방송까지 닫는다.
//   · seen_<앱> = 어젯밤 잠들 때 이미 열려 있었다. 오늘 새로 열린 앱은 하루 동안 🆕가 붙는다(new_<앱>).
//   · 앱을 여기에 더하려면 APPS에 한 줄 — 탭의 이름과 그림이 다르면 gate가 멈춘다.
const T = require('./numbers'), { byHard } = require('./level');
const Q = JSON.stringify, U = T.unlock, RANK = T.fame.names[U.town];
const WD = ['일', '월', '화', '수', '목', '금', '토'], dayOf = (n) => `4월 ${1 + n}일 ${WD[n % 7]}요일 아침`;   // 시작은 늘 4월 1일 일요일(start.js)
const KIT = { name: '방송 세트', icon: '🎥', it: 'it_kit', way: 'way_kit', keep: 1 };

// [탭 id, 그림, 이름, 여는 때] — at: 시작한 뒤 며칠째 아침 · when: 식 · how: 판에 적는 글
const APPS = [
  { id: 'pair', icon: '🤝', label: '같이 일하기', at: U.first }, { id: 'bonds', icon: '💞', label: '인연', at: U.first },
  { id: 'paper', icon: '📰', label: '신문', at: U.first }, { id: 'medals', icon: '🏅', label: '업적', at: U.first },
  { id: 'trip', icon: '🚶', label: '나들이', at: U.out }, { id: 'map', icon: '🗺️', label: '지도', at: U.out },
  { id: 'works', icon: '🔧', label: '시설', at: U.market }, { id: 'tank', icon: '🧬', label: '배양조', at: U.market },
  { id: 'sky', icon: '🌤️', label: '일기예보', at: U.market }, { id: 'cal', icon: '🗓️', label: '달력', at: U.market },
  { id: 'skill', icon: '🎖️', label: '숙련도', how: '누군가의 숙련도가 처음 오르면' },
  { id: 'cast', icon: '📡', label: '방송', when: `${KIT.it} > 0`, how: `[상점]에서 ${KIT.name}를 들이면` },
  { id: 'craft', icon: '🧀', label: '가공실', when: 'upg_craft >= 1', how: '[시설]에서 가공실을 지으면' },
  { id: 'play', icon: '🕹️', label: '휴게실', when: `game_list != "" and elapsed >= ${U.market}`, how: '[상점]에서 휴게실 오락용품을 하나 들이면 — [시설] 안의 탭' },
  { id: 'town', icon: '🏘️', label: '밀브룩', when: `rank >= ${U.town} or town_sum > 0`, how: `정제소 등급이 「${RANK}」에 올라 밀브룩의 투자 제안이 오면` },
  { id: 'letters', icon: '💌', label: '편지함', when: 'my_seen > 0', how: '내 생일에 식구들의 손편지를 받으면' },
  { id: 'vow', icon: '💍', label: '서약', when: 'vow_cand + vow_n > 0', how: '누군가와 상애가 되면 — [인연] 안의 탭' },
];
// 판에만 적는 것 — 여닫는 일은 제 모듈이 한다
const LATER = [{ id: 'planet', icon: '🪐', label: '행성', open: 'pl_on', how: '빚을 다 갚고 두 주쯤 뒤' }];

/** @param h { people, int, Q1, PROMO(홍보 담당의 이름), skilled(누군가의 숙련도가 처음 오름 — 식) } */
function buildUnlock({ people, int, Q1, PROMO, skilled }) {
  const cond = (a) => (a.at !== undefined ? `elapsed >= ${a.at}` : a.id === 'skill' ? skilled : a.when), how = (a) => (a.at !== undefined ? dayOf(a.at) : a.how);
  const un = (a) => `un_${a.id}`, fresh = (a) => `new_${a.id}`;
  const names = (list) => list.map((a) => a.label).join(' · '), at = (n) => APPS.filter((a) => a.at === n);
  // 앞에 누가 있으면 가운뎃점을 찍고 잇는다
  const join = (list, f) => list.map((a, i) => `(${f(a)} ? ${i ? `(${list.slice(0, i).map(f).join(' or ')} ? " · " : "") + ` : ''}${Q(a.label)} : "")`).join(' + ');
  const idle = (p) => `(${p.id}_in and ${p.id}_work == ${Q(PROMO)})`;
  const row = (a, open, isNew) => `<div class="sct-tr" style="--c:minmax(0,1fr) minmax(0,2.2fr)"><b class="{${open} ? "sct-c-ok" : "sct-c-dim"}">${a.icon} ${a.label}</b><span class="{${open} ? "sct-c-ok" : "sct-c-dim"}">{${open} ? ${isNew ? `(${isNew} ? "🆕 오늘 열렸다" : "✓ 열렸다")` : '"✓ 열렸다"'} : ${Q(`🔒 ${how(a)}`)}}</span></div>`;
  return {
    ready: 'un_cast',   // live.js가 받는다 — 방송 세트가 있음(하던 판은 늘 참)
    vars: [
      { id: 'seq_on', label: '앱을 차례로 연다', type: 'bool', init: false, ...Q1 },
      ...APPS.map((a) => ({ id: `seen_${a.id}`, label: `${a.label} 앱을 봤다`, type: 'bool', init: false, ...Q1 })),
      int(KIT.it, KIT.name, 0, 0, KIT.keep, Q1), int(KIT.way, `${KIT.name}(오는 중)`, 0, 0, KIT.keep, Q1),
    ],
    derived: [
      { id: 'seq', label: '앱이 차례로 열리는 판', expr: 'seq_on or prep' },
      ...APPS.flatMap((a) => [{ id: un(a), label: `${a.label} 앱이 열림`, expr: `not seq or (${cond(a)})` }, { id: fresh(a), label: `${a.label} 앱이 오늘 열림`, expr: `seq and ${un(a)} and not seen_${a.id}` }]),
      { id: 'apps_new', label: '오늘 열린 앱', expr: join(APPS, fresh) },
      { id: 'apps_open', label: '열린 앱 수', expr: [...APPS.map((a) => `(${un(a)} ? 1 : 0)`), ...LATER.map((a) => `(${a.open} ? 1 : 0)`)].join(' + ') },
      { id: 'promo_idle', label: '방송 세트 없이 홍보를 맡은 사람', expr: `un_cast ? "" : ${join(people.map((p) => ({ label: p.name, p })), (x) => idle(x.p))}` },
    ],
    // 하루 마감의 맨 앞 — 오늘 밤에 열리는 것(택배 · 등급)은 내일 하루 동안 🆕다
    NIGHT: APPS.map((a) => ({ set: `seen_${a.id}`, expr: un(a) })),
    begin: [{ set: 'seq_on', expr: 'true' }],
    // 🎥 방송 세트 — 택배로 온다(shop.js의 COMING). 값은 시설처럼 난이도를 탄다
    shelf: KIT,
    item: {
      var: KIT.way, label: KIT.name, icon: KIT.icon, group: '🎥 장비 — 한 번 들이면 계속 쓴다', cost: byHard((h) => T.priced(U.kit, h.cost)), max: KIT.keep, button: '사기',
      requires: `seq and ${KIT.it} + ${KIT.way} < ${KIT.keep}`, requiresLabel: '이미 갖췄다',
      note: `카메라 · 마이크 · 조명. 들이면 [방송] 앱이 열린다 — 저녁 방송과 홍보 담당{${KIT.way} > 0 ? " · " + way_when + " 도착" : ""}`,
    },
    events: [
      { id: 'kit_come', when: `seq_on and ${KIT.it} > 0`, once: true, effects: [], notify: `통신판매로 시킨 ${KIT.name}(카메라 · 마이크 · 조명)가 아침 택배로 왔다 — 휴게실 한쪽에 차려 두면 오늘 저녁부터 정제소 방송을 켤 수 있다. 상자를 여는 식구의 반응을 짧게 보여 줘라.` },
      { id: 'town_offer', when: `seq_on and rank >= ${U.town}`, once: true, effects: [], notify: '밀브룩 이장이 협동조합을 거쳐 투자 제안서를 보내왔다 — 정제소가 이름이 나자 마을이 먼저 손을 내밀었다. 마을 구역에 돈을 대면 매주 몫이 돌아오고 새 장소가 생긴다고 한다. 받을지 말지와 얼마를 댈지는 매니저가 정한다.' },
    ],
    notices: [
      { id: 'open_first', room: 'coop', when: `seq_on and elapsed >= ${U.first}`, go: 'pair', title: `현장 단말 · 앱 ${at(U.first).length}개 추가`, text: `매니저 등록이 끝나 단말에 앱을 더 넣었습니다.\n${names(at(U.first))}\n나머지는 때가 되면 열립니다. [게임 방법] 맨 위에 적어 두었습니다.` },
      { id: 'open_out', room: 'coop', when: `seq_on and elapsed >= ${U.out}`, go: 'trip', title: `현장 단말 · 앱 ${at(U.out).length}개 추가`, text: `${names(at(U.out))}\n쉬는 날 다녀올 곳을 [나들이]에서 정해 두세요. 지금은 언덕 전망대까지 갈 수 있습니다.` },
      { id: 'open_market', room: 'coop', when: `seq_on and elapsed >= ${U.market}`, go: 'works', title: `첫 장터 날 · 앱 ${at(U.market).length}개 추가`, text: `첫 주를 넘기셨습니다. 오늘부터 번 돈을 쓸 데가 열립니다.\n${names(at(U.market))}\n시설 공사와 배양 접수는 일요일에만 받습니다.` },
      { id: 'kit_hint', room: 'coop', when: `seq_on and not un_cast and elapsed >= ${U.hint}`, go: 'mail', title: `${KIT.name}를 들여 보시면 어떨까요`, text: `요즘은 방송을 보고 물건을 고르는 집이 많습니다. [상점]의 ${KIT.name}를 들이시면 이튿날 아침에 오고, 그날부터 정제소 방송을 켤 수 있습니다. 구독자가 늘면 파시는 값도 오릅니다.` },
      { id: 'town_offer', room: 'coop', when: `seq_on and rank >= ${U.town}`, go: 'town', title: '밀브룩의 투자 제안', text: '밀브룩 이장님이 제안서를 맡기고 가셨습니다.\n정제소가 「{rank_name}」 등급에 오르셨으니, 마을 구역에 돈을 대 주시면 매주 몫을 돌려드리겠답니다.\n단말에 [밀브룩] 앱을 넣어 두었습니다. 투자는 일요일에만 받습니다.' },
    ],
    // 제안서 한 장 — 등급이 오른 그 자리에서 뜬다
    paper: {
      id: 'town_offer', look: 'cert', when: `seq_on and rank >= ${U.town}`, title: '투자 제안서', sub: '밀브룩 · {month}월 {dom}일',
      text: '섹터 7 바이오 정제소 앞', amount: '구역 넷', more: '자연 · 휴양 · 생활 · 산업과 교통. 대 주시는 돈으로 마을을 넓히고, 매주 토요일 밤에 몫을 돌려드립니다.', sign: '밀브룩 이장', seal: '밀브룩', stamp: [{ text: '제안', tone: 'blue' }],
    },
    todo: [
      { when: 'seq and elapsed == 0', text: '🔓 다른 앱은 때가 되면 열린다 — 내일 아침부터 하나씩', tab: 'help', tone: 'ok' },
      { when: 'apps_new != ""', text: '🆕 새 앱이 열렸다 — {apps_new}', tab: 'help', tone: 'ok' },
      { when: 'promo_idle != ""', text: `📡 {promo_idle:이/가} 홍보 담당인데 ${KIT.name}가 없다 — 상점에서 들이거나 담당을 바꾼다`, tab: 'mail', tone: 'bad' },
    ],
    // 현황에 얹을 줄 — 아직 없는 것을 AI가 있는 것처럼 쓰지 않게
    lines: [
      '{seq and not un_cast ? "방송: 정제소에 방송 장비가 아직 없다 — 방송을 켜거나 구독자 이야기를 꺼내지 않는다" : ""}',
      '{seq and not un_town ? "밀브룩 투자: 아직 제안이 없다 — 마을은 정제소를 낯선 새 주인으로 본다. 매니저가 마을에 돈을 대는 이야기는 꺼내지 않는다" : ""}',
    ],
    // [게임 방법] 맨 위의 판 — 하던 판(다 열림)에서는 접힌다
    board: (board) => board('🔓 차례로 열리는 앱', `<p>{seq ? "처음에는 꼭 쓰는 앱만 있고, 때가 되거나 갖추면 하나씩 열린다. 새로 열리면 홈의 [오늘 할 일]에 🆕가 뜬다 — 아래 ${APPS.length + LATER.length}개 가운데 " + apps_open + "개가 열렸다" : "이 판은 앱이 모두 열려 있다"}</p>`
      + `<div class="{seq ? "" : "cs-hide"}">${APPS.map((a) => row(a, un(a), fresh(a))).join('')}${LATER.map((a) => row(a, a.open)).join('')}</div>`),
    /** 탭과 할 일에 문을 단다 — 탭은 un_<id>일 때만 보이고, 닫힌 앱으로 가는 할 일은 안 뜬다 */
    gate(party) {
      const by = Object.fromEntries(APPS.map((a) => [a.id, a])), found = new Set();
      for (const tab of party.tabs) {
        const a = by[tab.id];
        if (!a) continue;
        if (tab.label !== a.label || tab.icon !== a.icon) throw new Error(`unlock.js의 ${a.id}: 탭은 ${tab.icon} ${tab.label}인데 표에는 ${a.icon} ${a.label}`);
        found.add(a.id);
        tab.when = tab.when ? `(${tab.when}) and ${un(a)}` : un(a);
        if (tab.sub) tab.sub = `{${fresh(a)} ? "🆕 " : ""}${tab.sub}`;   // 밑글이 없는 앱은 엔진이 채우는 것이 있어 그대로 둔다
      }
      const lost = APPS.filter((a) => !found.has(a.id));
      if (lost.length) throw new Error(`unlock.js: 탭이 없다 — ${lost.map((a) => a.id).join(', ')}`);
      for (const t of party.home.todo) if (by[t.tab]) t.when = `(${t.when}) and ${un(by[t.tab])}`;
    },
  };
}

module.exports = { buildUnlock, APPS, LATER, KIT };
