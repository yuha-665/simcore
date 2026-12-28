'use strict';
// 첫 화면 — 새 채팅의 인사말 밑에서 고르고 시작한다. 설계 docs/design-바이오로이드-첫화면.md
// 고르는 것은 모두 즉시 액션이라 첫 화면과 태블릿 [시작 설정] 앱이 같은 단추를 쓴다(화면 조작을 허락 안 한 사람은 태블릿에서).
// prep = 4월 1일이고 아직 시작 전. 첫 응답이 끝나면 begun이 켜져 잠긴다. 하던 판은 날짜가 지나 있어 prep이 거짓이다.
const T = require('./numbers');
const { buildGuide } = require('./guide');
const LV = require('./level'), { byHard, sayHard } = LV;

// 고쳐 쓰는 자리 — 인수한 사연. tag = 첫 화면의 한 줄, say = 프롤로그 지시. 빚은 모두 같다(numbers.js의 start.debt)
const ORIGINS = [
  { name: '대출로 낙찰', tag: '경매에 나온 폐공장을 샀다', say: '매니저는 문 닫은 정제소가 경매에 나온 것을 보고, 중앙신용청의 대출로 낙찰받았다. 스스로 고른 길이다.' },
  { name: '물려받음', tag: '먼 친척이 빚과 함께 남겼다', say: '얼굴도 가물가물한 먼 친척이 세상을 떠나며 정제소를 남겼다. 상속 서류에는 빚도 함께 적혀 있었다.' },
  { name: '재건 공모 당선', tag: '섹터 7 살리기 공모에 뽑혔다', say: '섹터 7 협동조합의 정제소 재건 공모에 매니저의 계획서가 뽑혔다. 상금 대신 정제소와 그 빚을 넘겨받았다.' },
];
// 난이도 — [그림글자, 단추의 한 줄, 고르면 밑에 나오는 설명]. 숫자는 numbers.js의 levels
const times = (k) => `${k}배`, less = (k) => `${Math.round((1 - k) * 100)}%`, L = LV.ALL;
const HARD = {
  평화: ['🌱', '이자 없는 힐링', `빚에 이자가 없고 덜 지친다. 시설과 배양도 ${less(L.평화.cost)} 싸다. 느긋하게 이야기를 즐기고 싶을 때.`],
  보통: ['⚖️', '처음이면 여기부터', '적당히 어렵지만 챙기면 할 만하다. 꼼꼼히 하면 한 해쯤에 빚을 다 갚는다.'],
  하드코어: ['🔥', '덜 만들고 더 비싸다', `생산이 ${less(L.하드코어.q)}, 주문 보너스가 ${less(L.하드코어.order)} 준다. 시설과 배양은 ${times(L.하드코어.cost)}, 숙련도에 드는 날은 ${times(L.하드코어.xp)}. 한 해 반은 걸린다.`],
  지옥: ['👹', '나쁜 일이 겹친다', `하드코어에 더해 시설과 배양이 ${times(L.지옥.cost)}, 시세는 일요일마다 예고 없이 크게 흔들린다. 상급이 덜 나오고 나쁜 일이 찾아온다. 두 해는 걸린다.`],
};

// 스캇 표현 — 연료를 내는 그림이 그렇게 보일 수 있어 싫은 사람은 끈다(유저 2026-12-28). 끄면 schema.js의 SOFT 그림이 대신 나온다. 글에는 손대지 않는다
const LOOKS = [['ON', '그림 그대로', true], ['OFF', '다른 그림으로', false]];

/** @param h { people, lead, MIX, RAW, Q, enm, Q1, icon(품목 → 그림글자), C(색표), need(품목 → 첫 주문량 글) } */
function buildStart({ people, lead, MIX, RAW, Q, enm, Q1, icon, C, need }) {
  const isWho = (p) => `start_who == ${Q(p.name)}`, jobNow = MIX.reduceRight((rest, m) => `(start_mix == ${Q(m.name)} ? ${Q(m.job)} : ${rest})`, Q(MIX[0].job));
  // 고른 사람과 배합에서 나오는 것 — 어느 단추를 어떤 차례로 눌러도 같은 결과가 되게 매번 통째로 다시 적는다
  const settle = [
    ...people.flatMap((p) => [
      { set: `${p.id}_in`, expr: isWho(p) }, { set: `${p.id}_apt`, expr: `${isWho(p)} ? start_mix : ${Q(RAW)}` }, { set: `${p.id}_job`, expr: `${isWho(p)} ? ${jobNow} : ${Q(p.job)}` },
    ]),
    { set: 'gift_who', expr: 'start_who' }, { set: 'tank_pick', expr: 'start_who' }, { set: 'cast_who', expr: 'start_who' },
  ];
  const act = (id, label, effects) => ({ id, label, mode: 'oneshot', instant: true, when: 'prep', effects });
  const picks = {
    who: people.map((p) => ({ id: `pick_who_${p.id}`, on: isWho(p), name: p.name, tag: p.tag || '', face: `${p.key}.${p.outfit}.${p.face1 || 'default'}`, set: [{ set: 'start_who', expr: Q(p.name) }, ...settle] })),
    hard: Object.entries(HARD).map(([name, [mark, tag]], i) => ({ id: `pick_hard_${i + 1}`, on: `difficulty == ${Q(name)}`, name: `${mark} ${name}`, tag, set: [{ set: 'difficulty', expr: Q(name) }] })),
    mix: MIX.map((m, i) => ({ id: `pick_mix_${i + 1}`, on: `start_mix == ${Q(m.name)}`, name: `${icon[m.job]} ${m.job}`, tag: '', set: [{ set: 'start_mix', expr: Q(m.name) }, ...settle] })),
    from: ORIGINS.map((o, i) => ({ id: `pick_from_${i + 1}`, on: `origin == ${Q(o.name)}`, name: o.name, tag: o.tag, set: [{ set: 'origin', expr: Q(o.name) }] })),
    look: LOOKS.map(([name, tag, on], i) => ({ id: `pick_look_${i + 1}`, on: on ? 'scat_on' : 'not scat_on', name, tag, set: [{ set: 'scat_on', expr: String(on) }] })),
  };
  const all = Object.values(picks).flat();
  // 난이도마다 한 주에 나가는 돈 — 고른 것을 바로 숫자로 보여 준다
  const weekly = `빚 {debt_say}cr · 한 주에 공과금 ${sayHard((h) => 7 * (T.bill.water + T.bill.power + T.bill.heat[0] + h.heat))}cr{rent_full == 0 ? " · 이자 없음" : " · 5월부터 이자 " + rent_full + "cr"}`;
  const have = `시작할 때 소지금 {credits}cr · 사료 {feed}포대 · {rent_full == 0 ? "이자는 끝까지 없다" : "4월은 이자 없음"} — 한 달은 못 벌어도 버틴다`;

  const chip = (x, cls = '') => `<span class="st-pick${cls} sim-hit sim-hitact-${x.id} {${x.on} ? "st-on" : ""}">${x.face ? `<i class="st-face" style="background-image:url({{raw::${x.face}}})"></i>` : ''}<b>${x.name}</b>${x.tag ? `<small>${x.tag}</small>` : ''}</span>`;
  const sec = (no, title, note, list, cls, more = '') => `<div class="st-sec"><div class="st-h"><b>${no} ${title}</b><small>${note}</small></div><div class="st-row ${cls}">${list.map((x) => chip(x)).join('')}</div>${more ? `<p class="st-more">${more}</p>` : ''}</div>`;
  const css = [
    '.st{display:flex;flex-direction:column;gap:12px}',
    `.st-top{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;padding:10px 14px;border-radius:11px;background:${C.bar};color:${C.warn};box-shadow:inset 0 0 0 1px #3c63b5}`, `.st-top b{font-size:1.15em}`, `.st-top small{color:${C.dim}}`,
    `.st-sec{padding:10px 12px 12px;border-radius:11px;background:${C.screen};box-shadow:inset 0 0 0 1px ${C.line}}`,
    `.st-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin-bottom:8px;color:${C.ink}}`, `.st-h small,.st-foot small{color:${C.dim}}`,
    '.st-row{display:grid;gap:8px;grid-template-columns:repeat(3,minmax(0,1fr))}', '.st-two{grid-template-columns:repeat(2,minmax(0,1fr))}', '.st-five{grid-template-columns:repeat(5,minmax(0,1fr))}', '.st-four{grid-template-columns:repeat(4,minmax(0,1fr))}',
    `.st-pick{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;padding:9px 6px;border:2px solid ${C.btnLine};border-radius:10px;background:${C.btn};color:${C.btnInk};text-align:center;line-height:1.35;cursor:pointer;user-select:none;word-break:keep-all;overflow-wrap:anywhere}`,
    `.st-pick small{color:${C.dim};font-size:.84em}`, `.st-pick.st-on{background:#2b2413;border-color:${C.warn};color:${C.warn};box-shadow:0 0 12px rgba(255,217,138,.3)}`, '.st-pick.st-on small{color:#e6cf9a}', '.st-pick.st-on b::before{content:"✓ "}',
    // 얼굴만 — 그림(832×1216)에서 얼굴이 든 정사각형을 잘라 보인다
    `.st-face{display:block;width:min(108px,100%);aspect-ratio:1;border-radius:9px;background-color:${C.card};background-size:189% auto;background-position:55% 2%;background-repeat:no-repeat}`,
    `.st-more{margin:8px 2px 0;color:${C.ink};font-size:.92em;line-height:1.5;text-align:center;word-break:keep-all;text-wrap:balance}`,
    `.st-foot{display:flex;flex-direction:column;gap:3px;text-align:center;color:${C.ink}}`,
    '.st-go{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}',
    `.st-go>span{padding:9px 20px;border-radius:10px;border:1px solid ${C.btnLine};background:${C.btn};color:${C.btnInk};font-weight:600;cursor:pointer;user-select:none}`,
    `.st-go>.st-main{border-color:#1d469f;background:${C.blue};color:#fff}`, `.st-go>.sim-wait{background:#2b2413;border-color:${C.warn};color:${C.warn}}`,
    '@media (max-width:560px){.st-five{grid-template-columns:repeat(3,minmax(0,1fr))}.st-row small{display:none}}',
  ].join('\n');
  const template = `<style>${css}</style><div class="st"><div class="st-top"><b>🏭 섹터 7 바이오 정제소</b><small>2187년 4월 1일 일요일 — 인수하는 날</small></div>`
    + sec('①', '첫 바이오로이드', '미리 맡겨 둔 배양이 오늘 아침 끝난다', picks.who, people.length > 6 ? 'st-four' : 'st-three')
    + sec('②', '난이도', weekly, picks.hard, 'st-four', sayHard((h, n) => HARD[n][2]))
    + sec('③', '미리 맡긴 배합', '이 일을 맡고 숙련도가 1.5배 빨리 는다 · 첫 납품도 이 품목', picks.mix, 'st-five')
    + sec('④', '인수한 사연', '첫 이야기가 달라진다. 빚은 같다', picks.from, 'st-three')
    + sec('⑤', '스캇 표현', '연료를 내는 그림이 그렇게 보일 수 있다. OFF면 그 그림만 바뀐다', picks.look, 'st-two')
    + `<div class="st-foot"><small>${have}</small></div>`
    + '<div class="st-go"><span class="st-main sim-hit sim-hitstart-go">▶ 이대로 시작</span><span class="sim-hit sim-hitstart-guide">🎓 게임 방법</span>{opens}</div>'
    + '<div class="st-foot"><small>처음이면 [🎓 게임 방법]부터 — 고른 바이오로이드가 알려 준다</small></div></div>';

  const GUIDE = buildGuide(people);
  const from = ORIGINS.reduceRight((rest, o) => `(origin == ${Q(o.name)} ? ${Q(o.say)} : ${rest})`, '""'), intro = people.reduceRight((rest, p) => `(${isWho(p)} ? ${Q(p.intro || p.tag || '')} : ${rest})`, '""');
  return {
    vars: [
      { id: 'begun', label: '시작함', type: 'bool', init: false, ...Q1 },
      enm('start_who', '첫 바이오로이드', people.map((p) => p.name), lead.name, Q1), enm('start_mix', '맡긴 배합', MIX.map((m) => m.name), MIX[0].name, Q1), enm('origin', '인수한 사연', ORIGINS.map((o) => o.name), ORIGINS[0].name, Q1),
      { id: 'scat_on', label: '스캇 표현', type: 'bool', init: true, ...Q1 },
    ],
    derived: [{ id: 'prep', label: '시작 전', expr: 'elapsed == 0 and not begun' }, { id: 'start_job', label: '맡긴 일', expr: jobNow }, { id: 'start_need', label: '첫 주문량', expr: MIX.reduceRight((rest, m) => `(start_mix == ${Q(m.name)} ? ${Q(need(m.job))} : ${rest})`, Q(need(MIX[0].job))) }],
    actions: all.map((x) => act(x.id, x.name, x.set)),
    // 첫 응답 뒤에 한 번 — 이자 없는 일요일을 채우고 잠근다. 4월 1일 밤에도 하나 줄어서 하나를 더 넣는다. 첫 말이 하루 마감이어서 월요일에 켜져도 같은 날에 끝난다
    begin: { id: 'begin', when: 'not begun and elapsed >= 0 and elapsed < 7', effects: [{ set: 'debt0', expr: 'debt' }, { set: 'free_weeks', expr: `max(0, ${T.start.free + 1} - floor((elapsed + 6) / 7))` }, { set: 'begun', expr: 'true' }] },
    directives: [{
      id: 'prologue', when: 'prep',
      text: [
        '[프롤로그] 이 응답은 이야기의 첫 장면이다. 유저의 첫 말이 무엇이든(게임 시작 인사여도) 아래를 담아 프롤로그로 쓴다. 2187년 4월 1일 일요일 아침, 매니저가 정제소에 처음 온 날이다.',
        `- 인수: {${from}}`,
        `- 빚: 정제소에는 빚 {debt_say}cr가 딸려 있고, 채권자는 중앙신용청이다. {rent_full == 0 ? "이자는 받지 않는 빚이라, 벌어서 원금만 갚아 나가면 된다" : "4월은 이자를 받지 않는다 — 첫 이자는 5월 6일, 매주 " + rent_full + "cr"}. 가진 것은 {credits}cr와 창고의 사료 {feed}포대다.`,
        `- 첫 만남: 인수하기 전에 미리 배양을 맡겨 둔 바이오로이드가 바로 오늘 아침 성인체로 다 자랐다. 배양조의 물이 빠지고 {start_who}({start_job} 소질)이(가) 눈을 뜬다. 둘은 처음 보는 사이다.`,
        `- {start_who}: {${intro}}`,
        '- 차례: 진입로에서 본 낡은 정제소 → 인수 서류와 빚 → 배양조 구역에서 눈을 뜨는 {start_who}. {start_who}이(가) 매니저에게 처음 말을 거는 데서 멈추고 매니저의 대답을 기다린다.',
        '- 그림 태그는 {start_who}이(가) 눈을 뜬 뒤부터, 대사 바로 윗줄에 태그만 한 줄로 쓴다(문단 끝에 붙이지 마라). 눈을 뜨고 처음 마주치는 순간의 그림은 놀란 표정(surprised)이다.',
        '- 오늘은 일요일이라 생산이 없다. 화면 사용법이나 단추는 말하지 않는다.',
      ].join('\n'),
    }],
    template, text: '{start_who}, 정제소에 도착했어. 이야기를 시작하자.',
    todo: [
      { when: 'prep', text: '시작 설정 고르기 — 첫 바이오로이드와 난이도', tab: 'begin', tone: 'warn' },
      { when: 'elapsed == 0 and begun', text: '오늘은 준비하는 날 — 담당과 식단, 밭을 정하고 하루를 마감한다', tab: 'crew', tone: 'ok' },
    ],
    tab: {
      id: 'begin', label: '시작 설정', icon: '🎮', when: 'prep', sub: '{start_who} · {difficulty}', note: '첫 말을 보내기 전까지 바꿀 수 있다. 다 골랐으면 창을 닫고 아무 말이나 보내면 시작한다.',
      actions: all.map((x) => x.id),
      actionInfo: Object.fromEntries(Object.entries(picks).flatMap(([k, list]) => list.map((x) => [x.id, {
        title: `${{ who: '첫 바이오로이드', hard: '난이도', mix: '배합', from: '사연', look: '스캇 표현' }[k]} · ${x.name}`, ...(x.tag ? { note: x.tag } : {}), button: `{${x.on} ? "✓ 고름" : "고르기"}` }]))),
    },
    helpTab: (board, boards) => ({ id: 'help', label: '게임 방법', icon: '❓', sub: '처음이면 여기부터', template: GUIDE.tpl(board, boards) }),
    guide: GUIDE.pages,
  };
}

module.exports = { buildStart, ORIGINS };
