// 옛 설정의 편집용 표본. 서로 배타적인 설정(상점, 상태창 등)은 따로 연다.
const vars = [
  ...['gold','coin'].map(id => ({ id, type:'int', label:id, init:1, min:0, max:999 })),
  ...['bag','seen','towns','dates'].map(id => ({ id, type:'list', label:id, init:[] })),
  { id:'place', type:'text', label:'장소', init:'항구' },
];
const base = { simcore:'0.1', meta:{ name:'항구' }, vars };
const label = '항구', icon = '⚓', when = 'gold > 0', note = '장날', css = '.port{color:red}', guide = '배 이야기',
  panel = { label, icon, when, css, guide }, band = { grades:['일반'], bands:{ 일반:[1,5] } },
  exchange = { var:'coin', rate:2, spread:0.1, label }, effects = [{ set:'gold', expr:'gold + 1' }];
const shop = { ...panel, ...band, currency:'gold', buyTo:'bag', sellFrom:'bag', categories:['빵'], sellRate:0.5,
  maxStock:10, perCat:[1,2], priceMul:{ 빵:'coin' }, exchange, units:[{ label:'닢', ratio:1 }, { label:'냥', ratio:10 }],
  staples:[{ name:'식빵', cat:'빵', grade:'일반', price:2, note }] };
const slots = [{ id:'목표', desc:'원하는 것', max:60 }, { id:'행동', desc:'하는 일', max:60 }];
const geography = { label, ratio:0.7, bg:'harbor', note, fog:true,
  zones:[{ label:'광장', x:10, y:10, w:40, h:50, cat:'시내', color:'#112233', desc:'시장', known:when, match:['시장'] }],
  places:[{ name:'부두', x:11, y:15, alias:['나루'], cat:'시내', sub:'남쪽', desc:'가게', rumor:'빵', known:when, to:'sea' }],
  exits:[{ label:'바다', dir:'e', at:50, known:when, to:'sea' }], routes:[{ label:'길', color:'#556677', path:[[0,1],[10,10]] }] };
module.exports = {
  single: { ...base, shop, statusUI:{ mode:'template', template:'<div>{gold}</div>' } },
  many: { ...base, shops:[{ ...shop, id:'port', exchange:[exchange] }],
    board:{ ...panel, topics:'빵', categories:['가게'], postsPerTurn:[1,2], maxPosts:10, hot:{ label, every:2, guide }, mainInject:false, echo:false },
    questBoard:{ ...panel, ...band, listVar:'bag', format:'{title}', unit:'냥', days:[1,3], postDays:[2,4], maxOffers:4, minOffers:1,
      refillEvery:3, accept:effects, cancel:effects, mainInject:false },
    map:{ ...geography, icon, css, locVar:'place', seenVar:'seen', listVar:'towns', moreLists:['bag'], addPlace:true, placeBg:true,
      categories:[{ label:'시내', color:'#112233' }, '숲'], sheets:[{ ...geography, id:'sea', bgAlways:true }] },
    scenario:{ label, acts:[{ id:'arrival', label, unlock:when, minTurns:2, direct:guide, secret:note, intensity:'잠복', onEnter:effects, notify:note }] },
    secrets:[{ id:'baker', label, kind:'personal', about:'제빵사', tell:'exists', tiers:[{ when, text:note, notify:note }] }],
    fronts:[{ id:'tide', label, about:'조류', when, max:100, init:1, rate:2, stages:[{ at:20, hint:note, backstage:guide, surface:note, effects }] }],
    checkpoint:{ keep:['coin'], keepSecrets:false, notify:note },
    liveChoices:[{ id:'fork', label, icon, when, desc:note, chance:0.1, count:[2,2], strict:false, timeout:2, shuffle:true,
      showTags:false, worst:'구매', tags:[{ id:'구매', desc:note, check:'trade', inject:guide, effects }], guide }],
    pools:[{ id:'crew', label, items:['사공',{ name:'선장', weight:1, group:'갑판' }], groups:{ 갑판:{ affinity:1, max:1 } } }],
    sheets:{ slots, items:[{ id:'앤', slots, keepOnRewind:true }], guide, every:3, minGap:2, command:false, moment:true, notes:false },
    time:{ enabled:true }, calendar:{ label, icon, note, css, list:'dates', marks:[{ label, month:3, dom:1, year:2026, weekday:'월', note }] },
    statusUI:{ mode:'auto', theme:'clean', layout:'tabs', customCSS:css, collapsible:false, actionHint:'off', highlights:'off',
      changeLog:'collapsed', position:'bottom', groups:[{ label, visibility:'show', tab:'항구', showWhen:when,
        items:[{ var:'gold', label, showWhen:when, color:'"red"', bar:{ max:50 } }] }],
      templates:[{ id:'port', when, template:'<div>{gold}</div>' }] },
  },
};
