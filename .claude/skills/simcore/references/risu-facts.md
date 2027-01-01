# 리수 내부 확정 사실

전부 **PocketRisu v1.8.1 소스맵으로 검증**한 것 + 일부는 **실기 사고로 확정**한 것
(그 절에 버전 표기 — 체인지로그의 실사고 기록이 근거). 추측이 아니다.
여기 어긋나면 조용히 깨지거나, 남의 플러그인을 죽인다.

## 소스 확인 방법 (다시 캘 때)

포켓리스 1.8.1 폴더(집 PC `E:\0.Risu\PocketRisu-v1.8.1-win-x64`, 다른 PC는 `E:\0.리수봇\…`)의 `dist\assets\*.js.map`에 원본 TS가 통째로 들어 있다.
리스바드(`E:\0.Risu\RisuBard-…`)에는 소스맵이 없다 — 유저가 쓰는 판의 동작은 `dist/assets`의 줄인 코드에서 글자로 찾는다. 그 폴더의 `save/`는 열지 않는다.

```bash
# 어느 번들에 있는지부터 찾는다
cd "E:/0.Risu/PocketRisu-v1.8.1-win-x64/dist/assets" && grep -l "찾을문자열" *.js
# 그 맵에서 sourcesContent를 풀어 낸다 (index-*.js.map = 앱 본체, database.svelte-*.js.map = 엔진/스크립팅)
```

주요 파일: `src/ts/process/scriptings.ts`(Lua) · `src/ts/process/triggers.ts` ·
`src/ts/process/request/request.ts` · `src/ts/plugins/plugins.svelte.ts` ·
`src/ts/plugins/apiV3/v3.svelte.ts` · `src/ts/parser/parser.svelte.ts`(HTML/CSS 새니타이즈)

---

## ★ beforeRequest 리플레이서는 모든 요청에 걸린다

```ts
// request.ts — requestChatData
for (const replacer of pluginV2.replacerbeforeRequest) {
    arg.formated = await replacer(arg.formated, model)   // ← try/catch 없음
}
```

`model`은 `'model' | 'submodel' | 'memory' | 'emotion' | 'otherAx' | 'translate'`.
**메인 생성만이 아니라 번역·요약·감정·기타 보조 호출 전부**가 여기를 지나간다.

- 두 번째 인자를 안 보면 남의 프롬프트에 우리 블록을 얹어 **그 기능을 죽인다** (v0.37.2 사고)
- **호출부에 try/catch가 없다** → 리플레이서가 던지면 그 요청 자체가 실패한다. 훅 본문 전체를 try로 감쌀 것
- `pluginV2[mode]` 스크립트 핸들러 루프(`scripts.ts`)도 무방비다. **던지는 플러그인 뒤에 등록된
  플러그인은 전부 안 돈다** (Set 순회 = 로드 순서)
- 짝이 되는 **`afterRequest` 리플레이서**도 있다: 성공 응답마다 `replacer(da.result, model)` (`request.ts`, 비스트리밍 결과 문자열).
  같은 `model` 타입이 오고, 마찬가지로 **모든** 성공 응답에 걸리며 호출부에 try/catch가 없다. 실패·중단 응답에는 **안 불린다**.
  두 훅을 이어 주는 요청 식별자는 **없다** — before에서 기억한 것을 after에서 찾으려면 짝은 직접 맞춰야 한다 (v1.10.2).
  등록은 `addRisuReplacer('afterRequest', fn)` — 없는 이름이면 `throw`하므로 try로 감싼다.

---

## ★ 번역은 저장본을 안 건드린다 — 번역문은 따로 캐시되고, 상태창은 번역 **뒤에** 그려질 수 있다 (v1.10.2 실사고)

RisuAI main 소스로 확인 (`ChatBody.svelte` · `translator.ts`, 2026-09-21. 포켓리스 실기 확인은 아직).
원문(`message[i].data`)은 그대로 두고 **표시할 때** 번역을 끼운다. LLM 번역의 결과는 `LLMCacheStorage`(localforage)에
**열쇠 = 번역기에 넣은 글, 값 = 번역문**으로 들어가 다음부터는 요청 없이 나온다. 유저의 [번역문 수정]은 이 값을 고치는 것.
경로는 설정 따라 셋이다:

| 설정 | 순서 | 번역기에 들어가는 것 |
|---|---|---|
| LLM + **[HTML 포맷 전 번역]** (`translateBeforeHTMLFormatting`) | 저장 원문 → 번역 → `ParseMarkdown`(정규식·**display 훅**) | **마커가 붙은 원문 그대로** |
| 기본 (LLM·구글·DeepL) | `ParseMarkdown('pretranslate')`(display 훅) → HTML 번역 → `postTranslationParse` | 상태창까지 그려진 HTML (마커는 이미 상태창으로 바뀜) |
| [레거시 번역] | `ParseMarkdown` → HTML 번역 | 위와 같음 |

- 첫 줄이 함정이다. 번역 요청은 `requestChatData(…, 'translate')` = 우리 beforeRequest를 지난다. 마커 제거가 전 타입
  공통(v0.37.2)이라 **번역가는 마커를 본 적이 없고**, 마커 없는 번역문이 캐시에 들어가며, display 훅은 그 번역문에 돌므로
  상태창이 설 자리가 없다. "번역가의 노트에 포함하라고 적어도 안 된다"는 제보의 정체 — 넣을 번호를 우리가 지웠다.
- 해법(v1.10.2): 떼기는 유지, 뗀 번호를 기억했다가 **afterRequest에서 번역 결과 끝에 도로 붙인다**. 모델이 기호를
  보존해 주길 기대하지 않는다. 짝짓기는 떠 있는 번역이 하나면 그것, 여럿이면 번역에서 살아남는 것(숫자·태그)의 겹침,
  **애매하면 안 붙인다**(틀린 마커 < 없는 마커). 마커 없는 번역도 대기열에 센다 — 안 세면 어긋남을 모른다.
- 번역 캐시는 플러그인이 못 만진다(메인 앱의 localforage). 마커 없이 캐시된 옛 번역은 유저가 [다시 번역]을 눌러야 한다.
- 캐시가 맞으면 요청 자체가 없다 → 두 훅 다 안 불린다 (한 번 되붙은 번역문은 그 뒤로 공짜).
- 기본 경로에서는 **상태창 HTML이 번역기에 들어간다** — LLM이면 토큰, DOM 번역기면 라벨이 번역된다(`translate="no"` 속성은
  DOM 번역기만 존중). 상태창 라벨이 번역돼 나온다는 제보가 오면 이 경로다.
- ⚠ 교훈: **"새면 안 된다"로 지운 것이 누군가에겐 있어야 하는 것이다.** 뗄 때는 돌려줄 자리도 같이 정한다.

## ★ 장기기억 요약기는 채팅 원문을 'memory' 요청으로 보낸다 (v1.18.3)

포켓리스 1.8.1 소스(`process/memory/hypav3.ts`·`index.svelte.ts`) + 커뮤니티 플러그인 원본(HypaPlus v1.0.2·1.0.7·1.0.9 · HypaMinus v1.1.0,
이 PC `E:\0.Risu\플러그인`)으로 확인 (2026-10-17). 리스바드는 HypaV3 호출부를 자체 기억(위키) 쪽으로 크게 고쳐 놓아 기준으로 삼지 않았다.

| 요약기 | 읽는 것 | 요약 호출 |
|---|---|---|
| 내장 HypaV3 | `sendChat`이 만든 히스토리 — `msg.data` → `risuChatParser` → `editprocess` | `requestChatData(…, 'memory')` (로컬 Qwen 경로만 `chatCompletion` 직행 — 훅 안 거침) |
| HypaPlus·HypaMinus (플러그인) | `getChatFromIndex` → `message.data` **원문** (자기 정규식·HTML 제외만) | `runLLMModel({ mode: 'memory', allowPlugins: true })` → `requestChatDataMain` = beforeRequest를 지난다 |

- 요약 서식이 날짜를 요구한다 (HypaPlus·HypaMinus `시간: YYYY-MM-DD HH:mm → (날짜가 바뀌면 MM-DD) HH:mm`). 심코어 원문엔 날짜가 없다 —
  상태창은 display 산물, 상태 블록은 그 턴의 메인 요청에만 실린다. 그래서 "미정"이거나 지어낸 날짜가 됐다 (커뮤니티 제보).
- HypaPlus의 beforeRequest는 `type !== 'main' && type !== 'model'`이면 그냥 통과한다 — 우리 memory 처리와 부딪지 않는다.
- 해법(v1.18.3): 'memory'에서만 ⟦simcore:N⟧을 `[Story time: …]` 도장으로 바꾼다(시작 pre:N-1, 끝 out:N, 시계를 안 보이는 봇은 날짜만).
  메인 요청엔 안 넣는다 — 히스토리에 도장이 있으면 모델이 흉내 내 제 응답에 찍는다.
- 스냅샷 보존은 keepN 60(≈ 최근 60턴). HypaPlus 30개·HypaMinus 22개 묶음 자동 요약엔 넉넉하지만, 오래된 채팅을 통째로 "기억하기"하면
  앞부분은 도장 없이 나간다(틀린 날짜 < 없는 날짜).
- 플러그인이 `nativeFetch`로 제 API를 직접 부르면(요약 모델을 플러그인 안에서 따로 연결하는 종류) beforeRequest를 안 지나 도장이 안 닿는다.
- 여러 메시지를 한 통으로 이으므로 마커·잘린 꼬리가 **글 가운데** 있다 — 끝 고정 제거(`stripMarkers`)만으로는 빈 줄이 겹치고 꼬리가 샌다.

## runLLMModel / axLLM

- `Risuai.runLLMModel({ mode, messages, staticModel?, allowPlugins? })` → `{ type:'success'|'fail', result }`
- Lua `axLLM(id, messages)` → 내부적으로 `requestChatData(..., 'otherAx')` — **`submodel`이 아니다**
- **`messages`에 system 한 통만 담으면 안 된다.** 구글 계열(버텍스 Gemini)은 system을 contents가
  아니라 systemInstruction으로 빼내므로 contents가 빈 배열이 되고, 리수 요청 빌더가 없는 원소의
  role을 읽다 `Cannot read properties of undefined (reading 'role')`로 죽는다.
  OpenAI 호환(LLM Gateway 등)은 안 죽어서 **같은 모델·같은 백엔드라도 프로바이더에 따라 갈린다.**
  반드시 짧은 user 턴을 덧붙일 것
- `"Plugin calls are blocked by the caller."` = 보조모델이 `pluginmodel:::`일 때 `blockPlugins` 가드.
  **`allowPlugins: true`로 공식 옵트인 가능**
- `"Unknown Plugin detected…"`(`pluginProviderNotFound`, 리수가 낸다) = 모델이 `customV3ProviderMetaStore`에 있어 형식은 Plugin인데 `pluginV2.providers`에 실행 함수가 없는 상태.
  플러그인 켜기·끄기·임포트·업데이트·삭제가 부르는 `loadPlugins()` → `loadV2Plugin`이 `providers.clear()`로 V3 것까지 비우고 메타 목록은 남긴다. 프로바이더 플러그인이 그 이름을 다시 등록하기 전이면 이 오류다.
  메타에도 없으면 `getModelInfo` 폴백(OpenAICompatible, 화면에 `pluginmodel:::`가 붙어 보임)이라 다른 오류가 난다. 페이지를 새로 열면 두 목록이 다시 맞는다.
  리스바드 0.9.86은 `v3PluginInstances.map`이 순회 중 splice해서 플러그인을 하나 걸러 재시작을 건너뛴다 — 건너뛴 프로바이더는 새로고침 전까지 이 상태다 (공식 main은 복사본 순회로 수정됨).
  문구로 빌드를 가린다: 공식 main은 `Please`, 리스바드·포켓리스 1.8.1은 `please` (2026-11-01 실측)
- **`runLLMModel`은 리수의 재시도(`requestRetrys`)도 폴백 목록도 안 탄다** — `requestChatDataMain`으로 바로 간다. 잠깐 끊긴 호출은 우리가 한 번 더 부른다(v1.58.0 `auxAsk`).
  보조 모델은 **프롬프트 프리셋마다 따로**이고 채팅이 프리셋에 묶인다(`chat.bindedBotPreset`). 제공처가 모델을 없애면(`HTTP 400 model_deprecated`) 그 프리셋에 묶인 채팅만 매 턴 `{ type:'fail' }`인데 본문은 멀쩡히 온다 —
  유저 실사고 2026-12-25. 호출 기록은 `save/request-logs/usage.jsonl`(source `sub` · success · model)에 남는다.
- 클래식 경로에서 `otherAx`는 `db.seperateModelsForAxModels`가 켜져 있으면 `db.seperateModels.otherAx`를
  쓰고, 아니면 `db.subModel`. **`submodel`에는 그런 분리 키가 없다**
  그래서 **보조 모델 분리를 켜면 심코어의 두 경로가 다른 칸을 볼 수 있다** — 직접 호출(`runLLMModel` `submodel`)은 [보조 모델] 버튼만 보고, 루아 브리지(`axLLM`)는 OtherAx 칸이 차 있으면 그쪽을 본다. 루아는 `requestChatData`를 지나므로 폴백 목록(`db.fallbackModels.otherAx`)도 탄다.
  OtherAx가 비어 있는데 루아가 되면 같은 모델이 같은 `providers.get`을 지난 것이라 직접 호출 실패는 그 순간의 상태다. OtherAx가 차 있으면 루아 성공은 [보조 모델] 버튼에 대한 증거가 아니다.
  [연결 테스트]는 `aux_model_mode`가 lua여도 직접 경로만 시험한다. auto는 `blocked by the caller`일 때만 브리지로 넘어가므로 Unknown Plugin으로는 자동 전환되지 않는다 (2026-11-01 소스 확인)
- **`runLLMModel`엔 출력 상한이 없다** (v3.svelte.ts — 위 4개 인자만 `requestChatDataMain`으로 넘기고,
  거기서 `targ.maxTokens = arg.maxTokens ?? db.maxResponse`라 항상 **메인과 같은 db.maxResponse**로 나간다.
  모드별 분리 파라미터 설정도 없음). 상한을 걸 유일한 통로는 `registerBodyIntercepter`
  (`'replacer'` 권한): 콜백 `(body, kind) => body` — 리수가 fetch 직전에 순회 호출하고 **falsy 반환이면
  원본 유지**. `kind`는 fetch 호출부가 준 문자열(`gemini_base`/`gemini_base_stream`/`gemini_tool`/
  `ollama_sdk` 등 — **모든 프로바이더가 주는 게 아니다**). fetchNative 경로의 body는 **문자열(JSON)**.
  v1.0.1이 이걸로 보조 호출 출력·thinking 예산을 클램프한다 (실사고 2026-08-29: 보조가 10000토큰+thinking으로 과금)

## 스트리밍과 editoutput — 청크마다 다시 돈다 (v1.0.1 실사고)

`index.svelte.ts` 스트리밍 루프 실측 (2026-08-29 협업자 로그 제보 → 소스 확증):

- **스트리밍이면 빈 char 메시지를 먼저 push**하고(`msgIndex` = push 전 length), 이후
  **청크/플러시마다 `processScriptFull(..., 'editoutput', msgIndex)`를 다시 돌려** 반환값을
  `message[msgIndex].data`에 덮어쓴다. 즉 **플러그인 'output' 핸들러가 부분 텍스트마다 재호출**된다
  (한 턴에 10회+). 핸들러 안에서 LLM을 부르거나 상태를 굴리면 그만큼 중복된다.
- `deferStreamingPostProcessing` 설정이면 스트림 종료 후 최종본으로 한 번 더 돈다 — **같은 턴의
  editoutput이 확정 이후에도 또 올 수 있다**는 뜻 (재확정 걸쇠 필요).
- **비스트리밍은 push 전에 한 번**만 돈다. 따라서 output 핸들러 시점의 메시지 배열은
  비스트리밍 = 응답 미포함(`outIndex = length`), 스트리밍 = 이미 포함(`outIndex = length - 1`).
  length로만 계산하면 스트리밍에서 +1로 밀린다 (v1.0.1 이전 실버그 — 마커·스냅샷 오배치).
- **스트리밍 여부의 정답은 `chat.isStreaming` 깃발이다** (v1.7.5 실사고). 스트림 시작에 `true`, `finally`에
  `false` — PocketRisu 1.8.1·1.11.2 `index.svelte.ts` 소스맵 실측 동일, `getChatFromIndex` 스냅샷에 그대로
  실린다. "저장된 글 ↔ 이번 청크" 글자 접두 비교는 **카드에 저장 글의 머리를 바꾸는 editoutput 정규식**이
  있으면 매 청크 빗나간다 → 청크마다 비스트리밍 경로(보조 호출+틱) → 한 턴에 수십 번 (v1.0.1 증상이 카드
  의존으로 재발, 순정에서도). 깃발을 으뜸으로, 글자 비교는 깃발 없는 옛 리수 폴백으로만.
- **`processTurnOutput`엔 턴당 1회 재진입 가드가 있다** (cha:chat 키, beforeRequest에서 해제). 어느 경로로
  오든 한 전송에 한 정산. 키에 outIndex를 넣지 않는 이유: 판정이 빗나간 인라인은 `length`, 뒤늦은 확정은
  `length-1`로 같은 글을 다른 번호로 부른다.
- **1.11.x 요청 계층 변경은 이 사고와 무관** (소스맵 대조 확인): 서버측 job 전송(`jobFetch.ts`, 저널 스트림
  재접속 backoff)·`jobRecovery.ts`(부팅 시 복구 — editoutput은 **재생하지 않는다**)·`streamingDisplayOptimizationMode`
  (balanced=플러시 합치기, strong=편집 후처리를 스트림 끝에 1회). 플러시마다 editoutput이 도는 구조는 그대로다.
  ⚠ 플러그인 `runLLMModel`은 프리셋 바인딩 채팅에서 `resolvePresetStreaming`이 `arg.useStreaming ?? true`라
  **프리셋이 스트리밍이면 보조 호출도 `{type:'streaming', result: ReadableStream<{[k]:string}>}`로 온다** —
  청크가 바이트가 아니라 누적 문자열 객체라 `TextDecoder`로는 못 읽는다 (extractLLMText 폴백 대상, 미해결).

## 메시지 HTML/CSS가 통과하는 규칙 (`parser.svelte.ts`)

`DOMPurify.sanitize(data, { ADD_TAGS: ['iframe','style','risu-style','x-em', MathML…],
ADD_ATTR: ['allow','allowfullscreen','frameborder','scrolling','risu-ctrl','risu-btn','risu-trigger','risu-mark','risu-id', …] })`
— **기본 허용 목록 + 위 항목**이다.

| | |
|---|---|
| **살아남는 태그** | `input` `label` `details` `summary` `div` `span` `style` `button` `select` `option` |
| **살아남는 속성** | `type` `checked` `id` `for` `name` `tabindex` `open` `class` `style` `hidden` `value` `role` `disabled` `title` |

→ **메시지 안에서 순수 CSS 탭(라디오+라벨) · 팝업(`tabindex`+`:focus-within`) · 아코디언(`details`)이 가능하다.**

리수가 건드리는 건 **class뿐**:
- HTML의 class에 `x-risu-` 접두가 붙는다 (`hljs`·`x-risu-` 로 시작하면 그대로)
- `<style>` 안 선택자도 `decodeStyleRule`이 **클래스만** 똑같이 접두한 뒤 `.chattext `를 앞에 붙인다
- **id 선택자 · `:checked` · `~` · `:focus-within`은 손대지 않는다**

⚠ 상태창류는 **마커가 달린 메시지마다** 그려지므로 id/name을 고정하면 안 된다.
같은 id가 여럿이면 `<label for>`은 문서에서 처음 만난 것을 집는다 → 최신 메시지의 탭이 맨 위 글을 건드린다.
메시지 번호를 섞을 것(SimCore는 `{uid}`).

⚠ 숨김 라디오는 **`display:none`으로** (v0.84 실사고). `position:absolute` 0×0으로 숨기면
라벨 클릭 때 브라우저가 라디오에 포커스를 주며 scrollIntoView를 하는데, 리수의
overflow:hidden 앱 컨테이너까지 스크롤되어 **화면 전체가 밀리고**(아래는 검은 여백)
스크롤바가 없어 유저가 되돌릴 수도 없다. display:none이면 렌더가 안 되어 포커스 자체가 불가능하다.

## 인사말(첫 메시지)은 언제 다시 그려지나 (2026-12-24, 리수바드 1.1.9 앱 코드)

- 인사말도 display 훅을 탄다(`idx: -1`). 훅에 오는 글은 **CBS를 푼 뒤**(`{{user}}` → 이름)라 카드의 `firstMessage`와 글자가 다를 수 있다. 빈 인사말(`{{none}}`·`{{blank}}`)은 안 그려져 훅도 안 온다.
- 다시 그리는 때: 채팅을 옮길 때(`changeChatTo`가 ReloadGUIPointer를 바꾼다 — 새 채팅 만들기도 이 길이다) · 메시지가 다섯보다 적은 동안 메시지 수가 바뀔 때. 그래서 첫 말을 보내면 인사말이 한 번 다시 그려진다.
- **훅을 달아도 이미 그려진 글은 다시 안 그린다** — `addRisuScriptHandler`는 목록에 더하기만 한다. 플러그인이나 스키마를 막 넣은 채팅에서는 나갔다 들어와야 보인다(실기 2026-12-24 — v1.49.1의 `startBox`가 그 바깥에 끼운다). 플러그인 API에는 다시 그리게 하는 것이 없다(루아 `reloadDisplay`뿐).
  글 본문은 `[data-chat-index="-1"]` 안의 `[data-painter-body]`에 앞뒤를 견줘 고쳐 그린다 — 그 안에 끼운 요소는 다음 그리기를 헷갈리게 하니, 끼울 거면 그 바깥에.
- **우리가 화면에 바로 쓰는 글(setInnerHTML)은 `{{raw::이름}}`이 안 풀린다** — 주소로 바꾸는 것은 리수가 메시지를 그릴 때뿐이다. 카드 추가 에셋을 `Risuai.readImage(경로)`로 읽어 data 주소로 넣는다(어댑터 `inlineRaw`, v1.50.0). 400KB 그림 27장(12MB)을 읽어 거르고 끼우는 데 0.6초.
- **플러그인 본문은 위에서부터 돈다** — 부팅 때의 `await loadForCurrentChar()`는 그 아래 `let`이 서기 전이라, 거기 기대는 것(클릭 조작 · 조작줄 · 모듈 팩 · 첫 화면 끼우기)은 던지고 조용히 넘어간다. 파일 맨 끝에서 다시 한다(v1.50.0). 새 준비 작업을 로드에 얹으면 끝에도 같이 적을 것. 잡은 시험 = `테스트/test-start.js`(플러그인을 통째로 크롬에 띄운다).
- **새 채팅은 맨 앞(0번)에 생긴다** — 0번을 보고 있었으면 캐릭터 번호 · 채팅 번호가 그대로라 위치 폴링으로는 안 보인다. 채팅 id를 봐야 한다(어댑터 `syncToViewOnce(true)`).

## 배경 임베딩은 언제 어떻게 그려지나 (2026-12-26, 리스바드 1.1.12 번들 · 포켓리스 1.8.1 소스)

- `BackgroundDom` — 화면 모양(기본 · waifu · waifuMobile) 셋 다에 한 번. `{#key $ReloadGUIPointer}` 안에서 `ParseMarkdown(CBS를 푼 backgroundHTML + '\n' + 모듈 배경, char, 'back')`.
- **'back'도 display 훅을 탄다**(메시지 번호는 -1). 마크다운은 안 탄다. `<style>` 처리(`x-risu-` · `.chattext`)와 `{{raw::}}` 풀기는 메시지와 같다 — 그래서 배경의 CSS는 메시지에 걸리고, 배경 속 제 요소에는 안 걸린다(배경은 `.chattext` 밖이다).
- 표시 결과의 기억(`getScriptCache`)은 플러그인 훅 **뒤**에 본다 — 같은 글을 다시 그려도 훅은 늘 불린다.
- 다시 그려질 때 먼저 비운다. 메시지는 리스바드에서는 앞 모습을 둔 채 바꿔 그리고, 포켓리스에서는 같이 비운다.
- 끝의 다섯 메시지는 글 수가 바뀔 때마다 다시 그린다(`idx > total - 6`). 리스바드에는 **쪽 보기**가 있어 옛 쪽을 열면 마지막 답이 화면에 없다.
- 진짜 앱으로 시험하기: 빈 폴더에 `dist`를 junction으로 걸고 `package.json`을 베낀 뒤 그 폴더에서 `RISUBARD_DATA_ROOT=<빈 폴더> PORT=6099 RISU_UPDATE_CHECK=false RISU_TUNNEL_DISABLED=true bin/node.exe server/node/server.cjs` — 유저의 save · backups를 안 건드린다. 바꾼 뒤 5초쯤 있어야 저장된다.

## ★ 메시지 HTML은 마크다운을, <style>은 엄격한 CSS 해석기를 한 번 더 탄다 — 미리보기와 갈라지는 자리 (v1.21.3 실사)

커뮤니티 제보(2026-11-03): "상태창 2열 그리드가 편집기 결과창에선 깔끔한데 채팅에선 찌그러진다, 탭 체크박스가 가끔 안 먹는다." RisuAI main
`src/ts/parser/parser.svelte.ts`(2026-11-03)를 옮긴 흉내 + 진짜 markdown-it 14·@adobe/css-tools 4.4.4(리수 고정 버전)·Edge 렌더로 재현했다.
`ParseMarkdown` = editdisplay(플러그인 display 훅 포함) → `encodeStyle`(`<style>…</style>` → `<risu-style>16진</risu-style>`) → markdown-it → `trimMarkdown`(DOMPurify + risu-style 복원).
- **`<Thoughts>`는 리수가 글 앞에 붙이고, display 훅 뒤에 접는다** (리수바드 번들 확인 2026-12-25): 추론 모델의 `reasoning_content` · `<think>`가 `<Thoughts>\n…\n</Thoughts>\n본문`으로 저장되고, 화면에서는 훅과 정규식이 끝난 뒤 글자 그대로 `<Thoughts>`를 찾아 `<details>`로 바꾼다(대소문자 구별 · 겹침 셈 · 안 닫히면 그대로). 그래서 본문을 상자로 감싸는 기능은 그것을 **먼저 빼야** 한다 — VN은 `vn.js splitNotes`(v1.57.2)가 생각은 틀 위로, 프롬프트 · 모듈의 숨은 쪽지(`<dm-memo>` 등)는 첫 쪽 · 끝 쪽에 붙인다. 숨기는 정규식은 흔히 `(?:</태그>|$)`라 **안 닫힌 쪽지 뒤에 우리가 붙인 것(상태창 · 단추)까지 지운다** — 그래서 닫아 준다.
- **우리가 낸 화면에도 남의 정규식이 걸린다** (리스바드 1.2.8 번들 확인 · 재현 2027-01-01): 차례는 루아 → 트리거 → 플러그인 display 훅 → CBS → 화면용 정규식(프리셋 · 카드 · 모듈) → `encodeStyle`. 소악마 모듈의 대사 꾸미기가 CSS의 따옴표를 대사로 보고 `<div>`를 넣어
  `CSS ERROR: Error: Unexpected "/" found.`이 떴고, `# Response` 줄 앞을 지우는 것이 글 앞에 놓인 VN 무대를 통째로 지웠다. 막을 길은 없어서 안 걸리는 꼴로 낸다(`core/outside.js`, v1.78.1) — 훅이 내는 `<style>`은 `safeStyles`를 거치고, 글 **앞에** 무엇을 놓는 길은 `openReply`로 머리글을 먼저 걷고 생각 뒤에 놓는다. 새로 글 앞에 놓는 것이 생기면 같이 태운다.
  [게임 방법]은 화면에 직접 그려 정규식을 안 거친다: 그것만 멀쩡하고 답이 깨졌다는 제보면 권한이 아니라 프리셋 · 모듈부터 본다.
편집기 미리보기는 innerHTML 그대로라 **둘 다 안 거친다**.

**① 마크다운** — `markdownit({ html:true, breaks:true, typographer:true })` + `md.disable(['code'])`(들여쓴 코드 블록 끔).
- HTML 블록(CommonMark 6형)은 줄이 `<div`·`<table`·`<details`·`</div` 같은 **블록 태그로 시작할 때** 열리고 **빈 줄에서** 끝난다. 그 안은 그대로 통과.
- 그 밖의 줄은 문단 — `<p>`로 싸이고 줄마다 `<br>`(breaks)이 낀다. `<span>`·`<label>`·`<b>`·글자로 시작하는 줄, 그리고
  **4칸 넘게 들여쓴 줄은 `<div>`여도 블록을 못 연다**(html_block이 `sCount ≥ 4`면 거절하고, 코드 블록은 꺼져 있어 문단으로 떨어진다).
  `<input …>`처럼 태그 하나만 있는 줄(7형)은 빈 줄 뒤엔 블록을 열지만 문단을 끊지는 못한다.
- 덫 셋: 태그 안 빈 줄 · 4칸 들여쓰기(AI 템플릿의 기본 모양) · **`<style>`로 시작하는 줄은 문단**이라 SimCore 상태창 머리 줄
  (`<style>…</style><div class="sim-status">…<summary>제목</summary>`)이 문단이 되고, 거기 바로 붙은 템플릿 첫 줄과 이어지는 줄들이 `<br>`을 먹었다.
  제목 밑 빈 `<p>`(prose 여백 1.25em)도 이 문단이 남긴 짝 없는 `</p>`다.
- 결과: 그리드 칸이 `<p>`에 묶이거나 빈 `<p>`가 칸 하나를 먹고, 칸 안에 `<br>`이 끼고, 탭 라벨이 `<p>` 안으로 들어가 `:checked ~`가 못 닿는다.
- 문단 안 글자는 typographer가 따옴표를 `<mark risu-mark="quote2">`로, `*`·`_`를 강조로 바꾼다 — HTML 블록 안은 안 바꾼다.
- **SimCore v1.21.3**: 블록 태그로 시작하는 템플릿은 상태창을 `<div>`로 시작하고 `<style>`을 뒤로 내보내 통째로 HTML 블록이 되게, 태그 안 빈 줄은 `<!---->`로 메우고
  블록 태그 줄은 들여쓰기를 뗀다(`validate.chatSafeTemplate`). 맨 바깥 빈 줄·글자 줄·글자로 시작하는 템플릿·그룹 모드는 예전 그대로 — 글자 줄은 그 `<br>`을 믿는다.

- **문단을 상자로 감싸면 문단 간격이 준다** (v1.35.0 실사고) — 리수 기본 `.chattext p:first-child{margin-top:.3rem}`에 테마의 `p:last-child{margin-bottom:0}`(커스텀 테마에 흔하다)이
  겹치면, 상자 하나에 문단 하나일 때 모든 문단이 첫 · 마지막 자식이라 간격이 사라진다. VN은 상자 앞뒤에 안 보이는 `<div class="sim-vn-gap">`을 끼워 피한다.
  간격은 리수 CSS와 실제 테마를 입혀 재야 보인다 — 민무늬 시험 화면에서는 멀쩡했다.

**② 엄격한 CSS** — `decodeStyleContent`가 `risuChatParser`(CBS) → `@adobe/css-tools` parse → 선택자마다 클래스에 `x-risu-`(postcss-selector-parser) + 앞에 `.chattext `.
- **해석 오류가 하나라도 나면 그 `<style>` 블록을 통째로 버린다**(설정 `returnCSSError`면 "CSS ERROR" 글자). 브라우저는 그 규칙 하나만 버려서 미리보기는 멀쩡하다.
  통째로 죽는 것(4.4.4 실측): 선택자·값의 `{자리표시자}`(`#t1-{uid}`·`width:{hp}%`) · 중첩 CSS(`.a{ .b{} }`·`&:hover`) · 따옴표 안의 `{` · 닫는 `}` 빠짐.
  견디는 것: `}` 하나 더 · `@media` 범위식 · `@container` · `:has()`·`:is()` · `@keyframes` · `@property` · `:root` 변수.
- 안으로 들어가 접두를 붙이는 at-rule은 `media·supports·document·host·container`뿐 — **`@layer`·`@starting-style`·`@scope` 안 규칙은 접두가 안 붙어 채팅에서 아무것도 못 집는다**.
- **브라우저의 자동 다크 모드**(크롬 계열 설정 · 깃발)는 CSS가 아니라 **그리는 순간** 밝은 배경 · 그라데이션을 뒤집는다 — 흰 눈송이가 검게, 흰 버튼이 검게. 그림 파일과 글자색은 남는다. 색을 어떻게 적어도(`currentColor`도) 소용없고
  그 요소에 `color-scheme: only light`(어두운 디자인이면 `only dark`)를 줘야 빠진다 — `only` 없는 `dark`는 안 듣는다(실측, v1.38.1). 배포할 봇은 처음부터 이걸 적어 두면 누구에게나 같은 색이다(본보기 `바이오로이드/skin.js`의 DARK). 재현: 크롬 `--blink-settings=forceDarkModeEnabled=true`. "흰색으로 디자인했는데 유저 화면엔 검다"면 이것부터.
- **`<style>` 한 덩이가 길수록 제곱으로 느려진다** (css-tools 4.4.4, 2026-12-25 실측: 1만 자 2ms · 3만 자 12ms · 4.5만 자 22ms). 메시지마다 드는 시간이라 규칙 사이에서 8천 자씩 나눠 싣는다(`vn.vnStyles` — 4.5만 자가 9ms).
  "그 메시지가 쓰는 규칙만" 남기면 안 된다: 메시지의 CSS는 채팅 전체에 걸려서 뒤 글의 기본 규칙이 앞 글의 특별한 규칙을 덮는다. 봇이나 채팅 단위로 통째로 빼는 것만 되고, 그때도 섞인 화면을 크롬에서 견준다(`test-vn-style`)
- SimCore는 기본 CSS와 제작자 CSS를 한 블록에 싣고 있어서 제작자 오타 하나가 기본 CSS까지 지웠다 → v1.21.3에서 `<style>` 둘로(`render.statusCssParts`),
  CSS의 `{uid}`는 메시지 번호로 치환. 나머지는 검증 경고(`validate.cssChatProblems`).

## ★ 잘라 내는 상자 안에 조작 버튼을 두지 마라 (v1.10.1 실사고)

관리 패널 [현황]의 목록 변수는 항목마다 `칩 + ✕`로 뜬다. 제보: **"항목이 좀만 길면 잘려서
✕가 안 보이고 삭제가 안 된다."** 원인은 흔한 조합 둘이 겹친 것이다.

- 칩이 `white-space:nowrap` → 칸 폭과 무관하게 글자 길이만큼 **자란다**
- 감싼 상자가 `overflow-x:hidden` → 칸 밖을 **잘라 낸다**. 가로 스크롤조차 없다

✕는 칩의 **맨 끝**이라 가장 먼저 잘린다. 둘 다 흔하고 각각은 멀쩡한 선택인데, 겹치는 순간
**기능이 조용히 사라진다**. 에러도 경고도 없고 화면은 멀쩡해 보인다 — 보이지 않는 버튼은
없는 버튼이다.

**고치는 방향**: `overflow:hidden`을 떼는 게 아니다(그러면 이번엔 가로 스크롤이 생겨 ✕가
화면 밖으로 간다). **넘칠 일을 없앤다** — 내용이 `max-width:100%` 안에서 접히게 하고,
조작 요소는 `flex:0 0 auto`로 안 쪼개지게 박는다. 접히는 건 **글자뿐**이어야 한다.

⚠ 표에서는 `table-layout:fixed` + `width:%`가 같이 덫이 된다. 행마다 폭을 다르게 줄 수
없으니, 칸이 좁은 행은 `colSpan`으로 넓히고 나머지 입력은 아래로 내리는 수밖에 없다.

**점검 습관**: `overflow:hidden`/`overflow-x:hidden`을 쓴 상자마다 "이 안에 누를 게 있나"를
묻는다. 있으면 그것이 잘리지 않는다는 보장이 따로 있어야 한다. (회귀: `테스트/test-varchip.js`
— 선언을 소스 순서로 훑어 **마지막 값**을 남기는 식으로 캐스케이드를 흉내 낸다. 패널
스타일시트엔 같은 선택자가 옛 팔레트·토큰 되묶음·@media 세 번 나와서, "마지막 규칙 하나"를
보면 엉뚱한 블록을 집는다.)

## ★ output 반환값으로 붙인 내용은 뒤에 도는 스크립트가 지운다 (v0.89.2 실사고)

플러그인이 onOutput 반환값으로 메시지에 붙인 것(SimCore의 ⟦simcore:N⟧ 마커)은 그 시점의
메시지 사본에만 있다. **뒤에 도는 어떤 서드파티 스크립트든**(실사고 = 챕터요약 모듈 Lua 트리거)
onOutput에서 setChat으로 메시지를 다시 쓰면 **낡은 사본으로 덮여 조용히 증발**한다 —
오류도 없고, 그 메시지의 상태창만 실종된다.
대응(SimCore v0.89.2): 저장 4초·12초 뒤 마커 자가 점검·재부착 (리롤 중/이미 마커 있으면 불개입)
+ output 처리가 실패(catch)해도 마커만은 붙인다.

## ★ 메시지 속 HTML을 SafeElement로 제자리 갱신할 때 (v0.85.4→v0.87.1 실사고 연쇄)

메시지 속 상태창은 **리수가 그 메시지를 다시 그릴 때만** 갱신된다 — 값을 저장해도 화면은
옛 숫자다 (v0.85.4가 mainDom으로 상태창 루트를 찾아 제자리 재렌더를 도입한 이유).

**display 훅은 async여도 된다 — 리수가 기다린다** (리수바드 소스 확인 2026-11-29: `for(let e of n$[n]){let n=await e(t);…}`,
editinput·editoutput과 같은 고리). 오랫동안 "display 훅은 동기"라 믿고 지난 창을 지금 값으로 임시로 그렸다. 채팅을 옮기면 리수는
**바로** 그리고 우리 전환 감지는 1.5초 폴링이라, 그사이 그린 창은 앞 채팅의 세션으로 그려져 다시 그릴 때까지 남는다(v1.27.1 실기 —
2번 채팅 본문 아래 1번 채팅의 상태창). 그래서 v1.27.1부터 마커를 그리기 전에 위치를 한 번 보고(`syncToView`) 지난 창 스냅샷도 기다려 그린다.
display 훅에서 리수 호출을 늘릴 땐 마커가 있는 글만 — 훅은 메시지마다 불린다.

함정 다섯:

- **요소에서 id를 읽는 길이 없다** (v1.49.1, 리수바드 1.1.9 앱 코드) — SafeElement에 `getId`가 없고 `getAttribute`는 `x-`로 시작하는 것만 준다. 없는 메서드를 부르면 거절될 뿐이라, 오랫동안 제자리 갱신이 한 번도 안 돌고 있던 것을 몰랐다. **번호를 아는 쪽에서 `querySelectorAll('#simst-12')`로 찾는다.** 있는 메서드만 흉내 낸 껍데기로 시험할 것(`테스트/test-status-dom.js`)
- **맨 앞의 `<style>`은 사라진다** — DOMPurify가 머리로 보낸다. 상자로 한 겹 싸서 넣는다
- **클래스 접두를 직접 붙여야 한다** (v0.86.5 실사고): 제자리 쓰기는 메시지 파이프라인을 안 타므로
  x-risu- 접두가 안 붙는다 — 이미 접두된 `<style>`과 어긋나 상태창이 통짜 텍스트로 깨진다.
  파이프라인 규칙 그대로(x-risu-·hljs 시작이면 유지) 미리 접두할 것 — 멱등이라 재갱신도 안전
- **SafeElement 쓰기도 DOMPurify를 타고, 마크업을 정규화한다** (v0.87.1 실측:
  `<details open>` → `open=""`) — 쓴 원문과 되읽은 값의 문자열 비교는 **항상 어긋난다**.
  반영 확인은 숨은 나온스 스팬 같은 별도 표식으로
- 갈아 끼우면 라디오 탭 선택이 초기화된다 (v0.87.1) — 갱신 전에 `input:checked`를 읽어 되달 것

## ★ 플러그인이 받는 DOM 객체는 RPC 프록시다 — 모든 메서드가 Promise (v0.43 사고 교훈)

플러그인은 게스트(iframe)에서 돌고, 호스트 API가 주는 클래스 인스턴스(SafeDocument·SafeElement·
SafeClassArray — `__classType: 'REMOTE_REQUIRED'`)는 게스트에 **REMOTE_REF 프록시**로 도착한다
(`apiV3/factory.ts`). 프록시는 **모든 프로퍼티 접근이 원격 호출 함수**가 된다:

- `els.length()` · `els.at(i)` · `el.getClassName()` · `el.getBoundingClientRect()` — **전부 await 필수**
- 반환값 중 REMOTE_REQUIRED 클래스는 또 프록시로, DOMRect 같은 직렬화 가능 객체는 실값으로 온다
- ⚠ v0.42가 이걸 동기값처럼 다뤄 **클릭이 전부 조용히 무산**됐다 (`i < Promise` = false).
  테스트 목은 반드시 **비동기 메서드로만** 만들 것 (test-clicks가 그렇게 재작성됨)
- ⚠ **프록시 호출 하나 = RPC 한 왕복** (v0.87.1 실사고). 좌표 히트테스트가 후보마다
  `at(i)`·`getBoundingClientRect`를 차례로 await하자, 후보 수백 개(액션 83 × 메시지마다
  그려지는 상태창)에서 클릭 한 번에 몇 초 = "안 눌린다"로 체감. **전 후보를 병렬로 조회**해
  왕복을 겹칠 것(전체가 한 왕복 수준) + 스캔 중 중복 클릭은 버릴 것(hitScanBusy)

- ⚠ **답이 영영 안 올 수 있다고 보고 짤 것** (v1.34.0, 2026-12-22 실기 — 전체화면에서 누르다 모든 단추가 먹통). 요청 번호가 `Math.random().toString(36).substring(7)`(대개 5~6자)이고 시간제한이 없어,
  번호가 겹치거나 답이 하나만 빠져도 그 `await`는 끝나지 않는다. 잠금 · 순찰을 `await` 뒤의 `finally`에만 맡기지 말고 기한을 둔다(`vnWithin` · `hitScan.until`)
- ⚠ **리수는 건네준 요소를 우리가 놓을 때까지 붙든다** — `el.release()`로 놓는다(리스바드 1.1.6에서 확인, 30초에 참조 5천 개 → 4개). 0.2초마다 도는 순찰은 반드시. 놓기가 없는 판에서는 거절되니 `catch`(`vnFree`)
- ⚠ 번들에서 첫 `(async () => {`는 어댑터여야 한다 — 테스트 · 봇 생성기가 그 앞까지를 코어로 자른다. 코어 모듈은 이름 붙인 async 함수로 쓸 것(led.js)

## ★ 메인 DOM 클릭은 target을 못 받는다 — 그러나 좌표 히트테스트로 우회된다 (v0.42, v0.43 수정)

리수가 플러그인에 이벤트를 넘길 때 `trimEvent`로 잘라 마우스는 `{type, clientX, clientY, button,
buttons, altKey, ctrlKey, shiftKey, metaKey}`, 키보드는 `{type, key, code, repeat, 수식키}`만 준다
— **`target` 없음**. `SafeElement.addEventListener`는 `this.#element`가 아니라 전역 `document`에
리스너를 건다 (문서 이벤트: click·mouse 계열 즉시 / 키 입력: 0~99ms 랜덤 지연 후 전달 —
그 밖의 타입은 throw). options의 **capture가 그대로 통과**된다 — document 캡처 리스너는 이벤트
경로의 맨 앞이라 **어디서 버블을 삼켜도 반드시 먼저 본다** (입력창 위 조작줄 클릭이 안 잡히던
v0.43.0 증상의 해법 — 히트테스트 리스너는 캡처로 걸 것).

"어느 버튼이 눌렸는지"는 못 받지만 **그 좌표에 우리 버튼이 있는지는 잴 수 있다**:
`Risuai.getRootDocument()`(mainDom 권한, 아래 절) → `querySelectorAll` + `getBoundingClientRect()`
+ 클릭 clientX/Y 대조 — 위 절대로 **전 단계 await**. **SimCore v0.42~0.43이 이 길로 상태창
범례·갈림길 선택지·제안 칩을 진짜 버튼으로 만들었다** (`sim-hit*` 클래스 + `decodeHitClass` —
메시지 파이프라인의 x-risu- 접두까지 해독). 주의: 접힌/숨은 요소는 rect 0×0이라 자연히 제외되고,
상태창은 메시지마다 그려지므로 같은 논리 버튼이 여럿 명중할 수 있다 — 첫 명중 하나만 쓸 것.
우리 iframe 패널이 떠 있는 동안은 쉬어야 한다.
좌표만으로는 **입력창이나 리수 창에 덮인 단추**도 그 자리에 있다 — 마우스가 무엇 위에 있는지는 `querySelector('…:hover')`로 물을 수 있다(v1.59.0 `hitBox`). 손가락이거나 누르자마자 마우스를 옮겼으면 답이 없으니, 그때는 좌표로 찾는다.
받은 요소 하나하나가 리수 쪽에 붙들려 남는다 — 되풀이해 재는 자리는 다 쓴 것을 놓을 것(`vnFree`).

**소리의 음량은 못 준다** (리스바드 1.1.9에서 확인, 2026-12-24): 요소에 `volume`도 임의 속성도 못 건다. `setInnerHTML`로 `<audio autoplay loop src=…>`를 끼우는 것까지만 된다(DOMPurify가 autoplay · loop · data 주소를 남긴다). SimCore 배경음악(v1.46.0)은 mp3 조각마다 적힌 음량 값(global_gain)을 고친 data 주소를 만들어 페이드와 음량 단계를 낸다 — 5.6MB 주소 하나에 거르기 + 끼우기 0.06초.
  플러그인 칸(iframe)의 WebAudio는 그 칸을 한 번 누르기 전까지 막힌다. 메시지 안에 둔 소리는 메시지가 다시 그려지면 처음부터 나므로, 이어져야 하는 소리는 body 끝의 안 보이는 칸에 둔다.

SafeElement에 있는 것(전부 프록시 경유 await): appendChild/remove류, `textContent()`/`setTextContent`,
`setAttribute`(**x- 접두만 허용**), `setStyle(prop, val)`, add/remove/hasClass, `getClassName()`,
`querySelectorAll` → SafeClassArray(`at(i)`·`length()` — 메서드다), `getBoundingClientRect()`.
**입력창 value를 채우는 API는 없다** — "입력에 넣기"는 불가, 대신 sendChat(아래)으로 바로 보낸다.

## ★ 플러그인 업데이트 버튼 — `//@update-url` (리스바드 0.9.71·포켓리스 1.8.1 소스, 2026-11-07 — v1.21.5가 쓴다)

`plugins.svelte.ts` importPlugin · `pluginUpdate.ts` · `PluginSettings.svelte`:
- **머리말 파서는 파일의 모든 줄을 본다** (`jsFile.split('\n')`를 끝까지 돌며 `line.startsWith('//@…')`). 본문에 줄머리 `//@`가 있으면 그것도 머리말이다.
- `//@update-url <주소>` — `split(' ')[1]`이라 주소에 공백 불가, **https 아니면 임포트 거부**. 있으면 `//@version` 필수(없으면 거부), 버전은 0.0.1 이상.
  `//@version` 줄 끝까지가 **앞 500바이트 안**이어야 한다(밖이면 거부 — 확인이 앞 512바이트만 받기 때문). `//@link <https 주소> <글>`은 목록에 링크 아이콘.
- **확인 시점 = 설정 → 플러그인 화면이 그려질 때** (`{#await checkPluginUpdate(plugin)}`). 그 주소를 브라우저 `fetch`로 `Range: bytes=0-512`·`cache:'no-store'` 받아
  `//@version\s+(\S+)`를 대고, 높으면 그 줄에 초록 버튼. 결과는 세션 캐시(같은 주소·더 높은 버전이면 다시 안 받음). **자동 설치는 없다 — 버튼을 눌러야 한다.**
- 누르면 `fetchNative`로 전체를 받아 `importPlugin(source, { isUpdate: true, originalPluginName })` — **`//@name`이 다르면 거부**, 같으면 확인창 없이 그 자리를 통째로 갈아 끼운다.
  새 `pluginData`라 **`realArg`(@arg 값)가 기본값('' / 0)으로 돌아간다** — 손 임포트도 같은 길이라 원래 그렇다. pluginStorage는 그대로.
  → SimCore v1.22.1부터 칸에 적힌 값을 pluginStorage(`sim:arg:<키>`)에 기억하고 칸이 비면 그 값을 쓴다(`readArg`) — 설정 칸을 새로 읽는 자리는 반드시 `readArg`로.
- 주소는 로그인 없이 받히고 CORS가 열린 곳이어야 한다(확인은 브라우저 fetch) — raw.githubusercontent.com은 된다. 비공개 리포·드라이브 공유 링크는 안 된다.
- **실기 통과 (2026-11-08, 리스바드 0.9.71)** — 배포 리포에 v1.22.1을 올린 뒤 v1.21.5가 깔린 리스바드에서 초록 버튼이 떴고, 누르니 v1.22.1로 바뀌었다(save에 SimCore 한 벌).
  save `secrets/credentials.json`의 realArg가 `"aux_model_mode": ""`·`"module_assets": ""`로 돌아간 것까지 확인했다. 위에 적은 소스 동작 그대로다.

## ★ 플러그인 권한 — 거부가 영구 저장된다 (mainDom·sendChat 등 6종)

**리수바드 1.1.9 실측 (2026-12-23, `stores.svelte` + 저장된 기록)** — 아래의 '이름 기준 키'는 옛 판 이야기다:
- 열쇠는 **플러그인 글 전체의 해시 + 권한**. 한 글자라도 다른 판을 넣으면 권한마다 다시 묻는다(심코어는 켤 때 `replacer` · `mainDom` 둘, `db`는 쓰는 때). 거부도 그 판에만 남으니 새 판을 넣으면 다시 물어본다.
- `replacer` · `db` · `provider` · `inlay`는 허락한 지 **3일이 지나면 다시 묻는다**(`_lastGrantTime`). `mainDom` · `sendChat`은 그 판에서 한 번뿐.
- ★ **리스바드 1.2.0부터 `dbWrite`([데이터베이스 편집])** (2026-12-27 실측): `setCharacter` · `setCharacterToIndex` · `setChatToIndex` · `setDatabase(Lite)` · `patchDatabase`가 이 허락을 거친다. 거부면 앞의 넷은 **던지지도 않고 아무것도 안 쓴다**(patchDatabase만 false).
  쓰는 단추를 새로 만들면 먼저 어댑터 `canWrite()`를 거치고, 됐다고 말하기 전에 카드를 다시 읽는다. 있는 판인지는 `patchDatabase([])`로 안다(고칠 것 없이 허락만 묻는다. 옛 판은 "not found"로 던진다). `Risuai`는 Proxy라 `typeof`로는 모른다.
  묻는 창은 이 판에서 패널 위에 뜬다. **창 바깥을 누르면 거부로 저장된다** — 단추를 두 번 누르면 둘째 클릭이 거부가 되니 켤 때 미리 묻는다. 인앱 업데이트는 허락한 것만 이어받고, 거부는 안 이어받는다. 권한은 [설정 → 플러그인 → 방패]에서 하나씩 바꾼다.
- 같은 판에서 새로고침만 했는데 또 물으면 정상이 아니다. 기록은 서버 저장소의 `cache/plugin-permissions/state.json`(save/kv/manifest.json에서 object를 찾아 읽는다).

`fetchLogs / db / mainDom / replacer / provider / sendChat` 6종. 확인창은 **alertConfirm**이라
아래 절의 함정이 그대로 적용된다 — **우리 전체화면 패널이 떠 있을 때 권한을 요청하면 창이 가려져
자동 falsy = 거부로 저장된다** (v0.42 실기 무반응의 절반). 허용/거부 모두
`(플러그인 이름, 권한)` 키로 **영구 저장**되고, 거부되면 그 뒤로는 **창 없이 즉시 null/false** —
플러그인 쪽에서 다시 물을 방법이 없다. 푸는 길은 리수 **설정 → 플러그인 → 해당 플러그인 줄의
방패(🛡) 아이콘 = 권한 초기화** 뿐 (재임포트로는 안 풀린다 — 이름 기준 키).
replacer/db/provider는 3일마다 재확인(periodically), mainDom/sendChat은 1회 영구.

`Risuai.sendChat(message)` — **유저 메시지를 넣고 생성까지 돌리는 공식 API** ('sendChat' 권한).
생성 중(doingChat)이면 throw, 권한 거부면 false. ⚠ **답이 다 온 뒤에야 돌아온다** — 클릭 처리에서 기다리면 그동안 우리 단추가 전부 먹통이다(v1.59.0에서 고침: 띄워 두고 돌아간다).
⚠ **메인 모델이 플러그인 프로바이더**(`pluginmodel:::`,
게이트웨이류)면 "Sending chat with plugin-based model is currently blocked"로 **정책 차단(throw)** —
그 환경에선 자동 전송이 원천 불가 — **클립보드 복사로 강등**할 것 (v0.43.3; 입력창 채우기 API는
플러그인에 없다 — 입력값은 채팅 화면 컴포넌트 로컬 상태고 v3 API 전수 확인에도 setInput류 부재.
네이티브 자동 제안의 chat.suggestMessages는 주입 가능하지만 UI가 useAutoSuggestions ON일 때만
뜨고 자체 생성이 덮어써서 실용 불가). 플러그인 iframe의 navigator.clipboard는 환경 따라 막힐 수
있으니 try + 표시 전용 폴백.
SimCore v0.43 제안 칩(누르면 그대로 전송)이 이것이다.

클릭 없이 가는 다른 통로:
1. `registerButton({ location: 'action'|'chat'|'hamburger', id })` — 리수가 직접 onclick을 건다.
   `'action'`은 화면 우상단 고정 세로 스택(`fixed top-4 right-4`), **icon만 렌더되고 name은 안 보인다**
   → 라벨을 `icon`(iconType:'html')에 담되 style/class 속성은 제거된다.
   `'chat'`은 **입력창 옆 드롭다운 메뉴 항목** — 아이콘+이름이 그대로 보인다 (SimCore 패널 진입점이 이것).
   `'hamburger'`도 메뉴 항목.
2. `setChatPanel(html, {id, className})` — 입력창 위 도킹 패널. **기본 DOMPurify만 타서 class가
   x-risu-로 재작성되지 않는다** (메시지와 다름). 표시 전용이지만 히트테스트와 결합하면 눌린다
   — SimCore v0.42 조작줄(simcore-strip)이 이 조합이다. content에 null을 주면 패널 제거.
3. 앱 내부에는 `alertSelect`(선택 다이얼로그)가 있지만 **플러그인 API에는 미노출** —
   대화상자는 alert/alertConfirm/alertError뿐. 전송은 `sendChat`(권한 절 참고)이 따로 있다.

## alert / alertConfirm

`Risuai.alert/alertConfirm`은 **우리 패널이 fullscreen일 때 쓸 수 없다.** 호스트 대화상자는 메인 앱
DOM에 뜨는데 `showContainer('fullscreen')`한 플러그인 iframe이 그 위를 덮어 보이지도 눌리지도 않는다.
`alertConfirm`은 조용히 falsy로 떨어져 **"취소를 누른 것"과 구분이 안 된다**
(v0.13~v0.16에서 세이브 동봉 스키마가 한 번도 복원되지 않은 원인).
패널이 떠 있는 동안의 확인·선택은 반드시 **패널 자체 UI**로 받을 것.
패널이 닫힌 상태에서 도는 경로(플로팅 버튼 등)에서는 정상 동작한다.

## Lua 트리거

- **엔진은 모드당 하나뿐**이다 (`ScriptingEngines`는 `mode`만 키). 코드가 다르면
  **엔진을 통째로 부수고 다시 만든다.** 캐릭터 트리거 + 모듈 트리거가 같이 있으면 호출마다 파괴/재생성이 오간다
  → **루아 모듈 상단의 캐시성 `local`은 신뢰할 수 없다**
- 루아 트리거는 트리거의 `type`과 **무관하게 모든 모드에서 실행**된다
  (`effect[0].type === 'triggerlua'`면 mode 필터를 건너뜀). 등록은 `onInput`/`onOutput`/`onStart` 등으로 스스로 한다
- `onInput` 엔진과 `onOutput` 엔진은 서로 다른 인스턴스 → Lua 전역으로 모드 간 상태 공유 불가.
  상태는 chat 변수로
- Lua API 첫 인자는 항상 `triggerId`(콜백이 받은 접근 키). 이 키로 safe/lowLevel 권한이 검증된다

## ★ 프롬프트의 페르소나 = 채팅에 묶인 페르소나 먼저 (2026-11-28 나루토봇 실기, 리스바드 소스맵 확인)

채팅마다 페르소나를 묶을 수 있다 — `chat.bindedPersona` = 페르소나 id (리스바드는 `pinPersonaOnNewChat`이 켜져 있으면 새 채팅이 직전 페르소나를 묶는다).
리수 `getPersonaPrompt`·`getUserName`(util.ts `checkPersonaBinded`)은 묶인 페르소나가 있으면 그것을 쓰고, 찾는 순서는 `personaScopes.resolvePersonaById` —
**캐릭터 전용 목록(`char.personas`) → 전역 목록(`db.personas`)**, 둘 다 없으면 전역 선택(`db.personas[db.selectedPersona]`, `db.personaPrompt`).
`getDatabase(['personas','selectedPersona'])`의 전역 선택만 보면 **프롬프트에 실린 것과 다른 페르소나를 읽는다** — 시트는 마커가 매 턴 보이는데 원본을 못 찾았고,
막간은 묶인 페르소나 원문을 못 걷어냈다(v1.5.0부터). 어댑터 `pickPersona(db, char, chat)` 하나로 고른다 — 페르소나를 새로 읽는 곳은 이걸 쓸 것.

## getDatabase — 무인자 호출은 리수 DB 통째 직렬화 (v0.83.0)

인자 없이 부르면 캐릭터·채팅·로어북이 다 실린 **리수 DB 전체가 샌드박스 브리지 너머로
직렬화**되어 넘어온다 — 몇 초씩 멈춘다 (실기 제보). 반드시 `includeOnly`로 좁혀 부를 것.
또 **일부 리수 빌드는 플러그인의 db 접근이 잠겨 있어** 모듈 에셋을 아예 못 읽는다
(v0.54.6부터 반복 관측) — 그 경로는 느리기만 하고 아무것도 못 읽으니, SimCore는
모듈 에셋 읽기를 기본 꺼짐(`module_assets` 인자)으로 둔다.

## ★ type 'model' 요청은 메인 전송만이 아니다 (2026-10 점검, 포켓리스 1.8.1 번들 확인)

`requestChatData(…, 'model')`을 부르는 곳이 다섯이다: 메인 전송(이어쓰기 포함) · 루아 `LLM()` · 루아 `simpleLLM()` · 트리거 효과
`runLLM` · **요청 본문 미리보기**(`previewRequest`). 전부 `beforeRequest` replacer를 지난다. 그래서 "type === 'model'이면 우리 턴"은
틀린 전제였다 — 루아 onOutput의 요약 `LLM()`이나 미리보기에 전송 단계가 돌아 유령 턴(무장 소비·이벤트 발동·턴 +1)이 생겼다(v1.14.10).
**진짜 턴은 채팅 마지막 메시지가 user일 때뿐**으로 가른다. 루아 onInput은 user push 전에 돌고, onOutput·미리보기·이어쓰기는 마지막이
char라 전부 걸러진다. (`runLLMModel`은 1.8.1에선 replacer 루프가 없는 `requestChatDataMain`으로 바로 가므로 `GEN_SENTINEL` 분기는 이
판본에서 죽은 코드다 — 해는 없다.)

- **이어쓰기(계속·autoContinueChat)**: 비스트리밍은 editoutput을 **두 번** 부른다 — 이어 쓴 조각만(길이 = length), 그 다음 기존 글+조각
  (length−1). 턴으로 처리하면 교환 하나에 턴이 두 번 넘어간다. 위 규칙(마지막이 char)으로 같이 걸러지고 output도 건드리지 않는다.
- **생성 중에 옮기기** (리스바드 1.1.4 빌드를 읽음, 2026-12-26 · 앱에서 눌러 보지는 않음): 캐릭터 목록을 눌러 옮기는 길(`changeChar`)은 doingChat이면
  아무 말 없이 돌아간다. 같은 봇의 채팅을 옮기는 길(`changeChatTo`, 채팅 목록 누르기)에는 그 검사가 없다 — 보낸 채팅과 보는 채팅은 여기서 갈린다.
- **플러그인은 리수의 단추를 못 누른다** (리수바드 1.1.12, 2026-12-26 앱을 띄워 확인): 화면 요소에 `click` · `dispatchEvent`가 없다(`focus`뿐). 대신 진짜 단추에 `position:fixed`를 적어 우리 칸 위에 얹으면
  유저가 누르는 것이 곧 그 단추다 — 메시지 밑 단추 줄에서 `main`까지 가두는 상자가 없다(`main`은 contain:layout이라 자리를 그만큼 뺀다). 리롤은 `.button-icon-reroll`이 둘(› 다음 답 · ↻)이고 마지막 것이 순수한 리롤이다.
- **플러그인을 갈아 끼우면 옛 훅이 남는다** (같은 앱에서 빈 플러그인으로도 재현): 리수가 없어진 플러그인의 `beforeRequest`를 기다려 새로고침할 때까지 답이 안 온다. `onUnload`에서 `removeRisuReplacer` · `removeRisuScriptHandler`로 거두면 안 멈춘다 — 훅은 어댑터의 `hook`으로만 건다(test-bundle이 본다).
- **리수의 창은 누르는 순간 닫힌다** — 클릭을 받고 `:hover`를 물으면 벌써 밑의 것이다. 덮였는지는 `pointerdown`에 묻는다(v1.60.0 `vnCovered`).
- **리수바드를 빈 세이브로 따로 띄울 수 있다**: 앱 폴더를 `save` 없이 복사하고 `RISUBARD_DATA_ROOT` · `PORT`를 주면 된다. 모델을 `echo_model`로 두면 `echoMessage`가 그대로 답이 된다 — 진짜 앱에서 단추를 눌러 볼 수 있다.
- **리롤 단축키** (같은 빌드를 읽음): 기본값 Ctrl+Alt+R이 화면 속 `[data-hotkey-action="reroll"]`(마지막 답의 리롤 단추)을 대신 누른다. 단추가 우리 전체화면 무대에 가려 있어도 문서에는 있다.
- **포켓리스 지연 로딩**: 채팅·캐릭터 전환은 `chatPage`를 먼저 바꾸고 본문을 비동기로 채운다. 그동안 `getChatFromIndex`는
  `{ message: [], id: <진짜 id>, _placeholder: true }`를 준다. 이걸 빈 채팅으로 믿으면 initState로 고정된다 — `_placeholder`면 다음 틱에 다시.
- **removeIncompleteResponse** 설정은 비스트리밍 저장 글을 끝 글자가 문장부호일 때까지 한 글자씩 자른다. `⟧`·숫자는 목록 밖, `:`는 안이라
  `⟦simcore:12⟧`가 `⟦simcore:`로 남는다 — v1.9.27 "꼬리만 남는다" 제보의 실제 원인 후보. 마커 자가 복구(4초·12초)가 메운다.
- **replacer 권한 거부**는 예외 없이 등록만 빠진다(`addRisuReplacer`가 `await AR(...) && add`). 그래서 beforeRequest가 안 도는 환경이
  있고, 거기에 기대는 상태(턴당 1회 가드 해제 등)는 input 훅에서도 풀어야 한다.
- **채팅 복사·분기**는 새 `chat.id`(`v4()`)를 받고 메시지 id도 `reissueMessageIds`로 전부 새로 — 스냅샷 접두가 `sim:<chaId>:<chat.id>`라
  전엔 상태가 초기값으로 시작했다. 분기(Chat.svelte)는 `message.slice(0, idx+1)` 뒤에 role 'char'·`isComment`·`disabled`인 숨김 주석
  `{{specialcomment::branchedfrom::<원본 chat.id>::<원본 이름>::<원본 메시지 chatId>::}}`를 붙인다(메시지 번호 보존, 새 채팅은 목록 0번).
  복사(SideChatList.svelte)는 표식이 없고 메시지가 글자 그대로 같다(마커 포함, 원본은 복사 직전 hydrate됨). **v1.14.13**부터 스냅샷 없는
  채팅을 로드할 때 원본을 찾아 스냅샷을 잘라 베낀다(`detectInheritSource` + `SimSession.inheritFrom`). [미러에서 복원]은 그대로 남는다.
  맨 위 채팅에서 분기하면 **자리 번호가 그대로다** — 번호만 보면 옮긴 줄 모른다(v1.59.0).
- **리롤**은 원본을 떠 두고 응답을 뗀 뒤 다시 보낸다. 실패하거나 멈추면 원본(옛 id · 옛 마커 번호)을 그 자리에 되돌리고, 되면 `swipes`에 쌓아 ‹ ›로 넘기게 한다. 유저 글을 넣을 때는 훅을 부르기 **전에** 잡아 둔 글 배열을 도로 달아, 그사이 우리가 고친 글이 옛것으로 돌아간다(v1.59.0, 차례는 `테스트/fixtures/fake-risu.js` 머리말).
- **리수 요청 재시도**(`requestRetrys`·금지어)는 replacer를 다시 돌린다 — 매 시도마다 상태 블록을 push하면 겹겹이 쌓인다. 지난 블록을
  걷어내고 붙인다(v1.14.10).
- **스트리밍 flush는 `setTimeout(125)` → `requestAnimationFrame`** — 숨은 탭에선 rAF가 멈춰 저장 글도 editoutput도 멎지만 플러그인
  타이머는 돈다. 확정은 `chat.isStreaming` 깃발을 봐야 한다(v1.14.10).

## 기타 확정 사실

- `Risuai.setCharacter(char)`는 **현재 선택된 슬롯**(`db.characters[selectedCharID]`)에 통째로 덮어쓴다
  — char 객체의 출처와 무관. 캐릭터 전환 후 stale 객체로 부르면 대참사
- `getChatFromIndex` · `getCharacter`가 주는 것은 **둘 다 복사본**이다 (api 3.0은 iframe 왕복 — 2026-12-25 고침, 옛 문서는 채팅을 라이브 참조라고 했다).
  고친 것은 `setChatToIndex` · `setCharacter`로 되써야 남는다
- **★ 리스바드에서 채팅 읽기는 공짜가 아니다** (1.1.11 번들 `stores.svelte`의 `JZ`, 2026-12-25): 두 함수 모두 바드위키 기억을 얹어 돌려주려고,
  최근 메시지가 지난번과 다르면 `/api/risubard/memory/inquiry`로 **서버에 물어보고 답을 기다린다**(기본 제한 10초). 스트리밍 중에는 조각마다 마지막 글이 다르니 조각마다 왕복이 생긴다.
  → 자주 도는 자리(출력 훅 · 순찰 · 1.5초 감시)에서는 `getCurrentCharacterIndex` · `getCurrentChatIndex`로 먼저 가르고, 바뀌었을 때만 읽는다
- 플러그인 재임포트는 `pluginStorage`를 지우지 않는다 (실측)
- 변수는 CBS `{{getvar}}` / Lua `getChatVar` / 트리거 V2가 **한 저장소**(`chat.scriptstate['$'+key]`)를 공유한다.
  값은 항상 문자열이고 없으면 문자열 `'null'`이 온다 (빈 문자열 아님)
- 캐릭터 에셋 이름은 **리수 버전마다 확장자가 붙기도 하고 안 붙기도 한다** (v0.83.1) —
  대조는 양쪽에서 확장자를 떼고 볼 것. 단 이름 안에 점이 있으면(`Nakano_Miku.default.avif`)
  꼬리 하나 떼는 규칙이 `.default`를 확장자로 착각해 진짜 이름까지 깎는다 — 오류 없이 얼굴만
  안 뜬다 (v0.83.2 실사고). "떼고/안 떼고" 네 조합을 다 맞춰 볼 것 (core/party.js matchAssetName).
  **소리도 같다** — 리수바드 1.1.4 카드에는 `se_bounce.mp3`로 들어간다. `assetNameSet`은 그림 확장자만 떼므로 소리는 `vn.soundFile`로 찾는다 (v1.43.1 실사고: 동작은 되는데 소리와 [🔊]만 없었다)
- **에셋 이름 찾기 — 같은 그림 여러 장은 리수가 고른다** (리수바드 1.1.4 `stores.svelte` 실측, 2026-12-21. 번들에서 함수를 꺼내 돌려 확인):
  추가 에셋은 소문자 이름으로 묶이고, **같은 이름 + 같은 확장자**면 경로 배열 하나가 된다(확장자가 다르면 뒤의 것은 버려진다).
  정확히 같은 이름이 없으면 비슷한 이름을 찾는다(`assetMaxDifference` "에셋 최대 차이", 기본 4 · "레거시 미디어 검색"을 켜면 안 찾음).
  이때 양쪽에서 확장자를 떼고 구분자(`_`, 공백~`.`)를 지운 뒤 편집 거리를 재고, **가장 가까운 이름을 전부 모은다**.
  그래서 `azki.nude.happy`로 부르면 `.1`·`.2`·`.3`(모두 한 글자 차이)이 다 후보다. 1~9 옆의 `.10`은 한 글자 더 멀어서 빠지고, 01~99처럼 자릿수를 맞추면 전부 후보다.
  후보가 여럿이면 '캐릭터 + 메시지 위치' 시드 난수로 하나를 고른다. 다시 그려도 같고, 리롤해도 같다.
  `{{emotion::}}`(감정 이미지 칸)은 첫 장만 쓴다. 포켓리스 1.8.1은 비슷한 이름 찾기가 한 장만 돌려줘서 늘 첫 장이다.
  → 심코어는 번호 뗀 이름을 실존으로 칠 뿐 고르지 않는다(`assets.assetNameSet` v1.27.2, 설계 `docs/design-에셋-슬롯.md` "번호 변형")
- **플러그인 API 세대**: SimCore는 `//@api 3.0`이고 호출 25종이 전부 `Risuai.*` 네임스페이스다 — 맨 전역을 쓰는
  **레거시 v2/v2.1 플러그인이 아니다**. PocketRisu 1.11 핫픽스("레거시 플러그인 이슈")류는 해당 없음. 단 SimCore가 기대는
  리수 동작(beforeRequest·display 훅·좌표 히트테스트·getDatabase)은 전에도 깨진 적이 있으니 "해당 없음 ≠ 안전"
- `beforeRequest`의 `messages[]`는 `{ role, content }`이고 **content가 문자열이 아닐 수 있다**(멀티모달 배열) —
  마지막 user 발화를 읽을 땐 `typeof content === 'string'` 확인 (v1.6.0 userText)
- **★ 우리가 붙인 표식은 프론트가 잘라 저장할 수 있다 — 판정은 완성형으로만** (포켓리스 제보 2026-09-16, v1.9.27).
  상태창 마커 `⟦simcore:N⟧`이 스트리밍 도중 **한가운데서 잘린 채 저장**되면 꼬리가 `⟦simcore:`로 끝난다.
  판정이 `includes('⟦simcore:')` 하나였던 탓에 잘린 꼬리가 "마커 있음"으로 읽혀 **그물 네 개가 한꺼번에 풀렸다**:
  output이 성한 마커를 안 붙이고 / display가 `MARKER_RE`에 안 걸려 상태창을 못 그리고(그래서 꼬리 글자만 남아 보이고) /
  마커 유실 복구가 "이미 있다"며 손을 떼고(바로 이 사고를 위한 그물인데 같은 검사라 같이 눈이 멀었다) /
  beforeRequest·맥락 추출의 마커 제거가 꼬리를 못 지워 모델에게 샜다.
  교훈 = **구조를 부분 문자열로 판정하지 마라.** 존재 검사와 제거 검사는 **같은 완성형 규칙**을 써야 하고,
  둘이 어긋나면 "있다고 보는데 지우지는 못하는" 구멍이 생긴다. 붙일 땐 있던 것을 걷어내고 새로 붙인다(멱등).
  같은 꼴의 위험: `⚙simcore` 로어 주석 · `⟦simcore:gen⟧` 센티널 · 에셋 태그 — 전부 완성형으로 볼 것.
- **리수 권한 팝업 z-index = 50** (커뮤니티 제보 2026-09-06). 메인 DOM에 그 이상을 얹는 플러그인은 권한 동의를 막는다. SimCore는 메인 DOM에 요소를 안 넣고(상태창은 메시지 안, z-index ≤5), 패널·편집기는 플러그인 iframe 안이라 무관. 컨테이너가 떠 있는 동안 alertConfirm이 가려지는 건 별개 문제(규칙 #6).

## ★ `@@inject_lore` — 로어북 항목이 다른 활성 로어북을 고친다, 모듈 항목도 (얼헌 DLC 호환, 포켓리스 1.8.1·리스바드 0.9.86 실행 검증)

`lorebook.svelte.ts`: 활성 항목 중 `inject.lore`인 것을 걸러 프롬프트에서 빼고, 남은 활성 항목에서 `source === location`(대상의 comment 정확 일치)을 찾아 고친다. 카드·채팅·모듈 로어북이 한 목록이라 **카드 로어북이 모듈 항목을 고칠 수 있다** — 번들만으로 남의 모듈 동작을 고치는 유일한 통로.

- `@@inject_lore 이름` = 뒤에 덧붙임 / `+ @@inject_prepend` = 앞에 / `+ @@inject_replace 찾을글자` = 첫 일치 치환 (`String.replace`, 공백 하나로 잇는다). 항목 본문이 넣을 글이다.
- 시점: **활성화 뒤, CBS 평가 앞.** 대상 원문은 CBS가 안 풀린 채다 — `{{roll::500}}`을 바꿀 수 있고 `{{#if 0}}`…`{{/if}}`로 감싸 비울 수 있다. 활성화 자체는 못 막는다.
- 대상이 안 떠 있으면 조용히 아무 일도 없고, 고치는 항목의 글자는 프롬프트에 안 실린다 — 모듈을 안 켠 판에 비용이 0이다.
- 데코레이터 인자는 `,`로 나뉜다. 이름의 공백은 괜찮고 쉼표는 안 된다. 본문은 앞뒤를 `trim`한다.
- 여닫기를 두 항목에 나누면 **활성 조건을 똑같이** 둘 것 — `{{#if 0}}`만 붙으면 안 닫힌다. 로어는 항목마다 따로 평가되니 번져도 그 항목 안이다.
- 키 스캔: 포켓리스 1.8.1은 `messages.slice(messages.length - depth)`라 메시지 수가 스캔 깊이보다 적은 채팅 초반엔 음수 인덱스로 뒤쪽 몇 개만 본다. 리스바드는 `Math.max(0, …)`로 고쳤다. `@@exclude_keys`도 같은 범위를 본다.
- 소스를 읽기만 하지 말고 돌릴 수 있다: 소스맵에서 lorebook·parser·cbs를 꺼내 TS 트랜스파일 → 화면 라이브러리는 빈 Proxy → `loadLoreBookV3Prompt`와 `risuChatParser`가 Node에서 그대로 돈다.

## ★ 로어북 가져오기 파일 형식 (포켓리스 1.8.1 소스 — v1.16.0 봇 제작이 쓴다)

`src/ts/process/lorebook.svelte.ts importLoreBook(mode)` — 캐릭터(global = `char.globalLore`)·채팅(local = `chat.localLore`)·전역 페이지(sglobal)와
모듈 메뉴(ModuleMenu.svelte) 전부 **같은 형식**: `{ type:'risu', ver:1, data: loreBook[] }` 또는 CCv3 `{ entries: {…} }`(convertExternalLorebook).
항목 필드 = `key`(쉼표 문자열)·`comment`(제목)·`content`·`mode:'normal'`·`insertorder:100`·`alwaysActive`·`secondkey:''`·`selective:false`.
**폴더**(v1.17.0 봇 제작이 쓴다): 폴더 = `mode:'folder'` 항목 + `key:'\uf000folder:<uuid>'`(`addLorebookFolder`, content ''), 자식은 `loreBook.folder = <그 key>`
(인터페이스 `folder?:string`). 가져오기는 `data`를 그대로 push하므로 **폴더 항목·folder 필드가 그대로 들어간다**. 폴더의 ☀(상시) 토글은 자식 전부의
alwaysActive를 바꾸는 UI 동작일 뿐(프롬프트 조립엔 폴더 의미 없음). 폴더를 못 찾는 `folder`는 정렬에서 최상위에 남는다(드래그 정렬 코드).
파일 선택은 `selectSingleFile(['json','lorebook'])` — 플러그인이 클립보드로 준 JSON은
유저가 파일로 저장해야 들어간다(그래서 ⬇ 내려받기 버튼이 있다). 가져오기는 **덧붙임**(push)이라 같은 제목이 있어도 교체하지 않는다.

---

## ★ nativeFetch · globalFetch와 localhost — 웹 리수는 [직접 요청 보내기]를 켜야 PC에 닿는다 (v1.20.0 ① 다리 실사 RisuAI main 2026-10-14 · v1.21.2 실기 2026-11-03)

- `Risuai.nativeFetch(url, init)` (v3, `v3.svelte.ts` → `globalApi.fetchNative`): 블랙리스트는 risuai.xyz·risuai.net·sionyw.com뿐.
  **Tauri 데스크톱 = 네이티브 `streamed_fetch`** / 노드 셀프호스트 = 서버의 `/proxy2` / **웹 = 리수 프록시 서버(`hubURL/proxy2`)를 거친다**
  (`throughProxy = !isTauri && !isNodeServer && !db.usePlainFetch`, 2026-11-03 main 그대로) → localhost는 `usePlainFetch`를 켠 웹에서만 브라우저가 직접 부른다.
  - **화면 이름**: `usePlainFetch` = 한국어 UI **직접 요청 보내기** (`advancedSettingsData.ts` adv.plainFetch, labelKey `forcePlainFetch`). 고급 설정에서
    **비권장 설정 보이기**(`showUnrecommended`)를 켜야 나타난다. "plain fetch"로 안내하면 유저가 못 찾는다 (실기). 리수 도움말: "브라우저 Fetch API를 사용 — CORS 오류가 발생할 수 있습니다".
    `globalFetch`의 `forcePlainFetch`에도 `db.usePlainFetch`가 들어가 **모델 호출까지 브라우저 직통**이 된다 — 켠 채 두라고 안내하지 말 것.
  - **꺼진 채 부르면**: 프록시(Cloudflare)가 127.0.0.1을 대신 부르다 **403 본문 `error code: 1003`**(Cloudflare "Direct IP access not allowed") — 예외가 아니라 응답으로 온다. 다리엔 아무것도 안 닿는다(다리 창 무반응). 어댑터 `cliViaWebProxy`가 `error code: 1xxx` 꼴을 잡는다 (v1.21.2).
  - **켜고 부르면**: 브라우저 직통, Origin `https://risuai.xyz` → 다리 1.1.0 허용 목록 통과, 연결 확인 OK (유저 실기 2026-11-03). 크롬 로컬 네트워크 허용 창이 떴는지는 미기록.
  - main에 새로 `arg.networkRoute === 'local_network'` 인자가 생겼다 — 이걸 넘기면 웹에선 "웹에서는 사설망 직접 호출 불가" 예외. 어댑터는 안 넘긴다(넘기지 말 것).
  POST·PUT은 body 필수(문자열·Uint8Array), method 기본 POST. 응답은 `factory.ts`가 `Response`를 `{__specialType:'Response', value: body stream, init}`로
  넘겨 게스트에서 `new Response(...)`로 복원 — `res.text()`·`res.json()` 그대로 된다. 본문은 `logFetch` 기본 true라 리수 fetch 로그에 남는다.
- 리수 모델 시스템이 쓰는 `globalFetch`는 **웹에서 localhost·127.0.0.1·0.0.0.0을 아예 막는다**(`knownHostes` → "This is not allowed due to browser
  security policy. Use the desktop version"). "커스텀 모델 주소를 localhost로"는 데스크톱·셀프호스트 전용이다.
- 커스텀 엔드포인트 세 길: `reverse_proxy`(설정의 `forceReplaceUrl` + `customAPIFormat`), `xcustom:::<id>`(`db.customModels[].url/key`),
  `pluginmodel:::`(플러그인 `addProvider` — 리수가 "강력하고 위험, 바뀔 수 있다"고 경고하는 API). `runLLMModel({ mode:'submodel', staticModel })`는
  `targ.aiModel = staticModel`로 그대로 꽂힌다(`request.ts`) — 직접 지정에 커스텀 모델 id도 들어간다.
- SimCore v1.20.0 ①(다리)은 이 위에 선다: **편집기 생성만** `nativeFetch`로 PC 다리(`tools/cli-bridge`, OpenAI 호환)에 보낸다. Claude Code는
  messages 배열이 아니라 프롬프트 하나라 system은 파일·나머지는 `<user>/<assistant>` 태그로 평탄화된다 — 다턴 RP엔 둔하고 단발 생성·💬 대화엔 맞다.
  실기(회사PC, claude 2.1.296 VS Code 확장): 연결 확인 → 짧은 요청 3.1초, prompt 625 토큰(Claude Code 자체 머리말 포함).
