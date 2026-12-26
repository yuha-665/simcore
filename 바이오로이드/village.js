'use strict';
// 밀브룩 — 구역 · 장소 · 지도. 숫자(수익 · 비용 · 여는 단계 · 나들이 기분)는 numbers.js, 여기는 이름표 · 그림 낱말 · 자리 · 한 줄 소개.
// 장소를 더하려면: numbers.js의 places에 이름 → 여기 PLACES에 한 줄 → 끝. 지도 · 배경 · 로어북 · 나들이가 이 표를 읽는다(이름이 같은지는 tycoon-vars.js가 대조한다).
const T = require('./numbers');

const ZONES = {
  자연: { v: 'town_nature', label: '자연', icon: '🌳', color: '#4fae8b' },
  휴양: { v: 'town_leisure', label: '휴양', icon: '🎡', color: '#c58af0' },
  생활: { v: 'town_life', label: '생활', icon: '🏘️', color: '#f2b661' },
  산업교통: { v: 'town_industry', label: '산업·교통', icon: '🚂', color: '#7fa6e8' },
};
// 자리는 노선도(core/route.js)의 점 — 오른쪽 위(가로 73% 오른쪽 · 세로 40% 위)는 고른 곳의 소개가 뜨는 자리라 비워 둔다. 폰에서는 가로세로를 바꿔 선다
// w 배경 그림 낱말(bg.<w>.<시간>.<날씨>), at 밀브룩 지도 자리(%), d 누르면 나오는 소개, in 그림이 실내 — 무대에 비와 눈이 안 내린다
const PLACES = {
  '언덕 전망대': { w: 'overlook', at: [13, 30], d: '낡은 난간 너머로 정제소 굴뚝과 밀밭, 마을 급수탑이 한눈에 보인다.' },
  '호수 공원': { w: 'lake', at: [23, 12], d: '물가로 이어지는 나무 데크와 벤치. 잔잔한 물에 고리 행성이 비친다.' },
  '숲속 산책로': { w: 'forest_trail', at: [34, 12], d: '벨드라 특유의 잎이 섞인 오래된 숲길. 길 끝에서 들판이 열린다.' },
  강변: { w: 'riverside', at: [45, 12], d: '갈대밭을 따라 다리까지 이어지는 물길.' },
  꽃밭: { w: 'flower_field', at: [56, 12], d: '풍차가 서 있는 너른 꽃밭.' },
  해변: { w: 'beach', at: [67, 12], d: '행성이 수평선에 걸리는 조용한 바닷가.' },
  캠핑장: { w: 'campsite', at: [34, 32], d: '모닥불 자리와 나무 탁자. 먹을 것은 가져와서 굽는다.' },
  온천: { w: 'hot_springs', at: [45, 32], d: '김이 오르는 노천탕이 딸린 휴양지.' },
  '천문 관측소': { w: 'observatory', at: [56, 32], d: '언덕 위의 작은 돔. 맑은 밤이면 코어 월드 쪽 별이 보인다.' },
  놀이공원: { w: 'amusement_park', at: [67, 32], d: '관람차에서 마을이 내려다보이는 아담한 놀이공원.' },
  '마을 중심가': { w: 'town_center', at: [13, 52], d: '잡화점과 협동조합이 마주 선 큰길.' },
  '농산물 시장': { w: 'farmers_market', at: [33, 52], d: '이웃 농가들이 아침마다 좌판을 편다.' },
  광장: { w: 'town_square', at: [23, 52], d: '분수와 게시판이 있는 마을 한가운데.' },
  주택가: { w: 'residential', at: [53, 52], d: '낮은 울타리와 텃밭이 이어지는 집들.' },
  식당가: { w: 'restaurant_row', at: [43, 52], d: '저녁이면 간판에 불이 들어오는 골목.' },
  마을회관: { in: 1, w: 'town_hall', at: [63, 52], d: '긴 탁자가 놓인 회의실. 마을 일을 여기서 정한다.' },
  의료센터: { in: 1, w: 'medical_center', at: [73, 52], d: '진료실 두 칸짜리 작은 병원.' },
  교육센터: { in: 1, w: 'education_center', at: [83, 52], d: '낮에는 아이들, 저녁에는 어른들이 배우는 교실.' },
  복합상가: { in: 1, w: 'shopping_arcade', at: [93, 52], d: '유리 천장 아래 가게들이 늘어선 실내 거리.' },
  '공동 농업단지': { w: 'farm_coop', at: [33, 74], d: '농가들이 기계와 창고를 같이 쓰는 곳.' },
  '물류 터미널': { w: 'freight_terminal', at: [43, 74], d: '통신판매 트럭이 짐을 싣고 내리는 하역장.' },
  '발전 시설': { w: 'power_plant', at: [53, 74], d: '들판에 줄지어 선 풍력발전기.' },
  건설단지: { w: 'construction_site', at: [63, 74], d: '크레인과 자재 더미. 마을이 커지는 소리가 난다.' },
  철도역: { w: 'railway_station', at: [73, 74], d: '하루 몇 번 열차가 서는 작은 역.' },
  연구센터: { in: 1, w: 'research_center', at: [83, 74], d: '농업단지를 내다보며 작물과 바이오 설비를 연구한다.' },
  '소형 우주항': { w: 'spaceport', at: [93, 74], d: '궤도 화물선이 드나드는 작은 이착륙장.' },
};
/** 장소마다 구역과 여는 단계를 붙인 목록 — 여는 차례대로 */
const LIST = Object.entries(T.places).flatMap(([zone, levels]) => levels.flatMap((names, lv) => names.map((name) => ({ name, zone, lv, v: ZONES[zone].v, ...PLACES[name] }))));
const openWhen = (p) => (p.lv ? `${p.v} >= ${p.lv}` : 'true');
// 마을 모습이 바뀌면 그림도 바뀌는 두 곳 — <낱말>_mid · <낱말>_late
const GROWS = ['언덕 전망대', '마을 중심가'];
const bgWord = (p) => (GROWS.includes(p.name) ? [{ word: `${p.w}_late`, when: 'town_stage >= 2' }, { word: `${p.w}_mid`, when: 'town_stage >= 1' }, { word: p.w, when: 'true' }] : p.w);

// 정제소 지도 — [이름, x, y, 소개]
const PLANT = [
  ['배양조 구역', 14, 50, '바이오로이드를 키워 낸 낡은 배양조들이 줄지어 있다.'], ['정제 설비', 29, 50, '낸 것을 거르고 식히는 배관 숲.'],
  ['생산실', 44, 50, '그날의 일을 하는 방. 병이 줄지어 선 선반이 있다.'], ['보일러실', 59, 50, '고형 연료를 때서 탱크를 덥힌다. 늘 따뜻하다.'], ['창고', 74, 50, '일요일 트럭을 기다리는 병과 자루들.'],
  ['관리 사무실', 44, 24, '장부와 계산기, 식은 커피.'], ['숙소', 14, 24, '좁지만 볕이 드는 방들.'], ['욕실', 14, 9, '보일러 물을 끌어다 쓰는 욕실. 세탁기와 화장실도 여기 있다.'], ['휴게실', 29, 9, '낡은 소파와 라디오. 손님이 오면 응접실이 된다.'], ['부엌', 29, 24, '다 같이 앉는 긴 식탁이 있다.'],
  ['밭', 57, 24, '콩 · 사탕무 · 채소를 심는 세 구획.'], ['닭장', 67, 10, '돈이 모이면 닭, 오리, 칠면조가 차례로 들어온다.'],
  ['하역장', 74, 76, '일요일마다 통신판매 트럭이 서는 자리.'], ['차고', 59, 76, '낡은 픽업트럭 한 대.'], ['진입로', 44, 76, '밀브룩으로 이어지는 흙길.'],
];
// 노선 — 지나는 차례대로. 밀브룩은 여는 단계 순서라 투자할수록 줄 끝으로 불이 켜진다(tycoon-vars.js가 대조한다)
const PLANT_ROUTES = [
  { label: '공장동', color: '#7fa6e8', path: ['배양조 구역', '정제 설비', '생산실', '보일러실', '창고'] },
  { label: '생활동', color: '#f2b661', path: ['휴게실', '욕실', '숙소', '부엌', '관리 사무실', '생산실'] },
  { label: '농장 구역', color: '#4fae8b', path: ['관리 사무실', '밭', '닭장'] },
  { label: '바깥 마당', color: '#c3cde2', path: ['창고', '하역장', '차고', '진입로', '밀브룩'] },
];
const line = (z, from, order) => ({ label: ZONES[z].label, color: ZONES[z].color, path: [...from, ...order] });
const TOWN_ROUTES = [
  line('생활', [], ['마을 중심가', '광장', '농산물 시장', '식당가', '주택가', '마을회관', '의료센터', '교육센터', '복합상가']),
  line('자연', ['마을 중심가'], ['언덕 전망대', '호수 공원', '숲속 산책로', '강변', '꽃밭', '해변']),
  line('휴양', ['광장'], ['캠핑장', '온천', '천문 관측소', '놀이공원']),
  line('산업교통', ['광장'], ['공동 농업단지', '물류 터미널', '발전 시설', '건설단지', '철도역', '연구센터', '소형 우주항']),
  { color: '#dfe7f5', path: ['정제소', '마을 중심가'] },
];
function buildMap(css) {
  return {
    label: '정제소', icon: '🗺️', ratio: 0.44, locVar: 'location', placeBg: true, css,
    places: [...PLANT.map(([name, x, y, desc]) => ({ name, x, y, desc })), { name: '밀브룩', x: 26, y: 76, desc: '흙길 끝의 조용한 농촌 마을. 여기는 마을 어귀다.', to: 'millbrook' }],
    routes: PLANT_ROUTES,
    sheets: [{
      id: 'millbrook', label: '밀브룩', ratio: 0.44, note: '구역에 투자할수록 줄 끝으로 불이 켜진다.',
      places: LIST.map((p) => ({ name: p.name, x: p.at[0], y: p.at[1], desc: p.d, ...(p.lv ? { known: openWhen(p) } : {}) })),
      exits: [{ label: '정제소', dir: 'w', at: 52, to: 'main' }],
      routes: TOWN_ROUTES,
    }],
  };
}

module.exports = { TOWN_ROUTES, PLANT_ROUTES, ZONES, PLACES, LIST, GROWS, openWhen, bgWord, buildMap, PLANT };
