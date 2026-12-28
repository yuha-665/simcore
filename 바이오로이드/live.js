'use strict';
// 📡 라이브 방송 — 방송 앱 · 켜고 끄기 · 채팅 설정. schema.js가 부른다. 설계: docs/design-바이오로이드-라이브.md
// 지금은 1단계: 보고 싶을 때 켜서 본다. 구독자 · 출하값 덤 · 홍보 담당 · 자유 방송은 2단계에서 여기에 더한다.
// 사람을 더하면(people.js) 진행자 후보에 저절로 들어간다. GUIDE(시청자 말투) · SHOWS(방송 종류) · GIFTS(후원) · GOALS(목표)는 고쳐 쓰는 자리다.

// 방송 종류 — say 고르는 칸의 한 줄, open 켜는 장면에 덧붙일 말, mood 시청자 채팅의 분위기. at 시작하는 시각 · place 자리(안 적으면 저녁 7시 휴게실), more 시청자 수 배수, need 나오는 사람마다 있어야 할 기분(내켜야 한다)
// 후원은 종류와 무관하게 같다 — 한 가지만 틀게 되지 않게. bgm 자리는 schema.js의 tunes
const NIGHT_SHOW = '18금', SHOWS = {
  '수다': { say: '하루 이야기를 편하게' },
  '질문 받기': { say: '올라오는 질문을 골라 답한다' },
  '요리': { say: '부엌에서 만든 것을 들고 와 맛본다' },
  '공장 구경': { say: '설비와 창고를 돌며 보여 준다' },
  '노래': { say: '신청곡을 받아 부른다', more: 1.2, open: '낡은 마이크를 톡톡 두드려 보고 첫 곡을 고른다. 노랫말은 짧게 지어 부르고 실제 있는 노래의 가사는 옮기지 않는다.', mood: '노래 방송이다. 신청곡과 앙코르를 외치고, 음이 나가면 놀리다가도 잘 부르면 말이 없어진다.' },
  '게임': { say: '옛날 게임기로 한 판', more: 1.1, open: '옛 지구의 낡은 게임기를 화면에 물리고 한 판을 시작한다. 잘하는지 못하는지는 그 사람답게.', mood: '게임 방송이다. 훈수가 끊이지 않고, 지면 놀리고 이기면 제 일처럼 떠든다.' },
  'ASMR': { say: '밤에 작은 소리로 재워 준다', at: 22, place: '숙소', more: 0.8, open: '불을 낮추고 마이크 가까이에서 속삭인다. 소리(천 스치는 소리, 병 두드리는 소리, 숨소리)를 글로 그린다.', mood: 'ASMR 방송이다. 다들 누워서 듣느라 채팅이 느리고 짧다. 말끝을 흐리다 하나둘 자러 간다.' },
  [NIGHT_SHOW]: { say: '성인 인증한 사람만 들어온다', at: 23, place: '숙소', more: 1.5, need: 50, open: '성인 인증을 마친 시청자만 들어오는 심야 방송이다. 나오는 사람이 스스로 고른 방송이고, 어디까지 할지는 그 사람이 정한다 — 싫다고 한 것은 하지 않는다.', mood: '성인 인증을 마친 어른들만 있는 심야 방송이다. 들뜨고 낯뜨거운 농담이 오가지만 진행자가 선을 그으면 바로 따른다. 억지로 시키거나 깎아내리는 말은 없다.' },
};
const LINES = Object.entries(SHOWS), byShow = (f, other) => LINES.filter(([, s]) => f(s) != null).reduceRight((rest, [k, s]) => `(cast_show == ${JSON.stringify(k)} ? ${JSON.stringify(f(s))} : ${rest})`, JSON.stringify(other));
const GUIDE = '섹터 7과 밀브룩 사람들이다 — 농부, 배달부, 협동조합 사람, 야간 근무자, 심심한 익명. 익명 게시판 같은 짧은 반말에 초성(ㅋㅋ, ㄷㄷ)과 드립을 섞는다. 정제소 물건과 동네 소식에 관심이 많고, 서로 티격태격해도 진행자를 깎아내리지는 않는다.' + ` {${byShow((s) => s.mood, '')}}`;
const AIR = 19, NEED = SHOWS[NIGHT_SHOW].need;   // 저녁 방송 시각
const SOLO = '혼자', ALL = '다 같이';
// 후원 (2026-12-26 유저 — 실제 수입으로 조금만, 그날 밤 정산 때). 답마다 CHANCE%로 한 줄: [금액, 몫, 조건]. TIERS = 중간 · 큰 · 대박이 시작되는 금액.
// 한 번에 평균 10cr 남짓이라 방송 한 번이 25cr 안팎, 하루 A_DAY번까지라 오래 틀어도 60cr쯤이다. 처음 하루 벌이가 100cr쯤 — 안 봐도 아쉽지 않은 덤. 대박은 방송 여섯 번에 한 번쯤.
const CHANCE = 70, A_DAY = 5, TIERS = [10, 25, 60];
const GIFTS = [[3, 50], [5, 40], [10, 30], [25, 15], [60, 12], [100, 5, 'fame >= 100'], [150, 4, 'fame >= 220']];
// 목표 — 채우면 시청자들이 뜻을 모은 물건이 휴게실에 들어오고 다 같이 기뻐한다(기분 +GOAL_MOOD). 여덟 가지를 다 모으면 케이크가 되풀이된다
const GOALS = [['전기담요', 40], ['보드게임 한 상자', 60], ['낡은 턴테이블', 80], ['창가 화분', 100], ['빈백 소파', 130], ['새 오븐', 160], ['필름 영사기', 200], ['천체 망원경', 250]];
const CAKE = ['다 같이 먹을 케이크', 120], GOAL_MOOD = 6;

const info = (title, note, button) => ({ title, note, button });

const { byHard, sayHard } = require('./level'), YB = require('./yearbook');
/** @param people 봇에 들어가는 사람(그림이 있는 사람) */
function buildLive(people) {
  const Q = JSON.stringify, names = people.map((p) => p.name), free = (p) => `(${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank)`;
  const can = people.map((p) => `(cast_who == ${Q(p.name)} and ${free(p)})`).join(' or ');
  // 함께 나오는 사람 — 고른 뒤에 진행자를 바꾸거나 그 사람이 쓰러져도 안 어긋나게 늘 지금 상태로 센다
  const joins = (p, w = 'cast_with') => `(cast_who != ${Q(p.name)} and (${w} == ${Q(p.name)} or ${w} == ${Q(ALL)}) and ${free(p)})`;
  // 내켜야 하는 방송(need) — 진행자와 같이 나오는 사람 모두. 안 내키는 사람의 이름을 댄다
  const needs = LINES.filter(([, s]) => s.need), shyOf = (k, s, p) => `(cast_show == ${Q(k)} and (cast_who == ${Q(p.name)} or ${joins(p)}) and ${p.id}_mood < ${s.need})`;
  const byGoal = (f, last) => GOALS.reduceRight((rest, g, i) => `(cast_goal == ${i} ? ${f(g)} : ${rest})`, last);
  const n = (id, label, max) => ({ id, label, type: 'int', init: 0, min: 0, max, quiet: true });
  const tonight = 'cast_tip > 0 ? "오늘 후원 " + cast_tip + "cr은 밤에 들어온다" : ';
  return {
    vars: [
      { id: 'cast_on', label: '방송 중', type: 'bool', init: false, quiet: true },
      { id: 'cast_who', label: '방송 진행', type: 'enum', enum: names, init: names[0], quiet: true },
      { id: 'cast_with', label: '방송 함께', type: 'enum', enum: [SOLO, ...names, ALL], init: SOLO, quiet: true },
      { id: 'cast_show', label: '방송 종류', type: 'enum', enum: Object.keys(SHOWS), init: Object.keys(SHOWS)[0], quiet: true },
      n('cast_tip', '오늘 방송 후원', 9999), n('cast_cnt', '오늘 후원 횟수', 99), n('cast_got', '지난밤 정산한 방송 후원', 9999), n('cast_fund', '방송 목표에 모인 후원', 9999), n('cast_goal', '이룬 방송 목표 수', GOALS.length),
      n('cast_wk', '이번 주 방송 횟수', 99), n('cast_lw', '지난주 방송 횟수', 99), { id: 'cast_mem', label: '마지막 방송', type: 'text', init: '', maxLength: 40, quiet: true },   // 마을 신문이 읽는다(paper.js)
    ],
    derived: [
      { id: 'cast_at', label: '방송 시각', expr: byShow((s) => s.at, AIR) }, { id: 'cast_shy', label: '내키지 않는 사람', expr: needs.flatMap(([k, s]) => people.map((p) => [k, s, p])).reduceRight((rest, [k, s, p]) => `(${shyOf(k, s, p)} ? ${Q(p.name)} : ${rest})`, '""') },
      // 앞에 누가 있으면 가운뎃점을 찍고 잇는다 — "카나타 · 아쿠아"
      { id: 'cast_co', label: '방송에 함께 나오는 사람', expr: people.map((p, i) => `(${joins(p)} ? ${i ? `(${people.slice(0, i).map((q) => joins(q)).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ') },
      { id: 'cast_want', label: '방송 목표', expr: byGoal((g) => Q(g[0]), Q(CAKE[0])) }, { id: 'cast_need', label: '방송 목표 금액', expr: byGoal((g) => g[1], CAKE[1]) },
      { id: 'cast_items', label: '시청자들이 보내 준 것', expr: GOALS.map(([name], i) => `(cast_goal > ${i} ? ${Q(`${i ? ' · ' : ''}${name}`)} : "")`).join(' + ') },
    ],
    // 하루 마감에 얹는다 — 밤을 넘기면 방송도 끝나고, 그날 후원이 장부의 '마을 · 그 밖'으로 들어온다
    night: [
      { set: 'cast_on', expr: 'false' }, { set: 'credits', expr: 'credits + cast_tip' }, { set: 'wk_etc', expr: 'wk_etc + cast_tip' },
      { set: 'cast_got', expr: 'cast_tip' }, { set: 'cast_tip', expr: '0' }, { set: 'cast_cnt', expr: '0' },
      { set: 'cast_lw', expr: 'weekday == "일" ? cast_wk : cast_lw' }, { set: 'cast_wk', expr: 'weekday == "일" ? 0 : cast_wk' },
    ],
    // 현황에 얹을 줄 — 없는 날은 빈다
    lines: ['{cast_got > 0 ? "지난밤 정산: 방송 후원 " + cast_got + "cr이 들어왔다" : ""}', '{cast_goal > 0 ? "휴게실에 시청자들이 보내 준 것: " + cast_items : ""}'],
    actions: [
      {
        id: 'cast_go', label: '📡 방송 보러 가기', mode: 'oneshot', instant: true, when: `not cast_on and cast_shy == "" and (${can})`,
        inject: `[방송] {cast_at >= 22 ? "밤" : "저녁"}, {location}의 벽 단말로 정제소 생방송을 켰다 — 누가 나오고 무슨 방송인지는 [생방송 중]에 적힌 대로다. 카메라를 켜고 인사하는 장면부터 쓴다. {${byShow((s) => s.open, '')}}`,
        effects: [{ set: 'cast_on', expr: 'true' }, { set: 'location', expr: byShow((s) => s.place, '휴게실') }, { set: 'cast_wk', expr: 'cast_wk + 1' }, { set: 'cast_mem', expr: `cast_who + "의 " + (cast_show == ${Q(NIGHT_SHOW)} ? "심야" : cast_show) + " 방송"` },
          ...people.map((p) => ({ set: YB.id(p, 'cast'), expr: `${YB.id(p, 'cast')} + ((cast_who == ${Q(p.name)} and ${free(p)}) or ${joins(p)} ? 1 : 0)` })),   // 한 해 기록 — 나온 사람 모두
          { set: 'skip_min', expr: 'hour >= 5 and hour < cast_at ? cast_at * 60 - hour * 60 - minute : 0' }],   // 자정을 넘긴 밤이면 그 자리에서
      },
      { id: 'cast_end', label: '⏹ 방송 끝내기', mode: 'oneshot', instant: true, when: 'cast_on', inject: '[방송] 방송을 마치고 카메라를 껐다 — 그 뒤의 장면으로 이어 쓴다.', effects: [{ set: 'cast_on', expr: 'false' }] },
    ],
    tab: {
      id: 'cast', label: '방송', icon: '📡', panel: 'stream', sub: `{cast_on ? "방송 중 — " + cast_who : (cast_at >= 22 ? "밤 " : "저녁 ") + (cast_at - 12) + "시 · " + cast_who}{cast_co == "" ? "" : " · " + cast_co}{cast_on ? "" : " · " + cast_show}{cast_tip > 0 ? " · 오늘 밤 +" + cast_tip + "cr" : ""}`,
      slots: [{ var: 'cast_who', label: '누가', say: '방송을 이끈다', keep: true, showWhen: 'not cast_on' }, { var: 'cast_with', label: '누구와', say: '{cast_co == "" ? "혼자 한다" : cast_co + " 같이 나온다"}', keep: true, showWhen: 'not cast_on and joined > 1',
        choices: { ...Object.fromEntries(people.map((p) => [p.name, { when: `cast_who != ${Q(p.name)} and ${free(p)}`, lock: `{cast_who == ${Q(p.name)} ? "진행자다" : (${p.id}_in ? "쉬어야 한다" : "아직 깨어나지 않았다")}` }])),
          [ALL]: { when: people.map((p) => joins(p, Q(ALL))).join(' or '), lock: '같이 나올 사람이 없다' } } }, { var: 'cast_show', label: '무슨 방송', say: `{${byShow((s) => s.say, '')}}`, keep: true, showWhen: 'not cast_on',
        choices: Object.fromEntries(needs.map(([k, s]) => [k, { when: `not (${people.map((p) => shyOf(k, s, p).replace(`cast_show == ${Q(k)} and `, '')).join(' or ')})`, lock: `나오는 사람의 기분이 ${s.need}은 되어야 한다` }])) }],
      choices: Object.fromEntries(people.map((p) => [p.name, { when: free(p), lock: `{${p.id}_in ? "쉬어야 한다" : "아직 깨어나지 않았다"}` }])),
      actions: ['cast_go', 'cast_end'],
      actionInfo: {
        cast_go: { ...info('오늘 방송', `{cast_shy != "" ? cast_shy + "의 기분이 ${NEED}은 되어야 내켜 한다. " : ""}{hour >= 5 and hour < cast_at ? (cast_at >= 22 ? "밤 " : "저녁 ") + (cast_at - 12) + "시로 넘어가 " : ""}{${byShow((s) => s.place, '휴게실')}}에서 켠다. {${tonight}"안 봐도 손해는 없다"}${sayHard((h) => (h.live < 1 ? '. 후원은 통신망이 절반을 떼고 들어온다' : ''))}`, '방송 보러 가기'), showWhen: 'not cast_on' },
        cast_end: { ...info('방송 중', `{${tonight}"끝내면 다음 장면부터 보통 화면으로 돌아온다"}`, '방송 끝내기'), showWhen: 'cast_on' },
      },
    },
    stream: {
      on: true, when: 'cast_on', title: '섹터 7 정제소 저녁 방송', host: '{cast_who}', with: '{cast_co}', topic: '{cast_show}', viewers: `round((14 + fame * 0.3) * ${byShow((s) => s.more, 1)})`, lines: [8, 12], guide: GUIDE,
      actions: ['cast_end'], send: { as: 'staff', name: '매니저' },
      gift: { chance: `cast_cnt >= ${A_DAY} ? 0 : ${CHANCE}`, table: GIFTS.map(([amount, weight, when]) => ({ amount, weight, ...(when ? { when } : {}) })), unit: 'cr', effects: [{ set: 'cast_tip', expr: byHard((h) => (h.live === 1 ? 'cast_tip + gift' : `cast_tip + max(1, round(gift * ${h.live}))`)) }, { set: 'cast_fund', expr: 'cast_fund + gift' }].concat({ set: 'cast_best', expr: 'max(cast_best, gift)' }, { set: 'cast_cnt', expr: 'cast_cnt + 1' }) },
      fx: {
        tiers: TIERS, smile: ['smile'],
        // 얼굴 자리 — 그림마다, 그리고 그 사람의 기본(끝엣것)
        faces: people.filter((p) => p.eyes).flatMap((p) => { const l = Object.entries(p.eyes), row = (who, [x, y]) => ({ who, x, y }); return [...l.map(([no, at]) => row(`${p.key}.${p.outfit}.smile.${no}`, at)), row(p.key, l[l.length - 1][1])]; }),
        goal: { label: '{cast_want}', have: 'cast_fund', need: 'cast_need', unit: 'cr', effects: [...people.map((p) => ({ set: `${p.id}_mood`, expr: `${p.id}_in ? min(100, ${p.id}_mood + ${GOAL_MOOD}) : ${p.id}_mood` })), { set: 'cast_fund', expr: 'max(0, cast_fund - cast_need)' }, { set: 'cast_goal', expr: `min(${GOALS.length}, cast_goal + 1)` }] },
      },
    },
  };
}

module.exports = { buildLive, NIGHT_SHOW, SHOWS, GIFTS, GOALS, CAKE, A_DAY, CHANCE, TIERS, GOAL_MOOD };
