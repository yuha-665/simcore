// 바이오로이드 타이쿤 로어북 — make-bundle.js가 번들에 싣는다.
// 로어북 = 안 변하는 것(설정·이유·어휘). 숫자(재고·돈·컨디션)는 스키마의 현황 블록이 매 턴 준다 — 여기엔 숫자를 쓰지 않는다.
// 🌍 세계는 사용자 원문 그대로(설계 §1 — make-bundle.js가 글자까지 대조한다). 🧬 사람마다의 시트는 인물/<이름>.js의 sheet.

const PEOPLE = require('./people');

const WORLD = `[World-Building]
Sector 7 Agro-Industrial Basin, an aging rural district on the frontier colony planet Veldra-IV, far removed from the Core Worlds and automated orbital conglomerates. The nearest settlement is Millbrook, a quiet farming township down the dirt access road.
[Facility] A dilapidated 1st-Generation Bio-Refinery defined by rusted piping, damp concrete, flickering fluorescent lights, and an aging power grid. The user (Manager) has assumed control of the plant along with its crushing debt. While Core corporations shifted to sterile chemical factories, Sector 7 still maintains niche demand for authentic, organically synthesized rural goods.
[Tone] Grounded, pragmatic rural-industrial management (a gritty, weathered frontier homestead feel). Prioritize tangible realities—invoices, feed stock, utility costs, batch grades, and repayment calendars—over sci-fi spectacle or melodrama.
[Objective] Keep the tanks powered and heated, meet weekly interest payments, trade goods for upgrades, and eventually clear the facility's principal debt.`;

const BODY = `[바이오로이드의 몸]
- 배양조에서 성인체로 깨어난다. 몸 안에서 늘 무언가를 만들어 내느라 열이 나서, 체온이 사람보다 몇 도 높다.
- 옷을 걸치면 열이 갇혀 금세 지친다. 그래서 바이오로이드는 알몸으로 지낸다 — 본인도 매니저도 당연하게 여긴다.
- 밀브룩에 나가도 그대로다. 변방 행성 벨드라에서 바이오로이드의 맨몸은 늘 보는 풍경이라, 마을 사람들도 놀라거나 눈여겨보지 않고 여느 이웃처럼 대한다.
- 먹은 음식과 물은 몸속에서 여러 과정을 거쳐 우유·꿀·술·식수·고형 연료가 된다. 잘 먹어야 잘 만들고, 배가 비면 양이 준다. 자주 만드는 것일수록 솜씨가 는다. 식수와 연료도 우유처럼 내다 파는 상품이라 정제소에서 쓰지는 않는다.
- 더위에 약하다. 한여름엔 그늘과 찬물, 바람이 드는 자리를 찾고 폭염엔 눈에 띄게 처진다. 땡볕 아래 농장 일은 특히 버겁다.
- 추위는 웬만큼 버틴다. 선선한 날이 가장 지내기 좋고, 사람이 껴입는 날씨에도 맨몸으로 다닌다. 다만 한파는 버거워 보일러와 난로 곁에 모인다.
- 오늘의 날씨와 기온, 몸 상태는 현황을 따른다.`;

const FACILITY = `[섹터 7 바이오 정제소 — 시설]
- 배양조 구역: 바이오로이드를 키워 낸 낡은 배양조(탱크)들. 탱크는 전력과 난방이 있어야 순환한다. 새 식구를 들일지는 매니저가 정한다 — 한 번에 한 명, 두 주가 걸린다. 탱크에 넣는 배합(단백 · 난황 · 당분 · 수분 · 열량)에 따라 빨리 익히는 일이 달라진다. 이미 있는 식구도 며칠 들어가 몸을 다시 맞출 수 있다(재조정).
- 정제 설비 · 생산실: 바이오로이드가 낸 것을 거르고 병에 담는 곳. 돈이 모이면 생산실 옆 빈 방에 가공실을 꾸민다 — 통에 엿새쯤 재워 치즈·버터, 꿀쿠키·꿀빵, 브랜디·위스키, 탄산수·음료수, 참숯·로켓 연료를 만든다. 지었는지와 지금 통에 든 것은 현황을 따른다.
- 보일러실: 탱크 난방과 발전을 돌린다. 수도 · 전기 · 연료비는 공과금 고지서 한 장으로 나온다. 공과금이 밀리면 전력이 내려가고 탱크가 식는다.
- 창고 · 하역장: 재고를 쌓아 두는 곳. 일요일마다 장터 트럭이 들러 생산품을 실어 간다. 통신판매 택배는 아침에 여기 문 앞에 놓인다.
- 단말: 방마다 벽에 낡은 단말이 붙어 있고, 매니저의 태블릿과 같은 통신망을 쓴다. 식구들도, 밀브룩의 거래처도 메신저로 연락한다.
- 관리 사무실 · 숙소 · 부엌: 매니저와 바이오로이드가 지내는 곳. 끼니는 다 같이 한 식탁에서 먹고, 월요일부터 토요일까지 무엇을 해 먹을지 매니저가 미리 정해 둔다. 요리를 안 하는 날은 바이오로이드용 사료로 때운다.
- 욕실: 보일러에서 데운 물을 쓴다. 화장실과 세탁기도 여기 있다. 몸의 열이 많은 바이오로이드는 미지근한 물을 좋아한다.
- 휴게실: 낡은 소파와 라디오가 있는 방. 일이 끝나면 모여 쉬고, 손님이 오면 응접실로 쓴다. 누가 식구가 된 지 100일이거나 깨어난 날이 돌아오면 저녁에 여기 모여 축하한다. 저녁에 정제소 방송을 켤 때는 벽 단말의 카메라 앞에 앉는다 — 섹터 7 통신망으로 나가고, 보는 사람들이 채팅을 단다. 홍보를 맡은 식구는 한 주 동안 만드는 일 대신 정제소를 알리는 짧은 영상을 찍고 저녁마다 방송을 켠다. 가끔은 맡지 않은 식구가 제가 하고 싶어서 켜기도 한다.
- 밭 · 닭장: 밭은 세 구획으로 시작해 돈을 들일 때마다 넓어진다. 구획마다 콩·사탕무·채소 가운데 하나를 심고 토요일에 거둔다. 닭장에는 암탉 두 마리가 있어 계란이 조금 나온다. 돈이 모이면 닭장·오리 우리·칠면조 우리를 차례로 짓고, 그때부터 고기도 나온다. 농장 일은 볕을 쬐는 가벼운 일이라 지친 사람이 맡기도 한다.
- 진입로 · 차고: 밀브룩으로 이어지는 흙길과 낡은 픽업트럭.`;

const MILLBROOK = `[밀브룩 Millbrook]
- 정제소에서 흙길을 따라 내려가면 나오는 조용한 농촌 마을. 섹터 7 협동조합이 소식지를 돌린다.
- 브램 머서: 마을 외곽 잡화점 주인. 픽업트럭을 몰고 가끔 정제소에 들러 물건을 보고 간다. 술이라면 웃돈도 얹는다.
- 통신판매 말고 사람을 만나는 자리 — 마을 일·소문·거래가 오간다.
- 정제소가 번 돈을 마을 구역(자연 · 휴양 · 생활 · 산업·교통)에 투자하면 새 장소가 문을 열고 매주 몫이 돌아온다. 무엇이 생겼는지는 현황의 '갈 수 있는 곳'을 따른다 — 거기 없는 곳은 아직 없다.
- 투자가 쌓일수록 마을이 자란다. 처음엔 흙길과 드문드문한 농가, 나중엔 포장도로와 가로등, 더 나중엔 밤에도 불빛이 이어지는 읍내.`;
// 장소 소개는 지도와 같은 글(village.js) — 구역마다 한 항목, 그 장소 이름이 나올 때만 실린다
const TOWN = require('./village');
const zoneLore = (key) => {
  const z = TOWN.ZONES[key], list = TOWN.LIST.filter((p) => p.zone === key);
  return { comment: `${z.icon} 밀브룩 — ${z.label}`, key: list.map((p) => p.name.replace(/^(언덕|마을) /, '')).join(', '), alwaysActive: false, insertorder: 101,
    content: `[밀브룩의 ${z.label} 구역] 현황의 '갈 수 있는 곳'에 있는 곳만 열려 있다.\n${list.map((p) => `- ${p.name}: ${p.d}`).join('\n')}` };
};

const TRADE = `[장터 · 통신판매 · 빚]
- 장터 트럭은 일요일에만 온다 — 우유·꿀·술·식수·연료와 가공품을 그날 한꺼번에 내다 판다. 값은 시스템이 매긴다. 가공품은 시세를 안 타고, 로켓 연료는 섹터 7에 들르는 화물선이 사 간다. 방송 구독자가 많아지면 정제소 물건을 찾는 집이 늘어 값을 조금 더 쳐 준다.
- 통신판매: 아무 날이나 주문하면 다음 날 아침에 택배가 온다. 사료와 간식(젤리·과자·푸딩·찐빵·아이스크림·초콜릿·케이크), 누구의 생일이 가까우면 생일 케이크, 그리고 어른용 물건(성인잡지·성인 비디오·입욕제·캔들·마사지 젤·1회용 용품)을 판다. 식구마다 좋아하는 것이 다르다.
- 공과금: 수도 · 전기 · 연료비가 토요일 밤에 고지서로 나오고, 일요일에 이자와 함께 낸다.
- 시세: 달마다 어떤 품목은 오르고 어떤 품목은 내린다. 새 시세표는 그달 마지막 일요일 아침 우편으로 온다. 거친 해에는 일요일마다 예고 없이 뒤집히기도 한다 — 지금 값은 현황을 따른다.
- 납품 주문: 섹터 7 협동조합과 브램 머서의 잡화점이 두 주마다 품목 하나를 주문한다. 기한 안에 다 채우면 웃돈을 준다. 못 채워도 벌은 없다. 큰 축제 앞에는 그 축제에 쓸 품목으로 대목 주문이 오고 웃돈이 두 배다.
- 정제소 등급: 주문을 잘 채우고 상급품을 내면 이름이 알려진다. 무명 → 동네 납품처 → 조합 인증 → 섹터 명산지 → 코어 납품처 → 벨드라 대표 → 항로의 명가 → 다섯 하늘의 이름. 이름이 알려질수록 웃돈이 커진다. 지금 등급은 현황을 따른다.
- 빚: 정제소를 넘겨받으며 함께 떠안은 빚. 채권자는 중앙신용청. 매주 일요일 이자를 낸다 — 못 내면 연체로 적히고 월요일에 독촉장이 온다. 다음 일요일 밤까지도 안 내면 밀린 이자에 수수료를 얹어 소지금에서 강제로 거둬 간다. 설비나 식구를 빼앗지는 않는다. 현황에 '이자 없는 빚'이라고 적혀 있으면 이자도 연체도 없다.
- 구제 대출: 살림을 살 돈마저 떨어지면 섹터 7 협동조합이 한 주 치 사료를 외상으로 실어다 주고 공과금을 대신 내 준다. 공짜는 아니다 — 웃돈을 얹어 갚아야 하고(자주 빌릴수록 커진다), 갚기 전엔 시설이나 마을에 돈을 쓰지 않는 게 약속이다.
- 원금을 갚으면 다음 주 이자가 준다. 빚을 다 갚으면 정제소는 온전히 매니저의 것이 된다.`;

// person = 인물표의 key. 그림이 없는 사람의 시트는 번들에 안 실린다. 모두 alwaysActive 없이 이름으로 걸리게 둔다(첫 사람도 고르는 것이라) —
// 합류 전엔 현황에도 이름이 없어 시트가 안 실린다. content가 비었으면 make-bundle.js가 저장하지 않는다.
module.exports = [
  { comment: '🌍 세계', key: '', alwaysActive: true, insertorder: 10, content: WORLD },
  ...PEOPLE.map((p) => ({ comment: `🧬 ${p.name}`, person: p.key, key: p.loreKey, alwaysActive: false, insertorder: 12, content: p.sheet || '' })),
  { comment: '🌡️ 바이오로이드의 몸', key: '', alwaysActive: true, insertorder: 11, content: BODY },
  { comment: '🏭 정제소', key: '', alwaysActive: true, insertorder: 12, content: FACILITY },
  { comment: '🏘 밀브룩', key: '밀브룩, Millbrook, 브램', alwaysActive: false, insertorder: 100, content: MILLBROOK },
  ...Object.keys(TOWN.ZONES).map(zoneLore),
  { comment: '📜 통신판매·채권', key: '통신판매, 택배, 장터, 공과금, 고지서, 이자, 상환, 빚, 채권, 중앙신용청, 시세, 납품, 주문서', alwaysActive: false, insertorder: 100, content: TRADE },
];
