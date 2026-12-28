const assert = require('node:assert/strict');
const { core, clone, fixtures: f } = require('./fixtures.cjs');
const E=core('engine');
const rng=()=>0.7;
function fresh(id){const st=E.initState(f[id]);st.meta.setupDone=true;return st;}
function turn(id,st,changes={},opts={}){const sent=E.sendPhase(f[id],st,{rng,...opts});const out=E.outputPhase(f[id],sent.state,changes,{}, {rng,...opts});return {state:out.state,changeLog:[...(sent.changeLog||[]),...(out.changeLog||[])],prompt:sent.promptBlock,out};}
function run(){
  const results={};
  const add=(id,fixture,before,after,extra={})=>{results[id]={fixture,before:clone(before),after:clone(after),...extra};};
  let a=fresh('variables');let b=E.applyChangesToState(f.variables,a,{hp:-25},{hp:'전투 피해 예시'});assert.equal(b.state.vars.hp,75);add('variables','variables',a,b.state,{changeLog:b.changeLog,check:'체력 100 → 75'});
  assert.equal(E.makeLookup(f.variables,b.state.vars)('hp_ratio'),75);add('derived','variables',a,b.state,{check:'파생 체력 비율 100% → 75%'});
  a=fresh('ai');b=E.applyChangesToState(f.ai,a,{bag:{add:['지도','밧줄']}},{});assert.deepEqual(b.state.vars.bag,['지도','밧줄']);add('lists','ai',a,b.state,{changeLog:b.changeLog,check:'가방에 지도와 밧줄 추가'});
  a=fresh('actions');b=turn('actions',E.toggleAction(f.actions,a,'rest').state);assert.equal(b.state.vars.hp,70);add('actions','actions',a,b.state,{changeLog:b.changeLog,check:'휴식 무장 후 전송 처리: 체력 50 → 70'});
  a=fresh('pool');b=turn('pool',E.toggleAction(f.pool,a,'visit').state);assert.equal(b.state.vars.residents.length,3);assert.equal(new Set(b.state.vars.residents).size,3);add('pool','pool',a,b.state,{check:'5명 후보에서 중복 없이 3명',changeLog:b.changeLog});
  a=fresh('commands');b=E.applyChatCommands(f.commands,a,'/금 +30',rng);assert.equal(b.vars.gold,130);add('commands','commands',a,{...a,vars:b.vars},{check:'/금 +30 → 130 G',changeLog:b.applied});
  a=fresh('checks');b=turn('checks',E.toggleAction(f.checks,a,'try').state);assert.ok(b.state.meta.lastCheck);add('checks','checks',a,b.state,{check:'판정 실행',changeLog:b.changeLog,prompt:b.prompt});
  a=fresh('fight');a.vars.foe='C';b=turn('fight',E.toggleAction(f.fight,a,'atk').state,{}, {userText:'벤다'});assert.equal(b.state.vars.fight_round,1);assert.ok(b.state.vars.fight_gauge>0);add('fight','fight',a,b.state,{check:'첫 라운드: 누적 게이지 증가',changeLog:b.changeLog,prompt:b.prompt});
  a=fresh('rules');b=turn('rules',a);assert.equal(b.state.vars.gold,135);assert.equal(b.state.vars.gifted,true);add('rules','rules',a,b.state,{check:'매 턴 5 + 1회 지원금 30 = 135 G',changeLog:b.changeLog});
  a=fresh('choices');b=turn('choices',a);assert.ok(b.state.meta.pendingChoice);const pending=clone(b.state);assert.ok(E.pickChoice(f.choices,b.state,1).ok);b.state.meta.pendingChoicePick=1;b=turn('choices',b.state);assert.equal(b.state.vars.gold,100);add('choices','choices',pending,b.state,{check:'금화로 무마 선택: 200 → 100',changeLog:b.changeLog});
  a=fresh('live');a.meta.liveAsk=true;const live=core('choice').applyLive(f.live,a,{desc:'마을 어귀에서 길을 고른다.',items:[{label:'숲 입구로 출발한다',tag:'탐사'},{label:'여관에서 쉬어 간다',tag:'휴식'},{label:'잠시 기다린다',tag:'대기'}]},rng);assert.equal(live.posted,3);const liveBefore=clone(a);assert.ok(E.pickChoice(f.live,a,0).ok);a.meta.pendingChoicePick=0;b=turn('live',a);assert.equal(b.state.vars.location,'숲 입구');add('live','live',liveBefore,b.state,{check:'예시 선택지의 탐사 태그 → 숲 입구',changeLog:b.changeLog});
  a=fresh('daily');b=turn('daily',a,{skip_min:90});assert.equal(E.makeLookup(f.daily,b.state.vars)('clock'),'09:30');add('time','daily',a,b.state,{check:'90분 경과 → 08:00에서 09:30',changeLog:b.changeLog});
  a=fresh('calendar');const plan=core('calendar').addPlan(f.calendar,a,{year:2026,month:5,dom:20,label:'숲 입구 조사'});assert.ok(plan.ok);b=E.applyChangesToState(f.calendar,a,{[plan.listId]:{add:[plan.item]}},{});assert.ok(b.state.vars.schedule.length);add('calendar','calendar',a,b.state,{check:'5월 20일 조사 일정 등록',changeLog:b.changeLog});
  a=fresh('gauge');b=turn('gauge',a,{skip_day:8});assert.equal(b.state.vars.re_gauge,80);add('gauge','gauge',a,b.state,{check:'8일 × 하루 10 = 사건 게이지 80',prompt:E.sendPhase(f.gauge,b.state,{rng}).promptBlock});
  a=fresh('rpg');b=E.applyPreset(f.rpg,a,'veteran');assert.equal(b.state.vars.gold,500);add('setup','rpg',a,b.state,{check:'베테랑 프리셋: 레벨 5, 골드 500'});
  a=fresh('board');b=clone(a);core('board').applyDelta(f.board,b,{new:[{title:'숲 입구 길 정리됐음',author:'경비병',body:'아침에 쓰러진 나무를 치웠다. 저녁에는 둘씩 다니자.',re:[{author:'여관주인',body:'돌아오면 따뜻한 차 준비해 둘게.'}]},{title:'장날 물약 할인 안내',author:'잡화상',body:'금요일에는 기본 물약을 싸게 판다.'}]},{rng});assert.equal(b.board.posts.length,2);add('board','board',a,b,{check:'고정 예시 글 2건과 댓글을 소스 규격으로 반영'});
  a=fresh('messenger');b=clone(a);const M=core('messenger');const room=M.createRoom(M.msgrConfig(f.messenger),b,{kind:'dm',members:['김민수']});assert.ok(room.ok);M.setActive(b,room.id);M.userMsg(f.messenger,b,room.id,'숲 입구에서 만날까?');M.applyDelta(f.messenger,b,[{id:room.id,msgs:[{from:'김민수',body:'좋아. 밧줄 챙겨서 갈게.'}]}]);assert.equal(b.msgr.rooms[0].msgs.length,2);add('messenger','messenger',a,b,{check:'연락처에서 방 생성 → 고정 발신·답장 예시'});
  a=fresh('quest');const Q=core('quest');Q.applyOffers(f.quest,a,[{title:'숲 입구 약초 수집',client:'약사',grade:'심부름',pay:120,days:3,note:'약초 세 묶음을 부탁한다.'}],{now:Q.nowOf(f.quest,a,E.makeLookup),rng});b=clone(a);const accepted=Q.accept(f.quest,b,b.questBoard.offers[0].id,E.makeLookup);assert.ok(accepted.ok);assert.equal(b.vars.quests.length,1);assert.equal(b.vars.stamina,99);add('quest','quest',a,b,{check:'수락 → 수주 목록 1개, 체력 100 → 99'});
  a=fresh('rpg');b=clone(a);const pick=core('party').applyPartyPick(f.rpg,b,'front','아린');assert.ok(pick.ok);Object.assign(b.vars,pick.changes);assert.equal(b.vars.front,'아린');add('party','rpg',a,b,{check:'동료 아린을 전위에 배치',operation:pick});
  a=fresh('rpg');b=clone(a);const up=core('party').applyUpgrade(f.rpg,b,'skill_sword');assert.ok(up.ok);Object.assign(b.vars,up.changes);assert.equal(b.vars.sp,0);assert.equal(b.vars.skill_sword,1);add('upgrade','rpg',a,b,{check:'수련 포인트 1로 검술 1단계',operation:up});
  a=fresh('rpg');b={state:clone(a)};for(let i=0;i<8;i++)b=turn('rpg',b.state);assert.equal(E.makeLookup(f.rpg,b.state.vars)('scn_act'),'shadow');add('scenario','rpg',a,b.state,{check:'8턴 경과 → 그림자의 조짐',prompt:E.sendPhase(f.rpg,b.state,{rng}).promptBlock});
  add('secrets','rpg',a,b.state,{check:'현재 막에 따라 아린의 비밀 공개 범위 증가',beforeText:core('secret').secretInjectionText(f.rpg,a.vars),afterText:core('secret').secretInjectionText(f.rpg,b.state.vars)});
  a=fresh('front');b=turn('front',a,{skip_day:25});assert.equal(b.state.vars.fr_temple,50);assert.equal(b.state.vars.exiled,true);add('front','front',a,b.state,{check:'25일 × 2 = 50 문턱, 성녀 축출 표면화',beforeText:core('front').frontInjectionText(f.front,a.vars),afterText:core('front').frontInjectionText(f.front,b.state.vars)});
  a=fresh('checkpoint');b=turn('checkpoint',a,{cleared:1});const checkpoint=clone(b.state);b=turn('checkpoint',b.state,{hp:-5,skip_day:2});const hurt=clone(b.state);b=turn('checkpoint',b.state,{dead:true});assert.equal(b.state.vars.loop,1);assert.equal(b.state.vars.hp,checkpoint.vars.hp);assert.equal(b.state.vars.time_epoch,checkpoint.vars.time_epoch);add('checkpoint','checkpoint',hurt,b.state,{check:'날짜·체력은 저장 시점, 회귀 횟수는 1로 유지'});
  return results;
}
if(require.main===module){const r=run();console.log(JSON.stringify(Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v.check])),null,2));}
module.exports={run,fresh,turn};
