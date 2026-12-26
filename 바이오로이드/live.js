'use strict';
// 📡 라이브 방송 — 방송 앱 · 켜고 끄기 · 채팅 설정. schema.js가 부른다. 설계: docs/design-바이오로이드-라이브.md
// 지금은 1단계: 보고 싶을 때 켜서 본다. 구독자 · 출하값 덤 · 홍보 담당 · 자유 방송은 2단계에서 여기에 더한다.
// 사람을 더하면(people.js) 진행자 후보에 저절로 들어간다. GUIDE(시청자 말투) · SHOWS(방송 종류) · GIFTS(후원) · GOALS(목표)는 고쳐 쓰는 자리다.

const SHOWS = {
  '수다': '하루 이야기를 편하게',
  '질문 받기': '올라오는 질문을 골라 답한다',
  '요리': '부엌에서 만든 것을 들고 와 맛본다',
  '공장 구경': '설비와 창고를 돌며 보여 준다',
};
const GUIDE = '섹터 7과 밀브룩 사람들이다 — 농부, 배달부, 협동조합 사람, 야간 근무자, 심심한 익명. 익명 게시판 같은 짧은 반말에 초성(ㅋㅋ, ㄷㄷ)과 드립을 섞는다. 정제소 물건과 동네 소식에 관심이 많고, 서로 티격태격해도 진행자를 깎아내리지는 않는다.';
const AIR = 19;   // 저녁 방송 시각
const SOLO = '혼자', ALL = '다 같이';
// 후원 (2026-12-26 유저 — 실제 수입으로 조금만, 그날 밤 정산 때). 답마다 CHANCE%로 한 줄: [금액, 몫, 조건]. TIERS = 중간 · 큰 · 대박이 시작되는 금액.
// 한 번에 평균 10cr 남짓이라 방송 한 번이 25cr 안팎, 하루 A_DAY번까지라 오래 틀어도 60cr쯤이다. 처음 하루 벌이가 100cr쯤 — 안 봐도 아쉽지 않은 덤. 대박은 방송 여섯 번에 한 번쯤.
const CHANCE = 70, A_DAY = 5, TIERS = [10, 25, 60];
const GIFTS = [[3, 50], [5, 40], [10, 30], [25, 15], [60, 12], [100, 5, 'fame >= 100'], [150, 4, 'fame >= 220']];
// 목표 — 채우면 시청자들이 뜻을 모은 물건이 휴게실에 들어오고 다 같이 기뻐한다(기분 +GOAL_MOOD). 여덟 가지를 다 모으면 케이크가 되풀이된다
const GOALS = [['전기담요', 40], ['보드게임 한 상자', 60], ['낡은 턴테이블', 80], ['창가 화분', 100], ['빈백 소파', 130], ['새 오븐', 160], ['필름 영사기', 200], ['천체 망원경', 250]];
const CAKE = ['다 같이 먹을 케이크', 120], GOAL_MOOD = 6;

const info = (title, note, button) => ({ title, note, button });

const { byHard, sayHard } = require('./level');
/** @param people 봇에 들어가는 사람(그림이 있는 사람) */
function buildLive(people) {
  const Q = JSON.stringify, names = people.map((p) => p.name), free = (p) => `(${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank)`;
  const can = people.map((p) => `(cast_who == ${Q(p.name)} and ${free(p)})`).join(' or ');
  // 함께 나오는 사람 — 고른 뒤에 진행자를 바꾸거나 그 사람이 쓰러져도 안 어긋나게 늘 지금 상태로 센다
  const joins = (p, w = 'cast_with') => `(cast_who != ${Q(p.name)} and (${w} == ${Q(p.name)} or ${w} == ${Q(ALL)}) and ${free(p)})`;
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
    ],
    derived: [
      // 앞에 누가 있으면 가운뎃점을 찍고 잇는다 — "카나타 · 아쿠아"
      { id: 'cast_co', label: '방송에 함께 나오는 사람', expr: people.map((p, i) => `(${joins(p)} ? ${i ? `(${people.slice(0, i).map((q) => joins(q)).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ') },
      { id: 'cast_want', label: '방송 목표', expr: byGoal((g) => Q(g[0]), Q(CAKE[0])) }, { id: 'cast_need', label: '방송 목표 금액', expr: byGoal((g) => g[1], CAKE[1]) },
      { id: 'cast_items', label: '시청자들이 보내 준 것', expr: GOALS.map(([name], i) => `(cast_goal > ${i} ? ${Q(`${i ? ' · ' : ''}${name}`)} : "")`).join(' + ') },
    ],
    // 하루 마감에 얹는다 — 밤을 넘기면 방송도 끝나고, 그날 후원이 장부의 '마을 · 그 밖'으로 들어온다
    night: [
      { set: 'cast_on', expr: 'false' }, { set: 'credits', expr: 'credits + cast_tip' }, { set: 'wk_etc', expr: 'wk_etc + cast_tip' },
      { set: 'cast_got', expr: 'cast_tip' }, { set: 'cast_tip', expr: '0' }, { set: 'cast_cnt', expr: '0' },
    ],
    // 현황에 얹을 줄 — 없는 날은 빈다
    lines: ['{cast_got > 0 ? "지난밤 정산: 방송 후원 " + cast_got + "cr이 들어왔다" : ""}', '{cast_goal > 0 ? "휴게실에 시청자들이 보내 준 것: " + cast_items : ""}'],
    actions: [
      {
        id: 'cast_go', label: '📡 방송 보러 가기', mode: 'oneshot', instant: true, when: `not cast_on and (${can})`,
        inject: '[방송] 저녁, 휴게실의 벽 단말로 정제소 생방송을 켰다 — 누가 나오고 무슨 방송인지는 [생방송 중]에 적힌 대로다. 카메라를 켜고 인사하는 장면부터 쓴다.',
        effects: [{ set: 'cast_on', expr: 'true' }, { set: 'location', expr: '"휴게실"' }, { set: 'skip_min', expr: `hour < ${AIR} ? ${AIR * 60} - hour * 60 - minute : 0` }],
      },
      { id: 'cast_end', label: '⏹ 방송 끝내기', mode: 'oneshot', instant: true, when: 'cast_on', inject: '[방송] 방송을 마치고 카메라를 껐다 — 그 뒤의 장면으로 이어 쓴다.', effects: [{ set: 'cast_on', expr: 'false' }] },
    ],
    tab: {
      id: 'cast', label: '방송', icon: '📡', panel: 'stream', sub: `{cast_on ? "방송 중 — " + cast_who : "저녁 ${AIR}시 · " + cast_who}{cast_co == "" ? "" : " · " + cast_co}{cast_on ? "" : " · " + cast_show}{cast_tip > 0 ? " · 오늘 밤 +" + cast_tip + "cr" : ""}`,
      slots: [{ var: 'cast_who', label: '누가', say: '방송을 이끈다', keep: true, showWhen: 'not cast_on' }, { var: 'cast_with', label: '누구와', say: '{cast_co == "" ? "혼자 한다" : cast_co + " 같이 나온다"}', keep: true, showWhen: 'not cast_on and joined > 1',
        choices: { ...Object.fromEntries(people.map((p) => [p.name, { when: `cast_who != ${Q(p.name)} and ${free(p)}`, lock: `{cast_who == ${Q(p.name)} ? "진행자다" : (${p.id}_in ? "쉬어야 한다" : "아직 깨어나지 않았다")}` }])),
          [ALL]: { when: people.map((p) => joins(p, Q(ALL))).join(' or '), lock: '같이 나올 사람이 없다' } } }, { var: 'cast_show', label: '무슨 방송', say: `{${Object.entries(SHOWS).reduceRight((rest, [k, v]) => `(cast_show == ${Q(k)} ? ${Q(v)} : ${rest})`, '""')}}`, keep: true, showWhen: 'not cast_on' }],
      choices: Object.fromEntries(people.map((p) => [p.name, { when: free(p), lock: `{${p.id}_in ? "쉬어야 한다" : "아직 깨어나지 않았다"}` }])),
      actions: ['cast_go', 'cast_end'],
      actionInfo: {
        cast_go: { ...info('오늘 방송', `{hour < ${AIR} ? "저녁 ${AIR}시로 넘어가 " : ""}휴게실에서 켠다. {${tonight}"안 봐도 손해는 없다"}${sayHard((h) => (h.live < 1 ? '. 후원은 통신망이 절반을 떼고 들어온다' : ''))}`, '방송 보러 가기'), showWhen: 'not cast_on' },
        cast_end: { ...info('방송 중', `{${tonight}"끝내면 다음 장면부터 보통 화면으로 돌아온다"}`, '방송 끝내기'), showWhen: 'cast_on' },
      },
    },
    stream: {
      on: true, when: 'cast_on', title: '섹터 7 정제소 저녁 방송', host: '{cast_who}', with: '{cast_co}', topic: '{cast_show}', viewers: '14 + round(fame * 0.3)', lines: [8, 12], guide: GUIDE,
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

module.exports = { buildLive, SHOWS, GIFTS, GOALS, CAKE, A_DAY, CHANCE, TIERS, GOAL_MOOD };
