// 🧱 전부 쓴 봇 (v1.52.0) — core/fields.js의 칸을 하나도 빠짐없이 쓰는 작은 봇. 같이 못 쓰는 것이 있어 둘로 나눴다.
//   MAIN  태블릿 · 방송 · 톡방 · 사람별 배정 · VN 무대 · 시작 화면
//   PLAIN 탭 하나짜리 편성표 · 연락처 메신저 · 요일 칸
// 검사 오류 0이어야 하고, 표에 칸을 더하면 여기에도 더해야 한다 (test-fields.js가 잡는다). 편집기 시험도 이것을 쓴다.
const int = (id, init = 0, max = 999, x = {}) => ({ id, label: id, type: 'int', init, min: 0, max, ...x });
const bool = (id, init = false) => ({ id, label: id, type: 'bool', init });
const en = (id, list, init = list[0]) => ({ id, label: id, type: 'enum', enum: list, init });

const MAIN = {
  simcore: '0.1', meta: { name: '전부 쓴 봇' },
  vars: [int('gold', 300, 99999, { format: '{v}원' }), int('milk', 6), int('price', 10), int('tip', 5), int('subs', 40), int('coin', 900), int('given'), int('spent'), int('week', 1), int('mood', 50, 100),
    int('kitchen', 1, 3), int('soap', 0, 9), int('due', 1, 1), int('skip_min', 0, 1440), bool('live_on', true), bool('here', true), bool('started'),
    en('weather', ['맑음', '비']), en('place', ['부엌', '마당']), en('job_ann', ['우유', '꿀']), en('rest_ann', ['1일', '2일']), { id: 'week_ann', label: '앤 요일별', type: 'list', init: [], maxItems: 6 }, en('meal', ['비움', '스튜', '정식']), en('host_pick', ['앤', '벨']), en('level_pick', ['보통', '쉬움']),
    { id: 'friends', label: '친구', type: 'list', init: ['스튜', '정식', '앤', '벨', '보통', '쉬움'] }],
  derived: [],
  time: { start: '2026-04-01 07:30', advance: 'explicit', calendar: 'gregorian', expose: ['date', 'clock', 'weekday', 'hour', 'elapsed'], weekdays: ['월', '화', '수', '목', '금', '토', '일'], seasons: ['봄', '여름', '가을', '겨울'],
    format: { date: 'YYYY-MM-DD', clock: 'HH:mm' }, startRandom: { year: [2026, 2026], month: [4, 5], dom: [1, 28], hour: [6, 9], minute: [0, 59] },
    byAction: true, pins: [{ label: '장보기', action: 'shop_go', min: 60, mode: 'add' }, { label: '수업', mentions: ['수업을', '강의를'], min: 50, mode: 'set' }] },
  rules: { onTurn: [], events: [] }, directives: [],
  actions: [
    { id: 'sell', label: '🥛 팔기', instant: true, when: 'milk > 0', inject: '우유를 팔았다.', effects: [{ set: 'gold', expr: 'gold + milk * price' }, { set: 'milk', expr: '0' }] },
    { id: 'shop_go', label: '🛒 장보기', effects: [{ set: 'gold', expr: 'gold - 10' }] },
    { id: 'night', label: '🌙 하루 마감', dayClose: true, effects: [{ set: 'skip_min', expr: '1440' }], detours: [{ when: 'gold < 0', effects: [{ set: 'gold', expr: '0' }], inject: '빚쟁이가 문을 두드렸다. 남은 돈 {gold}원' }] },
    { id: 'live_end', label: '⏹ 방송 끝', instant: true, effects: [{ set: 'live_on', expr: 'false' }] },
    { id: 'easy', label: '🌱 쉬움', instant: true, when: 'not started and elapsed == 0', effects: [{ set: 'gold', expr: '500' }] },
  ],
  updater: { allow: [{ id: 'mood', maxDelta: 5 }] }, promptState: { template: '{date} {clock} · {gold}원' },
  statusUI: { mode: 'auto', groups: [{ label: '지금', items: [{ var: 'gold' }] }], start: true, panels: true, hidePanelActions: true, startTemplate: '<div><button class="sim-hit sim-hitact-easy">쉬움</button><button class="sim-hit sim-hitstart-guide">게임 방법</button><button class="sim-hit sim-hitstart-go">시작</button>{opens}</div>', startText: '시작 — {gold}원' },
  assets: { by: 'main', moduleManifests: true, fill: true, packs: [{ id: 'face', source: '시험', format: '<img="{name}">', sep: '.', when: 'here', usage: '말할 때마다 한 장', chars: ['ann', 'bell'], verify: false, enabled: true,
    slots: [{ id: 'who', label: '사람', values: ['ann', 'bell'] }, { id: 'face', label: '표정', values: ['smile', 'surprised', 'angry', 'sad'], optional: true, fallback: 'smile' }] }] },
  schedule: { label: '이번 주', icon: '🗓️', settleDay: '일', restWord: '쉼', off: 'gold > 99999', dayInfo: { 월: '우유 {milk}' }, restDays: { '1일': ['토'], '2일': ['수', '토'] },
    crew: [{ id: 'ann', label: '앤', job: 'job_ann', rest: 'rest_ann', week: 'week_ann', when: 'here', info: '기분 {mood}' }],
    fastForward: { label: '건너뛰기', days: ['월', '화', '수'], confirm: '정말 건너뛸까요?', stopWhen: 'milk > 900', stopLabel: '우유 {milk}', report: ['milk', 'gold'], guide: '짧게 몰아 써라.' } },
  vn: { on: true, layout: 'center', read: 'click', stagePct: 55, sideW: 30, statusPct: 40, buttonsPct: 12, figPct: 90, leave: true, names: { ann: '앤', bell: '벨' }, actions: ['night'], css: '.sim-vn-box{color:#fff}',
    bg: { pattern: 'bg.{place}.{time}.{weather}', placeVar: 'place', places: { 부엌: 'kitchen', 마당: [{ word: 'yard_new', when: 'week > 4' }, { word: 'yard', when: 'true' }] }, times: [{ word: 'night', when: 'hour >= 20 or hour < 5' }, { word: 'day', when: 'true' }],
      weatherVar: 'weather', weather: { 맑음: 'clear', 비: 'rain' }, fallback: { time: ['day'], weather: ['clear'] } },
    fx: { breathe: true, enter: true, drift: true, power: 1.2, mood: { pop: ['surprised'], shake: ['angry'], close: ['smile'], sink: ['sad'] }, sound: { se_pop: ['surprised'] }, sky: [{ fx: 'rain', when: 'weather == "비"' }], indoor: ['부엌'] },
    bgm: [{ name: 'bgm_close', when: 'not live_on', packs: ['face'], skip: ['sad'] }, { name: 'bgm_day' }],
    guide: [{ when: 'gold > 0', img: 'ann.smile', cue: '부엌 | 밤', text: '“여기가 부엌이에요. 돈은 {gold}원.”' }] },
  stream: { on: true, when: 'live_on', title: '저녁 방송', host: '{host_pick}', with: '벨', topic: '질문 받아요', sub: '구독 {subs}', viewers: 'subs * 0.4', lines: [8, 12], guide: '단골 시청자들, 짧은 반말', css: '.sim-cast{color:#fff}', actions: ['live_end'],
    fx: { chat: 'glass', power: 'full', tiers: [50, 200, 500], big: 'cut', faces: [{ who: '앤', x: 50, y: 20 }], smile: ['smile'], open: true, receipt: true, sound: true, sounds: { small: 'se_a', mid: 'se_a', big: 'se_a', jackpot: 'se_a', goal: 'se_a', open: 'se_a', receipt: 'se_a' },
      goal: { label: '새 마이크', have: 'subs', need: '800', unit: '원', end: 'ribbon', effects: [{ set: 'subs', expr: 'subs + 1' }] } },
    gift: { when: 'tip > 0', amount: 'tip', unit: '원', effects: [{ set: 'tip', expr: '0' }] },
    send: { as: 'viewer', name: '새벽반', chat: true, give: { var: 'coin', amounts: [100, 500], unit: '코인', into: 'given', effects: [{ set: 'mood', expr: 'mood + 1' }] } } },
  messenger: { label: '톡', icon: '💬', firstChance: 0.04, cooldown: 20, firstGap: 5, when: 'here', medium: 'text', guide: '짧게, 반말로', css: '.scm-x{color:#fff}', context: '지금 {place}', carry: 'day', notesVar: 'friends',
    rooms: [{ id: 'ann', label: '앤', icon: '🐄', sub: '{place}', members: [{ name: '앤', when: 'here' }], when: 'here' }, { id: 'news', label: '알림', notice: true }],
    notices: [{ id: 'rent', room: 'news', from: '은행', when: 'due == 1', key: 'week', title: '이자', text: '이자를 낼 날이에요. 지금 {gold}원', go: 'book', quiet: true }],
    people: { 앤: { voice: '느긋한 반말', now: '{place}에 있다', status: '{place}', away: { when: 'live_on', say: '방송 중' }, onTalk: [{ set: 'mood', expr: 'mood + 1' }] } } },
  party: { label: '태블릿', icon: '📟', note: '무엇이든 여기서', nav: 'apps', empty: '비움', roster: 'friends', points: 'gold', unique: false, wide: true, led: true, portraits: { 앤: 'ann.smile' }, css: '.sct{--sct-ink:#fff}',
    home: { bar: ['{date}', '{weather}'], right: '{gold}원', todoLabel: '오늘', todoDone: '다 했어요', todo: [{ text: '이자 내기', when: 'due == 1', tab: 'book', tone: 'bad' }] },
    tabs: [
      { id: 'book', label: '장부', icon: '📒', note: '돈을 내고 받는 곳', sub: '{gold}원', badge: 'due', when: 'here', actions: ['sell'], actionInfo: { sell: { title: '우유 {milk}병', note: '{milk * price}원', button: '{milk > 0 ? "팔기" : "재고 없음"}', showWhen: 'here' } }, fab: '📒', page: '사고팔기', actFirst: true,
        points: 'gold', items: [{ var: 'kitchen', label: '부엌', icon: '🍳', group: '시설', note: '요리가 늘어요', cost: '50 * kitchen', max: 3, requires: 'week >= 2', requiresLabel: '둘째 주부터', inject: '부엌을 {kitchen}단계로 넓혔다.' }, { var: 'soap', label: '비누', button: '사기', cost: 5, tally: 'spent' }] },
      { id: 'sheet', label: '정산서', under: 'book', top: true, template: '<div>쓴 돈 {spent}원</div>' },
      { id: 'food', label: '식단', view: 'board', roster: 'friends', choices: { 스튜: { note: '포만 +10', group: '집밥' }, 정식: { note: '포만 +20', when: 'kitchen >= 2', lock: '부엌 2단계부터', group: '집밥' } }, slots: [{ var: 'meal', label: '저녁', say: '{meal}', bad: 'milk < 1', showWhen: 'here' }] },
      { id: 'air', label: '방송', panel: 'stream', slots: [{ var: 'host_pick', label: '진행', keep: true, choices: { 벨: { note: '말이 빠르다', when: 'here', lock: '아직 없어요' } } }] },
      { id: 'plan', label: '일정', panel: 'schedule' }, { id: 'talk', label: '톡', panel: 'messenger' },
    ] },
};

const PLAIN = {
  simcore: '0.1', meta: { name: '줄임꼴' },
  vars: [int('sp', 3), int('sword', 0, 5), int('skip_day', 0, 3650), en('front', ['없음', '아린', '바크']), en('mon', ['우유', '꿀']), { id: 'allies', label: '동료', type: 'list', init: ['아린'] }, { id: 'folks', label: '아는 사람', type: 'list', init: ['바크'] }],
  derived: [], time: { start: '2026-04-01' }, rules: { onTurn: [], events: [] }, directives: [], actions: [{ id: 'rest', label: '🛏️ 쉬기', effects: [{ set: 'sp', expr: 'sp + 1' }, { set: 'skip_day', expr: '1' }] }],
  updater: { allow: [] }, promptState: { template: '{sp}' },
  party: { label: '편성', empty: '없음', roster: 'allies', points: 'sp', slots: [{ var: 'front', label: '전위' }], actions: ['rest'], items: [{ var: 'sword', cost: 1 }], template: '<div>{sp}</div>' },
  messenger: { contactsVar: 'allies', notesVar: 'allies', guide: '짧게' },
  schedule: { days: { 월: 'mon' }, settleDay: '일' },
};
// MAIN인데 후원을 표에서 뽑는 방송 (v1.62.0) — 조건식 꼴은 MAIN에 있다
const LIVE = { ...MAIN, meta: { name: '추첨 방송' }, stream: { ...MAIN.stream, gift: { chance: '40 + mood * 0.5', table: [{ amount: 10, weight: 5 }, { amount: 500, weight: 1, when: 'mood >= 40' }], unit: '원', effects: [{ set: 'subs', expr: 'subs + 10' }] } } };
// 요일 대신 값이 바뀔 때 나오는 신문 (v1.74.0)
LIVE.gazette = { on: true, name: '호외', key: 'subs', desk: '방송 소식' }; LIVE.party = { ...LIVE.party, tabs: [...LIVE.party.tabs, { id: 'paper', label: '신문', panel: 'gazette' }] };
// 업적의 칸 전부 (v1.63.0)
const FEAT = { ...MAIN, meta: { name: '업적' }, party: { ...MAIN.party, tabs: [...MAIN.party.tabs, { id: 'medals', label: '업적', icon: '🏅', panel: 'achievements' }] },
  achievements: { on: true, label: '업적', icon: '🏅', small: 'plate', big: 'press', bigFrom: 'gold', tellFrom: 'gold', names: ['동', '은', '금', '별'], maker: '우유 가게', stamp: '{date}', mode: 'level_pick', keep: true, sound: true, sounds: { small: 'se_small', big: 'se_big' }, rewards: [{ tier: 'gold', effects: [{ set: 'mood', expr: 'min(100, mood + 3)' }] }],
    items: [{ id: 'rich', name: '부자', desc: '골드 1000', icon: '💰', tier: 'silver', group: '가게', have: 'gold', need: '1000' }, { id: 'often', name: '단골', desc: '우유를 열 번 판다', icon: '🥛', tier: 'bronze', group: '가게', count: 'milk == 0', need: '10' },
      { id: 'calm', name: '쉬운 길', desc: '쉬움에서 비누 다섯', icon: '🌱', tier: 'gold', group: '숨은 것', when: 'soap >= 5', hidden: true, hint: '손을 자주 씻자', modes: ['쉬움'], effects: [{ set: 'coin', expr: 'coin + 1' }], tell: '비누를 {soap}개나 모았다' }] } };
// 결과 종이의 칸 전부 (v1.64.0)
const ACT = MAIN.actions[0].id;
FEAT.papers = { on: true, maker: '우유 가게', sound: true, items: [
  { id: 'bill', look: 'receipt', after: [ACT], when: 'gold >= 0', title: '정산', sub: '{date}', rows: [{ label: '돈', value: '{was_gold}', when: 'gold > 0' }, { line: true }, { label: '비누', value: '{soap}' }], total: { label: '지금', value: '{gold}' }, bars: [{ label: '전', have: 'was_gold', show: '{was_gold}', when: 'gold > 0' }], stamp: [{ text: '흑자', when: 'gold > was_gold', tone: 'red' }, { text: '적자', tone: 'blue' }], badge: [{ text: '최고', when: 'gold > 9000' }], note: '끝' },
  { id: 'crate', look: 'box', after: [ACT], title: '송장', icon: '🥛', gauge: { have: 'soap', need: '5' } },
  { id: 'deed', look: 'cert', when: 'gold > 99999', title: '증명서', text: '글', amount: '1000', more: '끝', sign: '은행', seal: '말소', stamp: [{ text: '완납' }], old: { title: '차용증', text: '글', amount: '1000', more: '담보', sign: '은행' }, photo: { bg: 'room', note: '우리', max: 3, people: [{ img: 'ann.smile.1', x: 50, y: 20, when: 'soap > 0', by: 'soap' }] } }] };
// 관계 단계의 칸 전부 (v1.67.0)
FEAT.vars = [...FEAT.vars, { id: 'ann_love', label: '앤의 마음', type: 'int', init: 0, min: 0, max: 50 }, { id: 'ann_bond', label: '앤 단계', type: 'int', init: 0, min: 0, max: 2, quiet: true }];
FEAT.bonds = { on: true, label: '인연', icon: '💞', top: 50, perDay: 5, ready: 'gold >= 0', guide: '손님과의 사이다', scene: '{name}이 가게 뒤로 부른다', sound: true, mark: true,
  stages: [{ name: '낯섦', note: '손님과 주인', manner: '용건만 말한다' }, { name: '친숙', note: '농담한다', opens: '톡이 온다', manner: '먼저 안부를 묻는다 {gold}', first: 2 }, { name: '연모' }],
  people: [{ id: 'ann', name: '앤', value: 'ann_love', stage: 'ann_bond', when: 'gold >= 0', ready: 'gold >= 0', img: 'ann.smile.1', x: 50, y: 20, manners: ['무뚝뚝하다'], scenes: ['우유 두 잔을 꺼낸다'] }] };
FEAT.party.tabs.push({ id: 'bonds', label: '인연', icon: '💞', panel: 'bonds' });
// 일력 · 한 해의 날의 칸 전부 (v1.65.0)
FEAT.papers.items.push({ id: 'morning', look: 'day', when: 'day_id != ""', key: 'day_id', title: '{day_name}', sub: '{day_note}', icon: '🌾', ink: 'red', fall: 'leaf', lamps: 'day_kind == "festival"' });
FEAT.papers.items.push({ id: 'mail', look: 'letter', when: 'day_id != ""', key: 'day_id', title: '{day_name}', from: '벨 · 리나', ask: '함께 겪은 일 하나를 꺼내 서너 문장으로 쓴다.' });
FEAT.vars = [...FEAT.vars, { id: 'my_day', label: '내 생일', type: 'text', init: '04-05', quiet: true }, { id: 'born', label: '태어난 날', type: 'text', init: '2026-03-20', quiet: true }];
FEAT.calendar = { label: '달력', icon: '📅', soon: 10, marks: [
  { id: 'milk_day', label: '우유 축제', icon: '🥛', kind: 'festival', month: 4, weekday: '토', nth: 2, days: 2, skip: '일', when: 'gold >= 0', note: '광장', tell: '광장에서 축제', perks: ['우유값이 오른다 {gold}'], lead: { label: '축제 대목', weekday: '일', count: 2, note: '우유에 웃돈', peak: '웃돈', short: '우유', icon: '🏮', only: true } },
  { id: 'my', label: '내 생일', kind: 'birthday', on: 'my_day', called: '손님의 생일' }, { label: '장날', icon: '🧺', weekday: '일', nth: -1, mini: true }, { id: 'born_day', label: '앤 생일', kind: 'birthday', on: 'born', first: '앤 탄생' }, { id: 'hundred', label: '앤 100일', kind: 'birthday', on: 'born', plus: 100, lead: { label: '준비', days: 3 } }],
  counts: [{ label: '임대료', icon: '🧾', in: '3', every: 7, when: 'gold >= 0' }], picks: [{ var: 'my_day', label: '내 생일', icon: '🎂', year: false, when: 'gold >= 0' }], peek: { days: 3, icon: 'ahead == 0 ? "☀️" : ""' } };
FEAT.party.tabs.push({ id: 'cal', label: '달력', icon: '📅', panel: 'calendar' });
// 주간 신문의 칸 전부 (v1.74.0)
FEAT.gazette = { on: true, name: '주간 우유골', motto: '골목 소식 {gold}', by: '이발소 2층', day: '월', when: 'gold >= 0', desk: '골목의 신문', facts: ['돈 {gold}'], topics: ['고양이', '간판', '솜씨'], columns: [{ title: '살림', ask: '값을 풀어 쓴다', every: true }, { title: '편지', ask: '이웃의 편지' }],
  boards: [{ title: '골목', look: 'strip', when: 'gold >= 0', rows: [{ label: '돈', value: '{gold}', note: '▲', tone: 'up', when: 'gold >= 0' }] }], photos: [{ name: '가게', img: 'bg.shop', when: 'gold >= 0' }], briefs: 2, ads: 1, keep: 4, tell: true };
FEAT.party.tabs.push({ id: 'paper', label: '신문', icon: '📰', panel: 'gazette' });
// 놀이판의 칸 전부 (v1.79.0)
FEAT.vars = [...FEAT.vars, { id: 'play_line', label: '놀이 결과', type: 'text', init: '', quiet: true }];
FEAT.arcade = { on: true, label: '놀이방', when: 'gold >= 0', closed: '문 닫음 {gold}', key: 'gold', item: '{gold >= 0 ? "체스판" : ""}', seats: ['앤', '{gold >= 0 ? "벤" : ""}'], invite: 'gold >= 0', uninvited: '둘이서 노는 판 {gold}', me: '손님', stand: 0.6, table: 3, result: 'play_line', tell: '다음 글에 실려요 {gold}',
  shelf: [{ name: '체스판', icon: '♟️', when: 'gold >= 0', games: ['chess', 'omok', 'fleet'], note: '말이 하나 모자라다 {gold}' }, { name: '윷', note: '화면 없이' }],
  people: [{ name: '앤', when: 'gold >= 0', color: '#e46a8d', skill: 0.6, skills: { chess: 0.8 }, nerve: 0.4, leak: 0.7, bluff: 0.1, fit: '주포', look: { hair: '#3a2b36', style: 'twin', suit: '#3b3550', trim: '#f4e3ea', skin: '#ffe0cf', deco: '#3f7bff' }, faces: { calm: 'ann.default', good: 'ann.smile' }, x: 51, y: 20, lines: { start: ['살살 해 줘.'], win: ['이겼다!'] } }, { name: '벤' }] };
FEAT.party.tabs.push({ id: 'play', label: '놀이방', icon: '🕹️', panel: 'arcade' });
module.exports = { MAIN, PLAIN, LIVE, FEAT };
