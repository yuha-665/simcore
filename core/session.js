// SimSession — 호스트(리스 어댑터/플레이그라운드/테스트)가 쓰는 오케스트레이터.
// 파이프라인 시점과 스냅샷 규약을 한 곳에 고정한다:
//
//   [무장 토글]  current.meta.armed 수정 (턴 사이, UI에서)
//   [전송 U]     base = pre:U (있으면=리롤) ?? current
//                pre:U 저장 → sendPhase(base) → send:U 저장 → current 갱신
//   [응답 C=U+1] outputPhase(send:U 상태) → out:C 저장 → current 갱신
//
// 리롤: 같은 U/C 키로 다시 돌므로 base가 같아 멱등. 랜덤은 (chatId, 인덱스) 시드로 고정.
// 삭제: 전송 시 U가 과거로 돌아가면 pre:U가 이미 있어 그 시점 상태로 자연 복원.
//
// ⚠ 유령 시간선 (v1.7.3, 실기 제보 "⟦simcore:456⟧이 한번 박히니 이전 채팅을 지워도 456 차례가 되면
// 옛 상태창을 그대로 불러온다"): pre:U는 out:U-1에서 파생된 **캐시**다. 메시지를 지우고 새로 진행하거나
// 패널로 보정하면 out:U-1이 바뀌는데, 옛 pre:U가 그대로 남아 있으면 리롤과 구분이 안 돼 지워진 시간선이
// 되살아났다. 그래서 전송 때 pre:U와 out:U-1의 혈통을 대조한다 — 다르면 pre:U는 유물이고, 그 번호부터의
// 옛 미래(pre/send/out ≥ U)를 지운 뒤 out:U-1에서 새로 출발한다. 리롤은 out:U-1이 안 바뀌므로 그대로 멱등.

const engine = require('./engine');
const { SnapshotStore, mapLimited } = require('./store');
const IO_CONCURRENCY = 12; // 샌드박스 브리지 동시 요청 수 (너무 키우면 브리지가 밀린다)
const { seededRng, makeUnstableRng, hashStr } = require('./rng');
const { PROFILE_KEY } = require('./profile'); // 🔀 프로필 (v1.24.0) — 상태 예약 키 sim_profile
const { EPOCH_KEY, START_KEY } = require('./time');

/** 키 순서에 안 흔들리는 직렬화 — 스냅샷을 두 경로로 만들면 키 순서가 달라질 수 있다 */
function stableJson(x) {
  if (Array.isArray(x)) return '[' + x.map(stableJson).join(',') + ']';
  if (x && typeof x === 'object') {
    return '{' + Object.keys(x).sort().map((k) => JSON.stringify(k) + ':' + stableJson(x[k])).join(',') + '}';
  }
  return JSON.stringify(x);
}

/**
 * 스냅샷의 혈통 키 (v1.7.3). pre:U는 out:U-1에 턴 사이 무장(meta.armed)만 얹은 것이라, 무장을 빼고
 * 비교하면 같은 시간선인지 알 수 있다. 양쪽 다 reconcile을 통과시켜 구세이브에 빠진 키가 차이로 안 잡히게.
 */
function lineageKey(schema, state) {
  const s = engine.reconcileState(schema, JSON.parse(JSON.stringify(state)));
  const { armed, auxMiss, ...meta } = s.meta || {};   // 못 받은 응답의 표식은 나중에 얹힌다 — 갈래가 아니다 (v1.59.0)
  return stableJson({ ...s, meta });
}
/** 걸어 둔 액션까지 같은가 */
function sameState(schema, a, b) {
  const key = (st) => { const s = engine.reconcileState(schema, JSON.parse(JSON.stringify(st))), { auxMiss, ...meta } = s.meta || {}; return stableJson({ ...s, meta }); };
  return key(a) === key(b);
}
/** 아직 첫 응답 전 — 시작 화면에서 고르는 중 */
const unstarted = (s) => !!s?.meta && !(s.meta.turn > 0) && !s.meta.setupDone;

/**
 * 응답 뒤의 상태 지문 (v1.58.0) — 보조가 답하지 못한 응답을 나중에 다시 받을 때, 그사이 유저가 손댔는지(산 것 · 고친 값) 안다.
 * 걸어 둔 액션과 고른 선택지는 뺀다 — 다시 계산해도 그대로 이어 줄 수 있다.
 */
function stateMark(state) {
  const { armed, pendingChoicePick, auxMiss, sheetDue, swipe, ...meta } = state?.meta || {}, { sheets, ...rest } = state || {};   // 시트 갱신은 응답 뒤에 혼자 돈다 — 유저가 손댄 것이 아니다 (v1.59.0)
  return hashStr(stableJson(JSON.parse(JSON.stringify({ ...rest, meta })))).toString(36);   // 저장했다 읽은 것과 같게
}

class SimSession {
  /**
   * @param schema 검증된 스키마
   * @param backend 스냅샷 백엔드 (MapBackend | pluginStorage 어댑터)
   * @param opts { chatId, prefix, stableRng=true, random=Math.random }
   */
  constructor(schema, backend, opts = {}) {
    this.schema = schema;
    this.chatId = opts.chatId ?? 'chat';
    this.optStableRng = opts.stableRng !== false;
    this.stableRng = this.optStableRng && schema.rerollStableRng !== false;
    this.random = opts.random ?? Math.random;
    this.store = new SnapshotStore(backend, opts.prefix ?? `sim:${this.chatId}`, opts.keepN ?? 60);
    this.current = null; // 마지막으로 확정된 라이브 상태
    // 보냈는데 아직 응답을 처리하지 않은 전송 자리 (v1.59.0). 답 없이 끝나면(오류 · 정지) current는 전송 단계까지만 돈 유령이다 → restand
    this.sent = null;
    // 🔀 프로필 (v1.24.0) — 이 세션이 도는 판의 이름 ('' = 기본 판). null = 프로필 없는 봇 → 상태에 손대지 않는다
    this.profile = typeof opts.profile === 'string' ? opts.profile : null;
  }

  /** 판 갈아 끼우기 (v1.24.0) — 호스트가 채팅의 프로필을 고른 뒤 부른다. 상태 정합(reconcile)·이름 적기는 호출자 몫 */
  useSchema(schema, profile = null) {
    this.schema = schema;
    this.stableRng = this.optStableRng && schema.rerollStableRng !== false;
    this.profile = typeof profile === 'string' ? profile : null;
  }

  /** 상태에 이 세션의 판 이름을 적는다 (v1.24.0) — 스냅샷에 실려 과거 상태창·리롤·되감기가 그 시점의 판을 따른다 */
  stampProfile(state = this.current) {
    if (this.profile !== null && state && state.vars) state.vars[PROFILE_KEY] = this.profile;
    return state;
  }

  /**
   * 판 고르기용 엿보기 (v1.24.0) — init이 고를 상태를 정합 없이 날것으로. 없으면 null.
   * 정합(reconcile)을 안 하는 이유: 다른 판의 스키마로 정합하면 그 판에만 있는 선택지 값이 시작값으로 깎인다
   */
  async peekState(latestOutIndex = -1) {
    if (latestOutIndex >= 0) {
      const found = await this.store.latestAtOrBelow('out', latestOutIndex);
      if (found) return found.state;
    }
    return (await this.store.load('boot', 0)) || null;
  }

  _rng(index, label) {
    const stable = seededRng(this.chatId, index, label);
    const free = makeUnstableRng(this.random);
    const rng = this.stableRng ? stable : free;
    // 추첨 효과(v1.18.0)의 stable 칸 — 효과마다 "고정(시드)" / "리롤마다 새로(자유)"를 고른다. 둘 다 달아 두면 전역 설정과 무관하게 고를 수 있다
    rng.stable = stable; rng.free = free;
    return rng;
  }

  /** 채팅 로드/최초 시작. latestOutIndex = 현재 채팅의 마지막 char 메시지 인덱스 (없으면 -1) */
  async init(latestOutIndex = -1) {
    this.sent = null;
    if (latestOutIndex >= 0) {
      const found = await this.store.latestAtOrBelow('out', latestOutIndex);
      if (found) { this.current = this.stampProfile(engine.reconcileState(this.schema, found.state)); return this.current; }
    }
    // 첫 전송 전 슬롯 (v1.14.7) — char 메시지가 아직 없는 채팅(새 채팅·빈 채팅에 세이브 가져오기)에서 한 조작·가져온 상태.
    // 전엔 앵커가 -1이라 저장을 전부 건너뛰어 재로드·전환이면 증발했다 (점검 영역 3 #7·#8)
    const boot = await this.store.load('boot', 0);
    if (boot) { this.current = this.stampProfile(engine.reconcileState(this.schema, boot)); return this.current; }
    // 시작 시각 무작위(v0.80)용 rng — 인덱스를 -1로 둬 어느 턴과도 안 겹치는 시드를 쓴다.
    // 리롤 안정이 켜져 있으면 chatId로만 갈리므로 **이 채팅은 늘 같은 시각**, 새 채팅은 새 시각.
    this.current = this.stampProfile(engine.initState(this.schema, { rng: this._rng(-1, 'start') }));
    return this.current;
  }

  /**
   * 마지막 응답이 n번인 지금 채팅에 다시 선다 (v1.59.0) — 마지막 주고받기를 지웠거나, 보낸 것이 답 없이 끝난 뒤. n < 0 = 응답이 하나도 없다.
   * 첫 응답 전이면 시작 전 슬롯(boot — 거기서 고르고 친 것이 다 있다), 없으면 처음 보낼 때(pre:0 — 얹은 프리셋까지). 못 찾으면 손대지 않고 false
   */
  async restand(n) {
    const sent = this.sent, pre = () => this.store.load('pre', n + 1);
    this.sent = null;
    let st = null;
    if (n < 0) { const boot = await this.store.load('boot', 0), first = await pre(); st = !boot || (first?.meta?.startPreset && !boot.meta?.startPreset) ? first : boot; }   // 시작 프리셋은 얹기만 하고 저장하지 않는다 — 얹기 전에 적어 둔 boot보다 처음 보낸 것이 맞다
    else st = (sent === n + 1 ? await pre() : null) ?? (await this.store.latestAtOrBelow('out', n))?.state ?? await pre();
    if (!st && n < 0) { await this.init(-1); return true; }
    if (!st) return false;
    this.current = this.stampProfile(engine.reconcileState(this.schema, st));
    return true;
  }

  /** 액션 토글 (턴 사이). 반환 { armed, blocked? } */
  toggle(actionId) {
    // 즉시 액션 (v1.31.0) — 걸지 않고 그 자리에서 처리한다. 저장 · 미러는 부르는 쪽(어댑터) 몫
    if ((this.schema.actions || []).find((a) => a.id === actionId)?.instant === true) {
      const r = engine.runInstant(this.schema, this.current, actionId);
      this.current = r.state;
      return { ...r, armed: false };
    }
    const r = engine.toggleAction(this.schema, this.current, actionId);
    this.current = r.state;
    return r;
  }

  /**
   * 전송 시점 (beforeRequest). sendIndex = 이번에 추가된 유저 메시지의 인덱스
   * (리롤이면 지난번과 같은 값이 다시 들어온다)
   * 반환 { promptBlock, state, changeLog, consumedActions }
   */
  // opts.seenSheets (v1.27.0): 이번 프롬프트에 실린 시트 이름들 — 어댑터가 마커에서 모아 넘긴다
  // opts.prev (v1.59.0): 직전 응답의 자리 — 보통 sendIndex - 1. 분기 채팅의 숨김 주석이나 답을 못 받은 유저 글이 사이에 있으면 더 앞이다
  // opts.keep (v1.59.0): 리롤이면 떼어 낸 응답의 스냅샷 자리 — 갈래를 정리해도 이것은 남긴다. 실패하면 리수가 그 글을 되돌린다
  async onSend(sendIndex, userText = '', opts = {}) {
    const prev = Number.isInteger(opts.prev) ? opts.prev : sendIndex - 1;
    if (this.sent !== null) await this.restand(prev);   // 앞 전송이 답 없이 끝났다 — 그 위에 또 돌리면 되돌아온 응답의 변화가 통째로 빠진다
    const existingPre = await this.store.load('pre', sendIndex);
    let base = existingPre ?? this.current ?? this.stampProfile(engine.initState(this.schema));
    let branched = false;
    // 유령 시간선 대조 (v1.7.3) — pre:U는 out:U-1(+턴 사이 무장)에서 파생된 캐시다. 직전 응답이
    // 그 뒤로 바뀌었다면(메시지 삭제 후 새 진행·패널 보정) 이 pre:U는 지워진 시간선의 유물이다.
    // 리롤은 out:U-1이 그대로라 혈통이 같고, 그때는 종전대로 pre:U로 멱등하게 돈다.
    const prevOut = prev >= 0 ? await this.store.load('out', prev) : null;
    if (prevOut) {
      const keyPrev = lineageKey(this.schema, prevOut);
      if (this.current && lineageKey(this.schema, this.current) === keyPrev) {
        // 지금 상태가 직전 응답에서 이어진 것이면 지금 상태로 (v1.59.0) — 지우고 다시 쓰는 중이다. 걸어 둔 액션은 혈통에 안 잡혀, 옛 pre:U를 쓰면
        // "전송하면 반영"이라던 것이 말없이 빠졌다. 리롤이면 current는 응답 뒤 상태라(턴 번호가 다르다) 여기 안 걸린다
        base = this.current;
        branched = !!existingPre && !sameState(this.schema, existingPre, base);
      } else if (existingPre) {
        if (keyPrev !== lineageKey(this.schema, existingPre)) { branched = true; base = prevOut; }
      } else if (!this.current || this.current.meta?.turn !== prevOut.meta?.turn) base = prevOut;   // pre가 없는 리롤(재정렬 뒤) — current는 그 응답의 뒤라 얹으면 두 번 센다 (v1.59.0)
    } else if (existingPre && unstarted(this.current) && !sameState(this.schema, existingPre, this.current)) {
      base = this.current; branched = true;   // 첫 전송을 되돌리고 다시 고른 것이 이긴다 (v1.59.0) — 첫 글에는 대조할 out이 없어 옛 선택으로 시작했다
    }
    if (branched) {   // 옛 미래(pre/send/out ≥ U)는 여기서 끝난다
      const kept = opts.keep != null ? await this.store.load('out', opts.keep) : null;
      await this.store.pruneFrom(sendIndex);
      if (kept) await this.store.save('out', opts.keep, kept);
    }
    // 🔀 판은 유저의 마지막 선택을 따른다 (v1.24.0) — 판을 바꾼 직후 리롤하면 pre:U는 옛 판 이름을 들고 있다.
    // 세션이 도는 판으로 적어야 상태(옛 판)와 스키마(새 판)가 어긋나지 않는다. 메시지를 지우고 이어 가도 같다
    if (this.profile !== null && base && base.vars && base.vars[PROFILE_KEY] !== this.profile) {
      base = this.stampProfile(JSON.parse(JSON.stringify(base)));
    }
    if (!existingPre || branched) await this.store.save('pre', sendIndex, base);
    // userText (v1.6.0): 전투 안무의 맡김/내 수 판단용 — 굴림과 무관하니 리롤 안정성은 그대로
    const r = engine.sendPhase(this.schema, base, { rng: this._rng(sendIndex, 'send'), userText, seenSheets: opts.seenSheets ?? null });
    delete r.state.meta.swipe;   // 앞 응답에서 고른 글의 번호 (v1.59.0) — 그 응답의 것이다
    await this.store.save('send', sendIndex, r.state);
    this.current = r.state;
    this.sent = sendIndex;
    return r;
  }

  /**
   * 응답 시점 (afterRequest/output). outIndex = 이번 char 메시지 인덱스 (= sendIndex + 1)
   * auxText: 보조 모델의 원문 응답 (null이면 변화 없음으로 처리)
   * miss: 보조가 답하지 못했으면 그 까닭(engine.auxFailure) — 스냅샷에 표식으로 남아 새로고침해도 알림이 이어진다 (v1.58.0)
   * 반환 { state, changeLog, firedEvents, auxParsed }
   */
  async onOutput(outIndex, auxText, seenText = null, pinText = null, miss = null) {
    const sendState = (await this.store.load('send', outIndex - 1)) ?? this.current;
    const parsed = engine.parseAuxResponse(auxText) ?? { changes: {}, reasons: {} };
    const r = engine.outputPhase(this.schema, sendState, parsed.changes, parsed.reasons, {
      rng: this._rng(outIndex, 'output'),
      rngSub: (label) => this._rng(outIndex, 'output:' + label), // 하위 시스템 갈래 (v1.14.5) — 보드·의뢰·갈림길 섞기가 본 굴림을 밀어내지 않게
      seenText,   // 프롬프트에 안 실린 변수는 여기서도 안 받는다
      pinText,    // 낱말 시간 고정표 판정 글 (v1.14.6) — 루아·off 모드에서도 서사+유저 글
      suggest: parsed.suggest ?? null, // 다음 행동 제안 (v0.43) — 같은 응답에 실려 온다
      conflicts: parsed.conflicts ?? null, // 서사-시스템 불일치 신고 (v0.71) — 통지로만
      detected: parsed.detected ?? null, // 감지 신고 (v0.74) — 다음 전송 1회 낱말 해제
      board: parsed.board ?? null, // 커뮤니티 보드 델타 (v0.95) — 같은 응답에 실려 온다
      shop: parsed.shop ?? null,   // 상점 첫 입고 (v0.96) — 같은 응답에 실려 온다
      quests: parsed.quests ?? null, // 의뢰판 게시 (v1.7.9) — 같은 응답에 실려 온다
      choices: parsed.choices ?? null, // 보조 갈림길 (v1.8.0) — 부탁한 턴에만 실려 온다
      msgr: parsed.msgr ?? null,   // 메신저 선톡 (v1.2.0) — 같은 응답에 실려 온다
      gazette: parsed.gazette ?? null, // 주간 신문 원고 (v1.74.0) — 새 호가 나온 답에만 실려 온다
      stream: parsed.stream ?? null, // 라이브 채팅 (v1.42.0) — 방송 중인 턴에만 실려 온다
      dayPassed: parsed.dayPassed === true, // 하루 넘김 신고 (v1.7.0) — dayClose 액션을 대신 돌린다
      clock: parsed.clock ?? null,          // 시각 보고 (v1.19.0) — 장면이 끝난 시각. 빼기는 엔진이
      sheetNotes: parsed.sheetNotes ?? null, // 동적 시트 메모 (v1.27.0) — 같은 응답에 얹혀 온다
      sheetMoment: parsed.sheetMoment === true, // 동적 시트 일단락 신호 (v1.27.0)
      sceneMoves: parsed.sceneMoves ?? null,
      sceneStart: parsed.sceneStart ?? null, // 단추가 먼저 옮긴 턴의 시작 장소 (v1.76.3)
      moveAt: parsed.moveAt ?? null,         // VN 무대 (v1.29.0) — 장소가 바뀐 문단의 인용
    });
    // 동적 시트 (v1.27.0) — 되감기가 돈 턴이면 다음 갱신 대화를 그 뒤부터. 응답 단계 되감기는 이 응답까지 지워진 시간선(cut = outIndex),
    // 전송 단계('send')는 이 응답이 새 시간선의 첫 장면이라 그 앞(유저 글 자리)에서 자른다 (최종 검토)
    if (r.state.sheets && r.state.sheets.cutPending) {
      r.state.sheets.cut = r.state.sheets.cutPending === 'send' ? outIndex - 1 : outIndex;
      delete r.state.sheets.cutPending;
    }
    if (miss) r.state.meta.auxMiss = { ...miss, mark: stateMark(r.state) };
    await this.store.save('out', outIndex, r.state);
    this.current = r.state;
    this.sent = null;
    return { ...r, auxParsed: parsed };
  }

  /** 보조 모델 프롬프트 (호스트가 LLM 호출에 사용). 전송 후 상태 기준 */
  getAuxPrompt(narrative, userText) {
    return engine.buildAuxPrompt(this.schema, this.current, narrative, userText);
  }

  // ── 최초 설정 (세션 0) ──────────────────────────────────

  /** 이번 응답을 최초설정으로 처리해야 하나 (send:U 상태 기준으로 판단) */
  async isSetupTurn(outIndex) {
    const sendState = (await this.store.load('send', outIndex - 1)) ?? this.current;
    return engine.isSetupPending(this.schema, sendState);
  }

  getSetupPrompt(narrative) {
    return engine.buildSetupPrompt(this.schema, this.current, narrative);
  }

  /** 최초설정 응답 처리 — 절대값 적용, 틱 없음. 리롤 규약은 onOutput과 동일 */
  async onSetupOutput(outIndex, auxText, miss = null) {
    const sendState = (await this.store.load('send', outIndex - 1)) ?? this.current;
    const parsed = engine.parseSetupResponse(auxText) ?? { values: {}, reasons: {} };
    const r = engine.setupPhase(this.schema, sendState, parsed.values, parsed.reasons);
    if (miss) r.state.meta.auxMiss = { ...miss, mark: stateMark(r.state) };
    await this.store.save('out', outIndex, r.state);
    this.current = r.state;
    this.sent = null;
    return { ...r, auxParsed: parsed };
  }

  /** 프리셋 적용 (새 시작 시점에) */
  applyPreset(presetId) {
    const r = engine.applyPreset(this.schema, this.current, presetId);
    if (r.applied) r.state.meta.startPreset = presetId;   // 한 번만 얹는다 (v1.59.0) — 표식이 없으면 로드마다 다시 얹혀, 첫 말 전에 산 것 · 고친 값이 되돌아갔다
    this.current = r.state;
    return r.applied;
  }

  /** 이 채팅의 스냅샷(pre/send/out/boot)이 하나라도 있는가 (v1.14.13) */
  async hasSnapshots() {
    const p = this.store.p + ':';
    return (await this.store.b.keys()).some((k) => k.startsWith(p));
  }

  /**
   * 복사·분기 채팅 상속 (v1.14.13) — 원본 채팅(같은 캐릭터, 접두만 다름)의 pre/send/out 스냅샷을 cut 번호까지 베껴 온다.
   * 리수의 복사·분기는 새 chat.id를 주고 메시지 번호는 보존하므로 같은 번호 자리에 그대로 둔다. realign 이동 기록도 같이 —
   * 원본이 마커를 아직 못 고친 상태였으면 그 기록이 있어야 재정렬이 자리를 맞춘다. keepN 상한은 최근 것부터. 반환: 베낀 키 수
   */
  async inheritFrom(srcPrefix, cut) {
    if (!srcPrefix || srcPrefix === this.store.p || !Number.isInteger(cut) || cut < 0) return 0;
    const re = new RegExp('^' + escapeRe(srcPrefix) + ':(pre|send|out):(\\d+)$');
    // 원본이 아직 확정 중인 응답의 자리 (v1.59.0) — 거기 있는 out은 리롤 · 삭제로 갈린 옛 응답의 것이라 안 베낀다 (끊긴 응답으로 알린다)
    let open = null;
    try { open = JSON.parse((await this.store.b.get(srcPrefix + ':open')) || 'null')?.out ?? null; } catch { open = null; }
    const picks = [];
    for (const k of await this.store.b.keys()) {
      const m = k.match(re);
      if (m && parseInt(m[2], 10) <= cut && !(m[1] === 'out' && parseInt(m[2], 10) === open)) picks.push({ k, phase: m[1], index: parseInt(m[2], 10) });
    }
    picks.sort((a, b) => b.index - a.index);
    const take = picks.slice(0, this.store.keepN * 3);
    await mapLimited(take, IO_CONCURRENCY, async ({ k, phase, index }) => {
      const raw = await this.store.b.get(k);
      if (raw) await this.store.b.set(this.store._k(phase, index), raw);
    });
    try {
      const rm = await this.store.b.get(srcPrefix + ':realign');
      if (rm && rm !== '{}') await this.store.b.set(this.store.p + ':realign', rm);
      const boot = await this.store.b.get(srcPrefix + ':boot:0');   // 첫 전송 전에 고른 것 (v1.59.0) — 첫 응답을 리롤하거나 지우면 거기서 다시 선다
      if (boot) await this.store.b.set(this.store.p + ':boot:0', boot);
    } catch {}
    return take.length;
  }

  /** 완전 초기화: 이 채팅의 스냅샷 전부 삭제 + 초기 상태로 */
  async resetAll(onProgress = null) {
    const prefix = this.store.p + ':';
    const mine = (await this.store.b.keys()).filter((k) => k.startsWith(prefix));
    onProgress?.(0, mine.length, '스냅샷 삭제 중');
    await mapLimited(mine, IO_CONCURRENCY, (k) => this.store.b.remove(k),
      (d, t) => onProgress?.(d, t, '스냅샷 삭제 중'));
    this.sent = null;
    // 초기화는 리롤이 아니라 "판을 지우고 새로 시작"이다 — 시작 시각 무작위를 켰다면
    // **여기서는 새로 굴린다** (chatId 시드를 쓰면 초기화해도 늘 같은 시각이 나온다).
    this.current = this.stampProfile(engine.initState(this.schema, { rng: makeUnstableRng(this.random) })); // 초기화해도 판은 그대로 (v1.24.0)
    return this.current;
  }

  /**
   * 세이브 데이터 내보내기: 현재 상태 + 이 채팅의 모든 스냅샷
   * @param onProgress (done, total, phase) — 스냅샷이 많으면 오래 걸리므로 진행 보고
   */
  async exportData(lastOutIndex = -1, onProgress = null) {
    const snapshots = {};
    const prefix = this.store.p + ':';
    onProgress?.(0, 1, '스냅샷 목록 확인 중');
    const mine = (await this.store.b.keys()).filter((k) => k.startsWith(prefix));
    onProgress?.(0, mine.length, '스냅샷 읽는 중');
    const vals = await mapLimited(mine, IO_CONCURRENCY, (k) => this.store.b.get(k),
      (d, t) => onProgress?.(d, t, '스냅샷 읽는 중'));
    mine.forEach((k, i) => { snapshots[k.slice(prefix.length)] = vals[i]; });
    return {
      simcoreSave: 1,
      schemaName: this.schema.meta?.name ?? null,
      schema: this.schema, // 스키마 동봉 — 캐릭터의 스키마가 날아가도 세이브만으로 완전 복구 가능
      chatId: this.chatId,
      lastOutIndex,
      current: this.current,
      snapshots,
    };
  }

  /**
   * 세이브 데이터 가져오기.
   * 같은 채팅으로 되돌리는 경우(백업 복원)에는 메시지 인덱스가 그대로 맞으므로 스냅샷 이력을
   * 통째로 되살려 리롤·삭제 복원까지 유지한다.
   * 다른 채팅으로 이식하는 경우에는 저장된 인덱스가 이 채팅의 메시지 번호와 무관하므로
   * 기존 스냅샷을 비우고 현재 채팅의 마지막 char 메시지 위치에 상태를 앵커한다.
   * (안 그러면 이 채팅이 길어져 저장된 인덱스에 도달하는 순간 과거 스냅샷이 되살아나
   *  상태가 통째로 과거로 튄다.)
   * @param anchorIndex 현재 채팅의 마지막 char 메시지 인덱스 (없으면 -1)
   * @param onProgress (done, total, phase)
   */
  async importData(data, anchorIndex = -1, onProgress = null) {
    if (!data || data.simcoreSave !== 1 || !data.current?.vars) return false;
    const sameChat = !!data.chatId && data.chatId === this.chatId;
    const prefix = this.store.p + ':';
    const next = engine.reconcileState(this.schema, JSON.parse(JSON.stringify(data.current)));   // 못 읽는 세이브면 여기서 던진다 — 아직 아무것도 안 바꿨다 (v1.59.0)
    // 놀던 판을 빈 채팅에 넣었다 (v1.70.1) — 인사말 밑에 '처음 시작' 화면이 아니라 그 판의 상태창을. 전엔 넣고도 1일째 화면이 떠서 안 들어간 줄 알았고, 걸려 있는 선택지도 안 보였다
    if (anchorIndex < 0 && (next.meta.turn > 0 || next.meta.pendingChoice || next.vars.time_epoch !== engine.initState(this.schema).vars.time_epoch)) next.meta.loaded = true;
    else delete next.meta.loaded;
    if (sameChat) {
      // 파일이 진실이다 (v1.7.3) — 파일에 없는 스냅샷은 지운다. 병합이면 유저가 파일에서 지운 턴이
      // 저장소에 그대로 남아 채팅이 그 번호에 닿는 순간 되살아난다 (실기 제보: "세이브 내보내서
      // 456 지워도 또 어디서 똑같은 거 긁어온다" — 완전 초기화 뒤 가져와야 비로소 먹혔다).
      // 먼저 쓰고 나서 파일에 없는 것만 지운다 (v1.14.7) — 전엔 전부 지운 뒤 썼다. 중간에 저장이 실패하면 스냅샷이 비거나
      // 일부만 남아 재로드 때 유실됐다(점검 영역 3 #11)
      const entries = Object.entries(data.snapshots || {})
        .filter(([suffix]) => /^(pre|send|out):\d+$/.test(suffix));
      onProgress?.(0, entries.length, '스냅샷 복원 중');
      await mapLimited(entries, IO_CONCURRENCY, ([suffix, raw]) => this.store.b.set(prefix + suffix, raw),
        (d, t) => onProgress?.(d, t, '스냅샷 복원 중'));
      const keep = new Set(entries.map(([suffix]) => prefix + suffix));
      const stale = (await this.store.b.keys())
        .filter((k) => k.startsWith(prefix) && /:(pre|send|out):\d+$/.test(k) && !keep.has(k));
      onProgress?.(0, stale.length, '기존 스냅샷 정리 중');
      await mapLimited(stale, IO_CONCURRENCY, (k) => this.store.b.remove(k),
        (d, t) => onProgress?.(d, t, '기존 스냅샷 정리 중'));
    } else {
      // 여기도 먼저 쓰고 나서 지운다 (v1.59.0) — 전엔 다 지운 뒤 썼다. 저장이 실패하면 이 채팅의 기록이 빈 채로 남았다
      const at = anchorIndex >= 0 ? ['out', anchorIndex] : ['boot', 0]; // char 메시지가 없는 채팅 — 첫 전송 전 슬롯 (v1.14.7)
      onProgress?.(0, 1, '상태 앵커 저장 중');
      await this.store.save(...at, next);
      onProgress?.(1, 1, '상태 앵커 저장 중');
      const keep = this.store._k(...at);
      const mine = (await this.store.b.keys()).filter((k) => k.startsWith(prefix) && k !== keep);
      onProgress?.(0, mine.length, '기존 스냅샷 정리 중');
      await mapLimited(mine, IO_CONCURRENCY, (k) => this.store.b.remove(k),
        (d, t) => onProgress?.(d, t, '기존 스냅샷 정리 중'));
    }
    this.current = next;
    this.sent = null;   // 가져온 상태는 유령이 아니다 (v1.59.0)
    return { ok: true, sameChat };
  }

  /**
   * CBS 미러(chat.scriptstate)에서 상태 복구 — 스냅샷이 없는 채팅(다른 기기에서
   * 가져온 채팅 등)용 최후 수단. 지금 상태 위에 변수 값만 덮는다 (v1.59.0) — 전엔 초기 상태에서 시작해 게시글·톡방·시트 칸까지 말없이 비웠다.
   */
  restoreFromMirror(scriptstate) {
    const eng = require('./engine');
    const state = this.current ? eng.reconcileState(this.schema, JSON.parse(JSON.stringify(this.current))) : eng.initState(this.schema);
    let restored = 0;
    const byId = Object.fromEntries(this.schema.vars.map((v) => [v.id, v]));
    // 스키마 변수 + 예약 키(time_epoch·scn_*·sec_*·fr_*·re_*·fight_*) 전부 (v1.14.7) — 전엔 스키마 변수만 돌려 날짜·막·비밀·
    // 진영·게이지·교전이 전부 시작값으로 돌아갔다(점검 영역 3 #6). 미러에는 vars 전부가 실린다
    for (const id of Object.keys(state.vars)) {
      const raw = scriptstate?.['$' + id];
      if (raw == null || raw === 'null') continue;
      if (String(state.vars[id]) === raw) { restored++; continue; }   // 지금 값 그대로 — 쉼표가 든 목록 항목을 다시 쪼개지 않는다
      const v = byId[id];
      if (v) {
        let val = raw;
        if (v.type === 'int' || v.type === 'float') { val = Number(raw); if (!isFinite(val)) continue; }
        else if (v.type === 'bool') val = raw === 'true' || raw === '1';
        const to = eng.coerce(v, val);
        if (to === undefined) continue;
        state.vars[id] = to;
      } else {
        const cur = state.vars[id];
        if (Array.isArray(cur)) continue;   // 스키마에서 빠진 옛 목록 — 글자로 바꾸지 않는다
        if (typeof cur === 'number') { const n = Number(raw); if (!isFinite(n)) continue; state.vars[id] = n; }
        else if (typeof cur === 'boolean') state.vars[id] = raw === 'true' || raw === '1';
        else state.vars[id] = String(raw);
      }
      restored++;
    }
    // 이 채팅이 시작한 날 (v1.59.0) — time.start와 다른 날에 시작한 판에만 있는 열쇠라 위에서 안 돈다. 미러에 시계는 있고 이것이 없으면 보통 날에서 시작한 채팅이다
    if (scriptstate?.['$' + EPOCH_KEY] != null) { const day0 = Number(scriptstate['$' + START_KEY] ?? NaN); if (isFinite(day0)) state.vars[START_KEY] = day0; else delete state.vars[START_KEY]; }
    // 엔진 턴 근사: turn 계열 변수가 있으면 그걸 따라감 (없으면 0에서 재시작)
    if (!state.meta.turn && typeof state.vars.turn === 'number') state.meta.turn = Math.max(0, state.vars.turn - 1);
    // 미러가 있다 = 첫 응답은 이미 지났다. 안 세우면 다음 전송의 최초설정이나(v1.14.7) 다음 로드의 새 시작 프리셋이(v1.59.0) 복원한 값을 덮는다
    if (restored) state.meta.setupDone = true;
    this.sent = null;
    this.current = this.stampProfile(eng.reconcileState(this.schema, state));
    return restored;
  }

  /** 수동 보정 (플러그인 패널). outIndex 스냅샷을 덮어써 리롤과 정합 유지 */
  async manualSet(outIndex, varId, value) {
    const def = this.schema.vars.find((v) => v.id === varId);
    if (!def) return false;
    const to = engine.coerce(def, value);
    if (to === undefined) return false;
    this.current.vars[varId] = to;
    await this.store.save('out', outIndex, this.current);
    return true;
  }
}

function escapeRe(x) { return String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/**
 * 복사·분기 채팅의 원본 찾기 (v1.14.13, 포켓리스 1.8.1 소스 확인).
 * 분기: 리수가 `message.slice(0, idx+1)` 뒤에 role 'char'·isComment·disabled인 숨김 주석
 *   `{{specialcomment::branchedfrom::<원본 chat.id>::<원본 이름>::<원본 메시지 chatId>::}}`를 붙인다 — 주석 앞까지가 원본의 0..idx 그대로.
 * 복사: 표식이 없고 메시지 전부가 다른 채팅과 글자 그대로 같다(마커 포함). siblings = 같은 캐릭터의 다른 채팅들
 *   [{ id, message, _placeholder }] — 호스트는 스냅샷이 있는 chatId만 넘기면 싸다. 자리표시 사본(_placeholder)은 비교 불가라 건너뛴다.
 * 반환 { srcId, cut, how } | null — cut = 베낄 마지막 메시지 번호
 */
function detectInheritSource(chat, siblings = []) {
  const msgs = Array.isArray(chat?.message) ? chat.message : [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const d = typeof msgs[i]?.data === 'string' ? msgs[i].data : '';
    const m = d.match(/^\{\{specialcomment::branchedfrom::([^:}]+)::/);
    if (m) return i > 0 ? { srcId: m[1], cut: i - 1, how: '분기' } : null;
  }
  if (!msgs.length) return null;
  const same = (a, b) => a.length === b.length
    && a.every((m, i) => (m?.role ?? null) === (b[i]?.role ?? null) && String(m?.data ?? '') === String(b[i]?.data ?? ''));
  for (const sb of siblings) {
    if (!sb || sb._placeholder || sb.id == null || String(sb.id) === String(chat?.id) || !Array.isArray(sb.message)) continue;
    if (same(msgs, sb.message)) return { srcId: String(sb.id), cut: msgs.length - 1, how: '복사' };
  }
  return null;
}

module.exports = { SimSession, detectInheritSource, stateMark };
