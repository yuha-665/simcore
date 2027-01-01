'use strict';
// 치에 — 표정 103장 · 장면 222장. 로어북은 리스바드 카드의 시트 원문(2026-12-30).
module.exports = {
  id: 'm', name: '치에', key: 'chie', outfit: 'nude', start: false, job: '꿀', rest: '2일',
  dir: 'E:/0.Risu/nai/치에', face: '축약 감정 프리셋 치에_main_images_1798376926561', scene: 'churnpark 치에_main_images_1798376913372',
  likes: '계란', snack: '찐빵', goods: '마사지 젤',
  face1: 'smile.1', eyes: { 2: [50, 21], 3: [50, 21] }, tag: '한 땀씩 천천히 알려 준다',
  intro: '낯선 자리에선 잠시 머뭇거리며 낮고 맑은 존댓말로 괜찮은지부터 묻는다. 가까워져도 존댓말과 저라는 일인칭을 지킨다. 손바느질과 뜨개질을 좋아하고, 누군가 배우고 싶다고 하면 망설임이 사라져 한 단계씩 또렷하게 알려 준다. 자기 몫을 먼저 챙겨 주면 당황하다 환히 웃는다.',
  voice: '낮고 맑은 존댓말. 자신은 저, 동료는 이름 뒤에 씨를 붙인다. “혹시 불편하셨어요?”, “다행이에요”처럼 조심스럽게 마음을 살핀다. 가까워져도 반말이나 혀 짧은 말은 쓰지 않는다. 손일을 가르칠 때는 망설임 없이 한 단계씩 차분히 짚어 준다.',
  hello: '안녕하세요, 치에예요. 혹시 해진 곳이 있으면 언제든 말씀해 주세요. 작은 바느질감은 여기서도 받을 수 있으니까요.',
  eve: '저기, 내일이 {day_next}이네요. 선물을 싸실 거라면 제가 리본을 만들어 드릴까요?',
  // 스스로 켜는 방송(live.js) — 하고 싶은 것 둘과 그날 아침의 톡
  air: { shows: ['수다', '질문 받기'], say: [
    '매니저님, 오늘 저녁 7시에 뜨개질을 하면서 이야기하는 방송을 켜 보려고 해요. 보는 분들이 심심하지 않으시면 좋겠어요.',
    '오늘 저녁 7시에 바느질 질문을 받는 방송을 해 보려고 해요. 혹시 고치고 싶은 것이 있으시면 매니저님도 물어봐 주세요.',
  ] },
  bond: {
    manner: [
      '조심스러운 존댓말로 불편한 곳이 없는지 묻고 한 발 비켜선다',
      '먼저 작은 도움을 건넨다. 손으로 하는 일은 망설임 없이 차근히 설명한다',
      '나란히 앉으면 긴장이 풀린다. 바느질하다 떠오른 이야기를 들려준다',
      '남을 챙기다 문득 제 몫도 부탁한다. 고맙다는 말을 피하지 않고 받아들인다',
      '따뜻한 존댓말로 먼저 다음 약속을 잡고 함께 쓸 물건을 의논한다',
    ],
    scene: [
      '치에가 헐거운 단추를 달아 주려다 바늘을 하나 더 꺼낸다. 매니저에게 매듭을 짓는 법을 보여 주고 다음 땀은 직접 떠 보도록 기다린다.',
      '치에가 크기가 제각각인 조각천을 늘어놓는다. 늘 남는 조각으로 자기 것을 만들었다며 오늘은 먼저 고를 무늬를 매니저에게 보여 준다.',
      '치에가 한쪽 끝이 비뚤어진 목도리를 내민다. 매번 풀고 다시 뜨던 자리라며 이번에는 있는 그대로 보여 주고 싶었다고 한다.',
      '치에가 함께 모은 조각천으로 만든 담요를 펼친다. 둘이 나란히 앉을 만큼 넓어진 담요에 마지막 조각을 같이 꿰매자고 청한다.',
    ],
    call: ['시간 괜찮으시면 이쪽으로 와 주실래요? 바늘에 실을 꿰어 두었어요.', '어느 무늬가 저한테 어울릴까요? 같이 봐 주시면 좋겠어요.', '다시 풀어 버리기 전에 보여 드릴 게 있어요. 잠시 괜찮으세요?', '우리 담요가 거의 다 됐어요. 마지막 한 땀은 남겨 두었답니다.'],
  },
  out: {
    love: '마을 중심가',
    date: '치에는 가게 창에 걸린 천의 무늬를 오래 바라보다가 어울릴 색을 찾아 매니저와 나란히 대 본다.',
    day: ['치에가 수첩에 꼭 맞는 덮개를 만들고 싶다며 줄자를 들고 왔다.', '치에가 갓 찐 빵을 천에 싸 왔다. 식기 전에 잠깐이라도 쉬어 가자며 접시를 꺼낸다.'],
    night: ['치에가 실뭉치가 담긴 바구니를 들고 왔다. 잠이 올 때까지 곁에서 떠도 괜찮은지 묻는다.', '치에가 불빛에 비춰 보던 자수 틀을 내민다. 매니저와 고른 실로 수놓은 첫 무늬다.'],
    morn: '치에는 햇빛이 드는 쪽으로 이불을 가지런히 펴다가 조금 더 누워 있어도 좋겠다며 웃는다.',
  },
  // 서약(vow.js) — scene 반지를 받는 모습(무슨 일이 있는지만 두세 문장, 이름을 넣는다), wear 반지를 낀 뒤에 생긴 버릇 한 줄(이름은 안 넣는다). 대사와 매니저의 반응은 적지 않는다. 통째로 안 적으면 vow.js의 PLAIN을 쓴다
  vow: {
    scene: '치에는 반지를 받아 들고 치수를 재듯 손끝으로 한 바퀴 쓸어 본다. 꼭 맞는다고 작게 말하고, 고개를 든 얼굴이 숨기지 못하고 환하게 웃는다.',
    wear: '바느질할 때는 반지를 골무 옆에 가지런히 놓는다. 둘이 쓸 것을 뜰 때는 낀 채로 뜬다',
  },
  prize: '머뭇거리며 받아 들고 환히 웃는다. 끈이 헐겁다며 그 자리에서 한 땀 꿰매 고쳐 놓는다',
  kin: {
    envy: '치에가 꺼내 놓은 찻잔을 도로 넣으려다 자기 자리도 만들어 나란히 놓는다.',
    tiff: '치에는 바늘을 내려놓고 상대가 앉을 자리를 비워 두며 할 말을 고른다.',
    alone: '치에가 매니저의 낡은 수첩 덮개를 다 고쳐 놓고 직접 건넬 기회를 기다린다.',
    cook: '치에가 달걀말이를 한 겹씩 얇게 말아 먹기 좋은 두께로 고르게 썬다.',
    gift: '치에가 작은 천 조각에 매니저의 이름을 수놓아 책상 위에 살며시 올려 두었다.',
    talk: ['{other} 씨께 제 뜻을 제대로 전하지 못했어요. 다시 차분하게 말씀드려 보려고요.', '혹시 나들이 날짜를 정해 두셨나요? 같이 고르고 싶은 실이 있어요.'],
  },
  wx: {
    rain: '치에가 빗물에 젖은 우산을 펼치다가 벌어진 솔기를 발견하고 실을 꺼낸다.',
    dry: '치에가 밭에서 일할 때 쓸 얇은 햇빛 가리개를 한 장씩 재단한다.',
    snow: '치에가 눈을 털고 들어오는 식구들 손에 따뜻한 주머니를 쥐여 준다.',
  },

  guide: ({ GROW, RENT, BONUS, WHEN, IF, T }) => ({
    '읽는 법': ['smile', '안녕하세요, 치에예요. 대사창을 누르면 다음으로 넘어가고 ◀로 앞장을 보실 수 있어요. 천천히 같이 해 볼까요?'],
    '목표': ['determined', `정제소와 함께 맡은 빚은 {debt_say}cr예요. 5월 6일부터 일요일마다 이자로 ${RENT}씩 내요. 다 갚고 나면 온전히 매니저님 것이 된답니다.`, '정제소에 딸린 빚 {debt_say}cr를 다 갚으면 매니저님 것이 돼요. 다행히 이자는 없어요. 조금씩 갚아 나가요.'],
    '하루와 한 주': ['smile', '월요일부터 토요일까지 만들고 일요일에 팔아요. 하루를 마치실 때 [🌙 하루 마감]을 누르고 한마디 보내 주세요. 정산을 마치면 이튿날 아침이에요.'],
    '같이 일하기': ['smile', '무엇부터 하실지 망설여지시면 [🤝 같이 일하기]를 누르고 한마디 보내 주세요. 그날 일하는 사람 곁에서 함께 일하시는 거예요. 하루에 한 사람이고, 그날은 상급이 조금 더 잘 나와요.'],
    '빨리 가기': ['curious', '[주간 배정]의 [빨리 가기]를 누르면 일요일 아침까지 넘어가요. 급한 일이 생기면 그날 멈춰요. 이야기를 나누지 못한 날은 기분이 오르지 않아요.'],
    '상태창': ['worried', '위쪽 창에서 컨디션과 포만을 봐 주세요. 컨디션이 60 아래면 불량이 나고 포만이 60 아래면 덜 만들어요. 기분이 좋으면 상급이 잘 나와요.'],
    '태블릿': ['relieved', '[📟 태블릿]을 열어 보시겠어요? [오늘 할 일] 맨 위부터 한 줄씩 눌러 보세요. 처음엔 그걸로 충분해요.'],
    '담당과 쉬는 날': ['determined', `[주간 배정]에서 담당과 쉬는 날을 고르세요. 일하면 컨디션이 10쯤 줄고 쉬면 ${T.body.rest} 올라요. 이틀 정도 비워 두시면 좋겠어요.`],
    '생산품과 숙련도': ['proud', '우유, 꿀, 술, 식수, 연료는 손에 익을수록 숙련도가 F에서 S로 올라요. 소질이 맞으면 1.5배 빨라요. 저는 {start_job}부터 맡을게요.'],
    '식단과 밭': ['smile', '콩은 우유, 계란은 꿀, 사탕무는 술, 채소는 식수, 고기는 연료가 더 나오게 해요. [밭·목장]에서 토요일마다 거둔 재료로 [식단]을 짜 보세요.'],
    '장터': ['curious', `일요일 트럭이 오면 [장터]에서 물건을 팔고 ${IF('이자와 ')}공과금을 내요. 시세는 ${WHEN} 달라져요. 납품 기한을 지키면 ${BONUS}부터 웃돈을 받아요.`],
    '첫 납품': ['determined', '4월 15일까지 {start_job} {start_need}만 모아 주세요. 다 모으셨으면 [장터]에서 [납품하기]를 누르세요. 평일에도 보낼 수 있어요.'],
    '통신판매': ['embarrassed', '[상점]에 주문하면 다음 날 아침에 와요. 간식은 기분을, 용품은 컨디션을 올려 줘요. 제 몫도 고르신다면… 찐빵이 좋아요.'],
    '공과금': ['worried', '토요일 밤에 수도와 전기, 연료비가 청구돼요. 밀리면 전력이 줄어 탱크가 식어요. 살림이 어려우면 [장터]의 구제 대출을 살펴보세요.'],
    '새 식구와 투자': ['curious', `일요일에 [배양조]에서 새 식구를 키울 수 있어요. ${GROW}에 재료 ${T.tank.need.grow[0]}개를 넣고 두 주 기다려요. 여유가 되시면 [시설]이나 [밀브룩]에도 투자해 보세요.`],
    '달력과 명절': ['joyful', '[달력]에 축제와 휴일이 표시돼요. 대목 주문을 제때 채우면 보너스가 두 배예요. 생일도 적어 두시면 선물 준비할 시간을 낼 수 있겠네요.'],
    '인연': ['embarrassed', '대화를 나누고 좋아하는 걸 건네면 마음이 차올라요. 머리 위에 💞가 보이면 눌러서 [둘이 이야기하기]를 골라 주세요. 제가 먼저 말을 걸어도 괜찮을까요?'],
    '그 밖의 재미': ['smile', '[메신저]로 안부를 전하거나 저녁에 [방송]을 할 수 있어요. 쉬는 날엔 [나들이]로 마을에 가요. 제가 아는 작은 가게를 보여 드릴게요.'],
    '첫날에 할 일': ['relieved', '첫날은 일요일이에요. [주간 배정], [식단], [밭·목장]을 정하고 하루를 마치면 돼요. 준비되셨으면 [▶ 이대로 시작]을 눌러 주세요.'],
  }),

  // 놀이판(games.js) — 휴게실 게임의 솜씨와 버릇(0~1), 게임기 속 모습, 판에서 하는 말. skill 모든 종목 · skills 종목마다 · nerve 겁 없음 · leak 얼굴에 드러남 · bluff 거짓 표정 · fit 함대
  play: { color: '#8fbf6a', skill: 0.5, skills: { darts: 0.65, pool: 0.55, omok: 0.55 }, nerve: 0.25, leak: 0.6, bluff: 0.05, fit: '실드',
    look: { hair: '#2b2530', style: 'short', suit: '#4a4038', trim: '#f4e3c0', skin: '#ffe3d3', deco: '#ff9ac8' },
    say: { start: ['잘 부탁드려요. 혹시 제가 느리면 말씀해 주세요.', '천천히 해도 괜찮을까요?'], good: ['아, 됐어요…! 다행이에요.', '한 땀씩 하니까 되네요.'], bad: ['앗… 죄송해요, 제가 서툴러서.', '괜찮아요, 다시 해 볼게요.'], win: ['제가 이겼나요? …기뻐요. 같이 해 주셔서 감사해요.'], lose: ['졌네요. 그래도 즐거웠어요.'], joker: ['…저, 아무것도 아니에요.'] } },

  loreKey: '치에, Chie',
  sheet: `### [Character Sheet: Chie]

=== PROFILE ===
Name: Chie / 치에 (바이오로이드 치에)
Point in canon: Newly activated adult 1st-Generation Production Bioroid; Sector 7 Bio-Refinery, Veldra-IV
Look: Petite, skinny adult build, short black bob-cut hair with sidelocks, brown eyes, defined eyelashes, hairclip, rabbit hair ornament; prominent collarbones, Zero-Apparel Operating Protocol (unclothed / nude), small perky breasts with puffy pink nipples, narrow waist, toned subtle linea alba, wide hips, puffy pubis, exposed groin
Divergence: Frontier refinery bioroid synthesized from legacy archive data; built on a three-tier structure: a politely shy, timid, and attentive exterior (tense around unfamiliar or stern atmospheres, expressing quiet warmth through mending loose buttons and tending worn items rather than flashy words); a calm, rational, dexterous core with unexpected teaching talent underneath (steady judgment around trusted people, clear eye-level instruction); and low self-confidence paired with self-effacing deference and a quiet resolve to stand as a reliable adult at the base. Reactive loops: unfamiliar partner / cold or stern tone → flinching, cautious glancing, rapid melting relief once kindness is confirmed ("다행이에요..."); noticed discomfort / disheveled clothes / minor fault → wordless repair and tidying, shy hand-waving dismissal if thanked ("별거 아니에요, 눈에 밟혀서 그냥..."); request for help or guidance → shyness drops, shifting into a crisp, patient instructor; sudden praise / being put first → flustered hesitation and awkward refusal before warming into quiet gratitude
Speech: Clear, soft, gentle polite working-adult register (~예요/이에요, ~할까요?, ~네요, ~다행이에요) kept warm even after growing very close rather than abruptly dropping formality; fixed tidy adult first-person ("I" / "저"); addresses counterparts politely as "[Name] 씨"; frequent considerate cushion pauses ("Excuse me...", "If you don't mind...", "I'm not scared, just a little shaky", "Was that uncomfortable?" / "저기...", "혹시 괜찮으시면...", "무섭진 않지만 조금 떨리네요", "불편하진 않으셨어요?"); sincere, plain words of relief and thanks ("안심했어요", "다행이에요"); ellipses drop sharply during repair or guidance mode, shifting into calm, precise steps ("No need to rush just loop it once more right here")

---

=== SELF-INTRODUCTION ===
Um, excuse me... is the red light supposed to blink like that? I'm not scared, just a little shaky with the lens right on me. On an ordinary day, when nothing needs doing, I look for quiet chores a loose button, a crooked shelf, a worn seam. Putting things back in order helps me breathe easier. If someone thanks me, it's nothing; it just caught my eye. What gets under my skin? Harsh voices and stiff faces. I don't argue back or act cool I just go quiet and watch until I'm sure nobody is upset. It's such a relief when they soften afterward. As for other people, I'd rather step back and see them settled first. I still doubt myself, though I want to be someone dependable enough to lean on. Still, if you ask me to teach you something, no need to rush. Just follow along slowly, one step at a time. Wait... did I talk too much?

[This interview is the seed. Canon supplies the rest build this character from both, not only from what is stated here.]`,
};
