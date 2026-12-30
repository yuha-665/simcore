'use strict';
// 🚀 행성 여행과 축제 — 2부의 둘째와 셋째 단계. 다섯 곳 · 뱃삯 · 그곳의 밤 · 여행 수첩 · 다섯 축제 · 간판. schema.js가 부른다. 설계: docs/design-바이오로이드-행성-시장.md §5 · §6, 숫자는 numbers.js의 voyage
//
// - 점유율의 첫 목표를 채운 지역에 간다. 월~토 정오 전에, 한 주에 한 번. 한 사람에서 세 사람까지 골라서, 또는 다 같이. 간 사람은 그날 일을 쉰다(지난 하루 '여행').
// - 데려간 식구가 셋까지면 하루 마감을 누를 때 그곳의 밤이 먼저 온다(끼어들기). 한 번 더 누르면 밤배로 돌아와 이튿날 아침 숙소에서 깬다. 그보다 많으면 한 번에 돌아온다.
// - 오르는 것과 밤은 고른 방법이 아니라 간 사람 수(vy_num)로 정한다 — 식구가 둘셋인 판에서 '다 같이'가 골라 간 것보다 못하지 않게. 둘만의 일(약속 · 질투)은 한 사람만 데려갔을 때다.
// - 다른 행성은 여행 단추로만 열린다. 여행 중에는 장소를 아무도 못 옮긴다(schema.js의 updater) — 그곳에도 광장과 숙소와 창고가 있어 정제소의 것과 헷갈린다. 먼저 돌아오는 것도 단추로 한다.
// - 축제는 행성마다 한 해에 두 주(SPOTS의 fest). 그 사이에 가면 저절로 축제날이다(vy_fest) — 그림 · 닿는 시각 · 있는 일이 바뀌고 도장이 하나 더 찍힌다. 밀브룩의 축제(days.js의 fest)와는 다른 일이다.
// - 달력에는 id 없이 적는다. id가 있으면 day_id가 두 주 내내 차서 랜덤 사건과 찾아오기와 1부의 막이 다 멈춘다. 열려 있는지는 달과 날로 따로 센다(vf_now).
// - 축제마다 큰 간판 하나. 두면 그곳의 경쟁 회사 것이고, 사면 올해는 정제소의 것이다. 안 가고도 살 수 있다.
// - 밀브룩에 소형 우주항이 서 있으면(vy_port) 거기서 떠나고 뱃삯이 V.port%만큼 싸다(rev 60). 없으면 이웃 섹터의 이착륙장까지 나가서 탄다.
// - 안 가도 손해는 없다. 글은 무슨 일이 있었는지만 적는다 — 대사와 매니저의 반응은 이야기의 몫이다(date.js와 같다).
// - 지역과 회사의 이름은 planet.js의 REGIONS, 여기는 그 지역에서 내리는 곳. at은 장소 변수의 값이라 하던 판이 있으면 바꾸지 않는다.
const T = require('./numbers'), TOWN = require('./village'), { COMPANY } = require('./story'), { REGIONS, STEP, HALF, won3 } = require('./planet'), V = T.voyage, Q = JSON.stringify;
const EMPTY = '비움', ALL = '다 같이', TRIP = '여행';
const batchim = (s) => (s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0, wa = (s) => s + (batchim(s) ? '과' : '와'), won = (n) => n.toLocaleString('en-US'), PORT = '소형 우주항';

// at 내리는 곳, w 배경 그림 낱말(bg.<w>.<시간>.clear), tune 그곳의 낮과 저녁에 흐르는 곡(밤은 밤 곡 그대로 — 유저가 고름 2026-12-29, 소리/배경음악-주문서.md), map 여행 지도에서 그 행성의 가운데와 반지름(%) — 그림 map_planets를 재서 적었다
// fest 축제 — from [달, 날]부터 두 주, spot 열리는 자리, hour 닿는 시각(그림에 맞춘다), all 그림을 밤까지 쓴다(아니면 저녁 여덟 시부터 그곳의 밤 그림), tune 곡(들뜬 축제 bgm_fest · 고요한 축제 bgm_fest_calm), board 큰 간판이 걸리는 데, see 어떤 축제인가, late 축제가 끝난 뒤, tales 거기서 있는 일 셋
// see 어떤 곳인가, dusk 그곳의 밤, tales 거기서 있는 일 셋(하나를 굴린다. 둘이 가도 다 같이 가도 맞는 말로, 날씨 · 계절 · 시각과 어긋날 말은 빼고)
const SPOTS = {
  veldra: { at: '벨드라 교역소', w: 'veldra_south', tune: 'bgm_veldra', map: [13.2, 67.2, 6.6, 11.8],
    see: '벨드라 남쪽의 큰 교역소 앞마당이다. 나무로 짠 곡물 저장고가 줄지어 서 있고, 그 뒤로 밀밭이 지평선까지 이어진다. 밀브룩보다 넓고 휑하다.', dusk: '마당의 등 몇 개와 창고의 창 하나에만 불이 들어오고, 고리 행성이 밀밭 위로 크게 떠 있다.',
    tales: ['저장고 꼭대기의 난간에 올라 밀브룩이 어느 쪽인지 찾아봤다.', '낡은 트럭의 시동이 안 걸려 다 같이 뒤에서 밀어 줬다.', '교역소 사람이 정제소의 병을 알아보고 말을 걸어왔다.'],
    fest: { name: '바람개비 들판제', icon: '🌬️', from: [6, 1], spot: '바람개비 들판', hour: 17, tune: 'bgm_fest', board: '큰 풍차의 돛',
      see: '교역소 뒤의 놀리는 들판이 바람개비로 뒤덮였다. 언덕 너머까지 색색의 바람개비가 한꺼번에 돌고, 큰 나무 풍차가 그 위로 솟았다. 오는 사람마다 하나씩 만들어 빈자리에 꽂는 것이 이 축제의 전부다.', late: '해가 지자 들판에는 바람개비 도는 소리만 남았다. 사람들은 교역소 마당으로 돌아와 등 밑에서 늦은 끼니를 나눈다.',
      tales: ['만든 바람개비가 안 돌아 몇 번이나 날개를 다시 접었다.', '꽂을 자리를 찾아 걷다가 언덕 꼭대기까지 올라갔다.', '작년에 꽂힌 바람개비에서 누가 적어 둔 소원을 읽었다.'] } },
  ring: { at: '정거장 전망 복도', w: 'ring_station', tune: 'bgm_ring', map: [29.3, 35.4, 9.8, 17.3],
    see: '고리 행성 곁에 떠 있는 낡은 정거장의 긴 전망 복도다. 한쪽 벽이 통째로 창이라 고리 행성과 부두에 묶인 화물선이 보이고, 긴 의자에서 뱃사람들이 배를 기다린다.', dusk: '천장의 등이 꺼지고 바닥의 작은 등만 남는다. 창밖의 고리 행성이 복도를 희미하게 비춘다.',
    tales: ['고리가 어느 쪽으로 도는지를 두고 내기를 했다.', '배를 기다리던 뱃사람이 먼 항로의 이야기를 들려줬다.', '바닥이 낮게 울릴 때마다 창밖에 배가 한 척씩 들어왔다.'],
    fest: { name: '고리 건너기', icon: '💫', from: [7, 6], spot: '불을 끈 전망 복도', hour: 13, all: true, tune: 'bgm_fest_calm', board: '복도 입구에 하나만 켜 두는 등간판',
      see: '정거장이 고리에 가장 가까이 지나는 두 주다. 복도의 등을 모두 끄고, 얼음 알갱이가 빛을 내며 창밖을 흐르는 것을 다 같이 말없이 본다. 긴 의자에는 담요와 작은 유리 등이 놓여 있다.', late: '사람들이 하나둘 돌아가고 복도가 더 조용해졌다. 얼음 알갱이는 여전히 창밖을 지나간다.',
      tales: ['큰 얼음 조각이 창에 바싹 붙어 지나가 모두 숨을 멈췄다.', '담요 한 장을 나눠 덮고 알갱이의 빛깔을 하나씩 세었다.', '불을 켜려던 뱃사람이 온 복도의 눈총을 받고 손을 내렸다.'] } },
  torva: { at: '토르바 돔 광장', w: 'torva', tune: 'bgm_torva', map: [45.3, 69.1, 5.5, 9.8],
    see: '광산 위성의 유리 돔 안에 있는 마을 광장이다. 붉은 벽돌집이 다닥다닥 붙어 있고, 큰 바퀴가 달린 승강기 탑이 그 위로 솟았다. 돔 밖은 붉은 벼랑과 검은 하늘이다.', dusk: '돔의 조명이 꺼지고 집집의 창과 줄에 매단 작은 등에 불이 들어온다. 유리 너머로 별이 또렷하다.',
    tales: ['몸이 가벼워 한 걸음이 두 걸음처럼 나갔다.', '교대를 마친 광부들이 정제소의 병을 들어 보이며 알은체를 했다.', '창가의 화분에 물을 주던 할머니가 꽃 한 송이를 꺾어 줬다.'],
    fest: { name: '첫 쇳물 축제', icon: '🔔', from: [2, 15], spot: '쇳물 광장', hour: 19, all: true, tune: 'bgm_fest', board: '도가니 위의 현판',
      see: '광산이 쉬는 두 주에 여는 축제다. 승강기 탑 아래의 낡은 도가니에서 그해 첫 쇳물을 부어 작은 종을 만든다. 광장에는 지난 해들의 종이 줄줄이 걸려 있고, 새 종이 식으면 다 같이 한 번 울린다.', late: '도가니의 불이 사그라들고 긴 상에는 잔만 남았다. 지나가던 사람이 건드린 종이 가끔 혼자 울린다.',
      tales: ['부은 종의 소리가 조금 탁해서 오히려 금방 알아들을 수 있었다.', '식기를 못 기다리고 손을 뻗다가 두꺼운 장갑을 얻어 꼈다.', '온 광장의 종이 한꺼번에 울려 서로의 말이 하나도 안 들렸다.'] } },
  linea: { at: '리네아 산책로', w: 'linea', tune: 'bgm_linea', map: [61.1, 35.7, 7.5, 13.3],
    see: '바다뿐인 휴양 행성의 물가 산책로다. 물 위에 둥근 지붕의 손님 집들이 떠 있고, 얕은 물은 바닥의 모래가 비칠 만큼 맑다.', dusk: '달 둘이 잔잔한 바다에 뜨고 산책로를 따라 등이 켜진다. 물 위의 집마다 불빛이 번진다.',
    tales: ['신을 벗어 들고 얕은 물을 따라 걸었다.', '이름 모를 물고기가 발목 사이로 자꾸 지나갔다.', '손님 집의 식탁에 오른 정제소의 작은 병을 찾아냈다.'],
    fest: { name: '등불 밀물', icon: '🏮', from: [8, 18], spot: '등불이 뜬 산책로', hour: 20, all: true, tune: 'bgm_fest_calm', board: '선착장에 띄우는 가장 큰 등불',
      see: '물결이 파랗게 빛나는 철의 밤 축제다. 산책로에 모인 사람들이 종이 등불을 물에 띄우면 밀물이 그것을 안고 먼바다로 데려간다. 등불의 주황빛과 파도의 파란빛이 물 위에서 섞인다.', late: '띄운 등불이 까마득한 점이 될 때까지 산책로의 등은 꺼지지 않는다. 파도가 부서질 때마다 발밑이 파랗게 환해진다.',
      tales: ['띄운 등불이 자꾸 제자리로 돌아와 물가를 따라 한참 쫓아갔다.', '젖은 모래를 밟을 때마다 발자국이 파랗게 빛났다가 사라졌다.', '등불에 적을 말을 못 정해 남들이 다 띄울 때까지 들고 있었다.'] } },
  core: { at: '코어 월드 상점 거리', w: 'core_world', tune: 'bgm_core', map: [83.6, 66.4, 6.6, 11.8],
    see: `도시가 행성을 통째로 덮은 곳의 상점 거리다. 유리 탑 사이로 구름다리가 겹겹이 걸려 있고, 길 건너에는 ${COMPANY}의 푸른 본사가 서 있다.`, dusk: '가게마다 금빛 불이 켜지고, 까마득한 위로 작은 배들의 불빛이 줄지어 흐른다.',
    tales: ['진열장의 값표를 읽다가 서로 얼굴만 봤다.', '고개를 젖히고 탑의 꼭대기를 찾다가 길을 잃을 뻔했다.', '맞은편 본사에서 나온 사람이 정제소의 가게로 들어가는 것을 봤다.'],
    fest: { name: '만물 박람회', icon: '🎪', from: [11, 24], spot: '박람회장', hour: 13, tune: 'bgm_fest', board: '박람회장 천장의 큰 깃발',
      see: `온 항로의 물건이 모이는 유리 지붕의 박람회장이다. 행성마다 제 전시관을 세우고 맛보기를 권한다. 가장 큰 전시관은 ${COMPANY}의 것이고, 한쪽 끝에는 정제소의 병을 올린 작은 나무 판매대가 있다.`, late: '폐장 종이 울려 박람회장을 나왔다. 상점 거리에는 양손에 꾸러미를 든 사람들이 아직 가득하다.',
      tales: ['쓸모를 알 수 없는 기계의 시연을 끝까지 지켜보고도 여전히 몰랐다.', '맛보기를 하나씩 받다가 어느새 배가 불렀다.', '정제소의 판매대 앞에 줄이 생겨 잠시 병을 날랐다.'] } },
};
// 달과 날로 세는 두 주 — [달, 날]에서 off일 뒤부터 n일. 2월은 늘 28일까지만 센다(윤날이 끼지 않는 자리에만 축제를 둔다). say 끝나는 날
const MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], dayAt = ([m, d], off) => { for (d += off; d < 1; ) { m = (m + 10) % 12 + 1; d += MONTH[m - 1]; } for (; d > MONTH[m - 1]; m = m % 12 + 1) d -= MONTH[m - 1]; return [m, d]; };
const during = (from, off, n) => { const [a, b] = dayAt(from, off), [c, d] = dayAt(from, off + n - 1); return a === c ? `(month == ${a} and dom >= ${b} and dom <= ${d})` : `((month == ${a} and dom >= ${b}) or (month == ${c} and dom <= ${d}))`; }, dayText = ([m, d]) => `${m}월 ${d}일`;
// vq 그 축제를 마지막으로 본 해, vp 처음 본 날(축제 도장), vg 간판을 건 횟수. shown 축제 그림을 쓰는 때
const F = V.fest, PLACES = REGIONS.map((r) => {
  const x = SPOTS[r.id], f = x.fest, fest = { ...f, when: during(f.from, 0, F.days), soon: during(f.from, -F.soon, F.days + F.soon), start: dayText(f.from), end: dayText(dayAt(f.from, F.days - 1)), sign: F.sign[r.id] };
  return { ...r, ...x, fest, fare: V.fare[r.id], low: Math.round(V.fare[r.id] * (100 - V.port) / 100), n: `vs_${r.id}`, memo: `vd_${r.id}`, vq: `vq_${r.id}`, vp: `vp_${r.id}`, vg: `vg_${r.id}`, can: `${r.sh} >= ${STEP}`, shown: `(vy_fest${f.all ? '' : ' and hour >= 5 and hour < 20'})` };
});
/** 달력에 적을 날 — 첫날 한 칸에 이름, 열려 있는 두 주는 칸 구석의 그림으로. id를 안 적는 까닭은 위에 */
const MARKS = PLACES.flatMap((p) => [
  { icon: p.fest.icon, label: p.fest.name, kind: 'festival', month: p.fest.from[0], dom: p.fest.from[1], when: 'pl_on', note: `${p.name}의 축제. ${p.fest.end}까지 두 주 동안 열린다`, perks: [`점유율 ${STEP / HALF}%를 채웠으면 여행으로 갈 수 있다 — 기분 +${F.mood} 더 · 수첩에 축제 도장`] },
  { icon: '🎆', label: '행성 축제 기간', month: p.fest.from[0], dom: p.fest.from[1], days: F.days, mini: true, when: 'pl_on' },
]);

/** 여행 온 사람들 가운데 있는가 — x는 이름이 나오는 식 */
const aboard = (x) => `(vy_with == ${Q(ALL)} or vy_with == ${x} or vy_with2 == ${x} or vy_with3 == ${x})`;
/** 오늘 여행을 간 사람인가 — 하루 마감과 다른 모듈(folk · bond · work)이 읽는다 */
const gone = (p) => `(vy_day != "" and ${aboard(Q(p.name))} and ${p.id}_down == 0 and not ${p.id}_tank)`;
/** 지금 매니저와 같은 곳에 있을 수 있는 사람 — 여행 중이면 같이 간 사람뿐 */
const near = (p) => `(vy_on == "" or ${gone(p)})`;

/** @param h { people, int, Q1, SUN, folk 식구 사이의 사건(folk.js) — 누구와 따로 나갔는지와 약속을 거기서 센다, lit: { led, board, boards } } */
function buildVoyage({ people, int, Q1, SUN, folk, lit }) {
  const { board, boards } = lit, set = (id, expr) => ({ set: id, expr: String(expr) }), text = (id, label) => ({ id, label, type: 'text', init: '', maxLength: 80, ...Q1 }), bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 });
  const by = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other)), at = (x, f, other = '""') => by(x, PLACES.map((p) => [p.name, f(p)]), other);
  const well = (p) => `(${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank)`, picked = (x) => `(vy_who == ${x} or vy_p2 == ${x} or vy_p3 == ${x})`, goes = (p) => `(${well(p)} and (vy_who == ${Q(ALL)} or ${picked(Q(p.name))}))`, sum = (l) => l.map((x) => `(${x} ? 1 : 0)`).join(' + ');
  // 골라 가서 남은 식구가 있나(셋뿐인 판에서 셋을 다 고르면 없다), 그곳의 밤을 보내나. tier 사람 수로 정하는 것 셋 — 한 사람 · 셋까지 · 그보다 많이
  const chose = `vy_with != ${Q(ALL)} and vy_num < joined`, late = `vy_num <= ${V.few.upto}`, solo = `(vy_who != ${Q(EMPTY)} and vy_who != ${Q(ALL)})`, tier = (n, [a, b, c]) => `(${n} <= 1 ? ${a} : (${n} <= ${V.few.upto} ? ${b} : ${c}))`, TIERS = [V.two, V.few, V.all];
  const list = (a, b, c) => `${a} + (${b} != "" ? " · " + ${b} : "") + (${c} != "" ? " · " + ${c} : "")`, last = `(vy_with3 != "" ? vy_with3 : (vy_with2 != "" ? vy_with2 : vy_with))`;
  /** 한 사람 왕복 뱃삯 — 우주항이 서 있으면 싼 값 */
  const fare = (x) => `(vy_port ? ${at(x, (p) => p.low, 0)} : ${at(x, (p) => p.fare, 0)})`;
  const minutes = (h) => `${h} * 60 - hour * 60 - minute`, names = (f) => PLACES.map((p, i) => `(${f(p)} ? ${i ? `(${PLACES.slice(0, i).map(f).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ');

  const vars = [
    { id: 'vy_who', label: '여행 — 누구와', type: 'enum', enum: [EMPTY, ALL, ...people.map((p) => p.name)], init: EMPTY, ...Q1 },
    ...[['vy_who2', '또 누구와'], ['vy_who3', '한 사람 더']].map(([id, label]) => ({ id, label: `여행 — ${label}`, type: 'enum', enum: [EMPTY, ...people.map((p) => p.name)], init: EMPTY, ...Q1 })),
    { id: 'vy_to', label: '여행 — 어디로', type: 'enum', enum: PLACES.map((p) => p.name), init: PLACES[0].name, ...Q1 },
    // vy_on 지금 와 있는 지역, vy_day 오늘 간 지역(먼저 돌아와도 그날은 남는다), vy_went 어제 간 지역. vy_with '다 같이'이거나 데려간 사람, 더 있으면 with2 · with3, vy_num 데려간 사람 수
    text('vy_on', '여행 중인 지역'), text('vy_day', '오늘 여행한 지역'), text('vy_went', '어제 여행한 지역'), text('vy_with', '여행을 같이 간 사람'), text('vy_with2', '여행을 같이 간 둘째'), text('vy_with3', '여행을 같이 간 셋째'), int('vy_num', '여행에 데려간 식구 수', 1, 0, 99, Q1),
    bool('vy_new', '여행의 첫 장면'), bool('vy_dark', '그곳의 밤을 맞음'), bool('vy_first', '처음 가는 지역'), bool('vy_week', '이번 주에 여행함'), bool('vy_back', '여행에서 돌아온 아침'), int('vy_no', '여행에서 있는 일', 1, 1, 3, Q1), int('voyages', '여행한 날', 0, 0, 9999, Q1),
    ...PLACES.flatMap((p) => [int(p.n, `${p.name}에 간 횟수`, 0, 0, 999, Q1), text(p.memo, `${p.name} 도장`)]),
    // 축제 — vy_fest 오늘 간 곳이 축제였다, vf_saw 어제 본 축제, vf_sign 올해 간판을 건 지역, vf_news 간판 소식(다음 월요일 신문까지), vf_bought 간판을 산 날, vf_tour 한 번 켜지면 그대로다(증서가 한 번만 나오게). vb_ 일요일 밤에 오를 점유율(두 배, planet.js가 더한다)
    bool('vy_fest', '축제에 간 여행'), bool('vf_tour', '다섯 축제를 다 보고 돌아옴'), text('vf_saw', '어제 본 축제'), text('vf_sign', '올해 정제소의 간판이 걸리는 지역'), text('vf_news', '간판 소식'), int('vf_bought', '간판을 산 날', 0, 0, 999999, Q1),
    ...PLACES.flatMap((p) => [int(p.vq, `${p.fest.name}에 마지막으로 간 해`, 0, 0, 99999, Q1), text(p.vp, `${p.fest.name} 도장`), int(p.vg, `${p.fest.name}에 간판을 건 횟수`, 0, 0, 999, Q1), int(p.vb, `${p.fest.name} 간판이 올릴 점유율(두 배)`, 0, 0, STEP, Q1)]),
  ];

  const derived = [
    { id: 'vy_n', label: '여행을 갈 수 있는 식구 수', expr: sum(people.map(well)), format: '{v}명' },
    // 고른 둘째와 셋째 — 앞 칸이 비었거나 다 같이면 뒤 칸은 안 센다(칸도 안 보인다)
    { id: 'vy_p2', label: '여행을 갈 둘째', expr: `${solo} and vy_who2 != ${Q(EMPTY)} ? vy_who2 : ""` }, { id: 'vy_p3', label: '여행을 갈 셋째', expr: `vy_p2 != "" and vy_who3 != ${Q(EMPTY)} ? vy_who3 : ""` },
    { id: 'vy_count', label: '여행을 갈 식구 수', expr: sum(people.map(goes)), format: '{v}명' }, { id: 'vy_pick', label: '여행을 갈 사람', expr: `vy_who == ${Q(EMPTY)} ? "" : ${list('vy_who', 'vy_p2', 'vy_p3')}` },
    { id: 'vy_gain', label: '여행에서 오르는 것', expr: tier('vy_count', TIERS.map((t, i) => Q(`${i ? '모두 ' : ''}기분 +${t.mood} · 친밀도 +${t.int}${i < 2 ? ', 그곳의 밤까지' : ''}`))) },
    { id: 'vy_port', label: '밀브룩의 우주항에서 떠남', expr: TOWN.openWhen(TOWN.LIST.find((p) => p.name === PORT)) },
    { id: 'vy_cost', label: '뱃삯', expr: `${fare('vy_to')} * (1 + max(1, vy_count))`, format: '{v}cr' },
    { id: 'vy_names', label: '여행을 같이 간 사람들', expr: `vy_with == ${Q(ALL)} ? ${Q(ALL)} : ${list('vy_with', 'vy_with2', 'vy_with3')} + ${by(last, people.map((p) => [p.name, Q(wa(p.name).slice(-1))]), '""')}` },
    { id: 'vy_along', label: '누구와 온 여행인가', expr: `vy_with == ${Q(ALL)} ? "정제소 식구들과 다 같이" : vy_names + (vy_num <= 1 ? " 단둘이" : (vy_num == 2 ? " 셋이서" : " 넷이서"))` },
    { id: 'vy_been', label: '다녀온 지역', expr: names((p) => `${p.n} > 0`) },
    { id: 'vy_stamps', label: '여행 수첩의 도장', expr: sum(PLACES.map((p) => `${p.n} > 0`)) },
    { id: 'vy_next', label: '갈 수 있는데 아직 안 가 본 지역', expr: PLACES.reduceRight((rest, p) => `(${p.can} and ${p.n} == 0 ? ${Q(p.name)} : ${rest})`, '""') },
    { id: 'vy_mood', label: '여행 기분', expr: `${tier('vy_num', TIERS.map((t) => t.mood))} + (vy_first ? ${V.first} : 0) + (vy_fest ? ${F.mood} : 0)` },
    // 축제 — vf_now 지금 축제가 열려 있는 지역(아직 못 가는 곳이어도), vf_go 그중 갈 수 있는 곳, vf_sale 간판 자리가 나와 있는 곳(한 주 앞부터 끝나는 날까지)
    { id: 'vf_now', label: '축제가 열려 있는 지역', expr: `pl_on ? ${PLACES.reduceRight((rest, p) => `(${p.fest.when} ? ${Q(p.name)} : ${rest})`, '""')} : ""` },
    { id: 'vf_go', label: '갈 수 있는 축제의 지역', expr: at('vf_now', (p) => `(${p.can} ? ${Q(p.name)} : "")`) },
    { id: 'vf_sale', label: '간판 자리가 나온 지역', expr: `pl_on ? ${PLACES.reduceRight((rest, p) => `(${p.fest.soon} and ${p.can} ? ${Q(p.name)} : ${rest})`, '""')} : ""` },
    { id: 'vf_key', label: '간판 자리(표)', expr: '"" + year + vf_sale' },
    { id: 'vf_seen', label: '올해 그 축제에 다녀옴', expr: at('vf_go', (p) => `${p.vq} == year`, 'false') },
    { id: 'vf_cost', label: '간판 값', expr: at('vf_sale', (p) => { const l = Array.from({ length: 13 }, (_, n) => Math.round(p.fest.sign * F.up ** n / 50) * 50); return `round(${l.slice(0, -1).reduceRight((rest, x, n) => `(${p.vg} == ${n} ? ${x} : ${rest})`, String(l.at(-1)))} * (100 - fame_off) / 5000) * 50`; }, 0), format: '{v}cr' },   // 명성의 뒤 등급이면 이름값만큼 싸다(planet.js의 fame_off) — 50cr 단위로
    { id: 'vf_room', label: '간판이 올릴 점유율(두 배)', expr: at('vf_sale', (p) => `max(0, min(${F.share * HALF}, ${p.br} * ${STEP} - ${p.sh}))`, 0) },
    { id: 'vf_stamps', label: '여행 수첩의 축제 도장', expr: sum(PLACES.map((p) => `${p.vp} != ""`)) },
    { id: 'vf_signs', label: '간판을 걸어 본 축제', expr: sum(PLACES.map((p) => `${p.vg} > 0`)) },
    { id: 'vf_why', label: '간판을 못 거는 까닭', expr: [['vf_sale == ""', '"지금은 나온 자리가 없다"'], ['vf_sign == vf_sale', '"올해는 정제소의 간판이 걸린다"'], ['relief_owed > 0', '"협동조합에 진 외상부터 갚는다"'], ['credits < vf_cost', '"돈이 모자란다"']].reduceRight((rest, [when, say]) => `(${when} ? ${say} : ${rest})`, '""') },
    { id: 'vy_tale', label: '여행에서 있은 일', expr: at('vy_day', (p) => { const one = (l) => { const [a, b, c] = l.map(Q); return `(vy_no == 1 ? ${a} : (vy_no == 2 ? ${b} : ${c}))`; }; return `(vy_fest ? ${one(p.fest.tales)} : ${one(p.tales)})`; }) },
    // 못 떠나는 까닭 — 비어 있으면 떠날 수 있다. 앞의 것은 오늘의 사정, 뒤의 것은 고른 것의 사정
    { id: 'vy_why', label: '여행을 못 가는 까닭', expr: [
      ['vy_on != ""', '"지금 " + vy_on + "에 와 있다"'], ['vy_day != "" or vy_week', '"이번 주에는 이미 다녀왔다. 배편은 한 주에 한 번이다"'], [SUN, '"일요일은 장이 서는 날이라 자리를 못 비운다"'],
      ['fest or day_kind == "festival"', '"오늘은 밀브룩에 축제가 있다"'], ['party_due or ye_due', '"오늘 저녁에는 휴게실에 다 같이 모이기로 했다"'], ['my_due', '"오늘은 어쩐지 식구들이 못 가게 붙잡는다"'],
      ['snow_shut', '"눈에 길이 막혔다"'], ['storm_on', '"폭우라 배가 안 뜬다"'], ['cast_on', '"방송 중이다"'], ['date_day != ""', '"오늘은 데이트를 다녀왔다"'], ['pair_day != ""', '"오늘 일을 벌써 시작했다"'], ['away', '"정제소로 돌아가야 한다"'],
      [`hour >= ${V.until} or hour < 5`, `"너무 늦었다. 배는 정오 전에 뜬다"`], ['relief_owed > 0', '"협동조합에 진 외상부터 갚는다"'],
      [`vy_who == ${Q(EMPTY)}`, '"누구와 갈지 고른다"'], ['vy_p2 != "" and (vy_p2 == vy_who or vy_p2 == vy_p3 or vy_p3 == vy_who)', '"같은 사람을 두 번 골랐다"'], ['bond_ask != "" and (vy_count > 1 or bond_ask != vy_who)', '"다음 입력은 " + bond_ask + "의 이야기다"'], [`not ${at('vy_to', (p) => `(${p.can})`, 'false')}`, `"점유율 ${STEP / HALF}%를 채운 곳부터 갈 수 있다"`],
      [`vy_who == ${Q(ALL)} and vy_n < 2`, '"갈 수 있는 식구가 둘은 되어야 다 같이 간다"'], [people.map((p) => `(${picked(Q(p.name))} and not ${well(p)})`).join(' or '), people.reduceRight((rest, p) => `(${picked(Q(p.name))} and not ${well(p)} ? ${Q(`${p.name}${batchim(p.name) ? '은' : '는'} 쉬어야 한다`)} : ${rest})`, '""')], ['credits < vy_cost', '"뱃삯이 모자란다"'],
    ].reduceRight((rest, [when, say]) => `(${when} ? ${say} : ${rest})`, '""') },
  ];

  const TOUR = set('vf_tour', `vf_tour or vf_stamps == ${PLACES.length}`);   // 정제소로 돌아오는 자리마다
  const actions = [{
    id: 'vy_go', label: '🚀 여행 떠나기', mode: 'oneshot', when: 'vy_why == ""', inject: '[여행] 협동조합의 화물선을 얻어 타고 정제소를 떠났다 — 누구와 어디에 닿았는지, 그곳이 어떤 날인지는 [여행 중]에 적힌 대로다. 그곳에 닿아 처음 둘러보는 장면부터 쓴다.',
    effects: [
      ...people.map((p) => set(`${p.id}_int`, `${goes(p)} ? min(${T.bond.top}, ${p.id}_int + ${tier('vy_count', TIERS.map((t) => t.int))}) : ${p.id}_int`)),
      ...folk.out('(vy_count == 1 ? vy_who : "")', 'vy_to', 'vy_count == 1'),   // 약속과 질투는 단둘이 간 것만
      set('credits', 'credits - vy_cost'), set('wk_etc', 'wk_etc - vy_cost'),
      set('vy_first', at('vy_to', (p) => `(${p.n} == 0)`, 'false')),
      ...PLACES.flatMap((p) => [set(p.memo, `vy_to == ${Q(p.name)} and ${p.n} == 0 ? year + "년 " + month + "월 " + dom + "일 · " + vy_pick : ${p.memo}`), set(p.n, `${p.n} + (vy_to == ${Q(p.name)} ? 1 : 0)`)]),
      // 축제가 열려 있는 두 주에 갔으면 축제날이다
      set('vy_fest', 'vf_now != "" and vf_now == vy_to'), ...PLACES.flatMap((p) => { const here = `vy_fest and vy_to == ${Q(p.name)}`; return [set(p.vp, `${here} and ${p.vp} == "" ? year + "년 " + month + "월 " + dom + "일 · " + vy_pick : ${p.vp}`), set(p.vq, `${here} ? year : ${p.vq}`)]; }),
      set('voyages', 'voyages + 1'), set('vy_no', 'rand(1, 3)'), set('vy_new', 'true'), set('vy_dark', 'false'), set('vy_week', 'true'),
      set('free_who', `free_who != "" and (vy_who == ${Q(ALL)} or ${picked('free_who')}) ? "" : free_who`),   // 오늘 스스로 방송을 켜겠다던 사람이 같이 가면 방송은 없다
      set('vy_num', 'vy_count'), set('vy_with2', 'vy_p2'), set('vy_with3', 'vy_p3'), set('vy_with', 'vy_who'), set('vy_day', 'vy_to'), set('vy_on', 'vy_to'), set('location', at('vy_to', (p) => Q(p.at), 'location')), set('skip_min', `max(0, ${minutes(`(vy_fest ? ${at('vy_to', (p) => p.fest.hour, V.arrive)} : ${V.arrive})`)})`), ...['vy_who', 'vy_who2', 'vy_who3'].map((id) => set(id, Q(EMPTY))),   // 다음에 또 고른다 — 큰돈이 드는 단추라 눌러 둔 채로 두지 않는다
    ],
  }, {
    // 장소를 못 옮기는 동안 유저가 먼저 돌아가고 싶을 때
    id: 'vy_home', label: '🛬 먼저 돌아오기', mode: 'oneshot', when: 'vy_on != ""', inject: '[귀환] 저녁 배를 타고 먼저 돌아왔다 — 배에서 내려 정제소의 진입로로 걸어 들어오는 장면부터 쓴다.',
    effects: [TOUR, set('vy_on', '""'), set('vy_dark', 'false'), set('location', '"진입로"'), set('skip_min', `hour >= 5 and hour < ${V.home} ? ${minutes(V.home)} : 0`)],
  }, {
    // 🪧 축제의 큰 간판 — 안 가고도 산다. 점유율은 일요일 밤에 같이 오른다(planet.js)
    id: 'vf_buy', label: '🪧 축제 간판 걸기', mode: 'oneshot', instant: true, when: 'vf_why == ""',
    inject: `[축제 간판] 협동조합을 거쳐 {vf_sign}의 축제 「{${at('vf_sign', (p) => Q(p.fest.name))}}」에서 제일 큰 간판 자리를 얻었다 — 올해는 {${at('vf_sign', (p) => Q(p.fest.board))}}에 정제소의 이름이 걸린다. {vy_on == vf_sign ? "" : "매니저가 그곳에 간 것은 아니다. "}평소의 하루가 먼저다.`,
    effects: [
      ...['credits', 'wk_etc'].map((id) => set(id, `${id} - vf_cost`)), ...PLACES.map((p) => set(p.vb, `vf_sale == ${Q(p.name)} ? ${F.share * HALF} : ${p.vb}`)),
      set('vf_news', at('vf_sale', (p) => Q(`${p.name}의 ${p.fest.name}`))), set('vf_bought', 'elapsed'), set('vf_sign', 'vf_sale'), ...PLACES.map((p) => set(p.vg, `${p.vg} + (vf_sign == ${Q(p.name)} ? 1 : 0)`)),
    ],
  }];

  // 하루 마감에 끼어든다 — 데려간 사람이 셋까지고, 아직 밤이 안 깊었으면 그곳의 밤부터. 한 번만
  const detours = [{
    when: `vy_on != "" and ${late} and not vy_dark and hour >= 5 and hour < ${V.night}`, effects: [set('vy_dark', 'true'), set('skip_min', minutes(V.night))],
    inject: '[여행지의 밤] 밤배가 뜨기까지 아직 시간이 남았다. 낮에 온 그곳이 밤이 됐다 — 어떤 밤인지는 [여행 중]에 적힌 대로다. {vy_num <= 1 ? "둘이" : "같이 온 사람들과"} 그 밤을 보내는 장면을 쓴다. 배에 오르거나 아침으로 넘기지 마라.',
  }];

  // 첫 장면에서만 하는 말을 거둔다. 사건으로 만들지 않는다 — 빨리 가기가 돌아온 아침에서 멈춘다(folk.js의 kin_news와 같다)
  const onTurn = [set('vy_new', 'false'), set('vy_back', 'false')];
  const events = [
    { id: 'vy_end', when: `vy_on != "" and not (${PLACES.map((p) => `location == ${Q(p.at)}`).join(' or ')})`, effects: [TOUR, set('vy_on', '""'), set('vy_dark', 'false')] },   // 다른 것이 장소를 옮겼으면 여행도 끝이다
  ];

  const spot = (p) => p.spots.slice(0, -1).reduceRight((rest, s, i) => `(${p.br} <= ${i + 1} ? ${Q(s)} : ${rest})`, Q(p.spots.at(-1)));
  const directives = [
    { id: 'voyaging', when: 'vy_on != ""', text: `[여행 중] 매니저는 {vy_along} {vy_on}에 와 있다. {vy_new ? (vy_port ? "밀브룩의 소형 우주항에서 화물선에 올라 왔다 — 집 앞에서 뜨는 배다. " : "협동조합 트럭으로 이웃 섹터의 이착륙장까지 나가 화물선을 얻어 타고 왔다. ") : ""}{vy_fest ? ${at('vy_on', (p) => Q(`오늘은 이곳의 축제날이다 — 「${p.fest.name}」. 지금 있는 곳은 ${p.fest.spot}. ${p.fest.see}`))} : "지금 있는 곳은 " + location + " — " + ${at('vy_on', (p) => Q(p.see))}} {vy_new ? "여기서 있는 일: " + vy_tale + " " : ""}{vy_fest ? ${at('vy_on', (p) => `(hour >= ${p.fest.all ? V.night : 20} or hour < 5 ? ${Q(`${p.fest.late} `)} : "")`)} : (hour >= 20 or hour < 5 ? ${at('vy_on', (p) => Q(`${p.dusk} `))} : "")}{vy_fest ? ${at('vy_on', (p) => `${Q(`축제의 제일 큰 간판(${p.fest.board})은 올해 `)} + (vf_sign == ${Q(p.name)} ? "정제소의 것이다 — 우리 병 그림이 걸려 있고, 지나가던 사람들이 올려다본다. " : ${Q(`${p.rival}의 것이다. `)})`)} : ""}정제소의 지점도 이곳에 있다({${at('vy_on', spot)}}). {${chose} ? "다른 식구는 정제소에서 평소대로 일하고 있어 이 자리에 없다." : "같이 온 사람은 현황에 여행 중이라고 적힌 식구뿐이다."} 뱃삯은 장부에서 이미 빠졌다. 현황의 날씨는 밀브룩의 것이니 여기서는 쓰지 않는다. 돌아가는 배는 밤에 뜬다. 언제 돌아갈지는 유저가 정하니 그때까지 이곳의 장면에 머문다.` },
    { id: 'voyage_back', when: 'vy_back', text: `[돌아온 아침] 어젯밤 {vy_went}에서 밤배를 타고 돌아와, 잠든 사이에 정제소에 닿았다. 어제는 {vy_along} 다녀온 여행이었다.{vf_saw != "" ? " 그곳에서는 축제가 열렸다 — 「" + vf_saw + "」." : ""}{${chose} ? " 남아 있던 식구들은 어땠는지 듣고 싶어 한다." : ""} 아침 장면은 숙소에서 시작한다.` },
  ];

  /** 하루 마감의 끝 — 밤배로 돌아온다 */
  const NIGHT = [TOUR, set('vy_went', 'vy_day'), set('vy_back', 'vy_on != ""'), set('vf_saw', `vy_fest ? ${at('vy_day', (p) => Q(p.fest.name))} : ""`), set('vf_sign', 'vf_sign == vf_sale ? vf_sign : ""'), set('vf_news', 'dow == 1 and vf_bought < elapsed ? "" : vf_news'), ...['vy_on', 'vy_day'].map((id) => set(id, '""')), ...['vy_new', 'vy_dark', 'vy_first', 'vy_fest'].map((id) => set(id, 'false')), set('vy_week', `${SUN} ? false : vy_week`)];

  // 📷 이튿날 아침의 사진 한 장 — 밤을 맞았으면 밤 그림. 같이 간 사람이 선다
  const paper = {
    id: 'voyage_photo', look: 'photo', after: ['sleep'], when: 'was_vy_day != ""', title: `{was_vy_fest ? ${at('was_vy_day', (p) => Q(p.fest.name))} : was_vy_day}`, sub: `{was_month}월 {was_dom}일 · {vy_names}`, note: '{was_vy_tale}',
    photo: { bg: `{was_vy_fest ? ${at('was_vy_day', (p) => Q(`bg.${p.w}_fest`))} : was_vy_dark ? ${at('was_vy_day', (p) => Q(`bg.${p.w}.night.clear`))} : ${at('was_vy_day', (p) => Q(`bg.${p.w}.day.clear`))}}`, people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `${p.id}_did == ${Q(TRIP)}`, by: `${p.id}_bond * 1000 + ${p.id}_int` }; }) },
  };

  // 🧾 일주 증서 — 다섯 축제를 다 보고 정제소로 돌아온 자리에서 한 번. 기한은 없다
  const tour = {
    id: 'voyage_tour', look: 'cert', when: 'vf_tour', title: '일주 증서', sub: '{year}년 {month}월 {dom}일 · 섹터 7 협동조합', text: '섹터 7 정제소의 매니저와 식구들', amount: '다섯 지역 · 다섯 축제',
    more: '들판의 바람개비에서 광산의 종소리까지, 항로를 한 바퀴 돌며 다섯 축제를 모두 보았음을 증명합니다. 다음 배편도 언제든 비워 두겠습니다.', sign: '섹터 7 협동조합 배편 담당', seal: '일주', stamp: [{ text: '완주' }],
  };

  // ── 태블릿 ── 여행 수첩(도장 다섯과 축제 도장 다섯) → 누구와 · 어디로 → 떠나기
  const stamp = (p) => `<div class="vy-s vy-${p.id} {${p.n} > 0 ? "vy-on" : (${p.can} ? "" : "vy-off")}"><i>${p.icon}</i><b>${p.name}</b><small>{${p.n} > 0 ? ${p.memo} + (${p.n} > 1 ? " · " + ${p.n} + "번" : "") : (${p.can} ? "아직 안 가 봤다" : ${Q(`🔒 점유율 ${STEP / HALF}%부터`)})}</small>`
    + `<em class="vy-f {${p.vp} != "" ? (${p.vg} > 0 ? "vy-seen vy-gold" : "vy-seen") : ""} {vf_now == ${Q(p.name)} ? "vy-live" : ""}"><b>${p.fest.icon} ${p.fest.name}</b><small>{vf_now == ${Q(p.name)} ? ${Q(`지금 열려 있다 — ${p.fest.end}까지`)} : (${p.vp} != "" ? ${p.vp} : ${Q(`${p.fest.start}부터 두 주`)})}{${p.vg} > 0 ? " · 🪧 " + ${p.vg} + "번" : ""}</small></em></div>`;
  // 칸마다 고를 수 있는 식구 — others는 다른 칸(거기 이미 앉은 사람은 잠근다)
  const mates = (others) => Object.fromEntries(people.map((p) => { const used = others.map((v) => `${v} == ${Q(p.name)}`).join(' or '); return [p.name, { note: `{today_${p.id} == "" ? "" : "오늘 " + today_${p.id} + " · "}기분 {${p.id}_mood}`, when: `${well(p)} and not (${used})`, lock: `{not ${p.id}_in ? "아직 깨어나지 않았다" : (${used} ? "이미 골랐다" : "쉬어야 한다")}` }]; }));
  const tab = {
    id: 'voyage', under: 'planet', label: '여행', icon: '🚀', when: 'pl_on', view: 'board', top: true,
    note: `점유율 ${STEP / HALF}%를 채운 곳이면 갈 수 있다. 월~토 정오 전에, 한 주에 한 번. 간 사람은 그날 일을 쉰다. 데려간 식구가 셋까지면 그곳에서 밤까지 보내고 밤배로 돌아온다. 축제가 열려 있는 두 주에 가면 축제 도장도 찍힌다 — 놓치면 내년에 또 온다. 안 가도 손해는 없다.`,
    template: boards(board('🎫 여행 수첩 — {vy_stamps + vf_stamps} / ' + PLACES.length * 2, `<div class="vy-book">${PLACES.map(stamp).join('')}</div>`)),
    slots: [
      { var: 'vy_who', label: '누구와', keep: true, showWhen: 'vy_on == ""', say: `{vy_who == ${Q(EMPTY)} ? "한 사람에서 세 사람까지 골라서, 또는 다 같이" : vy_gain}`,
        choices: { [ALL]: { note: '갈 수 있는 식구 {vy_n}명 — 모두 오늘 일을 쉰다', when: 'vy_n >= 2', lock: '갈 수 있는 식구가 둘은 되어야 한다' }, ...mates(['vy_p2', 'vy_p3']) } },
      { var: 'vy_who2', label: '또 누구와', showWhen: `vy_on == "" and ${solo} and (vy_n >= 2 or vy_p2 != "")`, say: '{vy_p2 == "" ? "비워 두면 둘이서 간다" : (vy_p3 == "" ? "셋이서 간다" : "넷이서 간다")}', choices: mates(['vy_who', 'vy_p3']) },
      { var: 'vy_who3', label: '한 사람 더', showWhen: 'vy_on == "" and vy_p2 != "" and (vy_n >= 3 or vy_p3 != "")', say: '{vy_p3 == "" ? "비워 두면 셋이서 간다" : "넷이서 간다"}', choices: mates(['vy_who', 'vy_p2']) },
      { var: 'vy_to', label: '어디로', keep: true, showWhen: 'vy_on == ""', say: `한 사람 왕복 {${won3(fare('vy_to'))}}cr{vy_port ? " · 밀브룩 우주항에서 떠나 ${V.port}% 싸다" : ""}{${at('vy_to', (p) => `(${p.n} == 0)`, 'false')} ? " · 처음이라 기분 +${V.first} 더" : ""}{vf_now != "" and vf_now == vy_to ? " · 축제날이라 기분 +${F.mood} 더" : ""}`,
        choices: Object.fromEntries(PLACES.map((p) => [p.name, { note: `${p.at} · 한 사람 왕복 {vy_port ? ${Q(won(p.low))} : ${Q(won(p.fare))}}cr{${p.n} == 0 ? " · 처음이면 기분 +${V.first} 더" : " · " + ${p.n} + "번 다녀왔다"}{vf_now == ${Q(p.name)} ? ${Q(` · ${p.fest.icon} 지금 ${p.fest.name} — ${p.fest.end}까지`)} : ""}`, when: p.can, lock: `점유율 ${STEP / HALF}%부터` }])) },
    ],
    actions: actions.map((a) => a.id),
    actionInfo: {
      vy_go: { title: `🚀 {vy_who == ${Q(EMPTY)} ? "행성 여행" : vy_pick + " → " + vy_to}`, note: `{vy_why != "" ? vy_why : "다음 입력에 떠난다. 매니저까지 " + ${won3('vy_cost')} + "cr" + (spare_cash < vy_cost ? " · ⚠ 다녀오면 이번 주 낼 돈이 모자란다" : "")}`, button: '{vy_why != "" ? "떠나기" : ' + won3('vy_cost') + ' + "cr에 떠나기"}', showWhen: 'vy_on == ""' },
      vy_home: { title: '🛬 {vy_on}', note: '하루 마감을 누르면 밤배로 돌아온다. 그 전에 돌아오고 싶으면 여기서 — 다음 입력에 정제소의 저녁으로 온다. 뱃삯은 안 돌려준다', button: '먼저 돌아오기', showWhen: 'vy_on != ""' },
      vf_buy: { title: `🪧 {${at('vf_sale', (p) => Q(`${p.fest.name}의 큰 간판`))}}`, showWhen: 'vf_sale != ""', button: `{vf_sign == vf_sale ? "걸었다" : ${won3('vf_cost')} + "cr에 걸기"}`,
        note: `{vf_sign == vf_sale ? ${at('vf_sale', (p) => Q(`올해는 ${p.fest.board}에 정제소의 이름이 걸린다 — ${p.fest.end}까지.`))} : ${at('vf_sale', (p) => Q(`${p.fest.end}까지. ${p.fest.board} — 두면 ${p.rival}의 것이 걸린다. `))} + (vf_room > 0 ? "일요일 밤 그곳 점유율 +" + floor(vf_room / ${HALF}) + (vf_room % ${HALF} == 1 ? ".5" : "") + "%p" : "지점의 상한이라 점유율은 안 오른다") + ". 안 가도 살 수 있고, 걸 때마다 다음 해 값이 오른다" + (fame_off > 0 ? " · 이름값으로 " + fame_off + "% 싸다" : "") + (relief_owed > 0 or credits < vf_cost ? " · " + vf_why : (spare_cash < vf_cost ? " · ⚠ 걸면 이번 주 낼 돈이 모자란다" : ""))}` },
    },
  };

  // 🗺️ 여행 지도 — 지도의 셋째 장. 그림이 뒤에 깔리고 행성마다 둥근 칸이 앉는다. 장소가 아니라 구역(zones)으로 적는 것은, 장소는 고를 때마다 그곳의 배경 그림이 지도를 덮기 때문이다(map.placeBg)
  const sheet = {
    id: 'planets', label: '행성', ratio: 0.563, bg: 'map_planets', fog: true, bgAlways: true, note: '정제소 물건이 닿는 곳. 여행은 행성 앱에서 떠난다.',
    zones: PLACES.map((p) => { const [x, y, rx, ry] = p.map, m = 0.8; return { label: p.at, x: Math.round((x - rx - m) * 10) / 10, y: Math.round((y - ry - m * 1.78) * 10) / 10, w: Math.round((rx + m) * 20) / 10, h: Math.round((ry + m * 1.78) * 20) / 10, known: p.on, desc: `${p.name}. ${p.see} 한 사람 왕복 ${won(p.fare)}cr(밀브룩에 소형 우주항이 서면 ${won(p.low)}cr). 해마다 ${p.fest.start}부터 두 주 동안 ${p.fest.name}.` }; }),
    exits: [{ label: '정제소', dir: 'w', at: 14, to: 'main' }],
  };
  const map = { exits: [{ label: '다른 행성', dir: 'e', at: 76, known: 'pl_on', to: sheet.id }], routes: [{ color: '#c58af0', path: ['하역장', '다른 행성'] }], sheets: [sheet] };

  return {
    vars, derived, actions, detours, onTurn, events, directives, NIGHT, papers: [paper, tour], tab, map,
    todo: [
      { when: 'vy_on != ""', text: `🚀 {vy_on}에 와 있다 — 하루를 마치면 {${late} and not vy_dark and hour < ${V.night} ? "그곳의 밤부터 보낸다" : "밤배로 돌아온다"}`, tab: 'voyage', tone: 'ok' },
      { when: `weekday == "월" and hour >= 5 and hour < ${V.until} and vy_next != "" and not (vf_go != "" and not vf_seen) and vy_day == "" and spare_cash >= 2 * ${fare('vy_next')}`, text: `🚀 {vy_next}에 아직 안 가 봤다 — 둘이 {${won3(`2 * ${fare('vy_next')}`)}}cr`, tab: 'voyage', tone: 'ok' },   // 월요일에만 — 날마다 조르지 않는다
      { when: `weekday == "월" and hour >= 5 and hour < ${V.until} and vf_go != "" and not vf_seen and vy_day == "" and spare_cash >= 2 * ${fare('vf_go')}`, text: `{${at('vf_go', (p) => Q(`${p.fest.icon} ${p.name}에서 ${p.fest.name} — ${p.fest.end}까지`))}}`, tab: 'voyage', tone: 'ok' },
      { when: `weekday == "월" and hour >= 5 and hour < ${V.until} and vf_sale != "" and vf_now == "" and vf_sign != vf_sale and relief_owed == 0 and spare_cash >= vf_cost`, text: `🪧 {${at('vf_sale', (p) => Q(`${p.name}의 ${p.fest.name}`))}} — 큰 간판 자리가 나왔다. {${won3('vf_cost')}}cr`, tab: 'voyage', tone: 'ok' },
    ],
    notices: [{ id: 'vy_open', room: 'coop', when: PLACES.map((p) => `(${p.can})`).join(' or '), go: 'voyage', title: '빈자리가 있습니다', text: `물건을 싣고 가는 배에 사람도 탈 수 있습니다. 정제소 물건이 자리를 잡은 곳이면 어디든 모셔다드립니다. 벨드라 안이면 한 사람 왕복 {vy_port ? ${Q(won(PLACES[0].low))} : ${Q(won(PLACES[0].fare))}}cr입니다.` },
      { id: 'vy_low', room: 'coop', when: `vy_port and (${PLACES.map((p) => `(${p.can})`).join(' or ')})`, go: 'voyage', title: '밀브룩에서 바로 뜹니다', text: `소형 우주항이 문을 열어, 여행 배편이 이제 밀브룩에서 바로 뜹니다. 이웃 섹터의 이착륙장까지 나가는 길이 줄어든 만큼 뱃삯을 ${V.port}% 내렸습니다. 벨드라 안이면 한 사람 왕복 ${won(PLACES[0].low)}cr입니다.` },
      // 한 해에 한 통 — 열리기 한 주 앞에. 그 뒤에야 갈 수 있게 됐으면 그때
      { id: 'vf_soon', room: 'coop', when: 'vf_sale != ""', key: 'vf_key', go: 'voyage', title: '{vf_now == "" ? "축제 배편 안내" : "지금 축제가 열리고 있습니다"}', text: `{${at('vf_sale', (p) => `${Q(`${p.name}의 ${p.fest.name} — `)} + (vf_now == "" ? ${Q(`${p.fest.start}부터 ${p.fest.end}까지입니다. `)} : ${Q(`${p.fest.end}까지입니다. `)})`)}}배편과 뱃삯은 평소와 같습니다. 축제에서 제일 큰 간판 자리도 나와 있습니다. {${won3('vf_cost')}}cr이고, 가지 않으셔도 걸어 드립니다.` }],
    // 신문이 아는 것(paper.js) · 현황의 한 줄
    facts: ['{vf_news != "" ? vf_news + "에서 제일 큰 간판을 올해는 섹터 7 정제소가 걸었다는 소식이 왔다 — 마을의 자랑이라 1면감이다" : ""}', `{vf_go != "" ? ${at('vf_go', (p) => Q(`먼 곳의 소식: ${p.name}에서 ${p.fest.end}까지 ${p.fest.name}`))} : ""}`],
    line: `{vf_go != "" and vy_on == "" ? ${at('vf_go', (p) => Q(`먼 곳의 축제: ${p.name}에서 ${p.fest.name} — ${p.fest.end}까지`))} + (vf_seen ? " · 올해는 다녀왔다" : "") : ""}`,
    /** 오늘 일 · 지난 하루의 글 */
    now: (p, rest) => `(${gone(p)} ? (vy_on != "" ? "여행 중 — " : "여행을 다녀옴 — ") + vy_day : ${rest})`, said: (p, rest) => `(${p.id}_did == ${Q(TRIP)} ? " · " + vy_went + (vf_saw != "" ? " · " + vf_saw : "") : ${rest})`,
    feats: { trips: 'voyages', stamps: 'vy_stamps', all: PLACES.length, fests: 'vf_stamps', signs: 'vf_signs' },
  };
}

module.exports = { buildVoyage, MARKS, PLACES, SPOTS, ALL, EMPTY, TRIP, aboard, gone, near };
