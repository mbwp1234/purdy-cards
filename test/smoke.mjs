import fs from 'fs';

/* TWO INPUTS, AND THE SPLIT IS THE POINT.
 *
 * `src` is src/ concatenated the way build.mjs concatenates it — what this suite
 * asserts TEXT against. Fifty-one checks read source text and several read
 * COMMENT text ("mouse: hover, no gesture to fight", "would leave _dragging
 * stuck"), because a rule that was learned the hard way is worth pinning to the
 * sentence that explains it.
 *
 * `bundle` is purdy-cards.js — what actually ships, with the comments stripped
 * out by build.mjs. That is what gets eval'd, so every behavioural assertion in
 * this file runs against the artifact HACS serves rather than against a
 * reconstruction of it. Which also means the stripper is re-verified on every
 * run: a strip that broke a regex literal or swallowed a template literal fails
 * here rather than on a phone.
 *
 * Both used to be the same string. Text assertions then depended on the bundle
 * carrying comments, so stripping it would have quietly deleted the assertions
 * rather than failing them.
 */
const src = fs
  .readdirSync(new URL('../src/', import.meta.url))
  .filter((f) => f.endsWith('.js'))
  .sort()
  .map((f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'))
  .join('');
const bundle = fs.readFileSync(new URL('../purdy-cards.js', import.meta.url),'utf8');

/* The shell owns the patching render model; the standalone cards still repaint
   whole and are correct to. Assertions about binding must not sweep them in. */
const shellSrc = ['70-shell-core','71-shell-sections','72-shell-schedule','73-shell-music','74-shell-alerts']
  .map((f) => fs.readFileSync(new URL(`../src/${f}.js`, import.meta.url),'utf8'))
  .join('\n');

const defined = {};
class FakeEl {
  constructor(){
    this.shadowRoot=null; this._listeners={}; this.style={};
    /* Real enough for the offline mark, which is a host class rather than
       markup — asserting on innerHTML alone would miss it entirely. */
    const set = new Set();
    this.classList = {
      _set: set,
      add:(c)=>set.add(c), remove:(c)=>set.delete(c),
      contains:(c)=>set.has(c),
      toggle:(c,on)=>{ const want = on===undefined ? !set.has(c) : !!on;
        if (want) set.add(c); else set.delete(c); return want; },
    };
  }
  attachShadow(){ this.shadowRoot = { innerHTML:'', querySelector:()=>null, querySelectorAll:()=>[], getElementById:()=>null }; return this.shadowRoot; }
  addEventListener(){} dispatchEvent(){ return true; }
}
globalThis.HTMLElement = FakeEl;
globalThis.customElements = { define:(n,c)=>{ defined[n]=c; }, get:(n)=>defined[n] };
globalThis.window = {
  customCards: [], location:{ hash:'' }, _lis: {},
  addEventListener(t, f){ (this._lis[t] = this._lis[t] || []).push(f); },
  removeEventListener(t, f){
    const a = this._lis[t] || []; const i = a.indexOf(f); if (i >= 0) a.splice(i, 1);
  },
  fire(t, ev){ (this._lis[t] || []).slice().forEach((f) => f(ev || { type:t })); },
};
globalThis.history = { pushState(){} };
globalThis.document = { createElement:()=>({ style:{}, setAttribute(){}, appendChild(){} }) };
globalThis.Event = class { constructor(t){ this.type=t; } };
globalThis.console.info = ()=>{};

eval(bundle);

const names = Object.keys(defined);
if (process.argv.includes('-v') || process.env.VERBOSE) console.log('defined elements:', names.join(', '));

let fail = 0;
/* `cond` is a VALUE, not a thunk. An uncalled arrow function is truthy, so
   `check('x', () => whatever)` passes however wrong `whatever` is — twenty of
   them went green in one pass while asserting nothing at all. The condition is
   run for you if you hand one over rather than being silently believed. */
/* Quiet by default: ~2000 PASS lines are ~30k tokens of context on every run
   and say nothing a count does not. `-v` (or VERBOSE=1) prints them all. */
const VERBOSE = process.argv.includes('-v') || !!process.env.VERBOSE;
let pass = 0;
const check = (label, cond) => {
  const v = typeof cond === 'function' ? cond() : cond;
  if (!v || VERBOSE) console.log((v?'  PASS  ':'  FAIL  ')+label);
  v ? pass++ : fail++;
};

/* A DOM node real enough to reconcile against, and to stand in for a hosted
   custom element. The plain stub answers null to everything. */
class MiniNode {
  constructor() {
    this.dataset = {}; this.className = ''; this._html = ''; this.writes = 0;
    this.parent = null; this.kids = [];
    this._hassCount = 0;            // doubles as a stand-in custom element
  }
  setConfig(c) { this._cfg = c; }
  /* Real enough to be bound to. Without this every _bind pass throws the
     moment a test gives the card a DOM worth rendering into. */
  addEventListener() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  set hass(h) { this._hassSet = true; this._hassCount++; this._h = h; }
  get hass() { return this._h; }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = v; this.writes++; }
  get children() { return this.kids; }
  get firstChild() { return this.kids[0] || null; }
  get nextSibling() {
    if (!this.parent) return null;
    return this.parent.kids[this.parent.kids.indexOf(this) + 1] || null;
  }
  insertBefore(node, ref) {
    if (node.parent) {
      const j = node.parent.kids.indexOf(node);
      if (j >= 0) node.parent.kids.splice(j, 1);
    }
    const at = ref ? this.kids.indexOf(ref) : this.kids.length;
    this.kids.splice(at < 0 ? this.kids.length : at, 0, node);
    node.parent = this;
    return node;
  }
  appendChild(node) { return this.insertBefore(node, null); }
  remove() {
    if (!this.parent) return;
    const i = this.parent.kids.indexOf(this);
    if (i >= 0) this.parent.kids.splice(i, 1);
    this.parent = null;
  }
}

check('climate-panel-card defined', names.includes('climate-panel-card'));
check('sleep-panel-card defined', names.includes('sleep-panel-card'));
check('both panels registered in customCards', ['climate-panel-card','sleep-panel-card'].every(t => window.customCards.some(c => c.type===t)));

const CPC = defined['climate-panel-card'];
const SPC = defined['sleep-panel-card'];

const cs = CPC.styles, ss = SPC.styles;
check('climate styles carry shared --pc-panel token', cs.includes('--pc-panel:'));
check('climate aliases cpc->pc', cs.includes('--cpc-panel: var(--cpc-panel-override, var(--pc-panel))'));
check('climate compact CSS present', cs.includes('.panel.compact'));
check('sleep styles carry shared --pc-panel token', ss.includes('--pc-panel:'));
check('sleep aliases spc->pc', ss.includes('--spc-panel: var(--pc-panel)'));
check('sleep ribbon CSS present', ss.includes('.panel.ribbon'));
check('sleep splitbar CSS present', ss.includes('.sb-deep'));
check('no unresolved template placeholder', !cs.includes('${') && !ss.includes('${'));

// instantiate + setConfig
const c = new CPC();
c.setConfig({ thermostat:'climate.thermostat', compact:true, navigate:'#climate' });
check('climate setConfig(compact) ok', c._config.compact===true);
check('climate getCardSize compact = 3', c.getCardSize()===3);
const c2 = new CPC(); c2.setConfig({ thermostat:'climate.thermostat' });
check('climate getCardSize full = 6', c2.getCardSize()===6);
check('climate _renderCompact exists', typeof c._renderCompact === 'function');

const s = new SPC();
s.setConfig({ sleep_state:'sensor.sleep_state', ribbon:true, navigate:'#sleep' });
check('sleep setConfig(ribbon) ok', s._config.ribbon===true);
check('sleep getCardSize ribbon = 3', s.getCardSize()===3);
const s2 = new SPC(); s2.setConfig({ sleep_state:'sensor.x' });
check('sleep getCardSize full = 7', s2.getCardSize()===7);
check('sleep _renderRibbon exists', typeof s._renderRibbon === 'function');
check('sleep _splitBarHtml exists', typeof s._splitBarHtml === 'function');

// _splitBarHtml math
s._num = (id) => ({ 'sensor.deep':0.85, 'sensor.light':2.67 })[id] ?? null;
s._config.ring = { deep:'sensor.deep', light:'sensor.light' };
const bar = s._splitBarHtml('night');
check('splitbar renders deep 51m', bar.includes('Deep 51m'));
check('splitbar renders light 2h 40m', bar.includes('Light 2h 40m'));
check('splitbar deep width 24.1%', bar.includes('width:24.1%'));
s._num = () => null;
check('splitbar empty when no data', s._splitBarHtml('night')==='');

// _sleepSpan must chart the LAST session only. Shape taken from real history:
// last night's tail is still inside the window when tonight starts, and the
// two must not be drawn as one span with a dead gap between them.
const T = (hhmm) => new Date(`2026-08-05T${hhmm}:00-04:00`).getTime();
const spanCard = new SPC();
spanCard.setConfig({ sleep_state:'sensor.sleep_state' });
spanCard._history['sensor.sleep_state'] = [
  { t:T('03:35'), v:'light_sleep' },
  { t:T('04:27'), v:'awake' },
  { t:T('04:30'), v:'light_sleep' },
  { t:T('07:13'), v:'awake' },
  { t:T('07:17'), v:'light_sleep' },
  { t:T('07:18'), v:'awake' },
  { t:T('07:31'), v:'unavailable' },
  { t:T('19:17'), v:'unknown' },
  { t:T('19:18'), v:'awake' },
  { t:T('19:25'), v:'light_sleep' },
];
const span = spanCard._sleepSpan();
check('span starts at tonight, not last night', span && span.t0===T('19:25'));
check('open session runs to now', span && span.t1 > T('19:25'));

// A short awake blip inside a night must not split the session.
spanCard._history['sensor.sleep_state'] = [
  { t:T('19:25'), v:'light_sleep' },
  { t:T('21:00'), v:'awake' },
  { t:T('21:04'), v:'deep_sleep' },
  { t:T('22:00'), v:'awake' },
];
const span2 = spanCard._sleepSpan();
check('4-minute wake does not split the session', span2 && span2.t0===T('19:25'));
check('span ends where sleep stopped', span2 && span2.t1===T('22:00'));

// Awake alone is charted but never opens a session.
spanCard._history['sensor.sleep_state'] = [{ t:T('19:18'), v:'awake' }];
check('no span when nothing asleep', spanCard._sleepSpan()===null);


// ---- home-screen cards ----
for (const n of ['purdy-header-card','purdy-attention-card','purdy-people-card','purdy-rooms-card','purdy-quick-card'])
  check(`${n} defined`, names.includes(n));
check('every defined element is in customCards', names.every(n => window.customCards.some(c => c.type===n)) && window.customCards.length===names.length);

const H = defined['purdy-header-card'];
const A = defined['purdy-attention-card'];
const P = defined['purdy-people-card'];
const R = defined['purdy-rooms-card'];
const Q = defined['purdy-quick-card'];

const hass = { states: {
  'weather.home': { state:'rainy', attributes:{ temperature:73 } },
  'input_select.house_occupancy': { state:'Home', attributes:{} },
  'binary_sensor.parity': { state:'off', attributes:{ friendly_name:'Parity' } },
  'binary_sensor.flash': { state:'on', attributes:{ friendly_name:'Flash' } },
  'vacuum.litter': { state:'error', attributes:{ friendly_name:'Litter' } },
  'sensor.drawer': { state:'92', attributes:{} },
  'binary_sensor.a_battery_plus_low': { state:'on', attributes:{ friendly_name:'Hallway Battery low' } },
  'binary_sensor.b_battery_plus_low': { state:'off', attributes:{ friendly_name:'Office Battery low' } },
  'person.x': { state:'home', attributes:{ friendly_name:'Alex' } },
  'sensor.x_batt': { state:'55', attributes:{} },
  'sensor.x_steps': { state:'4903', attributes:{} },
  'sensor.room_t': { state:'73.94', attributes:{} },
  'sensor.room_h': { state:'48.6', attributes:{} },
  'light.lr': { state:'on', attributes:{ friendly_name:'Lights' } },
}, callService(){ this._called = true; } };

// header
const h = new H(); h.setConfig({ name:'Alex', weather:'weather.home', occupancy:'input_select.house_occupancy' });
h.hass = hass;
check('header renders greeting', /Good (morning|afternoon|evening), Alex/.test(h.shadowRoot.innerHTML));
check('header renders weather temp', h.shadowRoot.innerHTML.includes('73°'));
check('header renders occupancy', h.shadowRoot.innerHTML.includes('Home'));
h.disconnectedCallback();

// attention
const a = new A();
a.setConfig({ rules: [
  { entity:'vacuum.litter', state:'error', severity:'critical', title:'Litter box', detail:'needs reset' },
  { entity:'binary_sensor.parity', state:'off', severity:'critical', title:'Parity' },
  { entity:'binary_sensor.flash', state:'off', severity:'critical', title:'Flash' },
  { entity:'sensor.drawer', above:85, severity:'warn', title:'Waste drawer' },
  { match:'battery_plus_low$', state:'on', severity:'info', title:'low batteries', strip:'Battery low' },
]});
a.hass = hass;
const rows = a._rows();
check('attention picks matching rules only', rows.length===4);
check('attention skips non-matching (flash is on)', !rows.some(r=>r.title==='Flash'));
check('attention numeric above rule fires', rows.some(r=>r.title==='Waste drawer'));
check('attention battery group counts only on', rows.some(r=>r.title==='1 low batteries'));
check('attention strips battery suffix', rows.some(r=>r.detail==='Hallway'));
check('attention header shows count', a.shadowRoot.innerHTML.includes('· 4'));
check('attention escalates edge to bad', a.shadowRoot.innerHTML.includes('--pc-bad'));

const a2 = new A();
a2.setConfig({ rules:[{ entity:'binary_sensor.flash', state:'off', title:'Flash' }] });
a2.hass = hass;
check('attention hides itself when clean', a2.shadowRoot.innerHTML==='' && a2.style.display==='none');

/* --- a rule that cannot answer -------------------------------------------
   The card renders nothing when no rule matches, and a rule whose entity has
   gone dark does not match. Without the stale pass a dead sensor and a healthy
   house are the same zero-height card. */
const deadHass = { states: {
  ...hass.states,
  'vacuum.litter': { state:'unavailable', attributes:{ friendly_name:'Litter' }, last_changed:'2026-08-17T01:00:00Z' },
}, callService(){} };
delete deadHass.states['sensor.drawer'];       // gone from the registry entirely

const aOff = new A();
aOff.setConfig({ rules:[
  { key:'lit', entity:'vacuum.litter', state:'error', severity:'critical', title:'Litter box' },
  { key:'drw', entity:'sensor.drawer', above:85, severity:'warn', title:'Waste drawer' },
]});
aOff.hass = deadHass;
check('a dark rule raises nothing without watch_stale', aOff._rows().length===0);

const aOn = new A();
aOn.setConfig({ watch_stale:true, rules:[
  { key:'lit', entity:'vacuum.litter', state:'error', severity:'critical', title:'Litter box' },
  { key:'drw', entity:'sensor.drawer', above:85, severity:'warn', title:'Waste drawer' },
]});
aOn.hass = deadHass;
const sRows = aOn._rows();
check('watch_stale raises the unavailable rule', sRows.some(r=>r.key==='st:lit' && /not reporting/.test(r.detail)));
check('watch_stale raises the missing entity', sRows.some(r=>r.key==='st:drw' && /not in Home Assistant/.test(r.detail)));
check('a stale row keeps the rule title', sRows.some(r=>r.title==='Litter box'));
check('a stale row is info, not the rule severity', sRows.every(r=>r.severity==='info'));
check('a stale key cannot collide with the fault key', !sRows.some(r=>r.key==='lit'||r.key==='drw'));
check('a missing entity offers no more-info target', sRows.find(r=>r.key==='st:drw').entity===null);
check('an unavailable entity still offers more-info', sRows.find(r=>r.key==='st:lit').entity==='vacuum.litter');
check('the card no longer hides itself', aOn.shadowRoot.innerHTML!=='' && aOn.style.display==='block');
check('an info-only card does not wear a warn edge',
  aOn.shadowRoot.innerHTML.includes('--pc-muted') &&
  !aOn.shadowRoot.innerHTML.includes('--edge: var(--pc-warn)'));

/* An entity that is gone has no last_changed, and 0 would be hidden forever by
   any dismissal — the trap _firedAt already documents. */
check('a missing entity gets a real firedAt', sRows.find(r=>r.key==='st:drw').firedAt > 1700000000);
check('an unavailable entity fires at its last_changed',
  sRows.find(r=>r.key==='st:lit').firedAt === Math.floor(Date.parse('2026-08-17T01:00:00Z')/1000));

/* The stamp must be forgotten on recovery, or a sensor that comes back and dies
   again next week raises a row still carrying its FIRST disappearance — which
   last week's dismissal is already hiding. */
const stampBefore = aOn._staleAt['st:drw'];
aOn.hass = { states:{ ...deadHass.states, 'sensor.drawer':{ state:'40', attributes:{} } }, callService(){} };
aOn._rows();
check('the stale stamp is forgotten on recovery', aOn._staleAt['st:drw'] === undefined && stampBefore > 0);

/* A group rule cannot miss an id that left the registry, but it must notice a
   member going dark — eleven batteries with one unavailable read as ten. */
const aGrp = new A();
aGrp.setConfig({ watch_stale:true, rules:[
  { key:'bat', match:'battery_plus_low$', state:'on', severity:'info', title:'low batteries', strip:'Battery low' },
]});
aGrp.hass = { states:{
  ...hass.states,
  'binary_sensor.b_battery_plus_low': { state:'unavailable', attributes:{ friendly_name:'Office Battery low' } },
}, callService(){} };
const gRows = aGrp._rows();
check('a group rule notices a dark member', gRows.some(r=>r.key==='st:bat' && /1 not reporting/.test(r.title)));
check('a group rule still counts its live hits', gRows.some(r=>r.title==='1 low batteries'));

/* watch: false must win over the top-level default, for the sleepy-battery
   case the opt-in exists for. */
const aOptOut = new A();
aOptOut.setConfig({ watch_stale:true, rules:[
  { key:'lit', entity:'vacuum.litter', state:'error', title:'Litter box', watch:false },
]});
aOptOut.hass = deadHass;
check('watch:false overrides watch_stale', aOptOut._rows().length===0);

const aOptIn = new A();
aOptIn.setConfig({ rules:[
  { key:'lit', entity:'vacuum.litter', state:'error', title:'Litter box', watch:true },
]});
aOptIn.hass = deadHass;
check('watch:true works without the default', aOptIn._rows().some(r=>r.key==='st:lit'));

/* --- the connection dropping ---------------------------------------------
   Losing the websocket changes no entity's state — every one keeps its
   last-known-good value — so the render signature was identical and nothing
   repainted. A card could not have said it was offline even if it wanted to. */
const offHass = { ...hass, connected: false, states: hass.states };

check('a card repaints when the connection drops', (() => {
  const c = new P();
  c.setConfig({ people:[{ entity:'person.x', battery:'sensor.x_batt' }] });
  c.hass = hass;
  const before = c.shadowRoot.innerHTML;
  c.hass = offHass;
  /* Nothing in the markup changed — the mark is the host class — so the proof
     that it repainted is the class, not the string. */
  return before !== '' && c.classList.contains('pc-stale');
})());
check('the mark clears when the connection comes back', (() => {
  const c = new P();
  c.setConfig({ people:[{ entity:'person.x', battery:'sensor.x_batt' }] });
  c.hass = offHass;
  const marked = c.classList.contains('pc-stale');
  c.hass = hass;
  return marked && !c.classList.contains('pc-stale');
})());
check('connected:true is not treated as offline', (() => {
  const c = new P();
  c.setConfig({ people:[{ entity:'person.x' }] });
  c.hass = { ...hass, connected:true };
  return !c.classList.contains('pc-stale');
})());
check('an absent connected flag is not treated as offline', (() => {
  const c = new P();
  c.setConfig({ people:[{ entity:'person.x' }] });
  c.hass = hass;
  return !c.classList.contains('pc-stale');
})());

/* The header states it; the rooms card is dimmed by it. Dimming the sentence
   that explains the dimming is not an improvement. */
check('the header states the connection instead of being dimmed', (() => {
  const c = new H();
  c.setConfig({ name:'Alex', weather:'weather.home', occupancy:'input_select.house_occupancy' });
  c.hass = offHass;
  return /Offline · last known good/.test(c.shadowRoot.innerHTML)
      && !c.classList.contains('pc-stale');
})());
check('the header drops the weather it can no longer vouch for', (() => {
  const c = new H();
  c.setConfig({ name:'Alex', weather:'weather.home' });
  c.hass = offHass;
  return !c.shadowRoot.innerHTML.includes('73°');
})());
check('the header keeps the clock, which is ours', (() => {
  const c = new H();
  c.setConfig({ name:'Alex', weather:'weather.home' });
  c.hass = offHass;
  return /Good (morning|afternoon|evening), Alex/.test(c.shadowRoot.innerHTML);
})());

/* THE ONE THAT MATTERS. Rendering nothing when every rule is clear is this
   card's best feature and, offline, a lie: the rules are being evaluated
   against frozen states, so "no rule matches" draws the same zero height as a
   house that is genuinely fine. */
check('attention does not hide itself while disconnected', (() => {
  const c = new A();
  c.setConfig({ rules:[{ entity:'binary_sensor.flash', state:'off', title:'Flash' }] });
  c.hass = offHass;
  return c.shadowRoot.innerHTML !== '' && c.style.display === 'block';
})());
check('attention says the rules have not been checked', (() => {
  const c = new A();
  c.setConfig({ rules:[{ entity:'binary_sensor.flash', state:'off', title:'Flash' }] });
  c.hass = offHass;
  return /Not connected/.test(c.shadowRoot.innerHTML)
      && /not the same as nothing being wrong/.test(c.shadowRoot.innerHTML);
})());
check('attention still lists what was true when the house last answered', (() => {
  const c = new A();
  c.setConfig({ rules:[{ entity:'vacuum.litter', state:'error', severity:'critical', title:'Litter box' }] });
  c.hass = offHass;
  const html = c.shadowRoot.innerHTML;
  return /Litter box/.test(html) && /was true when the house last answered/.test(html);
})());
check('attention offers no dismissal it cannot write', (() => {
  const c = new A();
  c.setConfig({ dismiss_store:'input_text.d',
    rules:[{ entity:'vacuum.litter', state:'error', severity:'critical', title:'Litter box' }] });
  c.hass = { ...offHass, callService(){} };
  return !c.shadowRoot.innerHTML.includes('data-idx=');
})());
check('attention is not dimmed as well as captioned', (() => {
  const c = new A();
  c.setConfig({ rules:[{ entity:'binary_sensor.flash', state:'off', title:'Flash' }] });
  c.hass = offHass;
  return !c.classList.contains('pc-stale');
})());

/* Both panels mark themselves too, and neither extends PcBaseCard — so the
   snapshot fix had to be made twice and a test has to watch both. */
check('the climate panel marks itself offline', (() => {
  const c = new CPC();
  c.setConfig({ thermostat:'climate.t', compact:true });
  c._startHistory = () => {}; c._subscribeForecast = () => {}; c._scheduleRender = () => {};
  c.hass = { connected:false, states:{ 'climate.t': { state:'cool', attributes:{} } } };
  return c.classList.contains('pc-stale');
})());
check('the sleep panel marks itself offline', (() => {
  const c = new SPC();
  c.setConfig({ sleep_state:'sensor.s', ribbon:true });
  c._startHistory = () => {}; c._scheduleRender = () => {};
  c.hass = { connected:false, states:{ 'sensor.s': { state:'awake', attributes:{} } } };
  return c.classList.contains('pc-stale');
})());

/* A friendly name reaching markup unescaped is the one gap left in an
   otherwise complete pcEsc pass. */
const aEsc = new A();
aEsc.setConfig({ rules:[{ match:'battery_plus_low$', state:'on', title:'low', strip:'Battery low' }] });
aEsc.hass = { states:{
  'binary_sensor.z_battery_plus_low': { state:'on', attributes:{ friendly_name:'Kids <b>Room</b> Battery low' } },
}, callService(){} };
check('a friendly name is escaped into the row', /Kids &lt;b&gt;Room&lt;\/b&gt;/.test(aEsc.shadowRoot.innerHTML));

// people
const p = new P();
p.setConfig({ people:[{ entity:'person.x', battery:'sensor.x_batt', steps:'sensor.x_steps' }] });
p.hass = hass;
check('people shows name', p.shadowRoot.innerHTML.includes('Alex'));
check('people shows Home', p.shadowRoot.innerHTML.includes('>Home<'));
check('people formats steps with separator', p.shadowRoot.innerHTML.includes('4,903'));
check('people shows battery pct', p.shadowRoot.innerHTML.includes('55%'));

// rooms
const r = new R();
r.setConfig({ rooms:[{ name:'Living', temp:'sensor.room_t', humidity:'sensor.room_h' }] });
r.hass = hass;
check('rooms shows temp to 1dp', r.shadowRoot.innerHTML.includes('73.9°'));
check('rooms shows humidity', r.shadowRoot.innerHTML.includes('48.6%'));

// quick
const q = new Q();
q.setConfig({ tiles:[
  { entity:'light.lr', name:'Lights' },
  { entity:'vacuum.litter', name:'Litter', alert_when:['error'] },
]});
q.hass = hass;
check('quick marks on-state tile', q.shadowRoot.innerHTML.includes('class="t on'));
check('quick marks alert tile', q.shadowRoot.innerHTML.includes('class="t alert'));
check('quick renders 3 columns by default', q.shadowRoot.innerHTML.includes('repeat(3, 1fr)'));



// value_entity: second line reads from a different entity
hass.states['sensor.drawer_pct'] = { state:'77', attributes:{ unit_of_measurement:'%' } };
const q2 = new Q();
q2.setConfig({ tiles:[
  { entity:'vacuum.litter', name:'Litter', value_entity:'sensor.drawer_pct', alert_when:['error'] },
]});
q2.hass = hass;
check('value_entity drives the second line', q2.shadowRoot.innerHTML.includes('77 %'));
check('value_entity keeps tone from the main entity', q2.shadowRoot.innerHTML.includes('class="t alert'));
check('value_entity is watched for updates', q2._watched.includes('sensor.drawer_pct'));


// fill bar
hass.states['sensor.fill_low'] = { state:'35', attributes:{} };
hass.states['sensor.fill_high'] = { state:'88', attributes:{} };
hass.states['sensor.fill_crit'] = { state:'97', attributes:{} };
const q3 = new Q();
q3.setConfig({ tiles:[
  { entity:'light.lr', name:'A', bar_entity:'sensor.fill_low' },
  { entity:'light.lr', name:'B', bar_entity:'sensor.fill_high' },
  { entity:'light.lr', name:'C', bar_entity:'sensor.fill_crit' },
  { entity:'light.lr', name:'D' },
]});
q3.hass = hass;
const h3 = q3.shadowRoot.innerHTML;
check('bar renders at the right width', h3.includes('width:35%'));
check('bar is cool below the warn threshold', h3.includes('width:35%;background:var(--pc-cool)'));
check('bar warns above 80', h3.includes('width:88%;background:var(--pc-warn)'));
check('bar goes critical above 95', h3.includes('width:97%;background:var(--pc-bad)'));
check('tiles without bar_entity get no bar', (h3.match(/class="fill"/g) || []).length === 3);
check('bar_entity is watched', q3._watched.includes('sensor.fill_high'));

// ---- dismissal + notification centre ----
check('purdy-notifications-card defined', names.includes('purdy-notifications-card'));
const N = defined['purdy-notifications-card'];

const now = Math.floor(Date.now()/1000);
const iso = (t) => new Date(t*1000).toISOString();
const hass2 = { states: {
  'binary_sensor.parity': { state:'off', attributes:{friendly_name:'Parity'}, last_changed: iso(now-3600) },
  'input_text.dismissed': { state:'', attributes:{} },
  'sensor.unread_warn': { state:'3', attributes:{} },
  'sensor.unread_alert': { state:'0', attributes:{} },
  'todo.nc': { state:'2', attributes:{} },
}, _calls: [], callService(d,s,data){ this._calls.push([d,s,data]); },
   callWS(){ return Promise.resolve({items:[]}); } };

const ad = new A();
ad.setConfig({ dismiss_store:'input_text.dismissed', rules:[
  { key:'parity', entity:'binary_sensor.parity', state:'off', severity:'critical', title:'Parity' },
]});
ad.hass = hass2;
check('dismissible row renders an x button', ad.shadowRoot.innerHTML.includes('data-idx="0"'));
ad._dismiss(ad._rows()[0]);
const wrote = hass2._calls.find(c => c[1]==='set_value');
check('dismiss writes to store', !!wrote && /^parity:\d+$/.test(wrote[2].value));

// simulate the store now holding that dismissal
hass2.states['input_text.dismissed'] = { state: wrote[2].value, attributes:{} };
ad._last = null; ad.hass = hass2;
check('dismissed row is hidden', ad._rows().length===0);

// the fault re-firing brings it back
hass2.states['binary_sensor.parity'] = { state:'off', attributes:{friendly_name:'Parity'}, last_changed: iso(now+60) };
ad._last = null; ad.hass = hass2;
check('re-fired fault reappears after dismissal', ad._rows().length===1);

// snooze window
const ad2 = new A();
ad2.setConfig({ dismiss_store:'input_text.dismissed', dismiss_hours:1, rules:[
  { key:'parity', entity:'binary_sensor.parity', state:'off', title:'Parity' },
]});
hass2.states['binary_sensor.parity'] = { state:'off', attributes:{friendly_name:'Parity'}, last_changed: iso(now-7200) };
hass2.states['input_text.dismissed'] = { state:'parity:'+(now-7200), attributes:{} };
ad2.hass = hass2;
check('snooze lapses after dismiss_hours', ad2._rows().length===1);

// notification centre parsing
const nc = new N();
nc.setConfig({ entity:'todo.nc', unread:[
  { entity:'sensor.unread_alert', label:'Alert', severity:'critical' },
  { entity:'sensor.unread_warn', label:'Warning', severity:'warn' },
]});
nc._hass = hass2;
nc._items = [
  { uid:'1', summary:'Parity invalid', status:'needs_action', description:'[parity] critical · Invalid · raised '+iso(now-600) },
  { uid:'2', summary:'Version update', status:'completed', description:'[unraid] info · MeTube · raised '+iso(now-9000) },
];
nc._render();
const html = nc.shadowRoot.innerHTML;
check('centre splits active and dismissed', html.includes('Active · 1') && html.includes('Dismissed · 1'));
check('centre parses severity', html.includes('dot critical'));
check('centre strips the key tag from detail', html.includes('Invalid') && !html.includes('[parity]'));
check('centre shows relative time', /\d+m ago/.test(html));
check('centre offers restore on dismissed', html.includes('data-restore="2"'));
check('unread chips drop zero counts', html.includes('3 Warning') && !html.includes('0 Alert'));


// ---- remote card ----
check('purdy-remote-card defined', names.includes('purdy-remote-card'));
const RC = defined['purdy-remote-card'];
const remoteSrc = fs.readFileSync(new URL('../src/40-remote-card.js', import.meta.url),'utf8');
const rhass = { states: {
  'remote.lr': { state:'on', attributes:{} },
  'remote.br': { state:'off', attributes:{} },
  'remote.lr_panel': { state:'on', attributes:{} },
  'sensor.lr_app': { state:'Twitch', attributes:{} },
  'sensor.br_app': { state:'Idle', attributes:{} },
}, _calls: [], callService(d,sv,data){ this._calls.push([d,sv,data]); } };

const rc = new RC();
rhass.states['media_player.lr'] = { state:'on', attributes:{
  is_volume_muted:false, source:'TV', source_list:['TV','HDMI'],
  /* What the living room really publishes: a permanent zero from a UPnP
     channel describing speakers a soundbar has bypassed. */
  volume_level:0 } };
rhass.states['media_player.br'] = { state:'off', attributes:{} };
rc.setConfig({ tvs:[
  { name:'Living Room', remote:'remote.lr', media_player:'media_player.lr', app_sensor:'sensor.lr_app',
    panel:'remote.lr_panel' },
  { name:'Bedroom', remote:'remote.br', media_player:'media_player.br', app_sensor:'sensor.br_app' },
], apps:[
  { name:'Netflix', brand:'netflix', activity:'com.netflix.ninja' },
  { name:'Twitch', brand:'twitch', activity:'tv.twitch.android.app' },
]});
rc.hass = rhass;
const rh = rc.shadowRoot.innerHTML;
check('remote auto-selects the TV that is on', rc._sel === 0);
check('remote shows the running app', rh.includes('Twitch'));
check('remote draws brand art inline, not an iconset', rh.includes('#E50914') && rh.includes('#9146FF'));
check('remote has no empty spacer cards', !rh.includes('markdown'));
check('remote marks the live TV in the selector', rh.includes('class="live"'));

/* v1.80.0 — the d-pad became a trackpad. Four chevrons at 46px were past the
   touch floor and still wrong: a target you have to AIM at is one you have to
   LOOK at, which is the one thing a remote exists to avoid. */
check('remote renders a trackpad, not four d-pad buttons',
  rh.includes('id="pad"') && !rh.includes('data-cmd="DPAD_'));
check('the rim still shows the four directions it accepts',
  rh.includes('mdi:chevron-up') && rh.includes('mdi:chevron-down') &&
  rh.includes('mdi:chevron-left') && rh.includes('mdi:chevron-right'));
/* A method can be complete and never called. */
check('the pad is bound, not merely defined',
  /_bindPad\(el\)\s*\{/.test(remoteSrc) && /if \(pad\) this\._bindPad\(pad\)/.test(remoteSrc));
check('touch is handled raw and non-passive, pointer left to the mouse',
  /addEventListener\("touchmove"[\s\S]{0,160}passive: false/.test(remoteSrc) &&
  /pointerType === "touch"\) return/.test(remoteSrc));
check('the pad keeps a keyboard route the four buttons used to provide',
  /ArrowUp: "DPAD_UP"/.test(remoteSrc) && /Enter: "DPAD_CENTER"/.test(remoteSrc));

/* v1.80.1 — hosted in the Media sheet the Watch face overflowed by 13px on a
   390x844 phone: a scrollbar down the side of a REMOTE. .ps-sheet.tall is
   already at its own ceiling, so the height comes out of the card, and the pad
   is the only element on it with no intrinsic size. Measured rather than shaved
   to a constant, because the chrome around it is whatever the config makes it:
   one TV or three, apps or none, the source picker open or the hint. */
const mkFit = (padH, clientH, scrollH) => {
  const pad = { style: {}, getBoundingClientRect: () => ({ height: padH }) };
  const el = Object.create(RC.prototype);
  el.shadowRoot = { getElementById: (id) => (id === 'pad' ? pad : null) };
  el._scroller = () => ({ clientHeight: clientH, scrollHeight: scrollH });
  el._fitPad();
  return pad.style.height;
};
check('an overflowing sheet shrinks the trackpad by exactly the overflow',
  mkFit(200, 637, 650) === '187px');
check('slack grows the trackpad back rather than leaving it shrunk',
  mkFit(165, 637, 615) === '187px');
check('the trackpad never grows past its full size',
  mkFit(165, 637, 550) === '200px');
/* A pad small enough to need aiming at is the d-pad this replaced. */
check('the trackpad stops at its floor rather than vanishing',
  mkFit(200, 300, 460) === '132px');
check('a sheet that already fits leaves the trackpad alone',
  mkFit(200, 637, 637) === undefined);
/* A detached first render measures zero, and zero-plus-slack would pin the pad
   at its floor and leave it there once the sheet was real. */
check('an unlaid-out card is left alone, not pinned at the floor',
  mkFit(0, 637, 900) === undefined);
/* A method can be complete and never called — and this one has two callers,
   because the sheet ATTACHES the card after the patch, so the first render runs
   detached and measures nothing. */
check('the pad fit is called from the render tail and again after attach',
  /^  _fitPad\(\) \{/m.test(remoteSrc) &&
  /\n    this\._fitPad\(\);\n  \}/.test(remoteSrc) &&
  /requestAnimationFrame\(\(\) => this\._fitPad\(\)\)/.test(remoteSrc));
/* Standing alone on a page the card keeps its full-size pad and lets the page
   scroll; only a real scrolling BOX gets to squeeze it. */
check('the scroller search stops short of the document',
  /n === document\.body \|\| n === document\.documentElement/.test(remoteSrc));
/* The resize handle is nulled on disconnect, or a reconnect stacks a second. */
check('the remote unbinds its resize listener on disconnect',
  /disconnectedCallback\(\) \{[\s\S]{0,700}removeEventListener\("resize"[\s\S]{0,80}this\._onResize = null;/
    .test(remoteSrc));

/* A node real enough to drive a gesture across. */
class PadNode {
  constructor(w,h){ this._l={}; this._w=w; this._h=h;
    const set=new Set();
    this.classList={ add:(c)=>set.add(c), remove:(c)=>set.delete(c), contains:(c)=>set.has(c) }; }
  addEventListener(k,fn){ (this._l[k]=this._l[k]||[]).push(fn); }
  fire(k,ev){ (this._l[k]||[]).forEach(f=>f(ev||{})); }
  getBoundingClientRect(){ return { left:0, top:0, width:this._w, height:this._h }; }
  setPointerCapture(){}
}
const touch = (x,y) => ({ preventDefault(){}, touches:[{clientX:x, clientY:y}] });
const cmds = () => rhass._calls.filter(c=>c[1]==='send_command').map(c=>c[2].command);

const pad = new PadNode(200,200);
rc._bindPad(pad);

rhass._calls.length = 0;
pad.fire('touchstart', touch(100,100));
pad.fire('touchmove', touch(100,10));
pad.fire('touchend', touch(100,10));
check('a 90px swipe up sends three DPAD_UP, one per 30px of travel',
  cmds().join(',') === 'DPAD_UP,DPAD_UP,DPAD_UP');

rhass._calls.length = 0;
pad.fire('touchstart', touch(100,100));
pad.fire('touchmove', touch(160,110));
pad.fire('touchend', touch(160,110));
check('a swipe that drifts diagonally commits to the axis it is travelling',
  cmds().join(',') === 'DPAD_RIGHT,DPAD_RIGHT');

rhass._calls.length = 0;
pad.fire('touchstart', touch(100,100));
pad.fire('touchend', touch(100,100));
check('a tap in the middle of the pad is OK', cmds().join(',') === 'DPAD_CENTER');

rhass._calls.length = 0;
pad.fire('touchstart', touch(10,100));
pad.fire('touchend', touch(10,100));
check('a tap on the rim is still one discrete step', cmds().join(',') === 'DPAD_LEFT');

/* v1.82.3 — OK stopped working, and nothing about the pad had changed.
 *
 * v1.82.2 armed a release guard on the WINDOW, in the capture phase, so that a
 * control detached mid-press could still be told the finger had lifted. Capture
 * runs window-first: on every pad tap the guard cleared `_dragging` before this
 * element's own touchend handler ever ran, and the tap branch — which asked
 * `_dragging` whether a gesture was live — found it already false and sent
 * nothing. Swiping was untouched, because a swipe is decided during touchmove.
 *
 * The order below is the browser's, not a convenience: the guard first, the
 * node second. A gesture must decide it has ended from its OWN state, never
 * from a flag the safety net is allowed to reset underneath it. */
rhass._calls.length = 0;
pad.fire('touchstart', touch(100,100));
globalThis.window.fire('touchend', { touches: [] });
pad.fire('touchend', touch(100,100));
check('OK still fires when the window release guard runs first',
  cmds().join(',') === 'DPAD_CENTER');

rhass._calls.length = 0;
pad.fire('touchstart', touch(10,100));
globalThis.window.fire('touchend', { touches: [] });
pad.fire('touchend', touch(10,100));
check('a rim tap survives the guard too', cmds().join(',') === 'DPAD_LEFT');

check('the pad decides its own tap rather than reading the shared render gate',
  /let active = false;/.test(remoteSrc) && /if \(active && !moved/.test(remoteSrc));
/* The pad needs the guard as much as the volume key does — but deferred by a
   turn, or the thing meant to protect the press is what eats it. */
check('the pad registers with the window guard, and defers to its own node',
  /_armRelease\(\);\s*\(this\._release = this\._release \|\| \[\]\)\.push\(\(\) => \{ if \(active\) setTimeout\(up, 0\); \}\);/
    .test(remoteSrc));

/* Re-rendering mid-gesture detaches the node under the finger — the handler
   keeps a stale el, getBoundingClientRect() reads zero and every later move is
   thrown away. The repaint has to be deferred rather than dropped, or the card
   ends the gesture showing state from before it started. */
rc.shadowRoot.innerHTML = 'SENTINEL';
pad.fire('touchstart', touch(100,100));
rc._render();
check('a repaint under a live gesture is held, not painted',
  rc.shadowRoot.innerHTML === 'SENTINEL' && rc._pending === true);
pad.fire('touchend', touch(100,100));
check('the held repaint lands when the gesture ends',
  rc.shadowRoot.innerHTML !== 'SENTINEL' && rc._pending === false);
check('the gesture releases the render gate', rc._dragging === false);

rhass._calls.length = 0;
rc._send('DPAD_UP');
const sent = rhass._calls.find(c => c[1]==='send_command');
check('the pad targets the selected remote', sent[2].entity_id==='remote.lr' && sent[2].command==='DPAD_UP');
rc._launch('com.netflix.ninja');
const launched = rhass._calls.find(c => c[1]==='turn_on');
check('app launch passes activity', launched[2].activity==='com.netflix.ninja');

/* Hold-to-repeat. The leading edge is immediate so a tap is never delayed;
   the repeat is armed behind a grace period so a tap never runs away. */
const timers = [];
const realST = globalThis.setTimeout, realSI = globalThis.setInterval;
const realCT = globalThis.clearTimeout, realCI = globalThis.clearInterval;
globalThis.setTimeout = (fn,ms)=>{ timers.push(['t',fn,ms]); return timers.length; };
globalThis.setInterval = (fn,ms)=>{ timers.push(['i',fn,ms]); return timers.length; };
globalThis.clearTimeout = ()=>{}; globalThis.clearInterval = ()=>{};
try {
  const vk = new PadNode(44,44);
  rhass._calls.length = 0;
  rc._bindRepeat(vk, () => rc._step(-1), 'light');
  vk.fire('pointerdown', { preventDefault(){}, pointerId:1 });
  const first = rhass._calls.filter(c=>c[1]==='volume_down').length;
  check('a held key fires once immediately', first === 1);
  const armed = timers.find(t=>t[0]==='t');
  check('the repeat waits out a grace period before it starts', !!armed && armed[2] >= 300);
  armed[1]();                                   // the grace elapses
  const loop = timers.find(t=>t[0]==='i');
  check('the repeat then runs on an interval', !!loop && loop[2] > 40 && loop[2] < 300);
  loop[1](); loop[1]();
  check('each repeat sends another step',
    rhass._calls.filter(c=>c[1]==='volume_down').length === 3);
} finally {
  globalThis.setTimeout = realST; globalThis.setInterval = realSI;
  globalThis.clearTimeout = realCT; globalThis.clearInterval = realCI;
}
/* Repeat belongs to the controls whose job is to travel. A held Back that
   spammed Back, or a held Play that toggled twenty times, is the feature doing
   damage rather than work. */
check('the transport keys are plain clicks, never repeats',
  /\[data-cmd\]"\)\.forEach\(\(el\) => \{\s*el\.addEventListener\("click"/.test(remoteSrc));

// volume steps rather than sets: Samsung advertises VOLUME_SET but never honours it
check('volume renders step buttons, not a slider', rh.includes('id="volup"') && !rh.includes('type="range"'));
/* The level is never taken from the player unless a `volume_player` says that
   player's reading is real. The living room reports volume_level as 0 forever
   (one real 0.19 in a week of history, at the instant the UPnP channel
   connects) with a Sony SA-S350 on ARC downstream of it, so the attribute is a
   fabricated reading there whichever way it goes — and 0 is the worst of the
   two, because it draws a silent television over a playing room. v1.84.0 reads
   the attribute where it was verified real and nowhere else. */
check('a player attribute is not a reading unless the config says it is',
  rc._level(rc._tv()) === null &&
  rhass.states['media_player.lr'].attributes.volume_level === 0);
/* And with neither behind it there is no ladder at all — the meter-with-no-band
   rule. An empty track would imply a reading that could have existed. */
check('a rail with no tracker and no real player draws no ladder',
  !rh.includes('id="vlad"'));
rc._step(1);
const vup = rhass._calls.find(c => c[1]==='volume_up');
check('volume up targets the media player', vup && vup[2].entity_id==='media_player.lr');
rc._step(-1);
check('volume down targets the media player', rhass._calls.some(c => c[1]==='volume_down'));
rc._toggleMute();
const mu = rhass._calls.find(c => c[1]==='volume_mute');
check('mute targets the media player', mu && mu[2].entity_id==='media_player.lr');
/* PcBaseCard's repaint signature is built from watched STATES, so an attribute
   that moves without the state moving never repaints the card. Mute and source
   are both attributes: the service call was always right and the icon then sat
   on the old value, which looks exactly like a button that does nothing. */
check('mute shows the value it just asked for, before HA echoes it',
  rc._muted(rc._tv()) === true && rhass.states['media_player.lr'].attributes.is_volume_muted === false);
rc._opt['mute:media_player.lr'].at = Date.now() - 20000;
check('an optimistic value expires rather than lying for ever',
  rc._muted(rc._tv()) === false);

/* ---- the volume ladder (v1.81.0) ---------------------------------------
 *
 * There is no volume reading in this house and there cannot be one, so the
 * ladder counts the card's own presses into an input_number. The drift is
 * accepted deliberately; what is NOT accepted is the drift being invisible,
 * which is what these assertions are about. */
const vhass = { states: {
  'remote.lr': { state:'on', attributes:{} },
  'sensor.lr_app': { state:'Twitch', attributes:{} },
  'media_player.lr': { state:'on', attributes:{ is_volume_muted:false } },
  'input_number.bar': { state:'20', attributes:{ min:0, max:100, step:1 } },
}, _calls: [], callService(d,sv,data){ this._calls.push([d,sv,data]); } };
const mkVol = () => {
  const c = new RC();
  c.setConfig({ tvs:[{ name:'Living Room', remote:'remote.lr',
    media_player:'media_player.lr', app_sensor:'sensor.lr_app',
    volume_track:'input_number.bar' }], apps:[] });
  c.hass = vhass;
  return c;
};
const vc = mkVol();
check('the tracker is watched, or the ladder waits on the 30s clock',
  vc._watched.includes('input_number.bar'));
const vhtml = vc.shadowRoot.innerHTML;
check('a configured tracker draws the ladder', vhtml.includes('id="vlad"'));
const NDASH = Number((remoteSrc.match(/PC_VOL_DASHES = (\d+)/) || [])[1]);
check('the ladder draws one rung per dash', NDASH > 0 &&
  (vhtml.match(/<i class=/g) || []).length === NDASH);
check('the lit rungs are the level, rounded to the dash',
  (vhtml.match(/<i class="on">/g) || []).length === Math.round(0.20 * NDASH));
check('the ladder reports its value to a screen reader',
  vhtml.includes('aria-valuenow="20"') && vhtml.includes('role="slider"'));

/* THE zero-versus-missing pin, at the surface the whole feature turns on. An
   input_number reads `unknown` until it is first written and parseFloat answers
   NaN; a level of 0 is a real reading. They must not draw the same picture. */
vhass.states['input_number.bar'] = { state:'unknown', attributes:{ min:0, max:100 } };
const vcU = mkVol();
const vhU = vcU.shadowRoot.innerHTML;
check('an unwritten tracker reads as nothing, not as zero', vcU._level(vcU._tv()) === null);
check('no reading draws a HOLLOW ladder', vhU.includes('class="vlad unset" id="vlad"'));
check('no reading claims no value to a screen reader', !vhU.includes('aria-valuenow'));
vhass.states['input_number.bar'] = { state:'0', attributes:{ min:0, max:100 } };
const vcZ = mkVol();
const vhZ = vcZ.shadowRoot.innerHTML;
check('a level of zero is a real reading, drawn solid',
  vhZ.includes('class="vlad" id="vlad"') &&
  vhZ.includes('aria-valuenow="0"') && !vhZ.includes('<i class="on">'));
check('zero and no-reading are different pictures',
  vhZ.includes('class="vlad" id="vlad"') && vhU.includes('class="vlad unset" id="vlad"'));
/* The hollow style has to EXIST, or the class is a no-op and both draw alike. */
check('the hollow ladder is actually styled, not just classed',
  /\.vlad\.unset i \{[^}]*border-top: 1px dashed/.test(remoteSrc));

/* Stepping writes the tracker AND still sends the command. Dropping either
   half gives a ladder that moves without the room, or a room without a ladder. */
vhass.states['input_number.bar'] = { state:'20', attributes:{ min:0, max:100 } };
const vcS = mkVol();
vhass._calls.length = 0;
vcS._step(1);
const sv = vhass._calls.find(c => c[0]==='input_number' && c[1]==='set_value');
check('a volume step writes the tracker', sv && sv[2].entity_id==='input_number.bar' && sv[2].value===21);
check('a volume step still reaches the player',
  vhass._calls.some(c => c[1]==='volume_up'));
/* Computing the next value from the LIVE state is how the climate panel's third
   tap kept recomputing the same number inside the echo window. */
vcS._step(1); vcS._step(1);
check('a burst accumulates rather than recomputing the same number',
  vcS._level(vcS._tv()) === 23);
/* ...but the helper is written on a THROTTLE, not once per press. */
check('a burst does not write the helper once per press',
  vhass._calls.filter(c => c[1]==='set_value').length === 1);
clearTimeout(vcS._volTail); vcS._volTail = null;
/* A helper value outside the helper's range is silently rejected and the
   tracker then never works again. */
vhass.states['input_number.bar'] = { state:'100', attributes:{ min:0, max:100 } };
const vcC = mkVol();
vhass._calls.length = 0;
vcC._step(1);
check('the tracker is clamped to the helper range, never written past it',
  !vhass._calls.some(c => c[1]==='set_value'));
/* Muted keeps the level — you want to know what you are coming back to. */
vhass.states['input_number.bar'] = { state:'50', attributes:{ min:0, max:100 } };
vhass.states['media_player.lr'] = { state:'on', attributes:{ is_volume_muted:true } };
const vcM = mkVol();
const vhM = vcM.shadowRoot.innerHTML;
check('mute silences the ladder without zeroing it',
  vhM.includes('class="vlad mut"') &&
  (vhM.match(/<i class="on">/g) || []).length === Math.round(0.50 * NDASH));

/* A method can be complete and never called. */
check('the re-anchor gesture is bound, not merely defined',
  /_bindVolSet\(el\) \{/.test(remoteSrc) && /if \(vl\) this\._bindVolSet\(vl\)/.test(remoteSrc));
/* Without a repair route the first drift is permanent, since nothing measures
   the soundbar and no state will ever correct the count. */
check('the ladder can be re-anchored by hand',
  /HOLD = 380/.test(remoteSrc) && /this\._setLevel\(tv, v\)/.test(remoteSrc));
/* Re-rendering mid-gesture detaches the node under the finger: the handler
   keeps its stale el, getBoundingClientRect reads zero, every later move is
   discarded. Six surfaces now. */
check('the ladder paints in place and gates the repaint while dragging',
  /_paintLadder\(\) \{/.test(remoteSrc) && /this\._paintLadder\(\);/.test(remoteSrc) &&
  /live = true;\s*\n\s*this\._dragging = true;/.test(remoteSrc));

/* ---- the bedroom ladder: a real reading (v1.84.0) ------------------------
 *
 * The bedroom set has no soundbar in front of it, so its player publishes a
 * real, moving volume_level and honours volume_set — verified live on
 * 2026-09-19, stepping 0.11 down to 0.03 one key at a time and answering a set
 * in both directions. `volume_player` is the explicit statement of that, and
 * these assertions are about the two things it must not become: a reading
 * derived from any player that happens to publish the attribute, and a capped
 * ladder that quietly caps the control with it. */
const phass = { states: {
  'remote.br': { state:'on', attributes:{} },
  'sensor.br_app': { state:'Twitch', attributes:{} },
  'media_player.br': { state:'on', attributes:{ volume_level:0.03, is_volume_muted:false } },
}, _calls: [], callService(d,sv,data){ this._calls.push([d,sv,data]); } };
const mkPlay = (extra) => {
  const c = new RC();
  c.setConfig({ tvs:[Object.assign({ name:'Bedroom', remote:'remote.br',
    media_player:'media_player.br', app_sensor:'sensor.br_app',
    volume_player:'media_player.br', volume_max:25 }, extra || {})], apps:[] });
  c.hass = phass;
  return c;
};
const pc1 = mkPlay();
const ph1 = pc1.shadowRoot.innerHTML;
check('a real player reading draws the ladder with no tracker at all',
  ph1.includes('id="vlad"') && !pc1._config.tvs[0].volume_track);
check('the level is the player\'s own volume, on the device scale',
  pc1._level(pc1._tv()) === 3);
/* The cap is what the RUNGS span. On the device's true scale the bedroom's
   whole usable band — 3 to 11 in a week of history — sits inside the first
   rung, and "quiet" would draw exactly what "silent" draws. */
check('the rungs span the configured cap, not the device scale',
  pc1._volRange(pc1._tv()).max === 25);
check('a quiet set lights a rung rather than reading as silent',
  (ph1.match(/<i class="on">/g) || []).length === 1);
check('the exact reading is drawn beside the rungs',
  ph1.includes('id="vnum"') && />3<\/b>/.test(ph1));
/* ...and the dead-reckoned ladder gets no numeral: a number claims a precision
   a count of the card's own presses has not earned. */
check('a dead-reckoned ladder carries no numeral', !vhtml.includes('id="vnum"'));

/* The zero-versus-missing pin at the new source. A player that is off or
   unreachable publishes no volume_level at all; one at zero publishes 0. */
phass.states['media_player.br'] = { state:'on', attributes:{ is_volume_muted:false } };
const pcN = mkPlay();
const phN = pcN.shadowRoot.innerHTML;
check('a player with no volume_level reads as nothing, not as zero',
  pcN._level(pcN._tv()) === null);
check('no player reading draws a HOLLOW ladder',
  phN.includes('class="vlad unset" id="vlad"') && !phN.includes('aria-valuenow'));
check('the numeral says nothing rather than zero when there is no reading',
  /id="vnum">&mdash;</.test(phN));
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:0, is_volume_muted:false } };
const pcZ = mkPlay();
const phZ = pcZ.shadowRoot.innerHTML;
check('a player at zero is a real reading, drawn solid',
  pcZ._level(pcZ._tv()) === 0 && phZ.includes('class="vlad" id="vlad"') &&
  phZ.includes('aria-valuenow="0"') && !phZ.includes('<i class="on">'));

/* The write goes to the SET, not to a helper. */
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:0.03, is_volume_muted:false } };
const pcS = mkPlay();
phass._calls.length = 0;
pcS._step(1);
const psv = phass._calls.find(c => c[1]==='volume_set');
check('a step on a real ladder sets the player, never an input_number',
  psv && psv[0]==='media_player' && psv[2].entity_id==='media_player.br' &&
  Math.round(psv[2].volume_level * 100) === 4 &&
  !phass._calls.some(c => c[1]==='set_value'));
check('a step still sends the key the television steps by itself',
  phass._calls.some(c => c[1]==='volume_up'));
check('the ladder shows the step before HA echoes it',
  pcS._level(pcS._tv()) === 4 &&
  phass.states['media_player.br'].attributes.volume_level === 0.03);
clearTimeout(pcS._volTail); pcS._volTail = null;

/* THE trap this cap could have introduced: a drawing decision becoming a limit
   on the control. The bedroom set goes to 100 whatever the rungs span. */
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:0.25, is_volume_muted:false } };
const pcU = mkPlay();
phass._calls.length = 0;
pcU._step(1);
const puv = phass._calls.find(c => c[1]==='volume_set');
check('the cap draws the ladder without capping the volume',
  puv && Math.round(puv[2].volume_level * 100) === 26);
clearTimeout(pcU._volTail); pcU._volTail = null;
/* And a level above the cap widens the span to itself rather than pinning the
   ladder full — a full ladder says nothing about where you are, and a drag on
   one would pull the room down to the cap on a gesture meant to nudge. */
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:0.40, is_volume_muted:false } };
const pcW = mkPlay();
check('a level above the cap widens the span instead of pinning full',
  pcW._volRange(pcW._tv()).max === 40 && pcW._volLit(pcW._tv()) === NDASH);
/* The device scale is still the ceiling. */
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:1, is_volume_muted:false } };
const pcT = mkPlay();
phass._calls.length = 0;
pcT._step(1);
check('a set already at full is not written past its own scale',
  !phass._calls.some(c => c[1]==='volume_set'));

/* The drag lands on the television itself. */
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:0.03, is_volume_muted:false } };
const pcD = mkPlay();
phass._calls.length = 0;
pcD._setLevel(pcD._tv(), 11);
const pdv = phass._calls.find(c => c[1]==='volume_set');
check('a hand-set level is sent to the player as a volume',
  pdv && Math.round(pdv[2].volume_level * 100) === 11);
clearTimeout(pcD._volTail); pcD._volTail = null;

/* PcBaseCard's signature is built from STATES, and a real volume lives in an
   ATTRIBUTE: without the hook the bedroom's own remote would move the volume
   and this card would go on drawing the old level until something unrelated
   changed state — which is the same staleness the mute icon had. */
const pcR = mkPlay();
const before = pcR.shadowRoot.innerHTML;
phass.states['media_player.br'] = { state:'on', attributes:{ volume_level:0.18, is_volume_muted:false } };
pcR.hass = phass;
check('a volume moved elsewhere repaints the card',
  pcR.shadowRoot.innerHTML !== before && pcR._level(pcR._tv()) === 18);
check('the signature hook is a no-op for every card that does not draw one',
  new (defined['purdy-people-card'])()._sigExtra({ states:{} }) === '');

/* ---- the runaway repeat (2026-09-08) --------------------------------------
 *
 * Five taps of + and the volume climbed 61 to 88 on its own at seven steps a
 * second, unstoppable until the app was closed — recorder, 20:58:40 to
 * 20:58:53, the last five seconds of it a jitter between 87 and 88 where a
 * runaway + and a runaway - fought each other.
 *
 * The mechanism is this codebase's oldest one at a new surface: a volume step
 * writes the ladder helper, the helper is watched, so the card repaints and
 * REPLACES the button under the thumb. The release then lands on a new node,
 * the old node's closure never hears it, and its 420ms timer arms an interval
 * that nothing holds a reference to. The timers moved onto the card, the
 * release verbs onto the window, and a held key now defers the repaint. */
const mkBtn = () => ({
  _l: {},
  addEventListener(t, f){ (this._l[t] = this._l[t] || []).push(f); },
  fire(t, ev){ (this._l[t] || []).slice().forEach((f) => f(ev || { preventDefault(){} })); },
  classList: { add(){}, remove(){}, toggle(){} },
});
const RPT_DELAY = Number((remoteSrc.match(/PC_RPT_DELAY = (\d+)/) || [])[1]);
const RPT_EVERY = Number((remoteSrc.match(/PC_RPT_EVERY = (\d+)/) || [])[1]);
check('the repeat timings are readable', RPT_DELAY > 0 && RPT_EVERY > 0);

vhass.states['input_number.bar'] = { state:'20', attributes:{ min:0, max:100 } };
const vcR = mkVol();
let rticks = 0;
const rbtn = mkBtn();
vcR._bindRepeat(rbtn, () => { rticks++; }, 'light');
rbtn.fire('pointerdown');
check('a tap still fires once on the leading edge', rticks === 1);
check('a held key defers the repaint that would detach it', vcR._dragging === true);
check('the repeat handle lives on the card, not in the closure', !!vcR._rpt);
/* The repaint that used to replace the button mid-press. */
vcR._render();
check('the repaint waits rather than detaching the button', vcR._pending === true);
/* The finger lifts — over a different node than the one it pressed. */
window.fire('pointerup');
check('a release anywhere ends the repeat',
  vcR._rpt === null && vcR._dragging === false);
await new Promise((r) => setTimeout(r, RPT_DELAY + RPT_EVERY * 3));
check('a released key never repeats, however its node was replaced',
  rticks === 1);

/* Held for real: it must still repeat, or the fix has removed the feature. */
const vcH = mkVol();
let hticks = 0;
const hbtn = mkBtn();
vcH._bindRepeat(hbtn, () => { hticks++; }, 'light');
hbtn.fire('pointerdown');
await new Promise((r) => setTimeout(r, RPT_DELAY + RPT_EVERY * 3));
check('a genuine hold still repeats', hticks >= 3);
window.fire('pointerup');
const held = hticks;
await new Promise((r) => setTimeout(r, RPT_EVERY * 3));
check('and stops when it is let go', hticks === held);

/* A detached card must not go on stepping the volume with the sheet shut. */
const vcD = mkVol();
let dticks = 0;
const dbtn = mkBtn();
vcD._bindRepeat(dbtn, () => { dticks++; }, 'light');
dbtn.fire('pointerdown');
vcD.disconnectedCallback();
check('a disconnect stops the repeat', vcD._rpt === null && vcD._dragging === false);
await new Promise((r) => setTimeout(r, RPT_DELAY + RPT_EVERY * 3));
check('and nothing ticks after the card is detached', dticks === 1);

/* The floor under the other three: no hold is nine seconds long, and the
   failure mode this closes is "for ever". */
check('the repeat carries a dead man rather than trusting the release',
  /PC_RPT_MAX = \d+/.test(remoteSrc) &&
  /Date\.now\(\) - r\.t0 > PC_RPT_MAX/.test(remoteSrc));
check('the release is bound to the window, not only to the node',
  /window\.addEventListener\(k, this\._onRelease, true\)/.test(remoteSrc) &&
  /_bindRepeat\(el, fn, type\) \{\s*\n\s*this\._armRelease\(\);/.test(remoteSrc));
/* A palm landing while the other thumb swipes the pad is not a release. */
check('a touchend with fingers still down does not end the gesture',
  /ev\.touches && ev\.touches\.length\) return/.test(remoteSrc));
check('the ladder hold is registered with the same guard',
  /\(this\._release = this\._release \|\| \[\]\)\.push\(stop\)/.test(remoteSrc) &&
  /this\._release = \[\];/.test(remoteSrc));

/* The now-playing tile takes the running app's colour. A TINT, not a fill:
   five of the nine marks are coloured glyphs on transparent and a solid brand
   ground would swallow the mark it exists to show. */
check('the now-playing tile carries the running app\'s colour',
  vhtml.includes('#9146FF') || /PC_BRAND_TINT/.test(remoteSrc));
check('every brand with a mark has a tint, or the tile flickers neutral', (() => {
  const marks = Object.keys(JSON.parse('{}')) ;
  const bt = remoteSrc.slice(remoteSrc.indexOf('const PC_BRAND_TINT'), remoteSrc.indexOf('/* Hold-to-repeat'));
  const brands = (remoteSrc.slice(remoteSrc.indexOf('const PC_BRANDS'), remoteSrc.indexOf('const PC_BRAND_TINT'))
    .match(/^  ([a-z0-9]+):/gm) || []).map(x => x.trim().replace(':',''));
  return brands.length >= 9 && brands.every(b => bt.includes(b + ':'));
})());
/* An unrecognised app gets no tint at all — a colour meaning "some app" means
   nothing, and the grid stays neutral so the one tile that matters stands out. */
check('an unknown app is left untinted rather than given a default colour',
  /\(brand && PC_BRAND_TINT\[brand\]\) \|\| null/.test(remoteSrc));
check('the app grid itself is not tinted',
  !/\.app \{[^}]*PC_BRAND_TINT/.test(remoteSrc));

/* ---- the app strip (v1.81.0) --------------------------------------------
 * Two 58px rows the trackpad then had to give back through _fitPad. */
check('the app strip is one scrolling row, not a wrapping grid',
  /\.apps \{[^}]*overflow-x: auto/.test(remoteSrc) &&
  !/\.apps \{[^}]*grid-template-columns/.test(remoteSrc));
/* pan-x is NOT equivalent to the default on an overflow-x strip: it makes the
   browser's axis commitment stickier and a diagonal swipe kills the scroll. */
check('the app strip takes no touch-action of its own',
  !/\.apps \{[^}]*touch-action/.test(remoteSrc));
check('the app strip contains its overscroll',
  /\.apps \{[^}]*overscroll-behavior-x: contain/.test(remoteSrc));
/* A truncated label is a MISSING label — the tile grows to its name. */
check('an app tile sizes to its label rather than to a column', (() => {
  const b = remoteSrc.slice(remoteSrc.indexOf('.app {'), remoteSrc.indexOf('.app:active'));
  return /min-width: 56px/.test(b) && /flex: 0 0 auto/.test(b);
})());
/* The mockup's count. Five tiles and the edge of a sixth is what says the row
   scrolls; four and a sliver reads as a grid that ran out of room. */
check('the strip is sized for five tiles and a peek', (() => {
  const b = remoteSrc.slice(remoteSrc.indexOf('.app {'), remoteSrc.indexOf('.app:active'));
  const w = Number((b.match(/min-width: (\d+)px/) || [])[1]);
  const pad = Number((b.match(/padding: 0 (\d+)px/) || [])[1]);
  const gap = Number((remoteSrc.slice(remoteSrc.indexOf('.apps {')).match(/gap: (\d+)px/) || [])[1]);
  /* 340px of strip inside the sheet. Five tiles plus their gaps must leave
     room for a sixth to show, and must not leave room for a sixth to FIT. */
  const five = 5 * w + 4 * gap;
  return w > 0 && gap > 0 && pad >= 0 && five < 340 && five + gap + w > 340;
})());
/* The label still sets the floor, and it is drawn at a step off the scale. */
check('the app label stays on the type scale rather than shrinking to fit', (() => {
  const b = remoteSrc.slice(remoteSrc.indexOf('.app {'), remoteSrc.indexOf('.app:active'));
  const fs = Number((b.match(/font-size: (\d+)px/) || [])[1]);
  return fs === 9;
})());
/* The trackpad is not a scroller and keeps its own gesture surface. */
check('the trackpad still claims its gesture outright', (() => {
  const b = remoteSrc.slice(remoteSrc.indexOf('.pad {'), remoteSrc.indexOf('.pad.live'));
  return /touch-action: none/.test(b);
})());
/* A one-row strip hides what a two-row grid showed; the live app is the thing
   most worth not hiding, but yanking it back on every repaint is worse. */
check('the strip reveals the live app, and only when it changes',
  /_revealApp\(\) \{/.test(remoteSrc) && /this\._revealApp\(\);/.test(remoteSrc) &&
  /if \(key === this\._shownApp\) return;/.test(remoteSrc));

/* Both Samsungs carry SELECT_SOURCE with a real source_list and the card had no
   route to it. It was first built as a cycle key labelled with the input it
   would switch TO, and the render pass killed that: Tizen publishes source_list
   and never publishes `source`, so the key read "TV" on a set already on TV and
   every press would have selected TV again. A picker selects directly and needs
   no current value at all. */
check('the input key is a picker, not a cycle through a value we may not have',
  rh.includes('id="src"') && rh.includes('<em>Input</em>'));
/* Input arrived as an ALTERNATIVE to Menu, so it deleted Menu on exactly the
   sets that have a source list — both Samsungs, which is every set here. A
   picker and a menu are two destinations, not two readings of one control. */
check('the input key did not take the menu key away with it',
  rh.includes('id="menu"') && rh.includes('id="src"'));

/* ---- the panel mode -------------------------------------------------
 * Every set here is a Samsung panel with a Google TV box in front of it, and
 * `remote:` is the box. MENU went to the box, which ignored it: no error, no
 * log line, a key that did nothing. Brightness is a PANEL setting, so MENU
 * opens the panel's own menu and re-points the pad at it. */
check('a set with no panel remote draws no menu key at all',
  !/id="menu"/.test((() => { rc._touched = true; rc._sel = 1; rc._render();
    const h = rc.shadowRoot.innerHTML; rc._sel = 0; rc._touched = false;
    rc._render(); return h; })()));
check('the menu key is not a dead key: it is drawn only where a panel exists',
  /!t\.panel \? "" :/.test(remoteSrc));

rhass._calls.length = 0;
rc._togglePanel();
const panelOpen = rhass._calls.find(c => c[0] === 'remote' && c[1] === 'send_command');
check('menu opens the PANEL menu, on the panel remote',
  panelOpen && panelOpen[2].entity_id === 'remote.lr_panel' &&
  panelOpen[2].command === 'KEY_MENU');
check('the mode is held as the panel entity, not a boolean',
  rc._panel === 'remote.lr_panel');

const rhPanel = rc.shadowRoot.innerHTML;
check('the menu key shows the mode is on', /id="menu" class="hot"/.test(rhPanel));
/* A mode with no visible state is a mode you will be stuck in. */
check('the hint says what the pad is driving', rhPanel.includes('own menu'));

rhass._calls.length = 0;
rc._send('DPAD_DOWN');
rc._send('BACK');
const moves = rhass._calls.filter(c => c[1] === 'send_command');
check('the pad drives the panel while the mode is on',
  moves.length === 2 &&
  moves[0][2].entity_id === 'remote.lr_panel' && moves[0][2].command === 'KEY_DOWN' &&
  moves[1][2].entity_id === 'remote.lr_panel' && moves[1][2].command === 'KEY_RETURN');

/* The mode is entered to reach the picture settings. Silently re-pointing what
   is about PLAYBACK would be it reaching past what it was entered for, and
   HOME is the escape hatch — a hatch the mode could capture is not a hatch. */
rhass._calls.length = 0;
rc._send('MEDIA_PLAY_PAUSE');
rc._send('HOME');
const kept = rhass._calls.filter(c => c[1] === 'send_command');
check('play and home stay on the box even inside the mode',
  kept.length === 2 && kept.every(c => c[2].entity_id === 'remote.lr') &&
  kept[0][2].command === 'MEDIA_PLAY_PAUSE' && kept[1][2].command === 'HOME');

rhass._calls.length = 0;
rc._togglePanel();
const panelShut = rhass._calls.find(c => c[1] === 'send_command');
check('menu again leaves the panel menu', panelShut && panelShut[2].command === 'KEY_EXIT');
check('leaving the mode hands the pad back to the box', rc._panel === null);
rhass._calls.length = 0;
rc._send('DPAD_DOWN');
check('the pad drives the box again once the mode is off',
  rhass._calls[0][2].entity_id === 'remote.lr' &&
  rhass._calls[0][2].command === 'DPAD_DOWN');

/* Held as the panel's entity so selecting the other television drops the mode
   by simply not matching. A boolean would have survived the switch and pointed
   the pad at a panel in another room. */
rc._togglePanel();
rc._touched = true; rc._sel = 1;
check('the mode does not follow you to another television',
  rc._inPanel(rc._tv()) === false);
rc._sel = 0; rc._touched = false; rc._panel = null; rc._render();
check('the panel remote is watched, or the hot key waits on the 30s clock',
  rc._watched.includes('remote.lr_panel'));
check('the now-line says which input is live when the set publishes one',
  rh.includes('Living Room · TV'));
rc._srcOpen = true; rc._render();
const rhSrc = rc.shadowRoot.innerHTML;
check('the picker offers every input directly',
  rhSrc.includes('data-src="TV"') && rhSrc.includes('data-src="HDMI"'));
check('the picker marks the live input when there is one',
  /data-src="TV" class="sel"/.test(rhSrc));
check('the picker takes the hint line rather than pushing the keys down',
  !rhSrc.includes('swipe to move'));
rhass._calls.length = 0;
rc._selectSource('HDMI');
const srcCall = rhass._calls.find(c => c[1]==='select_source');
check('choosing an input selects exactly that one', srcCall && srcCall[2].source === 'HDMI');
check('source is optimistic too', rc._source(rc._tv()) === 'HDMI');
check('choosing an input closes the picker', rc._srcOpen === false);
/* A set that publishes a list but no current source is the live case here, and
   the picker has to survive it with no placeholder and no wrong claim. */
rhass.states['media_player.lr'].attributes.source = undefined;
rc._opt = {}; rc._render();
const rhNoSrc = rc.shadowRoot.innerHTML;
check('an unpublished source names no input on the now-line',
  !rhNoSrc.includes('Living Room · ') && rhNoSrc.includes('id="src"'));
rhass.states['media_player.lr'].attributes.source = 'TV';
rc._opt = {};
const rcOne = new RC();
rcOne.setConfig({ tvs:[{ name:'One', remote:'remote.lr', media_player:'media_player.br' }], apps:[] });
rcOne.hass = rhass;
check('a set with a single input offers no input key',
  !rcOne.shadowRoot.innerHTML.includes('id="src"'));

rc._power();
const pw = rhass._calls.find(c => c[0]==='media_player' && (c[1]==='turn_off'||c[1]==='turn_on'));
check('power prefers the media player over the remote', !!pw);
check('on-state reads from the media player', rc._isOn({media_player:'media_player.lr', remote:'remote.br'}) === true);
check('off media player reads as off', rc._isOn({media_player:'media_player.br', remote:'remote.lr'}) === false);

/* A panel with no TURN_ON bit (the Samsungs read 24381) wakes over CEC when its
   box comes on, so an off one is switched on through the box's remote — HA
   answers media_player.turn_on with "does not support action". */
{
  const ph = { states: {
      'media_player.pnl': { state: 'off', attributes: { supported_features: 24381 } },
      'media_player.wol': { state: 'off', attributes: { supported_features: 24381 | 128 } },
      'remote.box': { state: 'off', attributes: {} } },
    _calls: [], callService(d, s, data) { this._calls.push([d, s, data]); } };
  const pc = new RC();
  pc.setConfig({ tvs: [{ name: 'P', remote: 'remote.box', media_player: 'media_player.pnl' },
                       { name: 'W', remote: 'remote.box', media_player: 'media_player.wol' }], apps: [] });
  pc.hass = ph; pc._touched = true; pc._sel = 0;
  ph._calls.length = 0; pc._power();
  check('an off panel with no TURN_ON is woken through the box remote', () =>
    ph._calls.length === 1 && ph._calls[0][0] === 'remote' && ph._calls[0][1] === 'turn_on' && ph._calls[0][2].entity_id === 'remote.box');
  ph.states['media_player.pnl'].state = 'on'; ph._calls.length = 0; pc._power();
  check('an on panel with no TURN_ON is still switched off at the panel', () =>
    ph._calls.length === 1 && ph._calls[0][0] === 'media_player' && ph._calls[0][1] === 'turn_off');
  pc._sel = 1; ph._calls.length = 0; pc._power();
  check('a panel that publishes TURN_ON is turned on directly', () =>
    ph._calls.length === 1 && ph._calls[0][0] === 'media_player' && ph._calls[0][1] === 'turn_on');
}

/* An off television used to be a sentence and nothing else. One call powers the
   set on AND opens the app, so the grid is the right thing to draw on a cold
   set — replacing a surface orphans whatever was only reachable through it, and
   this one orphaned every app on the television that was not already on. */
rc._touched = true; rc._sel = 1; rc._render();
const rh2 = rc.shadowRoot.innerHTML;
check('an off TV puts the pad and the transport away',
  />Off</.test(rh2) && !rh2.includes('id="pad"') && !rh2.includes('MEDIA_PLAY_PAUSE'));
/* v1.135.0: the off-note restated the label above the apps, and the set's
   name under "Off" restated the selector above it. */
check('an off TV still offers every app, and says once what tapping one does',
  rh2.includes('data-app="com.netflix.ninja"') && rh2.includes('Turn on and open') &&
  !rh2.includes('turn it on and open it') && !rh2.includes('class="off-note"'));

/* Every control answers a thumb. A key with no click is why a glass remote
   feels dead — the buzz is what lets you keep your eyes on the television. */
check('the remote is haptic throughout', (() => {
  const n = (remoteSrc.match(/pcHaptic\(/g) || []).length;
  return n >= 10;
})());


// ---- devices card ----
check('purdy-devices-card defined', names.includes('purdy-devices-card'));
const DC = defined['purdy-devices-card'];
const dhass = { states: {
  'sensor.up': { state:'10d 2h', attributes:{} },
  'sensor.cpu': { state:'9.0', attributes:{ unit_of_measurement:'%' } },
  'binary_sensor.parity': { state:'off', attributes:{} },
  'binary_sensor.flash': { state:'on', attributes:{} },
  'sensor.array': { state:'85.6', attributes:{ unit_of_measurement:'%' } },
  'switch.a': { state:'on', attributes:{} },
  'switch.b': { state:'off', attributes:{} },
}, _calls: [], callService(d,sv,data){ this._calls.push([d,sv,data]); } };

const dc = new DC();
dc.setConfig({ title:'HomeNAS', subtitle_entity:'sensor.up',
  faults:[{entity:'binary_sensor.parity',state:'off'},{entity:'binary_sensor.flash',state:'off'}],
  groups:[
    { name:'Stats', chips:['sensor.cpu','sensor.array'],
      faults:[{entity:'binary_sensor.parity',state:'off'}],
      body:{ bar:{entity:'sensor.array',label:'Array',warn_above:80},
             stats:[{label:'CPU',entity:'sensor.cpu'},{label:'Parity',entity:'binary_sensor.parity',bad_when:['off']}] } },
    { name:'Docker', chips:[], body:{ switch_groups:[{name:'Media',items:[
        {entity:'switch.a',name:'Jellyfin',url:'http://x'},{entity:'switch.b',name:'MeTube'}]}] } },
    { divider:'Robots' },
    { name:'Floor', chips:[], body:{ buttons:[{name:'Start'}] } },
  ]});
dc.hass = dhass;
const dh = dc.shadowRoot.innerHTML;
check('devices counts only real faults', dh.includes('1 fault'));
check('devices renders summary chips on the closed row', dh.includes('9.0 % · 85.6 %'));
check('devices auto-opens a faulted group', dh.includes('data-body="0"'));
check('devices keeps clean groups closed', !dh.includes('data-body="1"'));
check('devices renders the divider', dh.includes('Robots'));
check('devices bar warns above threshold', dh.includes('var(--pc-warn)'));
// expanding Docker reveals the container grid
dc._open[1] = true; dc._render();
const dh2 = dc.shadowRoot.innerHTML;
check('devices marks running containers', dh2.includes('dock run') && dh2.includes('dock off'));
check('devices shows a link only for running containers', (dh2.match(/data-url/g)||[]).length === 1);
check('devices toggles a container on tap', dh2.includes('data-toggle="switch.a"'));

// ---- hypnogram anchoring ----
const sp = new SPC();
sp.setConfig({ sleep_state:'sensor.s', hypnogram:{ start_entity:'input_datetime.bed', max_hours:14 } });
check('hypnogram watches the bedtime anchor', sp._watched.includes('input_datetime.bed'));


// ---- v1.6.0: url action, fault detail, sparkline ----
let opened = null;
globalThis.window.open = (u) => { opened = u; };

const dc2 = new DC();
dc2.setConfig({ title:'NAS',
  groups:[{ name:'Stats',
    faults:[{entity:'binary_sensor.parity', state:'on', label:'Parity', detail:'Check failed'}],
    sparkline:{ entity:'sensor.array', hours:24, warn_above:80 },
    body:{ buttons:[{name:'Dashboard', tap_action:{action:'url', url_path:'http://nas/Dashboard'}}] } }]});
dc2._hass = dhass;
dc2._spark = { 'sensor.array': [70, 75, 82, 86] };
dc2._sparkAt = Date.now();
dc2._render();
const d3 = dc2.shadowRoot.innerHTML;
check('sparkline renders on the collapsed row', d3.includes('<svg class="spark"'));
check('sparkline warns when the latest value is high', d3.includes('var(--pc-warn)'));

// device_class problem: on = fault, off = healthy
check('problem sensor off is NOT a fault', dc2._faultCount([{entity:'binary_sensor.parity', state:'on'}]) === 0);
dhass.states['binary_sensor.parity'] = { state:'on', attributes:{ friendly_name:'Parity' } };
check('problem sensor on IS a fault', dc2._faultCount([{entity:'binary_sensor.parity', state:'on'}]) === 1);

dc2._open[0] = true; dc2._render();
const d4 = dc2.shadowRoot.innerHTML;
check('faulted group lists each fault by name', d4.includes('Parity') && d4.includes('Check failed'));
check('fault rows open more-info', d4.includes('data-info="binary_sensor.parity"'));

check('url action branch exists in pcAction', /a\.action === "url"/.test(src));
check('url action opens a new tab', /window\.open\(a\.url_path/.test(src));


// meter on the collapsed row + stat value mapping
const dc3 = new DC();
dc3.setConfig({ title:'X', groups:[{ name:'Litter',
  meter:{ entity:'sensor.array', warn_above:75 },
  body:{ stats:[{label:'Parity', entity:'binary_sensor.parity', map:{off:'OK', on:'Problem'}, bad_when:['on'], good_when:['off']}] } }]});
dhass.states['binary_sensor.parity'] = { state:'off', attributes:{} };
dc3._hass = dhass; dc3._render();
const m1 = dc3.shadowRoot.innerHTML;
check('meter renders a full-width bar on the collapsed row', m1.includes('class="mwrap"') && m1.includes('class="bar"'));
check('meter warns above threshold', m1.includes('var(--pc-warn)'));
dc3._open[0] = true; dc3._render();
const m2 = dc3.shadowRoot.innerHTML;
check('meter is hidden once the group is open', !m2.includes('class="mwrap"'));
check('problem sensor off maps to OK', m2.includes('>OK<'));
check('problem sensor off is coloured good', m2.includes('goodv'));


// group-rule entities are folded into the watch list (regression: the set-hass
// override was lost in the v1.2.0 rewrite, so a low battery alone never rendered)
const ag = new A();
ag.setConfig({ rules:[{ match:'battery_plus_low$', state:'on', title:'low batteries' }] });
ag.hass = hass;
check('group rule watches its matching entities', ag._watched.includes('binary_sensor.a_battery_plus_low'));
check('group rule memoises the registry scan', !!ag._mCache && Array.isArray(ag._mCache['battery_plus_low$']));
const firstScan = ag._mCache['battery_plus_low$'];
ag.hass = hass;
check('memoised scan is reused, not rebuilt', ag._mCache['battery_plus_low$'] === firstScan);

// every card offers a stub config for the picker
for (const n of names) {
  const C = defined[n];
  if (!C.getStubConfig) { check(n + ' has getStubConfig', false); continue; }
  const stub = C.getStubConfig(hass);
  let ok = true;
  try { const inst = new C(); inst.setConfig(stub); } catch (e) { ok = false; }
  check(n + ' stub config is valid', ok);
}


// the greeting should follow whoever is signed in
const hassAlex = { ...hass, user:{ name:'Alex Example', id:'u1' } };
const hassTay   = { ...hass, user:{ name:'Sam', id:'u2' } };

const hA = new H(); hA.setConfig({ weather:'weather.home' }); hA.hass = hassAlex;
check('greeting uses the signed-in user first name', /Good (morning|afternoon|evening), Alex</.test(hA.shadowRoot.innerHTML));
hA.disconnectedCallback();

const hB = new H(); hB.setConfig({ weather:'weather.home' }); hB.hass = hassTay;
check('a different user gets their own name', /Good (morning|afternoon|evening), Sam</.test(hB.shadowRoot.innerHTML));
hB.disconnectedCallback();

const hC = new H(); hC.setConfig({ name:'Alex', weather:'weather.home' }); hC.hass = hassTay;
check('an explicit name overrides the viewer', hC.shadowRoot.innerHTML.includes(', Alex'));
hC.disconnectedCallback();

const hD = new H(); hD.setConfig({ name:'', weather:'weather.home' }); hD.hass = hassTay;
check('empty name means no name at all', !hD.shadowRoot.innerHTML.includes(','.concat(' Sam')));
hD.disconnectedCallback();

const hE = new H(); hE.setConfig({ weather:'weather.home' }); hE.hass = hass;
check('missing hass.user degrades to no name', !/, undefined/.test(hE.shadowRoot.innerHTML));
hE.disconnectedCallback();


// photos: real entity_picture, with sane fallbacks
hass.states['person.pic'] = { state:'home', attributes:{ friendly_name:'Sam', entity_picture:'/api/image/serve/abc/512x512' } };
hass.states['person.nopic'] = { state:'home', attributes:{ friendly_name:'Sam' } };
const pp = new P();
pp.setConfig({ people:[{ entity:'person.pic' }, { entity:'person.nopic' }] });
pp.hass = hass;
const ph = pp.shadowRoot.innerHTML;
check('people card shows the entity photo', ph.includes('src="/api/image/serve/abc/512x512"'));
check('people card falls back to an initial', ph.includes('>S</div>'));
check('people card carries the cool wash', ph.includes('class="p tint'));

// the cool wash is a shared token, not a per-card literal
check('tint is a shared token', /--pc-tint:/.test(src));
check('tint applied via the token', /linear-gradient\(180deg, var\(--pc-tint\)/.test(src));


// the header range must come from the bedtime helpers, not the history window
const sr = new SPC();
sr.setConfig({ sleep_state:'sensor.s', person:'person.baby',
  session:{ start:'input_datetime.bed', end:'input_datetime.wake' } });
const srHass = { states:{
  'sensor.s': { state:'unavailable', attributes:{} },
  'input_datetime.bed': { state:'2026-08-04 19:21:09', attributes:{} },
  'input_datetime.wake': { state:'2026-08-05 07:18:53', attributes:{} },
} };
sr._hass = srHass;
const range = sr._sessionRange();
check('session range reads the bedtime helper', new Date(range.t0).getHours() === 19);
check('session range reads the wake helper', new Date(range.t1).getHours() === 7);
check('session helpers are watched', sr._watched.includes('input_datetime.bed') && sr._watched.includes('input_datetime.wake'));

const sr2 = new SPC();
sr2.setConfig({ sleep_state:'sensor.s' });
sr2._hass = srHass;
check('no session config degrades to the derived span', sr2._sessionRange() === null);

// ---- music card ----
check('purdy-music-card defined', names.includes('purdy-music-card'));
const M = defined['purdy-music-card'];

let mThrew = false;
try { new M().setConfig({}); } catch (e) { mThrew = true; }
check('music setConfig requires players', mThrew);

const mp = (over) => ({ state:'idle', attributes:{ friendly_name:'Room', ...over } });
const mHass = { states:{
  'media_player.kitchen': mp({ friendly_name:'Kitchen Speaker' }),
  'media_player.living':  mp({ friendly_name:'Living Room' }),
  'media_player.bedroom': mp({ friendly_name:'Bedroom Speaker' }),
} };
const players = [
  { entity:'media_player.kitchen' }, { entity:'media_player.living' },
  { entity:'media_player.bedroom' },
];

// compact mode is a headline for something happening — silence means no card
const mc = new M();
mc.setConfig({ compact:true, navigate:'#music', players });
mc.hass = mHass;
check('music compact hides when nothing plays', mc.shadowRoot.innerHTML==='' && mc.style.display==='none');
check('music compact getCardSize = 2', mc.getCardSize()===2);

// an MA player also proxies its source device: a Cast playing Peacock is not music
mHass.states['media_player.living'] = mp({
  friendly_name:'Living Room', state:'playing', app_id:'peacock_tv', media_title:'Episode 14',
});
mHass.states['media_player.living'].state = 'playing';
mc.hass = mHass;
check('music ignores a TV app on an MA player', mc.style.display==='none');

mHass.states['media_player.kitchen'] = {
  state:'playing',
  attributes:{ friendly_name:'Kitchen Speaker', app_id:'music_assistant',
    media_title:'Dance Mode', media_artist:'Bluey', volume_level:0.2,
    entity_picture:'http://ma/img.jpg' },
};
mc.hass = mHass;
const mch = mc.shadowRoot.innerHTML;
check('music compact renders once a room plays', mc.style.display==='block' && mch.includes('Dance Mode'));
check('music compact names the room alongside the artist', mch.includes('Bluey · Kitchen Speaker'));
check('music compact shows pause while playing', mch.includes('mdi:pause'));
check('music compact uses the queue artwork', mch.includes('src="http://ma/img.jpg"'));
check('music compact has no room picker', !mch.includes('data-room'));

// full mode: same headline, plus rooms and presets
const mf = new M();
mf.setConfig({ players, presets:[
  { name:'Liked Songs', uri:'library://playlist/7', icon:'mdi:heart' },
  { name:'Sleep lofi', uri:'library://playlist/17' },
] });
mf.hass = mHass;
const mfh = mf.shadowRoot.innerHTML;
check('music full getCardSize = 10', mf.getCardSize()===10);
check('music full lists every room', ['kitchen','living','bedroom'].every(r => mfh.includes(`data-room="media_player.${r}"`)));
check('music full marks the playing room live', /data-room="media_player.kitchen"[^>]*>\s*<span class="live">/.test(mfh));
check('music full renders presets', mfh.includes('Liked Songs') && mfh.includes('Sleep lofi'));
check('music full falls back to a playlist icon', mfh.includes('mdi:playlist-music'));
check('music full renders the volume slider at 20%', mfh.includes('value="20"') && mfh.includes('>20%<'));

// playing beats paused; an explicit pick beats both
mHass.states['media_player.bedroom'] = {
  state:'paused', attributes:{ friendly_name:'Bedroom Speaker', app_id:'music_assistant', media_title:'Other' },
};
const ma = new M(); ma.setConfig({ players }); ma._hass = mHass;
check('music prefers the playing room', ma._active().entity==='media_player.kitchen');
ma._sel = 'media_player.bedroom';
check('music honours an explicit room pick', ma._active().entity==='media_player.bedroom');
ma._sel = 'media_player.gone';
check('music ignores a pick that is not a real player', ma._active().entity==='media_player.kitchen');

// a paused room still counts as live, so the compact card does not vanish mid-track
mHass.states['media_player.kitchen'].state = 'paused';
mc._last = null; mc.hass = mHass;
check('music compact stays up while paused', mc.style.display==='block');
check('music compact shows play while paused', mc.shadowRoot.innerHTML.includes('mdi:play'));

// re-render must follow the track, not just the state string
const mt = new M(); mt.setConfig({ compact:true, players });
mt.hass = mHass;
const sig1 = mt._last;
mHass.states['media_player.kitchen'].attributes.media_title = 'Next Track';
mt.hass = mHass;
check('music re-renders on a track change', mt._last!==sig1 && mt.shadowRoot.innerHTML.includes('Next Track'));

// ---- music card: artwork, room toggle, search, recently listened ----

// MA publishes entity_picture as http://<host>:8095/... which HTTPS pages block
// as mixed content and which is unreachable off the LAN. entity_picture_local
// is HA's same-origin proxy and must win.
const mimg = new M(); mimg.setConfig({ compact:true, players });
const artHass = { states:{ 'media_player.kitchen': { state:'playing', attributes:{
  friendly_name:'Kitchen Speaker', app_id:'music_assistant', media_title:'T',
  entity_picture:'http://ma-host.invalid:8095/imageproxy/abc',
  entity_picture_local:'/api/media_player_proxy/media_player.kitchen?token=xyz' } } } };
mimg._hass = artHass;
const artHtml = mimg._art(artHass.states['media_player.kitchen']);
check('artwork prefers entity_picture_local', artHtml.includes('/api/media_player_proxy/'));
check('artwork does not use the add-on http URL', !artHtml.includes('8095'));
delete artHass.states['media_player.kitchen'].attributes.entity_picture_local;
check('artwork falls back to entity_picture', mimg._art(artHass.states['media_player.kitchen']).includes('8095'));
delete artHass.states['media_player.kitchen'].attributes.entity_picture;
check('artwork falls back to a placeholder', mimg._art(artHass.states['media_player.kitchen']).includes('mdi:music-note'));

// tapping the selected room turns it off; players without TURN_OFF get paused
// Real supported_features from this house: the Cast speakers (8320575) do NOT
// carry the TURN_OFF bit — 8320575 & 256 === 0 — while the Whole House group
// player (7796671) does. A blind turn_off would be a silent no-op per room.
const calls = [];
const svcHass = { states:{
  'media_player.kitchen': { state:'playing', attributes:{ friendly_name:'Kitchen', app_id:'music_assistant', media_title:'T', supported_features:8320575 } },
  'media_player.living':  { state:'idle', attributes:{ friendly_name:'Living', supported_features:7796671 } },
  'media_player.bedroom': { state:'idle', attributes:{ friendly_name:'Bedroom', supported_features:63 } },
}, callService:(d,s,data)=>{ calls.push([d,s,data]); } };
check('a Cast speaker really does lack TURN_OFF', (8320575 & 256)===0 && (8320575 & 4096)!==0);
check('the group player really does have TURN_OFF', (7796671 & 256)!==0);

const mo = new M(); mo.setConfig({ players }); mo._hass = svcHass;
mo._sel = 'media_player.kitchen';
mo._off('media_player.kitchen');
check('a room without TURN_OFF is stopped, not paused', calls[0][1]==='media_stop' && calls[0][2].entity_id==='media_player.kitchen');
check('stopping a room clears the pin', mo._sel===null);
mo._off('media_player.living');
check('the group player uses turn_off', calls[1][1]==='turn_off');
mo._off('media_player.bedroom');
check('a player with neither falls back to pause', calls[2][1]==='media_pause');

// third-party names land in innerHTML — escape them
check('escapes ampersands', mo._esc('Rock & Roll')==='Rock &amp; Roll');
check('escapes angle brackets and quotes', mo._esc('<b>"x"</b>')==='&lt;b&gt;&quot;x&quot;&lt;/b&gt;');

// search is only offered when a config entry is configured
const mns = new M(); mns.setConfig({ players }); mns.hass = svcHass;
check('no search box without config_entry', !mns.shadowRoot.innerHTML.includes('id="q"'));
const ms = new M(); ms.setConfig({ players, config_entry:'01ABC' }); ms.hass = svcHass;
check('search box appears with config_entry', ms.shadowRoot.innerHTML.includes('id="q"'));
check('recently listened section always renders', ms.shadowRoot.innerHTML.includes('Recently listened'));
check('empty recent explains the window', ms.shadowRoot.innerHTML.includes('Nothing in the last 48 hours'));

// search results render as playable rows
ms._results = [
  { uri:'spotify://track/1', name:'Dance Mode', sub:'Bluey', kind:'track', image:'https://i.scdn.co/x.jpg' },
  { uri:'spotify://playlist/2', name:'This Is Bluey', sub:'playlist', kind:'playlist', image:null },
];
ms._render();
const msh = ms.shadowRoot.innerHTML;
check('search rows render names', msh.includes('Dance Mode') && msh.includes('This Is Bluey'));
check('search rows are tappable', msh.includes('data-res="0"') && msh.includes('data-res="1"'));
check('search rows carry a type chip', msh.includes('>track</span>'));
check('a row without art gets a kind icon', msh.includes('mdi:playlist-music'));
ms._results = [];
ms._query = 'zzz';
ms._render();
check('empty results say so', ms.shadowRoot.innerHTML.includes('No results for'));

// playing a result targets the active room via music_assistant, not media_player
calls.length = 0;
ms._playItem({ uri:'spotify://track/1', name:'x', kind:'track' });
check('playing a result uses music_assistant.play_media', calls[0][0]==='music_assistant' && calls[0][1]==='play_media');
check('play_media targets the active room', calls[0][2].entity_id==='media_player.kitchen');
check('play_media replaces the queue', calls[0][2].enqueue==='replace' && calls[0][2].media_id==='spotify://track/1');

// recently listened is derived from recorder history, deduped by URI, newest first
const mr = new M();
mr.setConfig({ players, recent_max:3 });
mr._hass = { ...svcHass, callApi: async () => [[
  { last_changed:'2026-08-05T20:00:00-04:00', attributes:{ app_id:'music_assistant', media_title:'Old', media_artist:'A', media_content_id:'uri:1' } },
  { last_changed:'2026-08-05T21:00:00-04:00', attributes:{ app_id:'music_assistant', media_title:'Newer', media_artist:'B', media_content_id:'uri:2' } },
  { last_changed:'2026-08-05T21:30:00-04:00', attributes:{ app_id:'music_assistant', media_title:'Newer', media_artist:'B', media_content_id:'uri:2' } },
  { last_changed:'2026-08-05T21:45:00-04:00', attributes:{ app_id:'peacock_tv', media_title:'Episode 14', media_content_id:'uri:tv' } },
  { last_changed:'2026-08-05T19:00:00-04:00', attributes:{ app_id:'music_assistant', media_title:'No URI', media_artist:'C' } },
]] };
await mr._fetchRecent();
check('recent is newest first', mr._recent[0].name==='Newer' && mr._recent[1].name==='Old');

/* /api/history/period/<start> defaults end_time to start + 1 DAY, not to now.
   Every window longer than 24h therefore stopped short of the present with no
   error and no visible gap — the last sample just got stretched to the right
   edge. That is how the hypnogram spent an evening as one flat "awake" bar.
   Every caller must send end_time; assert it at the URL, which is the only
   place the mistake can be made. */
check('every history fetch sends an explicit end_time', (() => {
  const files = ['70-shell-core.js', '73-shell-music.js', '10-climate-panel-card.js',
                 '20-sleep-panel-card.js', '50-devices-card.js', '60-music-card.js'];
  return files.every((f) => {
    const body = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    const calls = body.split('history/period/').slice(1);
    return calls.length > 0 && calls.every((c) => c.slice(0, 400).includes('end_time='));
  });
})());
check('the end_time helper exists once and is shared',
  (src.match(/function pcNowIso\(/g) || []).length === 1);
check('a history fetch actually reaches the present', await (async () => {
  let url = null;
  const probe = new M();
  probe.setConfig({ players, recent_hours: 48 });
  probe._hass = { ...svcHass, callApi: async (m, u) => { url = u; return []; } };
  await probe._fetchRecent();
  const end = /end_time=([^&]+)/.exec(url || '');
  if (!end) return false;
  /* Decoded, it must parse and land within a minute of now — a literal "now"
     string or a start-relative value would both fail here. */
  const t = Date.parse(decodeURIComponent(end[1]));
  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > 60000) return false;
  /* And the window must still open 48h back, not collapse to a point. */
  const startIso = /history\/period\/([^?]+)/.exec(url)[1];
  const hours = (t - Date.parse(decodeURIComponent(startIso))) / 3600000;
  return hours > 47 && hours < 49;
})());
check('recent dedupes repeats of one track', mr._recent.length===2);
check('recent drops a TV app', !mr._recent.some(r => r.name==='Episode 14'));
check('recent drops rows with no playable uri', !mr._recent.some(r => r.name==='No URI'));
check('recent rows are playable tracks', mr._recent[0].kind==='track' && mr._recent[0].uri==='uri:2');

const mrh = new M(); mrh.setConfig({ players, compact:true });
mrh._hass = { ...svcHass, callApi: async () => { throw new Error('should not be called'); } };
await mrh._fetchRecent();
check('compact mode never fetches history', mrh._recent.length===0);


// ---------------------------------------------------------------- shell ---
check('purdy-shell-card defined', names.includes('purdy-shell-card'));
const SH = defined['purdy-shell-card'];
const shs = SH.styles;
check('shell styles carry shared --pc-panel token', shs.includes('--pc-panel:'));
check('shell aliases ps->pc for cool', shs.includes('--ps-cool: var(--pc-cool)'));
check('shell has the gradient ground', shs.includes('.ps-ground'));
check('shell column is one glass pane', shs.includes('.ps-col') && shs.includes('backdrop-filter'));
check('shell sections divided by hairline not gap', shs.includes('.ps-sect + .ps-sect { border-top'));

/* --- Skyline: the living sky ------------------------------------------- *
 *
 * Four palettes keyed off the hour, on the clock the shell already ticks. The
 * bare .ps-ground rule carries the day sky, so a ground that has not been
 * classed yet is never an empty rectangle.
 */
['sky-dawn', 'sky-dusk', 'sky-night'].forEach((b) => {
  check(`the ${b} palette is declared`, new RegExp('\\.ps-ground\\.' + b + ' \\{').test(shs));
});
check('the bare ground carries the day sky as its default',
  /\.ps-ground \{[^}]*linear-gradient\(178deg, #0A101C/.test(shs.replace(/\n/g, ' ')));
/* Stars belong to the two dark bands only — dawn and day would read as dirt
   on the glass rather than as sky. */
check('stars ride dusk and night, and only those two',
  /\.ps-ground\.sky-dusk::after, \.ps-ground\.sky-night::after/.test(shs) &&
  !/\.ps-ground\.sky-(dawn|day)::after/.test(shs));
/* A band function is nothing until something calls it. The defined-and-never-
   invoked shape has cost three releases on this card already. */
check('_render paints the sky, it does not merely define the band',
  /this\._paintSky\(/.test(shellSrc) && /_skyBand\(h\)/.test(shellSrc));
check('the sky rides the existing clock rather than a timer of its own',
  (shellSrc.match(/setInterval\(\(\) => this\._render\(\), 30000\)/g) || []).length === 2 &&
  !/_skyTimer|setInterval[^)]*_paintSky/.test(shellSrc));
/* Every hour lands in exactly one band, and every band is reachable. */
check('the four bands tile the clock with no gap and no overlap', (() => {
  const el = new SH();
  const seen = {};
  for (let h = 0; h < 24; h++) {
    const b = el._skyBand(h);
    if (!/^sky-(dawn|day|dusk|night)$/.test(b)) return false;
    seen[b] = (seen[b] || 0) + 1;
  }
  return Object.keys(seen).length === 4 &&
    seen['sky-dawn'] === 4 && seen['sky-day'] === 8 &&
    seen['sky-dusk'] === 5 && seen['sky-night'] === 7;
})());
/* The writer lands the class on the real node, and skips the write when the
   band has not changed — the ground is a surviving element, not a patched
   slot, so an unconditional write would touch the DOM on every 30s tick. */
check('_paintSky writes the band onto the ground node, and only when it moves', (() => {
  const el = new SH();
  const node = { className: 'ps-ground', writes: 0 };
  Object.defineProperty(node, 'cls', {
    get() { return node.className; },
  });
  const shadow = { getElementById: (id) => (id === 'ps-ground' ? node : null), querySelectorAll: () => [] };
  el.shadowRoot = shadow;
  el._paintSky('sky-dusk');
  if (node.className !== 'ps-ground sky-dusk') return false;
  const before = node.className;
  el._paintSky('sky-dusk');
  if (node.className !== before) return false;
  el._paintSky('sky-night');
  return node.className === 'ps-ground sky-night';
})());
/* The horizon lives at the bottom of every palette, which is the strip the
   dock's fade covers — so the dock glow carries the band, and a band with no
   glow would render dawn and dusk as the same indigo with nothing to say so. */
check('every sky band names its own horizon glow', (() => {
  const el = new SH();
  const glow = SH.skyGlow;
  const bands = [...new Set(Array.from({ length: 24 }, (_, h) => el._skyBand(h)))];
  return bands.length === 4 && bands.every((b) => /^rgba\(/.test(glow[b] || '')) &&
    new Set(bands.map((b) => glow[b])).size === 4 &&
    /--ps-sky-glow/.test(shs) &&
    /radial-gradient\([^)]*var\(--ps-sky-glow\)/.test(shs);
})());

/* Modes are an instrument panel, not a window: they take the day sky whatever
   the hour is, which is a branch in _render rather than a rule in the sheet. */
check('a mode takes the day sky rather than the hour',
  /this\._paintSky\(this\._mode \? "sky-day" : this\._skyBand\(now\.getHours\(\)\)\)/.test(shellSrc));
/* Nothing about the palette switch may animate — a crossfade on the ground is
   the same class of bug as the max-height transition that made a tap on one
   light toggle the whole group. */
check('the sky switches instantly, with no transition on the ground', (() => {
  /* Anchored at a line start: .ps-ground is also NAMED in the weather-FX
     comment block, and a loose match ran from that prose into an unrelated
     rule and reported a transition that is not on the ground at all. */
  /* A rule that only uses the ground as a SIBLING anchor (".ps-ground.sky-day
     ~ .ps-treefx") styles the tree layer, not the ground, so it is not counted. */
  const rules = [...shs.matchAll(/^ *\.ps-ground[^{\n]*\{([^}]*)\}/gm)]
    .filter((m) => !/~/.test(m[0].split('{')[0])).map((m) => m[1]);
  return rules.length === 6 && rules.every((r) => !/transition|animation/.test(r));
})());
/* The hem. The dock's fade is anchored to the DOCK and the warm horizon it
   hides is anchored to the VIEWPORT; HA's view puts ~42px of padding under the
   card, so at full scroll the two stop lining up and dusk paints raw below the
   dock. The cover has to ride the ground itself, which cannot desync from the
   sky because it is the same node. */
check('the ground hems its own warm horizon rather than relying on the dock',
  /\.ps-ground::before \{[^}]*bottom: 0[^}]*\}/.test(shs)
  && /\.ps-ground::before \{[^}]*linear-gradient\(180deg, transparent[^}]*\}/.test(shs));

/* --- Skyline: one aurora accent ---------------------------------------- */
check('the aurora pair is a token, not a loose hex in the sheet',
  /--pc-aur-a: #56D4E4/.test(src) && /--pc-aur-b: #8B7CFF/.test(src) &&
  /--ps-aur-a: var\(--pc-aur-a\)/.test(shs));
check('the rings carry the aurora gradient in their defs',
  /linearGradient id="ps-aur"/.test(shellSrc));
check('the dock active slot is an aurora underline, not a filled pill',
  /\.ps-db\.on::after/.test(shs) &&
  /\.ps-db\.on \{ color: var\(--ps-text\); \}/.test(shs));
/* The glow layer must not change what _reserve measures, or every sheet's
   lower edge moves with it. */
check('the dock horizon glow cannot be measured or tapped', (() => {
  const m = shs.replace(/\n/g, ' ').match(/\.ps-dockwrap::before \{[^}]*\}/);
  return !!m && /position: absolute/.test(m[0]) && /pointer-events: none/.test(m[0]) &&
    /radial-gradient\([^)]*var\(--ps-sky-glow\)/.test(m[0]);
})());
/* The fade behind the dock must not read as a BOX. It is wider than the card
   and is therefore cut by overflow-x: clip, and its foot sits exactly on the
   card's bottom padding edge — so if it is still opaque when it gets to either
   one, the dock ends up as its own fill on top of a second dark background.
   Assert it dissolves rather than ending: transparent at the bottom of the
   linear ramp, and masked at the left and right. */
check('the dock fade dissolves on every side rather than ending at an edge', (() => {
  const m = shs.replace(/\n/g, ' ').match(/\.ps-dockwrap::before \{[^}]*\}/);
  if (!m) return false;
  const lin = m[0].match(/linear-gradient\(180deg,[^;]*?\)(?=;|\s*;)/);
  return !!lin && /transparent\s*\)$/.test(lin[0]) &&
    /mask-image: linear-gradient\(90deg, transparent,/.test(m[0]) &&
    /-webkit-mask-image:/.test(m[0]);
})());
/* The column is glass over the horizon and still has to be readable. --ps-dim
   measured 3.92:1 over the ember at the column's foot against 5.40:1
   mid-column, so the foot carries a scrim — sized in PIXELS, because the
   column's height changes with every expansion and a percentage would spread
   it over a third of an open column. */
check('the column foot scrim is length-based, not a percentage', (() => {
  const m = shs.replace(/\n/g, ' ').match(/\.ps-col \{[^}]*\}/);
  if (!m) return false;
  const scrim = m[0].match(/linear-gradient\(0deg, rgba\([^)]*\), transparent (\d+)(px|%)\)/);
  return !!scrim && scrim[2] === 'px' && Number(scrim[1]) >= 80;
})());
/* Lever 06: nothing the Skyline pass introduced may animate. A blanket ban on
   the whole sheet would be wrong — the chevron's rotate predates this and is
   on a node the patch leaves alone — so the ban is scoped to the chrome this
   identity added, which is where an entry/exit transition would land under a
   thumb. */
check('no Skyline chrome animates', (() => {
  const want = ['.ps-ground', '.ps-col', '.ps-col::before', '.ps-dock',
    '.ps-db', '.ps-db.on', '.ps-db.on::after', '.ps-dockwrap::before'];
  const hit = [...shs.matchAll(/^ *(\.[a-z0-9.:-]+(?:, *\.[a-z0-9.:-]+)*) *\{([^}]*)\}/gm)]
    .filter((m) => m[1].split(',').some((s) => want.includes(s.trim())));
  return hit.length >= want.length - 1 && hit.every((m) => !/transition|animation/.test(m[2]));
})());

/* The greeting's key word is markup now, so neither render path may escape it. */
check('the greeting word is emitted as markup on both surfaces',
  /Good <b>morning<\/b>/.test(shellSrc) &&
  !/psEsc\(this\._greeting\(\)\)/.test(shellSrc));
/* Sticky, NOT fixed. Two fixed layers landing at the same wrong offset meant
   an HA ancestor was capturing the fixed containing block; sticky resolves
   against the scrollport and cannot be captured. Assert the negative too — a
   later edit "restoring" position: fixed reintroduces the tap-through. */
check('shell dock is sticky', /\.ps-dockwrap \{[^}]*position: sticky/.test(shs));
check('shell dock is never fixed again', !/\.ps-dockwrap \{[^}]*position: fixed/.test(shs));
check('the fade rides with the dock rather than being its own fixed layer',
  /\.ps-dockwrap::before/.test(shs) && !/\.ps-fade \{/.test(shs));
check('shell expand CSS present', shs.includes('.ps-sect.open .ps-xtra'));
check('shell styles have no unresolved placeholder', !shs.includes('${'));

let sherr = null;
try { new SH().setConfig({ sections: [{ type: 'nope' }] }); } catch (e) { sherr = e.message; }
check('shell rejects an unknown section type', /unknown section type/.test(sherr || ''));
let sherr2 = null;
try { new SH().setConfig({ weather: 'weather.x' }); } catch (e) { sherr2 = e.message; }
check('shell requires sections', /'sections'/.test(sherr2 || ''));

const shell = new SH();
shell.setConfig({
  weather: 'weather.home',
  attention: [
    { entity: 'vacuum.litter', state: 'error', severity: 'critical', title: 'Litter' },
    { match: 'battery_plus_low$', state: 'on', severity: 'info', title: 'low batteries', strip: 'Battery low' },
  ],
  now_playing: { players: [{ entity: 'media_player.a', name: 'Kitchen' }] },
  dock: [{ icon: 'mdi:home', name: 'Home', link: '/lovelace/x' }],
  sections: [
    { type: 'sleep', key: 'baby', sleep_state: 'sensor.sleep', ring: { deep: 'sensor.d', light: 'sensor.l' },
      vitals: [{ label: 'Heart', entity: 'sensor.hr', baseline: 'sensor.hrb', unit: 'bpm', digits: 0, lower_is_better: true }] },
    { type: 'climate', key: 'clim', goal: 'climate.g', graph: { inside: 'sensor.in', outside: 'sensor.out' },
      zones: { select: 'select.z', options: [{ label: '1st', option: '1st floor', temp: 'sensor.z1' }] } },
    { type: 'systems', key: 'sys', meters: [{ label: 'Array', entity: 'sensor.array' }],
      groups: [{ name: 'Docker', items: [{ entity: 'switch.c1', name: 'Jellyfin' }] }] },
  ],
});
check('shell watches nested section entities', shell._watched.includes('sensor.hr') && shell._watched.includes('sensor.z1'));
check('shell watches dock + now_playing entities', shell._watched.includes('media_player.a'));
check('shell history entities are graph + sleep only',
  JSON.stringify(shell._historyEntities().sort()) === JSON.stringify(['sensor.in','sensor.out','sensor.sleep'].sort()));
check('shell getCardSize is full-view sized', shell.getCardSize() === 30);

shell._hass = { states: {
  'vacuum.litter': { state: 'error', attributes: {} },
  'binary_sensor.front_battery_plus_low': { state: 'on', attributes: { friendly_name: 'Front door Battery low' } },
  'binary_sensor.office_battery_plus_low': { state: 'on', attributes: { friendly_name: 'Office Battery low' } },
  'binary_sensor.attic_battery_plus_low': { state: 'off', attributes: { friendly_name: 'Attic Battery low' } },
} };
const f = shell._faults();
check('shell fault rules fire', f.length === 2);
check('shell sorts critical first', f[0].severity === 'critical');
check('shell group rule collapses matches into one row', f[1].title === '2 low batteries');
check('shell group rule strips the label suffix', /Front door/.test(f[1].detail) && !/Battery low/.test(f[1].detail));
check('shell group rule ignores non-firing members', !/Attic/.test(f[1].detail));

// now-playing: a TV episode on an MA-mirrored player must not raise a music row
shell._hass = { states: { 'media_player.a': { state: 'playing',
  attributes: { app_id: 'peacock_tv', media_content_type: 'tvshow', media_title: 'Episode 14' } } } };
check('shell now-playing ignores a TV show', shell._nowPlaying() === null);
shell._hass = { states: { 'media_player.a': { state: 'playing',
  attributes: { app_id: 'music_assistant', media_title: 'Dance Mode' } } } };
check('shell now-playing accepts music', (shell._nowPlaying() || {}).playing === true);
shell._hass = { states: { 'media_player.a': { state: 'paused',
  attributes: { app_id: 'music_assistant', media_title: 'Dance Mode' } } } };
check('shell now-playing falls back to paused', (shell._nowPlaying() || {}).playing === false);
shell._hass = { states: { 'media_player.a': { state: 'idle', attributes: { app_id: 'music_assistant' } } } };
check('shell now-playing is null when idle', shell._nowPlaying() === null);

// bedtime helpers are minutes past midnight, never printed raw
const { minsToClock: psMinsToClock, dur: psDur, esc: psEsc } = SH.helpers;
check('shell converts bedtime minutes to a clock', psMinsToClock(1165) === '7:25 PM');
check('shell bedtime handles midnight', psMinsToClock(0) === '12:00 AM');
check('shell bedtime handles noon', psMinsToClock(720) === '12:00 PM');
check('shell bedtime tolerates null', psMinsToClock(null) === '—');
check('shell duration formats hours and minutes', psDur(207) === '3h 27m');
check('shell duration formats sub-hour', psDur(42) === '42m');
check('shell escapes markup in titles', psEsc('<b>&"') === '&lt;b&gt;&amp;&quot;');

// the ring lays segments end to end on a 270-degree arc
const ring = shell._ringSvg(98, 8, [[0.0342, '#AA78FF'], [0.2508, '#50A0FF']], 0.8925);
check('ring draws a track plus both segments', (ring.match(/<circle/g) || []).length === 3);
check('ring offsets the second segment past the first', /stroke-dashoffset="-\d/.test(ring));
check('ring draws the goal tick when a goal is given', ring.includes('<line'));
const ringNoGoal = shell._ringSvg(92, 7.5, [[0.5, '#4dd0e1']], null);
/* "<line" alone would also match the aurora <linearGradient> def every ring
   now carries; the tick is the only bare <line > element. */
check('ring omits the tick with no goal', !ringNoGoal.includes('<line '));

// the sleep span stops at the session break rather than gluing two nights
shell._hass = { states: {} };
shell._history = { 'sensor.sleep': [
  { t: Date.now() - 30 * 3600e3, s: 'light_sleep' },
  { t: Date.now() - 29 * 3600e3, s: 'deep_sleep' },
  { t: Date.now() - 3 * 3600e3, s: 'light_sleep' },
  { t: Date.now() - 2 * 3600e3, s: 'deep_sleep' },
] };
const shSpan = shell._sleepSpan({ sleep_state: 'sensor.sleep' });
check('sleep span starts at this session, not last night', Date.now() - shSpan.from < 4 * 3600e3);
check('sleep span drops the previous session rows', shSpan.rows.length === 2);
check('sleep span is null with no sleep history', shell._sleepSpan({ sleep_state: 'sensor.none' }) === null);

check('shell groups collapse by default', shs.includes('.ps-grpb { display: none'));
check('shell groups open on class', shs.includes('.ps-grp.open .ps-grpb { display: flex'));
const shg = new SH();
shg.setConfig({ sections: [{ type: 'systems', key: 'sys', groups: [
  { name: 'Media', items: [{ entity: 'switch.a', name: 'A' }, { entity: 'switch.b', name: 'B' }] }] }] });
shg._hass = { states: { 'switch.a': { state: 'on', attributes: {} }, 'switch.b': { state: 'off', attributes: {} } } };
let ghtml = shg._secSystems(shg._config.sections[0]);
check('collapsed group summarises how many switches are on', ghtml.includes('1 of 2 on'));
check('collapsed group is not marked open', !/ps-grp open/.test(ghtml));
shg._openGroups['sys|Media'] = true;
ghtml = shg._secSystems(shg._config.sections[0]);
check('opened group is marked open', /ps-grp open/.test(ghtml));

check('glass surface is opt-in on the shared card base', defined['purdy-remote-card'] && true);
check('shell schedule CSS present', shs.includes('.ps-timeline') && shs.includes('.ps-seg.live'));

// GTTC hands back either a per_day map or a weekday/weekend split
const shsc = new SH();
shsc.setConfig({ sections: [{ type: 'climate', key: 'clim', goal: 'climate.g',
  schedule: { api: 'gttc', mode_entity: 'select.m', switch_entity: 'switch.s' } }] });
check('schedule is empty before the fetch lands', shsc._schedToday().length === 0);
check('scope detection survives hass not having arrived yet', shsc._detectScope() === null);
const dow = new Date().getDay();
const dayNames = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
shsc._sched = { mode: 'per_day', per_day: { [dayNames[dow]]: [{ time_start: '06:00', target_temp: 68, cooling_temp: 72 }] } };
check('per_day schedule reads today', shsc._schedToday().length === 1);
shsc._sched = { weekday: [{ time_start: '06:00' }], weekend: [{ time_start: '08:00' }, { time_start: '20:00' }] };
const wknd = dow === 0 || dow === 6;
check('weekday/weekend schedule picks the right list', shsc._schedToday().length === (wknd ? 2 : 1));

shsc._hass = { states: {
  'climate.g': { state: 'cool', attributes: { current_schedule_entry: { time_start: '20:00', time_end: '23:59', target_temp: 68, cooling_temp: 70, effective_temp: 70 } } },
  'select.m': { state: 'Weekday/Weekend', attributes: {} },
  'switch.s': { state: 'on', attributes: {} },
} };
shsc._sched = { mode: 'weekday_weekend', active_preset: null, presets: {}, weekday: [
  { time_start: '00:00', time_end: '05:59', target_temp: 68, cooling_temp: 70 },
  { time_start: '06:00', time_end: '19:59', target_temp: 70, cooling_temp: 72 },
  { time_start: '20:00', time_end: '23:59', target_temp: 68, cooling_temp: 70 }],
  weekend: [
  { time_start: '00:00', time_end: '19:59', target_temp: 68, cooling_temp: 70 },
  { time_start: '20:00', time_end: '23:59', target_temp: 68, cooling_temp: 70 }] };
const schedHtml = shsc._scheduleHtml(shsc._config.sections[0]);
check('schedule renders the active window', /Holding <b>70/.test(schedHtml));
check('schedule marks the live entry', /ps-seg live/.test(schedHtml) && /ps-sr live/.test(schedHtml));
check('schedule draws a now marker', schedHtml.includes('ps-nowline'));
/* The chip used to echo select.gttc_schedule_mode, which names the BASE lists
   and not the plan running the house. It now names the scope that actually
   owns the live window. */
check('schedule names the plan in force, not the mode entity',
  /Running: Base/.test(schedHtml) && !/Weekday\/Weekend/.test(schedHtml));
check('schedule still offers an enable switch', /ps-knob on/.test(schedHtml));
check('a schedule that will not load offers a styled retry',
  (() => { const s = new SH(); s.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.g',
      schedule: { api: 'gttc' } }] }); s._hass = { states: {} }; s._sched = null; s._schedErr = 'nope';
    const h = s._scheduleHtml(s._config.sections[0]);
    return /class="ps-btn"[^>]*id="ps-sretry"/.test(h); })());
check('schedule times print as a clock, not raw minutes', /8:00 PM/.test(schedHtml));

/* Not-loaded-yet and would-not-load used to look the same, and only one of
   them is a reason to go and check the thermostat. */
shsc._sched = null;
shsc._schedErr = null;
const schedLoading = shsc._scheduleHtml(shsc._config.sections[0]);
check('a schedule still loading says it is loading', /Loading the schedule/.test(schedLoading));
check('a schedule still loading offers no retry', !/ps-sretry/.test(schedLoading));
shsc._schedErr = 'connection lost';
const schedFail = shsc._scheduleHtml(shsc._config.sections[0]);
check('schedule says so when GTTC will not answer', /Schedule unavailable/.test(schedFail));
check('a failed schedule says why', /connection lost/.test(schedFail));
check('a failed schedule offers a retry', /id="ps-sretry"/.test(schedFail));
check('a failed schedule shows no windows at all', !/ps-timeline/.test(schedFail));
shsc._schedErr = null;

check('sections clip rather than hide, so they are not scroll containers',
  /\.ps-sect \{[^}]*overflow-x: clip/.test(shs) && !/\.ps-sect \{[^}]*overflow-x: hidden/.test(shs));
check('the column clips rather than hides', /\.ps-col \{[^}]*overflow: clip/.test(shs));
check('shell never widens past the view', shs.includes('max-width: 100%') && shs.includes('overflow-x: clip'));
/* The graph must default to letting the browser scroll, and only take the
   gesture once a long press has deliberately entered scrub mode. Any
   touch-action on the graph containers themselves is the old, broken shape. */
check('graphs let the browser scroll by default', /\[data-scrub\] \{ touch-action: auto/.test(shs));
check('graphs claim the gesture only while scrubbing', /\[data-scrub\]\.scrubbing \{ touch-action: none/.test(shs));
check('the wave no longer pins touch-action itself', !/\.ps-wave \{[^}]*touch-action/.test(shs));
check('the hypnogram no longer pins touch-action itself', !/\.ps-hypplot \{[^}]*touch-action/.test(shs));
check('scrubbing is entered by long press, not by any contact', src.includes('setTimeout(') && src.includes('box.classList.add("scrubbing")'));
/* touch-action is read at gesture start and cannot be taken back, so pointer
   events alone cannot hold a drag once the browser has begun scrolling. A
   non-passive touchmove that preventDefaults is the only thing that can. */
check('touch is handled by raw touch events, not pointer events', src.includes('addEventListener("touchmove"'));
check('touchmove is non-passive so it can hold the gesture', src.includes('{ passive: false }'));
check('touchstart stays passive so an ordinary swipe is never delayed', src.includes('{ passive: true }'));
check('the drag prevents the page scrolling out from under it', /if \(scrubbing\) \{\s*ev\.preventDefault\(\);/.test(src));
check('pointer handlers are mouse-only now', /ev\.pointerType !== "mouse"\) return;/.test(src));
check('a move before the press completes cancels it', src.includes('holdTimer = null;'));
check('a mouse scrubs without waiting', src.includes('mouse: hover, no gesture to fight'));
check('a tap alone shows the readout', src.includes('A tap is unambiguously not a scroll'));
check('a tap that turned into a drag does not leave a stale readout', src.includes('stop();'));

/* The scrubber was written but never wired: an unrelated edit moved the
   render tail, a string replace silently missed, and _bindScrub sat there
   uncalled through three releases.

   The lesson generalises past that one method, so assert the shape rather
   than the call site: any _bind* that is defined must also be invoked
   somewhere. A handler wired by a single line is exactly the thing a failed
   string replace deletes without any test noticing. */
check('every _bind* method defined is also called', (() => {
  const defined = new Set();
  const re = /^\s{2}(?:async\s+)?(_bind[A-Za-z0-9_$]*)\s*\(/gm;
  let m;
  while ((m = re.exec(src))) defined.add(m[1]);
  if (!defined.size) return false;
  const orphans = [...defined].filter(
    (n) => !new RegExp(`this\\.${n}\\s*\\(`).test(src)
  );
  if (orphans.length) console.log('    uncalled:', orphans.join(', '));
  return orphans.length === 0;
})());
check('the graph containers are wired through the bind-once helper', (() => {
  const defs = (shellSrc.match(/data-scrub="/g) || []).length;
  return defs >= 2 && /_each\("\[data-scrub\]"/.test(shellSrc);
})());

/* Patching leaves untouched nodes in place, so a second bind pass would stack
   a duplicate listener on every survivor. */
check('binding is guarded so an element is never wired twice',
  /_each\(sel, fn\)[\s\S]{0,200}this\._claim\(el, sel\)/.test(shellSrc) &&
  /_one\(id, fn\)[\s\S]{0,200}this\._claim\(el, "#" \+ id\)/.test(shellSrc));
/* A single boolean marker would let the first pass to touch a node claim it
   and every later pass skip it — which is how a graph stops being wired. */
check('the bind guard is keyed per selector, not one flag per element', (() => {
  const c = shellSrc.slice(shellSrc.indexOf('  _claim(el, key) {'));
  return /el\._psBound\[key\]/.test(c) && !/el\._psBound = true/.test(shellSrc);
})());

const shclaim = new SH();
shclaim.setConfig({ sections: [{ type: 'quick', key: 'q', tiles: [] }] });
const dual = { _psBound: undefined };
check('one node can be claimed by two different selectors',
  shclaim._claim(dual, '[data-scrub]') && shclaim._claim(dual, '[data-info]'));
check('the same selector never claims the same node twice',
  !shclaim._claim(dual, '[data-scrub]'));
check('no shell bind loop bypasses the guard',
  !/root\.querySelectorAll\("\[data-/.test(shellSrc));
/* Handlers now outlive many repaints, so closing over hass would pin them to
   the states present on the render that happened to bind them. */
check('shell bind handlers read hass live rather than capturing it', (() => {
  const b = shellSrc.slice(shellSrc.indexOf('  _bind() {'), shellSrc.indexOf('  _bindScrub() {'));
  return b.length > 500 && !/const hass = this\._hass;/.test(b) && !/\bhass\./.test(b);
})());

const { offline: pcOfflineFn, reading: pcReadingFn, esc: pcEscFn, numOf: pcNumOfFn, ringArc: pcRingArcFn, ringAngle: pcRingAngleFn, ringRotate: pcRingRotateFn } = SH.helpers;

/* ---------------------------------------------------- hosted sheets -- */
/* The TV and the notification log moved off Bubble pop-ups onto the same
   sheet the music uses. Rather than reimplement a working remote, the sheet
   hosts the existing card — so the assertions are about the mount, not the
   contents. */
const shhost = new SH();
shhost.setConfig({
  sheets: {
    tv: { title: 'Televisions', card: { type: 'custom:purdy-remote-card', glass: true,
      tvs: [{ name: 'Living', remote: 'remote.tv', app_sensor: 'sensor.app',
        media_player: 'media_player.tv' }], apps: [] } },
    nope: { title: 'Broken', card: { type: 'custom:not-a-real-card' } },
  },
  dock: [
    { icon: 'mdi:television', name: 'TV', sheet: 'tv' },
    { icon: 'mdi:bell', name: 'Alerts', alert_when_faults: true, sheet: 'notifications' },
  ],
  sections: [{ type: 'quick', key: 'q', tiles: [] }],
});
shhost._hass = { states: {} };

check('no hosted sheet renders while none is open', shhost._sheetHtml([]) === '');
shhost._sheet = 'tv';
const hostHtml = shhost._sheetHtml([]);
check('a hosted sheet renders the same sheet chrome as music',
  /ps-sheet tall/.test(hostHtml) && /id="ps-close"/.test(hostHtml) && /id="ps-scrim"/.test(hostHtml));
check('a hosted sheet is titled from its config', /Televisions/.test(hostHtml));
check('a hosted sheet leaves a mount point rather than markup', /id="ps-host"/.test(hostHtml));

/* Mounting needs a DOM, so reuse the mini-DOM from the reconciliation block. */
const savedDocSy = globalThis.document;
const hostNode = new MiniNode();
let made = null;
globalThis.document = { createElement: (t) => { made = new MiniNode(); made.tag = t; return made; } };
shhost.shadowRoot = { getElementById: (id) => (id === 'ps-host' ? hostNode : null), querySelectorAll: () => [] };
made = null;
shhost._mountSheetCard();
check('the hosted card is created from its type, minus the custom: prefix',
  made && made.tag === 'purdy-remote-card');
check('the hosted card is configured and fed hass',
  made && made._cfg && made._hassSet === true);
check('the hosted card is attached to the mount point', hostNode.kids[0] === made);

/* It must survive repaints, or the remote would lose its selected device and
   the log its scroll position every time any state changed. */
const first = made;
made = null;
shhost._mountSheetCard();
check('a repaint does not rebuild the hosted card', made === null && shhost._hosted === first);
check('a surviving hosted card still gets fresh hass', first._hassCount > 1);

/* A card that is not registered, or rejects its config, must not throw out of
   the render and take the whole shell down. */
shhost._sheet = 'nope';
hostNode.kids = [];
shhost._mountSheetCard();
check('an unregistered card reports itself instead of throwing',
  /not registered/.test(hostNode._html));
shhost._sheet = null;
shhost._mountSheetCard();
check('closing a hosted sheet releases the card', shhost._hosted === null);
globalThis.document = savedDocSy;

/* The bell carries alert_when_faults AND a sheet. Treating the flag as a
   destination meant that with any fault raised — and the low-battery rule
   means there usually is one — it opened the attention list, leaving the
   notification log unreachable. It is a badge; the sheet is the destination. */
check('a dock entry with its own destination still reaches it while faults exist', (() => {
  const b = shellSrc.slice(shellSrc.indexOf('this._each("[data-dock]"'));
  return /d\.alert_when_faults && this\._faults\(\)\.length\s*\n?\s*&& !d\.sheet && !d\.section && !d\.link/.test(b);
})());
check('an entry with no destination of its own still falls back to the alerts sheet',
  /!d\.sheet && !d\.section && !d\.link\) \{[\s\S]{0,120}this\._sheet = "alerts"/.test(shellSrc));

/* Glass inside glass reads as a card in a card. Asserted on the config the
   card is actually handed, not on the source spelling — the previous string
   match broke the moment the object was given a name. */
check('a hosted card is told not to draw its own surface',
  /bare: true, \.\.\.spec\.card/.test(shellSrc));
check('an explicit bare:false in config still wins',
  shellSrc.indexOf('bare: true, ...spec.card') > 0);
/* `bare` is our convention; a third-party card may reject an unknown key, and
   losing the card over a cosmetic hint would be a poor trade. */
check('a card that rejects bare is retried without it', (() => {
  const m = shellSrc.slice(shellSrc.indexOf('_mountSheetCard()'));
  return /catch \(err\) \{[\s\S]{0,400}el\.setConfig\(\{ \.\.\.spec\.card \}\)/.test(m);
})());
check('a card that rejects its own config still reports rather than throwing',
  /catch \(err2\)[\s\S]{0,200}ps-nohist/.test(shellSrc));

/* A quick tile can open a sheet. Lovelace has no such action, so it cannot
   live in pcAction — which knows nothing about the shell around it. */
check('a quick tile can open a sheet instead of navigating', (() => {
  const b = shellSrc.slice(shellSrc.indexOf('this._each("[data-tile]"'));
  return /ta\.action === "sheet" && ta\.sheet/.test(b) &&
    b.indexOf('ta.action === "sheet"') < b.indexOf('pcAction(this, this._hass, t.tap_action');
})());

/* ------------------------------------------------ detach and reattach -- */
/* Lovelace detaches a view's elements rather than destroying them, so leaving
   for the vacuum view and coming back reconnects this same element. Every
   timer was stopped on the way out and nothing started them again. */
check('the shell re-arms itself when it is reconnected',
  /connectedCallback\(\) \{/.test(shellSrc));
check('disconnect nulls the handles so reconnect can tell they are stopped', (() => {
  const d = shellSrc.slice(shellSrc.indexOf('  disconnectedCallback() {'));
  return /this\._clock = null;/.test(d) && /this\._historyTimer = null;/.test(d)
    && /this\._eventTimer = null;/.test(d);
})());

const shconn = new SH();
shconn.setConfig({ sections: [{ type: 'quick', key: 'q', tiles: [] }] });
check('setConfig arms the clock', !!shconn._clock);
shconn.disconnectedCallback();
check('detaching stops every timer',
  !shconn._clock && !shconn._historyTimer && !shconn._eventTimer);

/* The two setTimeouts were left running while every setInterval was stopped.
   Both fire a bare _render() five seconds out, into a view Lovelace may already
   have detached — and an armed Reboot button must not still be primed when you
   walk back in, which is the whole point of arming it. */
check('detaching clears the pending timeouts too', (() => {
  const s = new SH();
  s.setConfig({ sections: [] });
  s._render = () => {};
  s._armed = 'reboot';
  s._armTimer = setTimeout(() => {}, 60000);
  s._tapTimer = setTimeout(() => {}, 60000);
  s._goalSend = setTimeout(() => {}, 60000);
  s.disconnectedCallback();
  return s._armTimer === null && s._tapTimer === null && s._goalSend === null;
})());
check('detaching disarms a primed destructive control', (() => {
  const s = new SH();
  s.setConfig({ sections: [] });
  s._render = () => {};
  s._armed = 'reboot';
  s.disconnectedCallback();
  return s._armed === null;
})());
check('the desk disarms and clears on detach as well', (() => {
  const d = new (defined['purdy-desk-card'])();
  d.setConfig({ sections: [] });
  d._render = () => {};
  d._armed = 'reboot';
  d._armTimer = setTimeout(() => {}, 60000);
  d.disconnectedCallback();
  return d._armed === null && d._armTimer === null;
})());

let restarted = 0;
shconn._start = () => { restarted++; shconn._historyTimer = 1; };
shconn._render = () => {};
shconn._hass = { states: {} };
shconn.connectedCallback();
check('reattaching restarts the clock', !!shconn._clock);
check('reattaching restarts the fetches', restarted === 1);
shconn.connectedCallback();
check('a second connect does not stack a second set of timers', restarted === 1);
shconn.disconnectedCallback();
check('the restarted timers are stopped again on the next detach', !shconn._clock);
check('bare strips the surface a hosted card would otherwise draw', (() => {
  const base = fs.readFileSync(new URL('../src/30-home-cards.js', import.meta.url),'utf8');
  const m = /\.card\.bare \{([\s\S]*?)\}/.exec(base);
  if (!m) return false;
  return ['background: none', 'border: 0', 'box-shadow: none', 'padding: 0', 'backdrop-filter: none']
    .every((d) => m[1].includes(d));
})());
check('bare is declared after glass so it wins', (() => {
  const base = fs.readFileSync(new URL('../src/30-home-cards.js', import.meta.url),'utf8');
  return base.indexOf('.card.glass {') < base.indexOf('.card.bare {');
})());
check('the hosted cards honour bare', (() => {
  const bodies = src.match(/class="card tint\$\{[^`]*?\}"/g) || [];
  return bodies.length >= 2 && bodies.every((b) => b.includes('bare'));
})());
check('a now-playing tv row can open a sheet instead of a hash pop-up',
  /sec\.remote_sheet/.test(shellSrc));

/* ------------------------------------------------- hypnogram time axis -- */
/* The axis ran to Date.now() whatever the sock was doing, so as the day went
   on the night was squeezed into a shrinking slice with a growing empty tail. */
const shhyp = new SH();
shhyp.setConfig({ sections: [{ type: 'sleep', key: 'sleep', sleep_state: 'sensor.sock', name: 'Baby' }] });
const HOUR = 3600000;
const bed = Date.now() - 14 * HOUR;
const woke = Date.now() - 6 * HOUR;
/* Transitions every half hour, as the real sock reports them — far enough
   apart to be a night, close enough never to trip the session gap. */
const night = [];
for (let t = bed; t < woke; t += HOUR / 2) {
  night.push({ t, s: night.length % 2 ? 'light_sleep' : 'deep_sleep' });
}
night.push({ t: woke, s: 'unknown' });
shhyp._history = { 'sensor.sock': night };

shhyp._hass = { states: { 'sensor.sock': { state: 'unknown', attributes: {} } } };
let hspan = shhyp._sleepSpan(shhyp._config.sections[0]);
check('a finished session ends when the sock stopped reporting, not at now',
  Math.abs(hspan.to - woke) < 1000);
check('a finished session is not stretched to the current time',
  Date.now() - hspan.to > 5 * HOUR);
check('a finished session is marked finished', hspan.active === false);
check('a finished session still spans the whole night',
  Math.abs((hspan.to - hspan.from) - 8 * HOUR) < 1000);
check('the finished hypnogram is labelled last night',
  /Last night/.test(shhyp._hypnoSvg(shhyp._config.sections[0])));

shhyp._hass = { states: { 'sensor.sock': { state: 'deep_sleep', attributes: {} } } };
shhyp._history['sensor.sock'] = night.slice(0, -1);   // no wake row yet
hspan = shhyp._sleepSpan(shhyp._config.sections[0]);
check('a session still running does end at now', Date.now() - hspan.to < 2000);
check('a running session is labelled tonight',
  /Tonight/.test(shhyp._hypnoSvg(shhyp._config.sections[0])));

/* --------------------------------------------------------- now playing -- */
const shn = new SH();
shn.setConfig({
  now_playing: { players: [{ entity: 'media_player.kit', name: 'Kitchen' }] },
  dock: [{ name: 'Music', icon: 'mdi:music', sheet: 'music' }],
  sections: [
    { type: 'nowplaying', key: 'now', title: 'Now playing',
      apps: [{ name: 'Netflix', brand: 'netflix', activity: 'com.netflix.ninja' }],
      tvs: [{ name: 'Living Room', media_player: 'media_player.tv',
        app_sensor: 'sensor.app', remote: 'remote.tv' }] },
    { type: 'music', key: 'music', sheet_only: true,
      players: [{ entity: 'media_player.kit', name: 'Kitchen' }] },
  ],
});
const nowSec = shn._config.sections[0];

shn._hass = { states: {
  'media_player.kit': { state: 'off', attributes: {} },
  'media_player.tv': { state: 'off', attributes: {} },
} };
check('a quiet house renders no now-playing section at all',
  shn._secNowplaying(nowSec) === '');

shn._hass = { states: {
  'media_player.kit': { state: 'playing', attributes: {
    app_id: 'music_assistant', media_title: 'Blackbird', media_artist: 'The Beatles',
    entity_picture_local: '/api/art.png' } },
  'media_player.tv': { state: 'off', attributes: {} },
} };
let nowHtml = shn._secNowplaying(nowSec);
check('music playing raises a now-playing row', /Blackbird/.test(nowHtml));
check('music shows its album art', /src="\/api\/art\.png"/.test(nowHtml));
check('music names the artist', /The Beatles/.test(nowHtml));
check('the music row opens the music sheet', /data-sheet="music"/.test(nowHtml));

shn._hass.states['media_player.tv'] = { state: 'playing', attributes: {} };
shn._hass.states['sensor.app'] = { state: 'Netflix', attributes: {} };
nowHtml = shn._secNowplaying(nowSec);
check('music and television share the one section',
  /Blackbird/.test(nowHtml) && /Living Room/.test(nowHtml));
check('the television row uses the app logo, not a generic icon',
  nowHtml.includes('#E50914'));
check('the television row still offers power off', /data-tvoff="remote\.tv"/.test(nowHtml));
check('the television row links to the remote', /data-nav="#tvs"/.test(nowHtml));
check('the header counts what is on', /ps-chip good[^>]*>[\s\S]{0,60}2</.test(nowHtml));

shn._hass.states['sensor.app'] = { state: 'com.netflix.ninja', attributes: {} };
check('an app is matched by its android activity too',
  shn._secNowplaying(nowSec).includes('#E50914'));
shn._hass.states['sensor.app'] = { state: 'Something Else', attributes: {} };
check('an unknown app falls back to a television glyph, not a broken logo', (() => {
  const html = shn._secNowplaying(nowSec);
  return /Something Else/.test(html) && !html.includes('#E50914');
})());

/* Music keeps its config for the sheet without holding a slot in the column. */
check('a sheet_only section is not rendered in the column', (() => {
  const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url),'utf8');
  return /if \(sec\.sheet_only\) return;/.test(core) &&
    core.indexOf('if (sec.sheet_only) return;') < core.indexOf('sleep: () => this._secSleep');
})());
check('the dock can open a sheet the way it opens a section',
  /if \(d\.sheet\) \{/.test(shellSrc));
check('a sheet_only music section still feeds the targets', (() => {
  shn._pick = 'media_player.kit';
  return shn._targets().indexOf('media_player.kit') >= 0;
})());

/* With the column section gone the sheet is the only music surface, so
   anything that lived only in the section would have become unreachable. */
const shms = new SH();
shms.setConfig({ sections: [{ type: 'music', key: 'music', sheet_only: true,
  players: [{ entity: 'media_player.kit', name: 'Kitchen' }],
  presets: [{ name: 'Liked Songs', uri: 'library://playlist/7', icon: 'mdi:heart' }] }] });
shms._hass = { states: { 'media_player.kit': { state: 'idle', attributes: {} } } };
shms._sheet = 'music';
const musicSheet = shms._sheetHtml([]);
check('the music sheet carries the presets', /data-preset="0"/.test(musicSheet) && /Liked Songs/.test(musicSheet));
check('the presets use the styled grid, not a bare list', /class="ps-pres"/.test(musicSheet));
check('the music sheet still has rooms, search and recents',
  /data-pick="media_player\.kit"/.test(musicSheet) && /id="ps-q"/.test(musicSheet));
check('every music surface the section had is reachable from the sheet', (() => {
  const styles = SH.styles;
  return /\.ps-pres \{/.test(styles);   // the grid the sheet now relies on
})());

/* ------------------------------------------------------- failure states -- */
/* A zero and a missing reading looked identical, which matters most on the
   one section anybody would act on. */
const shf = new SH();
shf.setConfig({
  weather: 'weather.w',
  sections: [{
    type: 'sleep', key: 'sleep', sleep_state: 'sensor.sock', name: 'Baby',
    ring: { max_hours: 12, deep: 'sensor.d', light: 'sensor.l',
      deep_last_night: 'input_number.dl', light_last_night: 'input_number.ll' },
    vitals: [{ label: 'Heart', entity: 'sensor.hr', unit: 'bpm', digits: 0 }],
    graph: { inside: 'sensor.in', outside: 'sensor.out' },
  }],
});
const sockOff = { states: { 'sensor.sock': { state: 'unknown', attributes: {} } } };
shf._hass = sockOff;
let sleepHtml = shf._secSleep(shf._config.sections[0]);
check('a sock that is off is not reported as zero hours slept',
  /no data/.test(sleepHtml) && !/>0\.0h</.test(sleepHtml));
check('a sock that is off still reads as sock off', /Sock off/.test(sleepHtml));

shf._hass = { states: {} };
sleepHtml = shf._secSleep(shf._config.sections[0]);
check('a missing sensor is distinguished from a sock that is off',
  /Sensor unavailable/.test(sleepHtml) && !/Sock off/.test(sleepHtml));

shf._hass = {
  states: {
    'sensor.sock': { state: 'deep_sleep', attributes: {} },
    'sensor.d': { state: '2.5', attributes: {} },
    'sensor.l': { state: '3.5', attributes: {} },
  },
};
sleepHtml = shf._secSleep(shf._config.sections[0]);
check('a real reading still prints its total', /6\.0h/.test(sleepHtml) && !/no data/.test(sleepHtml));

/* A graph that vanishes reads as a card that has no graph. */
shf._history = {};
shf._histErr = null;
check('an empty graph says it is waiting for history',
  /Not enough history yet/.test(shf._waveSvg(shf._config.sections[0])));
shf._histErr = 'recorder did not answer';
check('a graph says when the recorder failed, not just that it is empty',
  /History unavailable/.test(shf._waveSvg(shf._config.sections[0])));
check('the hypnogram reports a failed recorder too',
  /History unavailable/.test(shf._hypnoSvg(shf._config.sections[0])));
shf._histErr = null;
check('an empty hypnogram says there was no session',
  /No sleep session recorded/.test(shf._hypnoSvg(shf._config.sections[0])));

check('a dropped connection is announced rather than shown as fresh data',
  pcOfflineFn({ connected: false }) === true &&
  pcOfflineFn({ connected: true }) === false &&
  pcOfflineFn({}) === false);
check('a reading reports why it is missing', (() => {
  const h = { states: { a: { state: 'unavailable', attributes: {} }, b: { state: '3', attributes: {} } } };
  return pcReadingFn(h, 'a').why === 'unavailable' &&
    pcReadingFn(h, 'zzz').why === 'missing' &&
    pcReadingFn(null, 'a').why === 'offline' &&
    pcReadingFn(h, null).why === 'unset' &&
    pcReadingFn(h, 'b').n === 3;
})());

/* Three copies of the constructor had been spliced into unrelated methods by
   a failed string replace. The pins one was destructive: the next save would
   have written the emptied list back over the helper. */
check('no constructor block is spliced into another method', (() => {
  /* Keyed on a comment that exists only inside the constructor. Do not key it
     on a line that a future edit might legitimately move. */
  const marks = (shellSrc.match(/-> true for open groups/g) || []).length;
  return marks === 1;
})());

/* --------------------------------------------------- shared primitives -- */
/* These had two to four copies each. The point of the assertions is that
   exactly one implementation survives, and that folding them changed no
   numbers — the ring geometry is shared precisely so the pictures stay
   identical. */
check('there is one escaper implementation, not four',
  (src.match(/replace\(\/\[&<>"'\]\/g/g) || []).length === 1);
check('the escaper covers the apostrophe the shell used to miss',
  pcEscFn("a<b>&\"'") === 'a&lt;b&gt;&amp;&quot;&#39;');
check('every card routes through it', (() => {
  const bodies = (src.match(/_esc\(s\) \{\s*return ([^;]+);/g) || []);
  return bodies.length >= 3 && bodies.every((b) => b.includes('pcEsc(s)'));
})());
check('there is one is-it-music rule', (() => {
  const t = (src.match(/const PC_MUSIC_TYPES = /g) || []).length;
  return t === 1 && !/PS_MUSIC_TYPES/.test(src);
})());
check('a numeric read tells no-reading from zero',
  pcNumOfFn({ state: '0' }) === 0 &&
  pcNumOfFn({ state: 'unavailable' }) === null &&
  pcNumOfFn(null) === null &&
  pcNumOfFn({ state: 'x', attributes: { temperature: 68 } }, 'temperature') === 68);

/* The three rings all sweep 270° from 135°; the marker derivation had three
   copies and three comments explaining the same +90. */
check('the shared arc matches what the climate ring used to compute',
  Math.abs(pcRingArcFn(46) - (270 / 360) * 2 * Math.PI * 46) < 1e-9);
check('the shared arc matches what the sleep ring used to compute',
  Math.abs(pcRingArcFn(92) - 2 * Math.PI * 92 * 0.75) < 1e-9);
check('the marker angle matches the old inline derivation',
  Math.abs(pcRingAngleFn(0.4) - (135 + 270 * 0.4)) < 1e-9);
check('the upright tick keeps its quarter turn',
  Math.abs(pcRingRotateFn(0.4) - (135 + 270 * 0.4 + 90)) < 1e-9);
check('the marker angle is clamped to the ring',
  pcRingAngleFn(-1) === 135 && pcRingAngleFn(2) === 405);
/* The hypnogram and the temperature graph are NOT shared: they are different
   pictures of the same data, and folding them would change how v1 looks. */
check('the divergent renderers were left alone deliberately',
  fs.readFileSync(new URL('../src/05-shared.js', import.meta.url),'utf8')
    .includes('different pictures of the same data'));

/* ---------------------------------------------- section reconciliation -- */
/* The whole point of patching is that an unchanged section is not touched,
   so the interesting assertions are about writes that do NOT happen. The
   stub DOM answers null to everything, which would let every one of these
   pass vacuously — hence the MiniNode defined at the top. */
const savedDoc = globalThis.document;
globalThis.document = { createElement: () => new MiniNode() };

const shrec = new SH();
shrec.setConfig({ sections: [{ type: 'quick', key: 'q', tiles: [] }] });
const col = new MiniNode();
shrec.shadowRoot = { getElementById: (id) => (id === 'ps-col' ? col : null), querySelectorAll: () => [] };

shrec._patchSections([
  { key: 'a', html: '<i>A</i>', open: false },
  { key: 'b', html: '<i>B</i>', open: false },
]);
check('sections mount in config order', col.kids.map((n) => n.dataset.sect).join(',') === 'a,b');
const [nodeA, nodeB] = col.kids;
const writesA = nodeA.writes;

shrec._patchSections([
  { key: 'a', html: '<i>A</i>', open: false },
  { key: 'b', html: '<i>B2</i>', open: false },
]);
check('an unchanged section is not rewritten', nodeA.writes === writesA);
check('a changed section is rewritten in place', nodeB._html === '<i>B2</i>' && col.kids[1] === nodeB);
check('identical nodes are kept, not recreated', col.kids[0] === nodeA);

shrec._patchSections([{ key: 'b', html: '<i>B2</i>', open: true }]);
check('a section that stops rendering is removed', col.kids.length === 1 && col.kids[0] === nodeB);
check('the open class follows the open key', nodeB.className === 'ps-sect open');
check('removing a neighbour does not rewrite the survivor', nodeB._html === '<i>B2</i>');

shrec._patchSections([
  { key: 'c', html: '<i>C</i>', open: false },
  { key: 'b', html: '<i>B2</i>', open: false },
]);
check('a returning section lands in its configured slot',
  col.kids.map((n) => n.dataset.sect).join(',') === 'c,b');

/* _patch is the same contract for the four fixed slots. */
const slot = new MiniNode();
shrec.shadowRoot = { getElementById: () => slot, querySelectorAll: () => [] };
shrec._patch('ps-stat', '<b>x</b>');
const w1 = slot.writes;
shrec._patch('ps-stat', '<b>x</b>');
check('an identical slot write is skipped', slot.writes === w1);
shrec._patch('ps-stat', '<b>y</b>');
check('a differing slot write lands', slot.writes === w1 + 1 && slot._html === '<b>y</b>');

/* The sheet slot is the one that has to give something back after the write.
   `.ps-sheet` IS the scroll container, so replacing the slot's innerHTML puts
   an open sheet back at the top — which is how arming the deep clean scrolled
   its own confirming tap off the screen. */
const mkSheetSlot = () => {
  const sl = new MiniNode();
  let sheet = null;
  Object.defineProperty(sl, 'innerHTML', {
    get() { return this._html; },
    /* A fresh node each write, exactly as innerHTML gives one. */
    set(v) { this._html = v; this.writes++; sheet = v ? { scrollTop: 0 } : null; },
  });
  sl.querySelector = (sel) => (sel === '.ps-sheet' ? sheet : null);
  return sl;
};
const shsl = mkSheetSlot();
shrec.shadowRoot = { getElementById: (id) => (id === 'ps-sheetslot' ? shsl : null), querySelectorAll: () => [] };
shrec._sheet = 'crew';
shrec._patchSheet('<div class="ps-sheet">A</div>');
const w2 = shsl.writes;
shrec._patchSheet('<div class="ps-sheet">A</div>');
check('an identical sheet write is skipped', shsl.writes === w2);
shsl.querySelector('.ps-sheet').scrollTop = 240;
shrec._patchSheet('<div class="ps-sheet">B</div>');
check('the sheet keeps its scroll position across a patch',
  shsl.writes === w2 + 1 && shsl.querySelector('.ps-sheet').scrollTop === 240);
shsl.querySelector('.ps-sheet').scrollTop = 180;
shrec._sheet = 'lights';
shrec._patchSheet('<div class="ps-sheet">C</div>');
check('a DIFFERENT sheet opens at the top, not at its predecessor\'s offset',
  shsl.querySelector('.ps-sheet').scrollTop === 0);
shrec._sheet = null;
shrec._patchSheet('');
check('closing the sheet does not throw looking for a node that is gone',
  shsl.querySelector('.ps-sheet') === null);

/* A method can be complete and never called. There are FOUR render paths that
   write the sheet slot — the column, Systems, Health and the desk — and one of
   them still calling _patch directly would keep the bug alive on that surface
   with everything else fixed. */
check('every render path writes the sheet through _patchSheet', (() => {
  const files = ['70-shell-core.js', '77-shell-systems.js', '78c-shell-health.js', '80-desk-core.js'];
  return files.every((f) => {
    const body = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    if (/_patch\("p[sd]-sheetslot", this\._sheetHtml/.test(body)) return false;
    return body.includes('this._patchSheet(this._sheetHtml(faults));');
  });
})());

globalThis.document = savedDoc;
/* A horizontal scroller inside a vertical page always loses the axis lock, so
   there should be none left: everything wraps or grids instead. */
check('the music room strip wraps rather than scrolling', /\.ps-mroom \{[^}]*flex-wrap: wrap/.test(shs) && !/\.ps-mroom \{[^}]*overflow-x/.test(shs));
check('the schedule tabs wrap rather than scrolling', /\.ps-tabs \{[^}]*flex-wrap: wrap/.test(shs) && !/\.ps-tabs \{[^}]*overflow-x/.test(shs));
check('the rooms strip is a grid rather than a scroller', /\.ps-rstrip \{[^}]*display: grid/.test(shs) && !/\.ps-rstrip \{[^}]*overflow-x/.test(shs));
/* One deliberate exception, added 2026-08-09: the weather section's hourly strip.
 *
 * The three above wrap or grid because nothing was lost by it — a room is a room
 * wherever it sits on the line. A TIME AXIS that wraps is two axes, and the eye
 * reads the wrap as a jump backwards in time, so the hours scroll instead. It
 * follows the rule that made purdy-rooms-card's strip work for a year: plain
 * flex + overflow-x and NO touch-action. See the .ps-wxhrs assertions. */
check('the only horizontal scroller in the view is the hourly strip', (() => {
  const scrollers = (shs.match(/\.ps-[a-z-]+ \{[^}]*overflow-x: auto/g) || [])
    .map((m) => /^\.([a-z-]+)/.exec(m)[1]);
  return scrollers.length === 1 && scrollers[0] === 'ps-wxhrs';
})());
check('a cancelled slider gesture releases the repaint lock', src.includes('would leave _dragging stuck'));
check('sheet has a taller schedule variant', shs.includes('.ps-sheet.tall'));

const shsh = new SH();
shsh.setConfig({ attention: [{ entity: 'x.y', state: 'on', severity: 'warn', title: 'T' }],
  sections: [{ type: 'climate', key: 'clim', goal: 'climate.g', schedule: { api: 'gttc' } }] });
shsh._hass = { states: { 'climate.g': { state: 'cool', attributes: {} } } };
check('no sheet renders while none is open', shsh._sheetHtml([]) === '');
shsh._sheet = 'schedule';
check('schedule opens in its own sheet', /ps-sheet tall/.test(shsh._sheetHtml([])));
check('schedule sheet is not in the climate body', !/ps-sheet/.test(shsh._secClimate(shsh._config.sections[0])));
check('climate body offers a schedule button', /data-sheet="schedule"/.test(shsh._secClimate(shsh._config.sections[0])));
shsh._sheet = 'alerts';
check('alert sheet stays empty with no faults', shsh._sheetHtml([]) === '');
check('alert sheet renders faults', /ps-ar/.test(shsh._sheetHtml([{ severity: 'warn', title: 'T', detail: 'd', entity: 'x.y' }])));

check('volume slider styles present', shs.includes('.ps-vol::-webkit-slider-thumb'));
check('mini bar is tappable', /\.ps-mini \{[^}]*cursor: pointer/.test(shs));

/* --------------------------------------------------- design system, v1.28 --
 * Seventeen font sizes, fifteen radii and thirteen white-alpha fills had
 * accumulated, most within half a pixel or two percent of a neighbour. Those
 * differences do not read as hierarchy, only as inconsistency — so the scales
 * live in PC_TOKENS and rules pick a step rather than inventing one. */
check('the type and radius scales are published as tokens',
  /--pc-fs-micro:/.test(src) && /--pc-fs-2xl:/.test(src) &&
  /--pc-r-sm:/.test(src) && /--pc-r-pill:/.test(src) && /--pc-fill-2:/.test(src));
/* --------------------------------------------------------- the built file --
 * The comments are 27% of a 1MB file a phone downloads before it can draw. They
 * stay in src/ and do not ship. Everything above this line already proves the
 * stripped bundle BEHAVES, because it is the thing being eval'd — these pin the
 * contract of the strip itself.
 */
check('the shipped bundle carries no JS comment blocks', (() => {
  /* Template literals keep theirs — the CSS inside them is string content and is
     deliberately left byte-identical — so look only outside them. Crudely: the
     long prose blocks that open every source file are gone. */
  return !bundle.includes('only a render against live data caught')
      && !bundle.includes('mouse: hover, no gesture to fight')
      && src.includes('mouse: hover, no gesture to fight');
})());
check('the strip leaves CSS inside template literals alone', (() => {
  /* These four live inside the styles template literals. They are string content
     the browser parses, not comments the parser skips, and taking them would
     mean rewriting what ships to save 8% — the wrong side of that trade. */
  const inCss = [
    'The horizon the dock rests on',
    'dvh, not vh. vh is the LARGE viewport',
    'Measured from the real dock after every render',
    'Hit expansion. Every round control on this screen',
  ];
  return inCss.every((t) => bundle.includes(t) && src.includes(t));
})());
check('the strip does take the comments around the code', (() => {
  /* The counterpart: these sit in code context and must be gone, or the check
     above is passing because nothing was stripped at all. */
  const inCode = [
    'pcNum(...) || 0',
    'mouse: hover, no gesture to fight',
    'THE ONE CARD WHOSE SILENCE IS A CLAIM',
  ];
  return inCode.every((t) => src.includes(t) && !bundle.includes(t));
})());
check('the strip keeps line numbers aligned with src/', (() => {
  /* Newlines inside a block comment are preserved, so a stack trace from a phone
     still points at the right line of the concatenated source — offset only by
     the banner the build prepends. */
  const find = (s, needle) => s.split('\n').findIndex((l) => l.includes(needle));
  const banner = find(bundle, 'const PC_VERSION');       // first line of real code
  const offsets = ['const PS_SCRUB_STOPS', 'const PD_BORROW', 'function pcRingArc']
    .map((needle) => find(bundle, needle) - find(src, needle));
  return banner > 0 && offsets.every((o) => o === banner - find(src, 'const PC_VERSION'));
})());
check('the shipped bundle still says what it is', () =>
  /^\/\* Purdy Cards v\d+\.\d+\.\d+ — https:\/\/github\.com/.test(bundle));
check('a regex literal survived the strip', () =>
  /replace\(\/\[\^a-z0-9\]\+\/g/.test(bundle));
check('the version survived and matches src/', () => {
  const v = (s) => (/const PC_VERSION = "([^"]+)"/.exec(s) || [])[1];
  return !!v(bundle) && v(bundle) === v(src);
});
check('every element still registers from the stripped bundle',
  ['climate-panel-card','sleep-panel-card','purdy-shell-card','purdy-desk-card',
   'purdy-header-card','purdy-attention-card','purdy-music-card','purdy-remote-card']
    .every((n) => !!defined[n]));

/* A friendly name is authored in Home Assistant and interpolated straight into
   innerHTML. 445 sites went through psEsc and eight did not — not an attack
   surface on a personal dashboard, but an `&` in a room name renders wrong, and
   the eight were the only gap in an otherwise complete pass. */
check('no friendly name reaches markup unescaped', (() => {
  const bare = (src.match(/\$\{[^{}]*pcName\([^{}]*\}/g) || [])
    .filter((m) => !/p[cs]Esc\(/.test(m));
  return bare.length === 0;
})());

/* Skyline moved --pc-cool and every text colour followed, because they read the
   token. The forty-odd translucent BACKGROUNDS were channel literals of the old
   cool, so every "on" chip wore a tint one hue off its own text. A hex cannot
   take an alpha inside a variable, so the channels are their own token — and
   nothing may spell a brand colour out in channels again. */
check('the cool is published as channels as well as a hex',
  /--pc-cool: #56D4E4/.test(src) && /--pc-cool-rgb: 86, 212, 228/.test(src));
check('the panel tint derives from the cool rather than repeating it',
  /--pc-tint: rgba\(var\(--pc-cool-rgb\)/.test(src));
check('no stranded copy of the pre-Skyline cool survives', (() => {
  /* Comments legitimately name the old value while explaining the move; CSS
     must not. Strip block comments before looking. */
  const css = src.replace(/\/\*[\s\S]*?\*\//g, '');
  return !/77\s*,\s*208\s*,\s*225/.test(css) && !/4dd0e1/i.test(css);
})());
check('the aurora accent is only ever a token or its own fallback', (() => {
  const css = src.replace(/\/\*[\s\S]*?\*\//g, '');
  /* Two spellings are legitimate: the declaration itself, and a var() fallback
     naming the same value. Anything else is a third copy to keep in sync. */
  const ok = /--pc-aur-b: *#8B7CFF/.test(css);
  const stray = (css.match(/#8B7CFF/gi) || []).filter((_, i, all) => all.length > 0);
  const accounted = (css.match(/--pc-aur-b: *#8B7CFF/gi) || []).length
    + (css.match(/var\(--[a-z-]*aur-b, *#8B7CFF\)/gi) || []).length;
  return ok && stray.length === accounted;
})());

check('the shell sizes itself from the scale, not from loose pixels', (() => {
  const loose = (shs.match(/font-size: *[0-9.]+px/g) || [])
    .filter((d) => !/: *16px/.test(d));   // 16px on fields is deliberate, see below
  return loose.length === 0;
})());
check('form fields stay at 16px so iOS does not zoom the view',
  /\.ps-sform input \{[^}]*font-size: 16px/.test(shs) &&
  /\.ps-sbox input \{[^}]*font-size: 16px/.test(shs));
check('no selector is declared twice', (() => {
  const seen = {}; const dupes = [];
  (shs.match(/^ *\.[a-z0-9-]+ \{/gm) || []).forEach((m) => {
    const k = m.trim();
    if (seen[k]) dupes.push(k); else seen[k] = 1;
  });
  return dupes.length === 0;
})());

/* The smallest text was also the faintest: #606b79 measures 3.6:1 on the
   ground, below the 4.5:1 floor, and it coloured every 9px uppercase label. */
check('the dimmest text colour clears the contrast floor', (() => {
  const hex = (/--ps-dim: *#([0-9a-f]{6})/i.exec(shs) || [])[1];
  if (!hex) return false;
  const lin = (c) => { const s = parseInt(c, 16) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * lin(hex.slice(0, 2)) + 0.7152 * lin(hex.slice(2, 4)) + 0.0722 * lin(hex.slice(4, 6));
  /* 0.00666 = the LIGHTEST base stop across the four sky palettes (#171017,
     the dawn horizon) — the floor must hold on the ground least in its
     favour, and the darker skies only raise the ratio. */
  return (L + 0.05) / (0.00666 + 0.05) >= 4.5;
})());

/* Every round control drew at 19–36px. The target grows behind the paint so
   nothing on screen moves. */
check('small round controls carry a hit expander',
  /\.ps-step::after[^{]*\{[^}]*inset: -11px/.test(shs.replace(/\n/g, ' ')) ||
  /\.ps-step::after/.test(shs) && /inset: -11px -4px/.test(shs));
['ps-step', 'ps-knob', 'ps-x', 'ps-link', 'ps-prx', 'ps-npb'].forEach((c) => {
  check(`  .${c} is in the hit-expansion list`, new RegExp('\\.' + c + '::after').test(shs));
});

/* The dock is 65px alone and ~124px with a now-playing bar, before the safe
   area. A fixed reservation hid the tail of the column under it, and put every
   sheet's bottom edge behind the mini bar. */
check('the dock measures itself', /_reserve\(\)/.test(shellSrc) && /offsetHeight/.test(shellSrc));
check('_render calls _reserve, it is not merely defined',
  /this\._reserve\(\);/.test(shellSrc));
/* A sticky dock reserves its own room, so :host no longer pads for it — but
   .ps-sheet is still fixed and still has to clear a dock that grows by the
   now-playing bar, so the measurement still has exactly one consumer. */
check('the sheet still clears the measured dock',
  /--ps-sheetbot: calc\(var\(--ps-dockh\)/.test(shs) && /bottom: var\(--ps-sheetbot\)/.test(shs));
/* A vh cap measures the whole viewport and knows nothing about the offset the
   sheet is sitting on, so 80vh over a 181px bottom hung the header 12px above
   the top of the screen. Every sheet cap must also be bounded by the room that
   is actually left, and no cap may be a bare vh. */
check('every sheet cap is bounded by the room left above the dock',
  [...shs.matchAll(/\.ps-sheet[^{]*\{[^}]*?max-height: ([^;]+);/g)]
    .every((m) => /min\(\s*\d+vh\s*,\s*calc\(var\(--ps-sheettop\)/.test(m[1])));
check('the room left above the dock discounts the status bar',
  /--ps-sheettop: calc\(100dvh - var\(--ps-sheetbot\) - env\(safe-area-inset-top/.test(shs));
/* vh is the LARGE viewport, so on a phone it is taller than the scrollport and
   the surplus is dead height you can scroll into past the end of the column. */
check('the host reserves the DYNAMIC viewport, not the large one',
  /min-height: 100dvh;/.test(shs) && !/min-height: 100vh;/.test(shs));
check('host padding no longer double-reserves the dock height',
  !/padding: 6px 6px calc\(var\(--ps-dockh\)/.test(shs));
check('the reserved height survives a DOM with no layout', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  s.shadowRoot = { getElementById: () => ({}) };      // no offsetHeight
  s._reserve();
  return true;                                        // must not throw
})());
const shm = new SH();
shm.setConfig({ now_playing: { players: [{ entity: 'media_player.a', name: 'Kitchen' }] },
  sections: [{ type: 'music', key: 'music', default_player: 'media_player.a',
    players: [{ entity: 'media_player.a', name: 'Kitchen' }, { entity: 'media_player.b', name: 'Living' }] }] });
shm._hass = { states: {
  'media_player.a': { state: 'playing', attributes: { app_id: 'music_assistant', media_title: 'Dance Mode', media_artist: 'Bluey', volume_level: 0.2 } },
  'media_player.b': { state: 'idle', attributes: { app_id: 'music_assistant', volume_level: 0.55 } } } };
check('music section links to the control sheet', /data-sheet="music"/.test(shm._secMusic(shm._config.sections[0])));
shm._sheet = 'music';
const mh = shm._sheetHtml([]);
check('music sheet has transport controls', /data-mpc="media_next_track"/.test(mh) && /data-mpc="media_stop"/.test(mh));
check('music sheet has a main volume slider', /data-vol="media_player.a"/.test(mh));
check('music sheet shows the real volume', /value="20"/.test(mh));
check('music sheet gives every room its own volume', /data-vol="media_player.b"/.test(mh) && /value="55"/.test(mh));
check('music sheet marks the active room', /ps-vrow on/.test(mh));
check('a drag suppresses the repaint that would drop the slider', (() => {
  shm._dragging = true; shm.shadowRoot.innerHTML = 'KEEP'; shm._render();
  const held = shm.shadowRoot.innerHTML === 'KEEP'; shm._dragging = false; return held;
})());

// ---- parity with the original view ----
const NOW_S = Math.floor(Date.now() / 1000);
const shp = new SH();
shp.setConfig({
  dismiss_store: 'input_text.dis', dismiss_hours: 12, log_to: 'todo.log',
  attention: [{ key: 'lit', entity: 'vacuum.l', state: 'error', severity: 'critical', title: 'Litter' }],
  sections: [
    { type: 'tv', key: 'tv', title: 'TV', tvs: [
      { name: 'Living', media_player: 'media_player.tv', app_sensor: 'sensor.app', remote: 'remote.tv' }] },
    { type: 'climate', key: 'clim', goal: 'climate.g',
      hold: { remaining: 'sensor.rem', cancel_service: 'gttc.cancel_override' },
      schedule: { api: 'gttc' } },
  ],
});
check('shell watches the dismissal store', shp._watched.includes('input_text.dis'));
check('shell watches tv entities', shp._watched.includes('media_player.tv') && shp._watched.includes('sensor.app'));

shp._hass = { states: {
  'vacuum.l': { state: 'error', attributes: {}, last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
  'input_text.dis': { state: '', attributes: {} },
  'media_player.tv': { state: 'off', attributes: {} },
  'sensor.app': { state: 'Netflix', attributes: {} },
  'sensor.rem': { state: '0', attributes: {} },
  'climate.g': { state: 'cool', attributes: {} },
} };
check('a raised fault shows while undismissed', shp._faults().length === 1);
check('raised rows carry a key and a fire time', shp._raised()[0].key === 'lit' && shp._raised()[0].firedAt > 0);

shp._hass.states['input_text.dis'] = { state: 'lit:' + (NOW_S - 60), attributes: {} };
check('a dismissal hides the row', shp._faults().length === 0);
shp._hass.states['input_text.dis'] = { state: 'lit:' + (NOW_S - 1200), attributes: {} };
check('a re-fire brings the row back', shp._faults().length === 1);
shp._hass.states['input_text.dis'] = { state: 'lit:' + (NOW_S - 13 * 3600), attributes: {} };
check('dismiss_hours caps how long a stale row hides', shp._faults().length === 1);

/* --- a rule whose sensor has gone dark ------------------------------------
   _ruleHit is false for missing / unavailable / unknown, which is right as a
   predicate and wrong as a fault list: the row leaves the sheet and the header
   chip reads "All clear" because nothing is raised. Same argument _raised
   already makes about the server's faults being two taps inside a mode. */
const mkDark = (cfg) => {
  const s = new SH();
  s.setConfig({ dismiss_store: 'input_text.dis', sections: [], ...cfg });
  s._hass = { states: {
    'vacuum.l': { state: 'unavailable', attributes: {}, last_changed: new Date((NOW_S - 300) * 1000).toISOString() },
    'input_text.dis': { state: '', attributes: {} },
  } };
  return s;
};
const rule = { key: 'lit', entity: 'vacuum.l', state: 'error', severity: 'critical', title: 'Litter' };

const dkOff = mkDark({ attention: [rule] });
check('a dark rule is silent without watch_stale', dkOff._faults().length === 0);

const dkOn = mkDark({ watch_stale: true, attention: [rule] });
const dkRows = dkOn._faults();
check('watch_stale raises the dark rule', dkRows.length === 1 && dkRows[0].key === 'st:lit');
check('the dark row says why', /not reporting · unavailable/.test(dkRows[0].detail));
check('the dark row is info, not the rule severity', dkRows[0].severity === 'info');
check('the dark row fires at last_changed', dkRows[0].firedAt === NOW_S - 300);

/* The `st:` prefix is the point: acknowledging that a sensor is dark is a
   different act from acknowledging the fault it would have reported. */
dkOn._hass.states['input_text.dis'] = { state: 'lit:' + (NOW_S - 60), attributes: {} };
check('a fault dismissal does not silence the dark row', dkOn._faults().length === 1);
dkOn._hass.states['input_text.dis'] = { state: 'st:lit:' + (NOW_S - 60), attributes: {} };
check('the dark row dismisses on its own key', dkOn._faults().length === 0);

/* An entity gone from the registry has no last_changed. Returning 0 would put
   it in the trap the _firedAt comment documents — every dismissal is newer than
   0, so the row would hide forever rather than for dismiss_hours. */
const dkGone = mkDark({ watch_stale: true, attention: [rule] });
delete dkGone._hass.states['vacuum.l'];
const goneRow = dkGone._faults()[0];
check('a missing entity raises too', goneRow && goneRow.key === 'st:lit');
check('a missing entity says it is not in HA', /not in Home Assistant/.test(goneRow.detail));
check('a missing entity gets a non-zero firedAt', goneRow.firedAt >= NOW_S);
check('a missing entity offers no more-info target', goneRow.entity === null);

/* Forgotten on recovery, or a sensor that dies again next week carries its
   first disappearance and last week's dismissal still hides it. */
const stamped = dkGone._staleAt['st:lit'];
dkGone._hass.states['vacuum.l'] = { state: 'docked', attributes: {}, last_changed: new Date().toISOString() };
dkGone._faults();
check('the shell forgets the stamp on recovery', stamped > 0 && dkGone._staleAt['st:lit'] === undefined);

check('watch:false overrides the shell default', (() => {
  const s = mkDark({ watch_stale: true, attention: [{ ...rule, watch: false }] });
  return s._faults().length === 0;
})());
check('watch:true works without the shell default', (() => {
  const s = mkDark({ attention: [{ ...rule, watch: true }] });
  return s._faults().length === 1;
})());

/* A regex rule cannot miss an id that left the registry, but a member going
   dark is filtered out silently — eleven batteries with one unavailable read as
   ten healthy batteries. */
check('a shell group rule notices a dark member', (() => {
  const s = new SH();
  s.setConfig({ watch_stale: true, sections: [],
    attention: [{ key: 'bat', match: 'battery_low$', state: 'on', title: 'low batteries' }] });
  s._hass = { states: {
    'binary_sensor.a_battery_low': { state: 'on', attributes: { friendly_name: 'Hall' }, last_changed: new Date().toISOString() },
    'binary_sensor.b_battery_low': { state: 'unavailable', attributes: { friendly_name: 'Office' } },
  } };
  const rows = s._raised();
  return rows.some((r) => r.key === 'st:bat' && /1 not reporting/.test(r.title))
      && rows.some((r) => r.key === 'bat' && /1 low batteries/.test(r.title));
})());

/* A server fault's sensor going dark is the same fact about the same array. The
   stale pass has to walk srv.faults, not _serverFaults(), because the latter
   has already filtered out exactly what it is looking for. */
check('a dark server fault raises as well', (() => {
  const s = new SH();
  s.setConfig({ watch_stale: true, sections: [],
    server: { name: 'S', prefix: 's', faults: [
      { entity: 'sensor.s_disk1', above: 90, label: 'Disk 1', severity: 'critical' }] } });
  s._hass = { states: { 'sensor.s_disk1': { state: 'unavailable', attributes: {}, last_changed: new Date().toISOString() } } };
  const rows = s._raised();
  return rows.length === 1 && rows[0].key === 'st:sv:disk1' && /not reporting/.test(rows[0].detail);
})());

/* --- a key with a colon in it --------------------------------------------
   `pair.split(":")` then `bits[1]` assumed a key with no colon, and the keys
   have carried one since the server's faults were folded into _raised. So
   `sv:disk1:1755000000` read back as key "sv" with epoch NaN and was dropped —
   dismissing a server fault wrote a good entry the read side threw away, and
   the row came back. Permanent, and only on the rows from the array. */
check('a prefixed key survives the dismissal store', (() => {
  const s = new SH();
  s.setConfig({ dismiss_store: 'input_text.dis', sections: [], attention: [] });
  s._hass = { states: { 'input_text.dis': { state: 'sv:disk1:1755000000|st:lit:1755000001|plain:1755000002', attributes: {} } } };
  const d = s._dismissals();
  return d['sv:disk1'] === 1755000000 && d['st:lit'] === 1755000001 && d['plain'] === 1755000002;
})());
check('a server fault can actually be dismissed', (() => {
  const s = new SH();
  s.setConfig({ dismiss_store: 'input_text.dis', sections: [],
    server: { name: 'S', prefix: 's', faults: [
      { entity: 'sensor.s_disk1', above: 90, label: 'Disk 1', severity: 'critical' }] } });
  s._hass = { states: {
    'sensor.s_disk1': { state: '92.8', attributes: {}, last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
    'input_text.dis': { state: 'sv:disk1:' + (NOW_S - 60), attributes: {} },
  } };
  return s._faults().length === 0;
})());
check('a malformed pair is dropped, not read as epoch zero', (() => {
  const s = new SH();
  s.setConfig({ dismiss_store: 'input_text.dis', sections: [], attention: [] });
  s._hass = { states: { 'input_text.dis': { state: 'nocolon|:9|trailing:', attributes: {} } } };
  return Object.keys(s._dismissals()).length === 0;
})());

/* The attention card's own store had the same shape, plus a truncation that cut
   mid-token — so the corrupted entry was the newest one, i.e. the dismissal you
   had just made. Whole pairs, oldest dropped first. */
check('the attention store drops whole pairs, oldest first', (() => {
  const c = new A();
  c.setConfig({ dismiss_store: 'input_text.d', rules: [] });
  const calls = [];
  c._hass = { states: {}, callService: (d, s, data) => calls.push(data.value) };
  const map = {};
  for (let i = 0; i < 40; i++) map['keyname' + i] = 1755000000 + i;
  c._writeDismissals(map);
  const val = calls[0];
  return val.length <= 255
      && val.split('|').every((p) => /^keyname\d+:\d{10}$/.test(p))
      && val.includes('keyname39:')            // the newest survived
      && !val.includes('keyname0:');           // the oldest was dropped
})());
check('the attention store round-trips a prefixed key', (() => {
  const c = new A();
  c.setConfig({ dismiss_store: 'input_text.d', rules: [] });
  c._hass = { states: { 'input_text.d': { state: 'st:lit:1755000000', attributes: {} } }, callService(){} };
  return c._dismissals()['st:lit'] === 1755000000;
})());

/* The server key was derived in two places and had to agree exactly, or a
   dismissal would land on the fault and not on its stale twin. */
check('the server key is derived in one place', (() => {
  const s = new SH();
  s.setConfig({ sections: [], server: { name: 'S', prefix: 's', faults: [] } });
  return s._serverKey({ label: 'Disk 1', entity: 'sensor.x' }) === 'disk1'
      && s._serverKey({ key: 'explicit', label: 'Disk 1' }) === 'explicit';
})());
/* --- affordances: a door is not an expand -------------------------------- */
/* The named worst friction was "not tappable" — which is a complaint about not
   knowing you MAY press, not about what happens when you do. A header that
   entered a mode or opened a sheet drew nothing at all, on a card where nearly
   everything else responds to a press, so the row read as a caption and the
   page behind it was undiscoverable. The cue must not be the chevron: a
   chevron promises the thing below unfolds in place, and these replace the
   screen or slide a sheet over it. */
check('a door header draws the door glyph and never the chevron', (() => {
  const s = new SH();
  s.setConfig({ sections: [] });
  const mode = s._head({ key: 'a', title: 'Body' }, '', { mode: 'health' });
  const sheet = s._head({ key: 'b', title: 'Weather' }, '', { sheet: 'wx' });
  return /ps-dv/.test(mode) && !/ps-cv/.test(mode) && /data-mode="health"/.test(mode)
    && /ps-dv/.test(sheet) && !/ps-cv/.test(sheet) && /data-sheet="wx"/.test(sheet);
})());

check('an expanding header keeps the chevron and is not a door', (() => {
  const s = new SH();
  s.setConfig({ sections: [] });
  const h = s._head({ key: 'a', title: 'Baby' }, '');
  return /ps-cv/.test(h) && !/ps-dv/.test(h) && /data-open="a"/.test(h);
})());

check('a fixed header promises nothing, because it does nothing', (() => {
  /* expandable: false is the one header that legitimately has no cue — it is
     not a button at all, so a glyph would be the false affordance. */
  const s = new SH();
  s.setConfig({ sections: [] });
  const h = s._head({ key: 'a', title: 'Now playing', expandable: false }, '');
  return !/ps-cv/.test(h) && !/ps-dv/.test(h) && !/<button/.test(h);
})());

check('malformed dismissal store is ignored, not fatal', (() => {
  shp._hass.states['input_text.dis'] = { state: 'unknown', attributes: {} };
  return Object.keys(shp._dismissals()).length === 0;
})());

/* --- dismissing is optimistic ------------------------------------------- */
/* The write goes to an input_text and the re-render reads that same
   input_text straight back, so the row stayed on screen until HA echoed —
   reported as "kinda slow to remove notifs". Same shape as the setpoint, and
   the shell had already solved that one with _optGoal. */
const mkDis = () => {
  const s = new SH();
  s.setConfig({
    dismiss_store: 'input_text.dis', dismiss_hours: 12,
    attention: [{ key: 'lit', entity: 'vacuum.l', state: 'error',
      severity: 'critical', title: 'Litter' }],
    sections: [],
  });
  const calls = [];
  s._hass = {
    states: {
      'vacuum.l': { state: 'error', attributes: {},
        last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
      'input_text.dis': { state: '', attributes: {} },
    },
    callService: (...a) => calls.push(a),
  };
  s._render = () => {};
  return [s, calls];
};

check('the row goes on the tap, before HA has echoed the write', (() => {
  const [s, calls] = mkDis();
  if (s._faults().length !== 1) return false;
  s._dismiss(s._raised()[0]);
  /* The store still holds the OLD value — this is the exact state the card
     was rendering from, and the row used to survive it. */
  return s._hass.states['input_text.dis'].state === ''
    && calls.length === 1 && s._faults().length === 0;
})());

check('the optimistic dismissal yields once the store agrees', (() => {
  const [s, calls] = mkDis();
  s._dismiss(s._raised()[0]);
  /* Echo back exactly what was written, which is what HA does. */
  s._hass.states['input_text.dis'] = { state: calls[0][2].value, attributes: {} };
  s._dismissals();
  /* Nothing held locally any more: the real state is now doing the work. */
  return s._disOpt === null && s._faults().length === 0;
})());

check('an optimistic dismissal EXPIRES so a lost write shows the truth', (() => {
  /* Without the expiry a call that never landed would hide a live fault for
     as long as the page stayed open — the failure mode _optGoal's 12s exists
     to prevent, and the reason this is a hold rather than a mute. */
  const [s] = mkDis();
  s._dismiss(s._raised()[0]);
  if (s._faults().length !== 0) return false;
  Object.keys(s._disOpt).forEach((k) => { s._disOpt[k].until = Date.now() - 1; });
  return s._faults().length === 1 && s._disOpt === null;
})());

check('one optimistic dismissal does not hide a different rule', (() => {
  const s = new SH();
  s.setConfig({
    dismiss_store: 'input_text.dis', dismiss_hours: 12,
    attention: [
      { key: 'lit', entity: 'vacuum.l', state: 'error', severity: 'critical', title: 'Litter' },
      { key: 'wsh', entity: 'input_select.w', state: 'Finished', severity: 'warn', title: 'Washer' },
    ],
    sections: [],
  });
  s._hass = { states: {
    'vacuum.l': { state: 'error', attributes: {}, last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
    'input_select.w': { state: 'Finished', attributes: {}, last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
    'input_text.dis': { state: '', attributes: {} },
  }, callService: () => {} };
  s._render = () => {};
  const rows = s._raised();
  s._dismiss(rows.find((r) => r.key === 'lit'));
  const left = s._faults();
  return left.length === 1 && left[0].key === 'wsh';
})());

/* A NUMERIC group rule — five consumables all below a threshold. _firedAt's
   group branch compared every member against the string "on", which only ever
   made sense for a boolean rule: a numeric one matched nothing, came back 0,
   and a dismissal is always newer than 0. Dismissing it would have hidden the
   row forever instead of for dismiss_hours. */
const shwear = new SH();
shwear.setConfig({
  dismiss_store: 'input_text.dis', dismiss_hours: 12,
  attention: [{ key: 'wear', match: '^sensor\\.jeeves_.*_left$', below: 20,
    severity: 'warn', title: 'consumables low' }],
  sections: [{ type: 'people', key: 'p', people: [] }],
});
shwear._hass = { states: {
  'sensor.jeeves_filter_left': { state: '14', attributes: { friendly_name: 'Jeeves Filter Left' },
    last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
  'sensor.jeeves_main_brush_left': { state: '57', attributes: { friendly_name: 'Jeeves Main Brush Left' },
    last_changed: new Date((NOW_S - 600) * 1000).toISOString() },
  'input_text.dis': { state: '', attributes: {} },
} };
check('a numeric group rule fires on the members below the threshold',
  shwear._raised().length === 1 && shwear._raised()[0].title === '1 consumables low');
check('a numeric group rule reports a real fire time, not 0',
  shwear._raised()[0].firedAt > NOW_S - 3600);
shwear._hass.states['input_text.dis'] = { state: 'wear:' + (NOW_S - 60), attributes: {} };
check('a numeric group rule can be dismissed', shwear._faults().length === 0);
shwear._hass.states['input_text.dis'] = { state: 'wear:' + (NOW_S - 1200), attributes: {} };
check('and comes back when it re-fires — it is not hidden forever',
  shwear._faults().length === 1);

// the store is a 255-char input_text, so the oldest keys must be dropped
let written = null;
shp._hass.callService = (d, sv, data) => { written = data.value; };
const big = {};
for (let i = 0; i < 60; i++) big['key' + i] = NOW_S - i;
shp._writeDismissals(big);
check('dismissal store never exceeds the 255-char cap', written.length <= 255);
check('dismissal store keeps the newest keys', written.indexOf('key0:') === 0);

check('tv section hides when every set is off', shp._secTv(shp._config.sections[0]) === '');
shp._hass.states['media_player.tv'] = { state: 'on', attributes: {} };
const tvh = shp._secTv(shp._config.sections[0]);
check('tv section appears when a set is on', /Netflix/.test(tvh) && /data-tvoff="remote.tv"/.test(tvh));

check('hold row hides with no hold', shp._holdHtml(shp._config.sections[1]) === '');
shp._hass.states['sensor.rem'] = { state: '45', attributes: {} };
check('hold row shows the time left', /45m/.test(shp._holdHtml(shp._config.sections[1])));
shp._armed = 'hold';
check('hold cancel needs a second tap', /Tap again/.test(shp._holdHtml(shp._config.sections[1])));
shp._armed = null;

// recently listened is recorder-derived, and must not file a TV show as a track
const shr = new SH();
shr.setConfig({ sections: [{ type: 'music', key: 'music', recent_hours: 48, recent_max: 5,
  players: [{ entity: 'media_player.a', name: 'K' }] }] });
shr._hass = { states: {}, callApi: async () => [[
  { last_changed: '2026-08-05T20:00:00-04:00', attributes: { app_id: 'music_assistant', media_title: 'Old', media_artist: 'A', media_content_id: 'u:1' } },
  { last_changed: '2026-08-05T21:00:00-04:00', attributes: { app_id: 'music_assistant', media_title: 'New', media_artist: 'B', media_content_id: 'u:2' } },
  { last_changed: '2026-08-05T21:30:00-04:00', attributes: { app_id: 'music_assistant', media_title: 'New', media_artist: 'B', media_content_id: 'u:2' } },
  { last_changed: '2026-08-05T21:45:00-04:00', attributes: { app_id: 'peacock_tv', media_title: 'Ep 14', media_content_id: 'u:tv' } },
  { last_changed: '2026-08-05T19:00:00-04:00', attributes: { app_id: 'music_assistant', media_title: 'No URI', media_artist: 'C' } },
]] };
await shr._fetchRecent();
check('recent is newest first', shr._recent[0].name === 'New' && shr._recent[1].name === 'Old');
check('recent dedupes a repeated track', shr._recent.length === 2);
check('recent drops a TV app', !shr._recent.some((r) => r.name === 'Ep 14'));
check('recent drops rows with no playable uri', !shr._recent.some((r) => r.name === 'No URI'));

// search needs a config entry, and says so rather than silently returning nothing
const shq = new SH();
shq.setConfig({ sections: [{ type: 'music', key: 'music', players: [{ entity: 'media_player.a', name: 'K' }] }] });
shq._hass = { states: {} };
shq._query = 'bluey';
await shq._runSearch();
check('search without a config entry yields an empty result, not a crash',
  Array.isArray(shq._results) && shq._results.length === 0);

shq._config.sections[0].config_entry = 'ENTRY';
let svcArgs = null;
shq._hass.callService = async (d, sv, data, t, x, ret) => {
  svcArgs = { d, sv, data, ret };
  return { response: { tracks: [{ uri: 'u:t', name: 'Dance Mode', artists: [{ name: 'Bluey' }] }],
                       playlists: [{ uri: 'u:p', name: 'Mix' }] } };
};
await shq._runSearch();
check('search calls music_assistant.search with a response', svcArgs.d === 'music_assistant' && svcArgs.sv === 'search' && svcArgs.ret === true);
check('search passes the config entry', svcArgs.data.config_entry_id === 'ENTRY');
check('search flattens tracks and playlists', shq._results.length === 2 && shq._results[0].kind === 'track');
check('a track result names its artists', shq._results[0].sub === 'Bluey');
check('an unfiltered search sends no media_type', shq._mtype === 'all' && svcArgs.data.media_type === undefined);

/* A filter chip means "you already said what you wanted", so it asks Music
   Assistant for that type only and spends the whole list on it rather than
   four shallow buckets. */
shq._mtype = 'album';
shq._hass.callService = async (d, sv, data, t, x, ret) => {
  svcArgs = { d, sv, data, ret };
  return { response: { albums: Array.from({ length: 30 },
    (_, i) => ({ uri: 'u:a' + i, name: 'Album ' + i })) } };
};
await shq._runSearch();
check('a filtered search asks for that media type only',
  JSON.stringify(svcArgs.data.media_type) === JSON.stringify(['album']));
check('a filtered search gives the whole list to one type', shq._results.length === 20);
check('every filtered row is that type', shq._results.every((r) => r.kind === 'album'));
check('the filter chips render, with the current one lit',
  /data-mtype="album"[^>]*aria-pressed="true"/.test(shq._resultsHtml()));
check('a filtered list drops the per-row kind badge, since every row is that kind',
  !/ps-kind/.test(shq._resultsHtml()));
shq._mtype = 'all';

/* Search as you type. The field keeps focus, and a focused field must keep
   _dragging set or the patch destroys the input mid-word — so the results are
   written into their own container instead of going through _render. */
check('typing debounces rather than searching per keystroke', (() => {
  let ran = 0;
  const saved = shq._runSearch;
  shq._runSearch = async () => { ran += 1; };
  shq._queueSearch('b'); shq._queueSearch('bl'); shq._queueSearch('blu');
  const immediate = ran === 0;
  shq._runSearch = saved;
  clearTimeout(shq._searchT);
  return immediate;
})());
check('clearing the box drops the results without a request', (() => {
  shq._results = [{ uri: 'u', name: 'x', kind: 'track' }];
  shq._queueSearch('  ');
  return shq._results === null;
})());
check('a stale answer cannot overwrite a newer query', await (async () => {
  /* Two searches in flight; the first one to have been issued answers last. */
  let release;
  const gate = new Promise((r) => { release = r; });
  let call = 0;
  shq._query = 'slow';
  shq._hass.callService = async () => {
    call += 1;
    if (call === 1) { await gate; return { response: { tracks: [{ uri: 'u:old', name: 'Stale' }] } }; }
    return { response: { tracks: [{ uri: 'u:new', name: 'Fresh' }] } };
  };
  const first = shq._runSearch();
  const second = shq._runSearch();
  await second;
  release();
  await first;
  return shq._results.length === 1 && shq._results[0].name === 'Fresh';
})());
check('the search field is wired to the debounce, not only to Enter',
  /q\.addEventListener\("input", \(\) => this\._queueSearch/.test(shellSrc));
check('the results have their own container to be patched into',
  /id="ps-res"/.test(fs.readFileSync(new URL('../src/74-shell-alerts.js', import.meta.url), 'utf8')));
check('_paintResults is actually called, not merely defined',
  (shellSrc + fs.readFileSync(new URL('../src/73-shell-music.js', import.meta.url), 'utf8'))
    .split('_paintResults(')
    .length > 3);

/* Queueing is the row's second button. Long-press already means "save", so a
   third gesture on the same row would be one too many to remember. */
let enq = null;
shq._hass.callService = (d, sv, data) => { enq = { d, sv, data }; };
shq._enqueueUri('u:t', 'track');
check('the queue button adds rather than replacing', enq.data.enqueue === 'add');
check('queueing confirms itself, since the effect happens in another room',
  typeof shq._note === 'string' && shq._note.length > 0);
clearTimeout(shq._noteT); shq._note = null;
check('a row carries both a play and a queue control', (() => {
  const row = shq._mediaRow({ uri: 'u', name: 'T', sub: 'A', kind: 'track' }, 0, 'results');
  return /data-play="0"/.test(row) && /data-queue="0"/.test(row);
})());

/* get_queue is the only place shuffle, repeat and "up next" are visible for
   these players — the media_player attributes do not carry them. */
const shqu = new SH();
shqu.setConfig({ sections: [{ type: 'music', key: 'music', sheet_only: true,
  default_player: 'media_player.a', players: [{ entity: 'media_player.a', name: 'K' }] }] });
shqu._hass = { states: { 'media_player.a': { state: 'playing', attributes: { app_id: 'music_assistant', media_title: 'T' } } },
  callService: async () => ({ response: { 'media_player.a': {
    active: true, items: 27, current_index: 16, shuffle_enabled: true, repeat_mode: 'all',
    next_item: { media_item: { name: 'Ice Cream' } } } } }) };
await shqu._fetchQueue();
const qh = shqu._queueHtml();
check('the queue line says how far through the list it is', /17 of 27/.test(qh));
check('the queue line names what is next', /Up next · Ice Cream/.test(qh));
check('shuffle reads its state from the queue, not the entity', /id="ps-shuf"[^>]*\n?[^>]*aria-pressed="true"/.test(qh.replace(/\n\s*/g, ' ')));
check('repeat shows as on when it is not off', /id="ps-rep"[\s\S]*?class="ps-qb on"|class="ps-qb on"[^>]*id="ps-rep"/.test(qh));
check('a queue read for another room is not shown against this one', (() => {
  shqu._queue = { ...shqu._queue, entity: 'media_player.zzz' };
  return shqu._queueHtml() === '';
})());
check('a player with no queue shows no up-next line, not a wrong one', (() => {
  shqu._queue = null;
  return shqu._queueHtml() === '';
})());
check('the queue is only read while the music sheet is open', (() => {
  shqu._sheet = null; shqu._queueKey = 'stale';
  shqu._syncQueue();
  return shqu._queueKey === null;
})());
check('_syncQueue is actually called from the render tail',
  /this\._syncQueue\(\);/.test(shellSrc));

let played = null;
shq._hass.callService = (d, sv, data) => { played = { d, sv, data }; };
shq._playUri('u:p', 'playlist');
check('playing a result uses music_assistant.play_media', played.d === 'music_assistant' && played.sv === 'play_media');
check('play_media replaces the queue on the default player',
  played.data.enqueue === 'replace' &&
  JSON.stringify(played.data.entity_id) === JSON.stringify(['media_player.a']));

// schedule editing addresses the right day and carries the old times
const shs2 = new SH();
shs2.setConfig({ sections: [{ type: 'climate', key: 'clim', goal: 'climate.g', schedule: { api: 'gttc' } }] });
shs2._hass = { states: { 'climate.g': { state: 'cool', attributes: {} } } };
shs2._sched = { weekday: [{ time_start: '06:00', time_end: '20:00', target_temp: 68, cooling_temp: 72 }],
                weekend: [{ time_start: '08:00', time_end: '20:00', target_temp: 68, cooling_temp: 72 }] };
shs2._schedScope = undefined; shs2._schedDay = null;
const isWknd = new Date().getDay() === 0 || new Date().getDay() === 6;
check('schedule edits address today’s day bucket', shs2._schedDayName() === (isWknd ? 'weekend' : 'weekday'));

// An active preset overrides the base weekday/weekend lists entirely — reading
// the base lists shows a schedule the house is not actually running.
const dayNow = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][new Date().getDay()];
shs2._sched = {
  weekday: [{ time_start: '06:00', time_end: '20:00', target_temp: 68 }],
  weekend: [{ time_start: '09:00', time_end: '20:00', target_temp: 66 }],
  active_preset: 'Summer',
  presets: { Summer: { schedule: { [dayNow]: [{ time_start: '05:30', time_end: '21:00', target_temp: 70, cooling_temp: 74 }] } } },
};
check('a pinned preset is detected', shs2._activePreset() === 'Summer');
check('a pinned preset switches to per-day naming', shs2._schedDayName() === dayNow);
check('a pinned preset supplies the entries', shs2._schedEntries().length === 1 && shs2._schedEntries()[0].time_start === '05:30');
check('the base weekday list is ignored while a preset is pinned',
  shs2._schedEntries()[0].time_start !== '06:00' && shs2._schedEntries()[0].time_start !== '09:00');
check('a pinned preset is editable, because that is where GTTC writes',
  shs2._schedEditable(shs2._config.sections[0]) === true);

/* The real instance: no preset is pinned, but GTTC is running one anyway.
   The live window on the climate entity is the only reliable signal. */
shs2._sched = {
  mode: 'weekday_weekend', active_preset: null,
  weekday: [{ time_start: '00:00', time_end: '23:59', target_temp: 68, cooling_temp: null }],
  weekend: [],
  preset_labels: { home: 'Home All Day', away: 'Away' },
  presets: {
    home: { schedule: { [dayNow]: [
      { time_start: '06:00', time_end: '17:59', target_temp: 71, cooling_temp: 74, zone_id: 'z2' },
      { time_start: '20:00', time_end: '23:59', target_temp: 68, cooling_temp: 70, zone_id: 'z2' }] } },
    away: { schedule: { [dayNow]: [{ time_start: '00:00', time_end: '23:59', target_temp: 67 }] } },
  },
  zones: [{ id: 'z2', name: '2nd Floor' }],
};
shs2._hass.states['climate.g'] = { state: 'cool', attributes: { current_schedule_entry:
  { time_start: '20:00', time_end: '23:59', target_temp: 68, cooling_temp: 70, effective_temp: 70 } } };
shs2._schedScope = undefined;
check('an unpinned preset is detected from the live window', shs2._detectScope() === 'home');
check('the detected preset supplies the real daily entries', shs2._schedEntries().length === 2);
check('the single-window base fallback is not what gets shown',
  shs2._schedEntries()[0].time_start === '06:00');
/* v1.91: every write names its plan (`preset`), so a plan GTTC picked
   situationally is as editable as a pinned one. */
check('an unpinned preset is editable, because every write names its plan',
  shs2._schedEditable(shs2._config.sections[0]) === true);
const schedH = shs2._scheduleHtml(shs2._config.sections[0]);
/* The base list is GTTC's backstop while a plan runs; a tab for it beside
   the real plans invited editing a list nothing reads. */
check('the sheet offers a tab per preset and hides the base behind a running plan',
  !/data-scope="__base__"/.test(schedH) && /data-scope="home"/.test(schedH) && /data-scope="away"/.test(schedH));
check('the running plan carries the running dot', /data-scope="home"><i class="ps-srun"><\/i>Home All Day/.test(schedH));
check('the sheet names presets by their label', /Home All Day/.test(schedH));
check('the detected preset tab is selected', /class="ps-tab on" type="button"\s*data-scope="home"/.test(schedH));
check('the sheet offers a tab per day', /data-sday="monday"/.test(schedH) && /data-sday="sunday"/.test(schedH));
check('entries name their zone', /2nd Floor/.test(schedH));
check('a plan that is running says nothing about not running', !/Not running now/.test(schedH));
shs2._schedScope = 'away';
check('a plan that is not running says where edits go',
  /Not running now\. Changes save to Away/.test(shs2._scheduleHtml(shs2._config.sections[0])));
shs2._schedScope = undefined;
shs2._schedScope = null;
/* Pinned to a weekday. The fixture mirrors the real install, where `weekend` is
   EMPTY — so this assertion passed Monday to Friday and failed every Saturday
   and Sunday, which is the same shape as the nursery fixtures that passed all
   afternoon and failed every evening. `_schedDay` is the seam the code already
   provides; a test about the base list must not also be a test about today. */
shs2._schedDay = 'weekday';
check('switching to the base shows the base list', shs2._schedEntries().length === 1 && shs2._schedEntries()[0].target_temp === 68);
check('the base is editable', shs2._schedEditable(shs2._config.sections[0]) === true);
shs2._schedDay = 'saturday';
check('picking a day changes what is listed', shs2._schedDayName() === 'saturday');
shs2._schedScope = undefined; shs2._schedDay = null;

shs2._sched = { mode: 'per_day', per_day: { [dayNow]: [{ time_start: '07:15', time_end: '22:00', target_temp: 69 }] } };
shs2._hass.states['climate.g'] = { state: 'cool', attributes: {} };
check('per_day mode reads today by name', shs2._schedEntries()[0].time_start === '07:15');
check('per_day mode names the day', shs2._schedDayName() === dayNow);
// the preset tests above left _sched in per_day mode; restore the split lists
shs2._sched = { weekday: [{ time_start: '06:00', time_end: '20:00', target_temp: 68, cooling_temp: 72 }],
                weekend: [{ time_start: '08:00', time_end: '20:00', target_temp: 68, cooling_temp: 72 }] };
// _schedDelete refetches afterwards, so capture every message, not the last
const wsMsgs = [];
const schedFixture = { weekday: [{ time_start: '06:00', time_end: '20:00', target_temp: 68, cooling_temp: 72 }],
                       weekend: [{ time_start: '08:00', time_end: '20:00', target_temp: 68, cooling_temp: 72 }] };
shs2._hass.callWS = async (m) => { wsMsgs.push(m); return schedFixture; };
shs2._schedEdit = 0;
await shs2._schedDelete();
const del = wsMsgs.find((m) => m.type === 'gttc/delete_entry');
check('delete names the entry by its own times', !!del && del.time_start === (isWknd ? '08:00' : '06:00'));
check('delete names today’s day bucket', del.day === (isWknd ? 'weekend' : 'weekday'));
check('delete refetches the schedule afterwards', wsMsgs.some((m) => m.type === 'gttc/get_schedule'));
check('delete clears the editor', shs2._schedEdit === null);
shs2._schedScope = undefined; shs2._schedDay = null;
check('schedule rows are tappable when editable', /data-sedit="0"/.test(shs2._scheduleHtml(shs2._config.sections[0])));
shs2._config.sections[0].schedule.editable = false;
check('schedule editing can be turned off', !/data-sedit/.test(shs2._scheduleHtml(shs2._config.sections[0])));

/* ---- v1.91: the schedule as BLOCKS -----------------------------------------
   GTTC stores a night as two entries split at midnight and ends every entry at
   :59, so the sheet said "Holding 70° until 11:59 PM" about a night that ran
   until six. The live 2026-10-05 Home plan is the fixture. */
{
  const HOME = [
    { time_start: '00:00', time_end: '05:59', target_temp: 70, cooling_temp: 70, away_temp: null, zone_id: 'z2' },
    { time_start: '06:00', time_end: '18:59', target_temp: 72, cooling_temp: 72, away_temp: null, zone_id: 'z2' },
    { time_start: '19:00', time_end: '23:59', target_temp: 70, cooling_temp: 70, away_temp: null, zone_id: 'z2' },
  ];
  const WFH = [
    { time_start: '06:00', time_end: '08:00', target_temp: 75, cooling_temp: null, zone_id: null },
    { time_start: '08:00', time_end: '18:00', target_temp: 76, cooling_temp: null, zone_id: null },
    { time_start: '18:00', time_end: '22:00', target_temp: 75, cooling_temp: null, zone_id: null },
    { time_start: '22:00', time_end: '06:00', target_temp: 69, cooling_temp: null, zone_id: null },
  ];
  const week = (l) => Object.fromEntries(['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].map((d) => [d, l.map((e) => ({ ...e }))]));
  const mk = () => {
    const x = new SH();
    x.setConfig({ sections: [{ type: 'climate', key: 'clim', goal: 'climate.g', season: { entity: 'select.season' },
      schedule: { api: 'gttc' }, rooms: [
        { name: 'Bedroom', temp: 'sensor.bed_avg' }, { name: 'Living', temp: 'sensor.liv' }],
      chips: [{ name: 'Running:', source: 'schedule_preset' }] }] });
    x._hass = { states: {
      'climate.g': { state: 'cool', attributes: { temperature: 72, current_temperature: 72, season: 'cooling',
        hvac_action: 'cooling', hvac_action_reason: 'schedule', hvac_modes: ['off','heat','cool','heat_cool'],
        heat_cool_min_gap: 3, active_zone: '2nd Floor',
        zone_details: { z2: { name: '2nd Floor', current_temp: 72, temp_sensors: ['sensor.bed_a', 'sensor.baby'] },
                        z1: { name: '1st floor', current_temp: 71.6, temp_sensors: ['sensor.liv_x'] } },
        current_schedule_entry: { time_start: '19:00', time_end: '23:59', target_temp: 70, cooling_temp: 70, effective_temp: 70, zone_id: 'z2' } } },
      'sensor.bed_avg': { state: '72', attributes: { entity_id: ['sensor.bed_a', 'sensor.bed_b'] } },
      'sensor.liv': { state: '71.6', attributes: {} },
      'select.season': { state: 'Cool', attributes: { options: ['Heat', 'Cool'] } },
    } };
    x._sched = { mode: 'weekday_weekend', active_preset: 'home', weekday: [], weekend: [], per_day: {},
      presets: { home: { schedule: week(HOME) }, work_from_home: { schedule: week(WFH) } },
      preset_labels: { home: 'Home All Day', work_from_home: 'Work From Home' },
      zones: [{ id: 'z2', name: '2nd Floor' }, { id: 'z1', name: '1st floor' }] };
    return x;
  };
  const x = mk();
  const sec = x._config.sections[0];
  const blocks = x._schedBlocks(HOME);
  check('a night split at midnight reads as ONE block', blocks.length === 2);
  check('blocks run from 6 AM, so the day comes first', blocks[0].name === 'Day' && blocks[1].name === 'Overnight');
  check('a :59 end reads as the top of the next hour', blocks[0].end === 19 * 60 && blocks[1].end === 6 * 60);
  check('the merged night remembers both entries it came from', blocks[1].parts.length === 2);
  check('blocks with different numbers are NOT merged across midnight',
    x._schedBlocks([{ ...HOME[0], target_temp: 66 }, HOME[1], HOME[2]]).length === 3);
  check('a native overnight entry needs no merging', x._schedBlocks(WFH).map((b) => b.name).join() === 'Morning,Day,Evening,Overnight');
  const h = x._scheduleHtml(sec);
  check('the sheet holds the night until six, not until 11:59', /until <b>6:00 AM<\/b>/.test(h) && !/11:59/.test(h));
  check('the sheet says what comes next', /then <b>72°<\/b>/.test(h));
  check('the sheet names the room being held', /Holding <b>70°<\/b> on the 2nd Floor/.test(h));
  check('seven identical days are offered as one', /data-sgroup="all"/.test(h) && !/data-sday="monday"/.test(h));
  check('one number is drawn once, not as heat and cool', !/<i class="h"><\/i>/.test(h));
  check('the axis starts at six', /<div class="ps-tscale"><span>6a<\/span>/.test(h));
  check('Heat·Cool shows the heat end moved down by the gap', /69–72°/.test(h) && /67–70°/.test(h));
  check('a target that holds no gap draws no gap warning', !/Nothing scheduled/.test(h));
  check('saving "every day" targets all seven days', x._schedTargetDays().length === 7);

  x._schedScope = 'work_from_home';
  const w = x._scheduleHtml(sec);
  check('a plan with no rooms says so', /No room set\./.test(w));
  x._config.sections[0].schedule.hide_plans = ['work_from_home'];
  check('a plan listed in hide_plans has no tab', !/data-scope="work_from_home"/.test((x._schedScope = undefined, x._scheduleHtml(sec))));
  x._sched.active_preset = 'work_from_home';
  check('…unless it is the one running', /data-scope="work_from_home"/.test(x._scheduleHtml(sec)));
  x._sched.active_preset = 'home';
  x._config.sections[0].schedule.hide_plans = undefined;
  check('desk2 goal reads the precool-corrected goal, not the wall setpoint', /_dkClimate[\s\S]{0,400}_optGoal\(sec\.goal \|\| sec\.thermostat, this\._climGoalReal\(th\)\)/.test(fs.readFileSync(new URL('../src/86-desk2-core.js', import.meta.url),'utf8')));
  x._schedScope = 'work_from_home';
  check('a blank cool number is said to be the default, not guessed', /cools to the default/.test(w));
  x._schedScope = undefined;

  /* A real gap is warned about; the :59 habit's one minute is not. */
  check('a real gap is named', x._schedGaps(x._schedBlocks([HOME[1]])).length === 1);
  check('the :59 seams are not gaps', x._schedGaps(blocks).length === 0);

  /* Saving the night writes ONE entry with exact, exclusive ends and removes
     the two halves it replaces — on every day of the group. */
  const msgs = [];
  x._hass.callWS = async (m) => { msgs.push(m); return m.type === 'gttc/get_schedule' ? x._sched : { success: true }; };
  x._schedEdit = 1;
  const d = x._schedDraft_();
  check('the draft opens on the merged night', d.start === '19:00' && d.end === '06:00' && d.temp === 70 && !d.split);
  d.temp = 69; d.cool = 69;
  await x._schedSave();
  const ups = msgs.filter((m) => m.type === 'gttc/update_entry');
  const dels = msgs.filter((m) => m.type === 'gttc/delete_entry');
  check('the night is saved as one entry per day', ups.length === 7 && ups.every((m) => m.time_start === '19:00' && m.time_end === '06:00'));
  check('both halves it replaces are deleted on every day', dels.length === 14);
  check('every write names the plan', msgs.filter((m) => m.type !== 'gttc/get_schedule').every((m) => m.preset === 'home'));
  check('one number is written as both heat and cool', ups.every((m) => m.target_temp === 69 && m.cooling_temp === 69));
  check('the room is carried through', ups.every((m) => m.zone_id === 'z2'));

  /* Fan pre-cool left GTTC in 2.9.0: the published setpoint is the goal. */
  const y = mk();
  const ch = y._secClimate(y._config.sections[0]);
  check('the goal is the published setpoint', /<div class="ps-goal"><b>72°<\/b>/.test(ch) && y._climGoalReal(y._hass.states['climate.g']) === 72);
  check('no pre-cool wall line survives', !/while the fan runs/.test(ch) && !/fan_precool/.test(fs.readFileSync(new URL('../src/71-shell-sections.js', import.meta.url),'utf8')));
  check('a reason GTTC 2.9 added is said as a sentence', y._reasonText('heat_pump_step') === 'Easing up to the goal' && y._reasonText('physical_override') === 'Set at the thermostat — holding it');
  check('the warm zone is named when GTTC names it', y._reasonText('warm_zone', { warm_zone: '1st floor' }) === 'Cooling 1st floor — it is running warm');
  check('the gap warning no longer promises a base list', !/falls back to its base list/.test(fs.readFileSync(new URL('../src/72-shell-schedule.js', import.meta.url),'utf8')));
  {
    const ys = y._hass.states['climate.g'].attributes;
    const keep = { pm: ys.preset_modes, p: ys.preset_mode };
    ys.preset_modes = ['Home All Day', 'Away', 'Sleep', 'None'];
    ys.preset_mode = 'Home All Day';
    const pr = y._planHtml(y._config.sections[0]);
    check('the plan row offers each plan GTTC lists, without None', (pr.match(/data-plan=/g) || []).length === 3 && !/data-plan="None"/.test(pr));
    check('the plan running is the one pressed', /data-plan="Home All Day"\s+aria-pressed="true"/.test(pr));
    check('a plan label is shortened to a word, never truncated', />Home<\/button>/.test(pr) && !/All Day</.test(pr));
    check('the plan row sits in the expanded climate section', /<span class="ps-lbl">Plan<\/span>/.test(y._secClimate(y._config.sections[0])));
    check('with the Plan row drawn, the strip does not name the plan too', !/Home All Day/.test(y._schedStripHtml(y._config.sections[0])));
    ys.preset_modes = ['None'];
    check('no plans published, no row', y._planHtml(y._config.sections[0]) === '');
    ys.preset_modes = keep.pm; ys.preset_mode = keep.p;
    {
      const hs = { ...y._config.sections[0], hold: { remaining: 'sensor.rem' } };
      y._hass.states['sensor.rem'] = { state: '95', attributes: {} };
      ys.override_source = 'physical';
      check('a hold set at the wall says so', /Thermostat hold/.test(y._holdHtml(hs)));
      ys.override_source = 'manual';
      ys.hvac_action_reason = 'physical_override'; ys.override_source = 'physical';
      check('the hold bar and the reason line do not both say it', !/Set at the thermostat/.test(y._secClimate(hs)) && /Thermostat hold/.test(y._secClimate(hs)));
      ys.hvac_action_reason = 'schedule'; ys.override_source = 'manual';
      check('a hold set here does not', /Hold active/.test(y._holdHtml(hs)) && !/Thermostat hold/.test(y._holdHtml(hs)));
      delete ys.override_source; delete y._hass.states['sensor.rem'];
    }
    check('the plan handler is bound', /_each\("\[data-plan\]"/.test(fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url),'utf8')));
  }
  check('the schedule strip replaces the Schedule button', /class="ps-sstrip"[^>]*data-sheet="schedule"/.test(ch));
  check('the strip names the block, its number and its end', /Overnight 70° until 6:00 AM/.test(ch));
  check('the strip names the plan, so the Running chip is dropped', /Home All Day/.test(ch) && !/Running:/.test(ch));
  check('a room whose sensor GTTC reads is marked', /<i class="ps-wz"><\/i>Bedroom/.test(ch));
  check('a room it does not read is not', !/<i class="ps-wz"><\/i>Living/.test(ch));
  check('the mark is explained once', /Counts toward the goal · 2nd Floor/.test(ch));
  check('the editor form cannot run off the sheet',
    /\.ps-sform \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/.test(shs) && /\.ps-sform input \{[^}]*width: 100%/.test(shs));
  /* v1.91.0 shipped with width: 100% alone and the Until field still ran off
     an iPhone: iOS keeps a native width for time fields until appearance is reset. */
  check('a time field drops its native iOS width', /\.ps-sform input \{[^}]*-webkit-appearance: none/.test(shs));
  const ed = (() => { const z = mk(); z._sheet = 'schedule'; z._schedEdit = 0; return z._scheduleHtml(z._config.sections[0]); })();
  check('the editor offers a room picker', /data-szone="z2"/.test(ed) && /data-szone="z1"/.test(ed));
  check('the editor takes one number by default', /data-sstep=/.test(ed) && !/data-scstep=/.test(ed));
  check('the editor says what the block does in Heat·Cool', /holds <b>69–72°<\/b>/.test(ed));
}

// ---- room picking, saved playlists, scrubber ----
check('scrubber draws a crosshair', shs.includes('.ps-cross'));
/* A tooltip at the touch point is under the thumb by definition, so the
   readout lives above the plot in normal flow instead. */
check('no floating tooltip is drawn over the plot', !shs.includes('.ps-tip'));
check('the readout line is styled for scrubbing', shs.includes('[data-readout].live'));
check('both graphs expose a readout line', (src.match(/data-readout="/g) || []).length >= 2);
check('the scrubber writes to the readout, not a tooltip', src.includes('out.innerHTML = html'));
check('the readout restores its resting text', src.includes('out.innerHTML = resting'));
check('the thumb may leave the plot while scrubbing', src.includes('thumb can drop below the plot'));
/* Crossing the graph edge used to fire pointerleave and kill the drag, which
   is precisely the gesture the readout-above-plot change invites. */
check('leaving the plot cannot end a touch drag, because pointerleave is mouse-only',
  /pointerleave", \(ev\) => \{\s*if \(ev\.pointerType !== "mouse"\) return;/.test(src) &&
  src.includes('off the element entirely is fine'));
check('a wandering thumb still enters scrub mode', src.includes('const TOL = 18'));
/* Nowhere in the bundle. On touch it buys nothing (touch pointer events are
   not retargeted); on the mouse path it hides the real hazard, which is a
   release outside the element never firing pointerup at all. Both the scrubber
   and the remote's trackpad end a mouse drag on pointerleave instead. */
check('no pointer capture is needed, since touch events are not retargeted',
  !src.includes('setPointerCapture'));
check('hypnogram plot is positioned for a crosshair', shs.includes('.ps-hypplot { position: relative'));

const shx = new SH();
shx.setConfig({ now_playing: { players: [{ entity: 'media_player.a', name: 'Kitchen' }] },
  sections: [{ type: 'music', key: 'music', default_player: 'media_player.a',
    pins: { store: 'input_text.pins' },
    players: [{ entity: 'media_player.a', name: 'Kitchen' }, { entity: 'media_player.b', name: 'Living' }] }] });
check('shell watches the pin store', shx._watched.includes('input_text.pins'));
shx._hass = { states: {
  'media_player.a': { state: 'playing', attributes: { app_id: 'music_assistant', media_title: 'Track', media_content_id: 'u:t', media_playlist: 'Backyard BBQ', media_playlist_content_id: 'library://playlist/25' } },
  'media_player.b': { state: 'idle', attributes: { app_id: 'music_assistant' } },
  'input_text.pins': { state: '', attributes: {} } } };

check('the playing room is the default target', shx._activePlayer() === 'media_player.a');
shx._togglePick('media_player.b');
check('picking a room overrides what is playing', shx._activePlayer() === 'media_player.b');
/* One room, not a set. Two taps used to arm two rooms and "play to both" meant
   two unsynchronised queues; real multi-room is join. */
shx._togglePick('media_player.a');
check('picking a second room replaces the first rather than adding to it',
  JSON.stringify(shx._targets()) === JSON.stringify(['media_player.a']));
shx._togglePick('media_player.a');
check('tapping the picked room clears the pick', shx._pick === null);
check('clearing the pick falls back to what is playing', shx._activePlayer() === 'media_player.a');
shx._pick = 'media_player.zzz';
check('a stale pick falls back rather than targeting a dead entity', shx._activePlayer() === 'media_player.a');
shx._pick = null;

/* Grouping is media_player.join against the target room — these players carry
   the GROUPING bit, so this really is one synchronised stream. */
let joinArgs = null;
shx._hass.callService = (d, sv, data) => { joinArgs = { d, sv, data }; };
shx._toggleJoin('media_player.b');
check('adding a room joins it to the target', joinArgs.d === 'media_player' && joinArgs.sv === 'join');
check('join names the target as the leader and the room as a member',
  joinArgs.data.entity_id === 'media_player.a' &&
  joinArgs.data.group_members.indexOf('media_player.b') >= 0);
shx._hass.states['media_player.a'].attributes.group_members = ['media_player.b'];
check('a joined room reports as grouped', shx._isGrouped('media_player.b'));
shx._toggleJoin('media_player.b');
check('tapping a grouped room unjoins it', joinArgs.sv === 'unjoin' && joinArgs.data.entity_id === 'media_player.b');
check('the target room cannot join itself', (() => {
  joinArgs = null; shx._toggleJoin('media_player.a'); return joinArgs === null;
})());
shx._hass.states['media_player.a'].attributes.group_members = [];

/* Something playing elsewhere moves rather than having to be found again. */
shx._pick = 'media_player.b';
let moved = null;
shx._hass.callService = (d, sv, data) => { moved = { d, sv, data }; };
shx._moveHere();
check('move uses music_assistant.transfer_queue',
  moved.d === 'music_assistant' && moved.sv === 'transfer_queue');
check('move names the source and the destination',
  moved.data.entity_id === 'media_player.b' && moved.data.source_player === 'media_player.a');
shx._pick = null;
check('there is nothing to move when the target is already playing', (() => {
  moved = null; shx._moveHere(); return moved === null;
})());
shx._hass.callService = undefined;
shx._note = null; if (shx._noteT) clearTimeout(shx._noteT);

const mus = shx._secMusic(shx._config.sections[0]);
check('rooms select rather than opening more-info', /data-pick="media_player.b"/.test(mus) && !/data-player=/.test(mus));
check('the active room is marked pressed', /data-pick="media_player.a" aria-pressed="true"/.test(mus));
check('only one room is marked pressed at a time',
  (mus.match(/aria-pressed="true"/g) || []).length === 1);

/* Every control in the sheet has to act on the room the sheet says it is on.
   They used to act on `nowPlaying || default_player` while the list highlighted
   the pick, so choosing a speaker changed the highlight and nothing else. */
const shsheet = new SH();
shsheet.setConfig({ now_playing: { players: [{ entity: 'media_player.a', name: 'Kitchen' }] },
  sections: [{ type: 'music', key: 'music', sheet_only: true, default_player: 'media_player.a',
    players: [{ entity: 'media_player.a', name: 'Kitchen' }, { entity: 'media_player.b', name: 'Living' }] }] });
shsheet._hass = { states: {
  'media_player.a': { state: 'playing', attributes: { app_id: 'music_assistant', media_title: 'Track', volume_level: 0.4 } },
  'media_player.b': { state: 'idle', attributes: { app_id: 'music_assistant', volume_level: 0.7 } } } };
shsheet._sheet = 'music';
shsheet._pick = 'media_player.b';
const msheet = shsheet._sheetHtml([]);
check('the sheet transport targets the picked room, not the playing one',
  /data-mp="playpause" data-entity="media_player\.b"/.test(msheet));
check('the main volume targets the picked room',
  /class="ps-vol"[^>]*data-vol="media_player\.b"/.test(msheet.replace(/\n\s*/g, ' ')));
check('the main volume shows the picked room’s level, not another room’s',
  /data-vol="media_player\.b" aria-label="Volume"/.test(msheet.replace(/\n\s*/g, ' ')));
check('the sheet names the room it is driving', /Music · Living/.test(msheet));
check('the sheet offers to move playback here', /id="ps-move"/.test(msheet) && /Move Kitchen playback here/.test(msheet));
check('a room that is not the target gets a join button', /data-join="media_player\.a"/.test(msheet));
check('the target room gets no join button of its own', !/data-join="media_player\.b"/.test(msheet));
shsheet._pick = null;
/* The star has to save what the header above it names. It followed the
   globally-playing room while the header showed the target's track. */
check('the star saves the target room’s music, not another room’s', (() => {
  shsheet._pick = 'media_player.b';
  shsheet._hass.states['media_player.b'] = { state: 'playing', attributes: {
    app_id: 'music_assistant', media_title: 'Living track', volume_level: 0.7,
    media_playlist: 'Living mix', media_playlist_content_id: 'library://playlist/9' } };
  const p = shsheet._pinnable();
  return p && p.uri === 'library://playlist/9';
})());
check('with the target silent the star falls back to what is playing anywhere', (() => {
  shsheet._hass.states['media_player.b'] = { state: 'idle', attributes: { app_id: 'music_assistant', volume_level: 0.7 } };
  shsheet._hass.states['media_player.a'].attributes.media_content_id = 'u:kitchen';
  const p = shsheet._pinnable();
  shsheet._pick = null;
  return p && p.uri === 'u:kitchen';
})());
check('with nothing picked the sheet drives what is playing and offers no move', (() => {
  const h = shsheet._sheetHtml([]);
  return /data-mp="playpause" data-entity="media_player\.a"/.test(h) && !/id="ps-move"/.test(h);
})());
check('the music section leads with recently played', (() => {
  shx._recent = [{ uri: 'u:1', name: 'Dance Mode', sub: 'Bluey', kind: 'track' }];
  const html = shx._secMusic(shx._config.sections[0]);
  return html.indexOf('Recently played') > 0 && html.indexOf('Recently played') < html.indexOf('Presets');
})());

// pinning prefers the playlist a track came from, not the track
const pin = shx._pinnable();
check('pinning prefers the playlist over the queue item', pin.uri === 'library://playlist/25' && pin.kind === 'playlist');
check('pin name comes from the playlist', pin.name === 'Backyard BBQ');

let pinWrite = null;
shx._hass.callService = (d, sv, data) => { pinWrite = data.value; };
await shx._togglePin(pin.uri, pin.name, pin.kind);
check('saving writes uri~name to the store', pinWrite === 'library://playlist/25~Backyard BBQ');
check('a saved playlist reports as pinned', shx._isPinned('library://playlist/25'));
check('saved playlists render their own list', /ps-pinplay|data-pinplay/.test(shx._pinsHtml()));
await shx._togglePin(pin.uri, pin.name, pin.kind);
check('saving again unsaves', pinWrite === '' && !shx._isPinned('library://playlist/25'));

shx._hass.states['input_text.pins'] = { state: 'library://playlist/7~Liked|library://playlist/9~Chill', attributes: {} };
await shx._loadPins();
check('pins parse back out of the store', shx._pins.length === 2 && shx._pins[1].name === 'Chill');
shx._hass.states['input_text.pins'] = { state: 'unknown', attributes: {} };
await shx._loadPins();
check('an empty pin store is not an error', shx._pins.length === 0);

// the input_text helper caps at 255 characters
const many = [];
for (let i = 0; i < 40; i++) many.push({ uri: 'library://playlist/' + i, name: 'Playlist number ' + i });
shx._writePins(many);
check('pin store never exceeds the 255-char cap', pinWrite.length <= 255);
check('pin store keeps the newest saves', pinWrite.indexOf('/39~') > 0);

check('a card with no pin store shows no star', (() => {
  const n = new SH();
  n.setConfig({ sections: [{ type: 'music', key: 'music', players: [{ entity: 'media_player.a', name: 'K' }] }] });
  n._hass = shx._hass;
  return n._pinBtn() === '' && n._pinsHtml() === '';
})());

// ---- systems as devices, not peer groups ----
const shd = new SH();
shd.setConfig({ sections: [{ type: 'systems', key: 'sys', title: 'Systems', devices: [
  { name: 'HomeNAS', key: 'nas', icon: 'mdi:server', subtitle_entity: 'sensor.up', chip: 'sensor.running',
    faults: [{ entity: 'binary_sensor.parity', state: 'on', label: 'Parity', detail: 'invalid' }],
    meters: [{ label: 'Array', entity: 'sensor.array', warn_above: 80 }],
    stats: [{ label: 'CPU', entity: 'sensor.cpu' }],
    groups: [{ name: 'Media', items: [
      { entity: 'switch.a', name: 'Jellyfin' },
      { entity: 'switch.b', name: 'MeTube' },
      { entity: 'switch.missing', name: 'Ghost' }] }],
    buttons: [{ name: 'Dashboard', tap_action: { action: 'url', url_path: 'http://x' } }] },
  { name: 'Jeeves', key: 'floor', icon: 'mdi:robot-vacuum',
    meters: [{ label: 'Dirty water', entity: 'sensor.water', warn_above: 80 }],
    stats: [{ label: 'State', entity: 'vacuum.j' }] },
] }] });
check('devices are watched down to their switches',
  shd._watched.includes('switch.a') && shd._watched.includes('sensor.array') && shd._watched.includes('sensor.up'));

shd._hass = { states: {
  'sensor.up': { state: '10d 15h', attributes: {} },
  'sensor.running': { state: '4 of 14', attributes: {} },
  'binary_sensor.parity': { state: 'off', attributes: {} },
  'sensor.array': { state: '85.6', attributes: {} },
  'sensor.cpu': { state: '3.1', attributes: { unit_of_measurement: '%' } },
  'switch.a': { state: 'on', attributes: {} },
  'switch.b': { state: 'off', attributes: {} },
  'sensor.water': { state: '0', attributes: {} },
  'vacuum.j': { state: 'docked', attributes: {} },
} };
const devHtml = shd._secSystems(shd._config.sections[0]);
check('each device gets its own header', (devHtml.match(/ps-devh/g) || []).length === 2);
check('the robot is a device, not a group', /ps-devn">Jeeves/.test(devHtml) && !/ps-gn">Jeeves/.test(devHtml));
check('docker categories sit inside the NAS, not beside it',
  devHtml.indexOf('ps-devn">HomeNAS') < devHtml.indexOf('ps-gn">Media') &&
  devHtml.indexOf('ps-gn">Media') < devHtml.indexOf('ps-devn">Jeeves'));
check('a healthy device says so', /ps-chip good"><span class="ps-dot"><\/span>OK/.test(devHtml));
check('a device meter is visible while collapsed', /ps-meter/.test(devHtml) && !/ps-dev open/.test(devHtml));
check('the array meter warns past its threshold', /background:var\(--ps-warn\)/.test(devHtml));
check('a group counts its switches', /1 of 3/.test(devHtml));

/* A switch that no longer exists must be visible as missing rather than
   silently rendering as an off toggle. */
check('a container that no longer exists is flagged', /ps-sw gone/.test(devHtml) && /missing<\/span>/.test(devHtml));

shd._hass.states['binary_sensor.parity'] = { state: 'on', attributes: {} };
const devHtml2 = shd._secSystems(shd._config.sections[0]);
check('a faulted device shows its count and reason', /ps-chip bad/.test(devHtml2) && /Parity/.test(devHtml2));
check('the section header totals faults across devices', /1 fault</.test(devHtml2));

shd._openGroups['sys|dev|nas'] = true;
check('opening a device reveals its body', /ps-dev open/.test(shd._secSystems(shd._config.sections[0])));

/* ================================================ section behaviour, v1.28 ==
 * Everything below was a defect found by reading the live screen rather than
 * the config, so each check states the wrong behaviour it replaces. */

/* A fixed section rendered as a 9px uppercase caption while an expandable one
   rendered as a title — and the early return dropped chipHtml entirely, so the
   Systems health summary was computed, passed in and never shown. */
const shh = new SH();
shh.setConfig({ sections: [{ type: 'quick', key: 'q', title: 'Quick', expandable: false, tiles: [] }] });
shh._hass = { states: {} };
const fixedHead = shh._head(shh._config.sections[0], '<span class="ps-chip good">Healthy</span>');
check('a fixed section keeps its status chip', /ps-chip good/.test(fixedHead));
check('a fixed section uses the same title treatment', /class="ps-nm"/.test(fixedHead));
check('a fixed section has no chevron and no toggle',
  !/ps-cv/.test(fixedHead) && !/data-open/.test(fixedHead));
check('an expandable section is still a button with a chevron', (() => {
  const h = shh._head({ key: 'k', title: 'T' }, '');
  return /data-open="k"/.test(h) && /ps-cv/.test(h);
})());
check('the caption-styled header is gone for good',
  !/ps-solo/.test(shs) && !/ps-solo/.test(shellSrc));

/* Systems is expandable:false in the live config — the regression this guards. */
const shhs = new SH();
shhs.setConfig({ sections: [{ type: 'systems', key: 'sys', title: 'Systems', expandable: false,
  devices: [{ name: 'NAS', key: 'nas', faults: [{ entity: 'binary_sensor.p', state: 'on', label: 'Parity' }] }] }] });
shhs._hass = { states: { 'binary_sensor.p': { state: 'off', attributes: {} } } };
check('a fixed Systems section still reports Healthy',
  /Healthy/.test(shhs._secSystems(shhs._config.sections[0])));
shhs._hass.states['binary_sensor.p'] = { state: 'on', attributes: {} };
check('a fixed Systems section still reports its faults',
  /1 fault/.test(shhs._secSystems(shhs._config.sections[0])));

/* snake_case straight out of an integration was the only such string on screen. */
check('integration strings are humanised', shh._humanize('manual_override') === 'Manual override');
check('humanising an empty value yields nothing, not "Undefined"', shh._humanize(null) === '');

/* The climate ring drew an absolute 60-80 position and no target. */
const shcr = new SH();
shcr.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.g', ring: { min: 60, max: 80 } }] });
shcr._hass = { states: { 'climate.g': { state: 'cool',
  attributes: { current_temperature: 73, temperature: 72, hvac_action: 'cooling',
    hvac_action_reason: 'manual_override' } } } };
const climHtml = shcr._secClimate(shcr._config.sections[0]);
check('the climate ring marks the goal', /<line[^>]*stroke="var\(--ps-text\)"/.test(climHtml));
check('the climate reason reads as a sentence',
  /Manual override — holding this goal/.test(climHtml) && !/manual_override/.test(climHtml));
check('a bare reason word is expanded into a status', (() => {
  shcr._hass.states['climate.g'].attributes.hvac_action_reason = 'schedule';
  const h = shcr._secClimate(shcr._config.sections[0]);
  shcr._hass.states['climate.g'].attributes.hvac_action_reason = 'manual_override';
  return /Following the schedule/.test(h);
})());
check('an unknown reason still gets humanised',
  shcr._reasonText('some_new_reason') === 'Some new reason');
check('the temperature graph does not reserve a third of itself as blank',
  /TOP = 8/.test(shellSrc));

/* Hosted sheets printed their title twice: the sheet chrome names itself next
   to the close button, and the card printed its own underneath. */
const shht = new SH();
shht.setConfig({
  sections: [{ type: 'quick', key: 'q', tiles: [] }],
  sheets: {
    tv: { title: 'Televisions', card: { type: 'purdy-remote-card', title: 'Televisions' } },
    keep: { title: 'Kept', keep_title: true, card: { type: 'purdy-remote-card', title: 'Kept' } },
    bare: { card: { type: 'purdy-remote-card', title: 'Only title' } },
  },
});
shht._hass = { states: {} };
const hostCfg = (key) => {
  shht._sheet = key;
  let seen = null;
  const el = { setConfig: (c) => { seen = c; }, set hass(h) {} };
  shht.shadowRoot = { getElementById: () => ({ innerHTML: '', firstChild: null,
    appendChild() {}, }) };
  const realCreate = globalThis.document.createElement;
  globalThis.document.createElement = () => el;
  const realGet = globalThis.customElements.get;
  globalThis.customElements.get = () => function () {};
  shht._hosted = null; shht._hostedKey = null;
  shht._mountSheetCard();
  globalThis.document.createElement = realCreate;
  globalThis.customElements.get = realGet;
  return seen;
};
check('a hosted card does not repeat the sheet title', hostCfg('tv').title === '');
check('the title is blanked, not deleted, so a header chip survives',
  Object.prototype.hasOwnProperty.call(hostCfg('tv'), 'title'));
check('keep_title opts out', hostCfg('keep').title === 'Kept');
check('a sheet with no title of its own leaves the card alone',
  hostCfg('bare').title === 'Only title');
check('a hosted card is still told it is nested', hostCfg('tv').bare === true);

/* A hosted card that hardcodes a light surface can only be filtered. */
const shdim = new SH();
shdim.setConfig({
  sections: [{ type: 'quick', key: 'q', tiles: [] }],
  sheets: {
    vac: { title: 'Jeeves', dim: 0.8, card: { type: 'x-card' } },
    plain: { title: 'Plain', card: { type: 'x-card' } },
  },
});
shdim._hass = { states: {} };
shdim._sheet = 'vac';
check('a dimmed sheet filters its host', /filter:brightness\(0\.80\)/.test(shdim._sheetHtml([])));
shdim._sheet = 'plain';
check('dimming is opt-in, never the default', !/filter:brightness/.test(shdim._sheetHtml([])));
shdim._sheet = 'vac';
shdim._config.sheets.vac.dim = 5;
check('an out-of-range dim is ignored rather than blanking the sheet',
  !/filter:brightness/.test(shdim._sheetHtml([])));
check('the hvac action chip is humanised too', /Cooling/.test(climHtml));

/* Wakeups alone always read the live counter, so a reset before the card was
   looked at would show 0 beside a full ring of last night's sleep. */
const shw = new SH();
shw.setConfig({ sections: [{ type: 'sleep', key: 's', sleep_state: 'sensor.sock', name: 'J',
  ring: { deep_last_night: 'input_number.d', light_last_night: 'input_number.l' },
  wakeups: { live: 'counter.w', last_night: 'input_number.w' } }] });
shw._hass = { states: {
  'sensor.sock': { state: 'unavailable', attributes: {} },
  'counter.w': { state: '0', attributes: {} },
  'input_number.w': { state: '3', attributes: {} },
  'input_number.d': { state: '0.6', attributes: {} },
  'input_number.l': { state: '11.3', attributes: {} } } };
check('an idle session shows last night\'s wakeups, not a reset counter',
  /Wakeups<\/span>\s*<span class="ps-v">3</.test(shw._secSleep(shw._config.sections[0])));
shw._hass.states['sensor.sock'] = { state: 'light_sleep', attributes: {} };
check('a live session shows the live counter',
  /Wakeups<\/span>\s*<span class="ps-v">0</.test(shw._secSleep(shw._config.sections[0])));

/* Between sessions the section held ~250px of eighteen-hour-old numbers. */
shw._hass.states['sensor.sock'] = { state: 'unavailable', attributes: {} };
const idleSleep = shw._secSleep(shw._config.sections[0]);
check('an idle sleep section moves the detail behind the expand',
  idleSleep.indexOf('ps-vits') > idleSleep.indexOf('ps-xtra'));
check('an idle sleep section still shows the ring and the split',
  /ps-ring/.test(idleSleep) && /ps-chip deep/.test(idleSleep));
shw._hass.states['sensor.sock'] = { state: 'deep_sleep', attributes: {} };
const liveSleep = shw._secSleep(shw._config.sections[0]);
check('a live sleep section hides nothing',
  liveSleep.indexOf('ps-vits') < liveSleep.indexOf('ps-xtra'));
check('idle compaction can be turned off', (() => {
  shw._config.sections[0].idle_compact = false;
  shw._hass.states['sensor.sock'] = { state: 'unavailable', attributes: {} };
  const h = shw._secSleep(shw._config.sections[0]);
  delete shw._config.sections[0].idle_compact;
  return h.indexOf('ps-vits') < h.indexOf('ps-xtra');
})());

/* Five fixed days meant five "Nothing scheduled" rows on a quiet week. */
const shcal = new SH();
shcal.setConfig({ sections: [{ type: 'calendar', key: 'cal', title: 'Ahead', days: 5, entities: [] }] });
shcal._hass = { states: {} };
shcal._events = [];
const emptyCal = shcal._secCalendar(shcal._config.sections[0]);
check('an empty week draws one day, not five',
  (emptyCal.match(/ps-cday/g) || []).length === 1);
check('the days that were dropped are still accounted for',
  /Nothing else in the next 5 days/.test(emptyCal));
shcal._events = [{ name: 'Dentist', color: '#fff', allDay: false,
  t: new Date(new Date().setHours(0, 0, 0, 0) + 2 * 86400000 + 36000000).getTime() }];
const someCal = shcal._secCalendar(shcal._config.sections[0]);
check('a day with an event is drawn', /Dentist/.test(someCal));
check('today is drawn even when it is clear',
  (someCal.match(/ps-cday/g) || []).length === 2 && /Nothing scheduled/.test(someCal));
check('the remaining clear days are counted', /3 clear days not shown/.test(someCal));

/* The expanded room list lost its per-room sparkline when the shell replaced
   the standalone climate card's rooms block. Same picture, so the geometry is
   shared rather than copied a second time. */
const shsp = new SH();
shsp.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.g',
  graph: { inside: 'sensor.in' },
  rooms: [{ name: 'Living Room', temp: 'sensor.lr' }, { name: 'Office', temp: 'sensor.of' }] }] });
shsp._hass = { states: { 'climate.g': { state: 'cool', attributes: {} },
  'sensor.lr': { state: '72.4', attributes: {} }, 'sensor.of': { state: '70.1', attributes: {} } } };
check('room temps join the history fetch', (() => {
  const ids = shsp._historyEntities();
  return ids.indexOf('sensor.lr') >= 0 && ids.indexOf('sensor.of') >= 0;
})());
check('the history fetch does not ask for the same id twice', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'climate', key: 'c', graph: { inside: 'sensor.lr' },
    rooms: [{ temp: 'sensor.lr' }] }] });
  return s._historyEntities().length === 1;
})());
const t0 = Date.now() - 3600000;
shsp._history = { 'sensor.lr': [
  { t: t0, s: '71.0' }, { t: t0 + 600000, s: '71.8' }, { t: t0 + 1200000, s: '72.4' }] };
const roomHtml = shsp._secClimate(shsp._config.sections[0]);
check('a room with history draws a sparkline', /ps-spark[\s\S]{0,200}<polyline/.test(roomHtml));
check('a room with no history draws an empty box, never a flat line', (() => {
  const one = roomHtml.slice(roomHtml.indexOf('sensor.of'));
  return /ps-spark"><svg[^>]*><\/svg>/.test(one);
})());
check('the sparkline box keeps its width either way',
  /\.ps-spark \{[^}]*flex: 0 0 56px/.test(shs));
check('sparklines can be turned off', (() => {
  shsp._config.sections[0].room_spark = false;
  const h = shsp._secClimate(shsp._config.sections[0]);
  const ids = shsp._historyEntities();
  delete shsp._config.sections[0].room_spark;
  return !/ps-spark/.test(h) && ids.indexOf('sensor.of') < 0;
})());
check('a flat series is drawn flat, not as amplified noise', (() => {
  const flat = [{ t: 1, v: 72.4 }, { t: 2, v: 72.4 }, { t: 3, v: 72.4 }];
  const ys = SH.helpers.sparkPoly(flat, 56, 18, 3).split(' ')
    .map((p) => parseFloat(p.split(',')[1]));
  return ys.every((y) => Math.abs(y - ys[0]) < 0.01) && Math.abs(ys[0] - 9) < 0.5;
})());
check('too few points yields null, not a line', SH.helpers.sparkPoly([{ t: 1, v: 5 }], 56, 18, 3) === null);
check('downsampling bucket-averages to the requested count',
  SH.helpers.downsample(Array.from({ length: 300 }, (_, i) => ({ t: i, v: i })), 28).length === 28);
check('a short series is left alone by downsampling',
  SH.helpers.downsample([{ t: 1, v: 1 }, { t: 2, v: 2 }], 28).length === 2);
check('the standalone climate card uses the same geometry, not a second copy',
  /_polyline\(points, w, h, pad = 4\) \{\s*return pcSparkPoly/.test(
    fs.readFileSync(new URL('../src/10-climate-panel-card.js', import.meta.url), 'utf8')));

/* ---- nursery: sessions from the Hatch, interventions from the door ----
 *
 * Sleep is no longer inferred from a wearable. A `playing` span IS the
 * session, because the sound machine is only ever on when sleep is intended.
 * Every threshold below is checked against real recorded data, not invented
 * numbers — most importantly the door chatter, which is what mounting the
 * sensor actually produced.
 */
const nsess = SH.helpers.nurserySessions;
const NT = (h, m, s) => new Date(2026, 7, 7, h, m, s || 0).getTime();

check('a playing span becomes a session', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }], [],
    { now: NT(23, 30) });
  return s.length === 1 && s[0].minutes === 180 && s[0].night === true;
})());

check('a session still running is active and never dropped for being short', (() => {
  const s = nsess([{ t: NT(13, 0), s: 'playing' }], [], { now: NT(13, 2) });
  return s.length === 1 && s[0].active === true && s[0].minutes === 2;
})());

check('a Hatch switched straight off again is not a session', (() => {
  const s = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(13, 3), s: 'idle' }], [],
    { now: NT(14, 0) });
  return s.length === 0;
})());

check('an auto-off mid-night merges back into one night, not two', (() => {
  const s = nsess([
    { t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' },
    { t: NT(23, 5), s: 'playing' }, { t: NT(23, 59), s: 'idle' },
  ], [], { now: NT(23, 59) });
  return s.length === 1 && s[0].splits === 2 && s[0].minutes === 239;
})());

check('a genuine gap longer than the merge window stays two sessions', (() => {
  const s = nsess([
    { t: NT(9, 0), s: 'playing' }, { t: NT(10, 0), s: 'idle' },
    { t: NT(13, 0), s: 'playing' }, { t: NT(14, 30), s: 'idle' },
  ], [], { now: NT(15, 0) });
  return s.length === 2 && s.every((x) => x.night === false);
})());

/* ---- the server going down mid-night ----
 *
 * `idle` and `unavailable` both end a playing span and they are NOT the same
 * claim: idle is the speaker saying it stopped, unavailable is us admitting we
 * cannot hear it. Judging an outage by `merge_gap_min` judges the SERVER, not
 * the room. The real night of 2026-08-22 is pinned below.
 */
const NU = (d, h, m, s) => new Date(2026, 7, d, h, m, s || 0).getTime();

check('the 2026-08-22 server reset does not move his bedtime to 11:26 PM', (() => {
  /* Recorded exactly: Hatch playing 19:27:31, unavailable 21:23:05 when the
     box went down, playing again 23:26:34, idle at 06:22:48. The gap is 2h03m
     against a 20-minute merge window, so the night split and the later half —
     starting after 18:00 — was reported as the night. Nobody opened the door
     in the gap, so nobody got him up and the sound machine never stopped. */
  const hatch = [
    { t: NU(22, 19, 27, 31), s: 'playing' },
    { t: NU(22, 21, 23, 5), s: 'unavailable' },
    { t: NU(22, 23, 26, 34), s: 'playing' },
    { t: NU(23, 6, 22, 48), s: 'idle' },
  ];
  const door = [
    { t: NU(22, 19, 15, 32), s: 'off' },
    { t: NU(22, 19, 18, 13), s: 'on' }, { t: NU(22, 19, 18, 17), s: 'off' },
    { t: NU(22, 19, 19, 50), s: 'on' }, { t: NU(22, 19, 20, 0), s: 'off' },
    { t: NU(22, 19, 25, 13), s: 'on' }, { t: NU(22, 19, 25, 15), s: 'off' },
    { t: NU(22, 19, 25, 29), s: 'on' }, { t: NU(22, 19, 25, 33), s: 'off' },
    { t: NU(22, 19, 26, 44), s: 'on' }, { t: NU(22, 19, 26, 52), s: 'off' },
    { t: NU(22, 19, 27, 8), s: 'on' }, { t: NU(22, 19, 27, 12), s: 'off' },
    { t: NU(22, 19, 30, 58), s: 'on' }, { t: NU(22, 19, 31, 4), s: 'off' },
    { t: NU(22, 19, 40, 47), s: 'on' }, { t: NU(22, 19, 40, 53), s: 'off' },
    { t: NU(22, 21, 5, 51), s: 'on' }, { t: NU(22, 21, 5, 55), s: 'off' },
    { t: NU(22, 21, 18, 42), s: 'on' }, { t: NU(22, 21, 18, 53), s: 'off' },
    { t: NU(23, 2, 45, 55), s: 'on' }, { t: NU(23, 2, 46, 1), s: 'off' },
    { t: NU(23, 3, 3, 35), s: 'on' }, { t: NU(23, 3, 3, 45), s: 'off' },
    { t: NU(23, 6, 22, 41), s: 'on' },
  ];
  const out = nsess(hatch, door, { now: NU(23, 8, 0) });
  const n = out[0];
  return out.length === 1 && n.night === true && n.splits === 2
    && new Date(n.from).getHours() === 19
    && n.blindMin === 123;
})());

check('a bridged outage does not silently become an undisturbed night', (() => {
  /* The door was unwatched for exactly as long as the Hatch was. The count is
     a LOWER BOUND, so it is marked rather than reported flat, and the longest
     undisturbed run is inflated by the whole outage. */
  const out = nsess([
    { t: NU(22, 19, 0), s: 'playing' },
    { t: NU(22, 21, 0), s: 'unavailable' },
    { t: NU(22, 23, 0), s: 'playing' },
    { t: NU(23, 6, 0), s: 'idle' },
  ], [{ t: NU(22, 19, 5), s: 'on' }, { t: NU(22, 19, 6), s: 'off' }],
  { now: NU(23, 8, 0) });
  return out.length === 1 && out[0].blindMin === 120;
})());

check('a door event inside the outage still splits the night', (() => {
  /* Nobody being able to see the door is why the gap is bridged. If the door
     DID report, somebody went in, and the same rule that governs every other
     merge applies: he was got up, and that is two sessions. */
  const out = nsess([
    { t: NU(22, 19, 0), s: 'playing' },
    { t: NU(22, 21, 0), s: 'unavailable' },
    { t: NU(22, 23, 0), s: 'playing' },
    { t: NU(23, 6, 0), s: 'idle' },
  ], [{ t: NU(22, 22, 0), s: 'on' }, { t: NU(22, 22, 5), s: 'off' }],
  { now: NU(23, 8, 0) });
  return out.length === 2;
})());

check('an outage past outage_max_min is not bridged', (() => {
  const arg = [
    { t: NU(22, 19, 0), s: 'playing' },
    { t: NU(22, 20, 0), s: 'unavailable' },
    { t: NU(22, 23, 0), s: 'playing' },
    { t: NU(23, 6, 0), s: 'idle' },
  ];
  const wide = nsess(arg, [], { now: NU(23, 8, 0) });
  const tight = nsess(arg, [], { now: NU(23, 8, 0), outage_max_min: 60 });
  return wide.length === 1 && tight.length === 2;
})());

/* ---- the sound machine left running ----
 *
 * Switching the Hatch ON is unambiguous sleep intent. Switching it OFF is a
 * chore, and the nanny — or a parent — forgets. The door is the witness: an
 * open that STAYS open is him being got up, whatever the speaker is doing.
 * The real day of 2026-08-27 is pinned below, along with the two longest
 * genuine in-session door opens of that week, which must NOT split anything.
 */
check('2026-08-27 is two naps, not one 5h54m nap, when the Hatch is left on', (() => {
  /* Recorded exactly. Hatch playing 09:51:50 straight through to 15:45:39 —
     one session by the old rule. The door: shut at 09:51:46 (put-down), a
     five-second check at 10:01, then OPEN at 11:34:51 and left open until
     14:09:43 (he was up), a seven-second check at 14:11, and open again at
     15:45:17 seconds before the Hatch finally stopped. */
  const hatch = [
    { t: NU(27, 9, 51, 50), s: 'playing' },
    { t: NU(27, 15, 45, 39), s: 'idle' },
  ];
  const door = [
    { t: NU(27, 9, 51, 46), s: 'off' },
    { t: NU(27, 10, 1, 0), s: 'on' }, { t: NU(27, 10, 1, 5), s: 'off' },
    { t: NU(27, 11, 34, 51), s: 'on' }, { t: NU(27, 14, 9, 43), s: 'off' },
    { t: NU(27, 14, 11, 25), s: 'on' }, { t: NU(27, 14, 11, 32), s: 'off' },
    { t: NU(27, 15, 45, 17), s: 'on' }, { t: NU(27, 15, 49, 15), s: 'off' },
  ];
  const out = nsess(hatch, door, { now: NU(27, 16, 0) });
  return out.length === 2
    && out.every((x) => x.night === false)
    /* 1h43m and 1h36m — both inside his observed nap range of 1h26m to 1h56m */
    && out[0].minutes === 103 && out[1].minutes === 96
    /* the session ends WHEN THE DOOR OPENED, not when the Hatch stopped */
    && out[0].to === NU(27, 11, 34, 51)
    /* and the next begins when it shut again, which is the second put-down */
    && out[1].from === NU(27, 14, 9, 43);
})());

check('getting him up is not also counted as an intervention', (() => {
  /* The open that ends the session is the get-up. The retrieval rule already
     drops an open within 'retrieval_window_min' of the end, and a door-ended
     session puts its end exactly on that open — so the two agree rather than
     the split conjuring a wake-up out of the same event. */
  const out = nsess(
    [{ t: NU(27, 9, 51, 50), s: 'playing' }, { t: NU(27, 15, 45, 39), s: 'idle' }],
    [{ t: NU(27, 9, 51, 46), s: 'off' },
      { t: NU(27, 11, 34, 51), s: 'on' }, { t: NU(27, 14, 9, 43), s: 'off' },
      { t: NU(27, 15, 45, 17), s: 'on' }, { t: NU(27, 15, 49, 15), s: 'off' }],
    { now: NU(27, 16, 0) });
  return out.length === 2 && out[0].interventions === 0 && out[1].interventions === 0;
})());

check('a 21-minute propped door at 4am does not end the night', (() => {
  /* 2026-08-25, the longest genuine in-session open of the week: in at
     04:52:41, door held open while he was settled, out at 05:14:00 — and he
     slept on until 07:19. A night threshold under this would call the middle
     of the night a wake-for-the-day. */
  const out = nsess(
    [{ t: NU(24, 19, 4, 24), s: 'playing' }, { t: NU(25, 7, 19, 9), s: 'idle' }],
    [{ t: NU(24, 19, 16, 10), s: 'on' }, { t: NU(24, 19, 16, 18), s: 'off' },
      { t: NU(25, 4, 52, 41), s: 'on' }, { t: NU(25, 5, 14, 0), s: 'off' },
      { t: NU(25, 7, 19, 2), s: 'on' }],
    { now: NU(25, 8, 0) });
  return out.length === 1 && out[0].night === true;
})());

check('a nine-minute visit during a nap does not end the nap', (() => {
  /* 2026-08-23, the longest genuine in-nap open of the week: 09:26:19 to
     09:35:44. The nap threshold is 30, so this has three times the margin. */
  const out = nsess(
    [{ t: NU(23, 9, 26, 8), s: 'playing' }, { t: NU(23, 11, 5, 51), s: 'idle' }],
    [{ t: NU(23, 9, 26, 19), s: 'on' }, { t: NU(23, 9, 35, 44), s: 'off' },
      { t: NU(23, 9, 36, 39), s: 'on' }, { t: NU(23, 9, 37, 0), s: 'off' },
      { t: NU(23, 11, 5, 45), s: 'on' }],
    { now: NU(23, 12, 0) });
  return out.length === 1 && out[0].minutes === 100;
})());

check('a door standing open NOW leaves no phantom nap in progress', (() => {
  /* The Hatch is still playing and the door has been open an hour. That is a
     speaker running in an empty room, not a nap that started the moment
     somebody carried him out — a zero-minute active session would be the card
     reading a get-up as a put-down. */
  const out = nsess(
    [{ t: NU(27, 9, 51, 50), s: 'playing' }],
    [{ t: NU(27, 9, 51, 46), s: 'off' }, { t: NU(27, 11, 34, 51), s: 'on' }],
    { now: NU(27, 12, 40) });
  return out.length === 1 && out[0].active !== true
    && out[0].to === NU(27, 11, 34, 51);
})());

check('wake_open_min resolves per kind, then flat, then default', (() => {
  const hatch = [{ t: NU(27, 9, 51, 50), s: 'playing' },
    { t: NU(27, 15, 45, 39), s: 'idle' }];
  /* a ten-minute open: under the 30-minute nap default, over a configured 5 */
  const door = [{ t: NU(27, 9, 51, 46), s: 'off' },
    { t: NU(27, 12, 0, 0), s: 'on' }, { t: NU(27, 12, 10, 0), s: 'off' }];
  const dflt = nsess(hatch, door, { now: NU(27, 16, 0) });
  const flat = nsess(hatch, door, { now: NU(27, 16, 0), wake_open_min: 5 });
  const kind = nsess(hatch, door, { now: NU(27, 16, 0), nap: { wake_open_min: 5 } });
  const other = nsess(hatch, door, { now: NU(27, 16, 0), night: { wake_open_min: 5 } });
  return dflt.length === 1 && flat.length === 2 && kind.length === 2
    && other.length === 1;
})());

check('a blind night is out of the door-derived band, like a hand-logged one', (() => {
  /* A band is a claim about his normal. A lower-bound count cannot narrow it
     and an outage-inflated stretch cannot widen it — the same argument that
     keeps hand-logged nights out of these two. */
  const nights = [
    { night: true, day: '20260819', from: NU(19, 19, 0), asleepMinutes: 600, interventions: 2, longestStretch: 200 },
    { night: true, day: '20260820', from: NU(20, 19, 0), asleepMinutes: 620, interventions: 3, longestStretch: 210 },
    { night: true, day: '20260821', from: NU(21, 19, 0), asleepMinutes: 610, interventions: 2, longestStretch: 205 },
    { night: true, day: '20260822', from: NU(22, 19, 0), asleepMinutes: 660, interventions: 9, longestStretch: 500, blindMin: 123 },
  ];
  const clean = SH.helpers.nurseryNorms(nights.slice(0, 3));
  const withBlind = SH.helpers.nurseryNorms(nights);
  return withBlind.blindNights === 1
    && withBlind.ins.mean === clean.ins.mean
    && withBlind.longest.mean === clean.longest.mean
    /* the sleep band DOES take it — how long he slept is not door-derived */
    && withBlind.asleep.mean !== clean.asleep.mean;
})());

check('a plain idle gap is still judged by merge_gap_min, not bridged', (() => {
  /* The whole point of separating the two states: the speaker SAYING it
     stopped is evidence, and an hour of it is a different session. */
  const out = nsess([
    { t: NU(22, 19, 0), s: 'playing' }, { t: NU(22, 21, 0), s: 'idle' },
    { t: NU(22, 23, 0), s: 'playing' }, { t: NU(23, 6, 0), s: 'idle' },
  ], [], { now: NU(23, 8, 0) });
  return out.length === 2 && !out[0].blindMin;
})());

/* The real thing: mounting the sensor produced ten transitions in 34 seconds,
   five of them under 300ms. Counted raw that is ten interventions. */
check('mounting chatter does not become ten interventions', (() => {
  /* The real recorded burst, against the real session it fell inside: the
     Hatch ran 08:30:08 to 09:10:36, so these land 35 minutes in — past the
     nap exit window, so they are read as visits rather than a put-down.
     Ten raw opens, ONE visit. It read as three when a visit was anything inside
     60 seconds, then two once a visit became a PAIR of opens, and now one:
     every open in the burst falls within `door_merge_sec` of the moment the
     door last shut, which is what the burst was — a single continuous episode
     of the door being handled while the sensor was mounted. The guarantee this
     test exists for — ten opens must not become ten interventions — only gets
     stronger, and `visit_max_min` from the first entry is still the brake on a
     bounce chain. */
  const door = [
    { t: NT(9, 5, 37), s: 'on' }, { t: NT(9, 5, 41), s: 'off' },
    { t: NT(9, 5, 42), s: 'on' }, { t: NT(9, 5, 43), s: 'off' },
    { t: NT(9, 5, 59), s: 'on' }, { t: NT(9, 5, 59), s: 'off' },
    { t: NT(9, 6, 0), s: 'on' }, { t: NT(9, 6, 0), s: 'off' },
    { t: NT(9, 6, 2), s: 'on' }, { t: NT(9, 6, 2), s: 'off' },
    { t: NT(9, 6, 5), s: 'on' }, { t: NT(9, 6, 7), s: 'off' },
    { t: NT(9, 6, 10), s: 'on' }, { t: NT(9, 6, 10), s: 'off' },
    { t: NT(9, 6, 11), s: 'on' }, { t: NT(9, 6, 49), s: 'off' },
    { t: NT(9, 6, 59), s: 'on' }, { t: NT(9, 9, 25), s: 'off' },
    { t: NT(9, 9, 32), s: 'on' }, { t: NT(9, 10, 37), s: 'off' },
  ];
  /* Ends well after the burst so the retrieval rule cannot also apply — this
     test is about chatter alone. */
  const s = nsess(
    [{ t: NT(8, 30, 8), s: 'playing' }, { t: NT(10, 30), s: 'idle' }],
    door, { now: NT(11, 0) });
  return s.length === 1 && s[0].interventions === 1;
})());

check('a sub-second flicker alone is never an intervention', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(21, 0, 0), s: 'on' }, { t: NT(21, 0, 0), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 0;
})());

check('going in and coming out is one visit, not two', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(21, 0, 0), s: 'on' }, { t: NT(21, 0, 8), s: 'off' },
     { t: NT(21, 0, 40), s: 'on' }, { t: NT(21, 0, 48), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 1;
})());

check('two separate visits count twice', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(21, 0), s: 'on' }, { t: NT(21, 0, 10), s: 'off' },
     { t: NT(22, 0), s: 'on' }, { t: NT(22, 0, 10), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 2;
})());

check('a door open outside any session is ignored entirely', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(15, 0), s: 'on' }, { t: NT(15, 0, 30), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 0;
})());

/* The agreed rule: first session starting after 18:00 is the night. */
check('an afternoon session is a nap and an evening one is the night', (() => {
  const s = nsess([
    { t: NT(13, 0), s: 'playing' }, { t: NT(14, 30), s: 'idle' },
    { t: NT(20, 15), s: 'playing' }, { t: NT(23, 30), s: 'idle' },
  ], [], { now: NT(23, 30) });
  return s[0].night === false && s[1].night === true;
})());

check('a night restarted after midnight files under the evening it began', (() => {
  const s = nsess([{ t: new Date(2026, 7, 8, 1, 30).getTime(), s: 'playing' },
    { t: new Date(2026, 7, 8, 6, 0).getTime(), s: 'idle' }],
    [], { now: new Date(2026, 7, 8, 7, 0).getTime() });
  return s[0].night === true && s[0].day === '2026-08-07';
})());

check('the day key is local, not UTC — an 8pm bedtime files under today', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }], [],
    { now: NT(23, 30) });
  return s[0].day === '2026-08-07';
})());

check('a held-open door still counts while the session runs', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }], [{ t: NT(21, 0), s: 'on' }],
    { now: NT(21, 5) });
  return s[0].interventions === 1 && s[0].active === true;
})());

/* The put-down. Someone must be IN the room to start the Hatch, so the first
   door-open of a session is them leaving. Counting it made every session read
   one intervention high — the sock's settling stir in a new costume. */
check('walking out after the put-down is not an intervention', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(20, 4), s: 'on' }, { t: NT(20, 4, 20), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 0 && s[0].hadExit === true;
})());

check('the door closing behind them is when he is actually alone', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(20, 12), s: 'on' }, { t: NT(20, 13), s: 'off' }], { now: NT(23, 0) });
  return s[0].settleMinutes === 13 && s[0].minutes === 180;
})());

check('sitting with him a while at bedtime still reads as settling', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(20, 14, 30), s: 'on' }, { t: NT(20, 15), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 0 && s[0].settleMinutes === 15;
})());

/* Naps here run as short as twenty minutes. A single 45-minute exit window was
   longer than the whole nap, so every door open was swallowed as the put-down
   and a short nap could never report an intervention at all. */
/* An intervention early in a nap means he had not started the nap yet, so it
   belongs to settling — the window swallowing it is the intended behaviour,
   not a tolerated cost. A nap only reports interventions once he is properly
   down. */
check('an early nap visit counts as settling, not an intervention', (() => {
  const s = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(13, 20), s: 'idle' }],
    [{ t: NT(13, 2), s: 'on' }, { t: NT(13, 2, 30), s: 'off' },
     { t: NT(13, 14), s: 'on' }, { t: NT(13, 15), s: 'off' }], { now: NT(14, 0) });
  return s.length === 1 && s[0].night === false
    && s[0].hadExit === true && s[0].interventions === 0
    && s[0].settledAt === NT(13, 15);
})());

check('a long nap still reports a visit past the window', (() => {
  const s = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(15, 0), s: 'idle' }],
    [{ t: NT(13, 6), s: 'on' }, { t: NT(13, 7), s: 'off' },
     { t: NT(14, 10), s: 'on' }, { t: NT(14, 11), s: 'off' }], { now: NT(15, 0) });
  return s[0].interventions === 1 && s[0].settledAt === NT(13, 7);
})());

check('the nap window is tighter than the night one', (() => {
  /* Same 28-minute offset: past the nap window, still inside the night one. */
  const nap = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(15, 0), s: 'idle' }],
    [{ t: NT(13, 28), s: 'on' }, { t: NT(13, 29), s: 'off' }], { now: NT(15, 0) });
  const night = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(20, 28), s: 'on' }, { t: NT(20, 29), s: 'off' }], { now: NT(23, 0) });
  return nap[0].interventions === 1 && nap[0].hadExit === false
    && night[0].interventions === 0 && night[0].hadExit === true;
})());

/* The live settle that disproved "the first door-open is them leaving": the
   door was already open when the Hatch went on, closed with her INSIDE, and
   she left minutes later. Taking the first open banked her arrival as the exit
   and would have counted her departure as intervention #1. */
check('a settle where the door closes with her still inside', (() => {
  const s = nsess([{ t: NT(10, 6, 40), s: 'playing' }, { t: NT(10, 50), s: 'idle' }], [
    { t: NT(9, 56, 27), s: 'on' }, { t: NT(10, 7, 31), s: 'off' },
    { t: NT(10, 7, 32), s: 'on' }, { t: NT(10, 8, 4), s: 'off' },
    { t: NT(10, 12, 0), s: 'on' }, { t: NT(10, 12, 30), s: 'off' },
  ], { now: NT(10, 50) });
  /* Settled when she actually left, not when she shut the door behind her. */
  return s[0].interventions === 0 && s[0].hadExit === true
    && s[0].settledAt === NT(10, 12, 30);
})());

check('a visit well past the window still counts', (() => {
  const s = nsess([{ t: NT(10, 6, 40), s: 'playing' }, { t: NT(11, 30), s: 'idle' }], [
    { t: NT(10, 7, 32), s: 'on' }, { t: NT(10, 8, 4), s: 'off' },
    { t: NT(10, 12, 0), s: 'on' }, { t: NT(10, 12, 30), s: 'off' },
    { t: NT(10, 45, 0), s: 'on' }, { t: NT(10, 46, 0), s: 'off' },
  ], { now: NT(11, 30) });
  /* Settling ran to 10:12:30 — the last event inside the window — and the
     10:45 visit is a real one. */
  return s[0].interventions === 1 && s[0].settledAt === NT(10, 12, 30);
})());

check('ducking back in before the quiet gap is still settling', (() => {
  const s = nsess([{ t: NT(10, 6, 40), s: 'playing' }, { t: NT(10, 50), s: 'idle' }], [
    { t: NT(10, 12, 0), s: 'on' }, { t: NT(10, 12, 30), s: 'off' },
    { t: NT(10, 14, 0), s: 'on' }, { t: NT(10, 14, 40), s: 'off' },
  ], { now: NT(10, 50) });
  return s[0].interventions === 0 && s[0].settledAt === NT(10, 14, 40);
})());

/* Judging the gap by time alone fused a nap, twelve minutes awake and the next
   nap into one bogus session. Someone going in is the boundary. */
check('two naps separated by getting him up stay two naps', (() => {
  const s = nsess([
    { t: NT(9, 0), s: 'playing' }, { t: NT(9, 25), s: 'idle' },
    { t: NT(9, 37), s: 'playing' }, { t: NT(10, 5), s: 'idle' },
  ], [{ t: NT(9, 26), s: 'on' }, { t: NT(9, 26, 30), s: 'off' }], { now: NT(11, 0) });
  return s.length === 2;
})());

check('a Hatch that stops with nobody entering is one session, not two', (() => {
  const s = nsess([
    { t: NT(9, 0), s: 'playing' }, { t: NT(9, 25), s: 'idle' },
    { t: NT(9, 28), s: 'playing' }, { t: NT(10, 5), s: 'idle' },
  ], [], { now: NT(11, 0) });
  return s.length === 1 && s[0].splits === 2;
})());

check('a nap rule can be tuned without disturbing the night rule', (() => {
  const cfg = { nap: { exit_window_min: 2 }, now: NT(14, 0) };
  const s = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(13, 30), s: 'idle' }],
    [{ t: NT(13, 4), s: 'on' }, { t: NT(13, 5), s: 'off' }], cfg);
  return s[0].hadExit === false && s[0].interventions === 1;
})());

check('a first entry hours in is a real intervention, not a put-down exit', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 59), s: 'idle' }],
    [{ t: NT(22, 30), s: 'on' }, { t: NT(22, 31), s: 'off' }], { now: NT(23, 59) });
  return s[0].interventions === 1 && s[0].hadExit === false && s[0].settleMinutes === 0;
})());

check('the exit is dropped but everything after it still counts', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 59), s: 'idle' }],
    [{ t: NT(20, 4, 30), s: 'on' }, { t: NT(20, 5), s: 'off' },
     { t: NT(21, 30), s: 'on' }, { t: NT(21, 31), s: 'off' },
     { t: NT(22, 45), s: 'on' }, { t: NT(22, 46), s: 'off' }], { now: NT(23, 59) });
  return s[0].interventions === 2 && s[0].settleMinutes === 5;
})());

check('ducking straight back in is part of leaving, not a first intervention', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(20, 5), s: 'on' }, { t: NT(20, 5, 20), s: 'off' },
     { t: NT(20, 5, 40), s: 'on' }, { t: NT(20, 6), s: 'off' }], { now: NT(23, 0) });
  return s[0].interventions === 0;
})());

check('a session nobody entered has no exit and settles at bedtime', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }], [],
    { now: NT(23, 0) });
  return s[0].hadExit === false && s[0].settleMinutes === 0 && s[0].interventions === 0;
})());

check('duration still measures the whole Hatch span, not from settled', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 0), s: 'idle' }],
    [{ t: NT(20, 30), s: 'on' }, { t: NT(20, 31), s: 'off' }], { now: NT(23, 0) });
  return s[0].minutes === 180;
})());

/* Commissioning noise: setting the sensor up, and switching the sound machine
   on to see what it reports, both look exactly like sleep. */
check('ignore_before drops the commissioning session', (() => {
  const s = nsess([{ t: NT(8, 30), s: 'playing' }, { t: NT(9, 10), s: 'idle' },
    { t: NT(13, 0), s: 'playing' }, { t: NT(14, 0), s: 'idle' }], [],
    { now: NT(15, 0), ignore_before: NT(12, 0) });
  return s.length === 1 && s[0].from === NT(13, 0);
})());

check('ignore_before accepts an ISO string as well as epoch ms', (() => {
  const iso = new Date(NT(12, 0)).toISOString();
  const s = nsess([{ t: NT(8, 30), s: 'playing' }, { t: NT(9, 10), s: 'idle' },
    { t: NT(13, 0), s: 'playing' }, { t: NT(14, 0), s: 'idle' }], [],
    { now: NT(15, 0), ignore_before: iso });
  return s.length === 1;
})());

check('a session in progress survives the cut — it is happening now', (() => {
  const s = nsess([{ t: NT(8, 30), s: 'playing' }], [], { now: NT(9, 0), ignore_before: NT(12, 0) });
  return s.length === 1 && s[0].active === true;
})());

check('an unparseable ignore_before hides nothing rather than everything', (() => {
  const s = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(14, 0), s: 'idle' }], [],
    { now: NT(15, 0), ignore_before: 'not a date' });
  return s.length === 1;
})());


/* The live settle, end to end, exactly as recorded on 2026-08-07. This is the
   sequence that broke two earlier rules, so it is pinned. */
check('the real 2026-08-07 settle reads as 16m and zero interventions', (() => {
  const s = nsess(
    [{ t: NT(10, 0), s: 'idle' }, { t: NT(10, 6, 40), s: 'playing' }, { t: NT(11, 40), s: 'idle' }],
    [{ t: NT(9, 56, 27), s: 'on' }, { t: NT(10, 7, 31), s: 'off' },
     { t: NT(10, 7, 32), s: 'on' }, { t: NT(10, 8, 4), s: 'off' },
     { t: NT(10, 22, 19), s: 'on' }, { t: NT(10, 22, 26), s: 'off' }],
    { now: NT(11, 40) });
  return s.length === 1 && s[0].interventions === 0
    && s[0].settledAt === NT(10, 22, 26) && s[0].settleMinutes === 16;
})());

/* The real 2026-08-07 NIGHT put-down: four trips over 33 minutes. Measured
   from the session start the 30-minute window closed at 19:36:19 and the last
   trip missed it by 2m32s, so the card marked him settled at 19:32 and called
   the actual final exit intervention #1 — starting asleepMinutes while someone
   was still in the room. Pinned for the same reason the 10:06 settle is. */
check('the real 2026-08-07 night put-down is four trips of settling, not three', (() => {
  const s = nsess(
    [{ t: NT(18, 30), s: 'idle' }, { t: NT(19, 6, 19), s: 'playing' }],
    [{ t: NT(19, 5, 25), s: 'on' }, { t: NT(19, 5, 36), s: 'off' },
     { t: NT(19, 5, 39), s: 'on' }, { t: NT(19, 5, 40), s: 'off' },
     { t: NT(19, 23, 19), s: 'on' }, { t: NT(19, 23, 23), s: 'off' },
     { t: NT(19, 25, 34), s: 'on' }, { t: NT(19, 25, 38), s: 'off' },
     { t: NT(19, 32, 11), s: 'on' }, { t: NT(19, 32, 15), s: 'off' },
     { t: NT(19, 38, 51), s: 'on' }, { t: NT(19, 39, 0), s: 'off' }],
    { now: NT(21, 0) });
  return s.length === 1 && s[0].interventions === 0
    && s[0].settledAt === NT(19, 39, 0) && s[0].settleMinutes === 33;
})());

/* The real 2026-08-07 wake-up: in at 22:05:13, out at 22:17:22. Twelve minutes
   apart, so `door_merge_sec` (60s) counted it twice — a visit is bounded by how
   long you STAY, not by how fast you come back. Pinned. */
check('going in and coming out twelve minutes later is ONE intervention', (() => {
  const s = nsess(
    [{ t: NT(19, 6, 19), s: 'playing' }],
    [{ t: NT(19, 23, 19), s: 'on' }, { t: NT(19, 23, 23), s: 'off' },
     { t: NT(19, 38, 51), s: 'on' }, { t: NT(19, 39, 0), s: 'off' },
     { t: NT(22, 5, 13), s: 'on' }, { t: NT(22, 5, 19), s: 'off' },
     { t: NT(22, 17, 22), s: 'on' }, { t: NT(22, 17, 32), s: 'off' }],
    { now: NT(23, 30) });
  return s.length === 1 && s[0].interventions === 1
    && s[0].events.length === 1 && s[0].events[0] === NT(22, 5, 13);
})());

/* The pairing absorbs exactly ONE open, never a chain — otherwise a visit every
   twenty minutes would swallow the night, which is the failure the settle chain
   needed a cap for. */
check('a third open is a new visit, not a second exit', (() => {
  const s = nsess(
    [{ t: NT(19, 0), s: 'playing' }],
    [{ t: NT(22, 0), s: 'on' }, { t: NT(22, 0, 8), s: 'off' },
     { t: NT(22, 12), s: 'on' }, { t: NT(22, 12, 8), s: 'off' },
     { t: NT(22, 40), s: 'on' }, { t: NT(22, 40, 8), s: 'off' },
     { t: NT(22, 52), s: 'on' }, { t: NT(22, 52, 8), s: 'off' }],
    { now: NT(23, 30) })[0];
  return s.interventions === 2;
})());

/* The real 2026-08-11 night, both halves of it. The put-down is the same in
   each: in at 19:00:32, out at 19:01:18. */
const N0811 = [{ t: NT(19, 0, 32), s: 'on' }, { t: NT(19, 0, 35), s: 'off' },
  { t: NT(19, 1, 18), s: 'on' }, { t: NT(19, 1, 22), s: 'off' }];

/* In at 00:19:30, the door shut behind them at 00:19:35 and was pulled open
   again 1.3 SECONDS later and propped for eleven minutes, then out at 00:34:33.
   That propping open was read as the exit, which left the real exit to be read
   as a fresh entry: one wake-up, reported as two. The shape had a test already
   ('a door held open past the session end') and it passed — there the stray
   second entry happened to be popped by the retrieval rule. */
check('the door pulled straight back open is not them leaving', (() => {
  const s = nsess(
    [{ t: NT(18, 51, 20), s: 'playing' }, { t: NT(23, 59), s: 'idle' }],
    N0811.concat([
      { t: NT(22, 19, 30), s: 'on' }, { t: NT(22, 19, 35), s: 'off' },
      { t: NT(22, 19, 36), s: 'on' }, { t: NT(22, 30, 37), s: 'off' },
      { t: NT(22, 34, 33), s: 'on' }, { t: NT(22, 34, 45), s: 'off' }]),
    { now: NT(23, 59) })[0];
  return s.interventions === 1 && s.events[0] === NT(22, 19, 30);
})());

/* Same night, earlier: in at 19:46:54, out at 19:56:03, back in at 19:57:28 —
   79 seconds after the door shut — and finally out at 20:08:35. `door_merge_sec`
   at 60s missed the return by nineteen seconds and started a second visit, so
   one trip reported as two. `reentry_sec` is the wider window that catches it,
   and it has to be a separate knob: 120 applied to a bounce would swallow the
   2026-08-10 night's genuine 97-second step-out. */
check('stepping back in eighty seconds later is the same visit', (() => {
  const s = nsess(
    [{ t: NT(18, 51, 20), s: 'playing' }, { t: NT(23, 59), s: 'idle' }],
    N0811.concat([
      { t: NT(19, 46, 54), s: 'on' }, { t: NT(19, 46, 58), s: 'off' },
      { t: NT(19, 56, 3), s: 'on' }, { t: NT(19, 56, 9), s: 'off' },
      { t: NT(19, 56, 11), s: 'on' }, { t: NT(19, 56, 12), s: 'off' },
      { t: NT(19, 57, 28), s: 'on' }, { t: NT(19, 57, 32), s: 'off' },
      { t: NT(20, 8, 35), s: 'on' }, { t: NT(20, 8, 43), s: 'off' }]),
    { now: NT(23, 59) })[0];
  return s.interventions === 1 && s.events[0] === NT(19, 46, 54);
})());

/* The brake. Chaining alone would let a visit every twenty minutes swallow a
   whole night, which is the failure mode a fixed window could not have. */
check('settle_max_min stops the chain running away with the night', (() => {
  const door = [];
  for (let m = 20; m <= 200; m += 20) {
    door.push({ t: NT(19, m), s: 'on' }, { t: NT(19, m, 10), s: 'off' });
  }
  const s = nsess(
    [{ t: NT(19, 0), s: 'playing' }, { t: NT(23, 59), s: 'idle' }], door,
    { now: NT(23, 59) })[0];
  return s.settleMinutes <= 60 && s.interventions > 0;
})());


/* Settling is not sleep. The Hatch span is time in the sleep environment; the
   reported figure is from being left alone to the end. settledAt is when they
   LEFT, not when he dropped off, so this is a lower bound and the span an
   upper one — the card names both rather than folding a quarter of an hour of
   ambiguity into "slept". */
check('the three durations are distinct and add up', (() => {
  const s = nsess(
    [{ t: NT(10, 6, 40), s: 'playing' }, { t: NT(11, 40), s: 'idle' }],
    [{ t: NT(10, 7, 32), s: 'on' }, { t: NT(10, 8, 4), s: 'off' },
     { t: NT(10, 22, 19), s: 'on' }, { t: NT(10, 22, 26), s: 'off' }],
    { now: NT(12, 0) })[0];
  return s.minutes === 93 && s.settleMinutes === 16 && s.asleepMinutes === 78
    && Math.abs(s.minutes - (s.settleMinutes + s.asleepMinutes)) <= 1;
})());

check('a session nobody settled reports its whole span as asleep', (() => {
  const s = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(14, 0), s: 'idle' }], [],
    { now: NT(15, 0) })[0];
  return s.settleMinutes === 0 && s.asleepMinutes === 60 && s.minutes === 60;
})());


/* Going in to get him is not an intervention. On the real 10:58 nap the door
   opened six seconds before the sound machine stopped. */
check('the retrieval at the end of a nap is not an intervention', (() => {
  const s = nsess(
    [{ t: NT(10, 6, 40), s: 'playing' }, { t: NT(10, 58, 51), s: 'idle' }],
    [{ t: NT(10, 7, 32), s: 'on' }, { t: NT(10, 8, 4), s: 'off' },
     { t: NT(10, 22, 19), s: 'on' }, { t: NT(10, 22, 26), s: 'off' },
     { t: NT(10, 58, 45), s: 'on' }, { t: NT(11, 2, 0), s: 'off' }],
    { now: NT(12, 0) })[0];
  return s.interventions === 0 && s.settledAt === NT(10, 22, 26);
})());

check('a genuine visit well before the end still counts', (() => {
  const s = nsess(
    [{ t: NT(10, 0), s: 'playing' }, { t: NT(12, 0), s: 'idle' }],
    [{ t: NT(10, 2), s: 'on' }, { t: NT(10, 3), s: 'off' },
     { t: NT(11, 0), s: 'on' }, { t: NT(11, 1), s: 'off' },
     { t: NT(11, 58), s: 'on' }, { t: NT(12, 1), s: 'off' }],
    { now: NT(12, 30) })[0];
  /* 11:00 counts; 11:58 is the retrieval. */
  return s.interventions === 1;
})());

check('a running session has no end, so nothing is treated as retrieval', (() => {
  const s = nsess([{ t: NT(10, 0), s: 'playing' }],
    [{ t: NT(10, 2), s: 'on' }, { t: NT(10, 3), s: 'off' },
     { t: NT(11, 0), s: 'on' }, { t: NT(11, 1), s: 'off' }],
    { now: NT(11, 2) })[0];
  return s.active === true && s.interventions === 1;
})());

/* A night that has not happened and a night of no sleep are different facts. */
check('no night recorded reads as no data, not as a zero-length night', (() => {
  const sh = new SH();
  sh.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d' }] });
  sh._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} } } };
  sh._testNow = NT(15, 0);
  const nap = NT(10, 30);
  sh._nursery = {
    'media_player.h': [{ t: nap, s: 'playing' }, { t: nap + 40 * 60000, s: 'idle' }],
    'binary_sensor.d': [],
  };
  const html = sh._secNursery(sh._config.sections[0]);
  return /NO NIGHT YET/.test(html) && !/<b>0m<\/b><small>LAST NIGHT/.test(html);
})());



/* The door is often already cracked when the sound machine goes on, so the
   open that matters STRADDLES the session start. Requiring from >= start
   dropped it, and if the parent simply pulls the cracked door shut on the way
   out that close is the only settling signal there is. Observed 2026-08-07:
   door open since before 12:30, Hatch on at 14:18:41. */
check('a door cracked before the session still marks the settle', (() => {
  const s = nsess([{ t: NT(14, 18, 41), s: 'playing' }],
    [{ t: NT(12, 30), s: 'on' }, { t: NT(14, 23, 40), s: 'off' }],
    { now: NT(14, 28) })[0];
  return s.hadExit === true && s.settledAt === NT(14, 23, 40) && s.settleMinutes === 5;
})());

check('a cracked door still open means settling is still going', (() => {
  const s = nsess([{ t: NT(14, 18, 41), s: 'playing' }],
    [{ t: NT(12, 30), s: 'on' }], { now: NT(14, 28) })[0];
  /* He has not been left alone yet, so the settle point tracks now. */
  return s.hadExit === true && s.settledAt === NT(14, 28);
})());

check('the real cracked-door settle reads 5m and zero interventions', (() => {
  const s = nsess([{ t: NT(12, 30), s: 'idle' }, { t: NT(14, 18, 41), s: 'playing' }],
    [{ t: NT(12, 30), s: 'on' }, { t: NT(14, 18, 46), s: 'off' },
     { t: NT(14, 21, 13), s: 'on' }, { t: NT(14, 23, 40), s: 'off' }],
    { now: NT(14, 28) })[0];
  return s.settledAt === NT(14, 23, 40) && s.settleMinutes === 5 && s.interventions === 0;
})());

check('clamping judges the door by its real duration, not the clamped one', (() => {
  /* Open for hours, closing 1s after the session starts: a flicker by the
     clamped span, obviously not one by the real span. */
  const s = nsess([{ t: NT(14, 0, 0), s: 'playing' }],
    [{ t: NT(12, 0), s: 'on' }, { t: NT(14, 0, 1), s: 'off' }],
    { now: NT(15, 0) })[0];
  return s.hadExit === true && s.settledAt === NT(14, 0, 1);
})());

/* The real 2026-08-10 night: door opens at 22:48:01, 22:49:44, 22:50:13 and
   23:05:15 — the parent going in, stepping out, ducking straight back in
   (29s later), and finally leaving for good. `door_merge_sec` (60s) used to
   DISCARD that 22:50:13 re-entry as chatter, which left the 23:05:15 close
   with nothing to pair against — so it read as a fresh entry and reported
   one wake-up as two, seventeen minutes apart. */
check('a bounce back in resumes the visit rather than starting a second one', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 59), s: 'idle' }],
    [{ t: NT(22, 48, 1), s: 'on' }, { t: NT(22, 48, 7), s: 'off' },
     { t: NT(22, 49, 44), s: 'on' }, { t: NT(22, 49, 49), s: 'off' },
     { t: NT(22, 50, 13), s: 'on' }, { t: NT(22, 50, 17), s: 'off' },
     { t: NT(23, 5, 15), s: 'on' }, { t: NT(23, 5, 24), s: 'off' }],
    { now: NT(23, 59) })[0];
  return s.interventions === 1;
})());

/* Same night, the morning get-up: door opened 06:15:03, closed 7s later,
   reopened 06:15:11 and stayed open (he was carried out and nobody shut it
   behind them) until long after the Hatch had already gone idle. That is
   outside `retrieval_window_min` by a wide margin, but a door held open past
   the session's own end is unambiguous — it must not read as a fourth
   wake-up, and the entry that led into it comes off the list too. */
check('a door held open past the session end is the get-up, not a wake-up', (() => {
  const s = nsess([{ t: NT(5, 0), s: 'playing' }, { t: NT(6, 36, 49), s: 'idle' }],
    [{ t: NT(5, 53, 17), s: 'on' }, { t: NT(5, 53, 23), s: 'off' },
     { t: NT(5, 53, 24), s: 'on' }, { t: NT(5, 54, 47), s: 'off' },
     { t: NT(6, 15, 3), s: 'on' }, { t: NT(6, 15, 10), s: 'off' },
     { t: NT(6, 15, 11), s: 'on' }, { t: NT(9, 16, 55), s: 'off' }],
    { now: NT(10, 0) })[0];
  return s.interventions === 1;
})());

check('no history at all yields no sessions rather than throwing',
  nsess(undefined, undefined, { now: NT(12, 0) }).length === 0);

/* setConfig validates section types against a whitelist and THROWS on an
   unknown one, which Lovelace turns into "Configuration error" for the entire
   card — every other section goes down with it. Adding a renderer without
   adding the type to PS_SECTIONS shipped exactly that in v1.31.0. */
check('setConfig accepts a nursery section', (() => {
  try {
    new SH().setConfig({ sections: [{ type: 'nursery', key: 'j', hatch: 'media_player.h', door: 'binary_sensor.d' }] });
    return true;
  } catch (e) { return false; }
})());

check('setConfig still rejects a genuinely unknown section type', (() => {
  try { new SH().setConfig({ sections: [{ type: 'nonsense', key: 'x' }] }); return false; }
  catch (e) { return /unknown section type/.test(e.message); }
})());

/* The structural guard: the accept-list and the renderer dispatch must name
   the same set. Either half alone is a card that throws. */
check('every accepted section type has a renderer, and vice versa', (() => {
  const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
  const listed = (/const PS_SECTIONS = \[([\s\S]*?)\];/.exec(core) || [])[1] || '';
  const accepted = (listed.match(/"([a-z]+)"/g) || []).map((s) => s.replace(/"/g, '')).sort();
  const dispatch = (/const body = \{([\s\S]*?)\}\[sec\.type\]\(\);/.exec(core) || [])[1] || '';
  const rendered = (dispatch.match(/^\s*([a-z]+):/gm) || [])
    .map((s) => s.trim().replace(':', '')).sort();
  return accepted.length > 0 && accepted.join(',') === rendered.join(',');
})());

/* ---------------------------------------------------------------------------
   crew — TWO INDEPENDENT ZONES. The robots share a row and nothing else: one
   is dispatched to a room, the other is read for trends. A single section-level
   expand dumped both control sets on screen at once.
   --------------------------------------------------------------------------- */
const crewCfg = {
  type: 'crew', key: 'crew', title: 'Crew',
  vacuum: { entity: 'vacuum.j', name: 'Jeeves', battery: 'sensor.batt',
    dirty_water: 'sensor.dirty', filter: 'sensor.filt', progress: 'sensor.prog',
    current_room: 'sensor.room', cleaning_mode: 'select.mode', suction: 'select.suck',
    room_select: 'input_select.room', room_script: 'script.clean_room',
    emptied_button: 'input_button.emptied', map_sheet: 'vacuum',
    wash_counter: 'counter.washes', wash_capacity: 'input_number.cap',
    base_status: 'sensor.base', water_above: 80,
    wear: [{ label: 'Filter', entity: 'sensor.filt' }, { label: 'Main brush', entity: 'sensor.brush' }],
    mileage: { area: 'sensor.area', runs: 'sensor.runs', path_width_m: 0.3 },
    nightly: { automation: 'automation.bedtime', mop_flag: 'input_boolean.mop',
      active: 'input_boolean.running', mode_text: 'input_text.mode' },
    deep_clean: { automation: 'automation.deep', last: 'input_datetime.deep' } },
  litter: { entity: 'vacuum.l', name: 'Litter box', litter_level: 'sensor.lit',
    waste_drawer: 'sensor.drawer', reset_button: 'button.reset', trend_days: 30,
    pet: { name: 'Crouton', weight: 'sensor.wt', visits: 'sensor.visits',
      scoops: 'sensor.cycles' } },
  washer: { entity: 'input_select.washer', name: 'Washer', start_time: 'input_datetime.ws' },
};
const crewStates = {
  /* The water facts ride the vacuum's own attributes, as Dreame publishes them
     — booleans and Title Case strings, not the enum sensors' slugs. */
  'vacuum.j': { state: 'docked', attributes: {
    low_water: false, clean_water_tank_status: 'Installed',
    dirty_water_tank_status: 'Installed', mop_pad: true,
    washing: false, drying: false, drying_progress: 0 } },
  'counter.washes': { state: '6', attributes: {} },
  'input_number.cap': { state: '20', attributes: {} },
  'sensor.base': { state: 'idle', attributes: {} },
  'input_button.emptied': { state: '2026-08-06T19:22:31.926292+00:00', attributes: {} },
  'sensor.batt': { state: '100', attributes: { unit_of_measurement: '%' } },
  /* 6 wash cycles against a 20-cycle capacity: the proxy and its working agree. */
  'sensor.dirty': { state: '30', attributes: { unit_of_measurement: '%' } },
  'sensor.filt': { state: '14', attributes: { unit_of_measurement: '%' } },
  'sensor.brush': { state: '57', attributes: { unit_of_measurement: '%' } },
  'sensor.prog': { state: 'unavailable', attributes: {} },
  'sensor.room': { state: 'Front Entryway', attributes: {} },
  'select.mode': { state: 'mopping', attributes: {} },
  'select.suck': { state: 'standard', attributes: {} },
  'sensor.area': { state: '59868.86', attributes: { unit_of_measurement: 'ft²' } },
  'sensor.runs': { state: '219', attributes: {} },
  'input_select.room': { state: '1F - Living Room',
    attributes: { options: ['1F - Living Room', '1F - Kitchen', '2F - Office', '2F - Nursery'] } },
  'vacuum.l': { state: 'docked', attributes: {} },
  'sensor.lit': { state: '90', attributes: { unit_of_measurement: '%' } },
  'sensor.drawer': { state: '16', attributes: { unit_of_measurement: '%' } },
  'sensor.wt': { state: '10.09', attributes: { unit_of_measurement: 'lb' } },
  'sensor.visits': { state: '3', attributes: {} },
  'sensor.cycles': { state: '2077', attributes: { unit_of_measurement: 'cycles' } },
  'input_select.washer': { state: 'Off', attributes: {} },
  'input_datetime.ws': { state: '2026-08-06 14:33:28', attributes: {} },
  /* ON means the next run mops — the helper reads as its name says, and the
     automation's leading toggle is the same statement made a second time. */
  'input_boolean.mop': { state: 'on', attributes: {} },
  'input_boolean.running': { state: 'off', attributes: {} },
  'input_text.mode': { state: 'Sweep & Mop', attributes: {} },
  'automation.bedtime': { state: 'on', attributes: {} },
  'automation.deep': { state: 'off', attributes: {} },
  'input_datetime.deep': { state: '2026-04-08 13:01:06', attributes: {} },
};
const mkCrew = (over, open) => {
  const s = new SH();
  s.setConfig({ sections: [crewCfg] });
  s._hass = { states: { ...crewStates, ...(over || {}) } };
  if (open) s._crewOpen = open;
  return s;
};
const crewHtml = mkCrew()._secCrew(crewCfg);
const crewVac = mkCrew(null, { vac: true })._secCrew(crewCfg);
const crewLit = mkCrew(null, { litter: true })._secCrew(crewCfg);

/* --- Media: one sheet, two verbs ------------------------------------------ */

/* Television and music are the same question — what is on — and they were two
   dock buttons answering it. What opens is what is actually on, never a
   remembered preference: you open this sheet BECAUSE something is playing. */
const mediaCfg = (states, pick) => {
  const s = new SH();
  s.setConfig({
    sections: [{ type: 'music', key: 'music', sheet_only: true,
      players: [{ entity: 'media_player.kit', name: 'Kitchen' }],
      default_player: 'media_player.kit' }],
    /* _nowPlaying reads the TOP-LEVEL now_playing block, not the music
       section's players. Without it "music is on" was never true here and the
       old rule's Listen-by-default masked it in every one of these checks. */
    now_playing: { players: [{ entity: 'media_player.kit', name: 'Kitchen' }] },
    sheets: { media: { title: 'Media', card: { type: 'custom:purdy-remote-card',
      tvs: [{ name: 'Living Room', remote: 'remote.lr', media_player: 'media_player.tv' }] } } },
  });
  s._hass = { states, callService: () => {}, callWS: () => {} };
  s._sheet = 'media';
  if (pick) s._mediaPick = pick;
  return s;
};
const TV_ON = { 'media_player.tv': { state: 'playing', attributes: {} },
  'media_player.kit': { state: 'idle', attributes: {} } };
const TV_OFF = { 'media_player.tv': { state: 'off', attributes: {} },
  'media_player.kit': { state: 'idle', attributes: {} } };
const MUSIC_ON = { 'media_player.tv': { state: 'off', attributes: {} },
  'media_player.kit': { state: 'playing',
    attributes: { app_id: 'music_assistant', media_content_type: 'music', media_title: 'A song' } } };

/* Both on, spelled out. It was `{ ...TV_ON, ...MUSIC_ON }`, and MUSIC_ON
   carries `media_player.tv: off` — so the spread turned the television back off
   and the "both on" pair actually tested music-only, twice. It went unnoticed
   because both checks were also passing an uncalled arrow function. */
const BOTH_ON = { 'media_player.tv': { state: 'playing', attributes: {} },
  'media_player.kit': MUSIC_ON['media_player.kit'] };

check('a television on and nothing playing opens Watch', () =>
  mediaCfg(TV_ON)._mediaFace() === 'watch');
check('music playing and the televisions off opens Listen', () =>
  mediaCfg(MUSIC_ON)._mediaFace() === 'listen');
check('nothing on opens Watch — the cold start you actually wanted', () =>
  mediaCfg(TV_OFF)._mediaFace() === 'watch');
check('both on is ambiguous, so Watch takes it', () =>
  mediaCfg(BOTH_ON)._mediaFace() === 'watch');
check('both on is ambiguous, so the tap still wins over the tie-break', () =>
  mediaCfg(BOTH_ON, 'listen')._mediaFace() === 'listen');
check('default_face moves the tie-break without another release', (() => {
  /* The two cases the live state does not decide are the only ones this
     touches. It must NOT override a house that has answered the question. */
  const s = mediaCfg(TV_OFF);
  s._config.sheets.media.default_face = 'listen';
  const m = mediaCfg(MUSIC_ON);
  m._config.sheets.media.default_face = 'listen';
  const t = mediaCfg(TV_ON);
  t._config.sheets.media.default_face = 'listen';
  return s._mediaFace() === 'listen' && m._mediaFace() === 'listen'
    && t._mediaFace() === 'watch';
})());

check('the Watch face leaves a mount point and the Listen face does not', (() => {
  const w = mediaCfg(TV_ON)._sheetHtml([]);
  const l = mediaCfg(MUSIC_ON)._sheetHtml([]);
  return /id="ps-host"/.test(w) && !/id="ps-host"/.test(l);
})());

/* The whole point of the merge is that Listen is the SAME music sheet, not a
   reduced copy of it — the presets, the search box and the rooms all come
   across, which is the mistake v1.25.1 had to fix when music went sheet_only. */
check('the Listen face is the whole music sheet, not a cut-down one', (() => {
  const h = mediaCfg(MUSIC_ON)._sheetHtml([]);
  return /id="ps-q"/.test(h) && /id="ps-res"/.test(h) && /data-pick="media_player\.kit"/.test(h);
})());

/* Merging two dock buttons into one orphans every row that pointed at either —
   the third time this trap has come up on this card, after the music presets
   (v1.25.1) and the vacuum map (v1.50.0). So the rows route themselves. */
check('a now-playing row opens Media on the face matching what was tapped', (() => {
  const s = mediaCfg(MUSIC_ON);
  return /data-sheet="media" data-face="listen"/.test(s._playTarget('listen'))
    && /data-sheet="media" data-face="watch"/.test(s._playTarget('watch'));
})());
check('without a media sheet the old routing is untouched', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'quick', tiles: [] }] });
  return s._playTarget('listen') === 'data-sheet="music"';
})());

check('both faces carry the tabs, so neither is a dead end', (() => {
  const w = mediaCfg(TV_ON)._sheetHtml([]);
  const l = mediaCfg(MUSIC_ON)._sheetHtml([]);
  return /data-media="listen"/.test(w) && /data-media="watch"/.test(w)
    && /data-media="listen"/.test(l) && /data-media="watch"/.test(l);
})());

/* --- the crew moved behind the dock --------------------------------------- */

/* The section measured 329px and spent nearly all of it reporting an absence:
   everything docked, nothing running, washer off. The landing page keeps only
   the moments that need a human; the rest lives in the dock app. */
const crewAlertCfg = { ...crewCfg, alerts_only: true, sheet: 'crew' };
/* A GENUINELY quiet house. The shared fixture's filter is at 14%, under the 20%
   consumables threshold, so it correctly raises a row — this check was reading
   "nothing to report" off a house that had something to report, and passed
   anyway because it was handing `check` an uncalled arrow function. The
   consumable is lifted clear here rather than in the shared states, because
   every other crew check wants that row present. */
check('a quiet crew renders nothing at all on the landing page', () =>
  mkCrew({ 'sensor.filt': { state: '64', attributes: { unit_of_measurement: '%' } } })
    ._secCrew(crewAlertCfg) === '');

check('a finished washer raises a row', (() => {
  const h = mkCrew({ 'input_select.washer': { state: 'Finished', attributes: {} } })
    ._secCrew(crewAlertCfg);
  return /ps-cwneed warn/.test(h) && /has finished/.test(h) && /data-sheet="crew"/.test(h);
})());

check('a full dirty tank carries the Emptied button on its own row', (() => {
  const h = mkCrew({ 'sensor.dirty': { state: '100', attributes: {} } })._secCrew(crewAlertCfg);
  return /Dirty tank full/.test(h) && /class="ps-cwact" type="button" data-crewact="input_button\.press" data-target="input_button\.emptied"/.test(h);
})());

check('a full waste drawer raises a row and a very full one is critical', (() => {
  const at88 = mkCrew({ 'sensor.drawer': { state: '88', attributes: {} } })._secCrew(crewAlertCfg);
  const at97 = mkCrew({ 'sensor.drawer': { state: '97', attributes: {} } })._secCrew(crewAlertCfg);
  return /ps-cwneed warn/.test(at88) && /88%/.test(at88) && /ps-cwneed bad/.test(at97);
})());

/* THE WATER EARNS A ROW, on the rule the disk1 fault failed: an alert a human
   action clears is worth raising; one no action clears is noise. Both of these
   are cleared by walking to the machine. */
check('a full dirty tank raises a row, and says it is an estimate', (() => {
  const h = mkCrew({ 'sensor.dirty': { state: '85', attributes: {} } })._secCrew(crewAlertCfg);
  return /ps-cwneed warn/.test(h) && /Dirty tank 85%/.test(h) && /Jeeves · 6 washes/.test(h);
})());
check('an overflowing dirty tank is critical', (() =>
  /ps-cwneed bad/.test(mkCrew({ 'sensor.dirty': { state: '100', attributes: {} } })
    ._secCrew(crewAlertCfg))));
check('low clean water raises its own row — refilling is not emptying', (() => {
  const h = mkCrew({ 'vacuum.j': { state: 'docked', attributes: {
    ...crewStates['vacuum.j'].attributes, low_water: true } } })._secCrew(crewAlertCfg);
  return /ps-cwneed warn/.test(h) && /low on clean water/.test(h) && /Refill/.test(h);
})());

/* ZERO IS NOT MISSING, and neither is FALSE. A firmware that declines to report
   the pad is not a pad that has been taken off, and a vacuum with no water
   attributes at all must not read "OK" — that is the confident-zero bug wearing
   a boolean. */
check('absent water attributes read as em dashes, never as OK', (() => {
  const h = mkCrew({ 'vacuum.j': { state: 'docked', attributes: {} } })._secCrew(crewCfg);
  return /Clean water<\/em><b class="">—/.test(h) && /Mop pad<\/em><b>—/.test(h);
})());
check('a removed clean tank is not the same fault as a low one', (() => {
  const h = mkCrew({ 'vacuum.j': { state: 'docked', attributes: {
    ...crewStates['vacuum.j'].attributes, clean_water_tank_status: 'Removed' } } })
    ._secCrew(crewCfg);
  return /Tank out/.test(h) && !/>Low</.test(h);
})());
/* BOTH ARCS ARE THE WATER (v1.66.0). The charge used to own the inner arc; it
   now belongs to the clean tank, which has a derived level for the first time.
   The two tanks point opposite ways — dirty fills, clean drains — so a full
   outer against an empty inner reads as "go service me" without a digit.

   The words stay the FALLBACK: an install with no clean_water sensor still
   renders "OK / Low / Tank out" rather than a bar it cannot back up. */
const crewCleanCfg = {
  ...crewCfg,
  vacuum: { ...crewCfg.vacuum, clean_water: 'sensor.clean' },
};
const crewCleanStates = { 'sensor.clean': { state: '55', attributes: { unit_of_measurement: '%' } } };

check('a configured clean level is drawn as a level, not as OK', (() => {
  const h = mkCrew(crewCleanStates)._secCrew(crewCleanCfg);
  return /Clean water<\/em><b class="">55%/.test(h) && !/>OK</.test(h);
})());

check('the clean tank gets the inner arc and the charge no longer does', (() => {
  const h = mkCrew(crewCleanStates)._secCrew(crewCleanCfg);
  /* Two arcs at two radii: the outer is the dirty tank, the inner the clean
     one. The battery reads 100 in this fixture, so an inner arc scaled to the
     charge would be a FULL circle — a 55% arc proves it is the water. */
  const arcs = h.match(/stroke-dasharray="([\d.]+)/g) || [];
  return arcs.length >= 4 && !/Jeeves<\/span>\s*<span class="ps-cwas">100%/.test(h);
})());

/* A NUMBER NEEDS ITS NOUN — the rule this whole file was written around. The
   charge was briefly a bare "100%" beside the name, which is the exact tile
   ("Jeeves 10 %") the crew section replaced. Caught by a screenshot. */
check('the head carries no unlabelled percentage', (() => {
  const h = mkCrew(crewCleanStates)._secCrew(crewCleanCfg);
  return !/ps-cwas">\d+%/.test(h);
})());

check('a running clean names the number in the head', (() => {
  const h = mkCrew({ ...crewCleanStates,
    'vacuum.j': { state: 'cleaning', attributes: crewStates['vacuum.j'].attributes },
    'sensor.prog': { state: '43', attributes: { unit_of_measurement: '%' } } })
    ._secCrew(crewCleanCfg);
  return /ps-cwas">Cleaning 43%/.test(h);
})());

/* Replacing a surface orphans whatever was reachable only through it — the
   charge lived ONLY on the inner arc, so it must land somewhere labelled. */
check('the charge survives the arc it lost, labelled, in the panel', (() => {
  const p = mkCrew(crewCleanStates, { vac: true })._secCrew(crewCleanCfg);
  return /Battery<\/em><b>100%/.test(p);
})());

check('the words remain the fallback where no clean level is configured', (() => {
  const h = mkCrew()._secCrew(crewCfg);
  return /Clean water<\/em><b class="">OK/.test(h);
})());

/* Tank out outranks the level: a percentage for a tank that is not in the
   machine is a reading of nothing. */
check('a removed tank beats the level it would otherwise print', (() => {
  const h = mkCrew({ ...crewCleanStates, 'vacuum.j': { state: 'docked', attributes: {
    ...crewStates['vacuum.j'].attributes, clean_water_tank_status: 'Removed' } } })
    ._secCrew(crewCleanCfg);
  return /Tank out/.test(h) && !/55%/.test(h);
})());

check('a mop pad being washed or dried says which', (() => {
  const wash = mkCrew({ 'vacuum.j': { state: 'docked', attributes: {
    ...crewStates['vacuum.j'].attributes, washing: true } } })._secCrew(crewCfg);
  const dry = mkCrew({ 'vacuum.j': { state: 'docked', attributes: {
    ...crewStates['vacuum.j'].attributes, drying: true, drying_progress: 40 } } })._secCrew(crewCfg);
  return /Washing/.test(wash) && /Drying 40%/.test(dry);
})());

check('an errored robot raises a row', (() => {
  const h = mkCrew({ 'vacuum.j': { state: 'error', attributes: {} } })._secCrew(crewAlertCfg);
  return /ps-cwneed bad/.test(h) && /Jeeves needs help/.test(h);
})());

check('low consumables collapse into ONE row, not five', (() => {
  /* The same fold the attention card does with eleven battery sensors. The
     fixture has the filter at 14% and the brush at 57%. */
  const h = mkCrew()._secCrew({ ...crewAlertCfg, wear_below: 60 });
  return (h.match(/ps-cwneed/g) || []).length === 1
    && /2 Jeeves parts to replace/.test(h)
    && /Filter 14% · Main brush 57%/.test(h);
})());

/* Going behind the dock strands whatever was only reachable through the
   section — the music presets in v1.25.1 and the vacuum map itself in v1.50.0
   both went exactly this way. The map's door is inside the crew body, so the
   sheet has to carry the body. */
check('the crew sheet still reaches the vacuum map and the litter box', (() => {
  const s = mkCrew();
  s.setConfig({ sections: [{ ...crewCfg, sheet_only: true }] });
  s._hass = mkCrew()._hass;
  s._sheet = 'crew';
  const h = s._sheetHtml([]);
  return /ps-sheet/.test(h) && /data-crewzone="vac"/.test(h)
    && /data-crewzone="litter"/.test(h) && /data-sheet="vacuum"/.test(h);
})());

check('the crew sheet names itself once, not twice', (() => {
  const s = mkCrew();
  s._sheet = 'crew';
  const h = s._sheetHtml([]);
  return (h.match(/Crew/g) || []).length === 1;
})());

check('setConfig accepts a crew section', (() => {
  try { new SH().setConfig({ sections: [crewCfg] }); return true; } catch (e) { return false; }
})());
check('crew draws a card for each robot',
  /Jeeves/.test(crewHtml) && /Litter box/.test(crewHtml));
check('crew names every number it prints — no bare percentage',
  /Clean water/.test(crewHtml) && /Filter/.test(crewHtml) && /Scoops/.test(crewHtml)
  && /dirty tank/.test(crewHtml));

/* Scoped to the RING, not the first svg in the section — that one is the
   header chevron, and reading it made this pass for the wrong reason. */
const crewRingSvg = (html) => /<div class="ps-cwring">([\s\S]*?)<\/svg>/.exec(html)[1];
check('crew rings are CONCENTRIC, not two segments of one track', (() => {
  const radii = (crewRingSvg(crewHtml).match(/ r="([\d.]+)"/g) || [])
    .map((s) => parseFloat(s.slice(4)));
  return new Set(radii).size === 2 && radii.length === 4;
})());

/* The vacuum's gauge is battery + water; the collapsed rows are distance,
   runs and filter. Distance is DERIVED from area — Dreame publishes no
   distance sensor at all — so it must be marked approximate. */
/* THE TANK IS THE HERO, NOT THE CHARGE. The charge never needs a human — he
   docks himself and reads 100% whenever you look — while the tank is the reason
   you walk to the machine. It had the numeral and the tank had a thin unlabelled
   arc; they are swapped, and the words "battery" and "job" leave the face with
   it, because the inner arc is now a picture rather than a labelled reading. */
check('the vacuum gauge leads with the dirty tank, not the charge',
  /dirty tank/.test(crewHtml) && !/>battery</.test(crewHtml) && !/>job</.test(crewHtml));
check('the collapsed face answers do-I-need-to-go-to-the-machine',
  /Clean water/.test(crewHtml) && /Mop pad/.test(crewHtml) && /Filter/.test(crewHtml));
/* NO tilde on the tank, and that is a different call from the mileage. You act
   on a tank level or you do not; there is no truer number it could be taken
   for. The honesty lives where it is useful — the panel's count and its words —
   so the reading is bare and the WORKING is what must never go missing. */
check('the tank reading is bare, with no approximation mark',
  /<b>30%<\/b>/.test(crewHtml) && !/≈30%/.test(crewHtml));
check('distance keeps its tilde — an assumed path width is inside it',
  /≈/.test(crewVac) && /mi</.test(crewVac));
/* The panel must not restate the face four centimetres below it. */
check('the panel carries the working, not the water situation over again', (() => {
  const panel = crewVac.slice(crewVac.indexOf('ps-cwpanel'));
  return /6 of 20 washes/.test(panel) && !/Clean water/.test(panel)
    && !/Wash base/.test(panel);
})());

/* The lifetime figures moved behind the expand — they are looked up, not
   monitored — but they are not gone, and distance is still marked derived. */
check('distance is shown in miles', /mi</.test(crewVac));
check('a derived distance is marked approximate', /≈/.test(crewVac));
check('distance converts ft² through the path width', (() => {
  const m = /≈([\d.]+) mi/.exec(crewVac);
  return m && Math.abs(parseFloat(m[1]) - 11.5) < 0.6;   // 59,869 ft² / 0.3 m
})());
check('runs are still shown', /Runs/.test(crewVac) && /219/.test(crewVac));

/* The dirty level has no sensor behind it — Dreame reports both tanks as
   present/absent only — so the panel shows the working and says so. A figure
   with no measurement behind it must never pass for one. */
check('the dirty tank shows its working, which is the only honesty it has',
  /6 of 20 washes/.test(crewVac) && /Aug/.test(crewVac));
check('the panel says why the tank level is counted rather than measured',
  /ps-cwfine/.test(crewVac) && /self-wash cycles, not measured/.test(crewVac));

/* The litter card carries scoops, visits and weight — and scoops is the
   integration's own total_cycles, not a counter we maintain. */
check('the litter card leads with the lifetime scoop count',
  /Scoops/.test(crewHtml) && /2,077/.test(crewHtml));
check('the litter card shows visits and weight',
  /Visits today/.test(crewHtml) && /10\.1 lb/.test(crewHtml));

/* Zero-vs-missing. An absent sensor is "—", never a confident 0%. */
const crewGone = mkCrew({ 'sensor.dirty': undefined, 'sensor.batt': undefined })
  ._secCrew(crewCfg);
check('a missing reading renders as an em dash, never as 0%',
  /—/.test(crewGone) && !/\b0%/.test(crewGone));
check('a missing reading draws the track with no fill arc', (() => {
  const svg = crewRingSvg(crewGone);
  const radii = (svg.match(/ r="([\d.]+)"/g) || []).map((s) => parseFloat(s.slice(4)));
  return !/var\(--ps-cool\)/.test(svg) && !/var\(--ps-warn\)/.test(svg) && radii.length === 2;
})());
check('a missing area gives no distance rather than zero miles',
  /Distance<\/em><b>—/.test(
    mkCrew({ 'sensor.area': undefined }, { vac: true })._secCrew(crewCfg)));

/* TWO ZONES: each card toggles only itself, and neither panel is drawn until
   its own card is open. */
check('each card toggles its own zone',
  /data-crewzone="vac"/.test(crewHtml) && /data-crewzone="litter"/.test(crewHtml));
check('no panel is drawn while both zones are shut',
  !/ps-cwpanel/.test(crewHtml));
check('opening the vacuum draws only the vacuum panel',
  /data-crewgo/.test(crewVac) && !/ps-cwchart/.test(crewVac) && !/ps-cwempty/.test(crewVac));
check('opening the litter box draws only its own panel',
  !/data-crewgo/.test(crewLit) && /data-crewact="vacuum\.start"/.test(crewLit));
check('both zones can be open at once', (() => {
  const both = mkCrew(null, { vac: true, litter: true })._secCrew(crewCfg);
  return /data-crewgo/.test(both) && (both.match(/ps-cwpanel/g) || []).length === 2;
})());
check('an open card is marked open', /ps-cwcard open/.test(crewVac));

/* The big vacuum button's LABEL and its TAP must agree in every state. The
   label said Pause while returning and the tap only paused while cleaning, so
   Dock-then-Pause ran the room script and restarted the clean (2026-11-24).
   This drives the real handler rather than reading the source. */
const crewTap = (state) => {
  const s = mkCrew({ 'vacuum.j': { state, attributes: {} } });
  const calls = [];
  s._hass.callService = (d, sv, data) => calls.push(`${d}.${sv}`);
  let tap = null;
  const el = { getAttribute: (k) => ({ 'data-crewgo': 'vacuum.j', 'data-script': 'script.clean_room' })[k] ?? null,
    hasAttribute: () => false, addEventListener: (t, cb) => { if (t === 'click') tap = cb; } };
  s._each = (sel, fn) => { if (sel === '[data-crewgo]') fn(el); };
  s._one = s._claim = () => {};
  s._bindCrew();
  tap({ stopPropagation() {} });
  return calls;
};
check('the vacuum fixture is the entity the button names', crewCfg.vacuum.entity === 'vacuum.j');
check('Pause while returning pauses, never restarts the clean', (() => {
  const c = crewTap('returning');
  return c.length === 1 && c[0] === 'vacuum.pause';
})());
check('Pause while cleaning pauses', crewTap('cleaning').join() === 'vacuum.pause');
check('docked, the button runs the room script', crewTap('docked').join() === 'script.turn_on');
check('the button reads Pause in exactly the states its tap pauses in',
  ['cleaning', 'returning', 'docked', 'idle', 'paused'].every((st) => {
    const html = mkCrew({ 'vacuum.j': { state: st, attributes: {} } }, { vac: true })._secCrew(crewCfg);
    const says = /ps-cwt">Pause</.test(html);
    return says === (crewTap(st).join() === 'vacuum.pause');
  }));

/* Thirteen pills over six rows was most of a screen. Rooms group by floor,
   only the active floor draws, and the prefix is stripped from the chip
   because the tab already says it. */
check('rooms are grouped into floor tabs',
  /data-crewfloor="1F"/.test(crewVac) && /data-crewfloor="2F"/.test(crewVac));
check('only the active floor draws its rooms',
  (crewVac.match(/data-crewroom=/g) || []).length === 2);
check('the floor prefix is stripped from the chip', !/>1F - /.test(crewVac));
check('the tab follows the selection so the pick is never hidden',
  /ps-cwtab on[^>]*data-crewfloor="1F"/.test(crewVac));
check('the selected room is marked', /ps-cwroom on/.test(crewVac));
check('dispatch reads the room list from the helper the script obeys',
  /data-crewroom="input_select\.room"/.test(crewVac));
check('the hero names the room it would clean', /Clean Living Room/.test(crewVac));

/* room_multi: a SET within one floor plus "All". Nothing picked is the whole
   floor; a pick never spans floors because one run is one map; the go button
   carries the set to the script rather than writing the one-room helper. */
{
  const mcfg = { ...crewCfg, vacuum: { ...crewCfg.vacuum, room_multi: true } };
  const mk = (pick) => { const s = mkCrew(); if (pick) s._crewPick = pick; return s; };
  const opts = crewStates['input_select.room'].attributes.options;
  const one = opts.filter((o) => o.startsWith('1F'));
  const two = opts.filter((o) => o.startsWith('2F'));
  const none = mk()._crewRooms(mcfg.vacuum);
  check('multi: an All chip leads and is lit when nothing is picked',
    /ps-cwroom all on[^>]*data-crewpick=""/.test(none));
  check('multi: rooms are toggles, not helper writes',
    /data-crewpick="1F - /.test(none) && !/data-crewroom=/.test(none));
  check('multi: nothing picked says Clean all and names the floor',
    mk()._crewGoMulti(mcfg.vacuum).text === 'Clean all · 1F');
  const both = mk({ floor: '1F', rooms: one.slice(0, 2) });
  const bh = both._crewRooms(mcfg.vacuum);
  check('multi: two picked rooms are both lit and All goes dark',
    (bh.match(/ps-cwroom on/g) || []).length === 2 && !/ps-cwroom all on/.test(bh));
  const g2 = both._crewGoMulti(mcfg.vacuum);
  check('multi: two rooms read as a count', g2.text === 'Clean 2 rooms');
  check('multi: the button carries the floor and the exact set',
    /data-floor="1F"/.test(g2.attrs) && g2.attrs.includes(psEsc(JSON.stringify(one.slice(0, 2)))));
  check('multi: one room is named', mk({ floor: '1F', rooms: [one[0]] })._crewGoMulti(mcfg.vacuum).text === 'Clean ' + one[0].slice(5));
  check('multi: a room from another floor never rides along',
    mk({ floor: '1F', rooms: [one[0], two[0]] })._crewPickOf(mcfg.vacuum).rooms.length === 1);
  check('multi: a room the helper no longer offers drops out',
    mk({ floor: '1F', rooms: ['1F - Gone'] })._crewPickOf(mcfg.vacuum).rooms.length === 0);
  check('multi: the pick decides the tab',
    /ps-cwtab on[^>]*data-crewfloor="2F"/.test(mk({ floor: '2F', rooms: [two[0]] })._crewRooms(mcfg.vacuum)));
  check('without room_multi the helper picker is unchanged',
    /data-crewroom=/.test(mkCrew()._crewRooms(crewCfg.vacuum)) && !/data-crewpick/.test(mkCrew()._crewRooms(crewCfg.vacuum)));
  const src = fs.readFileSync(new URL('../src/78-shell-crew.js', import.meta.url), 'utf8');
  check('multi: the go handler sends floor and rooms as script variables',
    /variables: \{ floor: el\.getAttribute\("data-floor"\), rooms \}/.test(src));
  check('multi: the pick handler is bound', /this\._each\("\[data-crewpick\]"/.test(src));
  const sky = fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8');
  check('Skylight: the vacuum button speaks the multi pick', /this\._crewGoMulti\(v\)/.test(sky) && /go \? go\.attrs/.test(sky));
}

/* Only consumables that are actually low earn a line; deep clean is gone —
   it named a house routine no longer in use. */
/* The map sheet's only door was the Quick tile's tap_action, and replacing
   that grid left the sheet configured, mounted and unreachable. */
check('the vacuum panel can reach the map sheet',
  /data-sheet="vacuum"/.test(crewVac));
check('the map button is absent when no sheet is configured', (() => {
  const cfg = { ...crewCfg, vacuum: { ...crewCfg.vacuum } };
  delete cfg.vacuum.map_sheet;
  const s2 = new SH();
  s2.setConfig({ sections: [cfg] });
  s2._hass = { states: crewStates };
  s2._crewOpen = { vac: true };
  return !/data-sheet=/.test(s2._secCrew(cfg));
})());
check('the action row grows rather than clipping a third label',
  /ps-cwpair \{[^}]*auto-fit/.test(SH.styles));

check('only a low consumable is called out',
  /Filter 14%/.test(crewVac) && !/Main brush/.test(crewVac));
/* TONIGHT and DEEP CLEAN — the two controls the phone v2 rework orphaned.
   They lived only on the v1 Bubble card, and with no surface showing it the
   deep clean automation sat disabled for four months with nothing to say so. */
check('tonight offers both modes and lights the one that is set',
  /data-crewmop="input_boolean.mop"[^>]*data-want="sweep"/.test(crewVac)
  && /data-want="mop"/.test(crewVac)
  && /class="ps-cwtab on" type="button"\s+data-crewmop="input_boolean.mop" data-want="mop"/.test(crewVac));
check('a mop night with the pad off says it will sweep instead', (() => {
  const s2 = mkCrew({ 'vacuum.j': { state: 'docked', attributes: {
    ...crewStates['vacuum.j'].attributes, mop_pad: false } } }, { vac: true });
  return /will sweep instead/.test(s2._secCrew(crewCfg));
})());
check('a sweep night says nothing about the pad',
  !/will sweep instead/.test(crewVac));
/* An unreadable flag and a chosen sweep night are different facts. */
check('an unavailable mop switch draws no choice at all', (() => {
  const s2 = mkCrew({ 'input_boolean.mop': { state: 'unavailable', attributes: {} } }, { vac: true });
  const h = s2._secCrew(crewCfg);
  return !/data-crewmop/.test(h) && /cannot be read/.test(h);
})());
/* Mid-run the flag has already been toggled and now describes TOMORROW. */
check('a run in progress reports its mode and stops taking taps', (() => {
  const s2 = mkCrew({ 'input_boolean.running': { state: 'on', attributes: {} } }, { vac: true });
  const h = s2._secCrew(crewCfg);
  return /Running now/.test(h) && /Sweep &amp; Mop/.test(h) && !/data-crewmop/.test(h);
})());
check('deep clean is one armed button carrying its own age',
  /data-arm="cw:deep"/.test(crewVac) && /Run deep clean/.test(crewVac)
  && /\d+d ago/.test(crewVac));
check('a deep clean that has never run says so rather than showing a zero', (() => {
  const s2 = mkCrew({ 'input_datetime.deep': { state: 'unknown', attributes: {} } }, { vac: true });
  return /never run/.test(s2._secCrew(crewCfg)) && !/0d ago/.test(s2._secCrew(crewCfg));
})());
check('the deep clean button arms before it fires', (() => {
  const s2 = mkCrew(null, { vac: true });
  s2._armed = 'cw:deep';
  return /Tap again to start/.test(s2._secCrew(crewCfg));
})());
/* automation.trigger runs the actions whether or not the automation is
   enabled — which is what lets the weekly schedule stay off for good. */
check('the armed commit triggers the automation past its schedule conditions',
  /skip_condition: true/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));
/* The crew had no branch in _collectWatched at all, so every control in it
   waited on the 30s clock to show what it had done. */
check('the crew section is watched, so its controls answer immediately', (() => {
  const s2 = new SH();
  s2.setConfig({ sections: [crewCfg] });
  const w = s2._collectWatched();
  return w.includes('input_boolean.mop') && w.includes('input_datetime.deep')
    && w.includes('vacuum.j') && w.includes('input_button.emptied')
    && w.includes('sensor.drawer');
})());

/* While running the ring means progress, and the caption changes with it. */
const crewBusy = mkCrew({ 'vacuum.j': { state: 'cleaning', attributes: {} },
  'sensor.prog': { state: '42', attributes: {} } }, { vac: true })._secCrew(crewCfg);
/* The charge lost the numeral but not its arc: the inner ring still carries
   the job while he is running and the battery while he is not. Read off the
   arc itself, because there is no longer a word on the face to check — and an
   arc that stopped tracking progress would otherwise fail silently. */
const crewInnerArc = (html) => {
  const svg = crewRingSvg(html);
  /* Two circles per ring, track then fill; the inner ring is the smaller r. */
  const circles = [...svg.matchAll(/ r="([\d.]+)"[\s\S]*?stroke-dasharray="([\d.]+) /g)]
    .map((m) => ({ r: parseFloat(m[1]), len: parseFloat(m[2]) }));
  const rMin = Math.min(...circles.map((c) => c.r));
  const inner = circles.filter((c) => c.r === rMin);
  return inner.length > 1 ? inner[1].len / inner[0].len : 0;   // fill / track
};
check('a running vacuum puts the job on the inner arc, not the battery',
  Math.abs(crewInnerArc(crewBusy) - 0.42) < 0.02);
check('the hero button pauses a running robot', /Pause/.test(crewBusy));
check('a slug cleaning mode is rendered as words',
  /Mopping/.test(crewBusy) && !/>mopping</.test(crewBusy));
check('an unavailable progress sensor falls back to battery, not to zero',
  Math.abs(crewInnerArc(crewHtml) - 1) < 0.02);

/* The litter panel is trends. A chart with no history is an empty box, never
   a flat line — the same rule the room sparklines follow. */
check('the litter panel says it is loading before history arrives',
  /loading…/.test(crewLit));
check('an empty history draws a box, never a flat line', (() => {
  const s = mkCrew(null, { litter: true });
  s._crewHist = { 'sensor.wt': [], 'sensor.visits': [] };
  const h = s._secCrew(crewCfg);
  return /ps-cwempty/.test(h) && !/polyline/.test(h);
})());
check('a weight series draws a line with its own min and max', (() => {
  const s = mkCrew(null, { litter: true });
  const now = Date.now();
  s._crewHist = { 'sensor.wt': [
    { t: now - 20 * 86400000, v: 9.8 }, { t: now - 10 * 86400000, v: 10.4 },
    { t: now, v: 10.1 }], 'sensor.visits': [] };
  const h = s._secCrew(crewCfg);
  return /polyline/.test(h) && /9\.8/.test(h) && /10\.4/.test(h);
})());
check('visits are drawn as bars, not as a line between daily totals', (() => {
  const s = mkCrew(null, { litter: true });
  const now = Date.now();
  s._crewHist = { 'sensor.wt': [], 'sensor.visits': [
    { t: now - 86400000, v: 4 }, { t: now, v: 3 }] };
  const h = s._secCrew(crewCfg);
  return /<rect/.test(h) && /max 4/.test(h);
})());
check('the litter history fetch always sends end_time', (() => {
  const src = fs.readFileSync(new URL('../src/78-shell-crew.js', import.meta.url), 'utf8');
  const m = /history\/period\/[^`]*`/.exec(src);
  return m && /end_time=/.test(src.slice(src.indexOf('history/period/'), src.indexOf('history/period/') + 300));
})());
check('trends are only fetched once the litter zone is opened',
  /_crewOpen\[z\] && !this\._crewHist\) this\._fetchCrewHistory/.test(
    fs.readFileSync(new URL('../src/78-shell-crew.js', import.meta.url), 'utf8')));

check('a finished washer is flagged rather than merely stated',
  /ps-cwwash alert/.test(mkCrew({ 'input_select.washer': { state: 'Finished', attributes: {} } })
    ._secCrew(crewCfg)));
check('crew binds its handlers, they are not merely defined',
  /this\._bindCrew\(\);/.test(shellSrc) && /_bindCrew\(\)/.test(
    fs.readFileSync(new URL('../src/78-shell-crew.js', import.meta.url), 'utf8')));
check('no crew handler closes over hass', (() => {
  const src = fs.readFileSync(new URL('../src/78-shell-crew.js', import.meta.url), 'utf8');
  const bind = /_bindCrew\(\) \{([\s\S]*?)\n  \},/.exec(src)[1];
  return /this\._hass/.test(bind) && !/\bconst h = /.test(bind);
})());
check('crew styles carry no loose font-size', (() => {
  const block = /crew — two independently([\s\S]*?)\/\* fade \+ dock/.exec(SH.styles)[1];
  return !/font-size: *\d/.test(block);
})());

/* The section is meant to read like the sock card it replaced: one horseshoe
   with two arcs and a total in the middle, then a strip showing the day. */
const nurseryRendered = (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7 }] });
  /* idle, matching its own history — the fixture used to claim the Hatch was
     playing while its history ended in idle, so the chip took the "asleep with
     no live session" branch and nothing about the awake state could be tested. */
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} } } };
  const HR = 3600000, MIN = 60000;
  /* A FIXED clock, injected. Anchoring the nap to `Date.now() - 3h` was meant
     to stop the fixture depending on the hour the suite ran, and did the
     opposite: three hours ago is a nap at 2pm and a NIGHT at 10pm, so six
     tests passed all afternoon and failed every evening. `_testNow` pins the
     card's clock to 3:00 PM and every session below is placed against it. */
  s._testNow = NT(15, 0);
  const bed = NT(20, 10) - 24 * HR;
  const wake = bed + 10.5 * HR;
  const napStart = NT(10, 30);
  s._nursery = {
    'media_player.h': [{ t: bed, s: 'playing' }, { t: wake, s: 'idle' },
      { t: napStart, s: 'playing' }, { t: napStart + 50 * MIN, s: 'idle' }],
    'binary_sensor.d': [
      { t: bed + 4 * MIN, s: 'on' }, { t: bed + 5 * MIN, s: 'off' },
      { t: bed + 4 * HR, s: 'on' }, { t: bed + 4 * HR + 90000, s: 'off' },
      { t: napStart + 2 * MIN, s: 'on' }, { t: napStart + 6 * MIN, s: 'off' }],
  };
  return { html: s._secNursery(s._config.sections[0]),
    sess: s._nurserySessions(s._config.sections[0]) };
})();

check('the small ring modifier is actually defined',
  /\.ps-rv\.sm b \{/.test(SH.styles));
/* Same lesson, one layer down: the length-fitted steps are also asked for by
   class name, so a missing rule is again a silent overhang. */
check('the length-fitted ring steps are defined',
  /\.ps-rv\.sm4 b \{/.test(SH.styles) && /\.ps-rv\.sm5 b \{/.test(SH.styles));
/* Its own fixture, because the shared one's only nap is 44m — three characters,
   which is exactly the case that never overhung. A vacuous pass here would be
   worse than no test. */
check('a nap reading that crosses the hour asks for a smaller step', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7 }] });
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} } } };
  const MIN = 60000;
  /* Two naps, one either side of the hour: 44m and 1h19m — the pair on the
     screenshot that showed the overhang. Both pinned inside the nap band. */
  s._testNow = NT(15, 0);
  const a = NT(10, 0), b = NT(12, 30);
  s._nursery = {
    'media_player.h': [{ t: a, s: 'playing' }, { t: a + 50 * MIN, s: 'idle' },
      { t: b, s: 'playing' }, { t: b + 85 * MIN, s: 'idle' }],
    'binary_sensor.d': [
      { t: a + 2 * MIN, s: 'on' }, { t: a + 6 * MIN, s: 'off' },
      { t: b + 2 * MIN, s: 'on' }, { t: b + 6 * MIN, s: 'off' }],
  };
  const html = s._secNursery(s._config.sections[0]);
  const rv = html.match(/class="ps-rv sm[^"]*"><b>[^<]+</g) || [];
  if (rv.length !== 2) return false;
  const sawLong = rv.some((m) => m.slice(m.indexOf('<b>') + 3, -1).length >= 5);
  return sawLong && rv.every((m) => {
    const val = m.slice(m.indexOf('<b>') + 3, -1);
    const cls = m.slice(m.indexOf('sm'), m.indexOf('"><b>'));
    return val.length >= 5 ? cls === 'sm sm5'
      : val.length === 4 ? cls === 'sm sm4' : cls === 'sm';
  });
})());

/* Every rail is a plot with an axis, so every one sits in a box — a bare line
   on the card ground does not read as one. Three now: the week of nights, the
   night itself, and today. */
check('every rail sits in a box',
  (nurseryRendered.html.match(/ps-railbox/g) || []).length === 3);
check('the night rail is labelled at the hours its gridlines fall on', (() => {
  const rail = nurseryRendered.html.slice(nurseryRendered.html.indexOf('data-scrub="night"'));
  const ticks = rail.slice(rail.indexOf('ps-railticks'), rail.indexOf('</div>', rail.indexOf('ps-railticks')));
  /* ends plus one per gridline, never three captions spread evenly over an
     axis that is not evenly divided */
  return (ticks.match(/<span>/g) || []).length >= 3;
})());
check('the day rail spans the waking day, not midnight to midnight',
  /<span>6 AM<\/span><span>10<\/span><span>2 PM<\/span><span>6<\/span><span>10 PM<\/span>/
    .test(nurseryRendered.html));
check('no goal-progress bar survives anywhere',
  !/ps-bandok|ps-bandfill|ps-bandaim/.test(nurseryRendered.html));

check('the horseshoe draws a track plus at least the night arc',
  (nurseryRendered.html.match(/stroke-dasharray/g) || []).length >= 2);
/* Two arcs, deterministically — the rendered fixture cannot assert this
   without depending on the hour the suite runs at. */
check('two ring segments draw as two arcs on one track', (() => {
  const svg = new SH()._ringSvg(98, 8,
    [[0.5, 'var(--ps-deep)'], [0.25, 'var(--ps-light)']], null);
  return (svg.match(/stroke-dasharray/g) || []).length === 3
    && /var\(--ps-deep\)/.test(svg) && /var\(--ps-light\)/.test(svg);
})());
check('a zero-length segment is omitted rather than drawn as a dot', (() => {
  const svg = new SH()._ringSvg(98, 8, [[0.5, 'var(--ps-deep)'], [0, 'var(--ps-light)']], null);
  return (svg.match(/stroke-dasharray/g) || []).length === 2;
})());

/* The ring is scaled to his own seven-day average, not a made-up twelve
   hours, so the marker sits at his normal and the reading is above/below it.
   A fixed goal stops meaning anything as he grows. */
check('the ring centre names the night, not a percentage of a fixed goal',
  /<b>[^<]+<\/b><small>(LAST NIGHT|TONIGHT)<\/small>/.test(nurseryRendered.html)
  && !/of \d+h/.test(nurseryRendered.html));
check('the ring carries a goal marker at his own average',
  /<line[^>]*var\(--ps-warn\)[^>]*rotate\(/.test(nurseryRendered.html));
check('the average is computed from finished nights only', (() => {
  const st = SH.helpers.nurseryStats([
    { night: true, active: false, asleepMinutes: 600, interventions: 1, longestStretch: 300, from: NT(20, 0) },
    { night: true, active: true, asleepMinutes: 5, interventions: 0, longestStretch: 5, from: NT(20, 5) },
  ], { now: NT(22, 0), days: 7 });
  return st.avgNightMin === 600 && st.nights === 1;
})());

/* Collapsed is rings and one line of live status — no bars. */
check('the collapsed view names the nap total and draws a ring per nap', (() => {
  const top = nurseryRendered.html.slice(0, nurseryRendered.html.indexOf('ps-xtra'));
  return /Naps ·/.test(top) && /ps-napr/.test(top);
})());
check('no bar is drawn in the collapsed view', (() => {
  const top = nurseryRendered.html.slice(0, nurseryRendered.html.indexOf('ps-xtra'));
  return !/ps-bar|class="bar"/.test(top);
})());
/* Time since the last nap decides whether the next one is due, so the CHIP
   carries it. The door does not appear there at all: it is opened several
   times a day for reasons nobody tracks, and as a chip state it displaced the
   one number that matters when he is up. */
check('the chip carries awake time and since, on the collapsed face', (() => {
  const top = nurseryRendered.html.slice(0, nurseryRendered.html.indexOf('ps-xtra'));
  const chip = top.slice(top.indexOf('ps-chip'), top.indexOf('</span>', top.indexOf('ps-dot')) + 60);
  return /Awake \d+h? ?\d*m? · since \d/.test(chip);
})());
check('the door is not a chip state', (() => {
  const sh = new SH();
  sh.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d' }] });
  sh._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'on', attributes: {} } } };
  sh._testNow = NT(15, 0);
  const nap = NT(10, 30);
  sh._nursery = {
    'media_player.h': [{ t: nap, s: 'playing' }, { t: nap + 40 * 60000, s: 'idle' }],
    'binary_sensor.d': [],
  };
  const html = sh._secNursery(sh._config.sections[0]);
  return !/Door open/.test(html) && /Awake .*· since/.test(html);
})());
check('the status line does not repeat what the chip says', (() => {
  const top = nurseryRendered.html.slice(0, nurseryRendered.html.indexOf('ps-xtra'));
  const stat = top.slice(top.indexOf('ps-jstat'));
  return !/Awake/.test(stat);
})());

/* No slot is drawn for a nap that has not happened — two short naps make a
   third possible, but only going down a third time makes it real. */
check('a nap that has not happened gets no ring', (() => {
  const top = nurseryRendered.html.slice(0, nurseryRendered.html.indexOf('ps-xtra'));
  return (top.match(/ps-napr/g) || []).length === 1;
})());

/* The night rail scrubs, using the shell's existing machinery. */
check('the night rail is wired for scrubbing',
  /data-scrub="night"/.test(nurseryRendered.html)
  && /data-readout="night"/.test(nurseryRendered.html)
  && /ps-cross/.test(nurseryRendered.html));
check('the scrub readout has a night branch',
  /kind === "night"/.test(fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));
check('the rail separates settling from asleep',
  /settling/.test(nurseryRendered.html) && /asleep/.test(nurseryRendered.html));
check('interventions are ticked onto the rail',
  (nurseryRendered.html.match(/fill="var\(--ps-warn\)"/g) || []).length >= 1);
check('the rail lives behind the expand, not in the collapsed view', (() => {
  const x = nurseryRendered.html.indexOf('ps-xtra');
  return x > 0 && nurseryRendered.html.indexOf('data-scrub="night"') > x;
})());

/* ===========================================================================
 * WITHIN HIS NORM — the expanded face reads against his own bands first.
 *
 * A band drawn from his own week is free here where every Apple Health band
 * needs a template mirror and a nightly ring buffer, so these are the same unit
 * as Body's meters pointed at data that already exists.
 * ======================================================================== */
const NORMS = SH.helpers.nurseryNorms;

/* A four-night week shaped like his real one: one long night, then three that
   settle into a range. Its own fixture rather than the shared one, which has a
   single night — and a single night is exactly the case that must NOT produce a
   band, so a band test riding on it would be vacuous. */
const jweek = (() => {
  const HR = 3600000, MIN = 60000;
  const hatch = [];
  const door = [];
  /* Aug 3-6 evenings, ending the following morning. Asleep comes out 715 / 660
     / 640 / 640 after the 5-minute settle is taken off. */
  [[3, 720], [4, 665], [5, 645], [6, 645]].forEach(([d, mins]) => {
    const start = new Date(2026, 7, d, 19, 10).getTime();
    hatch.push({ t: start, s: 'playing' }, { t: start + mins * MIN, s: 'idle' });
    door.push({ t: start + 4 * MIN, s: 'on' }, { t: start + 5 * MIN, s: 'off' });
  });
  const s = new SH();
  /* `edits:` is what makes a session a correction target — without a store to
     write to, the long press does nothing and the card correctly declines to
     invite it. */
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7,
    edits: { store: 'input_text.baby_nap_edits' } }] });
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.baby_nap_edits': { state: '', attributes: {} } } };
  /* Pinned to the afternoon AFTER the last night, so the most recent completed
     night is "yesterday" — which is the slot the strip highlights. */
  s._testNow = new Date(2026, 7, 7, 15, 0).getTime();
  s._nursery = { 'media_player.h': hatch, 'binary_sensor.d': door };
  const sess = s._nurserySessions(s._config.sections[0]);
  return { s, sess, html: s._secNursery(s._config.sections[0]),
    norms: NORMS(sess, { days: 7 }), HR, MIN };
})();


/* A week WITH NAPS in it, so the per-slot bands have something to be built
   from. The nights are here because a nap only counts towards a band on a day
   whose night is on record — which is also what keeps today's naps out of the
   band they are about to be measured against. */
const napweek = (() => {
  const MIN = 60000;
  const hatch = [];
  const door = [];
  const nap = (d, h, m, mins, settle) => {
    const start = new Date(2026, 7, d, h, m).getTime();
    hatch.push({ t: start, s: 'playing' }, { t: start + mins * MIN, s: 'idle' });
    door.push({ t: start + settle * MIN, s: 'on' },
      { t: start + (settle + 1) * MIN, s: 'off' });
  };
  [[3, 60, 45], [4, 70, 40], [5, 55, 50], [6, 65, 42]].forEach(([d, am, pm], i) => {
    nap(d, 9, 0, am, 5);
    nap(d, 13, 30, pm, 6);
    const night = new Date(2026, 7, d, 19, 10).getTime();
    hatch.push({ t: night, s: 'playing' }, { t: night + (700 - i * 5) * MIN, s: 'idle' });
    door.push({ t: night + 5 * MIN, s: 'on' }, { t: night + 6 * MIN, s: 'off' });
  });
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7 }] });
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} } } };
  s._testNow = new Date(2026, 7, 7, 15, 0).getTime();
  /* ...and TODAY's two naps on top of it, which is the only way to render a nap
     row that has a band behind it: a nap only joins a band on a day whose night
     is on record, so today's are measured against the week and never against
     themselves. */
  nap(7, 9, 0, 60, 5);
  nap(7, 13, 0, 50, 6);
  s._nursery = { 'media_player.h': hatch, 'binary_sensor.d': door };
  return { s, sess: s._nurserySessions(s._config.sections[0]),
    html: s._secNursery(s._config.sections[0]) };
})();

/* TODAY, two naps and nothing else — the shape the naps block is read in.
   With one gap there is no prediction to make, so the chip falls back to the
   awake time and the trailing gap must then NOT be drawn under the naps. */
const napday = (() => {
  const MIN = 60000;
  const hatch = [];
  const door = [];
  [[9, 0, 60, 5], [12, 10, 50, 6]].forEach(([h, m, mins, settle]) => {
    const start = new Date(2026, 7, 7, h, m).getTime();
    hatch.push({ t: start, s: 'playing' }, { t: start + mins * MIN, s: 'idle' });
    door.push({ t: start + settle * MIN, s: 'on' },
      { t: start + (settle + 1) * MIN, s: 'off' });
  });
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7,
    edits: { store: 'input_text.baby_nap_edits' } }] });
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.baby_nap_edits': { state: '', attributes: {} } } };
  s._testNow = new Date(2026, 7, 7, 15, 0).getTime();
  s._nursery = { 'media_player.h': hatch, 'binary_sensor.d': door };
  return { s, html: s._secNursery(s._config.sections[0]) };
})();

check('the week fixture really is four nights', () => jweek.norms.nights.length === 4);
check('a band comes from his own nights', () => {
  const b = jweek.norms.asleep;
  return b && b.lo < b.mean && b.mean < b.hi && Math.round(b.mean) === 664;
});
/* One night is an anecdote. The floor is the same one the nap prediction uses,
   and below it there is NO band — which `psHealthMeter` draws as a value with
   no track at all, the designed state rather than a broken one. */
check('one night is not enough for a band', () => {
  const n = NORMS([{ night: true, active: false, day: '2026-08-06', from: NT(19, 0),
    asleepMinutes: 600, longestStretch: 300, interventions: 2 }], { days: 7 });
  return n.asleep === null && n.bed === null && n.longest === null && n.ins === null;
});
/* A perfectly consistent week has a standard deviation of zero, and a
   zero-width band is refused by psHmDomain — so without a floor the meter would
   silently lose its rail on exactly the weeks it had the most to say. */
check('a flawlessly consistent week still gets a band', () => {
  const same = [0, 1, 2].map((i) => ({ night: true, active: false, day: `2026-08-0${3 + i}`,
    from: new Date(2026, 7, 3 + i, 19, 0).getTime(),
    asleepMinutes: 640, longestStretch: 300, interventions: 2 }));
  const n = NORMS(same, { days: 7 });
  return n.asleep && n.asleep.hi - n.asleep.lo === 30
    && SH.helpers.hmDomain(n.asleep) !== null;
});
/* The same shift psNurseryStats makes: a 00:20 bedtime is a late night, not an
   early one, and unshifted it would drag the mean back eleven hours. */
check('the bedtime band counts after-midnight as late', () => {
  const n = NORMS([
    { night: true, active: false, day: '2026-08-05', from: new Date(2026, 7, 5, 23, 50).getTime(),
      asleepMinutes: 600, longestStretch: 300, interventions: 1 },
    { night: true, active: false, day: '2026-08-06', from: new Date(2026, 7, 7, 0, 20).getTime(),
      asleepMinutes: 600, longestStretch: 300, interventions: 1 },
  ], { days: 7 });
  return n.bed && Math.round(n.bed.mean) === 1445;
});

/* THE WEEK IS A RASTER: one row per day on a 9am-to-9am clock, which is the
   boundary that keeps a whole day of his life on one line. */
check('the raster draws a row per day and ends TODAY', () =>
  (jweek.html.match(/class="ps-jrsr/g) || []).length === 7
  && /class="ps-jrsr today"/.test(jweek.html));
/* A day with nothing recorded is hatched, never an empty lane. A lane drawn
   short or blank reads as a day he did not sleep, which is the same convincing
   lie the week strip's zero column would have told. */
check('a day with nothing recorded is hatched, not left blank', () => {
  const miss = (jweek.html.match(/ps-jrsl miss/g) || []).length;
  return miss === 2;
});
check('the hatched lane has a style of its own to be drawn with',
  /\.ps-jrsl\.miss \{/.test(SH.styles));
/* Today is in progress, not missing. Hatching it would open every morning
   claiming the recorder had fallen over. */
check('today is never hatched', () => {
  const rows = jweek.html.split('class="ps-jrsr');
  return /today/.test(rows[rows.length - 1]) && !/ps-jrsl miss/.test(rows[rows.length - 1]);
});
check('today carries the now line', () => /ps-jrsnow/.test(jweek.html));
check('his usual bedtime is the band behind the week', () => /ps-jrsband/.test(jweek.html));
/* Settling and the trips are DRAWN on the block — that is what lets the
   sentence that used to spell them out go away. */
check('settling is drawn on the block, not written underneath',
  /ps-jrss/.test(jweek.html));
check('the trips in are ticked onto the night block', () =>
  /ps-jrst/.test(nurseryRendered.html));
/* The verdict sentence is gone: the raster draws bedtime, nap timing and the
   spread of the wake-ups, and the collapsed ring is still duration against his
   own average, so the line had nothing left that was not already drawn. */
check('the verdict line is gone from the section', () => !/ps-jvd/.test(jweek.html));
check('the week strip it replaced is gone too',
  !/ps-jwb/.test(jweek.html) && !/ps-jwk/.test(SH.styles));

/* Three meters, not four. "Slept" is the strip already; a meter beside it would
   be the chip restating the line next to it for the sixth time. */
check('the expanded face carries exactly three meters', () =>
  (jweek.html.match(/class="ps-hmk"/g) || []).length === 3);
check('slept is the strip, never also a meter', () => !/ps-hmk">Slept/.test(jweek.html));
/* Fewer wake-ups is BETTER, so an undisturbed night sits below his band and must
   not draw amber — that would call the best night of the week a fault. */
check('a lower-is-better value below its band is not a fault', () => {
  const h = SH.helpers.healthMeter({ label: 'Went in', value: 0, band: { lo: 2, hi: 4 }, loOk: true });
  return /ps-hmd high/.test(h) && !/ps-hmd out/.test(h);
});
check('without loOk, below the band is still a fault', () => {
  const h = SH.helpers.healthMeter({ label: 'Slept', value: 1, band: { lo: 2, hi: 4 } });
  return /ps-hmd out/.test(h);
});

/* The words went onto the plot. "Put down 7:36 PM -> left him 7:48 PM -> woke
   6:51 AM" was four points already drawn on the night rail; the tick row
   captions both ends, so only the exit and the trips needed a mark, and the
   spread of the trips comes free with them. */
check('the night rail labels the moments where they happened', () =>
  /ps-jnls/.test(jweek.html) && /ps-jnl exit/.test(jweek.html));
check('the prose sequence is gone', () => !/ps-jstory"/.test(jweek.html)
  && !/left him <b>/.test(jweek.html));
check('the old labels are gone from the section', () =>
  !/>Down \//.test(jweek.html) && !/ps-l">Settled</.test(jweek.html)
  && !/Interventions/.test(jweek.html));
check('the collapsed status line speaks the same dialect as the block below', () => {
  const src = fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8');
  return /statusL = live \? `Put down /.test(src) && /left him \$\{psClock\(live\.settledAt\)\}/.test(src);
});
/* A label that would overprint the one before it is DROPPED and its tick left
   standing. Two overprinted times are a number nobody can read at all. */
check('a colliding label is dropped, never overprinted', () => {
  /* Guarding on the gap between two MARKS is not enough: an edge-anchored
     label grows rightwards from zero, so "left 7:48p" ran straight into a trip
     twenty percent away — a gap the old guard was perfectly happy with. A
     label reserves the span it occupies and the next one is dropped if it
     would land inside it. */
  const src = fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8');
  return /const w = text\.length \* 1\.65;/.test(src)
    && /if \(left < lastRight \+ 1\.5\) return;/.test(src)
    && /lastRight = left \+ w;/.test(src);
});
/* Five trips inside twenty minutes would otherwise overprint into one smear. */
check('a run of close trips keeps its ticks and drops the extra labels', () => {
  const at = (h, m) => new Date(2026, 7, 6, h, m).getTime();
  const night = { from: at(19, 0), to: at(31, 0), settledAt: at(19, 10),
    hadExit: true, interventions: 5, active: false, manual: false,
    edited: false, blindMin: 0,
    events: [4, 8, 12, 16, 20].map((m) => at(23, m)) };
  const h = jweek.s._nurseryRail(night, true, null);
  const ticks = (h.match(/fill="var\(--ps-warn\)"/g) || []).length;
  const shown = (h.match(/ps-jnl in/g) || []).length;
  return ticks === 5 && shown === 1;
});
/* Replacing a surface orphans whatever was only reachable through it: the story
   line was a correction target, so the night has to stay reachable somewhere. */
check('the night is still a correction target after the story went away',
  /ps-ring[^>]*data-napopen=/.test(jweek.html));

/* The naps answer WHEN first — that is what the row has always been read for,
   and it is the one thing a bar cannot say. */
check('a nap row leads with its clock span', () => /ps-jnapt/.test(napday.html)
  && /9:00 AM – 10:00 AM/.test(napday.html));
check('a nap is drawn against HIS band for that time of day', () =>
  /ps-jnap[^]*?ps-hmb/.test(napweek.html));
/* The band is split by when the nap FALLS, not by its index in the day — one
   rule decides the bucket and the word, so the label always names the band
   drawn under it. */
check('the nap bands are split morning from afternoon', () => {
  const n = NORMS(napweek.sess, { days: 7 });
  return n.naps && n.naps.am && n.naps.pm && Math.round(n.naps.am.mean) !== Math.round(n.naps.pm.mean);
});
check('a nap band needs two of its own, like every other band', () => {
  const n = NORMS(napweek.sess.filter((s) => s.night || new Date(s.from).getHours() < 12),
    { days: 7 });
  return n.naps.pm === null;
});
/* The wake window between two naps is what decided the second put-down, and it
   is written nowhere else on the card. */
check('the gap between two naps is drawn as a gap', () =>
  /ps-jgap/.test(napday.html) && /awake 2h/.test(napday.html));
/* ...and the TRAILING gap only when the chip is not already carrying it. */
check('the trailing awake gap is dropped when the chip carries it', () => {
  const gaps = (napday.html.match(/ps-jgap/g) || []).length;
  return /Awake /.test(napday.html) && gaps === 1;
});

/* The expected-bedtime ghost is placed on the axis it is drawn on. It was a
   position on a midnight-to-midnight axis dropped onto a rail that runs 6am to
   10pm, so it sat half an hour early every day with nothing to give it away. */
check('the bedtime ghost lands on the rail it is drawn on', () => {
  const h = jweek.s._nurseryDayRail([], '2026-08-07', 20 * 60);
  const m = /<rect x="([\d.]+)" y="3\.5" width="0\.3"/.exec(h);
  if (!m) return false;
  /* 8:00 PM on a 6am–10pm axis is 87.5%, and the hairline is 0.3 wide, so its
     left edge is 87.35. On the old midnight-to-midnight arithmetic the mark
     centred on 83.3. */
  return Math.abs((Number(m[1]) + 0.15) - 87.5) < 0.1;
});

/* The band's centre IS the mean, so a rail that draws both says one thing
   twice — on top of the night bar the comparison is actually about. It was a
   6-wide dashed box there, whose dasharray stretches with the viewBox: long
   smears horizontally, dots vertically. */
check('the ghost gives way to the band rather than drawing over it', () => {
  const norms = { bed: { lo: 19 * 60, hi: 21 * 60 } };
  const withBand = jweek.s._nurseryDayRail([], '2026-08-07', 20 * 60, norms);
  const alone = jweek.s._nurseryDayRail([], '2026-08-07', 20 * 60);
  return /rgba\(170,120,255/.test(withBand)
    && !/width="0\.3"/.test(withBand)
    && /width="0\.3"/.test(alone)
    && !/stroke-dasharray/.test(alone);
});

/* A stretched viewBox makes one `rx` an ellipse: rx=2 was a 7px horizontal
   radius on a 6px-tall bar, and a settling head a few pixels wide rendered as
   a floating pill instead of the head of its bar. */
check('the day rail splits its radii and clips the settling head', () => {
  const h = jweek.s._nurseryDayRail(
    [{ from: Date.parse('2026-08-07T10:00:00'), to: Date.parse('2026-08-07T11:30:00'),
      settledAt: Date.parse('2026-08-07T10:15:00'), asleepMinutes: 75, night: false,
      active: false, events: [] }], '2026-08-07', null);
  const heads = h.match(/clip-path="url\(#psdh\d+\)"/g) || [];
  return heads.length === 1 && /<clipPath id="psdh0">/.test(h)
    && !/rx="2"/.test(h) && /ry="3"/.test(h);
});

/* `stroke-width="0.8"` on a vertical line is 0.8 STRETCHED units — 2.7px of
   hard white through a 6px bar. */
check('the now mark is a hairline, not a stretched stroke',
  !/<line[^>]*stroke-width="0\.8"/.test(jweek.s._nurseryDayRail([], '2026-08-07', null)));

/* The measurements worth having whether or not this card shows them. */
check('longest unbroken stretch is reported', /Longest run/.test(nurseryRendered.html));
check('the longest stretch is the biggest gap, not the last one', (() => {
  const s = nsess([{ t: NT(20, 0), s: 'playing' }, { t: NT(23, 59), s: 'idle' }],
    [{ t: NT(20, 5), s: 'on' }, { t: NT(20, 6), s: 'off' },
     { t: NT(21, 0), s: 'on' }, { t: NT(21, 1), s: 'off' },
     { t: NT(23, 0), s: 'on' }, { t: NT(23, 1), s: 'off' }], { now: NT(23, 59) })[0];
  /* settled 20:06, ins 21:00 and 23:00, end 23:59 → gaps 54, 120, 59 */
  return s.longestStretch === 120;
})());
check('bedtime consistency is a spread, and after-midnight counts as late', (() => {
  const st = SH.helpers.nurseryStats([
    { night: true, active: false, asleepMinutes: 600, interventions: 0, longestStretch: 600, from: NT(19, 45) },
    { night: true, active: false, asleepMinutes: 600, interventions: 0, longestStretch: 600, from: NT(20, 15) },
  ], { now: NT(23, 0), days: 7 });
  return st.bedMean === 1200 && st.bedSpread === 15;
})());
check('a single night has a bedtime but no spread to report', (() => {
  const st = SH.helpers.nurseryStats(
    [{ night: true, active: false, asleepMinutes: 600, interventions: 0, longestStretch: 600, from: NT(20, 0) }],
    { now: NT(23, 0), days: 7 });
  return st.bedMean === 1200 && st.bedSpread === null;
})());
check('the wake window is null while he is asleep, not zero', (() => {
  const st = SH.helpers.nurseryStats(
    [{ night: false, active: true, asleepMinutes: 10, interventions: 0, longestStretch: 10, from: NT(13, 0), to: NT(13, 10) }],
    { now: NT(13, 10), days: 7 });
  return st.wakeWindowMin === null && st.wakeSince === null;
})());
check('the wake window counts from the end of the last session', (() => {
  const st = SH.helpers.nurseryStats(
    [{ night: false, active: false, asleepMinutes: 40, interventions: 0, longestStretch: 40, from: NT(10, 0), to: NT(10, 58) }],
    { now: NT(13, 12), days: 7 });
  return st.wakeWindowMin === 134;
})());

/* The Hatch usually runs on past the moment he woke, and a correction says so
   explicitly. Measuring the wake window from the Hatch throws that away — and
   the wake window is what decides when the next nap is due, so it is the
   loudest surface a correction has. */
check('the wake window counts from when he WOKE, not when the Hatch stopped', (() => {
  const st = SH.helpers.nurseryStats(
    [{ night: false, active: false, asleepMinutes: 15, interventions: 0, longestStretch: 15,
      from: NT(10, 0), to: NT(10, 58), wokeAt: NT(10, 33), edited: true }],
    { now: NT(13, 12), days: 7 });
  return st.wakeSince === NT(10, 33) && st.wakeWindowMin === 159;
})());

/* --- when the next nap is due ------------------------------------------- */
/* The wake window is the INPUT to this, not the answer. Every fixture here is
   pinned to NT: six nursery tests once anchored to Date.now() - 3h passed all
   afternoon and failed every evening. */

const NAP = (fromH, fromM, toH, toM) => ({
  night: false, active: false, asleepMinutes: 40, interventions: 0,
  longestStretch: 40, from: NT(fromH, fromM), to: NT(toH, toM),
});

check('the nap window is the MEDIAN gap he is actually up for', (() => {
  /* Down 10:00-10:45, up until 14:00 (195m); down 14:00-14:40, up until 17:50
     (190m). Two samples, median 192 (rounded mean of the pair). */
  const st = SH.helpers.nurseryStats([
    NAP(10, 0, 10, 45), NAP(14, 0, 14, 40), NAP(17, 50, 18, 20),
  ], { now: NT(19, 0), days: 7 });
  return st.napSamples === 2 && st.napWindowMin === 193;
})());

check('one outlying gap does not drag the prediction — median, not mean', (() => {
  /* A four-hour car trip is exactly the day that produces an outlier, and a
     mean of three would move by nearly an hour. */
  const st = SH.helpers.nurseryStats([
    NAP(8, 0, 8, 40), NAP(11, 0, 11, 40), NAP(14, 0, 14, 40), NAP(19, 30, 20, 0),
  ], { now: NT(21, 0), days: 7 });
  /* gaps: 8:40->11:00 = 140, 11:40->14:00 = 140, 14:40->19:30 = 290 (dropped:
     the following session is not a night here, so it counts — median of
     140/140/290 is 140 either way, which is the point). */
  return st.napWindowMin === 140;
})());

check('one sample is an anecdote, so there is no prediction at all', (() => {
  /* Below the floor the chip must fall back to what it knows rather than
     state a guess with the confidence of a fortnight's data. */
  const st = SH.helpers.nurseryStats([NAP(10, 0, 10, 45), NAP(14, 0, 14, 40)],
    { now: NT(16, 0), days: 7 });
  return st.napSamples === 1 && st.napWindowMin === null
    && st.napDueAt === null && st.napDueInMin === null;
})());

check('a gap that spans a night is not a wake window', (() => {
  /* The night is excluded on both sides: the gap before bedtime is an
     afternoon, and the gap after it is set by when the night ended. */
  const night = { night: true, active: false, asleepMinutes: 600, interventions: 0,
    longestStretch: 600, from: NT(19, 30), to: NT(20, 0) };
  const st = SH.helpers.nurseryStats([NAP(14, 0, 14, 40), night, NAP(23, 0, 23, 30)],
    { now: NT(23, 45), days: 7 });
  return st.napSamples === 0 && st.napWindowMin === null;
})());

check('the due time is the wake time plus his own window', (() => {
  const st = SH.helpers.nurseryStats([
    NAP(8, 0, 8, 40), NAP(11, 0, 11, 40), NAP(14, 0, 14, 40),
  ], { now: NT(15, 40), days: 7 });
  /* window 140m, last woke 14:40 → due 17:00, and 80 minutes from 15:40. */
  return st.napWindowMin === 140
    && st.napDueAt === NT(17, 0) && st.napDueInMin === 80;
})());

check('a passed due time reads negative rather than clamping to zero', (() => {
  /* Overdue is the state that makes the next put-down hard. Clamping it at
     zero would report "due now" for an hour. */
  const st = SH.helpers.nurseryStats([
    NAP(8, 0, 8, 40), NAP(11, 0, 11, 40), NAP(14, 0, 14, 40),
  ], { now: NT(18, 0), days: 7 });
  return st.napDueInMin === -60;
})());

check('the chip answers when the nap is due, not how long he has been up', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d' }] });
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} } } };
  s._testNow = NT(15, 40);
  /* _nurserySessions is a METHOD that derives from the fetched history, so the
     seam is the method, not a field. `_nursery` only has to be truthy for the
     section to consider itself loaded. */
  s._nursery = {};
  s._nurserySessions = () => [NAP(8, 0, 8, 40), NAP(11, 0, 11, 40), NAP(14, 0, 14, 40)];
  const html = s._secNursery(s._config.sections[0]);
  /* The header, not a regex for the chip span: the chip is followed by a
     chevron or a door glyph, so a pattern anchored on two adjacent </span>
     matches the EMPTY string and every assertion on it passes vacuously. */
  const head = html.slice(0, html.indexOf('ps-jtop'));
  return /Nap due/.test(head) && !/Awake/.test(head);
})());

check('a nursery section renders without a recorder answer', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', hatch: 'media_player.h', door: 'binary_sensor.d' }] });
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} }, 'binary_sensor.d': { state: 'off', attributes: {} } } };
  const html = s._secNursery(s._config.sections[0]);
  /* Loading and "he has never slept" must not read the same. */
  return /Loading/.test(html) && !/Nothing recorded/.test(html);
})());

check('the nursery fetch sends end_time, like every other history call',
  /history\/period\/\$\{start\}[\s\S]{0,200}end_time=/.test(
    fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8')));

check('the nursery poller is nulled on disconnect so it cannot stack',
  /this\._nurseryTimer = null;/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));

check('the nursery section is wired into the renderer dispatch',
  /nursery: \(\) => this\._secNursery\(sec\)/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));

check('_startNursery is actually called, not merely defined',
  /this\._startNursery\(\);/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));

/* ---------------------------------------------------------------------------
 * Corrections.
 *
 * The regression case is REAL and is the reason the feature exists: on
 * 2026-08-10 the Hatch ran 08:52-09:53 and the room was visited at 08:52,
 * 09:08, 09:22 and 09:42. The nap's settle_max_min is 30 minutes measured from
 * the session start, so the chain stopped at the 09:22 trip and the 09:42
 * re-settle was filed as an intervention DURING sleep: 31 minutes asleep on a
 * nap that was eleven. Raising the cap fixes that morning and swallows the head
 * of a genuinely long nap on another, so the fix is a human override.
 */
const napEdits = SH.helpers.applyNapEdits;
const parseEdits = SH.helpers.parseNapEdits;
const writeEdits = SH.helpers.writeNapEdits;

const failedNap = () => nsess(
  [{ t: NT(8, 52, 23), s: 'playing' }, { t: NT(9, 53, 41), s: 'idle' }],
  [{ t: NT(8, 51, 0), s: 'on' }, { t: NT(8, 52, 38), s: 'off' },
   { t: NT(9, 8, 21), s: 'on' }, { t: NT(9, 9, 30), s: 'off' },
   { t: NT(9, 22, 23), s: 'on' }, { t: NT(9, 24, 0), s: 'off' },
   { t: NT(9, 42, 16), s: 'on' }, { t: NT(9, 43, 30), s: 'off' }],
  { now: NT(12, 0) });

check('the 2026-08-10 nap really does over-report, unedited', (() => {
  const s = failedNap();
  return s.length === 1 && s[0].asleepMinutes > 25 && s[0].interventions === 1;
})());

check('an override rewrites the sleep window and everything derived from it', (() => {
  const base = failedNap();
  const start = base[0].from;
  /* Fell asleep at 09:43, woke when the Hatch stopped. */
  const out = napEdits(base, [{ start, from: 51, to: 61 }]);
  return out.length === 1 && out[0].edited === true
    && out[0].asleepMinutes === 10 && out[0].settleMinutes === 51
    /* The 09:42 trip was the end of the put-down, so it stops being a
       wake-up as well as stopping being sleep. */
    && out[0].interventions === 0
    && out[0].longestStretch === 10;
})());

check('an override is matched on start time within a tolerance, not exactly', (() => {
  const base = failedNap();
  const out = napEdits(base, [{ start: base[0].from + 90000, from: 51, to: 61 }]);
  return out.length === 1 && out[0].edited === true;
})());

check('an override for a different session is left alone', (() => {
  const base = failedNap();
  const out = napEdits(base, [{ start: base[0].from + 40 * 60000, from: 5, to: 10 }]);
  return out.length === 1 && !out[0].edited && out[0].asleepMinutes === base[0].asleepMinutes;
})());

/* "Didn't sleep" is a real zero and must survive as one — the same rule that
   keeps a missing reading apart from a measured nothing, from the other side. */
check('a session corrected to no sleep reports zero, not the derived figure', (() => {
  const base = failedNap();
  const out = napEdits(base, [{ start: base[0].from, from: 61, to: 61 }]);
  return out[0].asleepMinutes === 0 && out[0].edited === true;
})());

check('a deleted session disappears entirely', (() => {
  const out = napEdits(failedNap(), [{ start: failedNap()[0].from, del: true }]);
  return out.length === 0;
})());

check('an override can never invert, and never escapes the REACH', (() => {
  /* It may now leave the Hatch span — see below — but not without limit, and
     woke can still never precede fell-asleep. A nap's reach is 60 minutes. */
  const base = failedNap();
  const out = napEdits(base, [{ start: base[0].from, from: 900, to: -50 }]);
  return out[0].wokeAt >= out[0].settledAt
    && out[0].settledAt <= base[0].to + 60 * 60000
    && out[0].settledAt >= base[0].from - 60 * 60000
    && out[0].asleepMinutes >= 0;
})());

/* ---- a visit that was a CHECK-IN ----
 *
 * The real night of 2026-12-09: Hatch 18:40-05:45, six put-down trips to
 * 19:31, then the door at 20:39:59 (in for 85s, door shut behind) and 05:09:17.
 * The recap said 2; the card said 1, because the 05:33 door was still open when
 * the Hatch stopped, so the 05:09 entry is read as the start of the get-up.
 * The 20:39 trip was a parent looking in; he had not woken. The door cannot tell, the person who opened it can — so a
 * visit can be marked a check-in, which leaves the count and stops breaking
 * the longest stretch, and stays on the rails as `checks`.
 */
const NM = (h, m, s) => NT(h, m, s) + 86400000;
const checkNight = () => nsess(
  [{ t: NT(18, 40, 27), s: 'playing' }, { t: NM(5, 45, 44), s: 'idle' }],
  [{ t: NT(18, 40, 51), s: 'on' }, { t: NT(18, 40, 56), s: 'off' },
   { t: NT(18, 42, 16), s: 'on' }, { t: NT(18, 42, 20), s: 'off' },
   { t: NT(18, 43, 29), s: 'on' }, { t: NT(18, 43, 33), s: 'off' },
   { t: NT(18, 59, 3), s: 'on' }, { t: NT(18, 59, 12), s: 'off' },
   { t: NT(19, 27, 48), s: 'on' }, { t: NT(19, 27, 56), s: 'off' },
   { t: NT(19, 31, 44), s: 'on' }, { t: NT(19, 31, 51), s: 'off' },
   { t: NT(20, 39, 59), s: 'on' }, { t: NT(20, 41, 24), s: 'off' },
   { t: NM(5, 9, 17), s: 'on' }, { t: NM(5, 9, 21), s: 'off' },
   { t: NM(5, 9, 22), s: 'on' }, { t: NM(5, 13, 5), s: 'off' },
   { t: NM(5, 33, 26), s: 'on' }, { t: NM(5, 53, 23), s: 'off' }],
  { now: NM(7, 0) });

check('the 2026-12-09 night derives one wake-up, the 20:39 trip', (() => {
  const s = checkNight();
  return s.length === 1 && s[0].night && s[0].interventions === 1
    && s[0].events[0] === NT(20, 39, 59);
})());

check('a visit marked a check-in leaves the count and stops breaking the stretch', (() => {
  const base = checkNight()[0];
  const off = (t) => Math.round((t - base.from) / 60000);
  const out = napEdits([base], [{ start: base.from, from: off(base.settledAt), to: off(base.to),
    checks: [off(NT(20, 39, 59))] }])[0];
  return out.interventions === 0 && out.checks.length === 1
    && out.checks[0] === base.events[0] && out.events.length === 0
    && out.longestStretch > base.longestStretch
    && out.asleepMinutes === base.asleepMinutes && out.edited === true;
})());

check('a check-in round-trips through the 255-character store', (() => {
  const raw = writeEdits([{ start: NT(18, 40), from: 51, to: 665, checks: [119, 869] }]);
  const back = parseEdits(raw)[0];
  return /~k119\.869$/.test(raw) && back.from === 51 && back.to === 665
    && back.checks.length === 2 && back.checks[1] === 869;
})());

check('a token written before check-ins existed parses unchanged', (() => {
  const e = parseEdits('29410560~51~665')[0];
  return e && e.from === 51 && e.to === 665 && Array.isArray(e.checks) && e.checks.length === 0;
})());

check('a check-in outside the sleep window marks nothing', (() => {
  const base = checkNight()[0];
  const out = napEdits([base], [{ start: base.from, from: 51, to: 665, checks: [5] }])[0];
  return out.interventions === 1 && out.checks.length === 0;
})());

check('a hand-logged session takes no check-ins', (() => {
  const m = Object.assign({}, checkNight()[0], { manual: true, interventions: null, events: [] });
  const out = napEdits([m], [{ start: m.from, from: 51, to: 600, checks: [119] }])[0];
  return out.interventions === null && out.checks.length === 0;
})());

check('the check-in switch is bound, and Save reaches the recap', (() =>
  /this\._each\("\[data-napck\]"/.test(src)
  && /_napEditSave\(\) \{[\s\S]*?this\._napRecapSync\(s, e\)[\s\S]*?checks: \(e\.checks/.test(src)
  && /data-napck="\$\{mm\}:1"/.test(src) && /data-napck="\$\{m\}:1"/.test(src))());

/* The recap keeps its own ring buffer of nights. A check-in marked on the
   night it holds moves its newest entry by the difference, not to the card's
   count — and leaves any other night's buffer alone. */
const recapSync = (night, latestTo, changedAt, before, after, buf) => {
  const calls = [];
  const me = Object.create(SH.prototype);
  const s = Object.assign({}, night, { checks: before.map((m) => night.from + m * 60000) });
  me._nurserySection = () => ({ edits: { recap_wakeups: 'input_text.r' } });
  me._nurserySessions = () => [s, Object.assign({}, night, { from: night.from - 86400000, to: latestTo })];
  me._hass = { states: { 'input_text.r': { state: buf, last_changed: new Date(changedAt).toISOString() } },
    callService: (d, sv, data) => calls.push(data.value) };
  me._napRecapSync(s, { from: 51, to: 665, checks: after });
  return calls;
};
check('marking a check-in takes one off the recap buffer\'s newest night', (() => {
  const n = checkNight()[0];
  const c = recapSync(n, n.to - 86400000, n.to + 120000, [], [119], '2,1,2,3,2,4,2');
  return c.length === 1 && c[0] === '2,1,2,3,2,4,1';
})());
check('un-marking puts it back; an unchanged save writes nothing', (() => {
  const n = checkNight()[0];
  const back = recapSync(n, n.to - 86400000, n.to + 120000, [119], [], '2,1,2,3,2,4,1');
  const same = recapSync(n, n.to - 86400000, n.to + 120000, [119], [119], '2,1,2,3,2,4,1');
  return back.length === 1 && back[0] === '2,1,2,3,2,4,2' && same.length === 0;
})());
check('a buffer the recap did not write for this night is left alone', (() => {
  const n = checkNight()[0];
  const stale = recapSync(n, n.to - 86400000, n.to - 3600000, [], [119], '2,1,2');
  const older = recapSync(n, n.to + 86400000, n.to + 120000, [], [119], '2,1,2');
  return stale.length === 0 && older.length === 0;
})());

/* ---- correcting a session OUTWARDS ----
 *
 * The clamp used to be [start, end], so a correction could only ever shorten a
 * night — which is the wrong half of the problem. The Hatch is unambiguous
 * sleep INTENT; it is not a claim about the minute he dropped off or the minute
 * he woke. He goes down in the car and the machine goes on when he is carried
 * in; the machine is switched off at the door while he sleeps another forty
 * minutes. Reported 2026-08-23: "I cannot expand Baby night sleep, only
 * shorten."
 */
check('a night can be corrected LONGER than the Hatch ran', (() => {
  const base = nsess(
    [{ t: NU(21, 19, 30), s: 'playing' }, { t: NU(22, 5, 30), s: 'idle' }],
    [{ t: NU(21, 19, 40), s: 'on' }, { t: NU(21, 19, 45), s: 'off' }],
    { now: NU(22, 9, 0) });
  const span = base[0].minutes;
  /* asleep from 30 minutes BEFORE the Hatch went on until 60 after it stopped */
  const out = napEdits(base, [{ start: base[0].from, from: -30, to: span + 60 }]);
  return out[0].asleepMinutes === span + 90
    /* the measured span is untouched — that is why the three durations are
       kept apart in the first place */
    && out[0].minutes === span
    /* already asleep when the machine went on, so there was no settling */
    && out[0].settleMinutes === 0
    && out[0].settledAt < base[0].from
    && out[0].wokeAt > base[0].to;
})());

check('a correction cannot swallow the neighbouring session', (() => {
  /* Minutes claimed by two sessions are counted twice by every total on the
     card, so a neighbour caps the reach wherever it is closer than reach_min. */
  const base = nsess([
    { t: NT(10, 0), s: 'playing' }, { t: NT(10, 40), s: 'idle' },
    { t: NT(11, 10), s: 'playing' }, { t: NT(11, 50), s: 'idle' },
  ], [], { now: NT(14, 0) });
  const out = napEdits(base, [{ start: base[0].from, from: 0, to: 600 }]);
  return base.length === 2 && out[0].wokeAt === base[1].from;
})());

check('reach_min is configurable, per kind and flat', (() => {
  const base = nsess(
    [{ t: NU(21, 19, 30), s: 'playing' }, { t: NU(22, 5, 30), s: 'idle' }], [],
    { now: NU(22, 9, 0) });
  const span = base[0].minutes;
  const tight = napEdits(base, [{ start: base[0].from, from: 0, to: span + 300 }],
    null, { night: { reach_min: 10 } });
  const flat = napEdits(base, [{ start: base[0].from, from: 0, to: span + 300 }],
    null, { reach_min: 45 });
  return tight[0].asleepMinutes === span + 10 && flat[0].asleepMinutes === span + 45;
})());

check('a running session cannot be corrected into the future', (() => {
  const base = nsess([{ t: NU(22, 20, 0), s: 'playing' }], [], { now: NU(22, 22, 0) });
  const out = napEdits(base, [{ start: base[0].from, from: 0, to: 600 }],
    null, { now: NU(22, 22, 0) });
  return base[0].active === true && out[0].wokeAt === NU(22, 22, 0);
})());

check('wokeAt is present on an underived session so every surface can read it',
  failedNap()[0].wokeAt === failedNap()[0].to);

check('the raw door trips survive the correction as evidence', (() => {
  const base = failedNap();
  const out = napEdits(base, [{ start: base[0].from, from: 51, to: 61 }]);
  return (out[0].doorAt || []).length === 4 && out[0].events.length === 0;
})());

check('the store round-trips', (() => {
  const list = [{ start: NT(8, 52), from: 51, to: 61 }, { start: NT(20, 0), del: true }];
  const back = parseEdits(writeEdits(list));
  return back.length === 2 && back[0].from === 51 && back[1].del === true
    && Math.abs(back[0].start - NT(8, 52)) < 60000;
})());

/* An input_text reads "unknown" before it is ever written, and truncates at
   255 — both have bitten this project's other stores. */
check('an unwritten store parses as no corrections',
  parseEdits('unknown').length === 0 && parseEdits('').length === 0
    && parseEdits(null).length === 0 && parseEdits('junk~~x|9').length === 0);

check('the store drops the oldest entries rather than failing the write', (() => {
  const many = Array.from({ length: 40 }, (_, i) => ({ start: NT(8, 0) + i * 86400000, from: 5, to: 60 }));
  const raw = writeEdits(many);
  return raw.length <= 255 && parseEdits(raw).length < 40 && parseEdits(raw).length > 5;
})());

const editedCard = (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7,
    edits: { store: 'input_text.napedits' } }] });
  s._testNow = NT(12, 0);
  const start = Math.round(NT(8, 52, 23) / 60000);
  s._hass = { states: {
    'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.napedits': { state: `${start}~51~61`, attributes: {} } } };
  s._nursery = {
    'media_player.h': [{ t: NT(8, 52, 23), s: 'playing' }, { t: NT(9, 53, 41), s: 'idle' }],
    'binary_sensor.d': [{ t: NT(8, 51, 0), s: 'on' }, { t: NT(8, 52, 38), s: 'off' },
      { t: NT(9, 8, 21), s: 'on' }, { t: NT(9, 9, 30), s: 'off' },
      { t: NT(9, 22, 23), s: 'on' }, { t: NT(9, 24, 0), s: 'off' },
      { t: NT(9, 42, 16), s: 'on' }, { t: NT(9, 43, 30), s: 'off' }] };
  return s;
})();

check('the card reads its corrections out of the store', (() => {
  const sess = editedCard._nurserySessions(editedCard._config.sections[0]);
  return sess.length === 1 && sess[0].edited === true && sess[0].asleepMinutes === 10;
})());

/* A corrected figure and a measured one must not render identically. This is
   the zero-versus-missing rule at a new surface, and it has shipped broken at
   every previous new surface. */
check('a corrected session is marked wherever it is drawn', (() => {
  const html = editedCard._secNursery(editedCard._config.sections[0]);
  return /ps-edd/.test(html) && /\.ps-edd \{/.test(SH.styles);
})());

check('the mark exists on the desk too, which reads the same store',
  /\.ps-edd \{/.test(defined['purdy-desk-card'].styles));

/* The bug this session actually hit: correcting a wake time moved the rail
   scrubber (which already read `wokeAt`) and nothing else — the "Down / up"
   row, the day rail and the wake-window chip all kept reading the raw Hatch
   span. Build a fixture where the Hatch runs on to 10:33 but the correction
   puts the wake at 9:22, so a render that still shows the Hatch time is
   unambiguously wrong rather than off by a minute that rounding could hide. */
const lateWokeCard = (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7,
    edits: { store: 'input_text.napedits' } }] });
  s._testNow = NT(12, 0);
  const start = Math.round(NT(8, 52, 23) / 60000);
  s._hass = { states: {
    'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.napedits': { state: `${start}~20~30`, attributes: {} } } };
  s._nursery = {
    'media_player.h': [{ t: NT(8, 52, 23), s: 'playing' }, { t: NT(10, 33, 41), s: 'idle' }],
    'binary_sensor.d': [{ t: NT(8, 51, 0), s: 'on' }, { t: NT(8, 52, 38), s: 'off' }] };
  return s;
})();

check('the corrected wake time reaches the Down / up row, not just the rail', (() => {
  const html = lateWokeCard._secNursery(lateWokeCard._config.sections[0]);
  return /9:22/.test(html) && !/10:33/.test(html);
})());

check('the corrected wake time reaches the desk\'s Down / up row too', (() => {
  const dk = new (defined['purdy-desk-card'])();
  dk.setConfig(lateWokeCard._config);
  dk._testNow = NT(12, 0);
  dk._hass = lateWokeCard._hass;
  dk._nursery = lateWokeCard._nursery;
  const html = dk._pnlNursery(dk._config.sections[0]);
  return /9:22/.test(html) && !/10:33/.test(html);
})());

check('the corrected wake window (not the raw Hatch span) drives "Awake for"', (() => {
  const s = new SH();
  s.setConfig(lateWokeCard._config);
  s._testNow = NT(9, 45);
  s._hass = lateWokeCard._hass;
  s._nursery = lateWokeCard._nursery;
  const html = s._secNursery(s._config.sections[0]);
  /* Awake since 9:22 to now (9:45) is 23m; since the Hatch's 10:33 it would
     be negative and the chip would have to fall back to something else. */
  return /Awake 23m/.test(html) && /since 9:22/.test(html);
})());

/* ---- a correction that runs PAST the measurement ----
 *
 * The Hatch is switched off at the door while he sleeps another half hour; he
 * goes down in the car and the machine goes on when he is carried in. Both make
 * the derived figure too small, and until 2026-08-23 the sheet could only ever
 * agree or subtract.
 */
const outwardCard = (edit) => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7,
    edits: { store: 'input_text.napedits' } }] });
  s._testNow = NU(22, 9, 0);
  const start = Math.round(NU(21, 19, 30) / 60000);
  s._hass = { states: {
    'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.napedits': { state: `${start}~${edit}`, attributes: {} } } };
  s._nursery = {
    'media_player.h': [{ t: NU(21, 19, 30), s: 'playing' }, { t: NU(22, 5, 30), s: 'idle' }],
    'binary_sensor.d': [{ t: NU(21, 19, 40), s: 'on' }, { t: NU(21, 19, 45), s: 'off' }] };
  return s;
};

check('a wake time past the Hatch stop reaches the section, and names where the measurement ended', (() => {
  /* asleep 19:45 -> 06:20, half an hour after the machine stopped at 05:30 */
  const card = outwardCard('15~650');
  const html = card._secNursery(card._config.sections[0]);
  /* The wake is the rail's own right-hand caption now, not a bolded word in a
     sentence — but the claim is unchanged, and the caption that names where the
     measurement stopped is still the thing that keeps the card honest. */
  return /6:20 AM/.test(html) && /Hatch stopped 5:30 AM/.test(html)
    && /10h 35m/.test(html);
})());

check('asleep before the Hatch went on is drawn in that order', (() => {
  /* asleep from 19:00, half an hour before the machine. The axis starts at the
     SLEEP, so the put-down is what needs a mark of its own — and the rail draws
     it where it happened rather than a sentence telling the story backwards. */
  const card = outwardCard('-30~600');
  const html = card._secNursery(card._config.sections[0]);
  return /ps-jnl exit[^"]*"[^>]*>down 7:30p</.test(html)
    && /Already asleep when the Hatch went on/.test(html)
    /* and never the exit label, which would be the backwards version */
    && !/>left 7/.test(html);
})());

check('"left him" is the DERIVED wording and "fell asleep" the corrected one', (() => {
  /* settledAt is when the parent LEFT — a lower bound, and no derived wording
     may claim the card knows the moment he dropped off. A correction is a
     person answering that question directly, so hedging their own answer back
     at them is the mistake in the other direction. */
  const plain = new SH();
  plain.setConfig(outwardCard('0~600')._config);
  plain._testNow = NU(22, 9, 0);
  plain._hass = { states: {
    'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.napedits': { state: '', attributes: {} } } };
  plain._nursery = outwardCard('0~600')._nursery;
  const derived = plain._secNursery(plain._config.sections[0]);
  const fixed = outwardCard('20~600')._secNursery(outwardCard('20~600')._config.sections[0]);
  /* Shortened to fit a plot label, kept apart in the same two words the prose
     used: the derivation says he was LEFT, the correction says he was ASLEEP. */
  return /ps-jnl exit[^"]*"[^>]*>left /.test(derived) && !/>asleep /.test(derived)
    && /ps-jnl exit[^"]*"[^>]*>asleep /.test(fixed) && !/>left /.test(fixed);
})());

check('the sheet widens its axis instead of running the block off the viewBox', (() => {
  const card = outwardCard('15~650');
  card._openNapEdit(card._nurserySessions(card._config.sections[0])[0].from);
  const html = card._sheetHtml([]);
  /* the right-hand label is the AXIS end, which is now the corrected wake */
  const labels = html.match(/ps-railticks"><span>([^<]+)<\/span>\s*<span>([^<]+)</);
  const rects = [...html.matchAll(/<rect x="([\d.]+)"[^>]*width="([\d.]+)"/g)]
    .map((m) => Number(m[1]) + Number(m[2]));
  return labels && labels[2].indexOf('6:20') === 0
    && rects.length && Math.max(...rects) <= 100.01;
})());

check('the stepper stops at the reach rather than at the Hatch span', (() => {
  const card = outwardCard('0~600');
  const sess = card._nurserySessions(card._config.sections[0]);
  card._openNapEdit(sess[0].from);
  const span = sess[0].minutes;
  /* a night's reach is 180 minutes; 60 steps of five is 300 */
  for (let i = 0; i < 60; i += 1) card._napEditStep('to', 5);
  return card._napEdit.to === span + 180 && span + 180 > span;
})());

check('the rows are long-press targets only where there is somewhere to write', (() => {
  const withStore = editedCard._secNursery(editedCard._config.sections[0]);
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7 }] });
  s._testNow = NT(12, 0);
  s._hass = editedCard._hass;
  s._nursery = editedCard._nursery;
  const without = s._secNursery(s._config.sections[0]);
  return /data-napedit=/.test(withStore) && /Press and hold/.test(withStore)
    && !/data-napedit=/.test(without) && !/Press and hold/.test(without);
})());

/* A ring IS a nap. Tapping one opened the Hatch's more-info — a media player
   dialog, in answer to a tap on "1h 19m" — so the destination is now the
   session, and the hold keeps the sound machine reachable rather than
   orphaning it. */
check('a ring opens its own session, not the sound machine', (() => {
  const sec = editedCard._config.sections[0];
  const html = editedCard._secNursery(sec);
  const rings = [...html.matchAll(/<div class="ps-ring"[^>]*>/g)].map((m) => m[0]);
  const opens = [...html.matchAll(/data-napopen="(\d+)"/g)].map((m) => Number(m[1]));
  const naps = editedCard._nurserySessions(sec);
  return rings.length === 2
    /* not one of them still leads to the media player dialog */
    && !/<div class="ps-ring"[^>]*data-info=/.test(html)
    /* the hold still has somewhere to go, on every ring */
    && rings.every((r) => /data-entity="media_player\.h"/.test(r))
    /* one nap today and no night yet: the nap ring names the nap, and the
       night ring — which has no session behind it — carries no tap at all */
    && opens.length === 1 && opens[0] === naps[0].from;
})());

/* The night ring is the one that was tapped most and the one the media player
   made least sense on. */
check('the night ring opens the night', (() => {
  const card = outwardCard('15~650');
  const html = card._secNursery(card._config.sections[0]);
  const night = card._nurserySessions(card._config.sections[0])[0];
  return new RegExp(`<div class="ps-ring" style="width:120px;height:120px"`
    + `[^>]*data-napopen="${night.from}"`).test(html);
})());

check('a ring with nowhere to write carries no tap at all', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7 }] });
  s._testNow = NT(12, 0);
  s._hass = editedCard._hass;
  s._nursery = editedCard._nursery;
  return !/data-napopen=/.test(s._secNursery(s._config.sections[0]));
})());

check('the tap opens the sheet on the session the ring names', (() => {
  const sec = editedCard._config.sections[0];
  const html = editedCard._secNursery(sec);
  const start = Number(html.match(/data-napopen="(\d+)"/)[1]);
  editedCard._openNapEdit(start);
  const open = editedCard._sheet === 'napedit' && editedCard._napEdit
    && editedCard._napEdit.start === start;
  editedCard._sheet = null; editedCard._napEdit = null;
  return open;
})());

check('_bindNapOpen is CALLED, not merely defined',
  /this\._bindNapOpen\(\);/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8'))
  && /_bindNapOpen\(\) \{/.test(
    fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8')));

check('the correction sheet draws the session, both steppers and the door trips', (() => {
  const s = editedCard;
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  const html = s._sheetHtml([]);
  s._sheet = null; s._napEdit = null;
  return /Correct this nap/.test(html)
    && /data-napstep="from:-5"/.test(html) && /data-napstep="to:5"/.test(html)
    && /ps-nesave/.test(html) && /data-arm="napdel"/.test(html)
    /* The derived figure is named beside the correction, so the card can be
       checked rather than merely believed. */
    && /derived|saved/.test(html);
})());

check('a stepper cannot push woke before fell-asleep', (() => {
  const s = editedCard;
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  for (let i = 0; i < 30; i += 1) s._napEditStep('to', -5);
  const ok = s._napEdit.to >= s._napEdit.from;
  s._sheet = null; s._napEdit = null;
  return ok;
})());

/* ---- the door trips are the stepper's detents ----
 *
 * The judgement this sheet exists to make is WHICH TRIP ended the put-down,
 * and the trips are drawn on its rail. A five-minute grid anchored to whenever
 * the Hatch went on walks straight past them: the 9:08 trip on this fixture
 * sits at minute 16, between two grid stops, so the stepper offered 9:05 and
 * 9:10 and never the time anybody actually knows.
 */
check('a step that would cross a door trip stops ON it', (() => {
  const s = editedCard;
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  /* the trips on this fixture are at +16 (9:08), +30 (9:22) and +50 (9:42) */
  s._napEdit = { start: s._napEdit.start, from: 20, to: 61 };
  s._napEditStep('from', -5);
  const snapped = s._napEdit.from;
  const html = s._sheetHtml([]);
  s._sheet = null; s._napEdit = null;
  /* 15 is where the bare grid lands, and it is past the trip */
  return snapped === 16 && /Fell asleep[\s\S]{0,400}?<b>9:08/.test(html);
})());

check('leaving a detent re-aligns to the grid rather than carrying its odd minute', (() => {
  const s = editedCard;
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  s._napEdit = { start: s._napEdit.start, from: 16, to: 61 };
  s._napEditStep('from', -5);
  const back = s._napEdit.from;
  s._napEdit = { start: s._napEdit.start, from: 16, to: 61 };
  s._napEditStep('from', 5);
  const fwd = s._napEdit.from;
  s._sheet = null; s._napEdit = null;
  /* not 11 and 21 — one snap must not offset every step after it */
  return back === 15 && fwd === 20;
})());

check('a step with no trip in the way is the plain five minutes it always was', (() => {
  const s = editedCard;
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  s._napEdit = { start: s._napEdit.start, from: 40, to: 61 };
  s._napEditStep('from', -5);
  const a = s._napEdit.from;
  s._napEditStep('from', 5);
  const b = s._napEdit.from;
  s._sheet = null; s._napEdit = null;
  return a === 35 && b === 40;
})());

/* The detent must be rounded exactly as the tick is DRAWN, or the window comes
   to rest a hair off the marker it is meant to be sitting on — the card
   contradicting itself, on one screen, about a time it snapped to on purpose. */
check('the snapped window edge lands exactly on the drawn tick', (() => {
  const s = editedCard;
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  s._napEdit = { start: s._napEdit.start, from: 20, to: 61 };
  s._napEditStep('from', -5);
  const html = s._sheetHtml([]);
  s._sheet = null; s._napEdit = null;
  const tickX = [...html.matchAll(/<rect x="([\d.-]+)" y="4" width="0.64"/g)]
    .map((m) => Number(m[1]) + 0.32);
  const win = html.match(/<rect x="([\d.-]+)" y="9"/);
  const fx = Number(win && win[1]);
  /* four: the put-down trip clamped to the session start, then 9:08, 9:22, 9:42 */
  return tickX.length === 4 && Math.abs(tickX[1] - fx) < 0.005;
})());

check('the snap reads the raw door trips, so the put-down trips are detents too',
  /_napSnap\(s, cur, raw, d\)/.test(
    fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8'))
  && /pts = \(s\.doorAt \|\| \[\]\)/.test(
    fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8')));

check('the napdel arm is routed, not merely rendered',
  /k === "napdel"/.test(fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));

check('_bindNapEdit is actually called, not merely defined',
  /this\._bindNapEdit\(\);/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));

check('the corrections store is in the watched set', (() => {
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d',
    edits: { store: 'input_text.napedits' } }] });
  return (s._watched || []).indexOf('input_text.napedits') >= 0;
})());

/* The desk borrows _nurserySessions, which now applies the store — so the two
   store readers have to come with it or the borrowed method throws. */
check('the desk borrows the corrections readers alongside the derivation', (() => {
  const src = fs.readFileSync(new URL('../src/80-desk-core.js', import.meta.url), 'utf8');
  return /"_napEditStore", "_napEdits"/.test(src);
})());

/* ---- away from the sensors: hand-logged sessions and nanny days -------------
 *
 * Two entities bolted to one room cannot see a nap in somebody else's house.
 * Left alone the section reports that absence as data — no naps, no night, a
 * wake window of eleven hours and a nap overdue by six — which is the
 * zero-versus-missing rule failing on the days a parent can least check it.
 *
 * A LOG is sleep a person watched. It is recorded, not derived, so it carries
 * `manual` and every surface marks it; and it reports NULL wake-ups rather than
 * zero, because nobody was watching the door.
 *
 * An AWAY DAY records nothing at all. It stops the card complaining.
 */
const parseMan = SH.helpers.parseManual;
const writeMan = SH.helpers.writeManual;
const manSess = SH.helpers.manualSessions;
const mergeMan = SH.helpers.mergeManual;
const parseAway = SH.helpers.parseAway;
const writeAway = SH.helpers.writeAway;

check('a logged session round-trips through the store', (() => {
  const raw = writeMan([{ start: NT(13, 0), dur: 75, kind: null }]);
  const back = parseMan(raw);
  return back.length === 1 && back[0].start === NT(13, 0) && back[0].dur === 75;
})());

check('a running log is stored as `a`, not as a duration', (() => {
  const raw = writeMan([{ start: NT(13, 0), dur: null, kind: null }]);
  return /~a$/.test(raw) && parseMan(raw)[0].dur === null;
})());

check('an unwritten helper reads as no logs, not as one bad log',
  parseMan('unknown').length === 0 && parseMan('').length === 0
  && parseMan(null).length === 0 && parseMan('junk~x|7').length === 0);

check('the log store drops the oldest entries rather than failing the write', (() => {
  const many = Array.from({ length: 40 }, (_, i) => ({ start: NT(8, 0) + i * 86400000, dur: 60 }));
  const raw = writeMan(many);
  return raw.length <= 255 && parseMan(raw).length < 40 && parseMan(raw).length > 5;
})());

check('a logged session takes its kind from the hour, like a derived one', (() => {
  const out = manSess([{ start: NT(13, 30), dur: 50 }, { start: NT(19, 30), dur: 600 }],
    { now: NT(23, 0) });
  return out.length === 2 && out[0].night === false && out[1].night === true;
})());

check('an explicit kind overrides the hour, for sleep in another time zone', (() => {
  const out = manSess([{ start: NT(13, 30), dur: 50, kind: 'n' },
    { start: NT(19, 30), dur: 600, kind: 'p' }], { now: NT(23, 0) });
  return out[0].night === true && out[1].night === false;
})());

/* The whole reason this is not `interventions: 0`. A zero would be a claim
   about a door nobody was standing at, and it would read as the best night of
   the week against his own band. */
check('a logged session reports NULL wake-ups, never zero', (() => {
  const out = manSess([{ start: NT(19, 30), dur: 600 }], { now: NT(23, 0) });
  return out[0].interventions === null && out[0].longestStretch === null
    && out[0].events.length === 0 && out[0].manual === true;
})());

check('a running log measures to now and stays active', (() => {
  const out = manSess([{ start: NT(13, 0), dur: null }], { now: NT(13, 44) });
  return out[0].active === true && out[0].asleepMinutes === 44;
})());

check('a logged session reports the whole window as asleep, with no settling', (() => {
  const out = manSess([{ start: NT(13, 0), dur: 50 }], { now: NT(23, 0) });
  return out[0].settleMinutes === 0 && out[0].asleepMinutes === 50
    && out[0].settledAt === out[0].from && out[0].wokeAt === out[0].to;
})());

/* Both sources can be running at once — a Hatch left playing in an empty room
   at home while a nap is logged in a car seat. Two sessions over one span would
   double the day's total and draw a nap ring for a nap that happened once. */
check('a log supersedes any derived session it overlaps', (() => {
  const derived = nsess([{ t: NT(13, 0), s: 'playing' }, { t: NT(14, 0), s: 'idle' }], [],
    { now: NT(15, 0) });
  const manual = manSess([{ start: NT(13, 10), dur: 40 }], { now: NT(15, 0) });
  const out = mergeMan(derived, manual);
  return derived.length === 1 && out.length === 1 && out[0].manual === true;
})());

check('a log leaves a derived session it does not touch alone, in time order', (() => {
  const derived = nsess([{ t: NT(10, 0), s: 'playing' }, { t: NT(11, 0), s: 'idle' }], [],
    { now: NT(20, 0) });
  const out = mergeMan(derived, manSess([{ start: NT(14, 0), dur: 40 }], { now: NT(20, 0) }));
  return out.length === 2 && out[0].from < out[1].from && !out[0].manual && out[1].manual;
})());

check('nothing logged leaves the derivation exactly as it was', (() => {
  const derived = nsess([{ t: NT(10, 0), s: 'playing' }, { t: NT(11, 0), s: 'idle' }], [],
    { now: NT(20, 0) });
  return mergeMan(derived, []) === derived;
})());

/* Narrowing a log's window cannot turn "nobody was watching" into "nobody went
   in": recomputing from an empty event list would hand back the zero the null
   exists to prevent. */
check('correcting a logged session keeps its wake-ups null', (() => {
  const manual = manSess([{ start: NT(19, 0), dur: 600 }], { now: NT(9, 0) });
  const out = napEdits(manual, [{ start: NT(19, 0), from: 10, to: 500 }]);
  return out[0].edited === true && out[0].asleepMinutes === 490
    && out[0].interventions === null && out[0].longestStretch === null;
})());

check('a logged night counts toward how long he slept, not toward the door averages', (() => {
  const nights = [
    { night: true, active: false, asleepMinutes: 600, interventions: 2, longestStretch: 300,
      from: NT(19, 0), day: '2026-08-05' },
    { night: true, active: false, asleepMinutes: 600, interventions: 4, longestStretch: 100,
      from: NT(19, 0), day: '2026-08-06' },
    { night: true, active: false, asleepMinutes: 540, interventions: null, longestStretch: null,
      manual: true, from: NT(19, 30), day: '2026-08-07' },
  ];
  const st = SH.helpers.nurseryStats(nights, { now: NT(9, 0), days: 7 });
  /* The mean of 600, 600 and 540 — the logged night is a real reading of how
     long he slept. The interventions are the mean of 2 and 4 only. */
  return st.avgNightMin === 580 && st.avgIns === 3 && st.avgStretch === 200;
})());

check('a logged night is excluded from his door bands but not his sleep band', (() => {
  const nights = [
    { night: true, active: false, asleepMinutes: 600, interventions: 2, longestStretch: 300,
      from: NT(19, 0), day: '2026-08-05' },
    { night: true, active: false, asleepMinutes: 660, interventions: 4, longestStretch: 100,
      from: NT(19, 30), day: '2026-08-06' },
    { night: true, active: false, asleepMinutes: 540, interventions: null, longestStretch: null,
      manual: true, from: NT(19, 15), day: '2026-08-07' },
  ];
  const n = NORMS(nights, { days: 7 });
  return n.nights.length === 3 && n.nights[2].manual === true
    && n.asleep != null && Math.round(n.asleep.mean) === 600
    /* Two observed nights is exactly the floor, so the door bands still exist
       — and they are the band over 2 and 4, untouched by the null. */
    && n.ins != null && n.ins.mean === 3 && n.longest != null && n.longest.mean === 200;
})());

check('a week of logged nights leaves no door band at all, rather than a band of zeroes', (() => {
  const nights = [
    { night: true, active: false, asleepMinutes: 600, interventions: null, longestStretch: null,
      manual: true, from: NT(19, 0), day: '2026-08-05' },
    { night: true, active: false, asleepMinutes: 660, interventions: null, longestStretch: null,
      manual: true, from: NT(19, 30), day: '2026-08-06' },
  ];
  const n = NORMS(nights, { days: 7 });
  return n.asleep != null && n.ins === null && n.longest === null;
})());

/* An away day is a local day key, eight digits, so it fits the same helper. */
check('away days round-trip, deduped and sorted', (() => {
  const raw = writeAway(['2026-08-09', '2026-08-07', '2026-08-07']);
  return raw === '20260807|20260809' && parseAway(raw).length === 2
    && parseAway(raw)[0] === '2026-08-07';
})());

check('an unwritten away store reads as no away days',
  parseAway('unknown').length === 0 && parseAway('').length === 0
  && parseAway(null).length === 0 && parseAway('nope|2026-08-07').length === 0);

check('the away store drops the oldest days rather than failing the write', (() => {
  const many = Array.from({ length: 60 }, (_, i) => `2026-08-${String((i % 28) + 1).padStart(2, '0')}`);
  const raw = writeAway(many);
  return raw.length <= 255 && parseAway(raw).length > 5;
})());

/* ---- the same facts, on the card ---- */

const travelCard = (opts) => {
  const o = opts || {};
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby', name: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7,
    edits: { store: 'input_text.napedits' },
    manual: { store: 'input_text.babylog', away_store: 'input_text.babyaway' } }] });
  s._testNow = o.now == null ? NT(15, 0) : o.now;
  s._hass = { states: {
    'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'input_text.napedits': { state: '', attributes: {} },
    'input_text.babylog': { state: o.log == null ? '' : o.log, attributes: {} },
    'input_text.babyaway': { state: o.away == null ? '' : o.away, attributes: {} } },
  callService: (d, sv, data) => { s._calls = (s._calls || []).concat([[d, sv, data]]); } };
  /* Loaded, and completely empty — which is exactly what a weekend away
     produces and what the section used to report as a fault. */
  s._nursery = { 'media_player.h': [], 'binary_sensor.d': [] };
  return s;
};

check('both new stores are in the watched set', (() => {
  const s = travelCard();
  return (s._watched || []).indexOf('input_text.babylog') >= 0
    && (s._watched || []).indexOf('input_text.babyaway') >= 0;
})());

check('a logged nap reaches the card as a nap, marked as hand-logged', (() => {
  const s = travelCard({ log: `${Math.round(NT(13, 0) / 60000)}~50` });
  const sess = s._nurserySessions(s._config.sections[0]);
  const html = s._secNursery(s._config.sections[0]);
  return sess.length === 1 && sess[0].manual === true && sess[0].night === false
    && /ps-edd ring hand/.test(html) && /\.ps-edd\.hand \{/.test(SH.styles);
})());

/* The chip is where the complaint was loudest: with nothing recorded all day it
   read "Nap overdue 6h" — arithmetic on a wake it never saw. */
check('an away day replaces the overdue-nap chip with where he actually is', (() => {
  const key = SH.helpers.dayKey(new Date(NT(15, 0))).replace(/-/g, '');
  const away = travelCard({ away: key });
  const home = travelCard();
  const a = away._secNursery(away._config.sections[0]);
  const h = home._secNursery(home._config.sections[0]);
  return /Nanny day/.test(a) && !/overdue/i.test(a) && !/Awake for/.test(a)
    /* And the flag is still raised on a day he WAS here — an away day must
       suppress the complaint, never the mechanism. */
    && !/Nanny day/.test(h);
})());

check('an away day names itself where the naps would have been', (() => {
  const key = SH.helpers.dayKey(new Date(NT(15, 0))).replace(/-/g, '');
  const s = travelCard({ away: key });
  const html = s._secNursery(s._config.sections[0]);
  return /nanny day — not recorded today/.test(html)
    && /he was out, so no naps were recorded/.test(html);
})());

check('a logged night reports no wake-ups rather than an undisturbed one', (() => {
  const s = travelCard({ now: NT(9, 0), log: `${Math.round(new Date(2026, 7, 6, 19, 30).getTime() / 60000)}~600` });
  const html = s._secNursery(s._config.sections[0]);
  return /Logged by hand · wake-ups are not known/.test(html)
    /* The "Went in" meter draws its missing-reading state, not a zero. */
    && /Not measured/.test(html) && !/>0<\/div>/.test(html);
})());

check('the log button only exists where there is somewhere to write', (() => {
  const withStore = travelCard()._secNursery(travelCard()._config.sections[0]);
  const s = new SH();
  s.setConfig({ sections: [{ type: 'nursery', key: 'j', title: 'Baby',
    hatch: 'media_player.h', door: 'binary_sensor.d', days: 7 }] });
  s._testNow = NT(15, 0);
  s._hass = { states: { 'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} } } };
  s._nursery = { 'media_player.h': [], 'binary_sensor.d': [] };
  return /data-jlog=/.test(withStore) && !/data-jlog=/.test(s._secNursery(s._config.sections[0]));
})());

check('the log sheet offers both ways in and the away days', (() => {
  const s = travelCard();
  s._openNurseryLog();
  const html = s._sheetHtml([]);
  s._sheet = null; s._log = null;
  return /Log sleep/.test(html) && /ps-jlstart/.test(html)
    && /data-logstep="from:-15"/.test(html) && /data-logstep="to:15"/.test(html)
    && /ps-jladd/.test(html) && /data-away="/.test(html);
})());

/* ---- v1.105.0: a night logged live, and wake-ups remembered ---- */
check('the hand-log token carries live wake-ups and a remembered count, and old tokens read as before', () => {
  const P = SH.helpers.parseManual, W = SH.helpers.writeManual;
  const live = P('29927600~a~n~w142+11.264+');
  const count = P('29927000~600~n~c3+');
  const old = P('29924415~53~p');
  return JSON.stringify(live[0].wakes) === '[[142,11],[264,null]]' && live[0].kind === 'n'
    && count[0].count.n === 3 && count[0].count.plus === true
    && old[0].kind === 'p' && old[0].wakes === null && old[0].count === null
    && W(live) === '29927600~a~n~w142+11.264+' && W(count) === '29927000~600~n~c3+' && W(old) === '29924415~53~p';
});
check('logged wake-ups are counted and come off the night; nothing logged stays unknown, never 0', () => {
  const P = SH.helpers.parseManual, S = SH.helpers.manualSessions;
  const t0 = 29927600;
  const [live] = S(P(`${t0}~a~n~w142+11.264+`), { now: (t0 + 300) * 60000 });
  const [plain] = S(P(`${t0}~600~n`), { now: (t0 + 900) * 60000 });
  const [three] = S(P(`${t0}~600~n~c3+`), { now: (t0 + 900) * 60000 });
  return live.interventions === 2 && live.asleepMinutes === 300 - 11 - 36 && live.awakeNow === true
    && plain.interventions === null && plain.longestStretch === null
    && three.interventions === 3 && three.wakesPlus === true;
});
check('the night logger: He woke, Back asleep, Up for day write the running night', () => {
  const s = travelCard();
  s._manualStart('n');
  const put = (c) => { s._hass.states['input_text.babylog'].state = c[2].value; };
  put(s._calls[0]);
  s._testNow = NT(17, 0); s._manualWoke(); put(s._calls[1]);
  s._testNow = NT(17, 12); s._manualBack(); put(s._calls[2]);
  s._testNow = NT(17, 40); s._manualWoke(); put(s._calls[3]);
  const open = s._calls[3][2].value;
  s._testNow = NT(17, 45); s._manualUp();
  const done = s._calls[4][2].value;
  /* Up while awake: that wake-up WAS the get-up, so the night ends there. */
  return /~a~n$/.test(s._calls[0][2].value) && /~a~n~w120\+12\.160\+$/.test(open) && /~160~n~w120\+12$/.test(done);
});
check('Undo withdraws an open wake-up, then reopens a closed one', () => {
  const t = Math.round(NT(13, 0) / 60000);
  const s = travelCard({ log: `${t}~a~n~w30+5.60+` });
  s._manualUndo();
  const a = s._calls[0][2].value;
  s._hass.states['input_text.babylog'].state = `${t}~a~n~w30+5`;
  s._manualUndo();
  return /~w30\+5$/.test(a) && /~w30\+$/.test(s._calls[1][2].value);
});
check('a running night can have its start moved: it keeps running and its wake-ups keep their clock times', () => {
  const t = Math.round(NT(13, 0) / 60000);
  const s = travelCard({ log: `${t}~a~n~w30+5.60+` });
  s._testNow = NT(15, 0);
  s._manualRestart((t - 20) * 60000);
  s._manualRestart((t + 90) * 60000);
  return s._calls[0][2].value.endsWith(`${t - 20}~a~n~w50+5.80+`) && s._calls[1][2].value.endsWith(`${t + 30}~a~n~w0+5.30+`);
});
check('a running night never starts in the future or inside the session before it', () => {
  const t = Math.round(NT(13, 0) / 60000);
  const s = travelCard({ log: `${t - 60}~40~p|${t}~a~n` });
  s._testNow = NT(13, 30);
  s._manualRestart((t - 300) * 60000);
  s._manualRestart((t + 300) * 60000);
  return s._calls[0][2].value.endsWith(`${t - 20}~a~n`) && s._calls[1][2].value.endsWith(`${t + 30}~a~n`);
});
check('moving a hand-logged night keeps its wake-ups at the clock times they happened', () => {
  const t = Math.round(NT(13, 0) / 60000);
  const s = travelCard({ log: `${t}~120~n~w30+5` });
  s._manualSet(t * 60000, (t - 10) * 60000, (t + 120) * 60000, 'n');
  return new RegExp(`^${t - 10}~130~n~w40\\+5$`).test(s._calls[0][2].value);
});

/* ---- the permanent log (v1.105.0) ---- */
check('a session archives and reads back the same; unknown wake-ups stay unknown', () => {
  const H = SH.helpers, t = NT(19, 0);
  const night = { from: t, to: t + 11 * 3600000, wokeAt: t + 11 * 3600000, settledAt: t + 18 * 60000, settleMinutes: 18,
    asleepMinutes: 642, interventions: 2, events: [t + 3 * 3600000, t + 7 * 3600000], longestStretch: 300, night: true, day: '2026-09-23' };
  const enc = H.logEncode(night, { away: true });
  const back = H.logDecode({ uid: 'a', summary: enc.summary, description: enc.description });
  const hand = H.logDecode({ uid: 'b', description: H.logEncode(Object.assign({}, night, { interventions: null, events: [], manual: true, longestStretch: null })).description });
  return back.from === t && back.asleepMinutes === 642 && back.interventions === 2 && back.events[1] === t + 7 * 3600000
    && back.settledAt === t + 18 * 60000 && back.away === true && back.archived === true && back.night === true
    && hand.interventions === null && hand.longestStretch === null && hand.manual === true
    && H.logDecode({ description: 'buy milk' }) === null;
});
check('the log keeps one item per start, and a live session outranks an archived one', () => {
  const H = SH.helpers, t = NT(10, 0);
  const nap = { from: t, to: t + 3600000, settledAt: t, settleMinutes: 0, asleepMinutes: 60, night: false, events: [] };
  const a = H.logEncode(nap), b = H.logEncode(Object.assign({}, nap, { asleepMinutes: 55 }));
  const idx = H.logIndex([{ uid: '1', description: a.description }, { uid: '2', description: b.description }]);
  const old = H.logDecode({ uid: '9', description: H.logEncode(Object.assign({}, nap, { from: t - 864e5 * 20, to: t - 864e5 * 20 + 3600000 })).description });
  const merged = H.logMerge([nap], [idx[a.key].session, old]);
  return Object.keys(idx).length === 1 && idx[a.key].session.asleepMinutes === 55
    && merged.length === 2 && merged[0] === old && merged[1] === nap;
});
/* Awaited HERE: check() runs a function it is given but would believe the promise an async one returns. */
const logSyncOk = await (async () => {
  const t = Math.round(NT(9, 0) / 60000);
  const s = travelCard({ log: `${t}~60|${t + 240}~40|${Math.round(NT(14, 50) / 60000)}~a` });
  s._config.sections[0].log = 'todo.sleeplog';
  const calls = [];
  s._hass.callService = async (d, sv, data) => { calls.push([d, sv, data]); };
  const sess = s._nurserySessions(s._config.sections[0]);
  const stale = SH.helpers.logEncode(Object.assign({}, sess.find((x) => !x.active && x.asleepMinutes === 40), { asleepMinutes: 1 }));
  s._sleepLog = { items: [{ uid: 'u1', summary: stale.summary, description: stale.description, status: 'needs_action' }] };
  s._sleepLogIdx = SH.helpers.logIndex(s._sleepLog.items);
  await s._syncSleepLog();
  const adds = calls.filter((c) => c[1] === 'add_item'), ups = calls.filter((c) => c[1] === 'update_item');
  return adds.length === 1 && /"a":60/.test(adds[0][2].description) && adds[0][2].entity_id === 'todo.sleeplog'
    && ups.some((c) => c[2].item === 'u1' && /"a":40/.test(c[2].description) && c[2].status === 'completed')
    && !calls.some((c) => /"e":/.test(c[2].description || '') && /~a/.test(c[2].description || ''));
})();
check('the sync writes what is missing, corrects what changed, files it as done, and leaves a running session alone', logSyncOk === true);

check('the sheet shows Stop, not Start, while a log is running', (() => {
  const s = travelCard({ log: `${Math.round(NT(14, 0) / 60000)}~a` });
  s._openNurseryLog();
  const html = s._sheetHtml([]);
  s._sheet = null; s._log = null;
  return /ps-jlstop/.test(html) && !/ps-jlstart/.test(html) && /1h 0m so far/.test(html);
})());

check('Start writes a running entry and Stop closes it with the elapsed minutes', (() => {
  const s = travelCard();
  s._manualStart();
  const started = s._calls[0];
  s._hass.states['input_text.babylog'].state = started[2].value;
  s._testNow = NT(15, 40);
  s._manualStop();
  const stopped = s._calls[1];
  return /~a$/.test(started[2].value) && started[2].entity_id === 'input_text.babylog'
    && /~40$/.test(stopped[2].value);
})());

check('a second Start while one is running does nothing', (() => {
  const s = travelCard({ log: `${Math.round(NT(14, 0) / 60000)}~a` });
  s._manualStart();
  return !s._calls;
})());

check('a logged session steps in fifteen minutes and cannot be logged into the future', (() => {
  const s = travelCard();
  s._openNurseryLog();
  const from0 = s._log.from;
  s._logStep('from', 15);
  const stepped = s._log.from - from0 === 15 * 60000;
  for (let i = 0; i < 20; i += 1) s._logStep('to', 15);
  const capped = s._log.to <= s._nowMs();
  s._sheet = null; s._log = null;
  return stepped && capped;
})());

check('a logged session is corrected and removed in its OWN store, not the edits store', (() => {
  const s = travelCard({ log: `${Math.round(NT(13, 0) / 60000)}~50` });
  const sess = s._nurserySessions(s._config.sections[0]);
  s._openNapEdit(sess[0].from);
  s._napEditStep('to', -5);
  s._napEditSave();
  const saved = s._calls[0];
  const s2 = travelCard({ log: `${Math.round(NT(13, 0) / 60000)}~50` });
  s2._openNapEdit(s2._nurserySessions(s2._config.sections[0])[0].from);
  s2._napEditDelete();
  const dropped = s2._calls[0];
  return saved[2].entity_id === 'input_text.babylog' && /~45$/.test(saved[2].value)
    && dropped[2].entity_id === 'input_text.babylog' && dropped[2].value === '';
})());

check('the correction sheet drops "Didn\'t sleep" on a logged session and says where it writes', (() => {
  const s = travelCard({ log: `${Math.round(NT(13, 0) / 60000)}~50` });
  s._openNapEdit(s._nurserySessions(s._config.sections[0])[0].from);
  const html = s._sheetHtml([]);
  s._sheet = null; s._napEdit = null;
  return !/ps-nenone/.test(html) && /no derivation underneath/.test(html)
    && /data-arm="napdel"/.test(html);
})());

check('a nanny-day toggle writes the day key and toggles it back off', (() => {
  const key = SH.helpers.dayKey(new Date(NT(15, 0)));
  const s = travelCard();
  s._awayToggle(key);
  const on = s._calls[0][2].value;
  const s2 = travelCard({ away: key.replace(/-/g, '') });
  s2._awayToggle(key);
  return on === key.replace(/-/g, '') && s2._calls[0][2].value === '';
})());

check('_bindNurseryLog is actually called, not merely defined',
  /this\._bindNurseryLog\(\);/.test(
    fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')));

/* The desk borrows _nurserySessions, which now merges the logs in — so the
   store readers have to come with it, exactly as the corrections readers did. */
check('the desk borrows the log and away readers alongside the derivation', (() => {
  const src = fs.readFileSync(new URL('../src/80-desk-core.js', import.meta.url), 'utf8');
  return /"_manualCfg", "_manualStore", "_manualEntries"/.test(src)
    && /"_awayStore", "_awayLabel", "_awayDays", "_isAwayDay"/.test(src);
})());

check('the desk marks a hand-logged night and refuses to print its wake-ups as zero', (() => {
  const dk = new (defined['purdy-desk-card'])();
  const s = travelCard({ now: NT(9, 0),
    log: `${Math.round(new Date(2026, 7, 6, 19, 30).getTime() / 60000)}~600` });
  dk.setConfig(s._config);
  dk._testNow = NT(9, 0);
  dk._hass = s._hass;
  dk._nursery = s._nursery;
  const html = dk._pnlNursery(dk._config.sections[0]);
  return /ps-edd hand/.test(html) && /not measured/.test(html)
    && /\.ps-edd\.hand \{/.test(defined['purdy-desk-card'].styles);
})());

check('the desk says nanny day rather than reporting missing naps', (() => {
  const key = SH.helpers.dayKey(new Date(NT(15, 0))).replace(/-/g, '');
  const s = travelCard({ away: key });
  const dk = new (defined['purdy-desk-card'])();
  dk.setConfig(s._config);
  dk._testNow = NT(15, 0);
  dk._hass = s._hass;
  dk._nursery = s._nursery;
  const html = dk._pnlNursery(dk._config.sections[0]);
  return /Nanny day/.test(html) && !/No naps yet today/.test(html);
})());


/* An MA player mirrors its source device: a Twitch stream came back as
   media_content_type "music", and only a missing title kept it off the screen. */
const isMusic = SH.helpers.isMusic;
check('a Music Assistant player is music', isMusic({ attributes: { app_id: 'music_assistant' } }));
check('a Twitch stream reporting content type music is not',
  !isMusic({ attributes: { app_id: 'twitch', media_content_type: 'music' } }));
check('a player with no app id is still judged on content type',
  isMusic({ attributes: { media_content_type: 'playlist' } }) &&
  !isMusic({ attributes: { media_content_type: 'tvshow' } }));

/* The Twitch fix was "any foreign app_id is not music", and it over-corrected:
   Spotify in the kitchen and a sleep-sounds app in the bedroom were BOTH
   playing and BOTH invisible — no now-playing section, no dock bar, no live
   dot. Hiding real music produces no error and no gap, so it went unnoticed. */
check('Spotify on a speaker is music',
  isMusic({ attributes: { app_id: 'spotify', media_content_type: 'music', media_title: 'As Long As You Love Me' } }));
check('a sleep-sounds app is music',
  isMusic({ attributes: { app_id: 'relaxing_sounds', media_content_type: 'music', media_title: 'Ocean sounds' } }));
check('a named video app is still rejected however it labels its content',
  !isMusic({ attributes: { app_id: 'netflix', media_content_type: 'music', media_title: 'Some Show' } }) &&
  !isMusic({ attributes: { app_id: 'tv.twitch.android.app', media_content_type: 'music', media_title: 'A Stream' } }));
check('a foreign app with no title raises nothing',
  !isMusic({ attributes: { app_id: 'spotify', media_content_type: 'music' } }));

/* An idle MA player keeps its title and artwork for hours. Reading the
   attribute without the state is how a silent house grows a now-playing row —
   the desk card was fixed for this and the shell's two copies were not. */
const liveMusic = SH.helpers.liveMusic;
const bluey = { media_content_type: 'music', media_title: 'Bluey Theme Tune', app_id: 'music_assistant' };
check('an idle player with a stale title is not live music',
  !liveMusic({ state: 'idle', attributes: bluey }));
check('a playing player is live music',
  !!liveMusic({ state: 'playing', attributes: bluey }));
check('a paused track is still the current one',
  !!liveMusic({ state: 'paused', attributes: bluey }));
check('an off player is not live music',
  !liveMusic({ state: 'off', attributes: bluey }) && !liveMusic(null));
check('the live-music rule is shared, not written out per surface',
  ['73-shell-music.js', '74-shell-alerts.js', '82-desk-stage.js', '85-desk-systems.js']
    .every((f) => /this\._liveMusic\(/.test(
      fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'))));
check('no surface calls the bare rule and skips the screen check',
  fs.readdirSync(new URL('../src/', import.meta.url)).filter((f) => /^[78]/.test(f))
    .every((f) => !/(^|[^\w.])psLiveMusic\(/.test(
      fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'))));

/* A paused Spotify session on the living-room Google TV outlived the room by a
   day: every cast reconnect re-announced it as paused with fresh timestamps.
   The screen it plays through is the witness. */
{
  const grannies = { media_content_type: 'music', media_title: 'Here Come the Grannies!', app_id: 'spotify' };
  const lr = { entity_id: 'media_player.lr_cast', state: 'paused', attributes: grannies };
  const screens = SH.helpers.screensOf({ sections: [{ players: [{ entity: 'media_player.lr_cast', screen: 'media_player.lr_tv' }] }] });
  check('screen: is collected from anywhere in the config',
    screens['media_player.lr_cast'] === 'media_player.lr_tv');
  const hassWith = (tv) => ({ states: { 'media_player.lr_tv': { state: tv } } });
  check('a paused room whose screen is off is not now playing',
    !liveMusic(lr, hassWith('off'), screens));
  check('a paused room whose screen is on still is',
    !!liveMusic(lr, hassWith('on'), screens));
  check('a PLAYING room is trusted whatever the screen says',
    !!liveMusic({ ...lr, state: 'playing' }, hassWith('off'), screens));
  check('an unreadable screen hides nothing — missing is not off',
    !!liveMusic(lr, hassWith('unavailable'), screens) && !!liveMusic(lr, { states: {} }, screens));
  check('a room with no screen: is untouched',
    !!liveMusic({ ...lr, entity_id: 'media_player.kitchen' }, hassWith('off'), screens));
}

/* ---- climate setpoint: optimistic, and steppable more than once ---- */
/* GTTC takes several seconds to acknowledge a setpoint. The stepper read the
   live attribute to compute the next value, so a second tap inside that window
   recomputed the SAME number — the goal could not be moved more than one step
   at a time however fast you pressed, and nothing moved on screen until the
   round trip finished. */
const climSrc = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
check('the stepper steps from what is on screen, not from the live attribute',
  /const base = this\._optGoal\(id, this\._climGoalReal\(st\)\)/.test(climSrc));
check('a burst of taps sends one service call, not one per tap',
  /clearTimeout\(this\._goalSend\)/.test(climSrc) && /this\._goalSend = setTimeout/.test(climSrc));
check('the climate section renders the optimistic goal',
  /_optGoal\(sec\.goal \|\| sec\.thermostat/.test(
    fs.readFileSync(new URL('../src/71-shell-sections.js', import.meta.url), 'utf8')));
check('the pending send is cleared on disconnect so it cannot fire detached',
  /clearTimeout\(this\._goalSend\);\s*\n\s*this\._goalSend = null;/.test(climSrc));

check('the optimistic goal stands, then yields to the real state', (() => {
  const sh = new SH();
  sh._goalOpt = { id: 'climate.g', value: 71, until: Date.now() + 10000 };
  const held = sh._optGoal('climate.g', 68);          // thermostat still behind
  const caught = sh._optGoal('climate.g', 71);        // real state agrees
  return held === 71 && caught === 71 && sh._goalOpt === null;
})());

check('an optimistic goal that never lands expires rather than lying', (() => {
  const sh = new SH();
  sh._goalOpt = { id: 'climate.g', value: 71, until: Date.now() - 1 };
  return sh._optGoal('climate.g', 68) === 68 && sh._goalOpt === null;
})());

check('an optimistic goal for one entity does not leak onto another', (() => {
  const sh = new SH();
  sh._goalOpt = { id: 'climate.g', value: 71, until: Date.now() + 10000 };
  return sh._optGoal('climate.other', 68) === 68;
})());

/* ============================ lights ============================
   The row is a lit room, not a progress bar — and the guard on Baby's night
   light has to cover the LEVEL as well as the switch. */
const LSEC = {
  type: 'lights', key: 'lights', title: 'Lights',
  moods: [{ name: 'Evening', set: { 'light.a': { brightness: 55, kelvin: 2700 } },
            off: ['light.b', 'light.night'] }],
  lights: [
    { entity: 'light.a', name: 'Living Room',
      members: ['light.a1', 'light.a2'], extras: ['switch.scent'] },
    { entity: 'light.b', name: 'Kitchen' },
    { entity: 'light.night', name: 'Night light',
      protect: { when: 'media_player.hatch', state: 'playing', ask: 'Baby is asleep' } },
    { entity: 'light.xmas', name: 'Christmas', hide_when_unavailable: 'sensor.xmas' },
  ],
};
function lsh(over) {
  const sh = new SH();
  sh.setConfig({ sections: [LSEC] });
  sh._hass = { states: Object.assign({
    'light.a': { state: 'on', attributes: { brightness: 158, color_temp_kelvin: 2900,
      min_color_temp_kelvin: 2202, max_color_temp_kelvin: 6535,
      supported_color_modes: ['color_temp'] } },
    'light.a1': { state: 'on', attributes: {} },
    'light.a2': { state: 'on', attributes: {} },
    'switch.scent': { state: 'off', attributes: {} },
    'light.b': { state: 'off', attributes: { supported_color_modes: ['brightness'] } },
    'light.night': { state: 'on', attributes: { brightness: 13, rgb_color: [255, 0, 0],
      supported_color_modes: ['rgb'] } },
    'light.xmas': { state: 'unavailable', attributes: {} },
    'media_player.hatch': { state: 'playing', attributes: {} },
  }, over || {}), callService() {} };
  return sh;
}
const lhtml = (over) => lsh(over)._secLights(LSEC);

check('the lights section renders its rows', (() => {
  const h = lhtml();
  return /data-light="light\.a"/.test(h) && /Living Room/.test(h) && /Kitchen/.test(h);
})());

/* The whole point of rejecting the tile card: no fill, no track, no 0%. */
check('no fill bar or track is drawn — the row is lit, not filled', (() => {
  const h = lhtml();
  return !/pl-fill|pl-track/.test(h) && /pl-glow/.test(h);
})());
check('an off light is dark, not zero percent', (() => {
  const h = lhtml();
  const row = h.slice(h.indexOf('data-light="light.b"'));
  return !/>0%</.test(row.slice(0, row.indexOf('</div></div>') + 12));
})());

/* Warmth is a reading. A fixture that reports none must not get an invented
   one, and must not get a dead slider either. */
check('the glow colour comes from the reported kelvin', (() => {
  const h = lhtml();
  const row = h.slice(h.indexOf('data-light="light.a"'));
  /* 2900K interpolates warm — red pinned, green well under blue-white */
  return /rgba\(255,17[0-9],9[0-9]/.test(row) || /rgba\(255,1[6-8][0-9],/.test(row);
})());
check('a brightness-only fixture gets no warmth track', (() => {
  const sh = lsh();
  sh._lightOpen = 'light.b';
  const h = sh._secLights(LSEC);
  const row = h.slice(h.indexOf('data-light="light.b"'));
  return !/data-lwarm="light\.b"/.test(row) && /no warmth to set/.test(row);
})());
check('a colour-temp fixture does get one, at its own range', (() => {
  const sh = lsh();
  sh._lightOpen = 'light.a';
  const h = sh._secLights(LSEC);
  return /data-lwarm="light\.a"/.test(h) && /data-lmin="2202"/.test(h)
    && /data-lmax="6535"/.test(h);
})());

/* The cluster replaced a sub-line. It must show one dot per member, and the
   sub-line must then say nothing. */
check('a two-lamp group draws two pips', (() => {
  const h = lhtml();
  const row = h.slice(h.indexOf('data-light="light.a"'));
  const face = row.slice(0, row.indexOf('pl-txt'));
  return (face.match(/pl-pip/g) || []).length === 2;
})());
check('a row with nothing to say draws no sub-line', (() => {
  const h = lhtml();
  const row = h.slice(h.indexOf('data-light="light.a"'), h.indexOf('data-light="light.b"'));
  return !/pl-t2/.test(row);
})());
check('an offline member is named, and its pip is dead', (() => {
  const h = lhtml({ 'light.a2': { state: 'unavailable', attributes: {} } });
  const row = h.slice(h.indexOf('data-light="light.a"'), h.indexOf('data-light="light.b"'));
  return /offline/.test(row) && /rgba\(255,255,255,\.06\)/.test(row);
})());
check('an extra switch that is on is worth saying', (() => {
  const h = lhtml({ 'switch.scent': { state: 'on', attributes: { friendly_name: 'Scentsy' } } });
  const row = h.slice(h.indexOf('data-light="light.a"'), h.indexOf('data-light="light.b"'));
  return /Scentsy on/.test(row);
})());

/* Christmas hid itself with a Bubble styles hack; this is the same contract
   one level down. */
check('hide_when_unavailable drops the row entirely', (() => {
  const h = lhtml();
  return !/data-light="light\.xmas"/.test(h);
})());
check('and brings it back when the sensor reports', (() => {
  const h = lhtml({ 'sensor.xmas': { state: '60', attributes: {} },
    'light.xmas': { state: 'off', attributes: {} } });
  return /data-light="light\.xmas"/.test(h);
})());

/* ---- the guard ---- */
check('the night light is marked guarded while the Hatch plays', (() => {
  const h = lhtml();
  return /data-light="light\.night" data-dim="\d" data-guard="1"/.test(h);
})());
check('and is NOT guarded once the Hatch stops', (() => {
  const h = lhtml({ 'media_player.hatch': { state: 'idle', attributes: {} } });
  return /data-light="light\.night" data-dim="\d" data-guard="0"/.test(h);
})());
check('the guard asks before turning it off', (() => {
  const sh = lsh();
  sh._lightAsk = { id: 'light.night', kind: 'toggle' };
  const h = sh._secLights(LSEC);
  return /Baby is asleep/.test(h) && /Turn it off/.test(h);
})());

/* The likelier accident is a thumb dragging it to 80% at 2am, not a tap. The
   guard has to cover the LEVEL, and the question has to carry the number. */
check('the guard also asks before CHANGING THE LEVEL', (() => {
  const sh = lsh();
  sh._lightAsk = { id: 'light.night', kind: 'level', value: 80 };
  const h = sh._secLights(LSEC);
  return /Set it to 80%\?/.test(h) && /Set 80%/.test(h);
})());
check('a guarded drag sends nothing until the question is answered', (() => {
  const sh = lsh();
  let calls = 0;
  sh._hass.callService = () => { calls += 1; };
  /* what the drag handler does on a guarded row: preview, then ask */
  sh._lightAsk = { id: 'light.night', kind: 'level', value: 80 };
  return calls === 0 && sh._optBri('light.night', 5) === 5;
})());
/* The lamp has to follow the finger. This debounced at 220ms and cleared the
   timer on every move, so it only fired once the drag STOPPED — the number
   moved and the room did not. */
check('a brightness change is sent immediately, not after the drag ends', (() => {
  const sh = lsh();
  let sent = null;
  sh._hass.callService = (d, s2, data) => { sent = [d, s2, data]; };
  sh._lightSetBri('light.a', 80);
  return sent && sent[0] === 'light' && sent[1] === 'turn_on'
    && sent[2].brightness === Math.round(80 / 100 * 255)
    && sh._optBri('light.a', 30) === 80;
})());
check('a burst is throttled, and the last value still lands', (() => {
  const sh = lsh();
  let calls = 0, last = null;
  sh._hass.callService = (d, s2, data) => { calls += 1; last = data.brightness; };
  [30, 40, 50, 60, 70].forEach((v) => sh._lightSetBri('light.a', v));
  /* leading edge fires once; the rest coalesce into one trailing send */
  return calls === 1 && last === Math.round(30 / 100 * 255)
    && sh._briSend['light.a'].value === 70 && !!sh._briSend['light.a'].timer;
})());
check('the drag paints in place and never calls _render', (() => {
  /* _render mid-gesture replaces the sheet and detaches the row under the
     finger, which is what made a drag do nothing until you lifted off. */
  const bind = src.slice(src.indexOf('_bindLights() {'), src.indexOf('_lightCfg(id) {'));
  let move = bind.slice(bind.indexOf('const onMove'), bind.indexOf('const finish'));
  /* Comments explain the rule and would otherwise match it — strip them, or
     the test passes on prose instead of on code. */
  move = move.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  return /_paintLight\(/.test(move) && !/_render\(\)/.test(move);
})());

/* Moods are target sets, and a guarded light is never in one — "all off" that
   kills the night light is the bug, not the feature. */
check('a mood never touches a guarded light', (() => {
  const sh = lsh();
  const hit = [];
  sh._hass.callService = (d, s2, data) => { hit.push(data.entity_id); };
  sh._lightApplyMood(LSEC, 0);
  return hit.indexOf('light.night') < 0 && hit.indexOf('light.a') >= 0
    && hit.indexOf('light.b') >= 0;
})());
check('a mood sends brightness as 0-255, not as a percentage', (() => {
  const sh = lsh();
  let data = null;
  sh._hass.callService = (d, s2, x) => { if (x.entity_id === 'light.a') data = x; };
  sh._lightApplyMood(LSEC, 0);
  return data && data.brightness === Math.round(55 / 100 * 255) && data.color_temp_kelvin === 2700;
})());

/* The chip counts what you can act on: guarded and unavailable lights are
   neither "on" nor part of the total. */
check('the header chip excludes the guarded light from the count', (() => {
  const h = lhtml();
  return /1 of 2 on/.test(h);
})());
check('a house with only the night light on says so', (() => {
  const h = lhtml({ 'light.a': { state: 'off', attributes: {} } });
  return /Night light only/.test(h);
})());

/* Optimistic brightness, on _optGoal's contract. */
check('an optimistic brightness stands, then yields to the real state', (() => {
  const sh = new SH();
  sh._briOpt = { 'light.a': { value: 80, until: Date.now() + 10000 } };
  return sh._optBri('light.a', 30) === 80 && sh._optBri('light.a', 80) === 80
    && sh._optBri('light.a', 30) === 30;
})());
check('an optimistic brightness that never lands expires', (() => {
  const sh = new SH();
  sh._briOpt = { 'light.a': { value: 80, until: Date.now() - 1 } };
  return sh._optBri('light.a', 30) === 30;
})());
check('a lamp on at the dimmest possible step still reads 1%, never 0%', (() => {
  /* on and off must not look the same — brightness 1/255 rounds to zero */
  const h = lhtml({ 'light.a': { state: 'on', attributes: { brightness: 1,
    supported_color_modes: ['brightness'] } } });
  const row = h.slice(h.indexOf('data-light="light.a"'));
  return /<div class="pl-kv">1%<\/div>/.test(row);
})());

/* Lights live in a SHEET, not in the column. A sheet slides over what is
   already there instead of pushing it down — the same reason the schedule and
   the music controls are sheets. */
/* Going sheet_only strands anything that lived ONLY in the column — the music
   presets had to be added back to the sheet in v1.25.1 for exactly this. The
   moods are the equivalent here, so the sheet must carry them. */
check('a sheet_only lights section still reaches its moods and rows', (() => {
  const sh = lsh();
  sh.setConfig({ sections: [Object.assign({}, LSEC, { sheet_only: true })] });
  sh._hass = lsh()._hass;
  sh._sheet = 'lights';
  const h = sh._sheetHtml([]);
  return /data-lmood="0"/.test(h) && /data-light="light\.a"/.test(h);
})());
check('the lights sheet renders the same rows as the section', (() => {
  const sh = lsh();
  sh._sheet = 'lights';
  const h = sh._sheetHtml([]);
  return /ps-sheet/.test(h) && /data-light="light\.a"/.test(h)
    && /data-light="light\.night"/.test(h) && /data-lmood="0"/.test(h);
})());
check('the sheet names itself once, not twice', (() => {
  const sh = lsh();
  sh._sheet = 'lights';
  const h = sh._sheetHtml([]);
  /* the sheet chrome carries the title; the body must not repeat a header */
  return (h.match(/>Lights</g) || []).length === 1 && !/ps-sh\b/.test(h);
})());
check('the sheet carries the same summary chip as the header', (() => {
  const sh = lsh();
  sh._sheet = 'lights';
  return /1 of 2 on/.test(sh._sheetHtml([]));
})());
check('the guard prompt works inside the sheet too', (() => {
  const sh = lsh();
  sh._sheet = 'lights';
  sh._lightAsk = { id: 'light.night', kind: 'level', value: 80 };
  const h = sh._sheetHtml([]);
  return /Baby is asleep/.test(h) && /Set it to 80%\?/.test(h);
})());
check('a lights sheet with every light hidden renders nothing at all', (() => {
  const sh = lsh();
  sh.setConfig({ sections: [{ type: 'lights', key: 'lights', title: 'Lights',
    lights: [{ entity: 'light.xmas', hide_when_unavailable: 'sensor.xmas' }] }] });
  sh._hass = lsh()._hass;
  sh._sheet = 'lights';
  return sh._sheetHtml([]) === '';
})());

/* The expanded panel must not animate its height. The shell patches, so every
   repaint replaces the node and a max-height transition restarts from zero —
   the chips slid under the thumb on every state change, and a tap that missed
   a lamp landed on the row behind it and toggled the whole group. */
check('the detail panel does not animate its height', (() => {
  const rule = /\.pl-more \{[^}]*\}/.exec(SH.styles);
  return !!rule && !/transition/.test(rule[0]) && !/max-height/.test(rule[0]);
})());
check('the detail panel is not height-capped', (() => {
  /* Basement has five members: the chips wrap past 150px and the warmth track
     was cut off entirely. */
  const open = /\.pl-row\.open \.pl-more \{[^}]*\}/.exec(SH.styles);
  return !!open && !/max-height/.test(open[0]);
})());
check('missing a chip cannot toggle the group behind it', (() => {
  const bind = src.slice(src.indexOf('_bindLights() {'), src.indexOf('_lightCfg(id) {'));
  const down = bind.slice(bind.indexOf('pointerdown'));
  return /\.pl-more/.test(down.slice(0, down.indexOf('hold = setTimeout')));
})());

/* The warmth track. Every one of these is a lesson the brightness drag had
   already learned and the warmth track never got. */
check('an optimistic kelvin stands, then yields to the real state', (() => {
  const sh = new SH();
  sh._kOpt = { 'light.a': { value: 4000, until: Date.now() + 10000 } };
  return sh._optK('light.a', 2700) === 4000
    && sh._optK('light.a', 4030) === 4030   /* a mired step, not a disagreement */
    && sh._optK('light.a', 2700) === 2700;
})());
check('an optimistic kelvin that never lands expires', (() => {
  const sh = new SH();
  sh._kOpt = { 'light.a': { value: 4000, until: Date.now() - 1 } };
  return sh._optK('light.a', 2700) === 2700;
})());

/* The send is a THROTTLE. It used to fire a service call on every single
   pointermove — dozens a second at one bulb. */
check('a burst of warmth moves sends once, immediately', (() => {
  const sh = new SH(); let n = 0;
  sh._hass = { callService: () => { n++; } };
  for (let k = 2700; k < 3000; k += 10) sh._lightSetKelvin('light.a', k);
  return n === 1;
})());
check('the last warmth value is queued to land, not dropped', (() => {
  const sh = new SH();
  sh._hass = { callService: () => {} };
  sh._lightSetKelvin('light.a', 2700);
  sh._lightSetKelvin('light.a', 3300);
  sh._lightSetKelvin('light.a', 4100);
  const s = sh._kSend['light.a'];
  if (s.timer) clearTimeout(s.timer);
  return !!s.timer && s.value === 4100;   /* trailing edge carries the newest */
})());
check('the warmth drag moves the number before HA echoes anything', (() => {
  /* The optimistic value is written synchronously, so the knob and the row
     hue can be painted from it during the gesture rather than after. */
  const sh = new SH();
  sh._hass = { callService: () => {} };
  sh._lightSetKelvin('light.a', 5000);
  return sh._optK('light.a', 2700) === 5000;
})());

/* _dragging gates _render(). A warmth gesture that ended any way other than a
   clean pointerup left it stuck true and the card stopped repainting for
   good: the brightness read frozen and taps looked dead. */
const warmBind = (() => {
  const bind = src.slice(src.indexOf('_bindLights() {'), src.indexOf('_lightCfg(id) {'));
  return bind.slice(bind.indexOf('"[data-lwarm]"'));
})();
/* Matching "pointercancel" alone is not enough — the cleanup that REMOVES the
   listener names it too, so deleting the registration left the test green.
   The registration itself is what has to be asserted. */
check('a cancelled warmth drag cannot strand _dragging',
  /pointercancel/.test(warmBind)
  && /addEventListener\(ev, cancel\)/.test(warmBind)
  && /const cancel = \(\) => \{ stop\(\);/.test(warmBind));
check('a warmth drag paints in place rather than through _render',
  /_paintWarm\(/.test(warmBind));
check('the warmth knob and the renderer read the same geometry', (() => {
  const more = src.slice(src.indexOf('_lightMore(l) {'), src.indexOf('_lightMoodHtml'));
  const paint = src.slice(src.indexOf('_paintWarm(el, id, k) {'), src.indexOf('_lightMore(l) {'));
  return /plWarmPct\(/.test(more) && /plWarmPct\(/.test(paint);
})());

/* The stylesheet is one template literal, so a backtick anywhere inside it —
   including in a comment quoting a CSS property — silently terminates the
   string and takes the whole bundle with it. It happened while fixing the
   above. */
check('the shell stylesheet contains no stray backtick', (() => {
  const f = fs.readFileSync(new URL('../src/79-shell-styles.js', import.meta.url), 'utf8');
  return (f.match(/`/g) || []).length === 2;
})());

/* The two dedicated stylesheet files were guarded by name; the trap is not
   confined to them. It bit again in the remote card, whose stylesheet is an
   inline style block inside its render template — raw template text, so a
   backtick in a CSS comment there ends the string and the bundle fails to parse
   hundreds of lines away.
   The distinction that matters, and which cost a wrong diagnosis on the way
   here: a comment in EXPRESSION position is safe. Comments in the
   comment-hole idiom sit inside ${ }, which is code, so backticks in them are
   inside a comment and harmless — 71-shell-sections has had one for months.
   Only comments in raw template text are dangerous, and every stylesheet this
   bundle writes inline is raw template text. */
check('no CSS comment in an inline stylesheet quotes code in backticks', (() => {
  const dir = new URL('../src/', import.meta.url);
  const bad = [];
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const text = fs.readFileSync(new URL(name, dir), 'utf8');
    for (const block of text.matchAll(/<style>[\s\S]*?<\/style>/g)) {
      for (const m of block[0].matchAll(/\/\*[\s\S]*?\*\//g)) {
        if (!m[0].includes('`')) continue;
        bad.push(`${name}:${text.slice(0, block.index + m.index).split('\n').length}`);
      }
    }
  }
  if (bad.length) console.log('    backtick in an inline CSS comment: ' + bad.join(', '));
  return bad.length === 0;
})());

/* The v1.31.1 lesson: a new section type must be in BOTH places or setConfig
   throws and Lovelace replaces the entire card. */
check('setConfig accepts a lights section', (() => {
  try { new SH().setConfig({ sections: [LSEC] }); return true; } catch (e) { return false; }
})());
check('_bindLights is actually called, not merely defined',
  /this\._bindLights\(\);/.test(src) && /_bindLights\(\) \{/.test(src));
check('the lights row never reaches for pointer capture',
  !/pl-row[\s\S]{0,4000}setPointerCapture/.test(src));

/* ------------------------------------------------------- systems mode -- */
/* The mode swaps the column AND the dock, so the assertions that matter are
   about what happens to the four patched slots — and about the lists being
   DISCOVERED, since the hand-typed version had three container ids that did
   not exist and rendered as dead toggles for weeks. */
const SRV = {
  name: 'HomeNAS', prefix: 'homenas', url: 'http://nas/Dashboard',
  status: 'sensor.homenas_system_status',
  uptime: 'sensor.homenas_uptime_text',
  version: 'sensor.homenas_unraid_version',
  registration: 'sensor.homenas_registration_state',
  registration_type: 'sensor.homenas_registration_type',
  plugins: 'sensor.homenas_installed_plugins',
  plugin_updates: 'sensor.homenas_plugins_with_updates',
  update_available: 'binary_sensor.homenas_update_available',
  update_url: 'http://nas/Tools/Update', plugins_url: 'http://nas/Plugins',
  faults: [{ entity: 'sensor.homenas_disk_disk1_usage', above: 90, label: 'Disk 1', detail: 'low on space', severity: 'critical' }],
  meters: [{ label: 'Array', entity: 'sensor.homenas_array_usage' }],
  stats: [{ label: 'CPU', entity: 'sensor.homenas_cpu_usage', unit: '%' }],
  parity: { problem: 'binary_sensor.homenas_parity_valid', last_check: 'sensor.homenas_last_parity_check',
    next_check: 'sensor.homenas_next_parity_check', progress: 'sensor.homenas_parity_check_progress',
    running: 'binary_sensor.homenas_parity_check_running', start: 'button.homenas_start_parity_check' },
  power: [{ name: 'Reboot', entity: 'button.homenas_reboot_system' }],
  docker: { cpu: 'sensor.homenas_docker_cpu_usage', memory: 'sensor.homenas_docker_memory_usage',
    vdisk: 'sensor.homenas_docker_vdisk_usage', conflicts: 'sensor.homenas_docker_port_conflicts',
    running: 'sensor.homenas_containers_running',
    containers_prefix: 'switch.homenas_container_', vms: ['switch.homenas_vm_home_assistant'],
    restart_prefix: 'button.homenas_restart_',
    names: { binhex_jellyfin: { name: 'Jellyfin', icon: 'mdi:movie-play' } } },
  storage: { array: 'sensor.homenas_array_usage', text: 'sensor.homenas_storage_text',
    disks_prefix: 'sensor.homenas_disk_', shares_prefix: 'sensor.homenas_share_',
    pools: [{ label: 'flash', entity: 'sensor.homenas_flash_usage' }] },
  perf: { cpu: 'sensor.homenas_cpu_usage', ram: 'sensor.homenas_ram_usage',
    gpu_util: 'sensor.homenas_gpu_utilization', gpu_temp: 'sensor.homenas_gpu_temperature',
    board_temp: 'sensor.homenas_motherboard_temperature', governor: 'sensor.homenas_cpu_governor',
    fans: ['number.homenas_fan_1', 'number.homenas_fan_2'],
    network: [{ name: 'br0', rx: 'sensor.homenas_network_br0_rx', tx: 'sensor.homenas_network_br0_tx' }],
    power: { watts: 'sensor.homenas_power', voltage: 'sensor.homenas_voltage',
      daily: 'sensor.homenas_energy_daily', monthly: 'sensor.homenas_energy_monthly' } },
  notifications: { total: 'sensor.homenas_notifications', alert: 'sensor.homenas_notifications_unread_alert',
    warning: 'sensor.homenas_notifications_unread_warning', info: 'sensor.homenas_notifications_unread_info',
    archive: 'button.homenas_archive_all_notifications' },
};
const num = (v, attrs) => ({ state: String(v), attributes: attrs || {} });
const sysHass = { states: {
  'sensor.homenas_system_status': num('online'),
  'sensor.homenas_uptime_text': num('13d 1h'),
  'sensor.homenas_unraid_version': num('7.2.3'),
  'sensor.homenas_registration_state': num('expired'),
  'sensor.homenas_registration_type': num('plus'),
  'sensor.homenas_installed_plugins': num(15),
  'sensor.homenas_plugins_with_updates': num(0),
  'sensor.homenas_array_usage': num(85.8, { total_capacity: '16.4 TB', free_space: '2.3 TB',
    num_data_disks: 3, num_parity_disks: 1, array_state: 'STARTED' }),
  'sensor.homenas_storage_text': num('15.44 TB / 18 TB'),
  'sensor.homenas_cpu_usage': num(10.8, { cpu_model: 'AMD Ryzen 7 5800X 8-Core Processor',
    cpu_threads: 16, cpu_frequency: '4575 MHz' }),
  'sensor.homenas_cpu_governor': num('powersave'),
  'sensor.homenas_ram_usage': num(15.9, { ram_used: '10.0 GB', ram_total: '62.7 GB', ram_cached: '51.2 GB' }),
  'sensor.homenas_gpu_utilization': num(0), 'sensor.homenas_gpu_temperature': num(32, { unit_of_measurement: '°C' }),
  'sensor.homenas_motherboard_temperature': num(34, { unit_of_measurement: '°C' }),
  'number.homenas_fan_1': num(71, { rpm: 0, pwm_value: 183, mode: 'automatic' }),
  'number.homenas_fan_2': num(44, { rpm: 997, pwm_value: 113, mode: 'automatic' }),
  'sensor.homenas_network_br0_rx': num(104.5, { unit_of_measurement: 'kbit/s' }),
  'sensor.homenas_network_br0_tx': num(100.7, { unit_of_measurement: 'kbit/s' }),
  'sensor.homenas_power': num(145.7), 'sensor.homenas_voltage': num(118.5),
  'sensor.homenas_energy_daily': num(1.162), 'sensor.homenas_energy_monthly': num(23.56),
  'binary_sensor.homenas_parity_valid': num('off', { device_class: 'problem' }),
  'binary_sensor.homenas_parity_check_running': num('off'),
  'binary_sensor.homenas_update_available': num('off', { device_class: 'update' }),
  'button.homenas_restart_pihole': num('unknown'),
  'sensor.homenas_parity_check_progress': num(0),
  'sensor.homenas_last_parity_check': num('2026-03-01T15:17:52+00:00'),
  'sensor.homenas_next_parity_check': num('2026-09-01T05:30:00+00:00'),
  'sensor.homenas_docker_cpu_usage': num(3.7), 'sensor.homenas_docker_memory_usage': num(5782.5),
  'sensor.homenas_docker_vdisk_usage': num(24.7), 'sensor.homenas_docker_port_conflicts': num(0),
  'sensor.homenas_containers_running': num('4 of 11'),
  'switch.homenas_container_binhex_jellyfin': num('on', { friendly_name: 'HomeNAS Container binhex-jellyfin',
    container_image: 'binhex/arch-jellyfin', container_ports: [{ public_port: 8096 }],
    dashboard_url: 'http://nas:8096/web/' }),
  'switch.homenas_container_pihole': num('on', { friendly_name: 'HomeNAS Container pihole' }),
  'switch.homenas_container_ollama': num('off', { friendly_name: 'HomeNAS Container ollama' }),
  'switch.homenas_vm_home_assistant': num('on', { friendly_name: 'HomeNAS VM Home Assistant' }),
  'sensor.homenas_disk_disk1_health': num('PASSED', { temperature: '37.0 °C' }),
  'sensor.homenas_disk_disk1_usage': num(92.8, { used_size: '6.7 TB', total_size: '7.3 TB', role: 'data' }),
  'sensor.homenas_disk_disk2_health': num('PASSED', { temperature: '31.0 °C' }),
  'sensor.homenas_disk_disk2_usage': num(50.0, { role: 'data' }),
  'sensor.homenas_disk_disk2_temperature': num(31, { unit_of_measurement: '°C' }),
  'sensor.homenas_disk_parity_health': num('PASSED', { temperature: '38.0 °C' }),
  'sensor.homenas_disk_parity2_health': num('DISK_NP_DSBL'),
  'sensor.homenas_flash_usage': num(1.7),
  'sensor.homenas_share_appdata_usage': num(84.1, { share_name: 'appdata' }),
  'sensor.homenas_share_isos_usage': num(12.0, { share_name: 'isos' }),
  'sensor.homenas_notifications': num(51, { unread_count: 51, recent_notifications: [
    { subject: 'Disk 1 is low on space (93%)', importance: 'alert' },
    { subject: 'Version update 2026.08.07', importance: 'normal' },
  ] }),
  'sensor.homenas_notifications_unread_alert': num(1),
  'sensor.homenas_notifications_unread_warning': num(3),
  'sensor.homenas_notifications_unread_info': num(47),
} };

const sy = new SH();
sy.setConfig({
  server: SRV,
  dock: [{ icon: 'mdi:home-variant', name: 'Home', link: '/lovelace/phone2' },
    { icon: 'mdi:server', name: 'Systems', mode: 'systems' }],
  sections: [{ type: 'quick', key: 'q', tiles: [] }],
});
sy._hass = sysHass;

check('a server block does not require a systems section', sy._sysCfg() !== null);
check('every configured page gets a dock slot',
  sy._sysPages().map((p) => p.key).join(',') === 'overview,docker,storage,perf,alerts');
check('a page with no config gets no slot', (() => {
  const p = new SH();
  p.setConfig({ server: { name: 'x', status: 'sensor.s' }, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  return p._sysPages().map((x) => x.key).join(',') === 'overview';
})());

/* Discovery is the whole argument for the rewrite: the typed list named three
   containers that did not exist. A discovered list cannot. */
const cts = sy._syContainers();
check('containers are discovered from hass, not from config', cts.length === 3);
check('discovery cannot invent a container that is not there',
  !cts.some((c) => /lancache/.test(c.id)));
check('a discovered container takes its name from the friendly name',
  (cts.find((c) => c.key === 'pihole') || {}).name === 'pihole');
check('a config override renames a container',
  (cts.find((c) => c.key === 'binhex_jellyfin') || {}).name === 'Jellyfin');
check('the link comes off the switch, not out of config',
  (cts.find((c) => c.key === 'binhex_jellyfin') || {}).url === 'http://nas:8096/web/');
check('the port comes off the switch too',
  (cts.find((c) => c.key === 'binhex_jellyfin') || {}).port === ':8096');

/* A slot with no disk in it must read as absent. A 0% bar is a claim about a
   healthy empty drive, and there is no drive — the sock's zero-vs-missing
   lesson, in a new place. */
const dsk = sy._syDisks();
check('disks are discovered by health, so an empty slot is still seen', dsk.length === 4);
check('an empty parity slot is drawn as absent, not as zero',
  (dsk.find((d) => d.key === 'parity2') || {}).present === false);
/* Three states, not two. A parity disk is installed and publishes no usage
   sensor at all — folding "no usage" into "no disk" made a working parity
   drive read as an empty slot. */
check('a healthy parity disk with no usage sensor is present, not absent',
  (dsk.find((d) => d.key === 'parity') || {}).present === true &&
  (dsk.find((d) => d.key === 'parity') || {}).hasUsage === false);
check('a parity disk with no usage draws its health, not an invented bar', (() => {
  const out = sy._syStorage(SRV);
  return /no usage reported/.test(out) && /PASSED/.test(out);
})());
check('the pools are not swept into the array disk list', (() => {
  const p2 = new SH();
  p2.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p2._hass = { states: { ...sysHass.states,
    'sensor.homenas_disk_cache_health': num('PASSED'),
    'sensor.homenas_disk_cache_usage': num(24.7, { role: 'cache' }) } };
  const out = p2._syStorage(SRV);
  const arr = out.slice(out.indexOf('Array disks'), out.indexOf('Pools'));
  return !/cache/.test(arr);
})());
check('a real disk is present', (dsk.find((d) => d.key === 'disk1') || {}).present === true);
/* Every disk publishes its temperature as an attribute on its health sensor;
   only one also has a dedicated entity, which HA has converted to °F. Reading
   only the entity gave one disk a temperature and the rest none. */
check('a disk temperature comes from the dedicated entity where there is one',
  (dsk.find((d) => d.key === 'disk2') || {}).temp === 31);
check('a disk with no temperature entity still has its health attribute',
  ((dsk.find((d) => d.key === 'disk1') || {}).tempAttr || {}).v === 37);
check('the temperature column is one unit, not a mix', (() => {
  const p2 = new SH();
  p2.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  /* disk2's entity is °F; every other disk only has a °C attribute. Rendering
     both raw would put 88°F next to 37°C in the same column. */
  p2._hass = { states: { ...sysHass.states,
    'sensor.homenas_disk_disk2_temperature': num(87.8, { unit_of_measurement: '°F' }),
    'sensor.homenas_disk_disk1_health': num('PASSED', { temperature: '37.0 °C' }) } };
  const out = p2._syStorage(SRV);
  return /99°F/.test(out) && !/37°C/.test(out);   // 37°C === 98.6°F
})());

check('shares are discovered and sorted by fullness',
  sy._syShares().map((s) => s.v).join(',') === '84.1,12');
/* The entity id is slugified ("appdatabackups"); the real name is in an
   attribute, and it is the only place the capitals and hyphens survive. */
check('a share shows its real name, not its slug', (() => {
  const p2 = new SH();
  p2.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p2._hass = { states: { ...sysHass.states,
    'sensor.homenas_share_appdatabackups_usage': num(84.1, { share_name: 'AppDataBackups' }) } };
  return p2._syShares().some((x) => x.name === 'AppDataBackups');
})());

/* Discovery sorts by entity id, which is neither the name shown nor anything
   the eye can use — `binhex_jellyfin` sorted between `avidemux` and `crafty_4`
   put Jellyfin third in a list headed "Agent Zero, Avidemux". */
check('containers list running first, then by displayed name', (() => {
  const rows = sy._syDocker(SRV);
  const order = [...rows.matchAll(/class="ps-trunc">([^<]+)</g)].map((m) => m[1]);
  return order[0] === 'Jellyfin' && order[1] === 'pihole' && order[2] === 'ollama';
})());

/* "84.1%" of what? Nearly every one of these sensors carries the answer. */
check('a meter derives its sub-line from the size attributes',
  /6\.7 TB of 7\.3 TB/.test(sy._syStorage(SRV)));
check('a notification subject drops the constant Notice [HOST] prefix', (() => {
  const p2 = new SH();
  p2.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p2._hass = { states: { ...sysHass.states,
    'sensor.homenas_notifications': num(51, { recent_notifications: [
      { subject: 'Notice [HOMENAS] - Version update 2026.08.07', importance: 'normal' }] }) } };
  const out = p2._syAlerts(SRV);
  return /Version update 2026\.08\.07/.test(out) && !/\[HOMENAS\]/.test(out);
})());

/* The watched set cannot be complete until hass exists, because the lists are
   discovered from it — without the expansion a container toggle would not
   repaint until the 30s clock came round. */
check('discovered ids are not watched before hass', !sy._watched.includes('switch.homenas_container_pihole'));
sy._expandWatched();
check('expanding the watched set picks up discovered containers',
  sy._watched.includes('switch.homenas_container_pihole'));
check('expanding picks up discovered disks',
  sy._watched.includes('sensor.homenas_disk_disk1_health'));
check('expanding picks up the configured singles',
  sy._watched.includes('sensor.homenas_power') && sy._watched.includes('sensor.homenas_uptime_text'));
check('expanding invalidates the signature so the next hass is not skipped', sy._last === null);
check('_expandWatched runs on first hass', /_expandWatched\(\);/.test(src) &&
  /_start\(\) \{[\s\S]{0,400}_expandWatched/.test(src));

/* Rendering: the pages are strings, so they can be asserted directly. */
const ov = sy._syOverview(SRV);
/* An alert a human action clears is fine; one no action clears is noise. A
   Plus key reads `expired` forever — the update window lapsed, not the licence
   — so this drew a permanent amber dot for a condition with nothing to do
   about it. It is now a plain fact, and the warn row is opt-in. */
check('an expired Plus key is stated as a fact, not raised as a fault', (() => {
  return /Licence/.test(ov) && /plus/.test(ov)
    && !/ps-syreg/.test(ov) && !/Registration/.test(ov);
})());
check('registration_alert puts the warn row back for an install that wants it', (() => {
  const loud = sy._syOverview({ ...SRV, registration_alert: true });
  return /ps-syreg/.test(loud) && /Registration/.test(loud) && /expired/.test(loud)
    /* And then it is NOT also stated as a plain fact — once, not twice. */
    && !/Licence/.test(loud);
})());
check('overview raises the disk-1 fault from an above rule', /Disk 1/.test(ov) && /low on space/.test(ov));
check('overview reads parity_valid as a PROBLEM sensor, so off is valid',
  /Valid<\/span>/.test(sy._syParity(SRV)));
check('parity off-by-polarity would show invalid', (() => {
  const flipped = { ...sysHass, states: { ...sysHass.states,
    'binary_sensor.homenas_parity_valid': num('on', { device_class: 'problem' }) } };
  const p = new SH(); p.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p._hass = flipped;
  return /Invalid<\/span>/.test(p._syParity(SRV));
})());
check('parity dates are short, not ISO',
  /Mar/.test(sy._syParity(SRV)) && !/2026-03-01T/.test(sy._syParity(SRV)));
check('reboot is behind the two-tap arm, not a bare button',
  /data-arm="sy:button\.homenas_reboot_system"/.test(sy._syPower(SRV)));
check('the arm handler routes systems keys', /k\.indexOf\("sy:"\) === 0/.test(src));

const dk = sy._syDocker(SRV);
check('docker page lists every discovered container', /Jellyfin/.test(dk) && /ollama/.test(dk));
check('docker memory is shown in GB, not five digits of MB', /5\.6<small>GB/.test(dk));
/* A sensor that is not reporting and a sensor reporting zero are different
   facts. `pcNum(...) ?? 0` is the shape that hides it, and it had crept into
   seven figures on these pages. */
check('a docker stat with no reading shows a dash, not 0.0%', (() => {
  const gone = { states: { ...sysHass.states } };
  delete gone.states['sensor.homenas_docker_cpu_usage'];
  const p = new SH(); p.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p._hass = gone;
  const out = p._syDocker(SRV);
  return /—/.test(out) && !/0\.0<small>%<\/small><\/span>[\s\S]{0,80}Memory/.test(out);
})());
check('a notification count with no sensor shows a dash, not 0', (() => {
  const gone = { states: { ...sysHass.states } };
  delete gone.states['sensor.homenas_notifications_unread_warning'];
  const p = new SH(); p.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p._hass = gone;
  return /Warning —/.test(p._syAlerts(SRV));
})());
check('no figure on the systems pages defaults a missing reading to zero', (() => {
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  return !/\?\? 0\)/.test(sysSrc);
})());
check('a stopped container is dimmed rather than hidden', /ps-sw off/.test(dk));
check('docker counts come from the discovered list', /All 3/.test(dk) && /Running 2/.test(dk));
sy._syfilter = 'running';
check('the running filter drops the stopped ones', !/ollama/.test(sy._syDocker(SRV)));
sy._syfilter = 'all';
sy._syq = 'zzz';
check('a search with no hits says so rather than showing nothing', /Nothing matches/.test(sy._syDocker(SRV)));
sy._syq = '';

/* An optimistic knob, on _optGoal's contract: a container takes seconds to
   start and a toggle that sits still for three of them reads as a missed tap. */
sy._swOpt = { 'switch.homenas_container_ollama': { value: 'on', until: Date.now() + 12000 } };
check('an optimistic switch reads as its pending value',
  (sy._syContainers().find((c) => c.key === 'ollama') || {}).on === true);
sy._swOpt = { 'switch.homenas_container_ollama': { value: 'on', until: Date.now() - 1 } };
check('an optimistic switch that never landed expires back to the truth',
  (sy._syContainers().find((c) => c.key === 'ollama') || {}).on === false);
sy._swOpt = {};

const stg = sy._syStorage(SRV);
check('storage leads with the array total', /15\.44 TB/.test(stg) && /2\.3 TB free/.test(stg));
check('storage draws the absent parity slot as not installed', /not installed/.test(stg));
check('storage shows only the fullest shares until expanded',
  /appdata/.test(stg) && /Shares/.test(stg));

const pf = sy._syPerf(SRV);
check('perf names the CPU without the marketing suffix',
  /Ryzen 7 5800X<\/b>/.test(pf) && !/8-Core Processor/.test(pf));
check('perf reports threads and governor', /16 threads/.test(pf) && /powersave/.test(pf));
check('perf shows no per-core bars, because there is no per-core data',
  !/core-?\d/i.test(pf));
/* These entities are the PWM DUTY the controller commands, not a measured
   speed, and only a header with a tach wire reports rpm. A channel driven at
   71% reading 0 rpm is not a stopped fan — printing "0 RPM" is the same lie as
   drawing a missing reading as zero. Five of six on the real box. */
check('a fan with a tachometer shows its rpm', /<b>997<\/b>/.test(pf));
check('a driven fan with no tachometer says so rather than claiming 0 rpm',
  /no tach/.test(pf) && !/\b0 ?rpm/i.test(pf));
check('the fan header says how many channels actually report',
  /1 of 2 reporting rpm/.test(pf));

/* There is no update ACTION in this integration — no update.* entity, no
   service — so a button would be one that cannot update anything. The row
   links to the page that can. */
check('nothing pretends to perform an update', (() => {
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  return !/update['\"]?\s*\)|\bupdate_service|install_update/.test(sysSrc);
})());
check('an available OS update turns the version row into a link', (() => {
  const p2 = new SH();
  p2.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p2._hass = { states: { ...sysHass.states,
    'binary_sensor.homenas_update_available': num('on', { device_class: 'update' }) } };
  const out = p2._syOverview(SRV);
  return /data-syurl="http:\/\/nas\/Tools\/Update"/.test(out) && /update ↗/.test(out);
})());
check('no update available leaves the version row a plain more-info row',
  /data-info="sensor\.homenas_unraid_version"/.test(sy._syOverview(SRV)));
check('a running container offers its restart button',
  /data-sybtn="button\.homenas_restart_pihole"/.test(sy._syDocker(SRV)));
check('a stopped container does not offer restart', (() => {
  const p2 = new SH();
  p2.setConfig({ server: SRV, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  p2._hass = { states: { ...sysHass.states,
    'switch.homenas_container_pihole': num('off', { friendly_name: 'HomeNAS Container pihole' }) } };
  return !/data-sybtn="button\.homenas_restart_pihole"/.test(p2._syDocker(SRV));
})());
check('a container with no restart button published gets none',
  !/data-sybtn="button\.homenas_restart_binhex_jellyfin"/.test(sy._syDocker(SRV)));
check('perf prints the network unit once rather than per row', (pf.match(/kbit\/s/g) || []).length === 1);
check('perf converts monthly energy without inventing a cost',
  /23\.6 kWh/.test(pf) && !/\$/.test(pf));

const al = sy._syAlerts(SRV);
check('alerts splits by importance', /Alert 1/.test(al) && /Warning 3/.test(al) && /Info 47/.test(al));
check('alerts says the list is a sample, not the whole of 51',
  /most recent of 51/.test(al));
sy._synf = 'alert';
check('the importance filter narrows the list',
  /Disk 1 is low/.test(sy._syAlerts(SRV)) && !/Version update/.test(sy._syAlerts(SRV)));
sy._synf = 'all';

/* The mode swaps both the column and the dock. Home is not a peer tab: it
   exits, so it carries its own class rather than an `on` state. */
const savedDocSys = globalThis.document;
globalThis.document = { createElement: () => new MiniNode() };
const slots = {};
const mkSysSlot = (id) => (slots[id] = slots[id] || new MiniNode());
const syr = new SH();
syr.setConfig({
  server: SRV,
  dock: [{ icon: 'mdi:home-variant', name: 'Home', link: '/x' }, { icon: 'mdi:server', name: 'Systems', mode: 'systems' }],
  sections: [{ type: 'quick', key: 'q', tiles: [] }],
});
syr._hass = sysHass;
syr.shadowRoot = {
  /* Only the four real slots exist; anything else must answer null, or _one
     would hand a handler to a node that cannot take one. */
  getElementById: (id) => (["ps-stat", "ps-col", "ps-sheetslot", "ps-dockwrap"].includes(id) ? mkSysSlot(id) : null),
  querySelector: () => null,
  querySelectorAll: () => [],
};
syr._mounted = true;
syr._mode = 'systems';
syr._render();
check('systems mode replaces the greeting with the page name',
  /HomeNAS/.test(slots['ps-stat']._html) && /Overview/.test(slots['ps-stat']._html));
check('systems mode swaps the dock', /data-sysdock="docker"/.test(slots['ps-dockwrap']._html));
check('the systems dock leads with Home', /data-sysdock="__home"/.test(slots['ps-dockwrap']._html));
check('Home is not drawn as a sixth tab',
  /ps-db home/.test(slots['ps-dockwrap']._html) &&
  !/ps-db on[^>]*data-sysdock="__home"/.test(slots['ps-dockwrap']._html));
/* The now-playing bar belongs to the house, not to a dock — walking into the
   server pages must not take the pause button away from you. */
check('the now-playing bar survives the mode switch', (() => {
  const withMusic = { states: { ...sysHass.states,
    'media_player.a': num('playing', { app_id: 'music_assistant', media_title: 'Dance Mode' }) } };
  const m = new SH();
  m.setConfig({ server: SRV, now_playing: { players: [{ entity: 'media_player.a', name: 'Kitchen' }] },
    dock: [], sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  m._hass = withMusic;
  return /ps-mini/.test(m._miniHtml()) && /Dance Mode/.test(m._miniHtml());
})());
check('both render paths use the one now-playing bar', (() => {
  const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  return /_miniHtml\(\)\}<div class="ps-dock">/.test(core) && /_miniHtml\(\)\}<div class="ps-dock">/.test(sysSrc)
    /* The shell draws it once; the redesign (88p) replaces it whole, in its own file. */
    && (core.match(/id="ps-mini"/g) || []).length === 1 && (sysSrc.match(/id="ps-mini"/g) || []).length === 0;
})());
const colKids = mkSysSlot('ps-col').kids;
check('the page mounts as one keyed node', colKids.length === 1 && colKids[0].dataset.sect === 'sys-overview');
check('a page is not styled as a section', colKids[0].className === 'ps-sypage');
syr._page = 'docker';
syr._render();
check('switching page swaps the node',
  mkSysSlot('ps-col').kids.length === 1 && mkSysSlot('ps-col').kids[0].dataset.sect === 'sys-docker');
syr._mode = null;
syr._render();
check('leaving the mode restores the house dock', /data-dock="1"/.test(slots['ps-dockwrap']._html));
check('leaving the mode restores the greeting', !/HomeNAS/.test(slots['ps-stat']._html));
globalThis.document = savedDocSys;

/* The v1.31.1 lesson again, one level up: a renderer that is never dispatched
   to, or a dock verb the handler does not know, is a control that does
   nothing. Both halves have to exist. */
/* Not just "the call exists somewhere": the systems file calls it too, so a
   single global match passed happily with the core call deleted. Each render
   path is asserted in its own file — which is what the _bindScrub lesson
   actually was. */
check('_bindSystems is defined', /_bindSystems\(\) \{/.test(src));
check('the house render path binds systems', (() => {
  const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
  return /this\._bindSystems\(\);/.test(core);
})());
check('the systems render path binds systems', (() => {
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  return /_renderSystems\([\s\S]*?this\._bindSystems\(\);/.test(sysSrc);
})());
check('the dock handler knows the mode verb', /if \(d\.mode\) \{/.test(src));
/* The landing page's HomeNAS row is the other way in. It must NOT also keep
   its chevron: a stub of the five pages beside the real thing is two answers
   to one question. */
check('a device row can open the mode instead of expanding', (() => {
  const p = new SH();
  p.setConfig({ server: SRV, sections: [{ type: 'systems', key: 'sys', devices: [
    { name: 'HomeNAS', key: 'nas', icon: 'mdi:server', mode: 'systems', chip: 'sensor.homenas_containers_running' },
    { name: 'Jeeves', key: 'floor', icon: 'mdi:robot-vacuum' },
  ] }] });
  p._hass = sysHass;
  const out = p._devicesHtml(p._config.sections[0]);
  return /data-mode="systems"/.test(out);
})());
check('a mode row drops the expand, and its neighbours keep theirs', (() => {
  const p = new SH();
  p.setConfig({ server: SRV, sections: [{ type: 'systems', key: 'sys', devices: [
    { name: 'HomeNAS', key: 'nas', mode: 'systems' },
    { name: 'Jeeves', key: 'floor' },
  ] }] });
  p._hass = sysHass;
  const out = p._devicesHtml(p._config.sections[0]);
  return !/data-mode="systems"[^>]*data-group/.test(out) && /data-group="sys\|dev\|floor"/.test(out);
})());
check('the mode row handler exists', /this\._each\("\[data-mode\]"/.test(src));
check('mode is checked before sheet, so an entry with both opens the mode',
  src.indexOf('if (d.mode) {') < src.indexOf('if (d.sheet) {'));
check('every systems page in the dock list has a renderer', (() => {
  const pages = ['overview', 'docker', 'storage', 'perf', 'alerts'];
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  const dispatch = /const html = \{([\s\S]*?)\}\[page\.key\]\(\)/.exec(sysSrc);
  return dispatch && pages.every((p) => new RegExp(`\\b${p}:`).test(dispatch[1]));
})());

/* Same rule the music search and the light drag already follow: a control the
   user is holding cannot go through _render, or the patch replaces the node
   mid-gesture. The container search is the third place this has come up. */
check('the container search paints in place rather than re-rendering', (() => {
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  const h = /_one\("ps-syq"[\s\S]*?\n    \}\);/.exec(sysSrc);
  return h && /_paintContainers\(\)/.test(h[0]) && !/this\._render\(\)/.test(h[0]);
})());
check('the search field holds the repaint lock while focused', (() => {
  const sysSrc = fs.readFileSync(new URL('../src/77-shell-systems.js', import.meta.url), 'utf8');
  return /"focus", \(\) => \{ this\._dragging = true; \}/.test(sysSrc);
})());

/* minSpan: an idle box between 7% and 11% is idle. Auto-scaling that to full
   height draws a mountain range out of nothing. */
check('a sparkline with no minSpan keeps the old one-unit floor', (() => {
  const p = SH.helpers.sparkPoly([{ t: 0, v: 20 }, { t: 1, v: 20.2 }], 100, 20, 4);
  const ys = p.split(' ').map((s) => parseFloat(s.split(',')[1]));
  return Math.abs(ys[0] - ys[1]) < 4;   // not slammed to the extremes
})());
check('a wider minSpan flattens an idle CPU instead of amplifying it', (() => {
  const q = SH.helpers.sparkPoly([{ t: 0, v: 7 }, { t: 1, v: 11 }], 100, 46, 5, 10);
  const ys = q.split(' ').map((s) => parseFloat(s.split(',')[1]));
  const r = SH.helpers.sparkPoly([{ t: 0, v: 7 }, { t: 1, v: 11 }], 100, 46, 5);
  const yr = r.split(' ').map((s) => parseFloat(s.split(',')[1]));
  return Math.abs(ys[0] - ys[1]) < Math.abs(yr[0] - yr[1]);
})());
check('the CPU graph reaches for minSpan rather than free-scaling',
  /pcSparkPoly\(down, W, H, 5, 10\)/.test(src));
check('the CPU graph rides the existing 26h fetch',
  /srv\.perf\.cpu && srv\.perf\.graph !== false/.test(src));
check('the CPU scrub kind is wired into _bindScrub', /kind === "cpu"/.test(src));
check('the graph container claims no touch-action', (() => {
  const m = /\.ps-sygraph \{[^}]*\}/.exec(shs);
  return m && !/touch-action/.test(m[0]);
})());

/* The systems stylesheet must use the token scales like everything else. */
check('systems styles introduce no loose font-size', (() => {
  const block = shs.slice(shs.indexOf('systems mode --'));
  return !/font-size:\s*\d/.test(block);
})());
check('the systems page classes it renders all exist', (() => {
  const used = ['ps-sypage', 'ps-sycard', 'ps-syb', 'ps-sybar', 'ps-symeta',
    'ps-syfans', 'ps-syn', 'ps-syhero', 'ps-sygraph', 'ps-db.home', 'ps-syb-bad'];
  return used.every((cl) => shs.includes('.' + cl));
})());


/* ==========================================================================
 * weather — the min→max rail
 *
 * Fixtures are pinned to a fixed clock, never derived from the wall clock. The
 * nursery suite learned this the hard way: six tests anchored to `Date.now()`
 * passed all afternoon and failed every evening, because a fixture three hours
 * old is a nap at 2pm and a night at 10pm. A weather day is a time-of-day
 * question too — "is this bucket today" decides whether it is partial — so the
 * same seam is used here.
 * ======================================================================== */
{
const wDays = SH.helpers.weatherDays;
const wStats = SH.helpers.weatherStats;
const wFc = SH.helpers.weatherFc;
/* Sat 2026-08-08, 3:00 PM local. */
const WNOW = new Date(2026, 7, 8, 15, 0, 0).getTime();
const DAY = (d, min, mean, max) => ({ start: new Date(2026, 7, d, 0, 0, 0).getTime(), min, mean, max });

check('statistics rows become one record per local day, in order', (() => {
  const d = wDays([DAY(6, 73.8, 81.2, 96.8), DAY(5, 72.5, 79.6, 89.6)], WNOW);
  return d.length === 2 && d[0].min === 72.5 && d[1].max === 96.8 && d[0].ts < d[1].ts;
})());

check('an ISO start_time is read as well as epoch ms', (() => {
  const d = wDays([{ start: new Date(2026, 7, 6, 0, 0, 0).toISOString(), min: 70, mean: 80, max: 90 }], WNOW);
  return d.length === 1 && d[0].max === 90;
})());

check('today is flagged partial and a closed day is not', (() => {
  const d = wDays([DAY(7, 69.4, 78.4, 95.9), DAY(8, 70.5, 76.0, 92.4)], WNOW);
  return d[0].partial === false && d[1].partial === true;
})());

/* The local-day-key rule, which is what the flag above depends on. An evening
   reading filed by toISOString() lands on tomorrow west of Greenwich, and every
   "today" test would then be wrong for the last few hours of every day. */
check('the day key is local, so a late-evening bucket is still today', (() => {
  const late = new Date(2026, 7, 8, 22, 30, 0).getTime();
  return SH.helpers.localDayKey(late) === '2026-08-08';
})());

check('a row whose min and max did not survive keeps its slot', (() => {
  const d = wDays([DAY(5, 72, 79, 89), { start: new Date(2026, 7, 6).getTime(), min: null, mean: null, max: null },
    DAY(7, 69, 78, 95)], WNOW);
  /* Three days in the week means three columns. Dropping the empty one would
     close the gap up and silently shift every later day left. */
  return d.length === 3 && d[1].min === null && d[2].min === 69;
})());

check('a non-numeric statistic reads as missing, never as zero', (() => {
  const d = wDays([{ start: new Date(2026, 7, 6).getTime(), min: 'unknown', mean: null, max: 90 }], WNOW);
  return d[0].min === null && d[0].max === 90;
})());

check('the seven-day figures exclude the day still in progress', (() => {
  const d = wDays([DAY(6, 70, 80, 90), DAY(7, 60, 70, 100), DAY(8, 20, 20, 20)], WNOW);
  const s = wStats(d);
  /* Aug 8 is today: its 20° would otherwise take both the min and the mean. */
  return s.days === 2 && s.min === 60 && s.max === 100 && s.mean === 75;
})());

check('with no closed days the figures are null, not zero', (() => {
  const s = wStats(wDays([DAY(8, 70, 76, 92)], WNOW));
  return s.days === 0 && s.min === null && s.mean === null && s.max === null;
})());

/* ---- forecast shapes ---- */

check('a daily forecast maps temperature to the high and templow to the low', (() => {
  const f = wFc([{ datetime: '2026-08-09T16:00:00+00:00', temperature: 90, templow: 74,
    condition: 'partlycloudy', precipitation: 0.02 }], 'daily', WNOW);
  return f.length === 1 && f[0].hi === 90 && f[0].lo === 74 && f[0].partial === false;
})());

/* NWS is the accurate free provider for a US location and publishes NO daily
   forecast — only day/night pairs. Folding them is what lets the rail point at
   it at all. */
check('twice_daily day/night pairs fold into one high and one low', (() => {
  const f = wFc([
    { datetime: '2026-08-09T08:00:00-04:00', is_daytime: true, temperature: 95, condition: 'partlycloudy', precipitation_probability: 10 },
    { datetime: '2026-08-09T18:00:00-04:00', is_daytime: false, temperature: 71, condition: 'clear-night', precipitation_probability: 30 },
  ], 'twice_daily', WNOW);
  return f.length === 1 && f[0].hi === 95 && f[0].lo === 71 && f[0].partial === false;
})());

check('a folded day is labelled by its daytime half, not by its night', (() => {
  const f = wFc([
    { datetime: '2026-08-10T06:00:00-04:00', is_daytime: true, temperature: 95, condition: 'lightning-rainy' },
    { datetime: '2026-08-10T18:00:00-04:00', is_daytime: false, temperature: 72, condition: 'clear-night' },
  ], 'twice_daily', WNOW);
  /* Taking the night's condition would label a stormy day "clear" because the
     sun went down. */
  return f[0].condition === 'lightning-rainy';
})());

check('precipitation probability takes the worse half, not the average', (() => {
  const f = wFc([
    { datetime: '2026-08-10T06:00:00-04:00', is_daytime: true, temperature: 90, precipitation_probability: 15 },
    { datetime: '2026-08-10T18:00:00-04:00', is_daytime: false, temperature: 70, precipitation_probability: 60 },
  ], 'twice_daily', WNOW);
  return f[0].pop === 60;
})());

/* Late in the day NWS has no daytime period left to publish, so today arrives
   as a low with no high. That is a hole in the data and must not draw as a
   capsule from nowhere. */
check('a day published with only a night half is partial, not zero', (() => {
  const f = wFc([
    { datetime: '2026-08-08T18:00:00-04:00', is_daytime: false, temperature: 71, condition: 'clear-night' },
    { datetime: '2026-08-09T06:00:00-04:00', is_daytime: true, temperature: 95, condition: 'sunny' },
    { datetime: '2026-08-09T18:00:00-04:00', is_daytime: false, temperature: 70, condition: 'clear-night' },
  ], 'twice_daily', WNOW);
  return f.length === 2 && f[0].partial === true && f[0].hi === null && f[0].lo === 71
    && f[1].partial === false;
})());

check('the folded days come back in chronological order', (() => {
  const mk = (d, day, t) => ({ datetime: `2026-08-${String(d).padStart(2, '0')}T${day ? '06' : '18'}:00:00-04:00`, is_daytime: day, temperature: t });
  const f = wFc([mk(11, true, 89), mk(9, true, 95), mk(10, true, 93), mk(9, false, 71)], 'twice_daily', WNOW);
  return f.map((x) => x.hi).join(',') === '95,93,89';
})());

check('today is marked on the forecast so the live tick has a column', (() => {
  const f = wFc([
    { datetime: '2026-08-08T06:00:00-04:00', is_daytime: true, temperature: 92 },
    { datetime: '2026-08-09T06:00:00-04:00', is_daytime: true, temperature: 95 },
  ], 'twice_daily', WNOW);
  return f[0].today === true && f[1].today === false;
})());

check('an unparseable forecast entry is dropped rather than becoming NaN', (() => {
  const f = wFc([{ datetime: 'not a date', temperature: 90, templow: 70 },
    { datetime: '2026-08-09T16:00:00+00:00', temperature: 90, templow: 74 }], 'daily', WNOW);
  return f.length === 1;
})());

/* ---- provider-shape detection ---- */

const wsec = (extra) => ({
  type: 'weather', key: 'wx', title: 'Weather',
  sensor: 'sensor.out', forecast: 'weather.nws', ...extra,
});
const mkW = (states, extra) => {
  const s = new SH();
  s.setConfig({ sections: [wsec(extra)] });
  s._hass = { states, callService: () => {}, callWS: () => {} };
  return s;
};

check('a provider with only twice_daily is asked for twice_daily', (() => {
  /* supported_features 6 = HOURLY | TWICE_DAILY. Asking such a provider for a
     daily forecast answers with an empty list and NO error, so the rail would
     be blank forever with nothing to say why. */
  const s = mkW({ 'weather.nws': { state: 'sunny', attributes: { supported_features: 6 } } });
  return s._wxKind(s._config.sections[0]) === 'twice_daily';
})());

check('a provider that has daily is asked for daily', (() => {
  const s = mkW({ 'weather.nws': { state: 'sunny', attributes: { supported_features: 3 } } });
  return s._wxKind(s._config.sections[0]) === 'daily';
})());

check('an explicit forecast_type overrides the detection', (() => {
  const s = mkW({ 'weather.nws': { state: 'sunny', attributes: { supported_features: 3 } } },
    { forecast_type: 'twice_daily' });
  return s._wxKind(s._config.sections[0]) === 'twice_daily';
})());

/* ---- the rail's scale and the capsule's three states ---- */

check('a flat week is not amplified into a mountain range', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 71, max: 73 }, { min: 71.5, max: 72.5 }], 'hist');
  /* Same rule as pcSparkPoly's minSpan: an idle range gets a floor, or two
     degrees of noise fills the whole track. */
  return dom.span >= 12;
})());

check('a real spread scales to itself', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 60, max: 100 }], 'hist');
  return dom.span > 40 && dom.lo < 60 && dom.hi > 100;
})());

check('a day with nothing draws a hatched empty track, never a flat capsule', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 60, max: 90 }], 'hist');
  const html = s._wxCapsule(null, null, dom);
  return /ps-wxtrack empty/.test(html) && !/ps-wxcap/.test(html);
})());

check('one end published draws a stub at the end that is known', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 60, max: 90 }], 'hist');
  const html = s._wxCapsule(70, null, dom);
  return /ps-wxcap stub/.test(html) && !/height:/.test(html);
})());

check('a day whose low equals its high still draws something', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 60, max: 90 }], 'hist');
  const m = /height:([0-9.]+)%/.exec(s._wxCapsule(75, 75, dom));
  return m && Number(m[1]) >= 5;
})());

check('the live tick is clamped inside the track', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 60, max: 90 }], 'hist');
  const m = /ps-wxmark[^>]*bottom:([0-9.]+)%/.exec(s._wxCapsule(60, 90, dom, 500));
  return m && Number(m[1]) === 100;
})());

check('the capsule takes a class prefix so the desk draws the same geometry', (() => {
  const s = mkW({});
  const dom = s._wxDomain([{ min: 60, max: 90 }], 'hist');
  const html = s._wxCapsule(70, 80, dom, null, 'pd-wx');
  return /pd-wxtrack/.test(html) && /pd-wxcap/.test(html) && !/ps-wx/.test(html);
})());

/* ---- the rendered section ---- */

const WSTATES = {
  'sensor.out': { state: '93.38', attributes: { friendly_name: 'Outside Thermometer', unit_of_measurement: '°F', device_class: 'temperature' } },
  'weather.nws': { state: 'sunny', attributes: { supported_features: 6, attribution: 'Data from National Weather Service/NOAA' } },
  'weather.owm': { state: 'cloudy', attributes: { temperature: 88, apparent_temperature: 98, humidity: 66 } },
};

check('the hero number is the measured sensor, not the weather entity', (() => {
  const s = mkW(WSTATES, { feels_from: 'weather.owm' });
  s._wxStats = wDays([DAY(8, 71.42, 76.7, 92.48)], WNOW);
  const html = s._secWeather(s._config.sections[0]);
  /* The provider said 88 and the yard said 93.38 on the day this was written.
     The present comes from the thing that measured it. */
  return /93\.4/.test(html) && !/>88</.test(html);
})());

check('an unavailable sensor prints a dash and says so, never a zero', (() => {
  const s = mkW({ ...WSTATES, 'sensor.out': { state: 'unavailable', attributes: {} } });
  const html = s._secWeather(s._config.sections[0]);
  return /Sensor unavailable/.test(html) && />—<\/div>/.test(html) && !/0\.0°/.test(html);
})());

check('a missing sensor is named as missing rather than as offline', (() => {
  const s = mkW({ 'weather.nws': WSTATES['weather.nws'] });
  return /Sensor not found/.test(s._secWeather(s._config.sections[0]));
})());

check('the delta is anchored to today\'s recorded low', (() => {
  const s = mkW(WSTATES);
  s._wxStats = wDays([DAY(8, 71.42, 76.7, 92.48)], WNOW);
  const html = s._secWeather(s._config.sections[0]);
  return /22\.0° from today's low/.test(html) && /↑/.test(html);
})());

check('with no statistics for today there is no delta at all', (() => {
  const s = mkW(WSTATES);
  s._wxStats = [];
  return !/from today's low/.test(s._secWeather(s._config.sections[0]));
})());

check('a still-loading rail says so rather than reading as a flat week', (() => {
  const s = mkW(WSTATES);
  s._wxStats = null;
  return /Reading the week/.test(s._wxDetailBody(s._config.sections[0]));
})());

check('a rail that would not load offers a retry', (() => {
  const s = mkW(WSTATES);
  s._wxStatsErr = 'recorder said no';
  const html = s._wxDetailBody(s._config.sections[0]);
  return /would not load/.test(html) && /data-wxretry/.test(html);
})());

check('the tab counts come off the arrays, never off days:', (() => {
  const s = mkW(WSTATES, { days: 7 });
  s._wxStats = wDays([DAY(6, 70, 80, 90), DAY(7, 71, 81, 91), DAY(8, 72, 76, 92)], WNOW);
  /* met.no answers with six days where the config asked for seven. A label
     reading "Next 7 days" over six capsules has invented a day. */
  s._wxFc = wFc([1, 2, 3, 4, 5, 6].map((i) => ({
    datetime: `2026-08-0${i + 3}T16:00:00+00:00`, temperature: 90, templow: 70 })), 'daily', WNOW);
  const html = s._wxDetailBody(s._config.sections[0]);
  /* Three buckets, one of them today: the rail draws three columns and the tab
     says TWO days, because the third is labelled "Today". Reading the column
     count into the tab is how it came out saying "Last 8 days" against a config
     that asked for 7. */
  return /Last 2 days/.test(html) && /Next 6 days/.test(html)
    && /plus today so far/.test(html);
})());

check('the sensor name is shortened rather than wrapped to two lines', (() => {
  const s = mkW(WSTATES);
  /* "Outside Thermometer & Humidity Temperature" wrapped under the hero number
     and used the word "temperature" to label a temperature. */
  return s._wxSrcName(s._config.sections[0]) === 'Outside Thermometer';
})());

check('source_label overrides the friendly name outright', (() => {
  const s = mkW(WSTATES, { source_label: 'Back deck' });
  return s._wxSrcName(s._config.sections[0]) === 'Back deck';
})());

check('a sensor with a sensible name is left alone', (() => {
  const s = mkW({ ...WSTATES, 'sensor.out': { state: '90', attributes: { friendly_name: 'Back Deck' } } });
  return s._wxSrcName(s._config.sections[0]) === 'Back Deck';
})());

check('the forecast rail is reachable and names its provider', (() => {
  const s = mkW(WSTATES);
  s._wxPick = 'forecast';
  s._wxFc = wFc([{ datetime: '2026-08-09T16:00:00+00:00', temperature: 90, templow: 74, condition: 'lightning-rainy', precipitation_probability: 46 }], 'daily', WNOW);
  const html = s._wxDetailBody(s._config.sections[0]);
  return /NWS/.test(html) && /46%/.test(html) && /mdi:weather-lightning-rainy/.test(html);
})());

check('every condition NWS actually returns has an icon', (() => {
  /* All six of these came back from NWS in one week. A name the map lacks
     draws NO glyph, so the row silently measures narrower than its neighbours —
     the exact bug class the shoot harness's dotted box exists to catch. */
  const seen = ['lightning-rainy', 'exceptional', 'partlycloudy', 'sunny', 'clear-night', 'rainy'];
  return seen.every((c) => SH.helpers.wxIcon(c) !== SH.helpers.wxIcon('__nope__')
    || c === 'cloudy');
})());

check('an unknown condition falls back to a glyph rather than to nothing', () =>
  /^mdi:/.test(SH.helpers.wxIcon('brimstone')));
check('weather conditions read as words', () =>
  SH.helpers.wxText('lightning-rainy') === 'Thunderstorms' &&
  SH.helpers.wxText('partlycloudy') === 'Partly cloudy');

check('a probability of zero is drawn and a missing one is not', (() => {
  const s = mkW(WSTATES);
  s._wxPick = 'forecast';
  s._wxFc = wFc([{ datetime: '2026-08-09T16:00:00+00:00', temperature: 90, templow: 74, precipitation_probability: 0 },
    { datetime: '2026-08-10T16:00:00+00:00', temperature: 91, templow: 75 }], 'daily', WNOW);
  const html = s._wxDetailBody(s._config.sections[0]);
  return (html.match(/ps-wxpcp none/g) || []).length === 1;
})());

check('a detail row with no value is dropped, not dashed', (() => {
  /* NWS publishes no apparent temperature and no UV index, so a fixed row list
     would be half dashes on the most accurate provider available. */
  const s = mkW(WSTATES);
  const html = s._wxRows(s._config.sections[0]);
  return !/UV index/.test(html) && !/Dew point/.test(html);
})());

check('feels-like is stated once, and never beside the reading it restates', (() => {
  /* The rule is unchanged; what carries the number moved, twice. The chip used
     to hold the reading and its feels-like. Then collapsed became a TODAY face,
     the reading became the hero and feels-like moved to the today facts. Face C
     took the facts row off the column with everything else, so the one place it
     is stated is now the SHEET — and it must still not appear a second time in
     the detail rows below it. */
  const s = mkW(WSTATES, { feels_from: 'weather.owm' });
  const sec = s._config.sections[0];
  const body = s._wxDetailBody(sec);
  return /Feels/.test(body)
    && (body.match(/Feels/g) || []).length === 1
    && !/Feels like/.test(s._wxRows(sec))
    /* And not on the collapsed face at all. */
    && !/Feels/.test(s._secWeather(sec));
})());

check('the chip does not repeat the hero reading', (() => {
  /* The reading is the first thing in the body. A chip carrying it too is the
     duplication that has already been removed twice on this card. */
  const s = mkW(WSTATES, { feels_from: 'weather.owm' });
  /* The chip alone, from _wxChip — reading it back out of the rendered header
     with a regex anchored on two adjacent </span> matched the EMPTY string
     (the chip is followed by the door glyph), so this asserted nothing at all
     for as long as it has existed. */
  const chip = s._wxChip(s._config.sections[0]);
  return /\S/.test(chip.replace(/<[^>]*>/g, ''))
    && !/\d+\s*°/.test(chip.replace(/<[^>]*>/g, ''));
})());

check('a dry day says nothing about rain rather than "0%"', (() => {
  /* Zero-versus-missing, at the one place a probability is legitimately zero:
     "Rain 0%" reads as a measurement of nothing and spends a tile saying it. */
  const s = mkW(WSTATES);
  return !/Rain/.test(s._wxTodayFacts(s._config.sections[0], { pop: 0 }))
    && /Rain/.test(s._wxTodayFacts(s._config.sections[0], { pop: 60 }));
})());

check('today draws a stub when only one end of the day is published', (() => {
  /* Late in the day NWS drops the daytime period, so today arrives as a low
     with no high. That is a hole in the data, not a bar to the edge. */
  const s = mkW(WSTATES);
  return /ps-wxtbfill part/.test(s._wxTodayBar({ lo: 72, hi: null }, 75))
    && !/part/.test(s._wxTodayBar({ lo: 72, hi: 95 }, 75))
    && s._wxTodayBar({ lo: null, hi: null }, 75) === '';
})());

check('the today bar widens for a live reading outside the recorded range', (() => {
  /* The same contradiction the week rail had to be fixed for: statistics lag
     the sensor, so the tick would sit past the end of its own bar. */
  const s = mkW(WSTATES);
  const html = s._wxTodayBar({ lo: 72, hi: 90 }, 96);
  const now = Number((html.match(/ps-wxtbnow" style="left:([0-9.]+)%/) || [])[1]);
  return now > 0 && now < 100;
})());

check('face C: collapsed is the hero and the capsule, and nothing else', (() => {
  /* The section was 464px, then 230px, and the half that stayed was still four
     things. Collapsed is now the two facts that are nowhere else on the screen:
     the measured reading and today's low-high with its live tick. Nothing was
     deleted — the facts, the note, the tiles, the tabs, both rails, the hourly
     strip and the detail rows all moved into the sheet. */
  const s = mkW(WSTATES, { feels_from: 'weather.owm' });
  s._wxStats = wDays([DAY(8, 71.4, 82, 93.4)], WNOW);
  const face = s._secWeather(s._config.sections[0]);
  const gone = [/ps-wxrail|ps-railbox/, /ps-wxtabs/, /ps-wxtile/, /ps-wxhrs/, /ps-wxnote/];
  return gone.every((re) => !re.test(face))
    /* What survives: the hero number and today's bar. */
    && /ps-wxbig/.test(face) && /ps-wxtb/.test(face)
    /* And the section no longer has an expand at all — it is a door. */
    && !/ps-xtra/.test(face);
})());

check('face C: everything the face dropped is in the sheet, and reachable', (() => {
  /* Replacing a surface orphans whatever was only reachable through it — three
     times on this card already. The expand WAS the only route to the week, so
     the door replacing it has to land somewhere that renders the same body. */
  const s = mkW(WSTATES, { feels_from: 'weather.owm' });
  s._wxStats = wDays([DAY(8, 71.4, 82, 93.4)], WNOW);
  const face = s._secWeather(s._config.sections[0]);
  /* The header is a door to the wx sheet, drawn with the door glyph and not
     with the chevron that would promise an in-place unfold. */
  const opensSheet = /data-sheet="wx"/.test(face) && /ps-dv/.test(face) && !/ps-cv/.test(face);
  s._sheet = 'wx';
  const sheet = s._sheetHtml([]);
  const has = [/ps-wxrail|ps-railbox/, /ps-wxtabs/, /ps-wxtile/, /Feels/];
  return opensSheet && has.every((re) => re.test(sheet));
})());

check('the live reading widens today\'s capsule instead of floating above it', (() => {
  /* Statistics are aggregated on a schedule, so today's bucket lagged at 92.5
     while the thermometer said 95.2 — and the tick drew above the top of its own
     capsule. The tick was the honest half. */
  const s = mkW(WSTATES);
  s._wxStats = wDays([DAY(7, 70, 80, 96), DAY(8, 71.42, 76.7, 92.48)], WNOW);
  const rows = s._wxHistRows(95.2);
  return rows[1].max === 95.2 && rows[1].min === 71.42 && rows[0].max === 96;
})());

check('a closed day is never widened by the live reading', (() => {
  const s = mkW(WSTATES);
  s._wxStats = wDays([DAY(7, 70, 80, 90)], WNOW);
  return s._wxHistRows(200)[0].max === 90;
})());

check('the outside-versus-inside row comes from GTTC', (() => {
  const s = mkW({ ...WSTATES, 'sensor.gttc': { state: '93.38', attributes: { outdoor_minus_indoor: 19.4, optimization_status: 'mild (full setbacks allowed)' } } },
    { gttc_outdoor: 'sensor.gttc' });
  const sec = s._config.sections[0];
  return /\+19\.4°/.test(s._wxRows(sec)) && /full setbacks/.test(s._wxNote(sec));
})());

check('the note names the first wet day rather than any wet day', (() => {
  const s = mkW(WSTATES);
  s._wxFc = wFc([
    { datetime: '2026-08-08T16:00:00+00:00', temperature: 92, templow: 71, condition: 'sunny' },
    { datetime: '2026-08-09T16:00:00+00:00', temperature: 90, templow: 74, condition: 'sunny' },
    { datetime: '2026-08-10T16:00:00+00:00', temperature: 87, templow: 69, condition: 'rainy' },
  ], 'daily', WNOW);
  return /Rain Mon/.test(s._wxNote(s._config.sections[0]));
})());

check('a section with nothing to add says nothing', (() => {
  const s = mkW(WSTATES);
  s._wxFc = [];
  return s._wxNote(s._config.sections[0]) === '';
})());

check('the hourly strip hides itself rather than drawing one bar', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = [{ ts: WNOW, t: 93 }];
  return s._wxHourly(s._config.sections[0]) === '';
})());

check('the coolest hour still draws a bar, not a hairline', (() => {
  /* At a bare min-max scale the lowest hour lands ON the baseline and draws as a
     2px sliver, which reads as "no data for that hour". Only visible in a shot. */
  const s = mkW(WSTATES);
  s._wxHrs = Array.from({ length: 12 }, (_, i) => ({ ts: WNOW + i * 3600000, t: 90 - i }));
  const hs = (s._wxHourly(s._config.sections[0]).match(/height:([0-9.]+)%/g) || [])
    .map((x) => Number(/([0-9.]+)/.exec(x)[1]));
  return Math.min(...hs) >= 15;
})());

check('twelve flat hours do not draw as a sawtooth', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = Array.from({ length: 12 }, (_, i) => ({ ts: WNOW + i * 3600000, t: 80 + (i % 2) * 0.5 }));
  const hs = (s._wxHourly(s._config.sections[0]).match(/height:([0-9.]+)%/g) || [])
    .map((x) => Number(/([0-9.]+)/.exec(x)[1]));
  return Math.max(...hs) - Math.min(...hs) < 20;
})());

/* ---- the scrollable hourly strip ---- */

const WHRS = (n, from) => Array.from({ length: n }, (_, i) => ({
  ts: (from == null ? WNOW : from) + i * 3600000, t: 90 - (i % 14), pop: i > 6 ? 40 : 0,
}));

check('every hour gets its own labelled column', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = WHRS(24);
  const html = s._wxHourly(s._config.sections[0]);
  /* Anchored so the container's own `ps-wxhrs` class does not count as a 25th
     column — it matched `ps-wxhr` plus a trailing s. */
  return (html.match(/class="ps-wxhr(?:"| )/g) || []).length === 24
    && /Next 24 hours/.test(html);
})());

check('the first column is labelled Now, not with a clock time', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = WHRS(24);
  const html = s._wxHourly(s._config.sections[0]);
  return /ps-wxhr now/.test(html) && /ps-wxhl">Now</.test(html);
})());

check('a midnight column takes the weekday instead of repeating 12a', (() => {
  /* 12a says nothing about WHICH day's midnight it is, which is precisely what
     you lose track of in a strip you have scrolled sideways. */
  const s = mkW(WSTATES);
  s._wxHrs = WHRS(24, new Date(2026, 7, 8, 20, 0, 0).getTime());   // Sat 8pm -> crosses into Sun
  const html = s._wxHourly(s._config.sections[0]);
  return /ps-wxhr nd/.test(html) && /ps-wxhl">Sun</.test(html);
})());

check('a window inside one day draws no divider', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = WHRS(6, new Date(2026, 7, 8, 9, 0, 0).getTime());
  return !/ps-wxhr nd/.test(s._wxHourly(s._config.sections[0]));
})());

check('the probability row appears only when some hour expects rain', (() => {
  const s = mkW(WSTATES);
  const dry = WHRS(12).map((x) => ({ ...x, pop: 0 }));
  s._wxHrs = dry;
  const noRain = s._wxHourly(s._config.sections[0]);
  s._wxHrs = WHRS(12).map((x, i) => ({ ...x, pop: i === 5 ? 60 : 0 }));
  const rain = s._wxHourly(s._config.sections[0]);
  /* A row of empty cells on a dry day is a line of height on every column that
     says nothing. */
  return !/ps-wxhp/.test(noRain) && /ps-wxhp">60%</.test(rain);
})());

check('a dry hour inside a wet window keeps its cell but prints nothing', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = WHRS(12).map((x, i) => ({ ...x, pop: i === 5 ? 60 : 0 }));
  const html = s._wxHourly(s._config.sections[0]);
  /* The empty cell holds the column's height so the hour labels stay in a row —
     the same reason the forecast rail's probability cell is hidden, not absent. */
  return (html.match(/ps-wxhp/g) || []).length === 12 && /ps-wxhp"><\/span>/.test(html);
})());

check('a missing probability is not drawn as 0%', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = WHRS(12).map((x, i) => ({ ...x, pop: i === 5 ? 60 : null }));
  const html = s._wxHourly(s._config.sections[0]);
  return /ps-wxhp">60%</.test(html) && !/ps-wxhp">0%</.test(html);
})());

check('the caption gives the range, not just the endpoints', (() => {
  const s = mkW(WSTATES);
  s._wxHrs = [{ ts: WNOW, t: 80 }, { ts: WNOW + 3600000, t: 95 }, { ts: WNOW + 7200000, t: 84 }];
  /* First-to-last hid the peak: 80 -> 84 across a window that reached 95. */
  return /80° – 95°/.test(s._wxHourly(s._config.sections[0]));
})());

check('the hourly strip scrolls and claims no touch-action', (() => {
  /* Setting touch-action on a sideways-scrolling strip — even pan-x pan-y — is
     NOT equivalent to the default auto: it restricts the element to panning and
     makes the axis commitment stickier, so a slightly diagonal swipe locks to
     vertical and the strip goes dead. That killed purdy-rooms-card once. */
  const block = shs.slice(shs.indexOf('.ps-wxhrs {'), shs.indexOf('.ps-wxrows'));
  return /overflow-x: auto/.test(block) && /overscroll-behavior-x: contain/.test(block)
    && !/touch-action/.test(block);
})());

check('the desk strip scrolls under the same rule', (() => {
  /* Read locally: the desk suite's own fixtures are block-scoped below this. */
  const d = defined['purdy-desk-card'].styles;
  const block = d.slice(d.indexOf('.pd-wxhrs {'), d.indexOf('.pd-wxfacts'));
  return /overflow-x: auto/.test(block) && /overscroll-behavior-x: contain/.test(block)
    && !/touch-action/.test(block);
})());

check('the hourly columns are derived once and shared with the desk', () => {
  const core = fs.readFileSync(new URL('../src/80-desk-core.js', import.meta.url), 'utf8');
  const stage = fs.readFileSync(new URL('../src/82-desk-stage.js', import.meta.url), 'utf8');
  return /"_wxHourCols"/.test(core) && /_wxHourCols\(hrs\)/.test(stage);
});

check('a wider hourly window is fetched now that the strip scrolls', () => {
  const wsrc = fs.readFileSync(new URL('../src/78b-shell-weather.js', import.meta.url), 'utf8');
  return /sec\.hourly \|\| 24/.test(wsrc) && /precipitation_probability/.test(wsrc);
});

/* ---- wiring ---- */

check('the weather entities are watched so the reading moves with the sensor', (() => {
  const s = mkW(WSTATES, { feels_from: 'weather.owm', gttc_outdoor: 'sensor.gttc', sun: 'sun.sun' });
  return ['sensor.out', 'weather.nws', 'weather.owm', 'sensor.gttc', 'sun.sun']
    .every((id) => s._watched.includes(id));
})());

check('the rail toggle and the retry are both bound', (() => {
  /* A handler wired by a single line is exactly what went missing for three
     releases when _bindScrub was defined and never called. */
  const bound = /_each\("\[data-wxrail\]"/.test(shellSrc) && /_each\("\[data-wxretry\]"/.test(shellSrc);
  return bound;
})());

check('the weather poll is started and stopped with the others', () =>
  /this\._startWeather\(\);/.test(shellSrc) &&
  /if \(this\._wxTimer\) clearInterval\(this\._wxTimer\);/.test(shellSrc) &&
  /this\._wxTimer = null;/.test(shellSrc));

check('the statistics call asks for a period and never for history', () => {
  const wsrc = fs.readFileSync(new URL('../src/78b-shell-weather.js', import.meta.url), 'utf8');
  return /recorder\/statistics_during_period/.test(wsrc) &&
    !/history\/period\//.test(wsrc) &&
    /types: \["min", "mean", "max"\]/.test(wsrc);
});

check('the statistics window starts at local midnight, not at now minus N days', () => {
  const wsrc = fs.readFileSync(new URL('../src/78b-shell-weather.js', import.meta.url), 'utf8');
  return /setHours\(0, 0, 0, 0\)/.test(wsrc);
});

/* No `units:` in the statistics call. Naming one would convert a °C install
   into °F — the unit belongs to the sensor, not to this card. */
check('the statistics call names no unit', () => {
  const wsrc = fs.readFileSync(new URL('../src/78b-shell-weather.js', import.meta.url), 'utf8');
  return !/units:/.test(wsrc);
});

/* The rule is about a READING collapsing to zero — a sensor that is not
   reporting must never draw the same as one reporting nothing. A blanket ban on
   `|| 0)` overshoots it and this check has never actually run: the two hits in
   the weather source are an accumulator being seeded (`(rec.precip || 0) + mm`,
   with mm already tested for null) and a missing `supported_features` meaning
   "this provider offers no forecast types", which is the correct reading of an
   absent attribute rather than a hidden zero. So the ban is on the shape that
   hides a reading: a value pulled through the reading helpers and then
   defaulted. */
check('weather renders no figure through the zero-hiding shape', () => {
  const wsrc = fs.readFileSync(new URL('../src/78b-shell-weather.js', import.meta.url), 'utf8');
  return !/\?\? 0\)/.test(wsrc)
    && !/(pcNumOf|pcNum|pcReading)\([^)]*\)\s*(\?\?|\|\|)\s*0/.test(wsrc);
});
/* And the guard is not vacuous: the banned shape is detected when present. */
check('the zero-hiding guard would catch the shape it bans', () =>
  /(pcNumOf|pcNum|pcReading)\([^)]*\)\s*(\?\?|\|\|)\s*0/.test('const t = pcNumOf(h, id) ?? 0;'));

check('the weather classes it renders all exist in the stylesheet', (() => {
  const used = ['ps-wxhero', 'ps-wxbig', 'ps-wxdelta', 'ps-wxsrc', 'ps-wxtiles', 'ps-wxtile',
    'ps-wxtabs', 'ps-wxtab', 'ps-wxrh', 'ps-wxlb', 'ps-wxrb', 'ps-wxrail', 'ps-wxday',
    'ps-wxhi', 'ps-wxlo', 'ps-wxdw', 'ps-wxi', 'ps-wxpcp', 'ps-wxtrack', 'ps-wxcap',
    'ps-wxmark', 'ps-wxhrs', 'ps-wxrows', 'ps-wxrow', 'ps-wxnote', 'ps-wxempty', 'ps-wxretry'];
  /* Using a class is not the same as having one: `.ps-rv.sm` was asked for by
     the nap rings and had never been defined, so a 36m nap drew its number at
     the 2xl step and spilled over the ring's stroke. */
  return used.every((cl) => shs.includes('.' + cl));
})());

check('weather styles introduce no loose font-size', (() => {
  const block = shs.slice(shs.indexOf('weather --'), shs.indexOf('nursery: nap rings'));
  return block.length > 500 && !/font-size:\s*\d/.test(block);
})());

check('the new type step is published as a token', () =>
  /--pc-fs-3xl:/.test(src) && /font-size: var\(--pc-fs-3xl\)/.test(shs));
}

/* Block-scoped: the desk suite declares a lot of fixtures and must not
   collide with the shell's. */
{
/* ==========================================================================
 * purdy-desk-card — the desktop view as one element
 * ======================================================================== */

const DK = defined['purdy-desk-card'];
const deskSrc = ['80-desk-core','81-desk-strip','82-desk-stage','83-desk-lights','84-desk-dock']
  .map((f) => fs.readFileSync(new URL(`../src/${f}.js`, import.meta.url),'utf8'))
  .join('\n');
const deskStyleSrc = fs.readFileSync(new URL('../src/89-desk-styles.js', import.meta.url),'utf8');

check('purdy-desk-card defined', names.includes('purdy-desk-card'));
check('purdy-desk-card registered in customCards', window.customCards.some(c => c.type === 'purdy-desk-card'));

const dks = DK.styles;
check('desk styles carry the shared token block', dks.includes('--pc-panel:'));
check('desk styles have no unresolved placeholder', !dks.includes('${'));
check('desk has one gradient ground', dks.includes('.pd-ground'));
check('desk is one glass sheet, not a stack', dks.includes('.pd-sheet') && dks.includes('backdrop-filter'));
check('desk tiers divided by hairline, not by a gap', dks.includes('.pd-tier + .pd-tier { border-top'));
check('desk zones divided by hairline, not by a gap', dks.includes('.pd-z + .pd-z { border-left'));
check('desk paints its own background rather than borrowing the theme', dks.includes('linear-gradient(168deg'));

/* A backtick inside the stylesheet terminates the template literal mid-file
   and takes the whole bundle down with it. Exactly two: the open and close. */
check('the desk stylesheet carries exactly two backticks',
  (deskStyleSrc.match(/`/g) || []).length === 2);

/* Pick a step, never a loose pixel. The one deliberate exception is 16px on a
   form field — below that iOS Safari zooms the page on focus and never zooms
   back — so it is allowed by name rather than by accident. */
check('desk styles introduce no loose font-size beyond the field exception', (() => {
  const loose = (dks.match(/font-size:\s*\d+(\.\d+)?px/g) || []);
  return loose.length === 1 && loose[0] === 'font-size: 16px';
})());
check('the desk search field keeps 16px so iOS does not zoom', /\.pd-search \{[^}]*font-size: 16px/.test(dks));

/* The smallest text must not also be the faintest: recompute the ratio rather
   than string-matching the hex. */
check('desk --ps-dim clears the 4.5:1 floor on the ground', (() => {
  const hex = (dks.match(/--ps-dim:\s*(#[0-9a-f]{6})/i) || [])[1];
  if (!hex) return false;
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = (h) => {
    const r = lin(parseInt(h.slice(1, 3), 16)), g = lin(parseInt(h.slice(3, 5), 16)), b = lin(parseInt(h.slice(5, 7), 16));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /* #0a111c is the lightest base stop of the desk's permanent day sky. */
  const ratio = (L(hex) + 0.05) / (L('#0a111c') + 0.05);
  return ratio >= 4.5;
})());

/* --- config validation: the two-places rule ------------------------------ */

let dkerr = null;
try { new DK().setConfig({ sections: [{ type: 'nope' }] }); } catch (e) { dkerr = e.message; }
check('desk rejects an unknown section type', /unknown section type/.test(dkerr || ''));
let dkerr2 = null;
try { new DK().setConfig({ weather: 'w.x' }); } catch (e) { dkerr2 = e.message; }
check('desk requires sections', /'sections'/.test(dkerr2 || ''));
let dkerr3 = null;
try { new DK().setConfig({ sections: [{ type: 'climate', zone: 'nowhere' }] }); } catch (e) { dkerr3 = e.message; }
check('desk rejects an unknown zone', /zone/.test(dkerr3 || ''));
check('desk names the retired sock panel rather than rendering a blank',
  !DK.helpers.sections.includes('sleep'));

/* Every accepted type must have a renderer in the tier its default sends it
   to. The list and the dispatch are two halves of the same fact, and either
   half alone is a card replaced by "Configuration error". */
check('every desk section type has a renderer in its default zone', (() => {
  const proto = DK.prototype;
  return DK.helpers.sections.every((t) => {
    const zone = DK.helpers.zoneDefault[t];
    if (zone === 'stage') return deskSrc.includes(`${t}: () => this._pnl`) || deskSrc.includes(`${t}: () =>`);
    if (zone === 'dock') return new RegExp(`${t}: \\(\\) => this\\._dock`).test(deskSrc);
    if (zone === 'strip') return proto._stripSection !== undefined;
    return false;
  });
})());
check('every desk section type has a default zone',
  DK.helpers.sections.every((t) => DK.helpers.zones.includes(DK.helpers.zoneDefault[t])));

/* --- borrowing rather than copying ---------------------------------------- */

check('the desk borrows from the shell rather than copying it', DK.helpers.borrowed.length > 20);
check('every borrowed name resolved', DK.helpers.borrowMissing.length === 0);

/* PD_BORROW names METHODS, not their dependencies. Adding _ruleHit under the
   already-borrowed _raised broke eight desk tests with "this._ruleHit is not a
   function" — and borrowMissing could not have caught it, because the missing
   name was never in the list to be checked. Walk each borrowed method's source
   for `this._x(` and assert every _x the desk will reach is either borrowed too
   or defined on the desk itself. The failure this replaces is a puzzle; this is
   a message naming the method and its caller. */
check('a borrowed method calls nothing the desk cannot reach', (() => {
  const borrowed = DK.helpers.borrowed || [];
  /* Inherited counts: a method on PcBaseCard is reachable from both cards. */
  const own = new Set();
  for (let p = DK.prototype; p && p !== Object.prototype; p = Object.getPrototypeOf(p))
    Object.getOwnPropertyNames(p).forEach((n) => own.add(n));
  const set = new Set(borrowed);
  const bad = [];
  for (const name of borrowed) {
    const fn = SH.prototype[name];
    if (typeof fn !== 'function') continue;
    const src = Function.prototype.toString.call(fn);
    for (const m of src.matchAll(/this\.(_[A-Za-z0-9_]+)\s*\(/g)) {
      const dep = m[1];
      if (set.has(dep) || own.has(dep)) continue;
      bad.push(`${name} -> ${dep}`);
    }
  }
  if (bad.length) console.log('    unreachable from the desk: ' + bad.join(', '));
  return bad.length === 0;
})());
check('borrowed methods are the SAME function, so a fix lands in both',
  DK.prototype._raised === SH.prototype._raised &&
  DK.prototype._optGoal === SH.prototype._optGoal &&
  DK.prototype._nurserySessions === SH.prototype._nurserySessions);
check('the desk writes its own markup rather than borrowing the phone column',
  DK.prototype._resultsHtml !== SH.prototype._resultsHtml);
/* The results container keeps the shell's id precisely so the borrowed
   painter finds it — search-as-you-type must not go through _render. */
check('the desk results container keeps the id the borrowed painter looks for',
  deskSrc.includes('id="ps-res"'));

/* --- the render model ------------------------------------------------------ */

check('the desk patches rather than repainting', deskSrc.includes('_patchKeyed'));
check('a drag or a focused field gates the repaint', /if \(this\._dragging\) return;/.test(deskSrc));
check('handlers read this._hass live rather than closing over hass',
  !/addEventListener\([^)]*\)\s*=>\s*\{[^}]*\bhass\b\s*\./.test(deskSrc));
check('binding is claimed per element per selector', deskSrc.includes('this._each(') && deskSrc.includes('this._one('));

/* The stage's grid-template-columns is the ONE animated property, and it is
   safe only because the node carrying it is never replaced. */
check('exactly one property transitions on the desk', (() => {
  /* The reduced-motion block turns everything off and is not an animation. */
  const t = (dks.match(/transition:[^;]+;/g) || []).filter((x) => !/none/.test(x));
  return t.length === 1 && /grid-template-columns/.test(t[0]);
})());
check('the stage is mounted once, not rebuilt per render',
  /id="pd-stage"/.test(deskSrc) && deskSrc.includes('stage.style.gridTemplateColumns'));
check('the column widths are written as a style property, never into innerHTML',
  !/gridTemplateColumns[^\n]*innerHTML/.test(deskSrc));
/* Faces swap by display. An entry/exit animation on a patched node re-runs
   from zero on every repaint — that is what made the lamp chips slide. */
check('the three panel faces are display swaps, not animations',
  /\.pd-panel\.is-min \.pd-mini \{ display: flex/.test(dks) &&
  /\.pd-panel\.is-exp \.pd-xtra \{ display: flex/.test(dks) &&
  !/\.pd-(mini|xtra|full)[^{]*\{[^}]*(max-height|transition)/.test(dks));
check('folding a panel keeps it legible rather than hiding it', dks.includes('.pd-panel.is-min .pd-mini'));

/* Regression: a capture-phase closer on the strip runs before the chip's own
   handler, repaints, and detaches the chip mid-dispatch — so it could never
   be opened at all. */
check('the strip popover closer does not run in the capture phase',
  !/addEventListener\("click",[\s\S]{0,200}?\}, true\)/.test(deskSrc));

/* --- zone routing + reconciliation ---------------------------------------- */

const savedDoc2 = globalThis.document;
globalThis.document = { createElement: () => new MiniNode() };

const dcard = new DK();
dcard.setConfig({
  weather: 'weather.home',
  occupancy: 'input_select.house_occupancy',
  attention: [{ key: 'litter', entity: 'vacuum.litter', state: 'error', severity: 'critical', title: 'Litter box', detail: 'Error' }],
  now_playing: { players: [{ entity: 'media_player.living', name: 'Living Room' }] },
  links: [{ icon: 'mdi:television', name: 'TV', sheet: 'tv' },
          { icon: 'mdi:bell', name: 'Alerts', alert_when_faults: true }],
  sheets: { tv: { title: 'Televisions', card: { type: 'custom:purdy-remote-card' } } },
  sections: [
    { type: 'climate', key: 'clim', title: 'Climate', thermostat: 'climate.t6', goal: 'climate.gttc',
      ring: { min: 60, max: 80 },
      outside: { temp: 'sensor.out_t', humidity: 'sensor.out_h' },
      graph: { inside: 'sensor.in_t', outside: 'sensor.out_t' },
      zones: { select: 'select.zone', options: [{ label: '1st Floor', option: '1st floor', temp: 'sensor.z1' }] },
      rooms: [{ name: "Baby's Room", temp: 'sensor.baby_t', humidity: 'sensor.baby_h' }],
      hold: { remaining: 'sensor.hold', cancel_service: 'gttc.cancel_override' } },
    { type: 'nursery', key: 'baby', title: 'Baby', hatch: 'media_player.hatch', door: 'binary_sensor.door', days: 7 },
    { type: 'music', key: 'music', title: 'Music', config_entry: 'ENTRY', default_player: 'media_player.living',
      players: [{ entity: 'media_player.living', name: 'Living Room' }],
      presets: [{ name: 'Liked Songs', uri: 'library://playlist/7', icon: 'mdi:heart' }] },
    { type: 'calendar', key: 'ahead', title: 'Ahead', days: 5, entities: [{ entity: 'calendar.x', color: '#BB1C77' }] },
    { type: 'lights', key: 'lights', title: 'Lights',
      moods: [{ name: 'All off', icon: 'mdi:power', set: {}, off: ['light.living', 'light.night'] }],
      lights: [{ entity: 'light.living', name: 'Living Room', members: ['light.lamp'] },
               { entity: 'light.night', name: 'Night light',
                 protect: { when: 'media_player.hatch', state: 'playing', ask: 'Baby is asleep', detail: 'His night light.' } }] },
    { type: 'people', key: 'people', people: [{ entity: 'person.b', name: 'Alex', battery: 'sensor.bb', steps: 'sensor.bs' }] },
    /* No rooms of its own: the strip must fall back to the climate section's
       list rather than needing the same rooms written twice. */
    { type: 'rooms', key: 'rooms' },
    { type: 'quick', key: 'quick', tiles: [{ entity: 'light.living', name: 'Lights', icon: 'mdi:lightbulb', tap_action: { action: 'toggle' } }] },
    { type: 'systems', key: 'sys', devices: [{ name: 'HomeNAS', icon: 'mdi:server', meters: [{ label: 'Array', entity: 'sensor.array', warn_above: 80 }] }] },
  ],
});

check('desk routes sections to their default tiers', (() => {
  const stage = dcard._zone('stage').map((s) => s.key).join(',');
  return stage === 'clim,baby,music,ahead,lights'
    && dcard._zone('strip').map((s) => s.key).join(',') === 'people'
    && dcard._zone('dock').map((s) => s.key).join(',') === 'rooms,quick,sys';
})());
check('desk keeps sections in config order', dcard._zone('stage')[0].key === 'clim');
check('desk watches nested section entities',
  dcard._watched.includes('sensor.z1') && dcard._watched.includes('sensor.bb') && dcard._watched.includes('binary_sensor.door'));
check('desk getCardSize is full-view sized', dcard.getCardSize() === 30);

/* column widths */
const three = [{ key: 'a' }, { key: 'b' }, { key: 'c', weight: 2 }];
check('balanced columns follow the configured weights', dcard._stageCols(three) === '1fr 1fr 2fr');
dcard._open = 'b';
check('an expanded panel takes the width and the rest fold', dcard._stageCols(three) === '0.62fr 2.9fr 0.62fr');
dcard._open = null;

/* reconciliation */
const stageNode = new MiniNode();
dcard._patchKeyed(stageNode, [
  { key: 'a', html: '<i>A</i>', cls: ['pd-panel'] },
  { key: 'b', html: '<i>B</i>', cls: ['pd-panel'] },
], 'pd-panelwrap');
check('desk panels mount in config order', stageNode.kids.map((n) => n.dataset.pkey).join(',') === 'a,b');
const [pA, pB] = stageNode.kids;
const wA = pA.writes;
dcard._patchKeyed(stageNode, [
  { key: 'a', html: '<i>A</i>', cls: ['pd-panel'] },
  { key: 'b', html: '<i>B2</i>', cls: ['pd-panel', 'is-exp'] },
], 'pd-panelwrap');
check('an unchanged desk panel is not rewritten', pA.writes === wA);
check('a changed desk panel is rewritten in place', pB._html === '<i>B2</i>' && stageNode.kids[1] === pB);
check('the expand class follows the open key', pB.className === 'pd-panelwrap pd-panel is-exp');
dcard._patchKeyed(stageNode, [{ key: 'b', html: '<i>B2</i>', cls: ['pd-panel'] }], 'pd-panelwrap');
check('a desk panel that stops rendering is removed', stageNode.kids.length === 1 && stageNode.kids[0] === pB);

/* --- a full render against a realistic state ------------------------------ */

const dslots = { 'pd-strip': new MiniNode(), 'pd-dock': new MiniNode(), 'pd-sheetslot': new MiniNode(),
                'pd-stage': new MiniNode(), 'ps-host': new MiniNode() };
dslots['pd-stage'].style = {};
const dkr = dcard;
dkr._mounted = true;
dkr.shadowRoot = {
  innerHTML: '',
  getElementById: (id) => dslots[id] || null,
  querySelectorAll: () => [],
  querySelector: () => null,
};

const nowMs = Date.parse('2026-08-07T15:00:00-04:00');
dkr._testNow = nowMs;
dkr._hass = {
  connected: true,
  callApi: () => Promise.resolve([]),
  callService: () => {},
  states: {
    'weather.home': { state: 'partlycloudy', attributes: { temperature: 77, friendly_name: 'NWS' } },
    'input_select.house_occupancy': { state: 'Home', attributes: {} },
    'climate.t6': { state: 'cool', attributes: { current_temperature: 72.4, temperature: 70, hvac_action: 'cooling' } },
    'climate.gttc': { state: 'cool', attributes: { temperature: 70, current_schedule_entry: { start: '8:00 PM', heat_temp: 68, cool_temp: 70 } } },
    'select.zone': { state: '1st floor', attributes: {} },
    'sensor.z1': { state: '72.0', attributes: {} },
    'sensor.out_t': { state: '79.9', attributes: {} },
    'sensor.out_h': { state: '76.9', attributes: {} },
    'sensor.in_t': { state: '73.8', attributes: {} },
    'sensor.baby_t': { state: '69.4', attributes: {} },
    'sensor.baby_h': { state: '51.6', attributes: {} },
    'sensor.hold': { state: '0', attributes: {} },
    'media_player.hatch': { state: 'idle', attributes: {} },
    'binary_sensor.door': { state: 'off', attributes: {} },
    'media_player.living': { state: 'playing', attributes: { app_id: 'music_assistant', media_title: 'Dance Mode', media_artist: 'Bluey', entity_picture_local: '/api/x.jpg' } },
    'light.living': { state: 'on', attributes: { brightness: 128, color_temp_kelvin: 2700 } },
    'light.lamp': { state: 'on', attributes: {} },
    'light.night': { state: 'off', attributes: {} },
    'person.b': { state: 'home', attributes: { friendly_name: 'Alex' } },
    'sensor.bb': { state: '100', attributes: {} },
    'sensor.bs': { state: '4293', attributes: {} },
    'sensor.array': { state: '85.6', attributes: {} },
    'vacuum.litter': { state: 'error', attributes: { friendly_name: 'Litter box' } },
  },
};
dkr._nursery = {};                 // the recorder answered, with nothing in it
dkr._history = {};

let renderErr = null;
try { dkr._render(); } catch (e) { renderErr = e; }
check('the desk renders without throwing', renderErr === null);
if (renderErr) console.log('    ' + renderErr.stack.split('\n').slice(0, 3).join('\n    '));

const stripHtml = dslots['pd-strip']._html;
const dockHtml = dslots['pd-dock']._html;
const stageKids = dslots['pd-stage'].kids.map((n) => n.dataset.pkey);

check('the strip carries the greeting, the clock and the weather',
  /pd-z-id/.test(stripHtml) && /pd-time/.test(stripHtml) && /pd-z-wx/.test(stripHtml));
check('the strip carries the HVAC summary rather than a whole climate card',
  /Cooling to/.test(stripHtml) && /pd-zc/.test(stripHtml));
check('people land in the strip', /pd-ppl/.test(stripHtml) && /Alex/.test(stripHtml));
check('the attention band is a chip, not a band', /id="pd-alert"/.test(stripHtml) && /1 needs attention/.test(stripHtml));
check('the fault chip colours by the worst severity', /pd-chip bad/.test(stripHtml));

check('the stage renders every configured panel', stageKids.join(',') === 'clim,baby,music,ahead,lights');
check('the stage columns are written to the surviving node',
  dslots['pd-stage'].style.gridTemplateColumns === '1fr 1fr 1fr 1fr 1fr');

const climHtml = dslots['pd-stage'].kids[0]._html;
check('climate draws its ring and its goal', /pd-ring/.test(climHtml) && /pd-goal/.test(climHtml));
check('climate shows the live temperature, not the goal, in the ring', /72\.4°/.test(climHtml));
check('climate names the schedule window it is holding', /8:00 PM window/.test(climHtml));
check('a hold that is not running draws no cancel row', !/Cancel hold/.test(climHtml));
check('the room list rides the expanded block', /pd-xtra/.test(climHtml) && /Baby&#39;s Room/.test(climHtml));

const babyHtml = dslots['pd-stage'].kids[1]._html;
check('a night that has not happened reads as absent, never as zero',
  /no night yet/.test(babyHtml) && !/0m<\/b>/.test(babyHtml));
check('no naps yet says so rather than drawing an empty ring', /No naps yet today/.test(babyHtml));

const musHtml = dslots['pd-stage'].kids[2]._html;
check('music shows the target room track', /Dance Mode/.test(musHtml));
check('music artwork uses the same-origin proxy, never the MA host',
  /entity_picture_local|\/api\/x\.jpg/.test(musHtml) && !/8095/.test(musHtml));

const litHtml = dslots['pd-stage'].kids[4]._html;
check('a lit row glows rather than filling', /pd-lglow/.test(litHtml) && !/pd-lfill/.test(litHtml));
check('an off light reads off, not 0%', /&gt;off&lt;|>off</.test(litHtml.replace(/&gt;/g, '>')));
check('a group draws one dot per member', /pd-mdot/.test(litHtml));

check('the dock carries the quick tiles and the systems rows',
  /pd-qstrip/.test(dockHtml) && /pd-sysrow/.test(dockHtml));
check('the dock room strip falls back to the climate rooms',
  /pd-rstrip/.test(dockHtml) && /Outside/.test(dockHtml));
check('a link with a sheet of its own keeps it even while faults are raised',
  /data-sheet="tv"/.test(dockHtml));
check('a link with nothing of its own becomes the fault destination while faults are raised',
  /data-sheet="alerts"/.test(dockHtml));
check('the fault badge counts', /pd-badge">1</.test(dockHtml));

/* expanding is what buys detail — no navigation, no overlay */
dkr._open = 'clim';
dkr._render();
check('expanding widens the panel and folds the others',
  dslots['pd-stage'].style.gridTemplateColumns === '2.9fr 0.62fr 0.62fr 0.62fr 0.62fr');
const foldedBaby = dslots['pd-stage'].kids[1];
check('a folded panel still renders its headline', /pd-mini/.test(foldedBaby._html));
dkr._open = null;

/* A panel that has nothing to say takes its divider with it — that is how
   now-playing disappears when the house is quiet rather than leaving an empty
   column with a title in it. */
dkr._config.sections.push({ type: 'nowplaying', key: 'tv', tvs: [{ name: 'Living Room', media_player: 'media_player.tv_off' }] });
dkr._render();
check('now playing renders while music is on',
  dslots['pd-stage'].kids.some((n) => n.dataset.pkey === 'tv'));
const savedLiving = dkr._hass.states['media_player.living'];
dkr._hass.states['media_player.living'] = { state: 'idle', attributes: { app_id: 'music_assistant' } };
dkr._render();
check('a panel with nothing on is dropped entirely, divider and all',
  !dslots['pd-stage'].kids.some((n) => n.dataset.pkey === 'tv'));
dkr._hass.states['media_player.living'] = savedLiving;
dkr._config.sections.pop();
dkr._render();

/* --- zero versus missing --------------------------------------------------- */

const dkz = new DK();
dkz.setConfig({ sections: [{ type: 'climate', key: 'c', thermostat: 'climate.gone', goal: 'climate.gone',
  ring: { min: 60, max: 80 }, graph: {} }] });
dkz._hass = { connected: true, states: {}, callService: () => {} };
dkz._history = {};
const goneHtml = dkz._pnlClimate(dkz._config.sections[0]);
check('a thermostat that has dropped off draws an empty ring, not a ring at zero',
  /no reading/.test(goneHtml) && !/>0°</.test(goneHtml));
check('a graph with no history says which kind of nothing it has',
  /No history yet/.test(goneHtml));
dkz._histErr = 'boom';
check('a recorder that did not answer says so rather than drawing a flat line',
  /Recorder did not answer/.test(dkz._pnlClimate(dkz._config.sections[0])));

/* --- lights: level guard, throttle, optimism ------------------------------- */

check('a light that is off reports no level rather than zero', dcard._lightPct('light.night') === null);
check('a lit light reports its percentage', dcard._lightPct('light.living') === 50);
check('the optimistic level is what the display and the NEXT drag both read', (() => {
  dcard._briOpt['light.living'] = { value: 80, until: Date.now() + 12000 };
  const v = dcard._lightPct('light.living');
  delete dcard._briOpt['light.living'];
  return v === 80;
})());
check('the optimistic level expires rather than standing unbacked', (() => {
  dcard._briOpt['light.living'] = { value: 80, until: Date.now() - 1 };
  const v = dcard._lightPct('light.living');
  delete dcard._briOpt['light.living'];
  return v === 50;
})());
/* A debounce only fires after the drag stops — the number moves and the room
   does not. The send must lead. */
check('the brightness send leads rather than waiting for the drag to stop', (() => {
  const calls = [];
  const saved = dcard._hass.callService;
  dcard._hass.callService = (d, s, data) => calls.push(data.brightness_pct);
  dcard._briSend = {};
  dcard._lightSetBri('light.living', 40);
  dcard._hass.callService = saved;
  return calls.length === 1 && calls[0] === 40;
})());
check('the brightness send is a throttle, not a debounce',
  deskSrc.includes('THROTTLE, not a debounce') && /150 - gap/.test(deskSrc));

/* The guard is gated on the session, not on the light: a guard that fires at
   noon is one people learn to click through. */
check('the protect guard is silent while the session is not running',
  dcard._protectOf('light.night') === null);
dcard._hass.states['media_player.hatch'] = { state: 'playing', attributes: {} };
check('the protect guard speaks while he is asleep',
  (dcard._protectOf('light.night') || {}).ask === 'Baby is asleep');
check('the guard covers the level, not just the switch',
  deskSrc.includes('covers the LEVEL') && /Set \$\{psEsc\(pcName/.test(deskSrc));
check('a mood never touches a guarded light', /if \(this\._protectOf\(id\)\) return;/.test(deskSrc));
dcard._hass.states['media_player.hatch'] = { state: 'idle', attributes: {} };

/* --- the optimistic setpoint ----------------------------------------------- */

check('the goal reads from the optimistic value, not the round trip', (() => {
  dcard._goalOpt = { id: 'climate.gttc', value: 73, until: Date.now() + 12000 };
  const v = dcard._optGoal('climate.gttc', 70);
  dcard._goalOpt = null;
  return v === 73;
})());
check('a burst of taps sends one call carrying the last value',
  /clearTimeout\(this\._goalSend\)/.test(deskSrc) && /this\._goalSend = setTimeout/.test(deskSrc));
check('the optimistic setpoint expires so a lost call shows the truth',
  /until: Date\.now\(\) \+ 12000/.test(deskSrc));

/* --- what only real data showed -------------------------------------------
 *
 * Each of these passed a hand-written fixture and was wrong against the house.
 */

/* GTTC's window is {time_start, time_end, target_temp, cooling_temp}, not the
   {start, heat_temp, cool_temp} shape a reasonable person would guess. The
   guess produced no error — the branch fell through and the panel printed
   "HVAC is cooling" forever instead of the window. */
check('the climate note reads GTTC\'s real schedule-entry shape', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.gttc', graph: {} }] });
  d._hass = { states: { 'climate.gttc': { state: 'cool', attributes: { temperature: 74,
    current_schedule_entry: { time_start: '06:00', time_end: '17:59', target_temp: 71, cooling_temp: 74 } } } } };
  return d._climateNote(d._config.sections[0], 'cooling') === 'Holding the 6:00 AM–5:59 PM window. 71° heat / 74° cool.';
})());
check('the climate note still reads the generic shape', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.g', graph: {} }] });
  d._hass = { states: { 'climate.g': { state: 'heat', attributes: {
    current_schedule_entry: { start: '8:00 PM', heat_temp: 68, cool_temp: 70 } } } } };
  return /Holding the 8:00 PM window\. 68° heat \/ 70° cool\./.test(d._climateNote(d._config.sections[0], 'heating'));
})());

/* An idle MA player keeps its media_title and artwork for hours. Reading the
   attribute without the state grows a now-playing row in a silent house. */
check('an idle player with a stale title reads as nothing playing', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'music', key: 'm', default_player: 'media_player.lr',
    players: [{ entity: 'media_player.lr', name: 'Living Room' }] }] });
  d._hass = { states: { 'media_player.lr': { state: 'idle', attributes: {
    app_id: 'music_assistant', media_title: 'Bluey Theme Tune', media_artist: 'Bluey',
    entity_picture_local: '/api/x.jpg', friendly_name: 'Living Room TV' } } } };
  const html = d._pnlMusic(d._config.sections[0]);
  return /Nothing playing/.test(html) && !/Bluey Theme Tune/.test(html) && !/\/api\/x\.jpg/.test(html);
})());
/* The MA mirror answers to the SOURCE DEVICE's name — the living room speaker
   is "Living Room TV", which is both wrong and confusing beside a TV row. */
check('a room is named by config, not by the MA mirror\'s friendly name', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'music', key: 'm', default_player: 'media_player.lr',
    players: [{ entity: 'media_player.lr', name: 'Living Room' }] }] });
  d._hass = { states: { 'media_player.lr': { state: 'idle', attributes: { friendly_name: 'Living Room TV' } } } };
  const html = d._pnlMusic(d._config.sections[0]);
  return /Living Room</.test(html) && !/Living Room TV/.test(html);
})());

/* A chip that asked for a value and did not get one is a question with no
   answer. GTTC's active_preset is null whenever it picks one situationally. */
check('a chip with no answer is dropped rather than printing its label', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.g', graph: {},
    chips: [{ name: 'Running:', source: 'schedule_preset' }, { name: 'Season:', entity: 'select.s', show_state: true }] }] });
  d._hass = { states: { 'climate.g': { state: 'cool', attributes: {} }, 'select.s': { state: 'Cooling', attributes: {} } } };
  const html = d._climateChips(d._config.sections[0]);
  return !/Running:/.test(html) && /Season: Cooling/.test(html);
})());

/* --- a sheet can host one of our own sections ------------------------------ */

check('a sheet can host a section, not only a foreign card', (() => {
  const d = new DK();
  d.setConfig({
    sections: [{ type: 'lights', key: 'lights', sheet_only: true,
      lights: [{ entity: 'light.a', name: 'Living Room' }],
      moods: [{ name: 'All off', set: {}, off: ['light.a'] }] }],
    sheets: { lights: { title: 'Lights', section: 'lights' } },
  });
  d._hass = { states: { 'light.a': { state: 'on', attributes: { brightness: 128 } } } };
  d._sheet = 'lights';
  const html = d._sheetHtml([]);
  return /pd-lrow/.test(html) && /All off/.test(html);
})());
check('a sheet_only section takes no column on the stage', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'lights', key: 'lights', sheet_only: true, lights: [] }] });
  return d._zone('stage').length === 0;
})());
/* The chrome already names itself beside the close button — a second title
   printed the name twice on the phone and would here too. */
check('a section hosted in a sheet draws no header of its own', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'lights', key: 'lights', sheet_only: true, title: 'Lights',
    lights: [{ entity: 'light.a', name: 'Living Room' }] }],
    sheets: { lights: { title: 'Lights', section: 'lights' } } });
  d._hass = { states: { 'light.a': { state: 'off', attributes: {} } } };
  d._sheet = 'lights';
  const html = d._sheetHtml([]);
  /* Visible text only — the accessible name on the dialog is not a heading. */
  return (html.match(/>Lights</g) || []).length === 1 && !/pd-ph/.test(html);
})());
check('a hosted section shows everything, having nothing to fold against',
  /\.pd-sheet-body \.pd-xtra \{ display: flex/.test(dks));

/* --- scrub: the readout has to be REACHABLE, not merely present ------------ */

check('the night rail carries a crosshair inside its scrub box', (() => {
  const rail = dkr._nightRail({}, { from: 1, to: 2, settledAt: 1, events: [], active: false }, true, null);
  return /data-scrub="night"[\s\S]*?pd-cross/.test(rail);
})());
/* Regression: the rail is 26px tall and its caption belongs in the header
   above it, so a readout lookup confined to the scrub box finds nothing and
   returns early — a rail that is wired and silently never scrubs. */
check('the night rail readout sits outside the scrub box', (() => {
  const rail = dkr._nightRail({}, { from: 1, to: 2, settledAt: 1, events: [], active: false }, true, null);
  const box = rail.slice(rail.indexOf('data-scrub="night"'));
  return !/data-readout/.test(box) && /data-readout/.test(rail);
})());
check('the scrub falls back to the parent when the readout is not inside',
  /parentNode[\s\S]{0,120}querySelector\("\[data-readout\]"\)/.test(deskSrc));

/* --- the fixed sheet ------------------------------------------------------- */

check('the sheet is sized to the viewport, not to its content',
  /height: calc\(100dvh - var\(--pd-off/.test(dks));
check('the viewport offset is config, not a baked number', (() => {
  const d = new DK();
  d.setConfig({ viewport_offset: 120, sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  const set = {};
  d.style = { setProperty: (k, v) => { set[k] = v; } };
  d._mounted = true;
  d.shadowRoot = { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null };
  d._hass = { states: {}, connected: true };
  d._render();
  return set['--pd-off'] === '120px';
})());

/* --- history windows -------------------------------------------------------- */

/* --- the server earns a panel; the music earns a strip -------------------- */

const srvCfg = {
  name: 'HomeNAS', url: 'http://server/Dashboard',
  status: 'sensor.nas_status', uptime: 'sensor.nas_uptime',
  update_available: 'binary_sensor.nas_update',
  faults: [
    { entity: 'binary_sensor.parity', state: 'on', label: 'Parity', detail: 'invalid', severity: 'critical' },
    { entity: 'sensor.smart', state_not: 'PASSED', label: 'Parity SMART', detail: 'not PASSED', severity: 'warn' },
  ],
  meters: [
    { label: 'Array', entity: 'sensor.array', warn_above: 80, critical_above: 95 },
    { label: 'RAM', entity: 'sensor.ram', warn_above: 85 },
    { label: 'Cache', entity: 'sensor.cache_gone' },
  ],
  stats: [{ label: 'CPU', entity: 'sensor.cpu', unit: '%', digits: 1 }],
  docker: { running: 'sensor.containers' },
  perf: { cpu: 'sensor.cpu' },
};

const dsys = new DK();
dsys.setConfig({
  server: srvCfg,
  sections: [
    { type: 'systems', key: 'sys', title: 'Systems', zone: 'stage',
      devices: [{ name: 'HomeNAS', key: 'nas', icon: 'mdi:server' },
                { name: 'Jeeves', key: 'floor', icon: 'mdi:robot-vacuum', chip: 'vacuum.j',
                  meters: [{ label: 'Dirty water', entity: 'sensor.dirty', warn_above: 80 }] }] },
    { type: 'nowplaying', key: 'np', title: 'Now playing', zone: 'dock', sheet: 'music' },
    { type: 'music', key: 'music', sheet_only: true, default_player: 'media_player.lr',
      players: [{ entity: 'media_player.lr', name: 'Living Room' }] },
  ],
});
dsys._hass = { states: {
  'sensor.nas_status': { state: 'online', attributes: {} },
  'sensor.nas_uptime': { state: '12 days', attributes: {} },
  'binary_sensor.parity': { state: 'on', attributes: {} },
  'sensor.smart': { state: 'PASSED', attributes: {} },
  'sensor.array': { state: '85.8', attributes: {} },
  'sensor.ram': { state: '41.2', attributes: {} },
  'sensor.cpu': { state: '3.1', attributes: {} },
  'sensor.containers': { state: '4 of 11', attributes: {} },
  'sensor.dirty': { state: '10', attributes: {} },
  'vacuum.j': { state: 'docked', attributes: {} },
  'binary_sensor.nas_update': { state: 'off', attributes: {} },
  'media_player.lr': { state: 'idle', attributes: { app_id: 'music_assistant', media_title: 'stale', friendly_name: 'Living Room TV' } },
} };
dsys._history = {};

check('the server block is watched, not just the sections',
  dsys._watched.includes('sensor.array') && dsys._watched.includes('sensor.cpu')
  && dsys._watched.includes('binary_sensor.parity'));

const sysHtml = dsys._pnlSystems(dsys._config.sections[0]);
check('systems on the stage names the server and its uptime',
  /HomeNAS/.test(sysHtml) && /12 days/.test(sysHtml));
check('systems draws a bar per meter', (sysHtml.match(/pd-mbar/g) || []).length === 3);
check('a meter with no reading draws an empty track, never a bar at zero', (() => {
  const cache = sysHtml.slice(sysHtml.indexOf('Cache'));
  const row = cache.slice(0, cache.indexOf('</div>', cache.indexOf('pd-mv2')));
  return /pd-mbar"><\/span>/.test(row) && /—/.test(row);
})());
check('a meter over its warn line colours, one under it does not',
  /width:85.8%;background:var\(--ps-warn\)/.test(sysHtml)
  && /width:41.2%;background:var\(--ps-cool\)/.test(sysHtml));
check('only the firing server faults are listed',
  /Parity<\/div>/.test(sysHtml) && !/Parity SMART/.test(sysHtml));
check('the fault chip counts and colours by the worst severity',
  /pd-chip bad/.test(sysHtml) && /1 fault/.test(sysHtml));
check('the CPU trend rides the existing history fetch',
  dsys._historyEntities().includes('sensor.cpu'));
check('the other systems devices are secondary, not absent',
  /Jeeves/.test(sysHtml) && sysHtml.indexOf('HomeNAS') < sysHtml.indexOf('Jeeves'));
check('a systems panel with no server block falls back rather than rendering blank', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'systems', key: 's', zone: 'stage',
    devices: [{ name: 'Jeeves', icon: 'mdi:robot-vacuum', chip: 'vacuum.j' }] }] });
  d._hass = { states: { 'vacuum.j': { state: 'docked', attributes: {} } } };
  return /Jeeves/.test(d._pnlSystems(d._config.sections[0]));
})());
check('a healthy server says so rather than showing an empty list', (() => {
  dsys._hass.states['binary_sensor.parity'] = { state: 'off', attributes: {} };
  const h = dsys._pnlSystems(dsys._config.sections[0]);
  dsys._hass.states['binary_sensor.parity'] = { state: 'on', attributes: {} };
  return /pd-chip good/.test(h) && /Healthy/.test(h) && /Nothing wrong with HomeNAS/.test(h);
})());

const npHtml = dsys._dockNowplaying(dsys._config.sections[1]);
check('the docked now-playing draws no transport when nothing plays',
  /pd-npbar idle/.test(npHtml) && !/data-mp=/.test(npHtml));
check('an idle player\'s stale title stays out of the dock', !/stale/.test(npHtml));
check('the idle strip still opens the music sheet', /data-sheet="music"/.test(npHtml));
dsys._hass.states['media_player.lr'] = { state: 'playing', attributes: {
  app_id: 'music_assistant', media_title: 'Dance Mode', media_artist: 'Bluey', entity_picture_local: '/api/a.jpg' } };
const npLive = dsys._dockNowplaying(dsys._config.sections[1]);
check('the docked now-playing carries the track and a transport',
  /Dance Mode/.test(npLive) && /data-mp="playpause"/.test(npLive) && /pd-tb/.test(npLive));
check('the docked now-playing names the room from config',
  /Living Room</.test(npLive) && !/Living Room TV/.test(npLive));
check('the docked artwork uses the same-origin proxy', /\/api\/a\.jpg/.test(npLive));

/* --- what only a screenshot showed --------------------------------------- */

/* Six cells sharing one flex row came out ~72px each on a 1440 desktop and
   truncated every label to "LIVIN…" / "Ligh…". A label that has lost the word
   is not a smaller label, it is a missing one. */
check('the dock strips wrap rather than squeezing their labels', (() => {
  const rooms = /\.pd-rstrip \{[^}]*\}/.exec(dks)[0];
  const quick = /\.pd-qstrip \{[^}]*\}/.exec(dks)[0];
  return /display: grid/.test(rooms) && /auto-fit/.test(rooms) && /minmax\(/.test(rooms)
    && /display: grid/.test(quick) && /auto-fit/.test(quick) && /minmax\(/.test(quick);
})());
check('a dock cell no longer fights its neighbours for width',
  !/\.pd-rc \{[^}]*flex: 1;/.test(dks) && !/\.pd-qt \{[^}]*flex: 1;/.test(dks));

/* Uncapped it grew to ~340px — a 24h trend line taking a third of the screen
   height, which is not what the climate panel is about. */
check('the temperature graph stretches but is capped',
  /\.pd-graph \{[^}]*flex: 1 1 auto;[^}]*max-height: 240px/.test(dks));

/* The chip already carries how long he has been up. */
check('the status line does not repeat the awake time the chip carries', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'nursery', key: 'baby', hatch: 'media_player.h', door: 'binary_sensor.d' }] });
  d._nursery = {};
  const line = d._nurseryStatus({}, null,
    { wakeWindowMin: 120, wakeSince: Date.parse('2026-08-08T11:47:00'), bedMean: 1146 }, null, Date.now());
  return /Since 11:47/.test(line) && !/2h/.test(line) && /usually down/.test(line);
})());
check('a live session still names its own elapsed time', (() => {
  const d = new DK();
  d.setConfig({ sections: [{ type: 'nursery', key: 'baby', hatch: 'media_player.h', door: 'binary_sensor.d' }] });
  const now = Date.parse('2026-08-08T15:00:00');
  d._nursery = {};
  const live = { from: now - 3600000, settledAt: now - 3000000, active: true };
  return /asleep/.test(d._nurseryStatus({}, live, {}, null, now));
})());

/* Weather states are slugs with no separator, so the generic humaniser could
   only capitalise them: "Partlycloudy". */
check('weather states read as words, not as slugs', (() => {
  const d = new DK();
  d.setConfig({ weather: 'weather.w', sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  d._hass = { states: { 'weather.w': { state: 'partlycloudy', attributes: { temperature: 90 } } } };
  const html = d._zoneWeather();
  return /Partly cloudy/.test(html) && !/Partlycloudy/.test(html);
})());
check('an unmapped weather state still falls back to the humaniser', (() => {
  const d = new DK();
  d.setConfig({ weather: 'weather.w', sections: [{ type: 'quick', key: 'q', tiles: [] }] });
  d._hass = { states: { 'weather.w': { state: 'sunny', attributes: { temperature: 90 } } } };
  return /Sunny/.test(d._zoneWeather());
})());

check('the desk adds no history call that could forget end_time',
  !/history\/period\//.test(deskSrc));

globalThis.document = savedDoc2;


}


/* ======================== weather motion ========================
   The effect rides .ps-ground, which _mount builds once and no patch ever
   rewrites. Two things have to hold or it is silently dead: the paint has to
   be CALLED (a method can be complete and never invoked — _bindScrub sat
   written and uninvoked through three releases), and a condition with no
   effect must clear the attribute rather than leave the last one running. */

const wxSrc = fs.readFileSync(new URL('../src/78b-shell-weather.js', import.meta.url), 'utf8');
const coreSrc = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');

check('the weather paint is actually called from the render tail',
  /this\._paintWxFx\(\);/.test(coreSrc));
check('weather_fx joins the watched set, being top-level and not a section',
  /push\(\(c\.weather_fx \|\| \{\}\)\.entity\)/.test(coreSrc));

function wxGround() {
  const el = {
    dataset: {}, _st: {},
    hasAttribute: (n) => n === 'data-wx' && el.dataset.wx !== undefined,
    removeAttribute: (n) => { if (n === 'data-wx') delete el.dataset.wx; },
    style: {
      setProperty: (k, v) => { el._st[k] = String(v); },
      getPropertyValue: (k) => el._st[k] || '',
    },
  };
  return el;
}
function wxPaint(cfg, states) {
  const sh = new SH();
  const g = wxGround();
  sh.shadowRoot = { querySelector: (q) => (q === '.ps-wxfx' ? g : null) };
  sh._config = { sections: [], weather_fx: cfg };
  sh._hass = { states: states || {} };
  sh._paintWxFx();
  return g;
}
const WXE = 'weather.home';
const wxSt = (s) => ({ [WXE]: { state: s, attributes: {} } });

check('rain draws rain', wxPaint({ entity: WXE }, wxSt('rainy')).dataset.wx === 'rain');
check('pouring gets its own heavier tile', wxPaint({ entity: WXE }, wxSt('pouring')).dataset.wx === 'pour');
check('a thunderstorm draws the flash, not just rain',
  wxPaint({ entity: WXE }, wxSt('lightning-rainy')).dataset.wx === 'storm');
check('snow draws snow', wxPaint({ entity: WXE }, wxSt('snowy')).dataset.wx === 'snow');

/* Zero-versus-missing, one level out: a clear sky, an unreporting provider and
   no config at all must all draw NOTHING, and none of them may draw a stand-in. */
check('a clear sky draws nothing at all',
  wxPaint({ entity: WXE }, wxSt('sunny')).dataset.wx === undefined);
check('clear night draws nothing either',
  wxPaint({ entity: WXE }, wxSt('clear-night')).dataset.wx === undefined);
check('cloudy is deliberately unmapped — it is on almost always',
  wxPaint({ entity: WXE }, wxSt('cloudy')).dataset.wx === undefined);
check('an unavailable provider draws nothing rather than a clear sky',
  wxPaint({ entity: WXE }, wxSt('unavailable')).dataset.wx === undefined);
check('a missing entity draws nothing', wxPaint({ entity: WXE }, {}).dataset.wx === undefined);
check('no weather_fx block draws nothing', wxPaint(undefined, wxSt('rainy')).dataset.wx === undefined);

check('the weather clearing up takes the rain away with it', (() => {
  const sh = new SH();
  const g = wxGround();
  sh.shadowRoot = { querySelector: () => g };
  sh._config = { sections: [], weather_fx: { entity: WXE } };
  sh._hass = { states: wxSt('rainy') };
  sh._paintWxFx();
  if (g.dataset.wx !== 'rain') return false;
  sh._hass = { states: wxSt('sunny') };
  sh._paintWxFx();
  return g.dataset.wx === undefined;
})());

check('force: previews a condition the sky is not doing',
  wxPaint({ entity: WXE, force: 'rainy' }, wxSt('sunny')).dataset.wx === 'rain');
check('strength is clamped, so no config can paint the column out',
  wxPaint({ entity: WXE, strength: 8 }, wxSt('rainy'))._st['--ps-wxstr'] === '1.5');
check('a non-numeric strength falls back to full rather than to nothing',
  wxPaint({ entity: WXE, strength: 'loud' }, wxSt('rainy'))._st['--ps-wxstr'] === '1');

/* The stylesheet half. A tile that does not travel exactly one tile height
   cannot loop seamlessly, so the 200px pairing is asserted, not assumed. */
check('the effect layer carries both precipitation layers', /\.ps-wxfx::before, \.ps-wxfx::after/.test(shs));
check('the fall keyframe travels exactly one tile height',
  /@keyframes ps-wxfall \{\s*from \{ transform: translate3d\(0, -200px, 0\); \}/.test(shs));
check('every rain tile is 200px tall, so the loop cannot jump',
  (shs.match(/--ps-wx-[a-z]+-(near|far)-size: \d+px 200px;/g) || []).length === 6);
check('the drops are discrete, not a repeating-linear-gradient hatch',
  shs.includes('--ps-wx-rain-near:') && !/--ps-wx[^;]*repeating-linear-gradient/.test(shs));
check('reduced motion stops the weather, not just transitions',
  /\.ps-wxfx, \.ps-wxfx::before, \.ps-wxfx::after \{ animation: none !important; \}/.test(shs));

/* The column blurs its backdrop by 26px, so an effect BEHIND it is invisible.
   This is the assertion that a mockup without frosted glass cannot make. */
check('the effect sits in front of the glass, not behind it',
  /\.ps-wxfx \{[^}]*z-index: 6/.test(shs));
check('and under the dock, the scrim and the sheets',
  /\.ps-scrim \{[^}]*z-index: 8/.test(shs) && /\.ps-dockwrap \{[^}]*z-index: 7/.test(shs));
check('the effect layer is mounted once, in the skeleton',
  /<div class="ps-wxfx"><\/div>/.test(coreSrc));
check('it never eats a tap', /\.ps-wxfx \{[^}]*pointer-events: none/.test(shs));
check('an unmapped condition has no rule to match', !/data-wx="cloudy"/.test(shs));
check('the condition map is keyed on HA states, not invented ones',
  /const PS_WXFX = \{/.test(wxSrc) && /"lightning-rainy": "storm"/.test(wxSrc));


/* ---------------------------------------------------------------------------
   health — THE METER, and the four states.

   The fourth state is the one that matters: a missing reading draws NO TRACK
   AT ALL. An empty rail is a claim that the number is low, which is the
   zero-vs-missing rule arriving at a new surface. The same holds for a band
   that does not exist yet, which is what lets the section ship before the
   capture layer that will produce the bands.
   --------------------------------------------------------------------------- */
const { healthMeter: psHealthMeterFn, hmDur: psHmDurFn, hmDomain: psHmDomainFn } = SH.helpers;

check('a meter with no reading draws no track at all',
  !/ps-hmt/.test(psHealthMeterFn({ label: 'VO2 max', value: null, band: { lo: 40, hi: 50 } })));
check('a meter with no reading says so',
  /No reading/.test(psHealthMeterFn({ label: 'VO2 max', value: null })));
check('a value with no band ALSO draws no track',
  !/ps-hmt/.test(psHealthMeterFn({ label: 'FTP', value: 200 })));
/* A missing READING is captioned; a missing BAND is silent. Before the capture
   layer exists every meter lacks a band, and captioning each one put eleven
   identical grey lines down the section on the first live render. */
check('a value with no band says nothing at all',
  !/No band/.test(psHealthMeterFn({ label: 'FTP', value: 200 })));
check('a value with no band still shows the value',
  /200/.test(psHealthMeterFn({ label: 'FTP', value: 200 })));
check('a value with a band draws the track',
  /ps-hmt/.test(psHealthMeterFn({ label: 'Resting', value: 59, band: { lo: 55, hi: 63 } })));

const mtrIn = psHealthMeterFn({ label: 'Resting', value: 59, band: { lo: 55, hi: 63 } });
const mtrLow = psHealthMeterFn({ label: 'Asleep', value: 5.6, band: { lo: 6.8, hi: 8.2 } });
const mtrHiBad = psHealthMeterFn({ label: 'Resting', value: 70, band: { lo: 55, hi: 63 } });
const mtrHiOk = psHealthMeterFn({ label: 'HRV', value: 44, band: { lo: 26, hi: 38 }, hiOk: true });
check('in band carries no modifier class', /class="ps-hmd "/.test(mtrIn));
check('below the band is amber', /ps-hmd out/.test(mtrLow));
check('above the band is amber when above is a fault', /ps-hmd out/.test(mtrHiBad));
check('above the band is cyan where above is not a fault', /ps-hmd high/.test(mtrHiOk));
check('a questionable value is grey, never green',
  /ps-hmd q/.test(psHealthMeterFn({ label: 'Asymmetry', value: 0, band: { lo: 0, hi: 3 }, q: true })));
check('the hearing band is a ceiling, filled from the floor',
  /ps-hmb cap[^>]*left:0%/.test(psHealthMeterFn({
    label: 'Sound', value: 76, band: { lo: 40, hi: 80, dlo: 40, dhi: 105 }, cap: true })));

// decimal hours are not a duration anybody reads
check('5.61 hours reads as 5h 37m', psHmDurFn(5.61) === '5h 37m');
check('under an hour drops the hours', psHmDurFn(0.84) === '50m');
check('a missing duration is a dash, never 0m', psHmDurFn(null) === '—');
// a band with no explicit domain gets one, so config stays small
check('a bare band lands in the middle third', (() => {
  const d = psHmDomainFn({ lo: 55, hi: 63 });
  return d.lo === 47 && d.hi === 71;
})());
check('a nonsense band yields no domain, and therefore no track',
  psHmDomainFn({ lo: 5, hi: 5 }) === null && psHmDomainFn(null) === null);

const hlCfg = {
  type: 'health', key: 'body', title: 'Body',
  sleep_total: 'hae.tot', sleep_deep: 'hae.deep', sleep_core: 'hae.core',
  sleep_rem: 'hae.rem', sleep_awake: 'hae.awake',
  hr_series: 'hae.hr', hrv: 'hae.hrv', resting_hr: 'hae.rhr',
  respiratory: 'hae.resp', walking_hr: 'hae.whr', effort: 'hae.eff',
  load: { steps: 'hae.steps', exercise: 'hae.ex', active: 'hae.act',
          distance: 'hae.dist', flights: 'hae.fl', stand: 'hae.stand' },
  fitness: { ftp: 'sensor.ftp', weight: 'sensor.wt', vo2: 'sensor.vo2' },
};
const hlStates = {
  'hae.tot': { state: '5.61', attributes: {} },
  'hae.deep': { state: '0.84', attributes: {} },
  'hae.core': { state: '3.13', attributes: {} },
  'hae.rem': { state: '1.63', attributes: {} },
  'hae.awake': { state: '0.05', attributes: {} },
  'hae.hrv': { state: '31.36', attributes: {} },
  'hae.rhr': { state: '59', attributes: {} },
  'hae.resp': { state: '18', attributes: {} },
  'hae.whr': { state: '104', attributes: {} },
  'hae.steps': { state: '4817', attributes: {} },
  'hae.ex': { state: '39', attributes: {} },
  'hae.act': { state: '264.41', attributes: {} },
  'hae.dist': { state: '2.33', attributes: {} },
  'hae.fl': { state: '7', attributes: {} },
  'hae.stand': { state: '6', attributes: {} },
  'hae.eff': { state: '5.2', attributes: {} },
  'sensor.ftp': { state: '200', attributes: {} },
  'sensor.wt': { state: '70.31', attributes: {} },
  'sensor.vo2': { state: 'unknown', attributes: {} },
};
const mkHl = (over, bands) => {
  const s = new SH();
  s.setConfig({ sections: [{ ...hlCfg, bands: bands || {} }] });
  s._hass = { states: { ...hlStates, ...(over || {}) }, user: { id: 'u1', name: 'Alex' } };
  /* All ~235 samples carry one upload timestamp, so the trace is plotted by
     index; the fixture gives them near-identical times on purpose. */
  s._history = { 'hae.hr': [60, 58, 57, 59, 62, 88, 104].map((v, i) => ({ t: 1000 + i, s: String(v) })) };
  return s;
};
const hlSec = { ...hlCfg, bands: {} };
const hl = mkHl()._secHealth(hlSec);
check('the Body face is a door, and says so', /ps-dv/.test(hl)
  && /data-mode="health"/.test(hl) && !/ps-cv/.test(hl));

check('setConfig accepts a health section', (() => {
  try { new SH().setConfig({ sections: [hlCfg] }); return true; } catch (e) { return false; }
})());

/* ---- the collapsed face is now a DOOR, and holds nothing else ------------ */
check('the collapsed face carries exactly three meters',
  hl.split('class="ps-hm"').length - 1 === 3);
check('the collapsed chip carries the load, not the verdict', /39m active/.test(hl));
check('the collapsed chip never claims a roll-up', !/all in band/i.test(hl));
/* The blocks moved into the mode. A face that still carried them would be a
   stub of the app sitting beside the app - the argument that dropped the
   Systems row's chevron, which is why this one has none either. */
check('the collapsed face has no expanded body at all', !/ps-xtra/.test(hl));
check('the header is a door into the mode, not a toggle',
  /data-mode="health"/.test(hl) && !/data-open="body"/.test(hl));
check('a mode door draws no chevron', !/ps-cv/.test(hl));

/* ---- the pages ----------------------------------------------------------- */
const hlM = mkHl();
const pgToday = hlM._hpToday(hlSec);
const pgSleep = hlM._hpSleep(hlSec);
const pgHeart = hlM._hpHeart(hlSec);
const pgFit = hlM._hpFitness(hlSec);

check('every page key has a renderer, and every renderer a page', (() => {
  const keys = hlM._hlPages().map((p) => p.key).sort().join(',');
  return keys === 'fitness,heart,sleep,today';
})());
/* A page with nothing behind it gets no dock slot, so an install with no
   Garmin degrades to three pages rather than to one empty one. */
check('a page with no data gets no slot', (() => {
  const s = mkHl({ 'sensor.ftp': { state: 'unknown', attributes: {} },
    'sensor.wt': { state: 'unknown', attributes: {} } });
  return !s._hlPages().some((p) => p.key === 'fitness');
})());

/* THE RING RULE: a horseshoe only where the goal is his. */
/* 'ps-hring' is also a prefix of the CONTAINER's 'ps-hrings', so a bare
   substring count answers 4 for three rings. */
check('Today draws its three rings', (() => {
  const n = pgToday.split('class="ps-ring ps-hring"').length - 1;
  return n === 3 && /kcal move/.test(pgToday) && /exercise/.test(pgToday) && /stand/.test(pgToday);
})());
/* Exercise is routinely OVER its goal, and "39 against a 30 minute goal" is the
   whole message on that ring - a ring clamped at 100% throws it away. The
   marker has to be read off the EXERCISE ring specifically: the move ring's
   marker sits at 495 (a goal not yet reached is a full-scale marker) and a
   loose match finds that one first. */
check('an overshot goal keeps its marker inside the ring', (() => {
  const ex = pgToday.split('class="ps-ring ps-hring"').find((c) => /exercise/.test(c));
  const m = ex && ex.match(/<line[^>]*transform="rotate\(([-\d.]+)/);
  const arc = ex && ex.match(/stroke-dasharray="([\d.]+) ([\d.]+)"[^>]*\n?[^>]*stroke-dashoffset/);
  return /exercise goal met/.test(pgToday) && m && parseFloat(m[1]) < 495 && parseFloat(m[1]) > 135;
})());
check('a ring with no reading draws a dash, never a zero arc', (() => {
  const s = mkHl({ 'hae.act': { state: 'unknown', attributes: {} } });
  const t = s._hpToday(hlSec);
  return />—<\/b><small>kcal move/.test(t);
})());
check('Heart and Fitness draw no rings at all',
  !/ps-hring/.test(pgHeart) && !/ps-hring/.test(pgFit));
check('the movement meters say why they carry no bands',
  /ps-hmg/.test(pgToday) && /carry no bands on purpose/.test(pgToday));

check('the sleep ring is three arcs, not one', (() => {
  const arcs = (pgSleep.split('stroke-dashoffset').length - 1);
  return arcs === 3 && /var\(--ps-deep\)/.test(pgSleep) && /var\(--ps-cool\)/.test(pgSleep);
})());
/* Naming the marker "goal" while it is his own average would be the ring
   mistake all over again, so it says which one it is. */
check('the sleep marker says what it is', /your target, until seven nights/.test(pgSleep));
check('with a band the sleep marker changes its claim',
  /middle of your own range/.test(mkHl(null, { asleep: { lo: 6.8, hi: 8.2 } })
    ._hpSleep({ ...hlCfg, bands: { asleep: { lo: 6.8, hi: 8.2 } } })));
check('the stage bar is drawn', /ps-hstage/.test(pgSleep));

/* Apple publishes four totals and no times. Any window would be invented -
   and the invented one disagreed with its own reading, twice. */
check('no sleep window is ever printed', !/→/.test(pgSleep) && !/→/.test(hl));
check('sleep efficiency is nowhere in the mode',
  ![pgToday, pgSleep, pgHeart, pgFit].some((p) => /efficien/i.test(p)));
check('the trace carries no tick labels', !/ps-axl|11 PM|6:41/.test(pgSleep));
check('the trace says it is not to scale in time', /not to scale in time/.test(pgSleep));
check('the trace is drawn from x=0, by index', /points="0\.0,/.test(pgSleep));
/* Painted before the fill, the gradient covers it and the page ships with an
   invisible reference - which is what the mockup's first screenshot caught.
   indexOf('<line') is not enough: it matches <linearGradient. */
check('the resting line is painted after the fill', (() => {
  /* Scoped to the TRACE. The sleep ring above it carries a goal marker that is
     also a <line>, and it sits before the polygon - so an unscoped search
     answers about the wrong element and fails for the wrong reason. */
  const tr = pgSleep.slice(pgSleep.indexOf('<svg class="ps-htrace"'));
  const poly = tr.indexOf('<polygon');
  const line = tr.indexOf('<line ');
  return poly > -1 && line > poly;
})());
check('the trace is on Heart as well as Sleep', /ps-htrace/.test(pgHeart));
check('Heart never prints a high/low pair off one sample',
  /No daily high and low/.test(pgHeart));

check('an unknown VO2 max draws no track and no zero',
  /VO2 max<\/div><div class="ps-hmv none">—<\/div><div class="ps-hmn">No reading/
    .test(pgFit.replace(/\n\s*/g, '')));
check('a blank VO2 beside a live FTP names the cause', /Garmin offline/.test(pgFit));
check('no page is papered with band captions',
  ![pgToday, pgSleep, pgHeart, pgFit].some((p) => /No band yet/.test(p)));

/* Gait and hearing were dropped outright, not hidden behind a flag - a
   renderer nothing calls is the "_bindScrub defined and never invoked" shape. */
check('gait and hearing are gone from the source',
  !/_hlWalking|_hlHearing/.test(fs.readFileSync(new URL('../src/78c-shell-health.js', import.meta.url), 'utf8')));

/* ---- the chip per page --------------------------------------------------- */
check('each page chip carries a derived state, not a reading', (() => {
  const c = (k) => hlM._hlPageChip(hlSec, { key: k });
  return /1 of 3 goals/.test(c('today')) && /1h 53m under/.test(c('sleep'));
})());
/* THE ONE THAT KEEPS COMING BACK. The first live render put "31 ms HRV" above
   an HRV meter reading 31, "200 W FTP" above an FTP meter reading 200, and
   "4,817 steps" above a Steps meter - the same duplication as the weather
   hero, the desk's "Up 2h 0m" and this section's own first sentence. A chip
   must not print a number its page is already showing at size. */
check('no page chip repeats a number its own page prints', (() => {
  const pages = { today: pgToday, sleep: pgSleep, heart: pgHeart, fitness: pgFit };
  return Object.entries(pages).every(([k, body]) => {
    const chip = hlM._hlPageChip(hlSec, { key: k });
    const nums = (chip.match(/\d[\d,.]*/g) || []).filter((n) => n.replace(/\D/g, '').length > 1);
    /* Strip the chip's own text out of the body first, then look for the
       number anywhere else on the page. */
    return nums.every((n) => !body.replace(chip, '').includes(n));
  });
})());
/* With no bands there is no verdict to give, so Heart carries no chip rather
   than one filled with a placeholder word. */
check('a page with no derived fact carries no chip',
  hlM._hlPageChip(hlSec, { key: 'heart' }) === '');
check('with bands the heart chip gives a verdict', (() => {
  const b = { hrv: { lo: 26, hi: 38 }, resting_hr: { lo: 55, hi: 63 } };
  return /All in range/.test(mkHl(null, b)._hlPageChip({ ...hlCfg, bands: b }, { key: 'heart' }));
})());
/* The rings carry what has been done; the caption carries what is left, which
   is the one figure a ring cannot show. */
check('the Today caption counts down rather than restating the rings',
  /236<\/b> kcal to go/.test(pgToday) && /exercise goal met/.test(pgToday)
    && !/264 of 500/.test(pgToday));
/* A small ring's label is wider than the chord it would sit on, so it lives
   under the ring. Inside, it landed on the stroke. */
check('a small ring wears its label outside',
  /ps-hrsl">EXERCISE|ps-hrsl">exercise/.test(pgToday)
    && !/ps-rv sm"><b>39m<\/b><small>/.test(pgToday));

/* ---- the sentence -------------------------------------------------------- */
check('with no bands there is no sentence', !/ps-hsyn/.test(hl));
const hlBands = { asleep: { lo: 6.8, hi: 8.2 }, hrv: { lo: 26, hi: 38 }, resting_hr: { lo: 55, hi: 63 } };
const hlB = mkHl(null, hlBands)._secHealth({ ...hlCfg, bands: hlBands });
check('a short night reads as short', /Short night/.test(hlB));
check('in-band recovery reads as recovered', /fully recovered/.test(hlB));
check('the banded collapsed face draws its tracks', /ps-hmt/.test(hlB));

// the section disappears rather than drawing a band of dashes
check('a section with nothing to say renders nothing', (() => {
  const s = new SH();
  s.setConfig({ sections: [hlCfg] });
  s._hass = { states: {} };
  return s._secHealth(hlSec) === '';
})());

// the recorder failing and the recorder being empty are different facts
check('a recorder failure says so rather than showing an empty graph', (() => {
  const s = mkHl(); s._histErr = 'nope'; s._history = {};
  return /Recorder did not answer/.test(s._hpSleep(hlSec));
})());
check('no samples yet is its own message', (() => {
  const s = mkHl(); s._history = {};
  return /No samples yet/.test(s._hpSleep(hlSec));
})());

// every entity the section reads must repaint it
check('health entities land in the watched set', (() => {
  const s = mkHl();
  return ['hae.tot', 'hae.hrv', 'hae.steps', 'hae.stand', 'hae.eff', 'sensor.ftp']
    .every((id) => s._watched.includes(id));
})());
check('the trace rides the existing history fetch', mkHl()._historyEntities().includes('hae.hr'));

/* ---- the mode renders, and its dock is its own ---------------------------- */
/* The default document stub has no dataset, so _patchSections cannot key a
   node against it. Installed here and restored below, the same way the
   systems-mode block does it. */
const savedDocHl = globalThis.document;
globalThis.document = { createElement: () => new MiniNode() };
const hlSlots = {};
const mkHlSlot = (id) => (hlSlots[id] = hlSlots[id] || new MiniNode());
const hlr = new SH();
hlr.setConfig({
  dock: [{ icon: 'mdi:home-variant', name: 'Home', link: '/x' },
         { icon: 'mdi:heart-pulse', name: 'Body', mode: 'health' }],
  sections: [{ ...hlCfg, bands: {} }],
});
hlr._hass = { states: hlStates, user: { id: 'u1', name: 'Alex' } };
hlr._history = { 'hae.hr': [60, 58, 62].map((v, i) => ({ t: 1000 + i, s: String(v) })) };
hlr.shadowRoot = {
  getElementById: (id) => (["ps-stat", "ps-col", "ps-sheetslot", "ps-dockwrap"].includes(id) ? mkHlSlot(id) : null),
  querySelector: () => null,
  querySelectorAll: () => [],
};
hlr._mounted = true;
hlr._mode = 'health';
hlr._render();
check('health mode replaces the greeting with the page name',
  /Body/.test(hlSlots['ps-stat']._html) && /Today/.test(hlSlots['ps-stat']._html));
check('health mode swaps the dock', /data-hldock="sleep"/.test(hlSlots['ps-dockwrap']._html));
check('the health dock leads with Home', /data-hldock="__home"/.test(hlSlots['ps-dockwrap']._html));
check('the health dock is not the systems dock', !/data-sysdock/.test(hlSlots['ps-dockwrap']._html));
check('the page mounts as one keyed node', (() => {
  const kids = mkHlSlot('ps-col').kids;
  return kids.length === 1 && kids[0].dataset.sect === 'hl-today' && kids[0].className === 'ps-sypage';
})());
/* Sharing _page with Systems would land Body on a key belonging to the other
   mode - which resolves to the first page, so it would look like a working
   default rather than a bug. */
check('the two modes keep separate page fields', (() => {
  hlr._page = 'docker';
  hlr._hpage = 'heart';
  hlr._last = null;
  hlr._render();
  return /hl-heart/.test(String(mkHlSlot('ps-col').kids[0].dataset.sect));
})());
check('an empty health config falls back to the house rather than a dead dock', (() => {
  const s = new SH();
  s.setConfig({ dock: [], sections: [{ ...hlCfg, bands: {} }] });
  s._hass = { states: {}, user: { id: 'u1', name: 'Alex' } };
  s._mounted = true;
  s.shadowRoot = { getElementById: () => new MiniNode(), querySelector: () => null, querySelectorAll: () => [] };
  s._mode = 'health';
  s._render();
  return s._mode === null;
})());

/* ---- visible_to ----------------------------------------------------------- */
const mkVis = (user) => { const s = new SH(); s.setConfig({ sections: [] }); s._hass = { states: {}, user }; return s; };
check('no visible_to means everyone', mkVis({ id: 'x', name: 'Sam' })._visible({}) === true);
check('a user id matches', mkVis({ id: 'abc', name: 'Alex' })._visible({ visible_to: ['abc'] }) === true);
check('a name matches, case-insensitively',
  mkVis({ id: 'abc', name: 'Alex' })._visible({ visible_to: ['alex'] }) === true);
check('a bare string is accepted as a one-item list',
  mkVis({ id: 'abc', name: 'Alex' })._visible({ visible_to: 'abc' }) === true);
check('the other person does not match',
  mkVis({ id: 'zzz', name: 'Sam' })._visible({ visible_to: ['abc', 'Alex'] }) === false);
/* Absent hass.user hides rather than shows. Showing a restricted section for
   one frame until the user object lands is the failure that gets noticed. */
check('an absent user hides, it does not show',
  mkVis(undefined)._visible({ visible_to: ['abc'] }) === false);

const visSlots = {};
const mkVisSlot = (id) => (visSlots[id] = visSlots[id] || new MiniNode());
const mkVisShell = (user) => {
  const s = new SH();
  s.setConfig({
    dock: [{ icon: 'mdi:home-variant', name: 'Home', link: '/x' },
           { icon: 'mdi:heart-pulse', name: 'Body', mode: 'health', visible_to: ['abc'] },
           { icon: 'mdi:bell-outline', name: 'Alerts', sheet: 'notifications' }],
    sections: [{ type: 'quick', key: 'q', tiles: [] }, { ...hlCfg, bands: {}, visible_to: ['abc'] }],
  });
  s._hass = { states: hlStates, user };
  s._mounted = true;
  s.shadowRoot = {
    getElementById: (id) => (["ps-stat", "ps-col", "ps-sheetslot", "ps-dockwrap"].includes(id) ? mkVisSlot(id) : null),
    querySelector: () => null, querySelectorAll: () => [],
  };
  return s;
};
const visMine = mkVisShell({ id: 'abc', name: 'Alex' });
visMine._render();
const dockMine = visSlots['ps-dockwrap']._html;
check('his own dock carries the Body button', /name="Body"|>Body</.test(dockMine));
check('his own column carries the section',
  mkVisSlot('ps-col').kids.some((k) => k.dataset.sect === 'body'));

const visHers = mkVisShell({ id: 'zzz', name: 'Sam' });
visHers._last = null;
visHers._render();
check('her dock does not carry the Body button', !/>Body</.test(visSlots['ps-dockwrap']._html));
check('her column has no gap where the section was',
  !mkVisSlot('ps-col').kids.some((k) => k.dataset.sect === 'body'));
/* The handler looks an entry up by index in the UNFILTERED config array, so
   renumbering the buttons would point every slot after a hidden one at its
   neighbour - Alerts would open Body's mode. */
check('hiding a dock entry does not renumber the ones after it',
  /data-dock="2"/.test(visSlots['ps-dockwrap']._html)
    && !/data-dock="1"/.test(visSlots['ps-dockwrap']._html));

globalThis.document = savedDocHl;

// the shape that hides a missing reading, banned at the source
const hlSrc = fs.readFileSync(new URL('../src/78c-shell-health.js', import.meta.url), 'utf8');
check('the health source never defaults a reading to zero',
  !/\?\? 0\)/.test(hlSrc) && !/\) \|\| 0/.test(hlSrc));
check('the health stylesheet has no loose font-size',
  !/font-size:\s*\d/.test(shs.split('health / Body')[1] || ''));


/* ===========================================================================
 * Haptics
 *
 * This block carries the whole feature on its own. `dev/shoot` runs headless
 * Chrome with no companion app and no motor, so a screenshot cannot tell a
 * working haptic from one that never fires — and neither can looking at the
 * phone, because a haptic that does not fire is indistinguishable from a phone
 * that does not do haptics. There is no visible gap and no error. So the event
 * SHAPE is asserted against the companion app's contract, and every firing
 * site is asserted to exist, per the rule that a method can be complete and
 * never called.
 * ======================================================================== */
const HAP = SH.helpers;
const coreSrcH = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
const litSrcH = fs.readFileSync(new URL('../src/76-shell-lights.js', import.meta.url), 'utf8');
const nurSrcH = fs.readFileSync(new URL('../src/75-shell-nursery.js', import.meta.url), 'utf8');
const shrSrcH = fs.readFileSync(new URL('../src/05-shared.js', import.meta.url), 'utf8');

/* The stub window has no dispatchEvent, which is exactly the "no host to feel
   it" case pcHaptic refuses. Give it one and record what it is handed. */
let hFired = [];
const savedWin = globalThis.window;
globalThis.window = Object.assign({}, savedWin, {
  dispatchEvent(ev) { hFired.push(ev); return true; },
});
/* A real-enough Event: the stub above drops its options, and bubbles/composed
   are part of the contract being asserted. */
const savedEventH = globalThis.Event;
globalThis.Event = class { constructor(t, o) { this.type = t; Object.assign(this, o || {}); } };

/* The floor is 40ms and these fire back to back, so every assertion below
   either steps the clock or expects the suppression it is testing. */
const savedNowH = Date.now;
let hClock = 1000000;
Date.now = () => hClock;
const hReset = () => { hFired = []; hClock += 1000; };

hReset();
const hRc = HAP.haptic('selection');
check('a haptic dispatches on window', hRc === true && hFired.length === 1);
check('the event type is "haptic"', hFired[0] && hFired[0].type === 'haptic');
/* Not { hapticType: ... }, not { detail: { ... } }. A bare string. */
check('the detail is a bare string, not an object',
  hFired[0] && hFired[0].detail === 'selection');
check('the event bubbles and is composed',
  hFired[0] && hFired[0].bubbles === true && hFired[0].composed === true);

/* The trap the reference implementation flags: CustomEvent reads better, is
   what every instinct reaches for, and the companion app does not hear it. */
/* The comment warning about CustomEvent names it, so the ban is on CODE:
   every mention in the bundle must sit on a comment line. */
check('the event is built with Event, not CustomEvent',
  /new Event\("haptic"/.test(shrSrcH)
  && src.split('\n').filter((l) => l.includes('new CustomEvent'))
    .every((l) => /^\s*(\*|\/\/|\/\*)/.test(l)));
check('detail is assigned after construction, not passed in',
  /ev\.detail = type;/.test(shrSrcH));

hReset();
check('an unknown haptic type is refused', HAP.haptic('buzz') === false && !hFired.length);
check('all seven companion types are accepted',
  HAP.hapticTypes.length === 7
  && ['success','warning','failure','light','medium','heavy','selection']
    .every((t) => HAP.hapticTypes.includes(t)));

/* The floor is a queue guard, not a nicety: Android does not drop the extras a
   fast drag produces, it queues them, and the buzzing outlives the gesture. */
hReset();
HAP.haptic('light');
const hSecond = HAP.haptic('light');
check('a hSecond haptic inside the rate floor is suppressed',
  hSecond === false && hFired.length === 1);
hClock += 50;
check('past the floor it fires again', HAP.haptic('light') === true && hFired.length === 2);

hReset();
HAP.hapticEnable(false);
check('haptics: false silences the card', HAP.haptic('heavy') === false && !hFired.length);
HAP.hapticEnable(true);
hReset();
check('re-enabling restores it', HAP.haptic('heavy') === true && hFired.length === 1);
check('setConfig wires the opt-out', /pcHapticEnable\(config\.haptics\)/.test(coreSrcH));

/* --- quantising: a continuous control hTicks per STEP, never per event --- */
hReset();
const hHolder = { at: null };
check('the first sample of a gesture is silent',
  HAP.hapticStep(hHolder, 'at', 5, 'selection') === false && !hFired.length);
check('the same step does not re-fire',
  HAP.hapticStep(hHolder, 'at', 5, 'selection') === false && !hFired.length);
hClock += 100;
check('crossing a step fires once',
  HAP.hapticStep(hHolder, 'at', 6, 'selection') === true && hFired.length === 1);
hClock += 100;
hHolder.at = null;
check('resetting the hHolder re-baselines rather than firing',
  HAP.hapticStep(hHolder, 'at', 20, 'selection') === false && hFired.length === 1);

/* A hundred pointer moves across one row must not be a hundred buzzes. */
hReset();
hHolder.at = null;
let hTicks = 0;
for (let p = 1; p <= 100; p++) {
  hClock += 100;                        // well past the floor, so only the
  if (HAP.hapticStep(hHolder, 'at', Math.round(p / 5), 'selection')) hTicks++;
}
check('a full-width brightness sweep hTicks ~20 times, not ~100',
  hTicks > 15 && hTicks < 25);

/* --- the firing sites. A bridge nothing calls feels exactly like no bridge --- */
check('the light row hold fires medium',
  /pcHaptic\("medium"\)[\s\S]{0,200}?_lightOpen/.test(litSrcH));
check('the scrub hold fires medium',
  /scrubbing = true;[\s\S]{0,300}?pcHaptic\("medium"\)/.test(coreSrcH));
check('the nap row hold fires medium',
  /pcHaptic\("medium"\)[\s\S]{0,200}?_openNapEdit/.test(nurSrcH));

check('arming a destructive control fires warning',
  /if \(this\._armed !== k\) \{[\s\S]{0,400}?pcHaptic\("warning"\)/.test(coreSrcH));
check('committing a destructive control fires heavy',
  /pcHaptic\("heavy"\)[\s\S]{0,120}?if \(k === "hold"\)/.test(coreSrcH));

check('the light drag hTicks quantised, not per percent',
  /pcHapticStep\(tick, "at", Math\.round\(v \/ 5\)/.test(litSrcH));
check('the drag resets its tick between gestures',
  /tick\.at = null;/.test(litSrcH));

/* Off the optimistic value: GTTC takes seconds to acknowledge, so a tick
   waiting on the echo lands after the thumb has gone and reads as random. */
check('the climate stepper fires before the service call',
  /pcHaptic\("light"\)[\s\S]{0,200}?this\._goalOpt = \{/.test(coreSrcH));

check('a guard interposing fires warning, not light',
  /if \(guard\) \{ pcHaptic\("warning"\)/.test(litSrcH));
/* Cancelling restores what was really there. Buzzing to confirm that nothing
   happened is how this turns into noise. */
const hLaskBody = (/data-lask[\s\S]{0,700}?this\._render\(\);/.exec(litSrcH) || [''])[0];
check('answering the guard buzzes only on the branch that commits',
  /el\.dataset\.lask === "yes"/.test(hLaskBody)
  && (hLaskBody.match(/pcHaptic\(/g) || []).length === 1);

check('saving a nap correction fires success',
  /pcHaptic\("success"\)[\s\S]{0,200}?_napEditWrite\(\{ start: e\.start, from:/.test(nurSrcH));
/* Both fields clamp to the session, so pressing on at an end changes nothing
   and must say nothing. */
check('a clamped nap step does not buzz',
  /if \(next\.from !== e\.from \|\| next\.to !== e\.to\) pcHaptic\("selection"\)/.test(nurSrcH));
check('the scrub hTicks only once the gesture is owned',
  /if \(scrubbing\) pcHapticStep\(tick, "at"/.test(coreSrcH));

/* THE RULE THIS FEATURE LIVES OR DIES BY. The shell patches on every state
   arrival, so a haptic anywhere in the render path would buzz when the HOUSE
   changes rather than when he touches something — a phone going off in his
   pocket because a light turned on downstairs. Haptics fire in handlers only.
   Walk the render methods by brace matching rather than trusting a regex. */
const bodyOfH = (s, sig) => {
  const i = s.indexOf(sig);
  if (i < 0) return null;
  let d = 0, j = s.indexOf('{', i);
  if (j < 0) return null;
  for (let k = j; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) return s.slice(j, k + 1);
  }
  return null;
};
const hRenderFns = ['_render()', '_patch(', '_patchSections(', '_renderSystems(', '_renderHealth('];
const hRendersClean = hRenderFns.every((sig) => {
  const b = bodyOfH(coreSrcH, sig);
  return b === null || !/pcHaptic/.test(b);
});
check('no haptic fires from the render path', hRendersClean);
check('the render-path rule is found, not vacuous',
  hRenderFns.filter((sig) => bodyOfH(coreSrcH, sig) !== null).length >= 3);

/* Markup is rendered on every patch; a haptic inside a template literal would
   be the render-path bug wearing a different hat. */
check('no haptic is fired from inside markup',
  ![litSrcH, nurSrcH, coreSrcH].some((s) =>
    /\$\{[^}]*pcHaptic/.test(s)));

Date.now = savedNowH;
globalThis.window = savedWin;
globalThis.Event = savedEventH;


/* ============================ people ============================
   The header avatars, the horseshoe on them, and the person sheet behind them.
   Every fixture pins its own clock: a step counter is a per-LOCAL-DAY figure,
   so a test anchored to the wall clock passes all afternoon and fails at
   11pm — the exact trap six nursery fixtures fell into. */
const DAY = 86400000;
const PNOW = new Date(2026, 7, 19, 15, 0, 0).getTime();   // 3:00 PM local
const stepSeries = (spec) => {
  const out = [];
  spec.forEach(([back, samples]) => {
    const base = new Date(PNOW - back * DAY);
    samples.forEach(([hr, v]) => {
      out.push({ t: new Date(base.getFullYear(), base.getMonth(), base.getDate(), hr).getTime(), s: String(v) });
    });
  });
  return out.sort((a, b) => a.t - b.t);
};
const PSERIES = stepSeries([
  [6, [[9, 3000], [20, 8200]]],
  /* A late HealthKit re-sync republishing a LOWER number: the day's total is
     its maximum, and a rule that took the last sample would report 120 steps
     for a six-thousand-step day. */
  [5, [[9, 2000], [20, 6100], [22, 120]]],
  /* 4 days back: nothing reported at all — the phone was off. */
  [3, [[9, 4000], [20, 9400]]],
  [2, [[9, 2500], [20, 7000]]],
  [1, [[9, 3100], [14, 5200], [20, 7600]]],
  [0, [[9, 2200], [14, 6676]]],
]);

check('a daily-resetting counter is read as the day MAXIMUM, not its last sample',
  (() => {
    const d = SH.helpers.stepDays(PSERIES, { now: PNOW, days: 7 });
    return d.length === 7 && d[0].steps === 8200 && d[1].steps === 6100 && d[5].steps === 7600;
  })());
check('a day nothing was reported stays null, never zero',
  (() => SH.helpers.stepDays(PSERIES, { now: PNOW, days: 7 })[2].steps === null)());
check('a non-numeric state is dropped rather than counted as standing still',
  (() => {
    const d = SH.helpers.stepDays(
      [{ t: PNOW - 3600000, s: 'unavailable' }, { t: PNOW - 1800000, s: 'unknown' }],
      { now: PNOW, days: 2 });
    return d[1].steps === null;
  })());
check('today is excluded from his own average — a partial day must not drag it down',
  (() => {
    const st = SH.helpers.stepStats(SH.helpers.stepDays(PSERIES, { now: PNOW, days: 7 }));
    return st.n === 5 && Math.round(st.avg) === 7660;
  })());
check('below two logged days there is no band at all, rather than one drawn round a single number',
  (() => {
    const st = SH.helpers.stepStats([{ today: false, steps: 5000 }, { today: true, steps: 10 }]);
    return st.n === 1 && st.avg === null && st.sd === null;
  })());
check('the same clock time yesterday is a max-so-far, cut at the hour',
  (() => SH.helpers.stepsBy(PSERIES, PNOW - DAY, PNOW - DAY) === 5200)());

function psh(over) {
  const sh = new SH();
  sh.setConfig({
    people: [{ entity: 'person.b', name: 'Alex', battery: 'sensor.b_batt',
               steps: 'sensor.b_steps', distance: 'sensor.b_dist',
               floors: 'sensor.b_floors', activity: 'sensor.b_act', watch: 'sensor.b_watch' },
              { entity: 'person.t', name: 'Sam' }],
    sections: [],
  });
  sh._testNow = PNOW;
  sh._people = { 'sensor.b_steps': PSERIES };
  sh._hass = { states: Object.assign({
    'person.b': { state: 'home', attributes: { friendly_name: 'Alex' }, last_changed: new Date(PNOW - 3600000).toISOString() },
    'person.t': { state: 'not_home', attributes: { friendly_name: 'Sam' } },
    'sensor.b_steps': { state: '6676', attributes: { unit_of_measurement: 'steps' }, last_changed: new Date(PNOW - 600000).toISOString() },
    'sensor.b_dist': { state: '5376', attributes: { unit_of_measurement: 'm' } },
    'sensor.b_floors': { state: '17', attributes: {} },
    'sensor.b_act': { state: 'Automotive', attributes: {} },
    'sensor.b_batt': { state: '10', attributes: {} },
    'sensor.b_watch': { state: '100', attributes: {} },
  }, (over && over.states) || {}) };
  return sh;
}

check('a person with no step sensor keeps the avatar they always had',
  (() => {
    const h = psh()._hdrPeople();
    return /data-person="0"/.test(h) && !/data-person="1"/.test(h) && /data-info="person.t"/.test(h);
  })());
check('the tracked avatar draws a ring and the untracked one does not',
  (() => {
    const h = psh()._hdrPeople();
    return (h.match(/ps-pvr/g) || []).length === 1;
  })());
check('a tracked person with no reading gets the TRACK ALONE, never a zero arc',
  (() => {
    const sh = psh({ states: { 'sensor.b_steps': { state: 'unavailable', attributes: {} } } });
    sh._people = {};
    const ring = sh._pvRing(sh._personStats(sh._config.people[0]));
    return /var\(--ps-track\)/.test(ring) && !/url\(#ps-aur\)/.test(ring);
  })());
check('an overshoot fills the ring rather than being clipped at the goal',
  (() => {
    const sh = psh({ states: { 'sensor.b_steps': { state: '20000', attributes: {} } } });
    const st = sh._personStats(sh._config.people[0]);
    return st.today === 20000 && st.goal < st.today;
  })());
check('the live state wins over the five-minute-old history sample',
  (() => psh()._personStats(psh()._config.people[0]).today === 6676)());
check('the marker says WHICH claim it makes — his average, not a target',
  (() => /own 5-day average/.test(psh()._personBody(psh()._config.people[0])))());
check('a configured goal is named as a goal, and only until there is an average',
  (() => {
    const sh = psh();
    sh._config.people[0].goal = 10000;
    sh._people = {};
    return /goal set in config/.test(sh._personBody(sh._config.people[0]));
  })());
check('the chip compares against the same time yesterday, not a whole-day average',
  (() => /this time yesterday/.test(psh()._personBody(psh()._config.people[0])))());
check('no chip at all when there is nothing to compare against',
  (() => {
    const sh = psh();
    sh._people = {};
    return !/ps-ppchip/.test(sh._personBody(sh._config.people[0]));
  })());
check('a missing day is hatched in the week strip, never drawn as a short bar',
  (() => {
    const h = psh()._personBody(psh()._config.people[0]);
    return /ps-ppb miss/.test(h) && (h.match(/ps-ppb miss/g) || []).length === 1;
  })());
check('metres are converted, and "Unknown" activity reads as not reported',
  (() => {
    const sh = psh({ states: { 'sensor.b_act': { state: 'Unknown', attributes: {} } } });
    const h = sh._personBody(sh._config.people[0]);
    return /3\.3<small>mi<\/small>/.test(h) && /Not reported/.test(h) && sh._pDoing(sh._config.people[0]) === null;
  })());
check('the device page the tap used to open is still reachable from the sheet',
  (() => /ps-ppmore" data-info="person.b"/.test(psh()._personBody(psh()._config.people[0])))());
check('the sheet renders nothing for a person who is not tracked',
  (() => {
    const sh = psh();
    sh._sheet = 'person'; sh._personPick = 1;
    return sh._sheetHtml([]) === '';
  })());
check('the sheet renders for the tracked person',
  (() => {
    const sh = psh();
    sh._sheet = 'person'; sh._personPick = 0;
    return /ps-ppbody/.test(sh._sheetHtml([]));
  })());
const peopleSrc = fs.readFileSync(new URL('../src/71b-shell-people.js', import.meta.url), 'utf8');
const pCoreSrc = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
check('the week fetch sends end_time — without it it stops six days short',
  /history\/period\/\$\{start\}[\s\S]{0,300}end_time=/.test(peopleSrc));
check('the step entities are in the watched set, though there is no people SECTION',
  /push\(p\.steps\); push\(p\.distance\)/.test(pCoreSrc));
check('_bindPeople is CALLED, not merely defined',
  /this\._bindPeople\(\);/.test(pCoreSrc) && /_bindPeople\(\) \{/.test(peopleSrc));
check('the poller is nulled on disconnect so a return does not stack a second one',
  /this\._peopleTimer = null;/.test(pCoreSrc) && /_startPeople\(\);/.test(pCoreSrc));
check('no zero-hiding shape in the people source', !/\?\? 0\)/.test(peopleSrc));

// double-define guard: a hSecond load must warn, not throw
let warned = '';
const realWarn = console.warn;
console.warn = (m) => { warned += m; };
let threw = false;
try { eval(src); } catch (e) { threw = true; }
console.warn = realWarn;
check('hSecond load does not throw', !threw);
check('hSecond load warns about duplicate', /already defined by another resource/.test(warned));


/* The raster's hours are NOT evenly divided across the row — 9a, 12p, 6p, 12a,
   6a sit at 0/12.5/37.5/62.5/87.5% — so the axis has to be positioned rather
   than spread. Flexed with space-between they land at 0/25/50/75/100 and every
   caption points at the wrong time, which reads as the bedtime band sitting an
   hour and a half before his actual bedtime. The night rail's tick row is
   allowed to flex because its marks really are evenly divided. */
check('the raster is labelled at the hours its gridlines fall on', () => {
  const m = [...jweek.html.matchAll(/<i class="[^"]*" style="left:([\d.]+)%">(\d+[ap])</g)]
    .map((x) => [Number(x[1]), x[2]]);
  const want = [[0, '9a'], [12.5, '12p'], [37.5, '6p'], [62.5, '12a'], [87.5, '6a']];
  return m.length === 5 && want.every(([at, t], i) =>
    m[i][1] === t && Math.abs(m[i][0] - at) < 0.01);
});

/* The rows are `days`, never days + 1. An eighth row begins before the fetch
   does, so its morning naps are not in the history at all and it drew as a
   night with no naps beside it every single day — a missing reading wearing a
   zero's clothes, at the one surface built to keep those two apart. */
check('the raster never draws a row the fetch does not reach', () => {
  const rows = (jweek.html.match(/class="ps-jrsr/g) || []).length;
  return rows === 7;
});
/* The count describes the PLOT. norms.nights holds seven and only six of them
   are drawn, so quoting the fetch would claim a night the reader cannot find —
   and today is out of the denominator, or the caption reports a shortfall every
   day until bedtime. */
check('the raster counts the nights it actually drew', () =>
  /<b>4 of 6 nights<\/b>/.test(jweek.html));

/* The raster has to carry the three states the week strip carried, or the
   plot that replaced it quietly drops them. A day away is a dashed frame — not
   the hatch, which says something should be here and is not — and a
   hand-logged session keeps the hollow pip it wears on every other surface. */
check('an away day draws a frame on the raster, not a hatch', (() => {
  const yday = new Date(NT(15, 0));
  yday.setDate(yday.getDate() - 1);
  /* The STORE is eight digits; psParseAway is what turns it into a day key. */
  const s = travelCard({ away: SH.helpers.dayKey(yday).replace(/-/g, '') });
  const html = s._secNursery(s._config.sections[0]);
  return /ps-jrsl away/.test(html) && (html.match(/ps-jrsl miss/g) || []).length > 0;
})());
check('a hand-logged session is marked on the raster too', (() => {
  const s = travelCard({ log: `${Math.round(NT(13, 0) / 60000)}~50` });
  const html = s._secNursery(s._config.sections[0]);
  return /ps-jrsb[^>]*>.*?ps-edd rs hand/.test(html);
})());


/* Season switch. The season decides which of a block's two numbers GTTC runs
   and whether the wall unit heats or cools; switching it used to need the GTTC
   panel's Settings tab. */
const shse = new SH();
shse.setConfig({ sections: [{ type: 'climate', key: 'c', goal: 'climate.g', schedule: { api: 'gttc' },
  season: { entity: 'select.gttc_season_mode', recommend: 'binary_sensor.gttc_season_switch_recommended' } }] });
shse._hass = { states: {
  'climate.g': { state: 'heat', attributes: { current_temperature: 70, temperature: 71, hvac_action: 'idle' } },
  'select.gttc_season_mode': { state: 'Heating', attributes: {} },
  'binary_sensor.gttc_season_switch_recommended': { state: 'off', attributes: {} } } };
const seHtml = () => shse._secClimate(shse._config.sections[0]);
check('climate offers a season switch beside Schedule',
  /data-sheet="schedule"[\s\S]*class="ps-season"/.test(seHtml()));
check('the season switch marks the season in force',
  /ps-sbtn heat on[^>]*aria-pressed="true"/.test(seHtml()) && /ps-sbtn cool [^>]*aria-pressed="false"/.test(seHtml()));
check('no recommendation chip while GTTC recommends nothing', !/recommended/.test(seHtml()));
shse._hass.states['binary_sensor.gttc_season_switch_recommended'].state = 'on';
check('GTTC recommending a switch names the other season', /Cooling recommended/.test(seHtml()));
shse._seasonArm = 'cool';
check('the inactive side asks for a second tap', /ps-sbtn cool  armed[^>]*>Tap: Cool</.test(seHtml()));
shse._seasonArm = 'heat';
check('the side already in force is never armed', !/armed/.test(seHtml().match(/<div class="ps-season"[\s\S]*?<\/div>/)[0]));
shse._seasonArm = null;
shse._hass.states['select.gttc_season_mode'].state = 'unavailable';
check('an unreadable season draws no switch, never a default side', !/ps-season/.test(seHtml()));
check('an unreadable season draws no recommendation either', !/recommended/.test(seHtml()));
check('the season switch is bound, and writes the select', (() => {
  const src = shellSrc;
  return /this\._each\("\[data-season\]"/.test(src) && /select", "select_option", \{\s*entity_id: sec\.season\.entity/.test(src);
})());
check('the season entities are watched', (() => {
  shse._hass.states['select.gttc_season_mode'].state = 'Heating';
  const w = shse._collectWatched();
  return w.includes('select.gttc_season_mode') && w.includes('binary_sensor.gttc_season_switch_recommended');
})());


/* Heat/cool (GTTC v2.4). The thermostat runs both setpoints and the house
   drifts between them — so the goal becomes a band, the stepper moves the band
   as a whole, and the season switch grows a third segment only when the
   select actually offers it. */
check('no Heat·Cool segment until GTTC offers the option',
  !/data-season="both"/.test(seHtml()));
shse._hass.states['select.gttc_season_mode'].attributes = { options: ['Heating', 'Heat/Cool', 'Cooling'] };
check('once offered, the season switch has three segments in order', (() => {
  const m = seHtml().match(/<div class="ps-season three"[\s\S]*?<\/div>/);
  return !!m && /data-season="heat"[\s\S]*data-season="both"[\s\S]*data-season="cool"/.test(m[0]);
})());
/* Off. GTTC's season select has no Off — it is the thermostat's hvac_mode —
   so the segment rides on the climate entity offering it. */
const shseTh = shse._hass.states['climate.g'];
check('no Off segment while the thermostat does not offer off', !/data-season="off"/.test(seHtml()));
shse._hass.states['climate.g'] = { state: 'heat', attributes: { current_temperature: 70, temperature: 69,
  hvac_action: 'heating', hvac_modes: ['off', 'heat', 'cool', 'heat_cool'] } };
check('offered, Off is the fourth segment, last', () => {
  const m = seHtml().match(/<div class="ps-season four"[\s\S]*?<\/div>/);
  return !!m && /data-season="cool"[\s\S]*data-season="off"/.test(m[0]) && !/ps-sbtn off on/.test(m[0]);
});
shse._hass.states['climate.g'].state = 'off';
check('while off, Off is lit and no season is', () => {
  const m = seHtml().match(/<div class="ps-season four"[\s\S]*?<\/div>/)[0];
  return /ps-sbtn off on/.test(m) && !/ps-sbtn (heat|cool|both) on/.test(m);
});
shse._seasonArm = 'heat';
check('while off, the season in force can be armed — it is how the house comes back on',
  () => /ps-sbtn heat\s+armed[\s\S]*Tap: Heat/.test(seHtml()));
shse._seasonArm = null;
check('the Off segment writes hvac_mode off, and leaving Off restores the mode after the season', () => {
  const src = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
  return /hvac_mode: "off"/.test(src) && /pick\.then\(\(\) => this\._hass\.callService\("climate", "set_hvac_mode"/.test(src);
});
shse._hass.states['climate.g'] = shseTh;
shse._hass.states['select.gttc_season_mode'].state = 'Heat/Cool';
check('Heat/Cool in force marks its own segment and neither of the others',
  /ps-sbtn both on[^>]*aria-pressed="true"/.test(seHtml()) && !/ps-sbtn heat on/.test(seHtml()) && !/ps-sbtn cool on/.test(seHtml()));
shse._hass.states['binary_sensor.gttc_season_switch_recommended'].attributes = { recommended_season: 'heat_cool' };
check('a ladder recommendation is named as GTTC names it', /Heat·Cool recommended/.test(seHtml()));
shse._hass.states['binary_sensor.gttc_season_switch_recommended'].state = 'off';
shse._hass.states['climate.g'] = { state: 'heat_cool', attributes: {
  current_temperature: 72.6, temperature: null, target_temp_low: 71, target_temp_high: 74, hvac_action: 'idle',
  hvac_action_reason: 'schedule' } };
check('in heat/cool the goal reads as a band', /ps-goal band"><b>71–74°<\/b><span>band<\/span>/.test(seHtml()));
check('inside the band the line under it gives the rule, not the numbers again',
  /Heat below 71 · cool above 74/.test(seHtml()));
check('holding inside the band is Holding, and the ring is not painted as cooling',
  /ps-chip "><span class="ps-dot"><\/span>Holding/.test(seHtml()) && /stroke="var\(--ps-dim\)"/.test(seHtml()));
check('the ring draws the band under the reading, ticked at both ends', (() => {
  const h = seHtml();
  return /class="ps-band"/.test(h) && (h.match(/<line /g) || []).length === 2;
})());
shse._hass.states['climate.g'].attributes.current_temperature = 75.4;
shse._hass.states['climate.g'].attributes.hvac_action = 'cooling';
check('above the band, the line is the comparison', /1\.4° above the band/.test(seHtml()));
check('no lockout row while the AC is allowed', !/ps-guard/.test(seHtml()));
shse._hass.states['climate.g'].attributes.cool_locked_out = true;
shse._hass.states['climate.g'].attributes.hvac_action_reason = 'cool_lockout';
check('the AC lockout draws its row, and the reason line says what runs instead',
  /class="ps-guard"[\s\S]*No AC/.test(seHtml()) && /Fan circulating/.test(seHtml()));
check('a band never draws the single-goal tick or number', !/<span>goal<\/span>/.test(seHtml()));
check('the stepper moves a band as a whole, optimistically, in one call', (() => {
  const src = shellSrc;
  return /const band = this\._climateBand\(sec\);\s*if \(band\) \{/.test(src)
    && /target_temp_low: lo, target_temp_high: hi/.test(src)
    && /this\._bandOpt = \{ id, lo, hi, until: Date\.now\(\) \+ 12000 \}/.test(src);
})());
check('an optimistic band reads its own value, then yields to the thermostat', (() => {
  shse._bandOpt = { id: 'climate.g', lo: 72, hi: 75, until: Date.now() + 5000 };
  const a = /72–75°/.test(seHtml());
  shse._hass.states['climate.g'].attributes.target_temp_low = 72;
  shse._hass.states['climate.g'].attributes.target_temp_high = 75;
  seHtml();
  const b = shse._bandOpt === null;
  shse._bandOpt = { id: 'climate.g', lo: 60, hi: 63, until: Date.now() - 1 };
  const c = /72–75°/.test(seHtml()) && shse._bandOpt === null;
  return a && b && c;
})());
check('a single-setpoint thermostat is untouched by any of this', (() => {
  shse._hass.states['climate.g'] = { state: 'cool', attributes: { current_temperature: 74, temperature: 70, hvac_action: 'cooling' } };
  const h = seHtml();
  return /<b>70°<\/b><span>goal<\/span>/.test(h) && !/ps-band/.test(h) && !/ps-guard/.test(h);
})());


/* ===========================================================================
   purdy-desk2-card — the desk as a SUBCLASS of the shell
   =========================================================================== */
const D2 = defined['purdy-desk2-card'];
const d2Src = fs.readFileSync(new URL('../src/86-desk2-core.js', import.meta.url), 'utf8');
const d2StyleSrc = fs.readFileSync(new URL('../src/87-desk2-styles.js', import.meta.url), 'utf8');
check('purdy-desk2-card defined', !!D2);
check('purdy-desk2-card registered in customCards', window.customCards.some((c) => c.type === 'purdy-desk2-card'));
check('desk2 IS a shell — a subclass, not a sibling that borrows', D2 && D2.prototype instanceof SH);
check('desk2 carries no borrow list', !/PD_BORROW/.test(d2Src));

/* The preamble is ONE copy. Both renders call it, and its marker appears
   exactly once — a string patch that splices a second copy fails here. */
check('_renderPre is called by the shell render and the desk2 render', (() => {
  const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
  const shR = core.slice(core.indexOf('  _render() {'), core.indexOf('  _miniHtml() {'));
  const dkR = d2Src.slice(d2Src.indexOf('  _render() {'), d2Src.indexOf('  _sheetHtml(faults) {'));
  return /this\._renderPre\(\)/.test(shR) && /this\._renderPre\(\)/.test(dkR);
})());
check('the _renderPre marker comment appears exactly once',
  (src.match(/_renderPre: THE PREAMBLE EVERY RENDER PATH SHARES/g) || []).length === 1);
check('the nursery figures come from one model on both surfaces',
  /_secNursery\(sec(, opts)?\) \{[\s\S]{0,600}?const \{[^}]*\} = this\._nurseryModel\(sec\);/.test(src) &&
  /this\._nurseryModel\(sec\)/.test(d2Src));

/* The two-places rule, for the stage: the slot accept-list and the side
   dispatch must name the same set. */
check('desk2 side accept-list and dispatch name the same set', (() => {
  const stageDecl = (/const PD2_STAGE = \{([\s\S]*?)\};/.exec(d2Src) || [])[1] || '';
  const side = (/side: \[([^\]]*)\]/.exec(stageDecl) || [])[1] || '';
  const accepted = (side.match(/"([a-z]+)"/g) || []).map((x) => x.replace(/"/g, '')).sort();
  const disp = (/_pd2Slot\(sec\) \{\s*return \{([\s\S]*?)\}\[sec\.type\]\(\);/.exec(d2Src) || [])[1] || '';
  const rendered = (disp.match(/^\s*([a-z]+):/gm) || []).map((x) => x.trim().replace(':', '')).sort();
  return accepted.length === 3 && accepted.join(',') === rendered.join(',');
})());
const d2Base = () => ({
  weather: 'weather.w', weather_temp: 'sensor.out',
  dock: [
    { icon: 'mdi:home', name: 'Home', active: true, link: '/lovelace/phone2' },
    { icon: 'mdi:lightbulb', name: 'Lights', sheet: 'lights' },
    { icon: 'mdi:play', name: 'Media', sheet: 'media' },
    { icon: 'mdi:robot-vacuum', name: 'Jeeves', sheet: 'crew' },
    { icon: 'mdi:server', name: 'NAS', mode: 'systems' },
    { icon: 'mdi:bell', name: 'Alerts', alert_when_faults: true, sheet: 'notifications' },
  ],
  sheets: { media: { title: 'Media', card: { type: 'custom:purdy-remote-card', tvs: [], apps: [] } } },
  now_playing: { players: [{ entity: 'media_player.k', name: 'Kitchen' }] },
  sections: [
    { type: 'nursery', key: 'baby', title: 'Baby', hatch: 'media_player.h', door: 'binary_sensor.d' },
    { type: 'climate', key: 'clim', title: 'Climate', thermostat: 'climate.t',
      rooms: [{ name: 'Living Room', temp: 'sensor.lr' }, { name: 'Kitchen', temp: 'sensor.kt' }] },
    { type: 'weather', key: 'wx', title: 'Weather', sensor: 'sensor.out', forecast: 'weather.w' },
    { type: 'nowplaying', key: 'now', title: 'Now playing', tvs: [] },
    { type: 'crew', key: 'crew', title: 'Jeeves', sheet: 'crew', sheet_only: true,
      vacuum: { entity: 'vacuum.j', name: 'Jeeves' }, washer: { entity: 'input_select.w', name: 'Washer' } },
    { type: 'lights', key: 'lights', sheet_only: true, lights: [{ entity: 'light.a', name: 'Lamp' }] },
  ],
  stage: { baby: 'baby', climate: 'clim', weather: 'wx', side: ['now', 'crew'] },
});
check('desk2 accepts the phone config plus stage:', (() => {
  try { new D2().setConfig(d2Base()); return true; } catch (e) { console.log('    ' + e.message); return false; }
})());
check('desk2 rejects a stage slot drawing the wrong type BY NAME', (() => {
  const c = d2Base(); c.stage.side = ['baby'];
  try { new D2().setConfig(c); return false; } catch (e) { return /cannot draw a 'nursery'/.test(e.message); }
})());
check('desk2: a slot by another name that points at the nursery section is the baby slot', (() => {
  const c = d2Base(); const sec = c.sections.find((s) => s.type === 'nursery');
  const was = sec.key; sec.key = 'kiddo'; delete c.stage.baby; c.stage.kiddo = 'kiddo';
  const d = new D2(); d.setConfig(c); sec.key = was;
  return d._config.stage.baby === 'kiddo' && !('kiddo' in d._config.stage);
})());
check('desk2 rejects an unknown stage slot', (() => {
  const c = d2Base(); c.stage.dock = 'now';
  try { new D2().setConfig(c); return false; } catch (e) { return /unknown stage slot 'dock'/.test(e.message); }
})());
check('desk2 rejects a stage key no section carries', (() => {
  const c = d2Base(); c.stage.climate = 'nope';
  try { new D2().setConfig(c); return false; } catch (e) { return /not a section key/.test(e.message); }
})());

const d2Hass = () => ({
  states: {
    'weather.w': { state: 'rainy', attributes: { temperature: 60 } },
    'sensor.out': { state: '58.2', attributes: {} },
    'climate.t': { state: 'cool', attributes: { current_temperature: 73, temperature: 70, hvac_action: 'idle' } },
    'sensor.lr': { state: '71.4', attributes: {} },
    'sensor.kt': { state: 'unavailable', attributes: {} },
    'media_player.h': { state: 'idle', attributes: {} },
    'binary_sensor.d': { state: 'off', attributes: {} },
    'media_player.k': { state: 'idle', attributes: {} },
    'vacuum.j': { state: 'docked', attributes: {} },
    'input_select.w': { state: 'Off', attributes: {} },
    'light.a': { state: 'on', attributes: { brightness: 128 } },
  },
  user: { id: 'u1', name: 'Alex' },
  callService() {},
});
const d2 = new D2();
d2.setConfig(d2Base());
d2._hass = d2Hass();
d2._testNow = new Date(2026, 8, 23, 15, 0).getTime();

/* Zero vs missing, at the new surface. */
const d2clim = d2._dkClimate(d2._pd2Sec('clim'));
check('desk2: an offline room reads "offline", never a number', /pd2-room off[\s\S]*?Kitchen[\s\S]*?offline/.test(d2clim));
check('desk2: an offline room draws no sparkline', !/pd2-room off[\s\S]*?<polyline[\s\S]*?Kitchen/.test(d2clim) &&
  /class="pd2-spark"><\/span>\s*<span class="pd2-rt">offline/.test(d2clim));
check('desk2: the climate chip is a comparison', /3° over goal/.test(d2clim));
d2._hass.states['climate.t'].attributes.current_temperature = 70.2;
check('desk2: at goal the climate draws no chip', !/goal<\/span>/.test(d2._dkClimate(d2._pd2Sec('clim'))) &&
  !/ps-chip/.test(d2._dkClimate(d2._pd2Sec('clim')).split('pd2-chero')[0]));
d2._nursery = null;
const d2j0 = d2._dkBaby(d2._pd2Sec('baby'));
check('desk2: a night not yet loaded reads — / LOADING, never 0m', /ps-nodata">—<\/b><small>LOADING/.test(d2j0));
d2._nursery = { hatch: [], door: [] };
const d2j1 = d2._dkBaby(d2._pd2Sec('baby'));
check('desk2: no night yet reads — / NO NIGHT YET', /ps-nodata">—<\/b><small>NO NIGHT YET/.test(d2j1));
check('desk2: no nap slot is drawn for a nap that has not happened', !/pd2-nap"/.test(d2j1));
check('desk2: no band, no verdict — dropped, not hedged', !/pd2-verdict/.test(d2j1));
check('desk2: the Baby column is ONE button onto the Baby sheet', /data-pd2baby="1"/.test(d2j1) &&
  !/<button/.test(d2j1));
check('desk2: the Baby chip never repeats the status line', (() => {
  const chip = (/<span class="ps-chip[^"]*">([^<]*)</.exec(d2j1) || [])[1];
  const line = (/<div class="pd2-status">([^<]*)</.exec(d2j1) || [])[1];
  return !chip || !line || line.indexOf(chip) < 0;
})());

/* Routes: every door into a sheet resolves to the SAME key, through the
   shell's own handlers. */
const d2rail = d2._dkRail([]);
check('desk2 rail: Home closes rather than navigating to the phone', /data-pd2home="1"/.test(d2rail) &&
  !/data-dock="0"/.test(d2rail));
check('desk2 rail: every other entry routes through the shell dock handler by config index',
  [1, 2, 3, 4, 5].every((i) => new RegExp(`data-dock="${i}"`).test(d2rail)));
check('desk2 rail: Home is the active slot when nothing is open', /pd2-rb on\s*"[^>]*data-pd2home/.test(d2rail));
d2._sheet = 'lights';
check('desk2 rail: an open drawer lights its own slot', /pd2-rb on\s*"[^>]*data-dock="1"/.test(d2._dkRail([])));
d2._sheet = null;
const d2house = d2._dkHouse(d2._pd2Sec('crew'));
check('desk2 House: the Lights row opens the same entry the rail does', /data-dock="1"[^>]*>[\s\S]*?<b>Lights<\/b>/.test(d2house));
check('desk2 House: the Jeeves and Washer rows open the crew drawer',
  /data-sheet="crew"[^>]*>[\s\S]*?<b>Jeeves<\/b>/.test(d2house) && /data-sheet="crew"[^>]*>[\s\S]*?<b>Washer<\/b>/.test(d2house));
check('desk2 House: the Jeeves amber comes from the crew rules, not new ones',
  /this\._crewNeeds\(sec\)/.test(d2Src) && !/wear_below|drawer_above|water_above/.test(d2Src));
check('desk2 Now playing routes are DERIVED (_playTarget), never read from config',
  /_playTarget\("listen"\)/.test(d2Src) && /_playTarget\("watch"\)/.test(d2Src) && !/remote_sheet/.test(d2Src));
check('desk2 Now playing with the house quiet still opens Media', /data-sheet="media" data-face="listen"/.test(d2._dkNow(d2._pd2Sec('now'))));
/* The header names each fault in its middle, and with nothing raised draws
   NO chip — the absence is the all-clear. */
check('desk2 header: nothing raised draws no fault chip and no "All clear"', (() => {
  const hd = d2._dkHead(new Date(), []);
  return /class="pd2-att"><\/div>/.test(hd) && !/All clear/.test(hd);
})());
check('desk2 header: each raised fault is its own named chip, three at most', (() => {
  const f = (t, sev) => ({ key: t, title: t, detail: '', severity: sev });
  const hd = d2._dkHead(new Date(), [f('Kitchen offline', 'warn'), f('Parity', 'critical'), f('Washer', 'warn'), f('Drawer', 'warn')]);
  const att = (/class="pd2-att">([\s\S]*?)<\/div>\s*<div class="pd2-hr">/.exec(hd) || [])[1] || '';
  return /Kitchen offline/.test(att) && /Parity/.test(att) && /Washer/.test(att) && !/Drawer/.test(att)
    && />\+1</.test(att) && (att.match(/data-sheet="alerts"/g) || []).length === 4;
})());
check('desk2 header: a fault chip prefers the row\'s short wording', (() => {
  const hd = d2._dkHead(new Date(), [{ key: 'off', title: 'Kitchen offline', short: 'Kitchen offline · 2d', severity: 'warn' }]);
  return /Kitchen offline · 2d/.test(hd);
})());
d2._sheet = 'nope';
check('desk2: an unknown sheet key renders nothing and does not throw', (() => {
  try { return d2._sheetHtml([]) === ''; } catch (e) { return false; }
})());
d2._sheet = 'baby';
check('desk2: the Baby sheet renders the phone nursery section open', /ps-sect open/.test(d2._sheetHtml([])) &&
  /ps-xtra/.test(d2._sheetHtml([])));
d2._sheet = null;

/* A hidden rail entry must not shift its neighbours. */
check('desk2 rail: a hidden entry does not renumber the ones after it', (() => {
  const c = d2Base(); c.dock[2].visible_to = ['someone-else'];
  const x = new D2(); x.setConfig(c); x._hass = d2Hass();
  const r = x._dkRail([]);
  return !/data-dock="2"/.test(r) && /data-dock="3"/.test(r) && /data-dock="5"/.test(r);
})());

/* A whole render against the mini-DOM: every slot written, nothing thrown. */
check('desk2 renders every slot against a mini-DOM without throwing', (() => {
  const saved = globalThis.document;
  globalThis.document = { createElement: () => new MiniNode() };
  const slots = {};
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass(); x._nursery = { hatch: [], door: [] };
  x.shadowRoot = {
    getElementById: (id) => (slots[id] = slots[id] || new MiniNode()),
    querySelector: () => null, querySelectorAll: () => [],
  };
  x._mounted = true;
  let ok = true;
  try { x._render(); } catch (e) { console.log('    ' + e.stack); ok = false; }
  globalThis.document = saved;
  return ok && /pd2-rb/.test(slots['pd2-rail']._html) && /Good/.test(slots['pd2-head']._html) &&
    /pd2-jbtn/.test(slots['pd2-baby']._html) && /pd2-room/.test(slots['pd2-clim']._html) &&
    /House/.test(slots['pd2-side']._html);
})());

/* Styles: pick a step, and no backtick anywhere but the two that open and
   close the template. */
check('desk2 styles introduce no loose font-size', !/font-size:\s*\d/.test(d2StyleSrc));
check('the desk2 stylesheet carries exactly two backticks', (d2StyleSrc.match(/`/g) || []).length === 2);
check('desk2 appends to the shell sheet rather than re-ordering it',
  /return PurdyShellCard\.styles \+ PD2_STYLES;/.test(d2Src));
check('desk2 keeps the shell ids its inherited methods look up',
  ['ps-ground', 'ps-sheetslot', 'ps-stat', 'ps-col', 'ps-dockwrap'].every((id) => d2Src.includes(`id="${id}"`)));
check('desk2 sizes to the viewport less the configured offset', /height: calc\(100dvh - var\(--pd-off\)\)/.test(d2StyleSrc));
check('desk2 measures its own top when viewport_offset is left out, and honours it when set', (() => {
  const mk = (cfg, top) => {
    const d = new D2(); const set = {};
    d.style = { setProperty: (k, v) => { set[k] = v; } };
    Object.defineProperty(d, 'isConnected', { value: true });
    d.getBoundingClientRect = () => ({ top });
    d.setConfig({ ...d2Base(), ...cfg });
    return set['--pd-off'];
  };
  const oldWin = global.window; global.window = { ...(oldWin || {}), scrollY: 0 };
  const measured = mk({}, 56), pinned = mk({ viewport_offset: 16 }, 56);
  global.window = oldWin;
  return measured === '56px' && pinned === '16px';
})());
check('desk2 re-measures on resize and drops the listener on disconnect',
  /window\.addEventListener\("resize", this\._pd2Fit\)/.test(d2Src) && /window\.removeEventListener\("resize", this\._pd2Fit\)/.test(d2Src));
check('desk2 tightens on a short stage by container height, in two steps',
  /@container pd2 \(max-height: 820px\)/.test(d2StyleSrc) && /@container pd2 \(max-height: 700px\)/.test(d2StyleSrc));
check('desk2 breakpoints are container queries, not media queries',
  /@container pd2 \(max-width: 1366px\)/.test(d2StyleSrc) && /@container pd2 \(min-width: 1800px\)/.test(d2StyleSrc) &&
  !/@media/.test(d2StyleSrc));
check('Esc closes the drawer and the listener is removed on disconnect',
  /window\.addEventListener\("keydown", this\._pd2Key\)/.test(d2Src) && /window\.removeEventListener\("keydown", this\._pd2Key\)/.test(d2Src));


/* v1.87.0 — every feature, translated. */
check('desk2: closing a nap correction opened from Baby steps back to Baby', (() => {
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass();
  x._sheet = 'baby'; x._pd2Track();
  x._sheet = 'napedit'; x._pd2Track();
  x._sheet = null; x._pd2Track();
  const back = x._sheet === 'baby';
  x._sheet = null; x._pd2Track();
  return back && x._sheet === null;
})());
check('desk2: Home from a nap correction closes outright rather than stepping back', (() => {
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass();
  x._sheet = 'baby'; x._pd2Track(); x._sheet = 'napedit'; x._pd2Track();
  x._sheet = null; x._pd2Home = true; x._pd2Track();
  return x._sheet === null;
})());
check('desk2: a sheet opened from anywhere else closes to the stage', (() => {
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass();
  x._sheet = 'lights'; x._pd2Track(); x._sheet = 'napedit'; x._pd2Track();
  x._sheet = null; x._pd2Track();
  return x._sheet === null;
})());
check('desk2 rail: labelled, and numbered in drawn order for the keyboard', (() => {
  const r = d2._dkRail([]);
  return /<span>Lights<\/span>/.test(r) && /data-key="1"/.test(r) && /data-dock="1"[^>]*data-key="2"/.test(r);
})());
check('desk2 rail: a hidden entry takes no number, so the keys follow what is drawn', (() => {
  const c = d2Base(); c.dock[2].visible_to = ['someone-else'];
  const x = new D2(); x.setConfig(c); x._hass = d2Hass();
  return /data-dock="3"[^>]*data-key="3"/.test(x._dkRail([]));
})());
check('desk2 keys: a digit typed into a field is never a shortcut', (() => {
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass();
  let clicked = 0;
  x.shadowRoot = { querySelector: () => ({ click: () => { clicked++; } }) };
  const ev = (path) => ({ key: '2', composedPath: () => path, preventDefault() {} });
  x._pd2Key(ev([{ tagName: 'INPUT' }]));
  const typed = clicked;
  x._pd2Key(ev([{ tagName: 'DIV' }]));
  x._pd2Key({ key: '2', metaKey: true, composedPath: () => [] });
  return typed === 0 && clicked === 1;
})());
check('desk2 rail: the bell carries a count when something is raised',
  /pd2-badge">2</.test(d2._dkRail([{ severity: 'warn' }, { severity: 'info' }])));
check('desk2: the climate column opens the phone climate section in the drawer', (() => {
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass();
  x._sheet = 'climate';
  const h = x._sheetHtml([]);
  return /data-sheet="climate"/.test(x._dkClimate(x._pd2Sec('clim'))) && /pd2-csheet/.test(h) && /ps-rmlist/.test(h);
})());
check('desk2: the climate drawer chrome draws no chip the section already draws', (() => {
  const x = new D2(); x.setConfig(d2Base()); x._hass = d2Hass();
  x._sheet = 'climate';
  return !/pd2-shchips/.test(x._sheetHtml([]));
})());
check('desk2: the climate column carries the season switch when one is configured', (() => {
  const c = d2Base(); c.sections[1].season = { entity: 'select.season' };
  const x = new D2(); x.setConfig(c); const hs = d2Hass(); hs.states['select.season'] = { state: 'Cooling', attributes: {} }; x._hass = hs;
  return /ps-season/.test(x._dkClimate(x._pd2Sec('clim'))) && /data-season="heat"/.test(x._dkClimate(x._pd2Sec('clim')));
})());
check('desk2: heat/cool draws the band, the band chip and the lockout row', (() => {
  const c = d2Base();
  const x = new D2(); x.setConfig(c); const hs = d2Hass(); x._hass = hs;
  const sec = x._pd2Sec('clim');
  const id = sec.goal || sec.thermostat;
  hs.states[id] = { state: 'heat_cool', attributes: { current_temperature: 69.6, target_temp_low: 71, target_temp_high: 74,
    hvac_action: 'heating', cool_locked_out: true, hvac_action_reason: 'schedule' } };
  const h = x._dkClimate(sec);
  return /BAND/.test(h) && /71–74°/.test(h) && /1° under band/.test(h) && /ps-guard/.test(h) && /ps-band/.test(h);
})());
check('desk2: inside the band there is no comparison chip', (() => {
  const x = new D2(); x.setConfig(d2Base()); const hs = d2Hass(); x._hass = hs;
  const sec = x._pd2Sec('clim'); const id = sec.goal || sec.thermostat;
  hs.states[id] = { state: 'heat_cool', attributes: { current_temperature: 72.4, target_temp_low: 71, target_temp_high: 74, hvac_action: 'idle' } };
  return !/(over|under) band/.test(x._dkClimate(sec));
})());
check('desk2 and phone draw the same climate chips from one method',
  /this\._climateChips\(sec\)/.test(d2Src) &&
  /const chips = this\._climateChips\(sec, \{ noPreset: !!sec\.schedule \}\);/.test(fs.readFileSync(new URL('../src/71-shell-sections.js', import.meta.url), 'utf8')));
check('desk2: the weather column is one door onto the week sheet', /data-pd2open="wx"/.test(d2._dkWeather(d2._pd2Sec('wx'))));
check('desk2: the thermometer history is still reachable from the week sheet', (() => {
  const c = d2Base(); c.weather_temp = 'sensor.out';
  const x = new D2(); x.setConfig(c); x._hass = d2Hass(); x._sheet = 'wx';
  return /data-info="sensor\.out"/.test(x._sheetHtml([]));
})());
check('desk2: "All clear" opens the notification log instead of an empty sheet', (() => {
  const c = d2Base(); c.sheets.notifications = { title: 'Log', card: { type: 'custom:purdy-notifications-card' } };
  const x = new D2(); x.setConfig(c); x._hass = d2Hass(); x._sheet = 'alerts';
  const h = x._sheetHtml([]);
  return x._sheet === 'notifications' && /ps-host/.test(h);
})());
check('desk2 House: extra rows name the state, go amber on alert_when, and open more-info', (() => {
  const c = d2Base(); c.house = [{ entity: 'sensor.doors', name: 'Doors', alert_when: ['2 open'] },
    { entity: 'sensor.gone', name: 'Gone' }];
  const x = new D2(); x.setConfig(c); const hs = d2Hass();
  hs.states['sensor.doors'] = { state: '2 open', attributes: {} };
  hs.states['sensor.gone'] = { state: 'unavailable', attributes: {} };
  x._hass = hs;
  const h = x._dkHouse(x._pd2Sec('crew'));
  return /pd2-dot warn"><\/span><b>Doors[\s\S]*?2 open/.test(h) && /data-info="sensor\.doors"/.test(h) &&
    /<b>Gone<\/b>[\s\S]*?Not reporting/.test(h) && x._collectWatched().includes('sensor.doors');
})());
check('desk2 scrub hint names hover, the phone names a hold',
  new D2()._scrubHint() === 'hover to scrub' && new SH()._scrubHint() === 'press and hold to scrub');
check('scrub readout is looked up beside its plot first', (() => {
  const src = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
  return /box\.parentElement\.querySelector\(`\[data-readout="\$\{kind\}"\]`\)/.test(src);
})());
check('desk2 wide climate graph has its own readout to scrub into', /pd2-wlg" data-readout="wave"/.test(d2clim));
check('the fan bars sit in the middle column of their grid, not across it',
  /\.ps-syfans \.ps-sybar \{ grid-column: auto; \}/.test(fs.readFileSync(new URL('../src/79-shell-styles.js', import.meta.url), 'utf8')));
check('desk2 Baby column carries his week at every height, filling the spare height below 820px', (() => {
  const q = d2StyleSrc.slice(d2StyleSrc.indexOf('@container pd2 (max-height: 819px)'));
  return /pd2-week/.test(d2Src) && /\.pd2-week \{ display: block; \}/.test(d2StyleSrc)
    && /\.pd2-week \{ flex: 1 1 auto; min-height: 0;/.test(q.slice(0, q.indexOf('\n      }')))
    && /\.pd2-week \.ps-jrsr \{ flex: 1 1 10px; min-height: 10px; max-height: 24px;/.test(q)
    && !/\.pd2-week \.ps-hypt \{ display: none; \}/.test(d2StyleSrc)
    && !/\.pd2-week \{ display: none; \}/.test(d2StyleSrc);
})());

/* ============================================================ desk audit ==
 * v1.88.0 — the desk2 audit (2026-09-26). Each of these was found in a render
 * against the live house, not in a test, so each gets one here. */
{
  const H = SH.helpers;
  check('calendar titles lose emoji at their ends only', H.evTitle('\u{1F3CE}️ F1 RACE — Azerbaijan GP \u{1F1E6}\u{1F1FF}') === 'F1 RACE — Azerbaijan GP'
    && H.evTitle('Pizza \u{1F355} night') === 'Pizza \u{1F355} night' && H.evTitle('\u{1F382}') === '\u{1F382}');
  check('a temperature keeps the precision it was published at', H.deg(71) === '71' && H.deg(70.24) === '70.2' && H.deg(null) === null);
  check('ago reads in one unit', H.ago(Date.now() - 30 * 60000) === '30m' && H.ago(Date.now() - 50 * 3600000) === '2d');

  /* offline rule */
  const oc = new SH();
  oc.setConfig({ attention: [{ key: 'off', offline: [{ entity: 'sensor.k', name: 'Kitchen' }, { entity: 'sensor.o', name: 'Office' }, 'sensor.ok'], for_min: 60 }], sections: [] });
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  oc._hass = { states: {
    'sensor.k': { state: 'unavailable', last_changed: ago(2 * 1440), attributes: {} },
    'sensor.o': { state: 'unavailable', last_changed: ago(2 * 1440 - 5), attributes: {} },
    'sensor.ok': { state: '70', last_changed: ago(5), attributes: {} },
  } };
  const orow = oc._raised().find((r) => r.key === 'off');
  check('offline rule: sensors dark past for_min raise ONE row naming them', !!orow && /Kitchen \+ Office offline/.test(orow.title) && orow.severity === 'warn');
  check('offline rule: the wording carries the OLDEST outage, firedAt the NEWEST', !!orow && /· 2d$/.test(orow.short)
    && orow.firedAt === Math.floor(new Date(oc._hass.states['sensor.o'].last_changed).getTime() / 1000));
  oc._hass.states['sensor.k'].last_changed = ago(20); oc._hass.states['sensor.o'].state = '68';
  check('offline rule: a blip under for_min raises nothing', !oc._raised().some((r) => r.key === 'off'));
  check('offline rule: its entities are watched', oc._collectWatched().includes('sensor.k') && oc._collectWatched().includes('sensor.ok'));

  /* room fallback + zone caption */
  const rc = new SH();
  rc.setConfig({ sections: [] });
  rc._hass = { states: {
    'sensor.kt': { state: 'unavailable', last_changed: ago(3000), attributes: {} },
    'climate.t6': { state: 'heat', attributes: { current_temperature: 70 } },
    'select.z': { state: '2nd Floor', attributes: {} }, 'sensor.z2': { state: '71.4', attributes: {} },
  } };
  const rr = rc._roomRead({ temp: 'sensor.kt', fallback: 'climate.t6', fallback_label: 'thermostat' });
  check('a dead room sensor falls back to the named substitute, and says so', rr.t === 70 && rr.via === 'thermostat' && rr.offSince > 0);
  check('with no fallback, a dead room reads missing — never a number', rc._roomRead({ temp: 'sensor.kt' }).t === null);
  const zsec = { hero_label: 'Kitchen', zones: { select: 'select.z', options: [{ label: '2nd Floor', option: '2nd Floor', temp: 'sensor.z2' }] } };
  check('the climate ring is captioned by the zone it is actually reading', rc._climateSource(zsec, 71) === '2nd Floor' && rc._climateSource(zsec, 65) === 'Kitchen');

  /* workday flag */
  const wc = new SH();
  wc.setConfig({ sections: [{ type: 'calendar', key: 'c', entities: [{ entity: 'calendar.a' }, { entity: 'calendar.w', workday: true }] }] });
  const mon = new Date(); mon.setHours(0, 0, 0, 0);
  wc._hass = { states: {}, callApi: async (m, url) => url.indexOf('calendar.w') >= 0
    ? [{ summary: 'Workday Sensor', start: { date: H.localDayKey(mon.getTime()) } }]
    : [{ summary: '\u{1F382} Birthday', start: { date: H.localDayKey(mon.getTime() + 86400000) } }] };
  wc._render = () => {};
  await wc._fetchEvents();
  if (wc._eventTimer) clearInterval(wc._eventTimer);
  check('a workday calendar is a day flag, never events', wc._events.length === 1 && wc._events[0].name === 'Birthday');
  check('_dayOff marks the days the workday calendar left empty', wc._dayOff(mon.getTime()) === false && wc._dayOff(mon.getTime() + 86400000) === true);
  check('with no workday calendar, no day is marked off', new SH()._dayOff(Date.now()) === null);

  /* weather: today from the thermometer once the provider drops its high */
  const xc = new SH();
  xc.setConfig({ sections: [] });
  xc._wxFc = [{ today: true, ts: Date.now(), hi: null, lo: 58, pop: 24 }, { ts: Date.now() + 86400000, hi: 72, lo: 60 }];
  xc._wxStats = [{ partial: true, min: 53.6, max: 81.9 }];
  const fd = xc._wxFcDays({});
  check('weather: today takes the measured range when the forecast has dropped its high', fd[0].hi === 81.9 && fd[0].lo === 53.6 && fd[0].meas === true && !fd[1].meas);
  check('weather: a measured today is drawn as measured', /ps-wxcap meas/.test(xc._wxForecastRail({ forecast_days: 7 })));
  check('weather sheet: a fact standing in a tile is not repeated as a row', (() => {
    const t = xc._wxRows.toString();
    return /drop\.has\(k\)/.test(t);
  })());

  /* crew: the pause glyph is drawn FILLED */
  check('crew: the start/pause disc draws a glyph its fill-only style can show', (() => {
    const crewSrc = fs.readFileSync(new URL('../src/78-shell-crew.js', import.meta.url), 'utf8');
    const i = crewSrc.indexOf('<span class="ps-cwplay">');
    const seg = crewSrc.slice(i, i + 400);
    return i > 0 && !/M9 5v14M15 5v14/.test(seg) && /M7 5h3\.5v14H7z/.test(seg);
  })());

  /* nursery: visits in words */
  check('night rail says "no visits", never "0 in"', /"no visits"/.test(src) && !/\$\{night\.interventions\} in`/.test(src));

  /* notifications: updates fold into one row */
  check('notification log folds update notices into one row with one action', /id="clearupd"/.test(src) && /version update\|plugins\?/.test(src));

  /* NAS */
  check('NAS: identical network rows fold into the first', /twin\.also\.push/.test(src));
  check('NAS: the CPU trace is cut to 24h before it is drawn', /p\.t >= from/.test(src));
  check('NAS: the docker page labels its figures as the containers\'', /Containers CPU/.test(src) && /vDisk pool/.test(src));

  /* phone lessons from the desk2 audit */
  const pl = new SH();
  pl.setConfig({ sections: [{ type: 'nowplaying', key: 'now' }], now_playing: { players: [{ entity: 'media_player.bed', name: 'Bedroom' }] } });
  pl._hass = { states: {
    'media_player.bed': { state: 'playing', attributes: { media_title: 'Ocean sounds', media_artist: 'The soothing sounds of the ocean', media_content_type: 'music', volume_level: 0.2 } },
    'light.a': { state: 'on', attributes: {} }, 'light.m1': { state: 'unavailable', attributes: {} }, 'light.m2': { state: 'off', attributes: {} },
  } };
  check('header chip: one fault reads as itself, not a count', pl._faultChipText([{ title: 'Kitchen + Office offline', short: 'Kitchen + Office offline · 2d' }]) === 'Kitchen + Office offline · 2d');
  check('header chip: several faults name the worst and count the rest', pl._faultChipText([{ title: 'Kitchen offline', short: 'x' }, { title: 'a' }, { title: 'b' }]) === 'Kitchen offline +2');
  check('header chip: nothing raised is All clear', pl._faultChipText([]) === 'All clear');
  const npHtml = pl._secNowplaying({ key: 'now', title: 'Now playing', expandable: false });
  check('now playing: the room and volume lead, above the title', /ps-npw[^>]*>Bedroom · vol 20<\/div>\s*<div class="ps-npt[^>]*>Ocean sounds/.test(npHtml));
  check('now playing: the room is no longer on the artist line', !/ocean · Bedroom/.test(npHtml));
  const lts = [{ id: 'light.a', on: true, gone: false, cfg: { entity: 'light.a', members: ['light.m1', 'light.m2'] } }];
  check('lights chip: dropped-off lamps are counted', /1 of 1 on · 1 offline/.test(pl._lightChip(lts)));
  check('lights chip: nothing offline adds nothing', !/offline/.test(pl._lightChip([{ id: 'light.a', on: false, gone: false, cfg: { entity: 'light.a' } }])));
  check('mini bar: hidden only while Now playing is seen and no sheet is open', (() => {
    const t = pl._paintMini.toString();
    return /this\._npSeen && this\._npNode && !this\._sheet/.test(t) && /np-seen \.ps-mini \{ visibility: hidden; \}/.test(src);
  })());
  check('mini bar: the watcher runs on every render path, before the dock is measured', (src.match(/this\._watchNowPlaying\(\);\n\s*this\._reserve\(\);/g) || []).length === 3);
  check('dock bell: the phone counts open log warnings in amber when nothing is raised', /ps-dbadge log/.test(src) && /this\._logOpenCount\(\)/.test(src));
  {
    const at = (d, h, m) => { const x = new Date(2026, 8, d, h, m); return x.getTime(); };
    const past = [20, 21, 22].map((d) => ({ night: true, from: at(d, 19, 30), settleMinutes: 14, events: [at(d + 1, 0, 30)] }));
    const ref = { night: true, from: at(26, 19, 38), settleMinutes: 25, hadExit: true, events: [] };
    const vu = pl._nurseryVsUsual({ sessions: [...past, ref], stats: { bedMean: 19 * 60 + 29 }, nightSession: ref }, 7);
    check('Baby vs usual: put-down, settle and first wake, each against his own', !!vu && vu.label === 'Last night vs his usual'
      && vu.rows.length === 3 && vu.rows[1][0] === 'Settled in' && vu.rows[1][2] === 'usual 14m' && vu.rows[2][0] === 'First wake' && vu.rows[2][1] === 'none' && vu.rows[2][2] === 'usual 12:30 AM');
    const withWake = pl._nurseryVsUsual({ sessions: [...past, { ...ref, events: [at(27, 4, 16)] }], stats: { bedMean: 19 * 60 + 29 }, nightSession: { ...ref, events: [at(27, 4, 16)] } }, 7);
    check('Baby vs usual: first wake is last night against his usual, not a sample size', withWake.rows[2][1] === '4:16 AM' && !/of \d+ nights/.test(JSON.stringify(withWake.rows)));
    check('Baby vs usual: a night still under way with no visit draws no first-wake row', !pl._nurseryVsUsual({ sessions: [...past, { ...ref, active: true }], stats: { bedMean: null }, nightSession: { ...ref, active: true } }, 7).rows.some((r) => r[0] === 'First wake'));
    check('Baby vs usual: a hand-logged night states no settle time', (() => { const v = pl._nurseryVsUsual({ sessions: [...past, { ...ref, manual: true }], stats: { bedMean: null }, nightSession: { ...ref, manual: true } }, 7); return !v || !v.rows.some((r) => r[0] === 'Settled in' || r[0] === 'First wake'); })());
    check('Baby vs usual: nothing to compare draws nothing', pl._nurseryVsUsual({ sessions: [], stats: { bedMean: null }, nightSession: null }, 7) === null);
  }

  /* desk2 */
  const dq = new D2();
  const dcfg = d2Base();
  dcfg.sections[1].rooms[1].fallback = 'climate.t';
  dcfg.sections[1].rooms[1].fallback_label = 'thermostat';
  dq.setConfig(dcfg);
  dq._hass = d2Hass();
  dq._testNow = d2._testNow;
  const dclim = dq._dkClimate(dq._pd2Sec('clim'));
  check('desk2 climate: the fallback room shows the substitute, named', /Kitchen<small>thermostat<span class="pd2-offage"> · sensor off<\/span><\/small>/.test(dclim) && /73°/.test(dclim));
  check('desk2 climate: no humidity under the ring — it was one room\'s', !/% RH/.test(dclim));
  check('desk2 weather: rows exist for the short window', typeof dq._dkWxRows === 'function' && /pd2-wxrows/.test(d2StyleSrc) && /\.pd2-wxrows \{ display: flex; \}/.test(d2StyleSrc));
  check('desk2 House: a short value exists for the two-column grid', /pd2-short/.test(dq._dkHouse(dq._pd2Sec('crew'))));
  check('desk2 Now playing names the room above the title', /pd2-npw/.test(d2Src) && /vol \$\{vol\}/.test(d2Src));
  check('desk2 Baby drawer leaves out what the column already draws', /omit: \["raster", "day", "vs"\]/.test(d2Src) && /omit\.has\("vs"\)/.test(src) && /omit\.has\("raster"\)/.test(src) && /omit\.has\("day"\)/.test(src));
  check('desk2 Baby drawer carries the trend plots', /_dkBabyTrends\(sec\)/.test(d2Src) && /pd2-tplot/.test(d2StyleSrc));
  check('desk2 NAS overview lays the server out on one page, power behind a disclosure', (() => {
    dq._pd2Pow = false;
    const ov = dq._syOverview.toString();
    return /pd2-nas/.test(ov) && /data-pd2pow="1"/.test(ov) && /this\._syPerf\(s\)/.test(ov);
  })());
  check('desk2 rail: the bell counts open warn+ log entries when nothing is raised', /pd2-badge log/.test(d2Src) && /_logOpenCount\(\)/.test(d2Src) && /\(critical\|warn\)/.test(src));
  check('desk2 short-window rules come LAST, so they beat the base rules they override', (() => {
    const i = d2StyleSrc.lastIndexOf('@container pd2 (max-height: 700px)');
    const tail = d2StyleSrc.slice(i);
    return i > 0 && /\.pd2-short \{ display: inline; \}/.test(tail)
      && d2StyleSrc.lastIndexOf('.pd2-short { display: none; }') < i && d2StyleSrc.lastIndexOf('.pd2-house { display: flex;') < i;
  })());
  check('desk2 weather: rows vs capsules is asked of the COLUMN, not the window', (() => {
    const q = d2StyleSrc.indexOf('@container pd2wx (max-height: 220px)');
    const base = d2StyleSrc.indexOf('.pd2-wxrows { display: none;');
    const sw = d2StyleSrc.slice(q, d2StyleSrc.indexOf('}', d2StyleSrc.indexOf('.pd2-wxrows { display: flex; }', q)) + 1);
    return /\.pd2-col\.pd2-wx \{ container: pd2wx \/ size; \}/.test(d2StyleSrc) && base > 0 && q > base
      && /\.ps-railbox \{ display: none; \}/.test(sw) && /\.pd2-wxrows \{ display: flex; \}/.test(sw)
      && d2StyleSrc.split('.pd2-wxrows { display: flex; }').length === 2;
  })());
  check('desk2 weather: the rows shrink to a 14px floor, then whole days drop — never overprinted', (() => {
    const rows = d2StyleSrc.slice(d2StyleSrc.indexOf('.pd2-wxrows { display: none;'), d2StyleSrc.indexOf('.pd2-wxr > span:first-child'));
    return /flex-direction: column; flex-wrap: wrap;/.test(rows) && /overflow: hidden; \}/.test(rows)
      && /width: 100%; flex: 1 0 14px; max-height: 20px;/.test(rows)
      && !/minmax\(0, (16|20)px\)/.test(d2StyleSrc) && !/\.pd2-wxr \{[^}]*\bmin-height: 0/.test(d2StyleSrc);
  })());
  check('desk2 Baby: a 10h+ night steps its units down so four digits stay inside the arc', (() => {
    return /nightMins >= 600 \? ' class="pd2-long"'/.test(d2Src) && /\.pd2-rv b\.pd2-long u \{ font-size: var\(--pc-fs-lg\)/.test(d2StyleSrc);
  })());
  check('desk2 Ahead: off days are marked, and Ahead is no longer hidden when compact', /this\._dayOff\(day\.getTime\(\)\)/.test(d2Src) && !/\.pd2-side \.pd2-ahead, /.test(d2StyleSrc));
}


const { lightBand: plBand, lightFx: plFx, lightByte: plByte, treeStars: plTreeStars } = SH.helpers;
/* ============================ the tree ============================
   A preset-only light (Low / Medium / High, no brightness function) with ten
   modes and an off-timer, whose running mode is reflected in the sky. */
{
  const TSEC = {
    type: 'lights', key: 'lights', title: 'Lights',
    lights: [
      { entity: 'light.a', name: 'Living Room' },
      { entity: 'light.tree', name: 'Tree', preset: 'select.tree_preset',
        timer: 'number.tree_timer', modes: true, sky: true },
    ],
  };
  const FXL = ['steady-warm-white-mcu', 'twinkle-warm-white-mcu', 'slow-fade-multi-mcu',
    'slow-color-variable-mcu', 'fast-flip-mcu', 'mystery-mode-mcu'];
  const tsh = (tree, timer) => {
    const sh = new SH();
    sh.setConfig({ sections: [TSEC] });
    sh._hass = { states: {
      'light.a': { state: 'on', attributes: { brightness: 128, supported_color_modes: ['brightness'] } },
      'light.tree': tree === undefined
        ? { state: 'on', attributes: { brightness: 84, effect: 'twinkle-warm-white-mcu',
            effect_list: FXL, supported_color_modes: ['brightness'] } }
        : tree,
      'select.tree_preset': { state: 'low', attributes: {} },
      'number.tree_timer': timer === undefined ? { state: '0', attributes: {} } : timer,
    }, callService(d, s, data) { (sh._calls || (sh._calls = [])).push([d, s, data]); } };
    return sh;
  };
  const trow = (sh) => {
    const h = sh._secLights(TSEC);
    return h.slice(h.indexOf('data-light="light.tree"'));
  };

  check('the tree reads its preset, not a percent', (() => {
    const r = trow(tsh());
    return /<div class="pl-kv">Low<\/div>/.test(r) && !/<div class="pl-kv">33%/.test(r);
  })());
  check('High reads High', (() => {
    const sh = tsh({ state: 'on', attributes: { brightness: 255, effect: 'steady-multi-mcu',
      effect_list: FXL, supported_color_modes: ['brightness'] } });
    return /<div class="pl-kv">High<\/div>/.test(trow(sh));
  })());
  check('its drag detents sit on the band edges, not on quarters', (() => {
    const r = trow(tsh());
    const row = r.slice(0, r.indexOf('pl-face'));
    return /left:33%/.test(row) && /left:66%/.test(row) && !/left:25%/.test(row) && /data-bands="1"/.test(row);
  })());
  check('an ordinary lamp still gets quarters and no bands', (() => {
    const h = tsh()._secLights(TSEC);
    const row = h.slice(h.indexOf('data-light="light.a"'), h.indexOf('data-light="light.tree"'));
    return /left:25%/.test(row) && /data-bands="0"/.test(row);
  })());
  check('a band snap sends the top of the band, which is what the tree can be at',
    plBand(1)[0] === 33 && plBand(33)[0] === 33 && plBand(34)[0] === 66 && plBand(67)[0] === 100
      && plByte(33) === 84);
  check('the sub-line names the running mode', /Twinkle · warm white/.test(trow(tsh())));
  check('an off tree says nothing about its mode', (() => {
    const sh = tsh({ state: 'off', attributes: { effect: 'twinkle-warm-white-mcu', effect_list: FXL,
      supported_color_modes: ['brightness'] } });
    return !/Twinkle/.test(trow(sh).slice(0, trow(sh).indexOf('pl-more')));
  })());
  check('a running off-timer joins the sub-line', /Twinkle · warm white · 2h timer/.test(
    trow(tsh(undefined, { state: '120', attributes: {} }))));
  check('a timer at zero is not reported as a timer', !/timer/.test(trow(tsh()).slice(0, 2000).split('pl-more')[0]));
  check('the tree is a string of three bulbs, not one lamp', (() => {
    const r = trow(tsh());
    const clus = r.slice(r.indexOf('pl-clus'), r.indexOf('pl-txt'));
    return /pl-clus str/.test(clus) && (clus.match(/class="pl-pip"/g) || []).length === 3;
  })());
  check('the bulbs are static — no animation inside a patched string', (() => {
    const sh = tsh(); sh._lightOpen = 'light.tree';
    return !/animation/.test(trow(sh));
  })());
  check('a warm mode glows warm', /rgba\(255,197,107,/.test(trow(tsh())));
  check('holding the tree opens its modes, in place of a warmth track', (() => {
    const sh = tsh(); sh._lightOpen = 'light.tree';
    const r = trow(sh);
    return (r.match(/data-lfx="light\.tree"/g) || []).length === FXL.length
      && /class="pl-kid on"[^>]*data-v="twinkle-warm-white-mcu"/.test(r.replace(/\s+/g, ' '))
      && !/data-lwarm/.test(r) && !/no warmth to set/.test(r);
  })());
  check('the modes are listed warm white first, an unknown mode last', (() => {
    const sh = tsh(); sh._lightOpen = 'light.tree';
    const order = [...trow(sh).matchAll(/data-lfx="light\.tree" data-v="([^"]+)"/g)].map((m) => m[1]);
    return order[0] === 'steady-warm-white-mcu' && order[1] === 'twinkle-warm-white-mcu'
      && order[order.length - 1] === 'mystery-mode-mcu';
  })());
  check('an unknown mode is named from its id and drawn plainly',
    plFx('mystery-mode-mcu').name === 'Mystery mode' && plFx('mystery-mode-mcu').a === 'none');
  check('the off-timer row offers None through 8h and marks the current one', (() => {
    const sh = tsh(undefined, { state: '120', attributes: {} }); sh._lightOpen = 'light.tree';
    const r = trow(sh).replace(/\s+/g, ' ');
    return (r.match(/data-ltimer="number\.tree_timer"/g) || []).length === 5
      && /class="pl-tm on"[^>]*data-v="120"/.test(r);
  })());
  check('an off-timer that is not reporting is said so, not drawn as None', (() => {
    const sh = tsh(undefined, { state: 'unavailable', attributes: {} }); sh._lightOpen = 'light.tree';
    const r = trow(sh);
    return /Off-timer not reporting/.test(r) && !/data-ltimer/.test(r);
  })());
  check('the preset and timer entities are watched', (() => {
    const w = tsh()._collectWatched();
    const arr = Array.isArray(w) ? w : [...w];
    return arr.includes('select.tree_preset') && arr.includes('number.tree_timer');
  })());
  check('a picked mode is optimistic until the tree reports it', (() => {
    const sh = tsh();
    sh._fxOpt = { 'light.tree': { value: 'fast-flip-mcu', until: Date.now() + 10000 } };
    return /Fast flip/.test(trow(sh));
  })());

  /* The sky half: attribute writes on a node _mount built once. */
  const tGround = () => {
    const el = { dataset: {}, className: 'ps-ground sky-night',
      hasAttribute: (n) => el.dataset[n.slice(5)] !== undefined,
      removeAttribute: (n) => { delete el.dataset[n.slice(5)]; } };
    return el;
  };
  const tPaint = (tree) => {
    const sh = tsh(tree);
    const fx = tGround(), ground = { className: 'ps-ground sky-night' };
    const st = {};
    sh.shadowRoot = { querySelector: (q) => (q === '.ps-treefx' ? fx : null),
      getElementById: (q) => (q === 'ps-ground' ? ground : null) };
    Object.defineProperty(sh, 'style', { value: {
      setProperty: (k, v) => { st[k] = v; }, getPropertyValue: (k) => st[k] || '' }, configurable: true });
    sh._paintTreeFx();
    return { fx, st, sh };
  };
  check('the tree paints the sky: palette, motion and level', (() => {
    const { fx } = tPaint();
    return fx.dataset.pal === 'warm' && fx.dataset.fx === 'tw' && fx.dataset.lvl === 'low';
  })());
  check('a multicolour flip at High paints a full multicolour sky', (() => {
    const { fx } = tPaint({ state: 'on', attributes: { brightness: 255, effect: 'fast-flip-mcu',
      effect_list: FXL, supported_color_modes: ['brightness'] } });
    return fx.dataset.pal === 'multi' && fx.dataset.fx === 'flipF' && fx.dataset.lvl === 'high';
  })());
  check('the horizon glow takes the tree, and gives it back when the tree goes off', (() => {
    const on = tPaint();
    const lit = on.st['--ps-sky-glow'];
    on.sh._hass.states['light.tree'] = { state: 'off', attributes: { effect: 'twinkle-warm-white-mcu' } };
    on.sh._paintTreeFx();
    return /^rgba\(255,173,69,/.test(lit) && on.st['--ps-sky-glow'] === SH.skyGlow['sky-night']
      && on.fx.dataset.pal === undefined && on.fx.dataset.fx === undefined;
  })());
  check('an unavailable tree draws no tree in the sky', (() => {
    const { fx } = tPaint({ state: 'unavailable', attributes: {} });
    return fx.dataset.pal === undefined;
  })());
  check('the tree paint is actually called from the render tail', /this\._paintTreeFx\(\);/.test(coreSrc));
  check('the tree layer is mounted once, in the skeleton, before the weather',
    /<div class="ps-treefx">\$\{plTreeStars\(\)\}<\/div>\s*<div class="ps-wxfx">/.test(coreSrc));
  check('the sky stars are built once, as 36 real nodes',
    (plTreeStars().match(/class="pt-s"/g) || []).length === 36 && plTreeStars() === plTreeStars());
  check('the tree layer sits behind the glass with the ground, and never eats a tap',
    /\.ps-treefx \{[^}]*z-index: -1;[^}]*pointer-events: none/.test(shs));
  check('reduced motion stops the tree as well as the weather',
    /\.ps-treefx, \.ps-treefx::before, \.pt-s \{ animation: none !important; \}/.test(shs));
  check('sky stars ride dusk and night only, like the ground\'s own',
    /\.ps-ground\.sky-day ~ \.ps-treefx \.pt-s,\s*\.ps-ground\.sky-dawn ~ \.ps-treefx \.pt-s \{ display: none; \}/.test(shs));
  check('every mode the map names has a rule that moves it', ['tw', 'br', 'flipS', 'flipF', 'fade', 'demo', 'drift']
    .every((a) => new RegExp(`data-fx="${a}"`).test(shs)));
}


/* ===========================================================================
   purdy-sky-card — Skylight: the phone as tabs, light first, a SUBCLASS
   =========================================================================== */
{
  const SK = defined['purdy-sky-card'];
  const skSrc = fs.readFileSync(new URL('../src/88-sky-core.js', import.meta.url), 'utf8');
  /* House on the phone is four pages picked from the dock's fan; a test that
     asks "does House carry X" reads all four. */
  const skHouseAll = (x) => { const was = x._skHg; const h = ['lights', 'clean', 'pets'].map((g) => { x._skHg = g; return x._skHouse(); }).join(''); x._skHg = was; return h; };
  check('purdy-sky-card defined', !!SK);
  check('purdy-sky-card registered in customCards', window.customCards.some((c) => c.type === 'purdy-sky-card'));
  check('sky IS a shell — inherits every section, sheet and handler', SK && SK.prototype instanceof SH);
  const skCfg = () => {
    const c = d2Base(); delete c.stage;
    c.sheets.notifications = { title: 'Notifications', card: { type: 'custom:purdy-notifications-card', entity: 'todo.n' } };
    return c;
  };
  check('sky takes the phone config unchanged', (() => {
    try { new SK().setConfig(skCfg()); return true; } catch (e) { console.log('    ' + e.message); return false; }
  })());
  const sk = new SK();
  sk.setConfig(skCfg());
  sk._hass = d2Hass();
  sk._testNow = new Date(2026, 8, 23, 15, 0).getTime();

  /* Home draws the collapsed sections, and their headers open TABS — never the
     shell's in-place expand, which has nowhere to expand to here. */
  const home = sk._skHome([]);
  check('sky home draws Baby and Climate as cards', /id="sk-c-baby"/.test(home.html) && /id="sk-c-clim"/.test(home.html));
  check('a Home section header opens its tab', /data-sktab="baby"/.test(home.html) && /data-sktab="climate"/.test(home.html));
  check('no Home section header uses the shell\'s data-open', !/data-open=/.test(home.html));
  check('every Home card that folds has a pill', (home.html.match(/data-pill="/g) || []).length ===
    (home.pills.match(/data-skpill="/g) || []).length);
  check('the render context is cleared after Home', sk._skCtx === null);

  /* A page names the section in its title, so the section header keeps only its chip. */
  const baby = sk._skBaby();
  check('the Baby page is the four-screen design: today, last night, naps by time of day, the week', /id="sk-c-jtoday"/.test(baby) && /id="sk-c-naps"/.test(baby) && /data-skjp="timeline"/.test(baby) && /class="sk-jrib tall"/.test(baby));
  check('a page header carries no expand door', !/data-open=/.test(baby) && !/data-sktab="baby"/.test(baby));

  /* ---- one page, any width (v1.101.0) ----------------------------------- */
  check('widths: tiers are tokens, cumulative, and empty on a phone', () => {
    const a = new SK(); a.setConfig(skCfg()); a._hass = d2Hass();
    const at = (w) => { a._skSize(w); return a._skW; };
    return at(390) === '' && at(800) === 'tab' && at(1000) === 'tab split' && at(1200) === 'tab split desk' &&
      at(1600) === 'tab split desk wide' && a._skHas('split') && !a._skHas('spl');
  });
  check('widths: coming down through a line takes 12px more than going up', () => {
    const a = new SK(); a.setConfig(skCfg()); a._hass = d2Hass();
    a._skSize(1100); const up = a._skW;
    a._skSize(1092); const held = a._skW;
    a._skSize(1086); const down = a._skW;
    a._skSize(1095);
    return up === 'tab split desk' && held === 'tab split desk' && down === 'tab split' && a._skW === 'tab split';
  });
  check('widths: the phone draws its pages exactly as before — no columns, no sidebar values, no sky week', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass(); p._testNow = sk._testNow;
    const html = [p._skBaby(), p._skClimate(), p._skHouse(), p._skMedia(), p._skDock('home'), p._skHome([]).html].join('');
    return !/sk-cols|sk-dv|sk-hweek|sk-jwk|sk-facehd|sk-sysbody|aria-keyshortcuts/.test(html);
  });
  check('widths: two panes from 940, three from 1500, Watch beside Listen from 1100', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass(); p._testNow = sk._testNow;
    p._skSize(1000);
    const two = /sk-cols n2 sk-babycols/.test(p._skBaby()) && /sk-cols n2 sk-housecols/.test(p._skHouse()) && !/sk-mediacols/.test(p._skMedia());
    p._skSize(1200);
    const media = /sk-cols n2 sk-mediacols/.test(p._skMedia()) && /sk-dv/.test(p._skDock('home'));
    p._skSize(1600);
    return two && media && /sk-cols n3 sk-babycols/.test(p._skBaby()) && /sk-cols n3 sk-housecols/.test(p._skHouse());
  });
  check('widths: the split pages lose nothing the phone page had', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass(); p._testNow = sk._testNow;
    /* Stable ids only: an SVG gradient's id carries a counter that moves on every render. */
    const ids = (h) => (h.match(/id="[^"]+"/g) || []).filter((x) => !/id="sk[a-z]{1,2}\d+"/.test(x)).sort().join();
    /* House on the phone is four pages; together they carry everything. */
    const allHouse = () => ['lights', 'clean', 'pets'].map((g) => { p._skHg = g; return p._skHouse(); }).join('');
    const phone = [p._skBaby(), p._skClimate(), allHouse()].map(ids);
    p._skSize(1600);
    const wide = [p._skBaby(), p._skClimate(), p._skHouse()].map(ids);
    /* Every id the phone draws is on the wide page too (the phone has fewer:
       HomeNAS is its own page there, reached from the fan). */
    return phone.every((x, i) => x.split(',').every((id) => wide[i].split(',').includes(id))) && phone[0].length > 20;
  });
  check('widths: keys do nothing on a phone, and never while typing', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass();
    let went = null; p._skGo = (t) => { went = t; };
    const ev = (key, tag) => ({ key, composedPath: () => [{ tagName: tag || 'BODY' }], preventDefault() {} });
    p.isConnected = true;
    p._skKey(ev('2'));
    const phone = went;
    p._skSize(1200);
    p._skKey(ev('2', 'INPUT'));
    const typing = went;
    p._skKey(ev('2'));
    return phone === null && typing === null && went === 'baby';
  });
  check('widths: the sheets do not measure the rail as a dock', () => /if \(this\._skHas\("tab"\)\) \{ this\._dockH = null; return; \}/.test(skSrc));
  check('widths: the ResizeObserver is disconnected with the card', /this\._skRO\.disconnect\(\)/.test(skSrc) && /new ResizeObserver/.test(skSrc));
  check('widths: every desktop rule is gated on a tier token', () => {
    const css = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
    const block = css.slice(css.indexOf('one page, any width'), css.indexOf('@media (prefers-reduced-motion'));
    /* Ungated rules may only style elements that exist ONLY at a tier. */
    const loose = block.split('\n').filter((l) => /^\s+\.[a-z]/.test(l)).map((l) => l.trim().split(/[ ,{:]/)[0]);
    const tierOnly = ['.sk-dv', '.sk-orb', '.sk-cols', '.sk-col', '.sk-pin', '.sk-pin.stuck', '.sk-climcols.n2', '.sk-mediacols.n2', '.sk-facehd',
      '.sk-sysbody', '.sk-sysbody.pg-docker', '.sk-sysbody.pg-storage', '.sk-hweek', '.sk-jwk', '.sk-jr', '.sk-cols.n2', '.sk-cols.n3',
      '.sk-rapps', '.sk-rlbl', '.sk-orb.sky-dawn', '.sk-orb.sky-day', '.sk-orb.sky-dusk', '.sk-orb.sky-night', '.sk-orb.sky-night i'];
    const bad = loose.filter((x) => tierOnly.indexOf(x) < 0);
    if (bad.length) console.log('    ungated: ' + bad.join(' '));
    return loose.length > 10 && !bad.length;
  });

  /* Every destination the phone dock had is still reachable (orphan rule). */
  const house = skHouseAll(sk);
  check('House carries the lights and the crew', /id="sk-c-lights"/.test(house) && /id="sk-c-crew"/.test(house));
  check('the vacuum card carries the map, dock, tonight and deep clean', (() => {
    const pg = fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8');
    const v = pg.slice(pg.indexOf('  _skVacuum(v) {'), pg.indexOf('  _skLitter(l) {'));
    return /data-sheet="\$\{psEsc\(v\.map_sheet\)\}"/.test(v) && /vacuum\.return_to_base/.test(v) && /this\._skTonightTile\(v\)/.test(v) && /this\._skDeepTile\(v\)/.test(v) && /this\._crewRooms\(v\)/.test(v) && /this\._skVacParts\(v\)/.test(v) &&
      /data-crewmop=/.test(v) && /data-arm="cw:deep"/.test(v) && /data-skpart=/.test(v) && /path_width_m/.test(v) && /\[data-skvacfold\]/.test(skSrc);
  })());
  /* v1.119.0: the tank dial. A missing tank and an empty one must not look the same. */
  check('the tank dial draws a missing tank as "—" and an empty one as 0%, neither with an arc', () => {
    const d = sk._skTankDial(null, 0);
    return /aria-label="Dirty tank no reading"/.test(d) && /<b>—<\/b>/.test(d) && /<b>0<small>%<\/small><\/b>/.test(d) && !/class="d"/.test(d) && !/class="c"/.test(d);
  });
  check('the tank dial draws both arcs, each keyed by its tank icon', () => {
    const d = sk._skTankDial(25, 75);
    return /class="d" stroke-dasharray/.test(d) && /class="c" stroke-dasharray/.test(d) && /mdi:bucket-outline/.test(d) && /mdi:cup-water/.test(d) && /<b>25<small>/.test(d);
  });
  check('rooms and parts rest folded and open in place', () => {
    const v = { entity: 'vacuum.j', name: 'Jeeves', room_select: 'select.rm', wear: [{ label: 'Filter', entity: 'sensor.flt' }] };
    const h0 = sk._hass, keep = sk._skVacFolds;
    sk._hass = { ...h0, states: { ...h0.states, 'select.rm': { state: '1F - Kitchen', attributes: { options: ['1F - Kitchen', '1F - Hall'] } }, 'sensor.flt': { state: '54', attributes: {} } } };
    sk._skVacFolds = {}; const shut = sk._skVacuum(v);
    sk._skVacFolds = { rooms: true, parts: true }; const open = sk._skVacuum(v);
    sk._skVacFolds = keep; sk._hass = h0;
    return /data-skvacfold="rooms"/.test(shut) && !/data-crew(pick|room)=/.test(shut) && !/data-skpart=/.test(shut) && /Parts · <span class="">Filter 54%/.test(shut) &&
      /data-crew(pick|room)=/.test(open) && /data-skpart=/.test(open);
  });
  check('a vacuum with no tanks configured keeps the battery ring rather than a dial of dashes', () => {
    const o = sk._skVacuum({ entity: 'vacuum.j', name: 'J' });
    return !/sk-tdial/.test(o) && /sk-vring/.test(o) && /battery/.test(o);
  });
  check('tonight is one tile that flips: it asks for the OTHER value', () => {
    const v = { nightly: { mop_flag: 'input_boolean.mopx' } }, h0 = sk._hass;
    sk._hass = { ...h0, states: { ...h0.states, 'input_boolean.mopx': { state: 'on', attributes: {} } } };
    const on = sk._skTonightTile(v);
    sk._hass = { ...h0, states: { ...h0.states, 'input_boolean.mopx': { state: 'unavailable', attributes: {} } } };
    const gone = sk._skTonightTile(v);
    sk._hass = h0;
    return /data-want="sweep"/.test(on) && /<b>Mop<\/b>/.test(on) && /<b>—<\/b>/.test(gone) && !/data-crewmop/.test(gone);
  });
  check('the week rails draw at their own width, not a 340 viewBox scaled under half', () => {
    const r = sk._skRail({ from: Date.now() - 6 * 3600000, settledAt: Date.now() - 5.5 * 3600000, to: Date.now(), wokeAt: Date.now(), events: [Date.now() - 3 * 3600000], interventions: 1 }, false).svg;
    return /viewBox="0 0 160 21"/.test(r) && /height="12" rx="1.75" class="vis vcut"/.test(r);
  });
  check('the vacuum settings rest as one summary line and open in place', (() => {
    const pg = fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8');
    const o = pg.slice(pg.indexOf('  _skVacOpts(v, sib) {'), pg.indexOf('  _skLitter(l) {'));
    return /data-skvacopts/.test(o) && /open \? ids\.map/.test(o) && /this\._skVacOpts\(v, sib\)/.test(pg) &&
      /\[data-skvacopts\]/.test(skSrc);
  })());
  check('the notification log is reachable from the bell: directly, or from the foot of the alerts list it opens', (() => {
    const al = fs.readFileSync(new URL('../src/74-shell-alerts.js', import.meta.url), 'utf8');
    const sheet = al.slice(al.indexOf('if (this._sheet === "alerts")'), al.indexOf('if (this._sheet === "lights")'));
    return /class="ps-ar ps-arlog" type="button" data-sheet="notifications"/.test(sheet) && /All notifications/.test(sheet) &&
      /want = faults\.length \? "alerts" : notes \? "notifications"/.test(skSrc);
  })());
  check('sitter mode: one row while off; a trip card on House and a Home tile while on, drawn from the visit log', (() => {
    const cfg = sk._config, st = sk._hass.states;
    const put = (id, state, attributes = {}, lc = '') => { st[id] = { entity_id: id, state: String(state), attributes, last_changed: lc, last_updated: lc }; };
    const ids = ['input_boolean.t_sit', 'input_text.t_log', 'counter.t_opens', 'input_datetime.t_arr'];
    const saved = ids.map((id) => st[id]);
    sk._config = { ...cfg, sitter: { mode: ids[0], log: ids[1], opens: ids[2], arrived: ids[3] } };
    const now = Date.now(), s = (ms) => Math.round(ms / 1000);
    try {
      put(ids[0], 'off'); put(ids[1], ''); put(ids[2], 0); put(ids[3], '', { timestamp: 0 });
      const off = sk._skSitter(), offTile = sk._skSitTile(), offTiles = sk._skTiles();
      /* On, no visit yet: no average, no usual time — a dash, not a zero bar. */
      put(ids[0], 'on'); put(ids[1], `S${s(now - 5 * 3600e3)}`);
      const empty = sk._skSitter();
      /* Two visits, the last ending 3h30m ago (not on the hour: s() rounds to a second). */
      put(ids[1], `S${s(now - 50 * 3600e3)};${s(now - 27 * 3600e3)},10,2;${s(now - 3 * 3600e3 - 50 * 60e3)},20,4`);
      const done = sk._skSitter(), tile = sk._skSitTile(), tiles = sk._skTiles();
      /* Here now. */
      put(ids[2], 1); put(ids[3], 'x', { timestamp: s(now - 600e3) });
      const here = sk._skSitter(), hereTile = sk._skSitTile();
      const house = skHouseAll(sk);
      const watched = sk._collectWatched();
      sk._config = cfg;
      const none = sk._skSitter() + sk._skSitTile();
      return /data-sktoggle="input_boolean\.t_sit"/.test(off) && /Turn on/.test(off) && !/sk-sitring/.test(off) &&
        offTile === '' && !/sk-sittile/.test(offTiles) &&
        /no visit yet/.test(empty) && />—<\/b><span>avg stay/.test(empty) && !/class="dot"/.test(empty) && /class="hatch"/.test(empty) &&
        /id="sk-c-sitter"/.test(done) && /<b>3<small>h<\/small><\/b><span>since visit/.test(done) && /<b>2<\/b><span>visits/.test(done) &&
        /<b>15<small>m<\/small><\/b><span>avg stay/.test(done) && /class="dot"/.test(done) && (done.match(/class="cap"/g) || []).length === 2 &&
        (done.match(/class="op"/g) || []).length === 6 && /class="now"/.test(done) && /sk-sitrow fut/.test(done) && /We're home/.test(done) &&
        /sk-sittile/.test(tile) && /data-skto="sk-c-sitter"/.test(tile) && /h ago/.test(tile) && /Sitter · 20m/.test(tile) && /sk-sittile/.test(tiles) &&
        /Here now/.test(here) && /class="cap live"/.test(here) && /sk-sittile lit/.test(hereTile) && /<b>10<\/b><small>min/.test(hereTile) &&
        /* Marks sit at their time of day on a 0–100% track (a 10x divisor once
           crowded every visit and the now tick into the first tenth). */
        (() => { const m = /class="now" style="left:([0-9.]+)%/.exec(done); const d = new Date();
          const want = (d.getHours() * 60 + d.getMinutes()) / 14.4; return m && Math.abs(Number(m[1]) - want) < 1; })() &&
        /\.sk-pips\.sk-sitpips i\.on/.test(fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8')) &&
        ids.every((id) => watched.indexOf(id) >= 0) && none === '';
    } finally {
      sk._config = cfg;
      ids.forEach((id, i) => { if (saved[i]) st[id] = saved[i]; else delete st[id]; });
    }
  })());
  check('dinner: the tile shows the app picture, and every state says what it is', () => {
    const cfg = sk._config, st = sk._hass.states, id = 'sensor.t_dinner_tonight', tid = 'sensor.t_dinner_tomorrow', was = sk._testNow;
    const pic = (n) => `<svg class="dish-svg" viewBox="0 0 200 156" role="img" aria-label="${n}"><defs><clipPath id="wkd-x"><path d="M0 0h9z"/></clipPath></defs><path class="a-steam d1" d="M1 1"/><g clip-path="url(#wkd-x)"><circle r="3" fill="#a55"/></g></svg>`;
    const put = (eid, state, attrs, lu) => { st[eid] = { entity_id: eid, state, attributes: { date: '2026-09-23', ...attrs }, last_changed: '', last_updated: lu || 'a' }; };
    const TM = { recipe: 'ramen', name: 'Chicken Ramen', short: 'Chicken ramen', time: '1 hr 5 min' };
    sk._config = { ...cfg, dinner: { entity: id, app: '/kitchen-app' } };
    const out = {};
    try {
      sk._testNow = new Date(2026, 8, 23, 17, 0).getTime();
      put(tid, 'Chicken Ramen', { recipe: 'ramen', svg: pic('Ramen'), date: '2026-09-24' });
      put(id, 'Sloppy Joes', { recipe: 'sloppyjoes', short: 'Sloppy joes', time: '30 min', svg: pic('Joes'), cooked: false, tomorrow: TM, planned: 3 });
      out.tonight = sk._skDinnerTile(); out.tiles = sk._skTiles();
      out.watched = sk._collectWatched(); out.sigA = sk._sigExtra(sk._hass);
      put(id, 'Sloppy Joes', { recipe: 'sloppyjoes', short: 'Sloppy joes', time: '30 min', svg: pic('Joes'), cooked: true, tomorrow: null, planned: 3 }, 'b');
      out.made = sk._skDinnerTile(); out.sigB = sk._sigExtra(sk._hass);
      put(tid, 'Chicken Ramen', { recipe: 'ramen', svg: pic('Ramen'), date: '2026-09-24' }, 'c');
      out.sigC = sk._sigExtra(sk._hass);
      put(id, 'Sloppy Joes', { recipe: 'sloppyjoes', short: 'Sloppy joes', time: '30 min', svg: pic('Joes'), cooked: false, tomorrow: TM, planned: 3 });
      sk._testNow = new Date(2026, 8, 23, 20, 30).getTime();
      out.later = sk._skDinnerTile();
      put(tid, 'Salmon', { recipe: 'salmon', svg: pic('Salmon'), date: '2026-09-24' });
      out.mismatch = sk._skDinnerTile();
      sk._testNow = new Date(2026, 8, 23, 17, 0).getTime();
      put(id, 'Sloppy Joes', { recipe: 'sloppyjoes', short: 'Sloppy joes', time: '30 min', svg: '<svg onload="alert(1)"></svg>', cooked: false, tomorrow: null, planned: 3 });
      out.hostile = sk._skDinnerTile();
      put(id, 'Nothing planned', { recipe: null, tomorrow: null, planned: 0 });
      out.empty = sk._skDinnerTile();
      put(id, 'Nothing planned', { recipe: null, tomorrow: null, planned: 2 });
      out.gap = sk._skDinnerTile();
      put(id, 'Nothing planned', { recipe: null, tomorrow: null, planned: 0, date: '2026-09-22' });
      out.stale = sk._skDinnerTile();
      st[id] = { entity_id: id, state: 'unavailable', attributes: {}, last_changed: '', last_updated: '' };
      out.off = sk._skDinnerTile();
      put(id, 'Mystery', { recipe: 'mystery', short: null, time: null, svg: null, cooked: false, tomorrow: null, planned: 1 });
      out.bare = sk._skDinnerTile();
    } finally { sk._config = cfg; sk._testNow = was; delete st[id]; delete st[tid]; }
    out.unconfigured = sk._skDinnerTile();
    const ok = {
      tonight: /<b>30<\/b><small>min<\/small>/.test(out.tonight) && />Sloppy joes</.test(out.tonight) && /aria-label="Joes"/.test(out.tonight)
        && /data-sknav="\/kitchen-app"/.test(out.tonight) && !/sk-dnck|Tomorrow<|mdi:silverware/.test(out.tonight),
      inGrid: /sk-dntile/.test(out.tiles) && (out.tiles.indexOf('sk-lktile') < 0 || out.tiles.indexOf('sk-lktile') < out.tiles.indexOf('sk-dntile')),
      watched: out.watched.includes(id) && out.watched.includes(tid) && out.sigA !== out.sigB && out.sigB !== out.sigC,
      made: /sk-dnck/.test(out.made) && /, made"/.test(out.made),
      later: /Tomorrow</.test(out.later) && /<b>65<\/b>/.test(out.later) && />Chicken ramen</.test(out.later) && /aria-label="Ramen"/.test(out.later),
      mismatch: /Tomorrow</.test(out.mismatch) && !/aria-label="Salmon"/.test(out.mismatch) && /mdi:silverware/.test(out.mismatch),
      hostile: !/onload/.test(out.hostile) && /mdi:silverware/.test(out.hostile),
      empty: /<b>0<\/b><small>planned/.test(out.empty) && /Plan the week/.test(out.empty) && !/ps-nodata/.test(out.empty),
      gap: /<b>2<\/b>/.test(out.gap) && /Nothing tonight/.test(out.gap),
      stale: /ps-nodata/.test(out.stale) && !/Plan the week|planned</.test(out.stale),
      off: /ps-nodata/.test(out.off) && /no reading/.test(out.off),
      bare: /mdi:silverware/.test(out.bare) && /ps-nodata/.test(out.bare) && />Mystery</.test(out.bare),
      unconfigured: out.unconfigured === '',
    };
    const bad = Object.keys(ok).filter((k) => !ok[k]);
    if (bad.length) console.log('    dinner: ' + bad.join(' '));
    return !bad.length;
  });
  check('dinner: the card draws no dishes of its own, the picture is the app one', () => {
    const src = fs.readFileSync(new URL('../src/88i-sky-dinner.js', import.meta.url), 'utf8');
    return !/SHAPE|HEROES|function dish\(/.test(src) && /function skDinSvg\(/.test(src);
  });
  check('dinner: the picture check keeps a real dish and refuses anything active', () => {
    const real = '<svg class="dish-svg" viewBox="0 0 200 156"><defs><clipPath id="wkd-tonight"><path d="M1 1"/></clipPath></defs><g clip-path="url(#wkd-tonight)"></g></svg>';
    const nope = ['<svg><script>x</script></svg>', '<svg onload="x"></svg>', '<svg><image href="http://x"/></svg>', '<svg><path style="fill:url(http://x)"/></svg>',
      '<svg><foreignObject></foreignObject></svg>', '<div></div>', '<svg><a xlink:href="javascript:x"></a></svg>', null, 42];
    const cfg = sk._config, st = sk._hass.states, id = 'sensor.t_dn2_tonight', was = sk._testNow;
    sk._config = { ...cfg, dinner: { entity: id } };
    sk._testNow = new Date(2026, 8, 23, 17, 0).getTime();
    const tile = (svg) => { st[id] = { entity_id: id, state: 'Soup', attributes: { date: '2026-09-23', recipe: 'soup', time: '10 min', svg }, last_changed: '', last_updated: '' }; return sk._skDinnerTile(); };
    try {
      const kept = tile(real).includes(real);
      const refused = nope.map(tile).every((h) => /mdi:silverware/.test(h) && !/<script|onload|foreignObject|javascript:|http:\/\/x/.test(h));
      return kept && refused;
    } finally { sk._config = cfg; sk._testNow = was; delete st[id]; }
  });
  check('lake: the Home tile is the gap to full pond on a depth post, and opens the lake sheet', (() => {
    const cfg = sk._config, st = sk._hass.states;
    const ids = ['sensor.t_lake', 'sensor.t_lee'];
    const saved = ids.map((id) => st[id]);
    const put = (id, state) => { st[id] = { entity_id: id, state: String(state), attributes: {}, last_changed: '', last_updated: '' }; };
    const savedLk = sk._skLk;
    const now = Date.now();
    sk._config = { ...cfg, lake: { entity: ids[0], name: 'Cedar Mountain', full: 795, normal: 794.2, floats: 797, also: [{ entity: ids[1], name: 'Lower Lake', full: 613 }] } };
    try {
      put(ids[0], '791.79'); put(ids[1], '603.57');
      /* No history yet: a number, no arrow, no chip — never a level arrow. */
      sk._skLk = { at: now, busy: false, hr: [], day: [], err: null };
      const bare = sk._skLakeTile(), bareSheet = sk._skLakeSheet();
      /* Rising 1.6 ft over two days, 0.06 ft in the last 6h. */
      const hr = [];
      for (let k = 72; k >= 1; k--) hr.push({ t: now - k * 36e5, v: k > 48 ? 790.19 : 790.19 + (48 - k) / 48 * 1.6 });
      sk._skLk = { at: now, busy: false, hr, day: hr.filter((p, i) => i % 24 === 0), err: null };
      const tile = sk._skLakeTile(), tiles = sk._skTiles();
      sk._config = { ...sk._config, lake: { ...sk._config.lake, estimated_before: new Date(now - 24 * 36e5).toISOString() } };
      sk._skLkR = 'w';
      const est = sk._skLakeSheet();
      sk._config = { ...sk._config, lake: { ...sk._config.lake, estimated_before: undefined } };
      sk._skLkR = 'w';
      const sheet = sk._skLakeSheet();
      sk._skLkR = 'y';
      const year = sk._skLakeSheet();
      /* Down half a foot over two days, up a hair since lunch: falling. */
      const keepLk = sk._skLk, dn = [];
      for (let k = 72; k >= 1; k--) dn.push({ t: now - k * 36e5, v: k > 6 ? 792.2 - (72 - k) / 66 * 0.6 : 791.6 + (6 - k) * 0.03 });
      sk._skLk = { at: now, busy: false, hr: dn, day: [], err: null };
      const fell = sk._skLakeTile();
      sk._skLk = keepLk;
      /* The long views: nothing loaded yet waits (it is fetched on demand),
         loaded draws a min-max band labelled by year from the first point. */
      sk._skLkR = 'all';
      const allWait = sk._skLakeSheet();
      const mo = [];
      for (let k = 250; k >= 1; k--) mo.push({ t: now - k * 30 * 864e5, v: 792 + Math.sin(k / 6), lo: 791 + Math.sin(k / 6), hi: 793 + Math.sin(k / 6) });
      sk._skLk = { ...sk._skLk, long: { all: { at: now, busy: false, pts: mo, err: null }, y5: { at: now, busy: false, pts: null, err: 'nope' } } };
      const all = sk._skLakeSheet();
      sk._skLkR = 'y5';
      const y5err = sk._skLakeSheet();
      sk._sheet = 'lake';
      const via = sk._sheetHtml([]);
      sk._sheet = null;
      /* Offline: a dash and a hatched post, not a zero. */
      put(ids[0], 'unavailable');
      const off = sk._skLakeTile();
      /* A recorder failure is said, not drawn as a flat lake. */
      put(ids[0], '791.79');
      sk._skLk = { at: now, busy: false, hr: null, day: null, err: 'boom' };
      const err = sk._skLakeSheet();
      const watched = sk._collectWatched();
      sk._config = cfg;
      const none = sk._skLakeTile() + sk._skLakeSheet();
      return /<b>−3\.2<\/b><small>ft<\/small>/.test(bare) && !/sk-lkdir/.test(bare) && !/sk-lkchip/.test(bareSheet) &&
        /aria-label="No history yet"/.test(bareSheet) &&
        /data-sheet="lake"/.test(tile) && /sk-lkdir up/.test(tile) && />Lake · rising</.test(tile) && !/sk-tlab">Cedar/.test(tile) && /class="full"/.test(tile) && /class="fl"/.test(tile) &&
        /sk-lktile/.test(tiles) && /sk-lkdir down/.test(fell) &&
        /<b>791\.79<\/b>/.test(sheet) && /sk-lkchip/.test(sheet) && />1\.6 ft · 2d/.test(sheet) && /Full 795/.test(sheet) && /Normal 794\.2/.test(sheet) &&
        /Lower Lake/.test(sheet) && /−9\.4<small>ft/.test(sheet) && /\+0\.03<small>ft\/h/.test(sheet) && !/\+1\.6 ft/.test(sheet) && /class="ln"/.test(sheet) &&
        /data-sklkr="y" aria-selected="true"/.test(year) && /sk-lkchart wait/.test(year) &&
        /sk-lkbody/.test(via) && !/class="sk-lake[" ]/.test(sheet) && /* the Lakeshore hero owns .sk-lake (absolute, bottom strip) */
        /sk-lkchart wait/.test(allWait) && /data-sklkr="y5"[^>]*>5Y</.test(allWait) && /data-sklkr="all"[^>]*>All</.test(allWait) &&
        /class="ar band"/.test(all) && /data-scrub="lake"><div class="ps-cross" hidden>/.test(all) && /viewBox="0 -4 326 176"/.test(all) && /class="tk"/.test(all) && /sk-lkrefs[^]*Full 795/.test(all) &&
        (all.match(/class="ax"/g) || []).length <= 8 && /data-readout="lake"/.test(sheet) && /Full 795/.test(sheet) &&
        /* The readout: the nearest REAL point (not the thinned line), with its span and an ≈ before the estimate ended. */
        (() => { sk._lakeData = { rk: 'all', t0: mo[0].t, t1: now, pts: mo, est: now, band: true };
          const r0 = sk._skLakeReadout(0), r1 = sk._skLakeReadout(1);
          sk._lakeData = { rk: 'w', t0: now - 7 * 864e5, t1: now, pts: [{ t: now - 3600e3, v: 791.5 }], est: null, band: false };
          const rw = sk._skLakeReadout(0.5);
          return new RegExp('<b>≈' + mo[0].v.toFixed(2) + '</b>').test(r0) && /sk-lkspan">\d{3}\.\d–\d{3}\.\d/.test(r0) && new RegExp(String(new Date(mo[0].t).getFullYear())).test(r0) &&
            new RegExp('<b>≈' + mo[mo.length - 1].v.toFixed(2) + '</b>').test(r1) && /<b>791\.50<\/b>/.test(rw) && !/≈/.test(rw) && !/sk-lkspan/.test(rw); })() && new RegExp('>' + (new Date(mo[0].t).getFullYear() + 1) + '</text>').test(all) && /since \d{4}/.test(all) &&
        /would not load — nope/.test(y5err) &&
        /class="ln est"/.test(est) && /class="ln"/.test(est) && />≈1\.6 ft · 2d/.test(est) && /earlier part estimated/.test(est) &&
        !/ln est/.test(sheet) && !/≈/.test(sheet) &&
        /ps-nodata/.test(off) && /sk-lkpost none/.test(off) &&
        /would not load — boom/.test(err) && !/class="ln"/.test(err) &&
        ids.every((id) => watched.indexOf(id) >= 0) && none === '';
    } finally {
      sk._config = cfg; sk._skLk = savedLk; sk._skLkR = undefined; sk._sheet = null;
      ids.forEach((id, i) => { if (saved[i]) st[id] = saved[i]; else delete st[id]; });
    }
  })());
  check('a switch row (the Scentsy) toggles through its own domain, not light.*', (() => {
    const SH = customElements.get('purdy-shell-card');
    const sh = Object.create(SH.prototype), got = [];
    sh._hass = { callService: (d, s, data) => got.push(d + '.' + s + ':' + data.entity_id) };
    sh._lightToggle('switch.scentsy_switch');
    sh._lightToggle('light.kitchen');
    return got.join('|') === 'switch.toggle:switch.scentsy_switch|light.toggle:light.kitchen';
  })());
  check('an open tray dims the page behind it plainly, in each theme, and covers the dock\'s neighbours', (() => {
    const css = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
    const base = (css.match(/\.sk-fanx \{[^}]*\}/) || [''])[0];
    const light = (css.match(/:host\(\[data-sk-theme="light"\]\) \.sk-fanx \{[^}]*\}/) || [''])[0];
    return /rgba\(3,5,10,\.62\)/.test(base) && !/backdrop-filter/.test(base) && /rgba\(10,14,23,\.38\)/.test(light);
  })());
  check('the lake chart reads back through the shell scrub, not a sideways scroller', (() => {
    const css = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
    const lk = fs.readFileSync(new URL('../src/88f-sky-lake.js', import.meta.url), 'utf8');
    const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
    return !/sk-lkscroll/.test(css + lk) && /data-scrub="lake"/.test(lk) && /data-readout="lake"/.test(lk) &&
      /kind === "lake"/.test(core) && /this\._skLakeReadout\(f\)/.test(core);
  })());
  check('the server pages are reachable from a Home tile, with power and parity actions', (() => {
    const pg = fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8');
    return /data-skmode="systems"/.test(skSrc) && /this\._skSys\(faults\)/.test(skSrc) && /this\._syPower\(s\)/.test(pg) && /this\._syParity\(s\)/.test(pg);
  })());
  check('now-playing rows open the Media tab', /data-sktab="media"/.test(sk._playTarget('listen')) &&
    /data-face="watch"/.test(sk._playTarget('watch')));

  /* Zero vs missing, at the new surface: a vacuum with no battery reading is
     a dash, never 0%. */
  check('a tile with no reading draws the missing state, not a zero', (() => {
    const t = sk._skTiles();
    return /ps-nodata/.test(t) && !/<b>0<\/b><small>%/.test(t);
  })());

  /* The dark vocabulary is rewritten for paper, in the sheet and in markup. */
  check('the sky stylesheet is the shell\'s, rewritten, with no white-alpha left in that part', (() => {
    const shellPart = SH.styles.replace(/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/g, 'rgba(var(--sk-fg),');
    return SK.styles.indexOf(shellPart) === 0 && !/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/.test(shellPart);
  })());
  check('patched markup routes white-alpha through --sk-fg',
    sk._skInk('<i style="background:rgba(255,255,255,.1)"></i>') === '<i style="background:rgba(var(--sk-fg),.1)"></i>');
  check('the shell\'s own stylesheet is untouched by the rewrite', /rgba\(255,255,255,/.test(SH.styles));

  /* Baby's tab exists only where there is a nursery section. */
  check('the dock drops a tab whose section is absent', (() => {
    const c = skCfg(); c.sections = c.sections.filter((x) => x.type !== 'nursery');
    const s2 = new SK(); s2.setConfig(c); s2._hass = d2Hass();
    const d = s2._skDock('home');
    return !/data-sktab="baby"/.test(d) && /data-sktab="climate"/.test(d);
  })());
  /* Climate with `app:` (v1.124.0): the GTTC panel is Climate's page, so the
     tab goes and the Home card carries the goal and links out, like Garage. */
  {
    const appCfg = () => { const c = skCfg(); c.sections = c.sections.map((x) => x.type === 'climate' ? { ...x, app: '/gttc-schedule' } : x); return c; };
    const sa = new SK(); sa.setConfig(appCfg()); sa._hass = d2Hass();
    const dock = sa._skDock('home'), home = sa._skHome([]).html;
    const card = (home.match(/<div class="sk-card[^>]*id="sk-c-clim"[^>]*>/) || [''])[0];
    check('app: the dock has no Climate tab', !/data-sktab="climate"/.test(dock) && /data-sktab="baby"/.test(dock));
    check('app: the Home card links to the app instead of a tab', /data-sknav="\/gttc-schedule"/.test(card) && !/data-sktab=/.test(card));
    check('app: the Home card carries both goal steppers', (home.match(/data-step="-?1"/g) || []).length === 2);
    check('app: a #climate bookmark does not open a tab that is gone', (() => {
      const s3 = new SK(); s3.setConfig(appCfg()); s3._hass = d2Hass(); s3._skTab = 'home';
      const was = globalThis.location; globalThis.location = { hash: '#climate' };
      try { s3._skFromHash(); } finally { globalThis.location = was; }
      return s3._skTab === 'home';
    })());
    check("the nursery tab opens by its key and by the configured name", ['#baby', '#kiddo'].every((hash) => {
      const c = skCfg(); c.sections = c.sections.map((x) => x.type === 'nursery' ? { ...x, name: 'Kiddo' } : x);
      const s4 = new SK(); s4.setConfig(c); s4._hass = d2Hass(); s4._skTab = 'home';
      const was = globalThis.location; globalThis.location = { hash };
      try { s4._skFromHash(); } finally { globalThis.location = was; }
      return s4._skTab === 'baby';
    }));
    check('without app: the Climate tab and its Home link are unchanged', /data-sktab="climate"/.test(sk._skDock('home')) && /id="sk-c-clim"[^>]*data-sktab="climate"/.test(sk._skHome([]).html));
  }
  /* Scroll effects never render: the frame writes styles, never calls _render. */
  check('the scroll frame never calls _render', (() => {
    const f = skSrc.slice(skSrc.indexOf('  _skFrame() {'), skSrc.indexOf('  getCardSize() {'));
    return f.length > 200 && !/this\._render\(/.test(f);
  })());
  check('the scroll listener is removed with the same capture flag it was added with',
    /addEventListener\("scroll", this\._skOnScroll, \{ capture: true, passive: true \}\)/.test(skSrc) &&
    /removeEventListener\("scroll", this\._skOnScroll, \{ capture: true \}\)/.test(skSrc));
  check('theme: dark and light pin the palette; auto follows HA', (() => {
    const a = new SK(); a.setConfig({ ...skCfg(), theme: 'dark' }); a._hass = { themes: { darkMode: false } };
    const b = new SK(); b.setConfig({ ...skCfg(), theme: 'auto' }); b._hass = { themes: { darkMode: true } };
    const c = new SK(); c.setConfig({ ...skCfg(), theme: 'light' }); c._hass = { themes: { darkMode: true } };
    return a._skDark() === true && b._skDark() === true && c._skDark() === false;
  })());
  /* ---- scroll audit (v1.96.1) ---------------------------------------------
   * Two feedback loops and a phantom volume write, each measured in a real
   * browser before the fix: the pill row grew the sticky bar and pushed the
   * card it was reporting back out from under it; the mini bar hid with a
   * negative margin and so changed the page's length mid-scroll; and a
   * vertical swipe starting on the ladder sent volume_set on pointercancel. */
  const skCss = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
  const cssRule = (sel) => { const m = skCss.match(new RegExp('\\n\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}')); return m ? m[1] : null; };
  check('the pill row hangs out of flow, so a pill cannot move the cards it reports', () => {
    const r = cssRule('.sk-pills');
    return !!r && /position: absolute/.test(r) && /top: 100%/.test(r);
  });
  check('turning the pills on never changes an in-flow height', () =>
    !/\.sk-bar\.pilled \.sk-pills \{[^}]*height/.test(skCss) && !/\.sk-bar\.pilled \{[^}]*(height|padding)/.test(skCss));
  check('the mini bar steps aside with paint only, never a margin', () =>
    ['.sk-mini', '.sk-mini.slim', '.sk-mini.np'].every((sel) => { const r = cssRule(sel); return r != null && !/margin/.test(r); }));
  /* v1.113.2 — six pills on a phone that fits four: the row scrolled
   * sideways with nothing to say more were there. It wraps, and the bar's
   * ground follows the measured height of the lit pills. */
  check('the pill row wraps rather than scrolling sideways', () => {
    const r = cssRule('.sk-pills');
    return !!r && /flex-wrap: wrap/.test(r) && !/overflow/.test(r) && !/height:/.test(r);
  });
  check('an unlit pill takes no room, so it cannot start a row', () =>
    /\.sk-pill \{[^}]*margin: 0;/.test(skCss) && !/gap/.test(cssRule('.sk-pills') || 'gap'));
  check('the bar ground grows to the measured pill rows', () =>
    /\.sk-bar\.pilled \.sk-barbg \{ bottom: calc\(-1 \* var\(--sk-pillh/.test(skCss) &&
    /this\._skPillFit\(root, bar, any\)/.test(skSrc) && /_skPillH \|\| 46/.test(skSrc));
  check('a pill has a gap between on and off', () => /was \? b < line \+ \d+ : b < line/.test(skSrc));
  check('the mini bar measures direction from where it last turned, per view', () => {
    const f = skSrc.slice(skSrc.indexOf('  _skFrame() {'), skSrc.indexOf('  _skCover() {'));
    return /this\._skAnchorView !== view/.test(f) && !/_skLastY/.test(skSrc);
  });
  const ladSrc = skSrc.slice(skSrc.indexOf('this._each("#sk-ladder, #sk-tnvol"'), skSrc.indexOf('the alive ---'));
  check('a cancelled ladder gesture sends nothing and puts the rungs back', () => {
    const m = ladSrc.match(/const cancel = \(\) => \{([^}]*)\}/);
    return !!m && !/callService/.test(m[1]) && /restore\(\)/.test(m[1]) &&
      /addEventListener\("pointercancel", cancel, true\)/.test(ladSrc) && !/"pointercancel", up/.test(ladSrc);
  });
  check('the ladder paints nothing on pointerdown — a vertical move lets go', () => {
    const down = ladSrc.slice(0, ladSrc.indexOf('const set ='));
    return !/set\(e\)/.test(ladSrc) && /dy > 10 && dy >= dx/.test(ladSrc) && /dx <= 10 \|\| dx <= dy/.test(ladSrc) && !/_dragging = true/.test(down);
  });
  /* ---- light rows: a scroll is not a tap (v1.96.2) -------------------------
   * "If I go to scroll I immediately misspress a light." The row toggled on
   * ANY release without a drag, and a drag began at 5px sideways. Driven
   * through the real handlers on a fake row, so the assertions are about what
   * the gesture DOES, not what the source says. */
  const lightRig = () => {
    const h = {}, rowH = {};
    const calls = { toggle: 0, bri: 0 };
    const sh = Object.create(SH.prototype);
    const row = {
      dataset: { light: 'light.x', dim: '1' },
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener(t, f) { rowH[t] = f; },
      getBoundingClientRect: () => ({ left: 0, width: 300, top: 0, height: 60 }),
      querySelector: () => null, style: { setProperty() {} },
    };
    sh.shadowRoot = { addEventListener(t, f) { h[t] = f; }, removeEventListener(t, f) { if (h[t] === f) delete h[t]; } };
    sh._each = (sel, fn) => { if (sel === '[data-light]') fn(row); };
    sh._render = () => {};
    sh._lightToggle = () => { calls.toggle++; };
    sh._lightSetBri = () => { calls.bri++; };
    sh._paintLight = () => {};
    sh._bindLights();
    const ev = (x, y) => ({ clientX: x, clientY: y, target: { closest: () => null } });
    return {
      sh, calls,
      down: (x, y) => rowH.pointerdown(ev(x, y)),
      move: (x, y) => h.pointermove && h.pointermove(ev(x, y)),
      up: (x, y) => h.pointerup && h.pointerup(ev(x, y)),
    };
  };
  check('a still tap on a light row toggles it', () => {
    const r = lightRig(); r.down(100, 30); r.up(100, 30);
    return r.calls.toggle === 1 && r.calls.bri === 0;
  });
  check('a short vertical scroll that lifts before the browser claims it toggles nothing', () => {
    const r = lightRig(); r.down(100, 30); r.move(102, 42); r.up(102, 44);
    return r.calls.toggle === 0 && r.calls.bri === 0;
  });
  check('a diagonal scroll never becomes a dim drag', () => {
    const r = lightRig(); r.down(100, 30); r.move(107, 34); r.move(112, 52); r.move(130, 90); r.up(130, 90);
    return r.calls.toggle === 0 && r.calls.bri === 0;
  });
  check('a touch that stops a coasting page toggles nothing', () => {
    const r = lightRig(); r.sh._scrollAt = Date.now() - 40; r.down(100, 30); r.up(100, 30);
    return r.calls.toggle === 0;
  });
  check('a page that scrolled under a still finger toggles nothing', () => {
    const r = lightRig(); r.down(100, 30); r.sh._scrollAt = Date.now() + 5; r.up(100, 30);
    return r.calls.toggle === 0;
  });
  check('a deliberate sideways drag still dims', () => {
    const r = lightRig(); r.down(100, 30); r.move(120, 32); r.move(160, 33); r.up(160, 33);
    return r.calls.bri > 0 && r.calls.toggle === 0;
  });
  const lightSrc = fs.readFileSync(new URL('../src/76-shell-lights.js', import.meta.url), 'utf8');
  check('the warmth track sends nothing on pointerdown and lets go of a vertical move', () => {
    const w = lightSrc.slice(lightSrc.indexOf('this._each("[data-lwarm]"'), lightSrc.indexOf('/* The tree in the sky.'));
    const down = w.slice(w.indexOf('el.addEventListener("pointerdown"'));
    return w.length > 200 && !/set\(e\)/.test(down) && /dy > 8 && dy >= dx\) \{ cancel\(\); return; \}/.test(w);
  });
  check('the shell hears scrolls from the view and from its own sheets, and unhooks the window', () => {
    const core = fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8');
    return /shadowRoot\.addEventListener\("scroll", this\._onAnyScroll, \{ capture: true, passive: true \}\)/.test(core) &&
      /window\.addEventListener\("scroll", this\._onAnyScroll, \{ capture: true, passive: true \}\)/.test(core) &&
      /window\.removeEventListener\("scroll", this\._onAnyScroll, \{ capture: true \}\)/.test(core);
  });

  /* ---- the v1.97.3 audit (2026-11-23) ------------------------------------ */
  const pgSrc = fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8');
  check('Skylight styles size from the scale, not loose pixels', () => {
    const own = SK.styles.slice(SH.styles.length);
    return own.length > 5000 && (own.match(/font-size: *[0-9.]+px/g) || []).length === 0;
  });
  check('the night light is a two-tap arm while the Hatch plays, a plain toggle otherwise', () => {
    const asleep = sk._skJLightBtn({ light: 'light.nl' }, { playing: true });
    const awake = sk._skJLightBtn({ light: 'light.nl' }, { playing: false });
    return /data-skarm="nl"/.test(asleep) && /data-sktog="light\.nl"/.test(asleep) && !/data-sktoggle=/.test(asleep) &&
      /data-sktoggle="light\.nl"/.test(awake) && !/data-skarm=/.test(awake);
  });
  check('an armed tap can toggle as well as press', /if \(el\.dataset\.sktog\) this\._hass\.callService\(el\.dataset\.sktog\.split/.test(skSrc));
  /* v1.135.0 */
  check('a room read through its fallback draws as missing on the phone strip', () => {
    const rooms = [{ r: { name: 'Living Room' }, t: 71.2, col: '#f00' }, { r: { name: 'Kitchen' }, t: 72.5, via: 'thermostat', col: '#0f0' }];
    const html = sk._skRoomsHome(rooms);
    return /sk-rstrip/.test(html) && /<b>71\.2°<\/b><small>Living<\/small>/.test(html) && /rc off[^>]*><span class="sw"><\/span><b>—<\/b><small>Kitchen/.test(html) && !/72\.5/.test(html);
  });
  check('a held light row keeps its width: half is decided by the snapshot, not by .on', () =>
    /_lightHalf && this\._lightHalf\.has\(l\.id\)/.test(fs.readFileSync(new URL('../src/76-shell-lights.js', import.meta.url), 'utf8')) &&
    /\.pl-row\.half \{ grid-column: auto; \}/.test(SK.styles) && !/pl-row:not\(\.on\)/.test(SK.styles));
  check('two paused rooms read "2 paused", never "2 playing"', () => {
    const p = sk._skPlayingChip([{ st: { state: 'paused' } }, { st: { state: 'paused' } }]);
    const q = sk._skPlayingChip([{ st: { state: 'playing' } }, { st: { state: 'paused' } }]);
    const one = sk._skPlayingChip([{ st: { state: 'playing' } }]);
    return /2 paused/.test(p) && !/playing/.test(p) && /1 playing/.test(q) && one === '';
  });
  /* ---- the Baby pages (v1.105.0) ---- */
  const jSrc = fs.readFileSync(new URL('../src/88e-sky-baby.js', import.meta.url), 'utf8');
  check('a hand-logged night walks as one unwatched stretch: wake-ups "?", never slept through', () => {
    const t = Date.now() - 864e5;
    const [n] = SH.helpers.manualSessions(SH.helpers.parseManual(`${Math.round(t / 60000)}~645~n`), { now: Date.now() });
    const html = sk._skJEvents(n, {});
    return /Not watched/.test(html) && /wake-ups \?/.test(html) && !/slept through/.test(html) && !/null/.test(html);
  });
  check('a door night walks with the sleep between trips as rows, the longest tagged', () => {
    const t = Date.now() - 864e5, H = 3600000;
    const n = { from: t, to: t + 12 * H, wokeAt: t + 12 * H, settledAt: t + 0.3 * H, settleMinutes: 18, asleepMinutes: 700,
      events: [t + 2 * H, t + 7 * H], doorAt: [t + 2 * H, t + 2.2 * H, t + 7 * H], interventions: 2, night: true };
    const html = sk._skJEvents(n, {});
    return (html.match(/class="sk-ev st/g) || []).length === 3 && /12m in the room/.test(html)
      && (html.match(/sk-best/g) || []).length === 1 && /data-a="/.test(html);
  });
  check('a night with no trips reads slept through, with no longest tag', () => {
    const t = Date.now() - 864e5, H = 3600000;
    const n = { from: t, to: t + 11 * H, settledAt: t, settleMinutes: 0, asleepMinutes: 660, events: [], doorAt: [], interventions: 0, night: true };
    const html = sk._skJEvents(n, {});
    return /slept through/.test(html) && !/sk-best/.test(html);
  });
  check('wake-ups print "?" for unknown and a floor for an outage or 3+, never "null"', () => {
    const w = (o) => SH.helpers.babyWakes(o);
    return w({ interventions: null }) === '?' && w({ interventions: 2, blindMin: 40 }) === '2+' && w({ interventions: 3, wakesPlus: true }) === '3+' && w({ interventions: 0 }) === '0';
  });
  check('the night logger takes the tab over in ember while a night is logged away', () => {
    const t0 = Date.now() - 3 * 3600000;
    const [live] = SH.helpers.manualSessions(SH.helpers.parseManual(`${Math.round(t0 / 60000)}~a~n~w60+`), { now: Date.now() });
    const html = sk._skBabyLogger({ sec: {}, m: {} }, live);
    return /data-jback="1"/.test(html) && /Back asleep/.test(html) && /data-jarm="jup"/.test(html) && !/data-jwoke/.test(html)
      && /:host\(\[data-sk-ember\]\)/.test(SK.styles) && /toggleAttribute\("data-sk-ember"/.test(skSrc);
  });
  check('the night logger offers its start time, steps a draft, and writes once on Save', () => {
    const jbSrc = fs.readFileSync(new URL('../src/88e-sky-baby.js', import.meta.url), 'utf8');
    const M = 60000, t = 29000004 * M, wrote = [];
    const s = Object.create(sk);
    Object.assign(s, { _skJBed: null, _render() {}, _nowMs: () => t + 90 * M, _nurserySection: () => ({}), _manualLive: () => ({ start: t }),
      _manualStartLimits: () => ({ lo: t - 42 * M, hi: t + 90 * M }), _manualRestart: (a) => wrote.push(a) });
    const shut = s._skJBedHtml({ from: t }, t + 90 * M);
    s._skJBedTap('open'); s._skJBedTap('-5'); const one = s._skJBed.at;
    s._skJBedTap('-30'); s._skJBedTap('-30'); const low = s._skJBedHtml({ from: t }, t + 90 * M);
    const quiet = wrote.length === 0;
    s._skJBedTap('save');
    return /data-jbedt="open"/.test(shut) && one === t - 4 * M && /data-jbedt="-5"[^>]*disabled/.test(low) && quiet
      && wrote.length === 1 && wrote[0] === t - 42 * M && s._skJBed === null
      && /this\._each\("\[data-jbedt\]"/.test(jbSrc) && /\$\{this\._skJBedHtml\(live, now\)\}/.test(jbSrc);
  });
  /* ---- a missed night is logged after the fact (v1.108.0) ---- */
  {
    const H = 3600000, key = (d) => SH.helpers.dayKey ? SH.helpers.dayKey(d) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date(2026, 10, 27, 0, 0, 0).getTime();
    const yk = key(new Date(today - 12 * H)), dk = key(new Date(today - 36 * H));
    const nap = { from: today - 24 * H + 10.5 * H, to: today - 24 * H + 11.75 * H, wokeAt: today - 24 * H + 11.75 * H, night: false, day: yk, manual: true };
    const older = { from: today - 48 * H + 20.25 * H, to: today - 48 * H + 31 * H, wokeAt: today - 48 * H + 31 * H, night: true, day: dk, manual: true };
    const m = { sessions: [older, nap], todayKey: key(new Date(today)) };
    const s3 = Object.create(sk); s3._nowMs = () => today + 9 * H;
    check('a day with no night offers his usual night to log, after anything else that day', () => {
      const g = s3._skJNightGhost(m, yk);
      return !!g && g.a === today - 24 * H + 19.5 * H && g.b === today + 7 * H;
    });
    check('a day that has a night offers nothing to log', () => s3._skJNightGhost(m, dk) === null);
    check('a night ghost never runs into the future', () => {
      const s4 = Object.create(sk); s4._nowMs = () => today + 2 * H;
      const g = s4._skJNightGhost(m, yk);
      return !!g && g.b === today + 2 * H;
    });
    check('a ghost shorter than a night is not offered', () => {
      const s4 = Object.create(sk); s4._nowMs = () => today - 2 * H;
      return s4._skJNightGhost(m, yk) === null;
    });
    check('two nights on record set the usual window, wake past midnight', () => {
      const n2 = Object.assign({}, older, { from: older.from + 60 * 60000 - 24 * H, wokeAt: older.wokeAt - 24 * H, day: key(new Date(today - 60 * H)) });
      const u = s3._skJUsualNight({ sessions: [older, n2] });
      return u.a === 20 * 60 + 45 && u.b === 31 * 60;
    });
    check('Last night is not a night from two days back wearing the label', /const isLast = n && \(n\.active \|\| n\.day === yk/.test(jSrc) && /isLast \? "Last night"/.test(jSrc));
    check('logging a missed night is wired from the card and the Timeline, and opens its sheet', (jSrc.match(/data-jlognight="\$\{/g) || []).length === 2 && /\[data-jlognight\]/.test(jSrc) && /this\._openNapEdit\(hit\.from\)/.test(jSrc));
  }
  check('the page holds still behind an open sheet, keyed to the sheet actually drawn', () => {
    const el = { style: { overflow: 'auto' } };
    const s5 = Object.create(sk); s5._skScroller = () => el; s5._skLocked = null;
    s5._skLockPage(true); const held = el.style.overflow === 'hidden';
    s5._skLockPage(true); s5._skLockPage(false);
    return held && el.style.overflow === 'auto' && /this\._skLockPage\(!!sheet\)/.test(skSrc) && /this\._skLockPage\(false\);/.test(skSrc);
  });
  check('the correction drag binds its release to the window, never pointer capture', /window\.addEventListener\("pointerup", up\)/.test(jSrc) && !/setPointerCapture/.test(jSrc));
  check('every Baby page is dispatched and every page title is named', ['timeline', 'walk', 'weeks'].every((p) => new RegExp(`_skJPage === "${p}"`).test(jSrc) && SH.helpers.babyPages[p]));
  check('a player that reports no volume is a dash, never 0', /volume_level : null;/.test(pgSrc) && !/volume_level : 0;/.test(pgSrc) && /pv == null \? "—"/.test(pgSrc));
  check('a thermostat with no current_temperature is missing, not 0°', /ct == null \|\| ct === "" \? null : Number\(ct\)/.test(pgSrc));
  check('the litter and washer tiles land on their own House cards', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'crew').litter = { entity: 'vacuum.lb', waste_drawer: 'sensor.dr' };
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass(); h.states['input_select.w'] = { state: 'Running', attributes: {} };
    h.states['sensor.dr'] = { state: '40', attributes: {} }; h.states['vacuum.lb'] = { state: 'docked', attributes: {} };
    s2._hass = h;
    const t = s2._skTiles(), hs = skHouseAll(s2);
    return /data-skto="sk-c-litter"/.test(t) && /data-skto="sk-c-washer"/.test(t) &&
      /id="sk-c-litter"/.test(hs) && /id="sk-c-washer"/.test(hs);
  });
  check('House on the phone: three pages from the fan, and the fan Server opens the HomeNAS page', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'crew').litter = { entity: 'vacuum.lb', waste_drawer: 'sensor.dr' };
    c.server = { name: 'S', status: 'sensor.srv', meters: [] };
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass(); h.states['input_select.w'] = { state: 'Off', attributes: {} };
    h.states['sensor.dr'] = { state: '40', attributes: {} }; h.states['vacuum.lb'] = { state: 'docked', attributes: {} };
    h.states['sensor.srv'] = { state: 'online', attributes: {} };
    s2._hass = h;
    const pg = (g) => { s2._skHg = g; return s2._skHouse(); };
    const L = pg('lights'), C = pg('clean'), P = pg('pets'), S = pg('server');
    const before = (x, a, b) => x.search(a) >= 0 && x.search(b) > x.search(a);
    return /id="sk-c-lights"/.test(L) && !/id="sk-c-crew"/.test(L) && /<h1>Lights<\/h1>/.test(L) &&
      before(C, /id="sk-c-crew"/, /id="sk-c-washer"/) && !/id="sk-c-litter"/.test(C) &&
      /id="sk-c-litter"/.test(P) && !/id="sk-c-nas"/.test(P) &&
      S === L && !/data-sheet="notifications"/.test(L + C + P) &&
      /class="sk-tile" type="button" id="sk-c-washer"/.test(C) &&
      /g\.mode \? `data-skmode="\$\{g\.mode\}"`/.test(skSrc) && /key: "server"[^\n]*mode: "systems"/.test(skSrc);
  });
  check('HomeNAS on the phone: back names and returns to the tab you came from', () => {
    const cf = skCfg(); cf.server = { name: 'S', status: 'sensor.srv', meters: [] };
    const p = new SK(); p.setConfig(cf); p._hass = d2Hass();
    p._skTab = 'home'; const ph = p._skSys([]);
    p._skSize(1600); const dk = p._skSys([]);
    return /data-skback="1"><ha-icon icon="mdi:chevron-left"><\/ha-icon>Home</.test(ph) && /data-skback="1"><ha-icon icon="mdi:chevron-left"><\/ha-icon>House</.test(dk) &&
      /if \(!this\._skHas\("tab"\)\) \{ this\._skGo\(this\._skTab \|\| "home"\); return; \}/.test(skSrc);
  });
  check('the dock opens the House fan on the phone and goes straight to House from the tab tier up', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass();
    const phone = p._skDock('home');
    p._skSize(1600);
    const desk = p._skDock('home');
    return /data-skfan="house"/.test(phone) && !/data-sktab="house"/.test(phone) && /data-sktab="house"/.test(desk) && !/data-skfan/.test(desk);
  });
  check('the phone dock gains an Apps slot only when apps are configured, and never from the tab tier up', () => {
    const c = skCfg(); c.apps = [{ name: 'Climate', icon: 'mdi:thermostat', path: '/gttc' }, { name: 'Kitchen', path: '/k' }];
    const p = new SK(); p.setConfig(c); p._hass = d2Hass();
    const phone = p._skDock('home');
    const bare = new SK(); bare.setConfig(skCfg()); bare._hass = d2Hass();
    const none = bare._skDock('home');
    p._skSize(1600); const desk = p._skDock('home');
    const n = (phone.match(/class="sk-db/g) || []).length;
    return /data-skfan="apps"/.test(phone) && new RegExp(`--n:${n};`).test(phone) && !/data-skfan="apps"/.test(none) && !/data-skfan="apps"/.test(desk) && p._skAppsFan() === '';
  });
  check('the Apps tray draws one item per app with its one fact, skips admin-only apps for non-admins, and opens the path', () => {
    const c = skCfg(); c.apps = [
      { name: 'Climate', icon: 'mdi:thermostat', path: '/gttc', color: '#E8743B', hint: 'sensor.lr' }, { name: 'Kitchen', path: '/k', hint: 'sensor.kt' }, { name: 'Garage', path: '/g' },
      { name: 'Words', path: '/w' }, { name: 'School', path: '/s', admin: true }, { name: 'No path' }];
    const p = new SK(); p.setConfig(c); const h = d2Hass(); h.states['sensor.lr'].entity_id = 'sensor.lr'; h.states['sensor.kt'].entity_id = 'sensor.kt'; h.user = { is_admin: false }; p._hass = h;
    const f = p._skAppsFan();
    h.user = { is_admin: true };
    const all = (p._skAppsFan().match(/data-skapp=/g) || []).length;
    const facts = [...f.matchAll(/class="sk-fanv">([^<]*)</g)].map((m) => m[1]);
    return facts.length === 4 && all === 5 && /^71/.test(facts[0]) && facts[1] === '' && facts[2] === '' && !/--dx/.test(f) && /--c:#E8743B/.test(f) &&
      /this\._skFan\(false\);\s*if \(a\) pcNavigate\(this, String\(a\.path\)\)/.test(skSrc);
  });
  check('the rail carries the apps from the tab tier up, then a row that opens HA\'s sidebar; never on the phone', () => {
    const c = skCfg(); c.apps = [{ name: 'Climate', icon: 'mdi:thermostat', path: '/gttc', color: '#E8743B' }, { name: 'School', path: '/s', admin: true }];
    const p = new SK(); p.setConfig(c); const h = d2Hass(); h.user = { is_admin: false }; p._hass = h;
    const phone = p._skRailApps();
    p._skSize(800); const tab = p._skRailApps();
    p._skSize(1600); const desk = p._skRailApps();
    const bare = new SK(); bare.setConfig(skCfg()); bare._hass = d2Hass(); bare._skSize(1600);
    return phone === '' && bare._skRailApps() === '' && /data-skapp="0"/.test(tab) && !/data-skapp="1"/.test(tab) && /--c:#E8743B/.test(tab) &&
      /data-skmenu="1"><ha-icon icon="mdi:home-assistant">/.test(desk) && /class="sk-rlbl">Apps</.test(desk) &&
      /<nav class="sk-rapps" id="sk-rapps"/.test(skSrc) && /this\._patch\("sk-rapps", rapps\)/.test(skSrc);
  });
  check('an app hint: a thermostat\'s goal, a sum only above zero, a state; nothing for a missing reading, and only on the desk', () => {
    const p = new SK(); p.setConfig(skCfg()); const h = d2Hass(); p._hass = h;
    h.states['climate.x'] = { entity_id: 'climate.x', state: 'heat', attributes: { temperature: 69.6 } };
    h.states['sensor.a'] = { entity_id: 'sensor.a', state: '2', attributes: {} };
    h.states['sensor.b'] = { entity_id: 'sensor.b', state: '1', attributes: {} };
    h.states['sensor.z'] = { entity_id: 'sensor.z', state: '0', attributes: {} };
    h.states['sensor.d'] = { entity_id: 'sensor.d', state: 'Tacos', attributes: { short: 'Taco night' } };
    h.states['sensor.n'] = { entity_id: 'sensor.n', state: 'Nothing planned', attributes: {} };
    h.states['sensor.u'] = { entity_id: 'sensor.u', state: 'unavailable', attributes: {} };
    const H = (hint, hint_unit) => p._skAppHint({ hint, hint_unit });
    const c = skCfg(); c.apps = [{ name: 'Kitchen', path: '/k', hint: 'sensor.d' }];
    const q = new SK(); q.setConfig(c); q._hass = h; q._skSize(800); const tab = q._skRailApps(); q._skSize(1600); const desk = q._skRailApps();
    return H('climate.x', ' goal') === '70° goal' && H(['sensor.a', 'sensor.b'], ' due') === '3 due' && H('sensor.z', ' due') === '' &&
      H('sensor.d') === 'Tacos' && p._skAppHint({ hint: 'sensor.d', hint_attr: 'short' }) === 'Taco night' && p._skAppHint({ hint: 'sensor.d', hint_attr: 'nope' }) === '' && p._skAppHint({ hint: 'sensor.d', hint_attr: ['nope', 'short'] }) === 'Taco night' && p._skAppHint({ hint: 'sensor.d', hint_attr: ['nope', 'gone'] }) === '' && H('sensor.n') === '' && H('sensor.u') === '' && H('sensor.missing') === '' && H(undefined) === '' &&
      !/sk-dv/.test(tab) && /<span class="sk-dv">Tacos<\/span>/.test(desk);
  });
  check('ha_sidebar: hidden switches HA to always-hidden once per browser, from the tab tier up only', () => {
    const store = {}; const ls = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
    const had = globalThis.window && globalThis.window.localStorage; if (globalThis.window) globalThis.window.localStorage = ls;
    try {
      const mk = () => { const c = skCfg(); c.ha_sidebar = 'hidden'; const p = new SK(); p.setConfig(c); p._hass = d2Hass(); p._fired = []; p.dispatchEvent = (e) => p._fired.push(e); return p; };
      const a = mk(); a._skSidebar(); const phone = a._fired.length;
      a._skSize(1600); a._skSidebar(); a._skSidebar();
      const ev = a._fired[0];
      const b = mk(); b._skSize(1600); b._skSidebar();
      const c2 = mk(); c2._hass.dockedSidebar = 'always_hidden'; delete store['purdy-sky-sidebar']; c2._skSize(1600); c2._skSidebar();
      const off = new SK(); off.setConfig(skCfg()); off._hass = d2Hass(); off._fired = []; off.dispatchEvent = (e) => off._fired.push(e); off._skSize(1600); off._skSidebar();
      return phone === 0 && a._fired.length === 1 && ev.type === 'hass-dock-sidebar' && ev.detail.dock === 'always_hidden' && /new Event\("hass-dock-sidebar", \{ bubbles: true, composed: true \}\)/.test(skSrc) &&
        b._fired.length === 0 && c2._fired.length === 0 && off._fired.length === 0;
    } finally { if (globalThis.window) globalThis.window.localStorage = had; }
  });
  check('v1.134.0: Skylight publishes the house app list on a phone and a desk alike, and only when it changes', () => {
    const store = {}; let writes = 0; const ls = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { writes++; store[k] = String(v); } };
    const hadW = globalThis.window && globalThis.window.localStorage; if (globalThis.window) globalThis.window.localStorage = ls;
    const hadL = globalThis.location; globalThis.location = { pathname: '/skylight-phone/home', hash: '' };
    try {
      const c = skCfg(); c.apps = [{ name: 'Garage', icon: 'mdi:car-wrench', path: '/garage', color: '#6B7A8F', hint: 'sensor.g', hint_unit: ' due' }, { name: 'Admin', path: '/a', admin: true }];
      const p = new SK(); p.setConfig(c); p._hass = d2Hass(); p._hass.user = { is_admin: false };
      p._hass.states['sensor.g'] = { entity_id: 'sensor.g', state: '1', attributes: {} };
      p._skPublishNav(); const phone = writes;
      p._skSize(1600); p._skPublishNav(); p._skPublishNav();
      const j = JSON.parse(store['purdy-house-nav']);
      const once = writes;
      p._hass.states['sensor.g'] = { entity_id: 'sensor.g', state: '2', attributes: {} }; p._skPublishNav();
      return phone === 1 && once <= 2 && writes === once + 1 && typeof j.notes.count === 'number' && j.v === 1 && j.home === '/skylight-phone/home' && j.apps.length === 1 && j.apps[0].path === '/garage' &&
        j.apps[0].cached === '1 due' && j.apps[0].hint === 'sensor.g' && j.tabs[0].key === 'home' && typeof j.at === 'number' &&
        /this\._skSidebar\(\);\n    this\._skPublishNav\(\);/.test(skSrc);
    } finally { if (globalThis.window) globalThis.window.localStorage = hadW; globalThis.location = hadL; }
  });
  check('v1.134.0: arriving at Skylight by a #tab link opens that tab, a bare arrival opens Home, a same-page pop does not move you', () => {
    const hadL = globalThis.location;
    try {
      const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass(); p._render = () => { p._rendered = (p._rendered || 0) + 1; };
      Object.defineProperty(p, 'isConnected', { value: true });
      p._skHomePath = p._skLastPath = '/skylight-phone/home';
      globalThis.location = { pathname: '/garage', hash: '' }; p._skLocChanged(); const away = p._skTab;
      globalThis.location = { pathname: '/skylight-phone/home', hash: '#baby' }; p._skLocChanged(); const baby = p._skTab;
      globalThis.location = { pathname: '/skylight-phone/home', hash: '' }; p._skLocChanged(); const stay = p._skTab;
      globalThis.location = { pathname: '/garage', hash: '' }; p._skLocChanged();
      globalThis.location = { pathname: '/skylight-phone/home', hash: '' }; p._skLocChanged(); const home = p._skTab;
      return away === 'home' && baby === 'baby' && stay === 'baby' && home === 'home' && /addEventListener\("location-changed", this\._skOnLoc\)/.test(skSrc) && /removeEventListener\("location-changed", this\._skOnLoc\)/.test(skSrc);
    } finally { globalThis.location = hadL; }
  });
  check('v1.134.0: the house drawer is one parsable block, falls back when nothing is published, and carries every rail icon', () => {
    const d = fs.readFileSync(new URL('../house/house-nav.js', import.meta.url), 'utf8');
    const icons = ['mdi:home-variant-outline', 'mdi:weather-night', 'mdi:play-box-outline', 'mdi:view-grid-outline', 'mdi:thermostat', 'mdi:chef-hat', 'mdi:car-wrench', 'mdi:account-voice', 'mdi:bell-ring-outline', 'mdi:home-assistant', 'mdi:close'];
    let ok = true; try { new Function(d); } catch (e) { ok = false; }
    return ok && /^\/\* house-nav v3 BEGIN/.test(d) && /\/\* house-nav v3 END \*\/\s*$/.test(d) && icons.every((i) => d.includes('"' + i + '"')) &&
      /if \(!read\(\)\) return false;/.test(d) && /"purdy-house-nav"/.test(d) && !/192\.168|homeassistant\.local/.test(d);
  });
  check('the bar\'s menu button steps aside while the rail carries the apps', () => {
    const css = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
    return /:host\(\[data-sk-menu\]:not\(\[data-sk-rapps\]\)\) \.sk-view/.test(css) && /this\.toggleAttribute\("data-sk-rapps", !!rapps\)/.test(skSrc);
  });
  check('only one tray opens at a time', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass();
    const attrs = {}; p.setAttribute = (k, v) => { attrs[k] = v; }; p.removeAttribute = (k) => { delete attrs[k]; }; p.getAttribute = (k) => attrs[k] ?? null; p.toggleAttribute = () => {};
    p._skFan('apps'); const a = p._skFanOpen(); p._skFan(true); const b = p._skFanOpen(); p._skFan(false); const c2 = p._skFanOpen();
    return a === 'apps' && b === 'house' && c2 === '';
  });
  /* ---- Internet ---- */
  const ntCfg = () => { const c = skCfg(); c.internet = { down: 'sensor.dn', up: 'sensor.ul', speed_down: 'sensor.sd', speed_up: 'sensor.su', online: ['sensor.rt', 'binary_sensor.net'], uptime: 'sensor.upt', count: 'sensor.cnt',
    aps: [{ name: 'Hall', entity: 'binary_sensor.ap1', light: 'light.ap1' }],
    groups: [{ name: 'TV', pause: true, devices: [{ id: 'tv', name: 'Big TV', icon: 'mdi:television' }, { id: 'cast', name: 'Cast' }] },
      { name: 'Home', devices: [{ id: 'nas', name: 'Server', lock: true }, { id: 'car', name: 'Car', quiet: true }] }] }; return c; };
  const ntHass = () => { const h = d2Hass(); /* 5s ago: stamped now, a fast machine averages it over 0 ms */ const now = new Date(Date.now() - 5000).toISOString(); const st = (state, attributes = {}) => ({ state, attributes, last_changed: now, last_updated: now });
    Object.assign(h.states, { 'sensor.dn': st('6'), 'sensor.ul': st('0.4'), 'sensor.sd': st('600'), 'sensor.su': st('40'), 'sensor.rt': st('Online'), 'binary_sensor.net': st('on'), 'sensor.upt': st('4.7'), 'sensor.cnt': st('25'),
      'binary_sensor.ap1': st('on'), 'light.ap1': st('on'),
      'device_tracker.tv': st('home', { connected_ap: 'Hall' }), 'switch.tv': st('on', { prioritized: false, receive_speed_mbitps: 5, transmit_speed_mbitps: 0.1 }),
      'device_tracker.cast': st('home', { connected_ap: 'Hall' }), 'switch.cast': st('on', { prioritized: false, receive_speed_mbitps: 0, transmit_speed_mbitps: 0 }),
      'device_tracker.nas': st('home', { connected_ap: 'Hall' }), 'switch.nas': st('on', {}), 'device_tracker.car': st('not_home') });
    h.entities = { 'device_tracker.newbie': { platform: 'googlewifi' }, 'device_tracker.phone': { platform: 'mobile_app' } };
    h.states['device_tracker.newbie'] = st('home', { friendly_name: 'Newbie Wi-Fi' });
    return h; };
  const ntCard = (edit) => { const p = new SK(); p.setConfig(ntCfg()); const h = ntHass(); if (edit) edit(h.states); p._hass = h; p._render = () => {}; const calls = []; h.callService = (d, s, x) => { calls.push([d, s, x]); return Promise.resolve(); }; p._skNetS = { at: Date.now(), h: {} }; return { p, h, calls }; };
  /* ---- Toniebox ---- */
  const tnCard = (state, attributes = {}, bats = ['unknown', '48']) => { const p = new SK(); const c = skCfg();
    c.tonie = { entity: 'media_player.tn', name: 'Box', image: 'image.tn', battery: ['sensor.tn_now', 'sensor.tn_last'] };
    p.setConfig(c); const h = d2Hass(); const now = new Date().toISOString(); const st = (s, a = {}) => ({ state: s, attributes: a, last_changed: now, last_updated: now });
    Object.assign(h.states, { 'media_player.tn': st(state, attributes), 'image.tn': st('x', { entity_picture: '/box.png' }), 'sensor.tn_now': st(bats[0]), 'sensor.tn_last': st(bats[1]) });
    const calls = []; h.callService = (d, s, x) => { calls.push([d, s, x]); return Promise.resolve(); }; p._hass = h; p._render = () => {}; return { p, h, calls }; };
  const tnPlay = (x = {}) => ({ media_artist: 'Cow', media_title: 'Chapter 1', entity_picture: '/cow.png', media_duration: 114, media_position: 30, media_position_updated_at: new Date(Date.now() - 12000).toISOString(), current_chapter: 1, volume_level: .22, ...x });
  check('Toniebox: playing is the figure and the time left, carried on from the last report', () => {
    const t = tnCard('playing', tnPlay()).p._skTonieTile();
    return /data-tnleft>1:1[12]</.test(t) && /cow\.png/.test(t) && /sk-tlab">Cow</.test(t) && /data-tnring/.test(t) && /data-sheet="tonie"/.test(t) && !/48/.test(t.replace(/stroke-dasharray="[^"]*"/, ''));
  });
  check('Toniebox: paused stands still', () => {
    const t = tnCard('paused', tnPlay({ media_position_updated_at: new Date(Date.now() - 600000).toISOString() })).p._skTonieTile();
    return /data-tnleft>1:24</.test(t) && /mdi:pause/.test(t);
  });
  check('Toniebox: a countdown never passes the end of the chapter', () =>
    /data-tnleft>0:00</.test(tnCard('playing', tnPlay({ media_position_updated_at: new Date(Date.now() - 6e6).toISOString() })).p._skTonieTile()));
  check('Toniebox: no position reported is a chapter number and no progress', () => {
    const t = tnCard('playing', tnPlay({ media_position: null })).p._skTonieTile();
    return /<b>1<\/b><small>chapter/.test(t) && !/data-tnring|data-tnleft/.test(t);
  });
  check('Toniebox: asleep is the box and the last known battery, and the sheet offers nothing it cannot do', () => {
    const { p } = tnCard('off'); const t = p._skTonieTile(), s = p._skTonieSheet();
    return /<b>48<\/b><small>%/.test(t) && /box\.png/.test(t) && /mdi:sleep/.test(t) && /Asleep/.test(s) && !/sk-transport|sk-tnvol|turn_off/.test(s);
  });
  check('Toniebox: a battery nobody reported is a dash, and an empty one is 0', () =>
    /ps-nodata/.test(tnCard('off', {}, ['unknown', 'unknown']).p._skTonieTile()) && /<b>0<\/b>/.test(tnCard('off', {}, ['0', '48']).p._skTonieTile()));
  check('Toniebox: every level survives the trip on thirteen steps and on twelve', () => {
    const src = fs.readFileSync(new URL('../src/88n-sky-tonie.js', import.meta.url), 'utf8');
    const f = new Function(src.slice(src.indexOf('const SK_TONIE_CURVE'), src.indexOf('Object.assign(')) + 'return { skTonieVol, skTonieLevel, SK_TONIE_CURVE };')();
    return f.SK_TONIE_CURVE.every((x, i) => { const v = f.skTonieVol(i + 1); return Math.round(v * 13) === i + 1 && Math.round(v * 12) === i + 1 && f.skTonieLevel(x / 100) === i + 1; }) && f.skTonieLevel(null) === null;
  });
  check('Toniebox: the sheet controls the box and nothing else, and draws four of twelve at 22%', () => {
    const { p, calls } = tnCard('playing', tnPlay()); p._sheet = 'tonie'; const s = p._sheetHtml([]);
    p._skTonieSet('media_player.tn', 99);
    return (s.match(/data-entity="media_player\.tn"/g) || []).length === 5 && !/data-all/.test(s) && (s.match(/<i class="on">/g) || []).length === 4 && (s.match(/<i class="/g) || []).length === 12 &&
      calls.length === 1 && calls[0][1] === 'volume_set' && Math.round(calls[0][2].volume_level * 13) === 12;
  });
  check('Toniebox: a new figure repaints, it is watched, and it is absent without the config', () => {
    const { p, h } = tnCard('playing', tnPlay()); const a = p._sigExtra(h);
    h.states['media_player.tn'].attributes.media_artist = 'Songs';
    const bare = new SK(); bare.setConfig(skCfg()); bare._hass = d2Hass();
    return a !== p._sigExtra(h) && p._collectWatched().includes('media_player.tn') && p._collectWatched().includes('sensor.tn_last') && bare._skTonieTile() === '' && bare._skTonieSheet() === '';
  });
  check('Toniebox: the iPad does not pick it, so the nanny never sees it', () =>
    !/tonie/i.test(fs.readFileSync(new URL('../src/88k-sky-pad.js', import.meta.url), 'utf8')));
  check('Toniebox: the timer is bound, and stopped when the card leaves', () => {
    const core = fs.readFileSync(new URL('../src/88-sky-core.js', import.meta.url), 'utf8');
    return /this\._skTonieBind\(\);/.test(core) && /disconnectedCallback\(\) \{[^]*?_skTonieStop\(\)/.test(core);
  });
  check('Internet: the tile reads the average and the count, and is absent without the config', () => {
    const { p } = ntCard(); const bare = new SK(); bare.setConfig(skCfg()); bare._hass = d2Hass();
    const t = p._skNetTile();
    return /<small>Mbit\/s<\/small>/.test(t) && /<b>6\.0<\/b>/.test(t) && /25 online/.test(t) && bare._skNetTile() === '' && bare._skNetCard() === '';
  });
  check('Internet: a swinging sensor is averaged over the time each reading stood', () => {
    const { p, h } = ntCard(); const now = Date.now();
    h.states['sensor.dn'].last_changed = new Date(now - 30000).toISOString(); h.states['sensor.dn'].state = '10';
    p._skNetS.h = { 'sensor.dn': [{ t: now - 600000, v: 0 }] };
    return Math.abs(p._skNetAvg('sensor.dn') - 10 / 6) < .05;
  });
  check('Internet: a missing reading is a dash and a gap, never a zero', () => {
    const { p } = ntCard((s) => { s['sensor.dn'].state = 'unavailable'; });
    const t = p._skNetTile();
    return /ps-nodata">—/.test(t) && !/<b>0/.test(t) && (t.match(/<i class="none">/g) || []).length === 15 && /<b>Down/.test(t) === false;
  });
  check('Internet: any witness saying off is down, even while the cloud side is silent', () => {
    const { p } = ntCard((s) => { s['sensor.rt'].state = 'Offline'; s['binary_sensor.net'].state = 'unavailable'; });
    const quiet = ntCard((s) => { s['sensor.rt'].state = 'unknown'; s['binary_sensor.net'].state = 'unavailable'; }).p;
    return /<b>Down<\/b>/.test(p._skNetTile()) && quiet._skNetUp() === null && !/Down|Up /.test(quiet._skNetState(quiet._skNetGroups()).t);
  });
  check('Internet: a locked device offers no controls and a group pause never touches it', () => {
    const { p, calls } = ntCard(); p._skNetId = 'nas'; const sh = p._skNetSheet();
    p._skNetPause(p._skNetGroups()[1].devs, true); const none = calls.length; p._skNetBoost(p._skNetFind('nas'), 1); const none2 = calls.length;
    p._skNetPause(p._skNetGroups()[0].devs, true);
    return /Always on/.test(sh) && !/data-sknet(pause|boost)/.test(sh) && none === 0 && none2 === 0 && calls.length === 1 && calls[0][1] === 'turn_off' && calls[0][2].entity_id.join() === 'switch.tv,switch.cast';
  });
  check('Internet: an away device is offline, not paused, and has no controls', () => {
    const { p } = ntCard((s) => { s['switch.tv'].state = 'unavailable'; s['device_tracker.tv'].state = 'not_home'; });
    const d = p._skNetFind('tv'); p._skNetId = 'tv';
    return !d.paused && !d.on && d.down === null && !/data-sknetpause/.test(p._skNetSheet()) && p._skNetFind('car') === null;
  });
  check('Internet: a device nobody listed appears under its own name; other platforms do not', () => {
    const g = ntCard().p._skNetGroups(); const o = g[g.length - 1];
    return o.name === 'Other' && o.devs.length === 1 && o.devs[0].name === 'Newbie';
  });
  check('Internet: a boost reads its end time, an ended one is not a boost, and a new one clears the last', () => {
    const f = (ms) => { const d = new Date(Date.now() + ms); const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; const p2 = (n) => String(n).padStart(2, '0'); return `${p2(d.getDate())}-${M[d.getMonth()]}-${p2(d.getFullYear() % 100)} ${p2(d.getHours() % 12 || 12)}:${p2(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };
    const a = ntCard((s) => { Object.assign(s['switch.tv'].attributes, { prioritized: true, prioritized_end: f(3600000) }); });
    const b = ntCard((s) => { Object.assign(s['switch.tv'].attributes, { prioritized: true, prioritized_end: f(-3600000) }); });
    const was = a.p._skNetFind('tv').boost; const sig = a.p._skNetSig(a.h) !== ntCard().p._skNetSig(ntHass());
    a.p._skNetBoost(a.p._skNetFind('cast'), 2);
    const c2 = a.calls[0];
    return was > 3400000 && was <= 3600000 && b.p._skNetFind('tv').boost === 0 && sig && a.p._skNetFind('tv').boost === 0 && a.p._skNetFind('cast').boost > 7000000 && c2[1] === 'prioritize' && c2[2].duration === 2;
  });
  check('Internet: restarting an access point asks first', () => {
    const { p } = ntCard(); p._skNetAp = 0; p._skNetAsk = false; const a = p._skNetApSheet(); p._skNetAsk = true; const b = p._skNetApSheet();
    return !/data-sknetboot/.test(a) && /data-sknetask="1"/.test(a) && /data-sknetboot/.test(b) && /Cancel/.test(b) && /<b>3<\/b>/.test(a);
  });
  check('Internet: the tile lands on its page, wide House carries the card and the page has a way back', () => {
    const { p } = ntCard(); p._skToHash = () => {}; p._skScroller = () => null;
    p._skGo('house', { to: 'sk-c-net' }); const phone = p._skHouse(); const hg = p._skHg;
    p._skSize(1600); const wide = p._skHouse(); p._skGo('house'); const house = p._skHouse();
    return hg === 'internet' && /<h1>Internet/.test(phone) && !/sk-back/.test(phone) && /sk-back/.test(wide) && /id="sk-c-net"/.test(house) && !/<h1>Internet/.test(house);
  });
  check('Internet: the page is watched, scrubbed, bound and styled', () =>
    /this\._skNetBind\(\);/.test(skSrc) && /this\._skNetWatch\(\)/.test(skSrc) && /SK_NET_STYLES;/.test(skSrc) && /kind\.startsWith\("net"\)/.test(fs.readFileSync(new URL('../src/70-shell-core.js', import.meta.url), 'utf8')) && /12:|\d+:\d\d/.test(ntCard().p._skNetReadout(.5)));
  check('a Home tile lands on its own House page, and a fan pick opens that page at the top', () => {
    const p = new SK(); p.setConfig(skCfg()); p._hass = d2Hass();
    p._render = () => {}; p._skToHash = () => {}; p._skScroller = () => null;
    p._skGo('house', { to: 'sk-c-litter' }); const a = p._skHg;
    p._skGo('house', { to: 'sk-c-crew' }); const b = p._skHg;
    p._skGo('house', { hg: 'pets' }); const c2 = p._skHg;
    p._skGo('house', { to: 'sk-c-washer' }); const d = p._skHg;
    return a === 'pets' && b === 'clean' && c2 === 'pets' && d === 'clean' && /SK_HGROUP_OF\[o\.to\]/.test(skSrc);
  });
  check('the fan is a static slot: its markup is in the mounted skeleton, opened by a host attribute, never by a render', () =>
    /<div class="sk-fan" id="sk-fan">/.test(skSrc) && /this\.setAttribute\("data-sk-fan", w\)/.test(skSrc) && !/_patch\("sk-fan"/.test(skSrc));
  check('the week is the last card on Home', () => {
    const src = skSrc.slice(skSrc.indexOf('  _skHome(faults) {'), skSrc.indexOf('} finally {', skSrc.indexOf('  _skHome(faults) {')));
    return src.indexOf('push("week"') > src.indexOf('const tiles = this._skTiles();') && src.indexOf('push("truck"') < src.indexOf('const tiles = this._skTiles();');
  });
  check('Home tiles run lights, server, vacuum, litter in that order', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'crew').litter = { entity: 'vacuum.lb', waste_drawer: 'sensor.dr' };
    c.server = { name: 'S', status: 'sensor.srv', meters: [] };
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass(); h.states['sensor.dr'] = { state: '40', attributes: {} }; h.states['vacuum.lb'] = { state: 'docked', attributes: {} };
    h.states['sensor.srv'] = { state: 'online', attributes: {} };
    s2._hass = h;
    const t = s2._skTiles();
    const i = [/data-skto="sk-c-lights"/, /data-skmode="systems"/, /data-skto="sk-c-crew"/, /data-skto="sk-c-litter"/].map((re) => t.search(re));
    return i.every((v) => v >= 0) && i.every((v, k) => k === 0 || v > i[k - 1]);
  });
  check('Home carries Media only while something is on, and then only the sets that are on', () => {
    const c = skCfg();
    let np = c.sections.find((x) => x.type === 'nowplaying');
    if (!np) { np = { type: 'nowplaying', key: 'npx' }; c.sections.push(np); }
    np.tvs = [{ name: 'Living Room', media_player: 'media_player.tva' }, { name: 'Bedroom', media_player: 'media_player.tvb' }];
    c.now_playing = { players: [] };
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass(); s2._hass = h;
    h.states['media_player.tva'] = { state: 'off', attributes: {} }; h.states['media_player.tvb'] = { state: 'off', attributes: {} };
    const quiet = s2._skMediaHome('home'), full = s2._skMediaHome();
    h.states['media_player.tvb'] = { state: 'on', attributes: {} };
    const one = s2._skMediaHome('home');
    return quiet === '' && (full.match(/sk-mrow/g) || []).length === 2 && (one.match(/sk-mrow/g) || []).length === 1 && /Bedroom TV/.test(one) &&
      /_skMediaHome\("home"\)/.test(skSrc);
  });
  check('the litter card opens a stats sheet: weight, visits, when, drawer forecast, tiles, and keeps Cycle/Reset', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'crew').litter = { entity: 'vacuum.lb', name: 'Litter box', waste_drawer: 'sensor.dr', litter_level: 'sensor.lv',
      reset_button: 'button.lr', pet: { name: 'Cat', weight: 'sensor.wt', visits: 'sensor.vis', scoops: 'sensor.cyc' } };
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass();
    Object.assign(h.states, { 'vacuum.lb': { state: 'docked', attributes: {} }, 'sensor.dr': { state: '27', attributes: {} },
      'sensor.lv': { state: '90', attributes: {} }, 'sensor.wt': { state: '10.03', attributes: {} }, 'sensor.vis': { state: '3', attributes: {} },
      'sensor.cyc': { state: '2369', attributes: {} } });
    s2._hass = h;
    const now = Date.now(), D = 864e5;
    /* Not loaded: everything waits, nothing reads zero. */
    s2._skLt = { at: now, busy: false };
    const wait = s2._skLitterSheet();
    /* 90 days of weight with two half-step days; visits 3/day at 8am, 1pm, 7pm; a drawer that fills 3%/day and was emptied 2 days ago. */
    const wday = [];
    for (let i = 90; i >= 1; i--) wday.push({ t: now - i * D, v: 10 + (i > 45 ? 0.1 : 0), lo: i === 40 || i === 41 ? 5.09 : 9.9, hi: 10.2 });
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const vis = [{ t: d0.getTime() - 9 * D - 3600e3, s: '0' }];
    for (let i = 9; i >= 0; i--) { const b = d0.getTime() - i * D; [8, 13, 19].forEach((hr, k) => { if (b + hr * 36e5 < now) vis.push({ t: b + hr * 36e5, s: String(k + 1) }); }); vis.push({ t: b + D - 60e3, s: '0' }); }
    const dr = [];
    for (let i = 60 * 24; i >= 1; i--) { const t = now - i * 36e5, age = (i / 24) % 20; dr.push({ t, v: i < 48 ? 21 - i / 8 : 10 + (20 - age) * 3 }); }
    const cday = []; for (let i = 98; i >= 1; i--) cday.push({ t: now - i * D, v: 2369 - i * 3 });
    const vac = [{ t: now - 9 * D, s: 'docked' }, { t: now - 4 * D, s: 'error' }, { t: now - 4 * D + 3600e3, s: 'docked' }];
    s2._skLt = { at: now, busy: false, err: null, wday, w10: [{ t: now - 3 * D, v: 9.95 }, { t: now - 2 * D, v: 5.1 }, { t: now - D, v: 10.05 }], vis, vac, dr, cday, h0: d0.getTime() - 9 * D };
    const sheet = s2._skLitterSheet();
    s2._skLtR = '10';
    const ten = s2._skLitterSheet();
    s2._skLtR = undefined;
    const weeks = s2._skLtWeeks(wday, now).filter(Boolean);
    s2._sheet = 'litter';
    const via = s2._sheetHtml([]);
    s2._sheet = null;
    s2._skLt = { at: now, busy: false, err: 'boom' };
    const err = s2._skLitterSheet();
    const card = skHouseAll(s2);
    return /sk-ltchart wait/.test(wait) && /sk-ltbars wait/.test(wait) && !/>0<\/b>/.test(wait) &&
      /<b>10\.03<\/b><small>lb/.test(sheet) && /−0\.1 lb · 3 mo/.test(sheet) && /class="band"/.test(sheet) &&
      weeks.every((w) => w.lo > 9) &&
      /data-skltr="10" aria-selected="true"/.test(ten) && /class="pt"/.test(ten) && /9\.95–10\.05/.test(ten) && !/5\.10/.test(ten) &&
      /<b>3\.0<\/b><small>a day/.test(sheet) && (sheet.match(/class="sk-ltbar[ "]/g) || []).length === 10 && /Peak 7a–10a|Peak 6a–9a|Peak 8a–11a|Peak 11a–2p|Peak 12p–3p|Peak 1p–4p|Peak 5p–8p|Peak 6p–9p|Peak 7p–10p/.test(sheet) &&
      (sheet.match(/class="sk-ltrow/g) || []).length === 10 &&
      /Full ≈ /.test(sheet) && /class="proj"/.test(sheet) && /<b>27<\/b><small>%/.test(sheet) &&
      /<b>1<\/b><span>Faults<\/span>/.test(sheet) && /<b>2,369<\/b><span>Cycles/.test(sheet) && /<b>90<small>%<\/small><\/b><span>Litter/.test(sheet) &&
      /data-skltcycle="1"/.test(sheet) && /data-skarm="lrs" data-skpress="button\.lr"/.test(sheet) &&
      /sk-lt"/.test(via) && /would not load — boom/.test(err) &&
      /data-sheet="litter"/.test(card) && /data-skarm="lr"/.test(card);
  });
  check('the litter sheet is dispatched, bound and styled', /this\._sheet === "litter"\) return this\._skLitterSheet\(\)/.test(skSrc) &&
    /this\._skLitterBind\(\);/.test(skSrc) && /SK_LITTER_STYLES[ ;]/.test(skSrc));
  /* v1.116.0: person, weather and notifications are Skylight's own sheets. */
  check('the person, weather and notification sheets are dispatched, bound and styled', () =>
    /this\._sheet === "person"\) return this\._skPersonSheet\(\)/.test(skSrc) && /this\._sheet === "wx"\) return this\._skWxSheet\(\)/.test(skSrc) &&
    /this\._sheet === "notifications"\) return this\._skNotesSheet\(\)/.test(skSrc) && /this\._skSheetsBind\(\);/.test(skSrc) && /SK_SHEETS_STYLES[ ;]/.test(skSrc));
  check('person sheet: the face carries the ring and opens the device page; a missing reading is a dash', () => {
    const c = skCfg();
    c.people = [{ entity: 'person.b', name: 'Bo', steps: 'sensor.st', distance: 'sensor.di', floors: 'sensor.fl', battery: 'sensor.bt' }];
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass();
    Object.assign(h.states, { 'person.b': { state: 'not_home', attributes: {}, last_changed: new Date().toISOString() },
      'sensor.st': { state: '2051', attributes: {} }, 'sensor.di': { state: '1609', attributes: { unit_of_measurement: 'm' } },
      'sensor.fl': { state: 'unavailable', attributes: {} }, 'sensor.bt': { state: '20', attributes: {} } });
    s2._hass = h; s2._personPick = 0;
    s2._personStats = () => ({ today: 2051, yest: 2766, goal: 4752, goalKind: 'avg', band: null, stats: { n: 6 },
      week: [4446, 7179, null, 4938, 4681, 2766, 2051].map((v, i) => ({ steps: v, today: i === 6, at: Date.now() - (6 - i) * 864e5, key: 'k' + i })) });
    s2._sheet = 'person';
    const html = s2._sheetHtml([]);
    return /data-info="person\.b"/.test(html) && /sk-ppface away/.test(html) && /<b>2,051<\/b>/.test(html) && />Away · /.test(html) &&
      (html.match(/class="sk-ltbar/g) || []).length === 7 && /sk-ltbar none/.test(html) && /class="sk-pavg"/.test(html) &&
      /<b>1\.0<small>mi<\/small><\/b>/.test(html) && /<b>—<\/b><span>Floors/.test(html) && /sk-ltank low/.test(html) &&
      !/Marker is|Band is|behind this time/.test(html);
  });
  check('weather sheet: now + 24h, the week with Past/Next, tiles; no measured min/avg/max boxes or sentence', () => {
    const s2 = new SK(); s2.setConfig(skCfg());
    s2._hass = d2Hass();
    const sec = s2._weatherSection();
    const t0 = Date.now();
    s2._wxHrs = Array.from({ length: 24 }, (_, i) => ({ ts: t0 + i * 36e5, t: 40 + (i > 10 && i < 18 ? 15 : 0), condition: 'cloudy', pop: i === 12 ? 60 : 2 }));
    s2._wxFc = [{ ts: t0, lo: 39, hi: 49, today: true, pop: 2 }, { ts: t0 + 864e5, lo: 33, hi: 59, pop: 94, condition: 'rainy' }];
    s2._wxStats = [{ ts: t0 - 864e5, min: 30, max: 50 }, { ts: t0, min: 39, max: 44, partial: true }];
    s2._sheet = 'wx';
    s2._wxPick = 'forecast';
    const next = s2._sheetHtml([]);
    s2._wxPick = 'history';
    const past = s2._sheetHtml([]);
    s2._wxHrs = null; s2._wxPick = null;
    const wait = s2._sheetHtml([]);
    return !!sec && /sk-ltchart sk-wxh/.test(next) && /class="rn"/.test(next) && /class="ext"/.test(next) &&
      /data-wxrail="forecast" aria-selected="true"/.test(next) && /data-wxrail="history" aria-selected="true"/.test(past) &&
      /sk-weekrail/.test(past) && /mdi:umbrella/.test(next) && !/ps-wxtiles|ps-wxnote|Measured/.test(next) &&
      /Reading the forecast/.test(wait);
  });
  check('notification sheet: Needs you / FYI, duplicates folded into one row, updates folded, titles shortened, restore kept', () => {
    const s2 = new SK(); s2.setConfig(skCfg());
    s2._hass = d2Hass();
    const iso = new Date(Date.now() - 2 * 864e5).toISOString();
    const it = (uid, summary, desc, status) => ({ uid, summary, description: desc, status: status || 'needs_action' });
    s2._skNt = { sig: 'x', busy: false, items: [
      it('a', 'Kitchen + Office offline', `[off] warn · not reporting since Wed 1:33 PM · raised ${iso}`),
      it('b', 'Truck service overdue', `[truck] warn · Log it in Garage · raised ${iso}`),
      it('c', '1 low batteries', `[batt] info · Bedroom Temp/Humid · raised ${iso}`),
      it('d', '1 low batteries', `[batt] info · Bedroom Temp/Humid · raised ${iso}`),
      it('e', 'Notice [NAS] - Version update c553..28a9', `[unraid] info · A new version of Avidemux is available · raised ${iso}`),
      it('f', 'System', `[unraid] info · A new Unraid OS version is available: 7.4.1 · raised ${iso}`),
      it('g', 'Old thing', `[x] info · gone · raised ${iso}`, 'completed')] };
    s2._skNtLoad = () => {};
    s2._sheet = 'notifications';
    const html = s2._sheetHtml([]);
    const n = (re) => (html.match(re) || []).length;
    return /Needs you/.test(html) && /FYI/.test(html) && n(/data-skntst="completed"/g) === 5 && /data-sknt="c,d"/.test(html) &&
      /<b>Kitchen \+ Office<\/b><small>Offline since Wed 1:33 PM/.test(html) && /<b>Truck service<\/b><small>Overdue/.test(html) &&
      /<b>Bedroom Temp\/Humid<\/b><small>Battery low/.test(html) && /<b>Avidemux<\/b><small>Update/.test(html) &&
      /<b>Unraid OS 7\.4\.1<\/b>/.test(html) && /data-skntst="needs_action"/.test(html) && /data-skntall="nt:hist"/.test(html) &&
      /data-skntall="nt:all"/.test(html) && /data-skntall="nt:fyi"/.test(html) && !/ps-host/.test(html);
  });
  check('the lights tile counts the way the Lights chip does', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'lights').lights = [{ entity: 'light.a', name: 'Lamp' },
      { entity: 'light.nl', name: 'Night light', protect: { when: 'media_player.h', state: 'playing' } }];
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass(); h.states['light.nl'] = { state: 'on', attributes: { brightness: 10 } };
    s2._hass = h;
    /* v1.135.0: the night light counts — "0 · All off" under a glowing lamp
       was the tile telling a lie — and the House chip counts it too. */
    const t = s2._skTiles(), ch = s2._skLightChip(s2._lightList(s2._skSec('lights')));
    const n = (t.match(/<b>(\d+)<\/b><small>on<\/small>/) || [])[1];
    return n && ch.includes(`>${n} on<`) && /Night light/.test(t);
  });
  check('a tile label wraps rather than truncating', /\.sk-tlab \{[^}]*overflow-wrap: anywhere/.test(SK.styles) && !/\.sk-tlab \{[^}]*text-overflow/.test(SK.styles));
  /* v1.113.1: Baby's Weeks rows took .sk-tl, the Home tiles' label class, and
     its 44px grid column squeezed every tile label to three letters a line.
     A base rule for one class may live in ONE source file. */
  check('no sky class has its base rule in two source files', () => {
    const dir = new URL('../src/', import.meta.url);
    const seen = {}, dup = [];
    for (const f of fs.readdirSync(dir).filter((f) => /^88/.test(f)))
      for (const x of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/^\s*(\.sk-[a-z0-9-]+) \{/gm))
        if (seen[x[1]] && seen[x[1]] !== f) dup.push(x[1]); else seen[x[1]] = f;
    if (dup.length) console.log('    shared:', dup.join(' '));
    return dup.length === 0;
  });
  check('a coasting page cannot set the volume', /const coasting = !!\(this\._scrollAt && t0 - this\._scrollAt < 150\)/.test(skSrc) &&
    /if \(!live && \(coasting \|\| \(this\._scrollAt \|\| 0\) > t0\)\) \{ end\(\); restore\(\); return; \}/.test(skSrc));
  check('an entity Home Assistant no longer has is named, not dumped', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'lights').lights = [{ entity: 'light.a', name: 'Lamp', members: ['light.spare_bedside_lamp_2'] }];
    const s2 = new SK(); s2.setConfig(c); s2._hass = d2Hass();
    const body = s2._lightsBody(s2._skSec('lights'), s2._lightList(s2._skSec('lights')));
    return /Spare bedside lamp 2/.test(body) && !/light\.spare_bedside/.test(body);
  });
  check('a finished washer is not a Home tile — the chip and the crew row already say it', () => {
    const h = d2Hass(); h.states['input_select.w'] = { state: 'Finished', attributes: {} };
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = h;
    const fin = s2._skTiles();
    h.states['input_select.w'] = { state: 'Running', attributes: {} };
    return !/data-skto="sk-c-washer"/.test(fin) && /data-skto="sk-c-washer"/.test(s2._skTiles());
  });
  check('the hero text carries its own ink for the band (the sky is a sibling, not a parent)',
    /:host\(\[data-sk-theme="light"\]\) \.sk-heroin\.sky-night \{ --si: #F3F5FA/.test(SK.styles) && /class="sk-heroin sky-\$\{band\}"/.test(skSrc));
  check('a warn chip over the sky keeps its card', /:host\(\[data-sk-theme\]\) \.sk-hchips \.ps-chip\.warn/.test(SK.styles));
  /* ---- v1.109.0 --------------------------------------------------------- */
  check('the hero chips never wrap into the arc', /\.sk-hchips \{ display: flex; flex-wrap: nowrap;/.test(SK.styles));
  check('five faults draw two glyphs and a +3, never five chips', () => {
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
    const f = (i) => ({ key: 'k' + i, severity: 'warn', title: 'Fault ' + i });
    const out = s2._skFaultChips([f(1), f(2), f(3), f(4), f(5)]);
    return (out.match(/<button/g) || []).length === 3 && />\+3</.test(out) && /aria-label="Fault 1"/.test(out);
  });
  check('an offline fault carries its count and age as a tag, and its glyph', () => {
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
    const out = s2._skFaultChips([{ key: 'off', severity: 'warn', title: 'A + B offline', short: 'A + B offline · 44h', tag: '2 · 44h', icon: 'mdi:wifi-off' }]);
    return /mdi:wifi-off/.test(out) && /<span>2 · 44h<\/span>/.test(out) && !/solo/.test(out);
  });
  check('the arc has its own floor: the hero reserves the arc and its sun', /\.sk-heroin \{ position: relative; z-index: 2; padding: 0 18px 140px;/.test(SK.styles));
  check('Skylight faces close the steps ring; the shell keeps its horseshoe', () => {
    const sh = psh();
    const sky = sh._hdrPeople({ sky: true }), shell = sh._hdrPeople();
    return /width="46"/.test(sky) && /rotate\(-90 /.test(sky) && !/width="46"/.test(shell) && !/rotate\(-90 /.test(shell);
  });
  /* ---- v1.97.4 ---------------------------------------------------------- */
  check('a tap whose finger lands on a moving page is swallowed before any handler', () =>
    /this\._skStopper = !!\(this\._scrollAt && Date\.now\(\) - this\._scrollAt < 150\)/.test(skSrc) &&
    /addEventListener\("click", \(e\) => \{\s*if \(!this\._skStopper && !this\._skEatClick\) return;/.test(skSrc) &&
    /e\.stopPropagation\(\);\s*e\.preventDefault\(\);\s*\}, \{ capture: true \}/.test(skSrc));
  check('a wet day is named for its rain, not its clouds', () => {
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
    s2._wxFc = [{ today: false, ts: Date.now() + 2 * 864e5, pop: 91, condition: 'cloudy', lo: 40, hi: 50 }];
    const a1 = s2._skWetChip();
    s2._wxFc = [{ today: false, ts: Date.now() + 2 * 864e5, pop: 80, condition: 'snowy', lo: 20, hi: 30 }];
    return /Rain .* 91%/.test(a1) && !/Cloudy/.test(a1) && /Snow/.test(s2._skWetChip());
  });
  check('the day\'s high comes from the station, not the sun on the yard sensor', () => {
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
    s2._wxStats = [{ partial: true, min: 50, max: 79 }];
    s2._wxFc = [{ today: true, lo: 35, hi: null }];
    s2._skAir = { day: new Date(s2._nowMs()).toDateString(), hi: 73, lo: 48 };
    const r = s2._skTodayRange();
    s2._skAir = null;
    const r2 = s2._skTodayRange();
    return r.hi === 73 && r.lo === 35 && r2.hi === 79;
  });
  check('a one-ended day in the week draws its low label below its own stub', () => {
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
    s2._wxFc = [{ today: true, ts: Date.now(), lo: 35, hi: null }, { ts: Date.now() + 864e5, lo: 26, hi: 53 }];
    const svg = s2._skWeekRail();
    const rect = /<rect x="[\d.]+" y="([\d.]+)" width="12" height="([\d.]+)" rx="6" fill/.exec(svg);
    const lo = /y="([\d.]+)" text-anchor="middle" class="lo">35</.exec(svg);
    return rect && lo && Number(lo[1]) - 10 > Number(rect[1]) + Number(rect[2]);
  });
  check('the dial reads the active zone\'s sensor, so it agrees with its own label', /const cur = zt != null \? zt :/.test(pgSrc));
  check('Inside and out carries a key, its range and a clock', /_skWaveCard\(sec\)/.test(pgSrc) && /class="sk-keys"/.test(pgSrc) && /class="sk-wax"/.test(pgSrc) && /this\._waveRange\.lo/.test(pgSrc));
  check('holding a wear ring opens its part sheet; the sheet resets that part', () => {
    const c = skCfg();
    c.sections.find((x) => x.type === 'crew').vacuum.wear = [{ label: 'Side brush', entity: 'sensor.sb', reset: 'button.rsb' }, { label: 'Wheel', entity: 'sensor.wh' }];
    const s2 = new SK(); s2.setConfig(c);
    const h = d2Hass(); h.states['sensor.sb'] = { state: '0', attributes: {} }; h.states['button.rsb'] = { state: 'unknown', attributes: {} };
    s2._hass = h;
    s2._skPart = 0; s2._sheet = 'skpart';
    const a1 = s2._sheetHtml([]);
    s2._skPart = 1;
    const b1 = s2._sheetHtml([]);
    return /data-skpartdone="button\.rsb"/.test(a1) && /Pull off wrapped hair/.test(a1) && /id="ps-close"/.test(a1) &&
      !/data-skpartdone/.test(b1) && /no reset button/.test(b1) &&
      /data-skpart="\$\{i\}"/.test(pgSrc) && /\}, 380\);/.test(skSrc) && /this\._skEatClick = true;/.test(skSrc);
  });
  check('a scroller inside a shadow tree is listened to directly (scroll is not composed)', () => {
    const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
    const added = [], removed = [];
    const el = { addEventListener: (t, f) => added.push([t, f]), removeEventListener: (t, f) => removed.push([t, f]), isConnected: true };
    s2._skSc = el;
    s2._skHook(); s2._skHook();
    const once = added.length === 1 && added[0][0] === 'scroll' && added[0][1] === s2._skOnElScroll;
    s2._scrollAt = 0; s2._skOnScroll = () => {}; s2._skOnElScroll();
    const fed = s2._scrollAt > 0;
    s2.disconnectedCallback && s2.disconnectedCallback();
    return once && fed && removed.length === 1 && s2._skHooked === null;
  });
  check('the document fallback is not cached for the life of the card', /if \(this\._skScDoc && now - this\._skScDocAt < 1000\) return this\._skScDoc;/.test(skSrc) && !/this\._skSc = \(typeof document/.test(skSrc));
  check('the bar title is painted on its own node and hidden at zero (iOS stale-paint guard)',
    /bt\.style\.opacity = op;/.test(skSrc) && /bt\.style\.visibility = title > 0 \? "visible" : "hidden";/.test(skSrc));
  const jcSrc = fs.readFileSync(new URL('../src/88j-sky-babycard.js', import.meta.url), 'utf8');
  check('Baby\'s night tiles never repeat the big number', /n\.longestStretch !== n\.asleepMinutes/.test(jcSrc) && !/Still asleep/.test(jcSrc + pgSrc));

  /* ---- v1.128.0: the Baby card by time of day ---------------------------- */
  {
    const at = (d, h, mi) => new Date(2026, 8, d, h, mi).getTime();
    const NIGHT = { night: true, from: at(22, 19, 24), to: at(23, 7, 13), wokeAt: at(23, 7, 13), settledAt: at(22, 19, 54), minutes: 708, asleepMinutes: 679,
      settleMinutes: 30, interventions: 1, events: [at(23, 3, 52)], doorAt: [], hadExit: true, longestStretch: 478, day: '2026-09-22' };
    const OLD = [{ night: false, from: at(22, 10, 0), to: at(22, 11, 30), asleepMinutes: 85, minutes: 90, settledAt: at(22, 10, 5), hadExit: true, interventions: 0, events: [], day: '2026-09-22' },
      { night: false, from: at(22, 14, 20), to: at(22, 15, 23), asleepMinutes: 61, minutes: 63, settledAt: at(22, 14, 22), hadExit: true, interventions: 0, events: [], day: '2026-09-22' }];
    const NAP = { night: false, from: at(23, 11, 32), to: at(23, 12, 32), asleepMinutes: 60, minutes: 60, settledAt: at(23, 11, 32), hadExit: true, interventions: 0, events: [], day: '2026-09-23' };
    const mk = (now, o) => {
      const x = new SK(); x.setConfig(skCfg()); x._hass = d2Hass(); x._testNow = now;
      const sessions = o.sessions;
      const m = { loaded: true, sessions, all: sessions, live: sessions.find((q) => q.active) || null,
        lastNight: [...sessions].reverse().find((q) => q.night && !q.active) || null, todayNaps: sessions.filter((q) => !q.night && q.day === '2026-09-23'),
        stats: Object.assign({ bedMean: 401 }, o.stats || {}), away: !!o.away, awayLabel: 'Nanny day' };
      x._skNurse = () => ({ sec: x._skSec('nursery'), m, past: sessions.filter((q) => q.night && !q.active) });
      x._isAwayDay = () => false;
      return x;
    };
    const face = (h) => (/sk-jwash (\w+)/.exec(h) || [])[1];
    const up = mk(at(23, 7, 40), { sessions: [...OLD, NIGHT], stats: { wakeWindowMin: 27, wakeSince: NIGHT.to } })._skBabyHome();
    const awake = mk(at(23, 10, 10), { sessions: [...OLD, NIGHT], stats: { wakeWindowMin: 177, wakeSince: NIGHT.to, napDueAt: at(23, 10, 45) } })._skBabyHome();
    const live = Object.assign({}, NAP, { active: true, to: at(23, 11, 50), asleepMinutes: 18, minutes: 18 });
    const napping = mk(at(23, 11, 50), { sessions: [...OLD, NIGHT, live] })._skBabyHome();
    const bed = mk(at(23, 15, 5), { sessions: [...OLD, NIGHT, NAP], stats: { wakeWindowMin: 153, wakeSince: NAP.to, napDueAt: at(23, 17, 30) } })._skBabyHome();
    const tn = { night: true, active: true, from: at(23, 18, 14), to: at(23, 22, 4), settledAt: at(23, 18, 37), minutes: 230, asleepMinutes: 207, interventions: 0, events: [], hadExit: true, day: '2026-09-23' };
    const asleep = mk(at(23, 22, 4), { sessions: [...OLD, NIGHT, NAP, tn] })._skBabyHome();
    const away = mk(at(23, 15, 5), { sessions: [...OLD, NIGHT], away: true, stats: { wakeWindowMin: 472, wakeSince: NIGHT.to } })._skBabyHome();
    check('Baby card: five faces by time of day', face(up) === 'up' && face(awake) === 'awake' && face(napping) === 'napping' && face(bed) === 'bed' && face(asleep) === 'asleep');
    check('Baby card: up leads with last night; asleep shows tonight with its wake-ups', />last night</.test(up) && /mdi:door-open/.test(up) && />asleep</.test(asleep) && /mdi:door-open/.test(asleep));
    check('Baby card: awake and bed show the wake window and a dashed ghost; napping shows its minutes live', />awake</.test(awake) && /class="gh"/.test(awake) &&
      />awake</.test(bed) && /class="gh"/.test(bed) && />napping</.test(napping) && /class="live"/.test(napping) && /class="now"/.test(napping));
    check('Baby card: no countdowns on any face', [up, awake, napping, bed, asleep].every((h) => !/ in ~|left<| left|due/.test(h)));
    check('Baby card: an away day keeps to last night instead of a runaway wake window', face(away) === 'up');
    check('Baby card: every face carries Nap and Night, and lights the one that matters next', [up, awake, napping, bed, asleep].every((h) => /data-sheet="sknap"/.test(h) && /data-sheet="sknight"/.test(h)) &&
      /sk-jdoor hot" type="button" data-sheet="sknap"/.test(awake) && /sk-jdoor hot" type="button" data-sheet="sknight"/.test(asleep));
    const OLD2 = { night: false, from: at(21, 10, 30), to: at(21, 11, 40), asleepMinutes: 70, minutes: 70, settledAt: at(21, 10, 30), hadExit: true, interventions: 0, events: [], day: '2026-09-21' };
    const sh = mk(at(23, 15, 5), { sessions: [OLD2, ...OLD, Object.assign({}, NIGHT, { manual: true, interventions: null, from: at(21, 19, 0), to: at(22, 7, 0), wokeAt: null, day: '2026-09-21' }), NIGHT, NAP] });
    sh._sheet = 'sknight';
    const nsh = sh._sheetHtml([]);
    sh._sheet = 'sknap';
    const zsh = sh._sheetHtml([]);
    check('Night sheet: last night, its tiles, the week with a hand-logged night as "?"', />Last night</.test(nsh) && /<span>Up<\/span>/.test(nsh) && /<span>Longest<\/span>/.test(nsh) && /<s>\?<\/s>/.test(nsh) && /sk-jbar/.test(nsh));
    check('Nap sheet: today, seven rows, a day with no nap on record is hatched "—", never 0m', />Naps</.test(zsh) && (zsh.match(/class="sk-jnr/g) || []).length === 8 &&
      /sk-jnt hatch/.test(zsh) && !/>0m</.test(zsh) && /<span>First nap<\/span>/.test(zsh));
    const deskOf = (now, o) => { const x = mk(now, o); x._skW = 'tab split desk'; return x._skBabyHome(); };
    const deskFaces = [deskOf(at(23, 7, 40), { sessions: [...OLD, NIGHT], stats: { wakeWindowMin: 27, wakeSince: NIGHT.to } }),
      deskOf(at(23, 11, 50), { sessions: [...OLD, NIGHT, live] }), deskOf(at(23, 22, 4), { sessions: [...OLD, NIGHT, NAP, tn] })];
    check('Baby card on desk: every face carries the nap week under Nap and the night week under Night, doors without their glyphs', () =>
      deskFaces.every((h) => /class="sk-jwkp"><div><div class="sk-jnaps"/.test(h) && /sk-jbars/.test(h) && !/sk-jspark|sk-jdots|sk-jwk"/.test(h)));
    check('Baby card on the phone: no week panels, doors keep their glyphs', () =>
      [up, napping, asleep].every((h) => !/sk-jwkp/.test(h) && /sk-jspark/.test(h) && /sk-jdots/.test(h)));
    check('Baby sheets are dispatched and styled', /this\._sheet === "sknap"\) return this\._skBabyNapSheet\(\)/.test(skSrc) && /this\._sheet === "sknight"\) return this\._skBabyNightSheet\(\)/.test(skSrc) && /\+ SK_JCARD_STYLES/.test(skSrc));
  }

  /* ---- v1.99.0: the vehicle (Garage integration) ------------------------- */
  {
    const VEH = {
      entry_id: 'e1', name: 'Truck', tank_l: 80, fuel_entity: 'sensor.fuel',
      summary: { over: 3, soon: 2, nolog: 7, ok: 4, overdue_items: ['Grease', 'Oil', 'Plugs'], next: { n: 7, short: 'Rear diff', remaining: 342, eta: '2026-10-07' } },
      items: [{ n: 1, zone: 'engine', status: 'over' }, { n: 7, zone: 'rear', status: 'soon' }, { n: 3, zone: 'cabin', status: 'nolog' },
        { n: 9, zone: 'engine', status: 'ok' }],
    };
    const mkVeh = (states, vehicle) => {
      const c = skCfg();
      c.vehicle = { entity: 'sensor.over', next: 'sensor.next', path: '/garage' };
      const s2 = new SK(); s2.setConfig(c);
      const h = d2Hass();
      h.states['sensor.over'] = { state: '3', attributes: {}, last_updated: 'a' };
      h.states['sensor.next'] = { state: 'Rear diff', attributes: {}, last_updated: 'b' };
      Object.assign(h.states, states || {});
      const asked = [];
      h.callWS = (m) => { asked.push(m); return Promise.resolve({ vehicle: vehicle || VEH, settings: { hotspots: { engine: [30, 30], rear: [80, 70], cabin: [50, 30] } } }); };
      s2._hass = h; s2._render = () => {}; s2._testNow = new Date(2026, 8, 23, 15, 0).getTime();
      return { s2, asked };
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));

    check('no vehicle: key, no truck card and no House row', () => {
      const s2 = new SK(); s2.setConfig(skCfg()); s2._hass = d2Hass();
      return s2._skVehicleHome() === null && !/data-sknav/.test(skHouseAll(s2)) && !/id="sk-c-truck"/.test(s2._skHome([]).html);
    });
    const a = mkVeh({ 'sensor.fuel': { state: '40', attributes: {} } });
    a.s2._skHome([]);
    await settle(); await settle();
    a.s2._skVehSlot(0).img = 'blob:x';
    const homeV = a.s2._skHome([]);
    check('the truck card reads garage/get once, not per render', a.asked.length === 1 && a.asked[0].type === 'garage/get');
    check('the truck card is one number: how many are overdue', /id="sk-c-truck"/.test(homeV.html) && /sk-vnum over"><b>3<\/b><span>overdue/.test(homeV.html));
    check('the chip is the next service ETA, not the count again', /Rear diff ≈ 2 wk/.test(homeV.html) && !/ps-chip[^<]*3 overdue/.test(homeV.html));
    check('dots mark overdue and due-soon zones only (never-logged is not a dot on Home)', (homeV.html.match(/class="sk-vdot /g) || []).length === 2 &&
      /sk-vdot over/.test(homeV.html) && /sk-vdot soon/.test(homeV.html));
    check('the truck card leaves a pill that says how many are due', /data-skpill="truck"/.test(homeV.pills) && /3 due/.test(homeV.pills));
    check('the truck card opens the Garage panel', /data-sknav="\/garage"/.test(homeV.html) && /pcNavigate\(this, el\.dataset\.sknav\)/.test(skSrc));
    check('fuel is drawn from the live tank', /sk-vcap"><i style="width:50%"><\/i><\/span><span>50%/.test(homeV.html));
    check('the overdue count names its item (a red number that never changes gets tuned out)', /<span>overdue · <em>Grease \+2<\/em><\/span>/.test(homeV.html) &&
      /aria-label="Truck: 3 overdue, Grease \+2"/.test(homeV.html));
    const r = mkVeh({ 'sensor.fuel': { state: '40', attributes: {} } }, Object.assign({}, VEH, { economy: { mpg: 18 } }));
    r.s2._skHome([]); await settle(); await settle();
    check('with a known mpg the gauge reads RANGE, not percent', /<span>≈190 mi<\/span>/.test(r.s2._skHome([]).html) && !/sk-vfuel low/.test(r.s2._skHome([]).html));
    const gal = mkVeh({ 'sensor.fuel': { state: '10.566882', attributes: { unit_of_measurement: 'gal' } } }, Object.assign({}, VEH, { economy: { mpg: 18 } }));
    gal.s2._skHome([]); await settle(); await settle();
    check('a tank reported in gallons draws the same range and level as the same tank in litres', /<span>≈190 mi<\/span>/.test(gal.s2._skHome([]).html) && /sk-vcap"><i style="width:50%">/.test(gal.s2._skHome([]).html) && !/sk-vfuel low/.test(gal.s2._skHome([]).html));
    const lo = mkVeh({ 'sensor.fuel': { state: '5', attributes: {} } }, Object.assign({}, VEH, { economy: { mpg: 18 } }));
    lo.s2._skHome([]); await settle(); await settle();
    check('under 30 mi of range the gauge turns amber (the fill-up automation\'s line)', /class="sk-vfuel low"/.test(lo.s2._skHome([]).html) && /≈24 mi/.test(lo.s2._skHome([]).html));
    const asleep = mkVeh({ 'sensor.fuel': { state: 'unavailable', attributes: {} } }, Object.assign({}, VEH, { economy: { mpg: 18, litres: 40, as_of: '2026-12-06T00:00:00Z' } }));
    asleep.s2._skHome([]); await settle(); await settle();
    check('a sleeping tank falls back to the last reading Garage kept, not a hatched gauge', /<span>≈190 mi<\/span>/.test(asleep.s2._skHome([]).html) && !/sk-vcap none/.test(asleep.s2._skHome([]).html));
    const never = mkVeh({ 'sensor.fuel': { state: 'unavailable', attributes: {} } }, Object.assign({}, VEH, { economy: { mpg: 18 } }));
    never.s2._skHome([]); await settle(); await settle();
    check('a tank nobody has ever read is still drawn missing', /sk-vcap none/.test(never.s2._skHome([]).html) && /<span>—<\/span>/.test(never.s2._skHome([]).html));
    {
      const T0 = { configured: true, placard: 30, light: 22, now: { fl: { psi: 31, cold: true }, fr: { psi: 31, cold: true }, rl: { psi: 30, cold: true }, rr: { psi: 24, cold: true } },
        low: ['rr'], flat: [], leak: { pos: 'rr', drop: -6, days: 9 } };
      const tl = mkVeh({ 'sensor.fuel': { state: '40', attributes: {} } }, Object.assign({}, VEH, { tires: T0 }));
      tl.s2._skHome([]); await settle(); await settle();
      const th = tl.s2._skHome([]).html;
      check('a leaking tire raises one row above the Garage card: tire, psi vs placard, the drop as a chip',
        /sk-tirerow/.test(th) && /rear right tire<\/b><small>24 psi · placard 30<\/small><\/span><span class="ps-chip warn">−6 in 9 days/.test(th) &&
        th.indexOf('sk-tirerow') < th.indexOf('id="sk-c-truck"'));
      check('the Garage card strip names the low tire, not the spread', /class="sk-vtires"[^>]*aria-label="RR tire low"/.test(th) && /<span class="warn">RR 24 psi<\/span>/.test(th));
      const ok = mkVeh({ 'sensor.fuel': { state: '40', attributes: {} } }, Object.assign({}, VEH, { tires: Object.assign({}, T0, { now: Object.assign({}, T0.now, { rr: { psi: 31, cold: true } }), low: [], leak: null }) }));
      ok.s2._skHome([]); await settle(); await settle();
      const oh = ok.s2._skHome([]).html;
      check('all fine: no row, and the strip reads the spread', !/sk-tirerow/.test(oh) && /<span>Tires 30–31<\/span>/.test(oh));
      const none = mkVeh({ 'sensor.fuel': { state: '40', attributes: {} } }, Object.assign({}, VEH, { tires: Object.assign({}, T0, { now: { fl: null, fr: null, rl: null, rr: null }, low: [], leak: null }) }));
      none.s2._skHome([]); await settle(); await settle();
      const nh = none.s2._skHome([]).html;
      check('sensors that have not reported draw a dash, never 0 psi', /<span>Tires —<\/span>/.test(nh) && !/0 psi/.test(nh) && !/sk-tirerow/.test(nh));
      const unconf = mkVeh({ 'sensor.fuel': { state: '40', attributes: {} } }, Object.assign({}, VEH, { tires: Object.assign({}, T0, { configured: false }) }));
      unconf.s2._skHome([]); await settle(); await settle();
      check('a vehicle with no tire sensors draws no strip at all', !/sk-vtires/.test(unconf.s2._skHome([]).html));
    }
    check('the truck lives on Home only: House draws no vehicle row, and the Home card opens the same panel', !/data-sknav/.test(skHouseAll(a.s2)) && /data-sknav="\/garage"/.test(a.s2._skHome([]).html));
    check('the vehicle sensors are watched (a top-level key the section walk never sees)', () => {
      const w = a.s2._collectWatched();
      return w.indexOf('sensor.over') >= 0 && w.indexOf('sensor.next') >= 0;
    });
    const b = mkVeh({ 'sensor.fuel': { state: 'unavailable', attributes: {} } });
    b.s2._skHome([]); await settle(); await settle();
    const homeB = b.s2._skHome([]);
    check('a sleeping truck\'s tank is missing, never empty', /sk-vcap none"><i style="width:0%"><\/i><\/span><span>—/.test(homeB.html) && !/<span>0%<\/span>/.test(homeB.html));
    check('a changed overdue sensor fetches again', () => {
      b.s2._hass.states['sensor.over'] = { state: '2', attributes: {}, last_updated: 'c' };
      b.s2._skVehLoad();
      return b.asked.length === 2;
    });

    /* ---- v1.122.0: the night picture on a dark Skylight ------------------- */
    check('a dark Skylight asks for the night picture, a light one the day one, and only on a flip', () => {
      const s2 = b.s2, got = [];
      let theme = 'dark';
      s2.getAttribute = (k) => (k === 'data-sk-theme' ? theme : null);
      s2._hass.fetchWithAuth = (u) => { got.push(u); return Promise.resolve({ ok: false }); };
      const slot = { data: { v: { entry_id: 'e9', items: [] }, settings: {} }, img: null, imgFor: null };
      s2._skVehImage(slot); s2._skVehImage(slot);
      theme = 'light'; s2._skVehImage(slot);
      return got.length === 2 && got[0] === '/api/garage/e9/image?night=1' && got[1] === '/api/garage/e9/image';
    });
    check('the art renderer asks for the picture, so a theme flip reaches it', /this\._skVehImage\(slot\)/.test(b.s2._skVehArt.toString()));

    /* ---- v1.100.0: two vehicles, one Garage card ------------------------- */
    const KONA = {
      entry_id: 'e2', name: 'Kona', tank_l: 50, fuel_entity: null, odometer: 60850,
      summary: { over: 0, soon: 0, nolog: 12, ok: 0, next: null },
      items: [{ n: 1, zone: 'engine', status: 'nolog' }],
    };
    const mkTwo = (konaLog) => {
      const c = skCfg();
      c.vehicle = [{ entry: 'e1', entity: 'sensor.over', next: 'sensor.next' }, { entry: 'e2', entity: 'sensor.k_over' }];
      const s2 = new SK(); s2.setConfig(c);
      const h = d2Hass();
      h.states['sensor.over'] = { state: '3', attributes: {}, last_updated: 'a' };
      h.states['sensor.k_over'] = { state: '0', attributes: {}, last_updated: 'a' };
      h.states['sensor.fuel'] = { state: '40', attributes: {} };
      const asked = [];
      h.callWS = (m) => { asked.push(m); return Promise.resolve(m.entry_id === 'e2'
        ? { vehicle: KONA, settings: {}, log: konaLog || [] } : { vehicle: VEH, settings: {}, log: [{ id: 'x' }] }); };
      s2._hass = h; s2._render = () => {}; s2._testNow = new Date(2026, 8, 23, 15, 0).getTime();
      return { s2, asked };
    };
    const t = mkTwo();
    t.s2._skHome([]); await settle(); await settle();
    const home2 = t.s2._skHome([]);
    check('two vehicles: garage/get once per vehicle, each by its own entry', t.asked.length === 2 &&
      t.asked.map((m) => m.entry_id).sort().join() === 'e1,e2');
    check('two vehicles share ONE Garage card with a column each', (home2.html.match(/id="sk-c-truck"/g) || []).length === 1 &&
      /sk-hn">Garage</.test(home2.html) && (home2.html.match(/class="sk-vcol"/g) || []).length === 2);
    check('each column opens its own vehicle in the panel', /data-sknav="\/garage\?vehicle=Truck"/.test(home2.html) && /data-sknav="\/garage\?vehicle=Kona"/.test(home2.html));
    check('a vehicle with nothing logged shows its mileage and "not set up yet" — never "nothing due", never a big count', /sk-vnum sm nolog"><b>60,850<small>mi<\/small><\/b><span>not set up yet/.test(home2.html) &&
      !/nothing due/.test(home2.html));
    check('a vehicle with no fuel sensor draws no gauge at all (only the truck has one)', (home2.html.match(/class="sk-vfuel"/g) || []).length === 1);
    check('the pill counts across vehicles', /3 due/.test(home2.pills));
    const house2 = skHouseAll(t.s2);
    check('two vehicles: House draws no rows, Home opens each one', !/data-sknav/.test(house2) && /data-sknav="\/garage\?vehicle=Kona"/.test(home2.html));
    check('every vehicle\'s sensors are watched', t.s2._collectWatched().indexOf('sensor.k_over') >= 0);
    const t2 = mkTwo([{ id: 'y' }]);
    t2.s2._skHome([]); await settle(); await settle();
    check('once something is logged, never-logged items stop being the headline', !/not set up yet/.test(t2.s2._skHome([]).html));
    check('the picture tile follows the theme (no fixed dark box)', () => {
      const css = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
      const rule = (css.match(/\.sk-vart \{[^}]*\}/) || [''])[0];
      return /var\(--sk-vbg\)/.test(rule) && !/#0B0F16/i.test(rule) && (css.match(/--sk-vbg:/g) || []).length === 2;
    });
  }
}


/* ===========================================================================
   v1.103.0 — the Skylight arc and the seasons
   =========================================================================== */
{
  const SK = defined['purdy-sky-card'];
  const src = fs.readFileSync(new URL('../src/88d-sky-seasons.js', import.meta.url), 'utf8');
  const core = fs.readFileSync(new URL('../src/88-sky-core.js', import.meta.url), 'utf8');
  /* sun.sun publishes the NEXT rise and set; the card lays their clock
     times onto whatever day it is drawing. 07:05 and 16:56 local. */
  const mk = (sky, weather) => {
    const c = d2Base(); delete c.stage;
    if (sky) c.sky = sky;
    const s = new SK(); s.setConfig(c);
    const h = d2Hass();
    h.states['sun.sun'] = { state: 'below_horizon', attributes: {
      next_rising: new Date(2026, 10, 26, 7, 5).toISOString(), next_setting: new Date(2026, 10, 26, 16, 56).toISOString() } };
    if (weather) h.states[c.weather] = { state: weather, attributes: {} };
    /* A placeholder place (the repo is public): New York, on Eastern time
       like the test runner. */
    h.config = { latitude: 40.7, longitude: -74.0 };
    s._hass = h;
    return s;
  };
  const at = (y, m, d, hh, mm) => new Date(y, m, d, hh, mm || 0);
  const s = mk();
  const season = (y, m, d, hh, mm) => s._skSeason(at(y, m, d, hh, mm));

  check('the sky band follows the sun, not the clock: 4:58 PM in November is dusk', s._skBand(at(2026, 10, 25, 16, 58)) === 'dusk' && s._skBand(at(2026, 10, 25, 14, 0)) === 'day');
  check('... and night arrives after the dusk glow, not at 22:00', s._skBand(at(2026, 10, 25, 19, 0)) === 'night' && s._skBand(at(2026, 10, 26, 6, 40)) === 'dawn');
  check('without sun.sun the band falls back to the hour', () => { const t = mk(); delete t._hass.states['sun.sun']; return t._skBand(at(2026, 10, 25, 23, 0)) === 'night'; });

  check('leaves fall in the run-up to Thanksgiving, not after it', season(2026, 10, 20, 12) .leaves && season(2026, 10, 26, 12).leaves && !season(2026, 10, 27, 12).leaves);
  check('Christmas is a SEASON: the day after Thanksgiving through Jan 6', season(2026, 10, 27, 12).christmas && season(2026, 11, 10, 12).christmas && season(2027, 0, 6, 12).christmas && !season(2027, 0, 7, 12).christmas && !season(2026, 10, 26, 12).christmas);
  check('Halloween runs the week before, after dark only — and bats replace the leaves', season(2026, 9, 26, 21).halloween && !season(2026, 9, 26, 13).halloween && !season(2026, 9, 31, 21).leaves && !season(2026, 10, 3, 21).halloween);
  check('Santa flies the nights of Dec 23-25, and 1 AM still belongs to the night before', season(2026, 11, 23, 21).santa && season(2026, 11, 25, 1).santa && season(2026, 11, 25, 21).santa && !season(2026, 11, 26, 21).santa && !season(2026, 11, 24, 12).santa);
  check('fireworks: the Fourth week after dark, New Year\'s Eve in gold', season(2026, 6, 3, 22).fireworks === 'usa' && season(2026, 6, 4, 12).fireworks === '' && season(2026, 11, 31, 23).fireworks === 'gold' && season(2027, 0, 1, 1).fireworks === 'gold');
  check('the greeting changes on the day itself, and only then', /Happy <b>Thanksgiving<\/b>/.test(s._skGreeting(at(2026, 10, 26, 9))) && !/Thanksgiving/.test(s._skGreeting(at(2026, 10, 25, 9))) && /Merry <b>Christmas Eve<\/b>/.test(s._skGreeting(at(2026, 11, 24, 9))));
  check('sky.seasons: false turns every season and holiday greeting off, and keeps the lake', () => {
    const t = mk({ seasons: false });
    const f = t._skFx(at(2026, 11, 24, 23));
    return !/lk-tree|lk-big|sk-bat|sk-leaf|#FF5A5F/.test(f) && /lk-dock/.test(f) && !/Christmas/.test(t._skGreeting(at(2026, 11, 24, 9)));
  });

  /* v1.123.0: Lakeshore — the real sun and moon over the lake. */
  const day = s._skLake(at(2026, 10, 25, 14, 47)), night = s._skLake(at(2026, 10, 25, 22, 58));
  const F = s._skLakeFrame(at(2026, 10, 25, 14, 47));
  const hm = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  check('the period is the COMPUTED sunrise-to-sunset: New York, Nov 25, 6:55 AM to 4:31 PM (±4 min)',
    F && !F.night && Math.abs(hm(F.a) - (6 * 60 + 55)) <= 4 && Math.abs(hm(F.b) - (16 * 60 + 31)) <= 4);
  check('... so the sun\'s track meets the shore exactly at the labelled ends', Math.abs(s._skAlt(F.a, 'sun') + 0.833) < 0.05 && Math.abs(s._skAlt(F.b, 'sun') + 0.833) < 0.05);
  check('by day the sun is up and its track is drawn, travelled part solid, the rest dashed',
    /<span class="sk-sun" /.test(day) && /class="lk-sd"/.test(day) && /class="lk-sa"/.test(day) && !/sk-lake night/.test(day) && /\.lk-sa \{[^}]*stroke-dasharray/.test(src));
  check('after dark there is no sun track and no sun', /sk-lake night/.test(night) && !/lk-sd|lk-sa|class="sk-sun"/.test(night));
  check('the end you are heading for carries the countdown (sunset by day, sunrise by night)',
    /class="sk-st r"><span class="sk-stn">in 1h 4\dm<\/span><b>4:3\d<\/b>/.test(day) && /class="sk-st r"><span class="sk-stn">in 7h 5\dm<\/span><b>6:5\d<\/b>/.test(night) && !/class="sk-st l"><span class="sk-stn">/.test(day));
  check('THE MOON IS REAL: Nov 29 at 8:27 PM it is below the horizon, and rises around 10 PM inside the night', () => {
    const t = s._skLake(at(2026, 10, 29, 20, 27)), L = s._skLakeFrame(at(2026, 10, 29, 20, 27));
    const r = L.rise && new Date(L.rise);
    return L.moon < 0 && !/class="sk-moon" /.test(t) && /class="sk-moon rise"/.test(t) && r && r.getHours() >= 21 && r.getHours() <= 23;
  });
  check('... and at 11:30 PM it is up, on its track', () => { const t = s._skLake(at(2026, 10, 29, 23, 30)); return s._skLakeFrame(at(2026, 10, 29, 23, 30)).moon > 0 && /class="sk-moon" /.test(t) && !/sk-moon rise/.test(t); });
  check('the moon\'s phase is real: a full moon draws a full disc, a new moon none', () => {
    /* 2024-01-25 17:54 UTC full, 2024-02-09 22:59 UTC new */
    const full = s._skMoonSvg(new Date(Date.UTC(2024, 0, 25, 17, 54))), nw = s._skMoonSvg(new Date(Date.UTC(2024, 1, 9, 22, 59)));
    const sw = (x) => { const m = x.match(/A9 9 0 0 ([01]) 0 9 A([\d.]+) 9 0 0 ([01]) 0 -9/); return m && { same: m[1] === m[3], rx: +m[2] }; };
    const f = sw(full), n = sw(nw);
    return f && n && f.same && !n.same && f.rx > 8.5 && n.rx > 8.5;
  });
  check('Halloween tints the moon and its track', /class="sk-lake night hv"/.test(s._skLake(at(2026, 9, 28, 22))) && /#FFB066/.test(s._skLake(at(2026, 9, 28, 22))) && !/ hv"/.test(night));
  check('Santa flies across the REAL moon (Dec 24 2026 is full): drawn big, the small one stands down', () => {
    const t = at(2026, 11, 24, 21);
    return /class="lk-big"/.test(s._skFx(t)) && /class="lk-ref big"/.test(s._skFx(t)) && !/class="sk-moon/.test(s._skLake(t)) && s._skLakeVars(t)['--lk-mt'];
  });
  check('... and no Santa while the moon is down', () => { const t = at(2026, 11, 23, 5); return s._skLakeFrame(t).moon > 0 ? true : !/lk-big/.test(s._skFx(t)); });
  check('without a location there are no tracks, and the lake still stands', () => { const t = mk(); delete t._hass.config; return t._skLake(at(2026, 10, 25, 14)) === '' && /class="lk-dock/.test(t._skFx(at(2026, 10, 25, 14))); });

  check('the seasons live in their OWN slot, so the hero\'s tick cannot restart them',
    /id="sk-fx"/.test(core) && /this\._patch\("sk-fx", this\._skFx\(/.test(core) && /this\._patch\("sk-herob", this\._skHero\(/.test(core));
  check('... and the season layer carries nothing that changes on the tick', s._skFx(at(2026, 11, 10, 19, 1)) === s._skFx(at(2026, 11, 10, 19, 31)) && /lk-tree/.test(s._skFx(at(2026, 11, 10, 19, 1))));
  check('... the things that move AND animate are placed by variables instead, and those do move',
    s._skLakeVars(at(2026, 11, 10, 19, 1))['--lk-bx'] !== s._skLakeVars(at(2026, 11, 10, 19, 31))['--lk-bx'] && /this\._skPaintLake\(now\);/.test(core) && /left: var\(--lk-bx/.test(src));
  check('what is reflected is what is up: the sun by day, the moon by night, nothing when both are down',
    /lk-ref sun/.test(s._skFx(at(2026, 10, 25, 12))) && /lk-ref moon/.test(s._skFx(at(2026, 10, 29, 23, 30))) && !/lk-ref/.test(s._skFx(at(2026, 10, 29, 20, 27))));
  check('snow is the WEATHER, never the date — on the shore, the dock and in the air', /sk-flake/.test(mk(null, 'snowy')._skFx(at(2026, 6, 10, 12))) && /class="sn"/.test(mk(null, 'snowy')._skFx(at(2026, 6, 10, 12))) && !/sk-flake|class="sn"/.test(s._skFx(at(2026, 11, 10, 12))));
  check('leaves fall and float on the lake, but not in a snowstorm', !/sk-leaf|lk-float/.test(mk(null, 'snowy')._skFx(at(2026, 10, 20, 12))) && /sk-leaf/.test(s._skFx(at(2026, 10, 20, 12))) && /lk-float/.test(s._skFx(at(2026, 10, 20, 12))));
  check('the dock lights light only after dark', /class="lk-dock off"/.test(s._skFx(at(2026, 1, 10, 12))) && /class="lk-dock"/.test(s._skFx(at(2026, 1, 10, 21))));
  check('the dock lights follow the calendar: warm all year, Christmas colours, Halloween, the Fourth, gold on NYE', () => {
    const bulbs = (t) => (s._skFx(t).match(/fill="(#[0-9A-F]{6})" class="eb lk-tw0"/) || [])[1];
    return bulbs(at(2027, 1, 10, 21)) === '#FFE3B0' && bulbs(at(2026, 11, 10, 21)) === '#FF5A5F' && bulbs(at(2026, 9, 27, 21)) === '#FF8A3D'
      && bulbs(at(2027, 6, 3, 22)) === '#FF5A5F' && bulbs(at(2026, 11, 31, 22)) === '#FFD43B';
  });
  check('pumpkins sit on the dock all Halloween week, glowing only after dark; bunting hangs Jul 1-5', () => {
    const d = s._skFx(at(2026, 9, 27, 12)), n = s._skFx(at(2026, 9, 27, 21));
    const pk = /<ellipse rx="7\.5" ry="6" fill="#E8590C"\/>/;
    return pk.test(d) && !/lk-flick/.test(d) && /lk-flick/.test(n) && !pk.test(s._skFx(at(2026, 9, 20, 21)))
      && /#E03131/.test(s._skFx(at(2027, 6, 3, 12))) && !/#E03131/.test(s._skFx(at(2027, 6, 8, 12)));
  });
  check('the tree stands on the dock all season, day and night', /class="lk-tree"/.test(s._skFx(at(2026, 11, 10, 12))) && /class="lk-tree"/.test(s._skFx(at(2026, 11, 10, 19))) && !/lk-tree/.test(s._skFx(at(2027, 1, 10, 19))));
  check('an unplugged tree is not an OFF tree: unavailable keeps the season, "off" draws it dark', () => {
    const t = mk({ tree: 'light.tree' });
    t._hass.states['light.tree'] = { state: 'unavailable', attributes: {} };
    const un = t._skFx(at(2026, 11, 10, 19));
    t._hass.states['light.tree'] = { state: 'off', attributes: {} };
    const off = t._skFx(at(2026, 11, 10, 19));
    return /class="lk-tree"/.test(un) && /class="lk-tree off"/.test(off);
  });
  check('the tree switch is watched', () => { const t = mk({ tree: 'light.tree' }); return t._collectWatched().indexOf('light.tree') >= 0; });
  check('fireworks burst over the lake and again in it', () => { const f = s._skFx(at(2026, 6, 4, 22)); return (f.match(/class="lk-fw"/g) || []).length === 4 && (f.match(/class="lk-fw r"/g) || []).length === 4; });
  check('everything stops under reduced motion', /prefers-reduced-motion: reduce\) \{\s*\.sk-fx \*, \.sk-fx \{ animation: none !important; \}/.test(src));
  check('the old arc is gone (one arc, one stylesheet)', !/_skArc|sk-arc|_skSunArc/.test(core + src) && !/sk-path/.test(fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8')));
  check('the hero\'s text stays above every lake layer', /\.sk-heroin \{ position: relative; z-index: 2;/.test(fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8')) && !/\.sk-fx \{[^}]*z-index/.test(src));
}

{ /* v1.121.0: the sidebar button for a kiosk dashboard */
  const core = fs.readFileSync(new URL('../src/88-sky-core.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/88b-sky-styles.js', import.meta.url), 'utf8');
  check('the menu button is mounted in the bar, before the title', /<div class="sk-barrow"><button class="sk-menu"[^>]*data-skmenu="1"[\s\S]*?<div class="sk-bart"/.test(core));
  check('the menu button is BOUND and fires HA\'s own toggle event', /_each\("\[data-skmenu\]"[\s\S]{0,200}hass-toggle-menu", \{ bubbles: true, composed: true/.test(core));
  check('the menu is opt-in: hidden unless the host carries data-sk-menu', /\.sk-menu \{ display: none;/.test(css) && /:host\(\[data-sk-menu\]:not\(\[data-sk-rapps\]\)\) \.sk-menu \{ display: grid; \}/.test(css));
  check('only menu: true turns it on', /toggleAttribute\("data-sk-menu", \(config \|\| \{\}\)\.menu === true\)/.test(core));
}

{ /* v1.143.0: the next Skylight, on its own preview dashboard */
  const NX = defined['purdy-next-card'], SKY = defined['purdy-sky-card'], PAD = defined['purdy-pad-card'];
  const rd = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  const p1 = rd('88p-sky-next.js'), p2 = rd('88q-next-styles.js'), p3 = rd('88r-next-pages.js');
  check('purdy-next-card is defined and is Skylight underneath', !!NX && NX.prototype instanceof SKY);
  check('the live card and the iPad get none of it', !SKY.prototype._nxStrip && !PAD.prototype._nxStrip && SKY.prototype._skClimate !== NX.prototype._skClimate);
  const c = new NX();
  c._hass = { states: {}, user: { is_admin: true } }; c._config = {};
  c._skHas = () => false;
  check('nothing wrong draws no strip at all', c._nxStrip([]) === '');
  const need = (k) => ({ kind: 'fault', bad: k === 0, icon: 'mdi:x', word: 'W' + k, title: 'T' + k });
  const s4 = c._nxStrip([0, 1, 2, 3].map(need)), s6 = c._nxStrip([0, 1, 2, 3, 4, 5].map(need));
  check('the strip opens the Needs you sheet and names every one', /data-sheet="needs"/.test(s4) && [0, 1, 2, 3].every((k) => s4.includes('<b>W' + k + '</b>')));
  check('red is only for the bad one', (s4.match(/nx-si bad/g) || []).length === 1);
  check('six needs fold to three and a count of the rest', (s6.match(/class="nx-si/g) || []).length === 4 && s6.includes('+3'));
  const zero = c._nxTank({ v: 0, label: 'Clean', col: 'red' }), none = c._nxTank({ v: null, label: 'Clean', col: 'red' });
  check('an empty tank and an unread tank never look the same', zero !== none && />0</.test(zero) && !/>0</.test(none) && /—/.test(none));
  check('no zero is invented for a missing reading', !/\?\? 0\)/.test(p1 + p3));
  check('five glyphs, no gas beside the garage card', !/_nxGlyph\(\{[^}]*Gas/.test(p1));
  check('with nothing to raise, the desk still has a door to the log', /const bell = strip \? "" : [\s\S]{0,140}data-sheet="notifications"/.test(p1));
  { /* v1.146.0: the weather app */
    const WX = defined['purdy-weather-card'];
    check('weather: the card is registered', !!WX);
    const wsrc = rd('89v-snow-odds.js') + rd('89w-weather-data.js'), W = new Function(wsrc + ';return { snRead, snIn, snPct, snOdds, snStake, snLikely, snGrid, snNws, snWho, wxModel, wxRain, wxAnchor, wxWord, wxBand, wxSpan, wxWhen, WX_UV, wxKind, wxWear, wxMean, wxNum, WX_MODELS };')();
    const T0 = 1800000000 - (1800000000 % 86400), hrs = Array.from({ length: 48 }, (_, i) => T0 + i * 3600);
    const mk = (f) => hrs.map(f), wave = (i) => 40 + 10 * Math.sin(i / 24 * 2 * Math.PI);
    const A = { utc_offset_seconds: 0, current: { temperature_2m: 41, weather_code: 3, is_day: 1 },
      hourly: { time: hrs, temperature_2m: mk((_, i) => wave(i)), precipitation_probability: mk((_, i) => (i >= 30 && i < 33 ? 80 : 0)), weather_code: mk(() => 3) },
      daily: { time: [T0, T0 + 86400], weather_code: [61, 61], sunrise: [], sunset: [] } };
    const B = { hourly: { time: hrs } };
    W.WX_MODELS.forEach((m, j) => { B.hourly[`temperature_2m_${m}`] = mk((_, i) => wave(i) + j); B.hourly[`precipitation_${m}`] = mk((_, i) => (i >= 30 && i < 33 ? 0.1 : 0)); });
    const now = T0 * 1000 + 36e5, M = W.wxModel(A, B, null, now), L = W.WX_MODELS.length;
    check('weather: the number is the average of the models', Math.abs(M.H[0].T - (wave(0) + (L - 1) / 2)) < 0.01);
    check('weather: it counts only the sources that answered', M.sources === L && W.wxModel(A, null, null, now).sources < L);
    const b2 = JSON.parse(JSON.stringify(B)); b2.hourly[`temperature_2m_${W.WX_MODELS[0]}`] = mk(() => null);
    check('weather: a model with no answer is left out, not averaged in as nought', Math.abs(W.wxModel(A, b2, null, now).H[0].T - (wave(0) + L / 2)) < 0.01);
    check('weather: a day with no rain does not wear a rain icon', M.days[0].kind === 'cloud' && M.days[1].kind === 'rain');
    const r = W.wxRain(M, now);
    check('weather: the next rain has its start and its total', r && r.from === T0 + 30 * 3600 && Math.abs(r.tot - 0.3) < 0.01 && !r.snowy && !r.on);
    check('weather: dry is null, not nought', W.wxRain(W.wxModel(A, { hourly: { time: hrs } }, null, now), now) === null);
    { /* v1.152.0 */
      const nw = T0 * 1000 + 10 * 36e5 + 6e5, m0 = W.wxModel(A, B, null, nw), snap = JSON.stringify(m0), T = m0.days[0].hi + 9, a = W.wxAnchor(m0, T, nw), at = (m, i) => m.H.find((x) => x.t === T0 + i * 3600);
      check('weather: the big number never stands above the day it is in', m0.days[0].hi < T && a.days[0].hi === T && a.now.T === T && Math.abs(at(a, 10).T - T) < 1e-9);
      check('weather: and never below it', W.wxAnchor(m0, -5, nw).days[0].lo === -5);
      check('weather: the lean fades out over six hours and leaves tomorrow alone', Math.abs(at(a, 13).T - at(m0, 13).T - (T - at(m0, 10).T) / 2) < 1e-9 && at(a, 16) === at(m0, 16) && a.days[1] === m0.days[1] && at(a, 9) === at(m0, 9));
      check('weather: the chart and the day read the same hours', a.days[0].hs.every((x) => a.H.includes(x)));
      check('weather: leaning returns a copy, and no reading changes nothing', JSON.stringify(m0) === snap && W.wxAnchor(m0, null, nw) === m0 && W.wxAnchor(null, 50, nw) === null);
      const A2 = JSON.parse(JSON.stringify(A)); A2.hourly.is_day = mk((_, i) => (i % 24 >= 7 && i % 24 < 18 ? 1 : 0)); A2.hourly.weather_code = mk((_, i) => (i < 10 ? 3 : i < 18 ? 0 : 3));
      check('weather: today wears the sky it has left, not the morning it had', W.wxModel(A2, B, null, nw).days[0].kind === 'clear' && W.wxModel(A2, B, null, T0 * 1000 + 20 * 36e5).days[0].kind === 'cloud');
      check('weather: clear is Sunny by day and Clear by night', W.wxWord('clear', true) === 'Sunny' && W.wxWord('clear', false) === 'Clear' && W.wxWord('partly', true) === 'Partly cloudy' && W.wxWord(null, true) === '');
      check('weather: the UV word goes by the number printed', W.wxBand(W.WX_UV, 2.6)[1] === 'Medium' && W.wxBand(W.WX_UV, 2.4)[1] === 'Low' && W.wxBand(W.WX_UV, 10.6)[1] === 'Extreme');
      check('weather: the lake span is spelled out', W.wxSpan(48) === '2 days' && W.wxSpan(12) === '12 hours' && W.wxSpan(1) === '1 hour');
      const ysrc = rd('89y-weather-card.js'), psrc = rd('88p-sky-next.js');
      check('weather: a gauge that did not answer is a dash and is asked again sooner', /else if \(ga\) T\("rain", "rain", bars, "—"/.test(ysrc) && /S\.err \? 3e5 : 36e5/.test(ysrc) && /if \(!r\.ok\) throw/.test(ysrc) && !/mesonet\.agron/.test(ysrc));
      check('weather: on a phone the week comes before the tiles', ysrc.includes('`${this._rows(F, 7)}${this._tiles(F)}`'));
      check('next: Home reads the Weather app forecast, and leans it the same way', /_load: W\._load, _fetch: W\._fetch/.test(rd('88-sky-core.js')) && /wxAnchor\(S\.m, pcNum\(this\._hass, this\._config\.weather_temp\)/.test(rd('88-sky-core.js')) && /const nx = m \? this\._nxNextRain\(m\)/.test(psrc));
    }
    { /* v1.153.0 */
      const ysrc = rd('89y-weather-card.js'), psrc = rd('88p-sky-next.js'), zsrc = rd('89z-weather-radar.js'), csrc = rd('89yb-weather-styles.js');
      const X = new Function(rd('89v-snow-odds.js') + rd('89w-weather-data.js') + rd('89x-weather-draw.js') + ';return { wxOdds, wxPlot };')();
      const pops = [3, 20, null, 48, 10, 0, 30], dm = { ...M, days: pops.map((pop, i) => ({ t: T0 + i * 86400, end: T0 + (i + 1) * 86400, pop })) }, od = X.wxOdds(dm, { h: 150 });
      check('weather: a dry stretch draws a bar a day and one number, on the likeliest', (od.match(/<i class/g) || []).length === 6 && (od.match(/<b>/g) || []).length === 1 && od.includes('<b>48%</b>'));
      check('weather: a day with no chance reading is a dash, not an empty bar', (od.match(/<span>–<\/span>/g) || []).length === 1 && /no reading/.test(od) && /0%/.test(od));
      check('weather: no readings at all draws no bars', X.wxOdds({ ...dm, days: dm.days.map((d) => ({ ...d, pop: null })) }, {}) === '');
      const dry = { ...dm, H: Array.from({ length: 24 }, (_, i) => ({ t: T0 + i * 3600, T: 40, R: 0, pop: 5 })) }, pl = (o) => X.wxPlot(dry, T0, T0 + 23 * 3600, 'rain', { h: 150, every: 6, ...o });
      check('weather: the bars stand in only where they are asked for, so a day page still says Dry', pl({ dry: true }).includes('class="pld"') && pl({}).includes('Dry') && !pl({}).includes('pld'));
      check('weather: Now and Lake ask, and a day page does not', (ysrc.match(/dry: true \}/g) || []).length === 2 && !/_hours\(F, d\.t, d\.end, \{[^}]*dry/.test(ysrc));
      const ti = ysrc.slice(ysrc.indexOf('  _tiles(F) {'));
      check('weather: what opens nothing is drawn flat, and sits last', /\$\{k \? "card" : "flat"\} tl/.test(ti) && ti.indexOf('T("dl", "", dial(q') > ti.indexOf('"hum"') && ti.indexOf('T("dl", "", dial(q') < ti.indexOf('const d0 = m.days[0], d1'));
      check('weather: places are listed until something is typed, and picking one closes the sheet', /R \? "" : this\._places\(\)\.map\(row\)/.test(ysrc) && /this\._at = el\.dataset\.at;[^\n]*this\._find = false; this\._found = null/.test(ysrc));
      { /* v1.154.0 */
        const hd = ysrc.slice(ysrc.indexOf('  _head(F) {'), ysrc.indexOf('  _pWait(F) {')), sb = ysrc.slice(ysrc.indexOf('  _sheet(F) {'), ysrc.indexOf('  _keep() {'));
        const mk2 = (b, args, env) => new Function(...Object.keys(env), `return function (${args}) {${b.slice(b.indexOf('{') + 1, b.lastIndexOf('}', b.lastIndexOf('\n  }') + 3))}}`)(...Object.values(env));
        const env = { psEsc: (x) => String(x), wxIco: (x) => `[${x}]`, wxGlyph: (x) => `<svg g="${x}"/>`, pcNum: (h, e) => (h && h[e] != null ? h[e] : null) };
        const L = [{ key: 'home', name: 'Home' }, { key: 'p0', name: 'Lake' }, { key: 's1,2', name: 'Town', lat: 1, lon: 2, saved: true }];
        const ctx = (o) => ({ _tab: 'now', _find: true, _warnUp: false, _found: null, _hass: {}, _config: { own: { temp: 't' } }, _saved: [{ lat: 1, lon: 2 }], _warns: () => [], _places: () => L, _load: (p) => (p.key === 'p0' ? { m: { now: { T: 0.2, kind: 'rain', day: true } } } : { m: null }), ...o });
        const head = mk2(hd, 'F', env), sheet = mk2(sb, 'F', env), h1 = head.call(ctx(), { p: L[1] }), s1 = sheet.call(ctx({ _hass: { t: 61.6 } }), { p: L[1] }), s2 = sheet.call(ctx(), { p: L[1] });
        check('weather: the place is one big button that opens Places, with no strip to scroll', /data-do="find"[^>]*aria-haspopup="dialog"/.test(h1) && h1.includes('<span>Lake</span>') && h1.split('<button').length === 2 && !/\.plc|class="plc"/.test(ysrc + csrc));
        check('weather: the Places sheet carries every place with its temperature', s1.split('data-at=').length === 4 && s1.includes('<b>Home</b><em>62°</em>') && s1.includes('<b>Lake</b><em>0°</em>') && s1.includes('g="rain"'));
        check('weather: a place with no reading shows a dash, never nought', s1.includes('<b>Town</b><em>—</em>') && s2.includes('<b>Home</b><em>—</em>'));
        check('weather: the place on screen is marked, and only a saved one can be removed', s1.split('aria-current').length === 2 && /aria-current="true"><button[^>]*data-at="p0"/.test(s1) && s1.split('data-drop=').length === 2 && s1.includes('data-drop="0" aria-label="Remove Town"'));
        check('weather: the place rows, the name and the chart do not share a class', /class="pr plr"/.test(s1) && !/^  \.pl \{[^\n]*border-bottom: 0/m.test(csrc) && ['one', 'nm', 'plr'].every((k) => (ysrc.match(new RegExp(`class="(?:[^"$]* )?${k}[ "]`, 'g')) || []).length === 1));
        check('weather: opening Places leaves the keyboard down', !/k === "find"[^\n]*focus/.test(ysrc));
      }
      check('weather: the dock steps aside for a sheet on a phone, and comes back', /style\.display = sheet && !desk && !tab \? "none" : ""/.test(ysrc));
      check('weather: the radar scale says what its colours mean', /class="lgt"><span>Light<\/span><span>Moderate<\/span><span>Heavy<\/span>/.test(zsrc) && /\.lgt/.test(csrc));
      const cond = new Function(rd('88-sky-core.js').match(/const NX_COND = \{[^}]*\};/)[0] + 'return NX_COND;')(), icons = new Function(rd('05-shared.js').match(/const PC_WX_ICON = \{[\s\S]*?\};/)[0] + 'return PC_WX_ICON;')();
      check('next: every kind of weather has an icon in the week', ['clear', 'partly', 'cloud', 'fog', 'drizzle', 'rain', 'snow', 'flurries', 'storm'].every((k) => icons[cond[k]]));
      const np = Object.create(globalThis.customElements.get('purdy-next-card').prototype);
      np._wxFc = [{ ts: 1, lo: 26, hi: 46 }]; np._nxWx = () => ({ days: [{ t: T0, lo: 32, hi: 45, pop: 10, kind: 'cloud' }] });
      check('next: the week reads the Weather app, and the old forecast only without it', () => { const a = np._nxDays(7)[0]; np._nxWx = () => null; const b = np._nxDays(7)[0]; return a.hi === 45 && a.lo === 32 && a.today && a.condition === 'cloudy' && b.hi === 46; });
      check('next: the live dot never covers the high or the low', () => { const q = Object.create(Object.getPrototypeOf(np)); q._config = {}; q._weatherSection = () => ({}); q._skTodayRange = () => null; q._nxDays = () => [{ ts: 1, today: true, lo: 20, hi: 50 }, { ts: 2, lo: 20, hi: 50 }]; q._wxDow = () => 'Sat'; const px = (live, tag) => { q._wxLive = () => live; return [...q._skHeroWeek().matchAll(new RegExp('<' + tag + ' style="bottom:(-?[0-9]+)px', 'g'))].map((x) => +x[1]); }; const H = px(50, 'b'), L = px(20, 'em'), mid = px(35, 'b'); return H[0] === H[1] + 9 && L[0] === L[1] - 9 && mid[0] === mid[1]; });
      check('next: both week lists use it', (psrc.match(/this\._nxDays\(/g) || []).length === 2);
    }
    check('weather: a day more than six days off is named by its date', W.wxWhen(T0 + 5 * 3600, T0, 0) === '5a' && /^[A-Z][a-z]{2} 8p$/.test(W.wxWhen(T0 + 6 * 86400 + 20 * 3600, T0, 0)) && /^[A-Z][a-z]{2} \d+$/.test(W.wxWhen(T0 + 7 * 86400 + 20 * 3600, T0, 0)));
    check('next: no method is written twice in one class, where the later one silently wins', (() => {
      const names = (rd('88p-sky-next.js').match(/^  _\w+(?=\([^)]*\) \{$)/gm) || []), two = names.filter((n, i) => names.indexOf(n) !== i);
      if (two.length) console.log('    twice: ' + two.join(' '));
      return names.length > 20 && !two.length;
    })());
    check('weather: no answer at all is no forecast', W.wxModel(null, B, null, now) === null && W.wxNum(null) === null && W.wxMean([]) === null);
    { /* v1.147.0: snow odds */
      const E = (fam) => { const h = { time: hrs }; Object.entries(fam).forEach(([f, L]) => L.forEach((v, n) => { h[n ? `snowfall_member${String(n).padStart(2, '0')}_${f}` : `snowfall_${f}`] = mk((_, i) => (v == null ? null : i >= 30 && i < 34 ? v / 4 : 0)); })); return { utc_offset_seconds: 0, hourly: h }; };
      const s = W.snRead(E({ a: [2, 2, 2, 2, 2, 2, 2, 2], b: [0, 0] }), now);
      check('snow: each centre counts the same, however many runs it has', s && Math.abs(s.storm.one - 0.5) < 1e-9 && s.runs === 10);
      check('snow: the storm has its start, its end and its range', s.storm.from === T0 + 30 * 3600 && s.storm.to === T0 + 34 * 3600 && W.snIn(s.storm) === '0–2″');
      const q = W.snRead(E({ a: [2, 0, 0, 0, 0], b: [0, 0] }), now);
      check('snow: an unlikely inch says nothing at all', q && q.storm === null && q.days.length === 0);
      check('snow: no answer is null, never no snow', W.snRead(null, now) === null && W.snRead({ hourly: { time: hrs } }, now) === null && W.snRead(E({ a: [null, null] }), now) === null);
      const e2 = E({ a: [2, 2, 2, 2], b: [2, 0] }), e3 = JSON.parse(JSON.stringify(e2));
      Object.keys(e3.hourly).filter((k) => k !== 'time').forEach((k) => { e3.hourly[k] = hrs.map((_, i) => (i >= 21 && i < 27 ? e2.hourly[k][30] / 1.7 : 0)); });
      const m3 = W.snRead(e3, now);
      check('snow: a storm split by midnight still has a day', m3.storm && m3.days.length >= 1);
      const M2 = W.wxModel(A, B, null, now, s);
      check('snow: the day with the snow says so, and wears it', M2.days[1].sn && M2.days[1].kind === 'snow' && !M2.days[0].sn && M.days[1].sn === null);
      check('snow: big storms rescale the stake', W.snRead(E({ a: [20, 22], b: [18, 24] }), now).storm.step === 4);
      const F = { m: M2, now }, wx = new WX();
      check('snow: the stake is drawn only for a storm', /class="stk"/.test(wx._snow(F)) && wx._snow({ m: M, now }) === '');
      check('snow: the Now page draws it on phone and desk', (rd('89y-weather-card.js').match(/this\._snow\(F\)/g) || []).length === 2);
      /* v1.148.0: an inch under 50% is mentioned, never measured. */
      const g3 = W.snRead(E({ ecmwf_ifs025_ensemble: [2, 2, 2, 0], ncep_gefs_seamless: [2, 0, 0, 0], icon_seamless_eps: [0, 0, 0, 0], gem_global_ensemble: [0, 0, 0, 0] }), now), M3 = W.wxModel(A, B, null, now, g3), F3 = { m: M3, now };
      check('snow: a one in four day is flurries', g3.storm && Math.abs(g3.storm.one - 0.25) < 1e-9 && !W.snLikely(g3.storm) && M3.days[1].kind === 'flurries');
      const X3 = new Function(wsrc + rd('89x-weather-draw.js') + ';return wxDots;')(), by3 = { a: { snow: 0 }, b: { snow: 3 }, c: { snow: 0 } };
      check('snow: a day that is not likely still opens, and gives the mean', /<b>1\.0″<\/b>/.test(X3({ ...M3.days[1], by: by3, snow: null }, 'snow')) && /<b>0\.6″<\/b>/.test(X3({ ...M3.days[1], by: by3, snow: 0.6 }, 'snow')));
      check('snow: each centre keeps its own share, in its own name', JSON.stringify(g3.storm.fam) === JSON.stringify([['European', 0.75], ['American', 0.25], ['German', 0], ['Canadian', 0]]));
      check('snow: under 50% the card says the chance, not the inches', /class="sv">25%</.test(wx._snow(F3)) && !/class="sv">[^<]*″/.test(wx._snow(F3)) && /class="sv">0–2″/.test(wx._snow(F)));
      check('snow: a centre that says none is drawn at nought, one that is silent is not drawn', /German<\/span><i><s style="width:0%/.test(W.snWho(g3.storm, null)) && !/German/.test(W.snWho(s.storm, null)));
      const late = W.snRead((() => { const x = E({ a: [2, 0, 0], b: [0, 0, 0, 2] }); Object.keys(x.hourly).filter((k) => k !== 'time').forEach((k, j) => { for (let i = 42; i < 46; i += 1) x.hourly[k][i] = 1; }); return x; })(), now);
      check('snow: a likely storm outranks an earlier maybe', late.storm.from === T0 + 42 * 3600 && W.snLikely(late.storm));
      const iso = (t) => new Date(t * 1000).toISOString().replace('.000Z', '+00:00'), G = W.snGrid({ properties: { snowfallAmount: { values: [{ validTime: `${iso(T0)}/PT6H`, value: 25.4 }, { validTime: `${iso(T0 + 21600)}/P1D`, value: 0 }] } } });
      check('snow: the Weather Service in inches, by the hours asked for', Math.abs(W.snNws(G, T0, T0 + 6 * 3600) - 1) < 1e-9 && Math.abs(W.snNws(G, T0, T0 + 3 * 3600) - 0.5) < 1e-9 && W.snNws(G, T0 + 6 * 3600, T0 + 20 * 3600) === 0);
      check('snow: the Weather Service silent is null, never nought', W.snGrid(null) === null && W.snNws(null, 0, 9) === null && W.snNws(G, T0 + 80 * 3600, T0 + 90 * 3600) === null && !/Weather Service/.test(W.snWho(g3.storm, null)) && />0″</.test(W.snWho(g3.storm, 0)));
      check('snow: Home gives inches only when they are likely', /if \(!snLikely\(s\)/.test(rd('88p-sky-next.js')) && !/\$\{ds \? snIn/.test(rd('88p-sky-next.js')));
      check('snow: the history rail never carries it', /const sn = rowsIn \? null : this\._nxSnow\(\)/.test(rd('88p-sky-next.js')));
    }
    const files = ['89v-snow-odds.js', '89w-weather-data.js', '89x-weather-draw.js', '89y-weather-card.js', '89yb-weather-styles.js', '89z-weather-radar.js'].map(rd).join('\n');
    check('weather: no home, address or coordinates in the public source', !/192\.168|-7\d\.\d{2}|3[78]\.\d{2,}/.test(files));
    check('weather: an ended warning is not drawn', new WX()._warns({ now: 1000, S: { raw: { alerts: [{ ends: new Date(500).toISOString() }, { ends: new Date(5000).toISOString() }] } } }).length === 1);
    check('weather: a refused forecast is asked for again', /const A = sure\(/.test(files) && /const B = sure\(/.test(files) && /S\.re = setTimeout/.test(files));
    check('weather: no zero is invented', !/\?\? 0\)/.test(files));
    const wc = new WX(); let threw = false; try { wc.setConfig({}); } catch (e) { threw = true; }
    check('weather: an empty config still draws', !threw);
  }
  { /* v1.146.0: Home says what is happening now, and keeps everything it had */
    const p4 = rd('88s-next-home.js');
    const h = new NX(); h._hass = { states: {} }; h._config = {}; h._skHas = () => false;
    h._skTonieCfg = () => null; h._skSitData = () => null; h._nxWash = () => null;
    check('now: nothing on draws nothing at all', h._nxNow() === '');
    h._nxWash = () => ({ gone: 10, len: 40, left: 30, frac: .25 });
    check('now: a wash gives its time left and its door', /≈30/.test(h._nxNow()) && /data-skto="sk-c-washer"/.test(h._nxNow()) && /--n:1/.test(h._nxNow()));
    h._skSitData = () => ({ on: true, live: null, since: null });
    check('now: a sitter with no visit yet is not nought minutes ago', /no visit yet/.test(h._nxNow()) && !/>0</.test(h._nxNow()));
    h._skSitData = () => ({ on: true, live: null, since: 1440 * 4 });
    check('now: a long gap is in days', /<b>4<\/b><small>days ago/.test(h._nxNow()));
    check('now: two things share the row', /--n:2/.test(h._nxNow()));
    check('home keeps the climate dial, schedule and hold', /_holdHtml/.test(p4) && /sk-hstrip/.test(p4) && /nx-rooms/.test(p4));
    check('the television bar and the bindings are CALLED', /this\._nxTvBar\(/.test(p4) && /this\._nxHomeBind\(\)/.test(p1) && /this\._nxLakeMark\(\)/.test(p1));
    h._skApps = () => []; check('weather: with no app the temperature opens the sheet', h._nxWxDoor() === 'data-sheet="wx"');
    h._skApps = () => [{ name: 'W', path: '/w', art: 'weather' }]; check('weather: with one it opens the app, on the right page', h._nxWxDoor('days') === 'data-sknav="/w#tab=days"');
    check('no zero is invented on the new Home', !/\?\? 0\)/.test(p4));
    check('the live card has none of the new Home', !SKY.prototype._nxNow && !PAD.prototype._nxTvBar);
  }
  { /* v1.144.0: out to an app and back to the same spot */
    check('on the family dashboard itself pad_home survives; a borrowed copy drops it', (() => {
      const own = new NX()._nxMerge({ type: 'custom:purdy-next-card', pad_home: '/x' });
      const q = new NX(); q._nxSrc = { type: 'custom:purdy-next-card', pad_home: '/x', weather: 'w.a' };
      const lent = q._nxMerge({ type: 'custom:purdy-next-card', from: 'd' });
      return own.pad_home === '/x' && !('pad_home' in lent) && !('from' in lent) && lent.weather === 'w.a'
        && !!q._nxFind({ views: [{ cards: [{ type: 'custom:purdy-next-card' }] }] });
    })());
    const d = new NX(); d._skTab = 'baby'; d._nxY = 640.4;
    check('home: the spot names the tab and the scroll', d._nxSpot() === '#baby~~640');
    d._skTab = 'house'; d._skHg = 'clean'; d._nxY = 0;
    check('home: a House page comes back as that page', d._nxSpot() === '#house~clean~0');
    d._skTab = 'home'; check('home: the top of Home needs no spot', d._nxSpot() === '');
    d._mode = 'systems'; check('home: the server pages are nas', /^#nas~/.test(d._nxSpot()));
    check('home: the live card records its path only', /_skHomePath = this\._skLastPath = location\.pathname;\n    this\._skMarkHome\(\);/.test(rd('88-sky-core.js')) && !SKY.prototype._nxSpot);
    check('home: the spot is written on the way out, before the base lets go', /disconnectedCallback\(\) \{\n    if \(!this\._nxWaiting\) this\._skMarkHome\(this\._nxSpot\(\)\);\n    super\.disconnectedCallback\(\);/.test(p1));
    const src = fs.readFileSync(new URL('../house/house-nav.js', import.meta.url), 'utf8');
    const home = (raw) => {
      const W = { localStorage: { getItem: (k) => (k === 'purdy-house-home' ? raw : null) } };
      new Function('window', 'document', src)(W, { createElement: () => ({}) });
      return W.PurdyHouseDrawer.home();
    };
    const at = Date.now();
    check('home: the drawer returns the recorded page', home(JSON.stringify({ path: '/skylight-next/home#house~clean~640', at })) === '/skylight-next/home#house~clean~640');
    check('home: an old spot keeps the dashboard and drops the place', home(JSON.stringify({ path: '/skylight-next/home#baby~~90', at: at - 9e6 })) === '/skylight-next/home');
    check('home: nothing recorded, or nonsense, opens Skylight', [null, '{', '{}', JSON.stringify({ path: '//evil.example/x', at }), JSON.stringify({ path: 'https://x', at })].every((r) => home(r) === '/skylight-phone'));
  }
  check('type and sizes come from the scale', !/font-size:\s*(?!var\(|clamp\(|16px|inherit)[0-9.]+(px|em|rem)/.test(p2));
  const cols = [['L', 'P'], ['V'], ['N', 'I', 'S', 'T']];
  const got = c._skCols(cols, 'sk-housecols');
  check('House keeps every card when it deals three columns', ['L', 'P', 'V', 'N', 'I', 'S', 'T'].every((k) => got.includes(k)));
}

{ /* v1.138.0: the kitchen iPad */
  const PAD = defined['purdy-pad-card'];
  const SKY = defined['purdy-sky-card'];
  const src = fs.readFileSync(new URL('../src/88k-sky-pad.js', import.meta.url), 'utf8');
  check('purdy-pad-card defined and registered', !!PAD && window.customCards.some((c) => c.type === 'purdy-pad-card'));
  check('the pad IS Skylight — every sheet, tab and app inherited', PAD && PAD.prototype instanceof SKY);
  const p = new PAD();
  const at = (h, m) => new Date(2026, 11, 11, h, m || 0);
  p._hass = { states: { 'input_boolean.nanny_here': { state: 'off', attributes: {} } } };
  p._config = { pad: {} };
  check('faces follow the clock', p._pdFace(at(4, 59)) === 'night' && p._pdFace(at(5)) === 'morning' && p._pdFace(at(9)) === 'day'
    && p._pdFace(at(16, 30)) === 'dinner' && p._pdFace(at(19, 30)) === 'bed' && p._pdFace(at(22)) === 'night');
  p._hass.states['input_boolean.nanny_here'].state = 'on';
  check('the nanny switch wins over the clock, at any hour', p._pdFace(at(10)) === 'nanny' && p._pdFace(at(23)) === 'nanny');
  check('NO Baby on the nanny face — not a card, not a dock tab, not the greeting', !p._pdSlots('nanny').includes('baby')
    && /if \(face === "nanny"\) \{[\s\S]{0,400}data-sheet="lights"/.test(src) && /const who = nanny \? "" : this\._who\(\)/.test(src));
  check('nanny and night are black until a tap', (() => { p._pdWake = 0; p._sheet = null; const n = p._pdState(at(10)); p._hass.states['input_boolean.nanny_here'].state = 'off'; const g = p._pdState(at(23)); return n.black && n.face === 'nanny' && g.black && g.face === 'night'; })());
  check('a tap wakes the night to the bed face, and it goes black again', (() => { p._pdWake = Date.now() + 5000; const a = p._pdState(at(23)); p._pdWake = Date.now() - 1; const b = p._pdState(at(23)); return !a.black && a.face === 'bed' && b.black; })());
  check('an open sheet is never blacked out under the hand using it', (() => { p._pdWake = 0; p._sheet = 'lights'; const s = p._pdState(at(23)); p._sheet = null; return !s.black; })());
  check('every daytime face has three cards and none repeats', ['morning', 'day', 'dinner', 'bed', 'nanny'].every((f) => { const s = p._pdSlots(f); return s.length === 3 && new Set(s).size === 3; }));
  check('the iPad finds Skylight whichever card draws it', ['custom:purdy-sky-card', 'custom:purdy-next-card'].every((t) => { const q = new PAD(); const hit = q._pdFind({ views: [{ cards: [{ type: 'custom:other' }, { type: t, weather: 'w.a' }] }] }); return !!hit && hit.weather === 'w.a'; }) && new PAD()._pdFind({ views: [{ cards: [{ type: 'custom:other' }] }] }) === null);
  check('from: is merged UNDER the pad\'s own keys and never kept', (() => { const q = new PAD(); q._pdSrc = { type: 'custom:purdy-sky-card', weather: 'w.a', pad_home: '/x', pad: { lights: ['a'] } }; const m = q._pdMerge({ type: 'custom:purdy-pad-card', from: 'd', pad: { nanny: 'b' } }); return m.type === 'custom:purdy-pad-card' && m.weather === 'w.a' && !('from' in m) && !('pad_home' in m) && m.pad.nanny === 'b' && m.pad.lights[0] === 'a'; })());
  check('the lights card toggles each room and the sheet is one tap away', /data-pdlt=/.test(src) && /_each\("\[data-pdlt\]"/.test(src) && /data-sheet="lights" aria-label="All lights"/.test(src));
  check('the pad does not redirect itself', /_skPadHome\(\) \{\}/.test(src));
  const core = fs.readFileSync(new URL('../src/88-sky-core.js', import.meta.url), 'utf8');
  check('Skylight sends only the Home Assistant app on an iPad to pad_home, once, replacing history', /_skPadHome\(\) \{[\s\S]{0,900}maxTouchPoints > 1[\s\S]{0,400}Home \?Assistant[\s\S]{0,300}location\.hash[\s\S]{0,200}history\.replaceState/.test(core) && /this\._skPadHome\(\);/.test(core));
  check('the cards keep their height and the SKY gives way, so nothing runs under the dock', /#sk-home \{ flex: none;/.test(src) && /\.sk-hero \{[^}]*flex: 1 1 0;/.test(src) && /\.pd-grid \{ flex: none; height: auto;[^}]*grid-auto-rows: auto;/.test(src) && /\.sk \{[^}]*position: fixed; inset: 0;/.test(src));
  check('the space under the cards includes the home-indicator inset the dock rides on', /\.pd-grid \{[^}]*padding: 0 48px calc\(136px \+ env\(safe-area-inset-bottom, 0px\)\)/.test(src) && /\.pd-dock \{[^}]*bottom: calc\(22px \+ env\(safe-area-inset-bottom, 0px\)\)/.test(src));
  /* v1.139.0: the pad's own tabs */
  const q = new PAD();
  q._config = { pad: { hide_apps: ['Bell to Bell'] }, apps: [{ name: 'Climate', path: '/c' }, { name: 'Bell to Bell', path: '/b' }, { name: 'Garage', path: '/g' }] };
  q._hass = { states: {}, user: { is_admin: true } };
  q._skTabs = () => [{ key: 'home' }, { key: 'baby', icon: 'x' }, { key: 'media', name: 'Media', icon: 'y' }];
  q._skSec = () => null;
  const dk = q._pdDock('day', 'media');
  check('hide_apps takes an app off at the SOURCE: dock, handler and house drawer read one list', !/Bell to Bell/.test(dk) && /data-skapp="0"/.test(dk) && /data-skapp="1"/.test(dk) && !/data-skapp="2"/.test(dk) && q._skApps().map((x) => x.name).join() === 'Climate,Garage');
  check('apps come home after pad.app_idle_min untouched, counting touches inside an app frame, one watcher per window, tablets only', /window\.__purdyPadWatch\) return/.test(src) && /maxTouchPoints > 1\) \|\| !\/iPad\|Macintosh\|Android\//.test(src) && !/window\.frames\[/.test(src) && /pdFrameDocs\(document, \[\]\)/.test(src) && /: 10\) \* 60000/.test(src) && /history\.pushState\(null, "", W\.home\)/.test(src));
  { /* v1.145.2: run it. The app's frame sits in a shadow root, as Home Assistant draws it. */
    const run = (tap, busy, reload) => {
      const G = globalThis, keep = ['window', 'document', 'location', 'navigator', 'history', 'setInterval'].map((k) => [k, Object.getOwnPropertyDescriptor(G, k)]);
      const now = Date.now; let t = 1e12, tick = null, home = -1, min = 0;
      const set = (k, v) => Object.defineProperty(G, k, { value: v, configurable: true, writable: true });
      const mk = () => { const L = new Set(); return { L, documentElement: { dataset: busy ? { busy: 'timer' } : {} }, querySelectorAll: () => [], addEventListener: (e, f) => L.add(f) }; };
      const fr = { localName: 'iframe', contentDocument: mk() };
      const loc = { pathname: '/pad/home' };
      try {
        Date.now = () => t;
        set('window', { frames: [], addEventListener() {}, dispatchEvent() {} });
        set('document', { querySelectorAll: () => [{ localName: 'x-host', shadowRoot: { querySelectorAll: () => [fr] } }] });
        set('location', loc);
        set('navigator', { maxTouchPoints: 5, userAgent: 'iPad' });
        set('history', { pushState: () => { home = min; } });
        set('setInterval', (f) => { tick = f; return 1; });
        const w = new PAD(); w._config = { pad: {} }; w._pdAppWatch();
        loc.pathname = '/app';
        for (min = 0.5; min <= 30 && home < 0; min += 0.5) {
          t += 30000; tick();
          if (reload && min === 5) fr.contentDocument = mk();
          else if (tap && min % 1 === 0) fr.contentDocument.L.forEach((f) => f());
        }
      } finally { Date.now = now; keep.forEach(([k, d]) => d ? Object.defineProperty(G, k, d) : delete G[k]); }
      return home;
    };
    check('an app nobody touches comes home at ten minutes', run(false, false) === 10);
    check('touches inside an app in a shadow root keep it open', run(true, false) === -1);
    check('and still do after the app reloads in its frame', run(true, false, true) === -1);
    check('a busy app (a kitchen timer) is never left', run(false, true) === -1);
  }
  check('the dock marks the tab you are on', /pd-db on" type="button" data-sktab="media"/.test(dk) && !/pd-orb on/.test(dk));
  check('the dock is its own slot, patched on EVERY view, and the rail never shows', /this\._patch\("pd-dock"/.test(src) && /dk\.id = "pd-dock"/.test(src) && /:host\(\[data-pd\]\) \.sk-foot \{ display: none !important; \}/.test(src) && !/\$\{this\._pdDock\(S\.face\)\}/.test(src));
  q._weatherSection = () => ({ days: 7 });
  q._wxLive = () => 40;
  q._wxDow = (ts, td) => td ? 'Today' : 'D' + ts;
  q._wxFc = [{ ts: 1, today: true, lo: 30, hi: 50, condition: 'sunny', pop: 10 }, { ts: 2, lo: 35, hi: null, condition: 'rainy', pop: 80 }];
  const wx = q._pdWeek();
  check('the week list: one line a day, a missing high is a dash and NO bar, never a flat one', (wx.match(/class="pd-wr/g) || []).length === 2 && /<b class="pd-whi">—<\/b>/.test(wx) && (wx.match(/pd-wfill/g) || []).length === 1 && /80%/.test(wx) && !/>10%</.test(wx));
  check('the live reading rides today only', (wx.match(/<i style="left:/g) || []).length === 1);
  q._wxFc = [];
  check('no forecast says so, not an empty card', /Reading the forecast/.test(q._pdWeek()));
  {
    const w = Object.create(Object.getPrototypeOf(q));
    w._hass = q._hass; w._config = q._config || {}; w._weatherSection = () => ({ days: 7 }); w._wxLive = () => 40; w._wxDow = (ts, td) => td ? 'Today' : 'D' + ts; w._nowMs = () => Date.now(); w._wxTodayRange = () => ({ lo: 1, hi: 2 });
    w._wxFc = [{ ts: 1, today: true, lo: 11, hi: 22, condition: 'sunny', pop: 90 }];
    w._nxWx = () => ({ days: [{ t: 1, lo: 31, hi: 52, pop: 10, kind: 'cloud' }, { t: 2, lo: null, hi: 47, pop: 70, kind: 'rain' }] });
    const wk = w._pdWeek(), rg = w._skTodayRange(), rail = w._skWeekRail(), chip = w._skWetChip();
    check('the iPad week reads the Weather app, not the old forecast', /52°/.test(wk) && /47°/.test(wk) && !/22°/.test(wk) && !/90%/.test(wk));
    check('and a low the app has not got is a dash', /—/.test(wk));
    check('the iPad header, rain chip and weather sheet agree with the week card', rg.lo === 31 && rg.hi === 52 && /70%/.test(chip) && !/90%/.test(chip) && />52</.test(rail) && !/>22</.test(rail));
    w._nxWx = () => null;
    check('until the app answers, the old forecast stands in', /22°/.test(w._pdWeek()) && /90%/.test(w._skWetChip()));
  }
  check('Media drops the search and levels: only the player card is kept', /split\("<!--sk-player-end-->"\)\[0\]/.test(src) && /<\/div><!--sk-player-end-->/.test(fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8')));
  check('House carries no server page', !/_skNasCard/.test(src));
  check('idle tabs come home off the existing tick; the ONLY timer is the app watcher, which the card cannot tick from', /PAD_IDLE_MS/.test(src) && (src.match(/setInterval|setTimeout/g) || []).length === 1 && /W\.timer = setInterval/.test(src));
}

/* ---- v1.140.0: calendar + reminders on Skylight ------------------------ */
{
  const SKc = defined['purdy-sky-card'];
  const calSrc = fs.readFileSync(new URL('../src/88l-sky-calendar.js', import.meta.url), 'utf8');
  const coreSrc = fs.readFileSync(new URL('../src/88-sky-core.js', import.meta.url), 'utf8');
  const padSrc = fs.readFileSync(new URL('../src/88k-sky-pad.js', import.meta.url), 'utf8');
  const railSrc = fs.readFileSync(new URL('../src/88c-sky-pages.js', import.meta.url), 'utf8');
  const T0 = new Date(2026, 11, 14, 13, 0).getTime();           /* a Monday, 1pm */
  const at = (h, m, d) => { const x = new Date(T0); x.setDate(x.getDate() + (d || 0)); x.setHours(h, m || 0, 0, 0); return x.toISOString(); };
  const EV = {
    'calendar.b': [{ summary: 'Dentist', start: { dateTime: at(14, 30) }, end: { dateTime: at(15, 30) } },
                   { summary: 'Flight to the coast', start: { dateTime: at(9, 2, 2) }, end: { dateTime: at(11, 0, 2) } }],
    'calendar.t': [{ summary: 'Dentist', start: { dateTime: at(14, 30) }, end: { dateTime: at(15, 30) } }],
    'calendar.s1': [{ summary: "Sam's 3rd Birthday Party", start: { dateTime: at(16, 0) }, end: { dateTime: at(19, 0) } },
                    { summary: 'TN flight', start: { dateTime: at(9, 0, 2) }, end: { dateTime: at(11, 0, 2) } },
                    { summary: 'Soccer', start: { dateTime: at(18, 0, 1) }, end: { dateTime: at(19, 0, 1) } }],
    'calendar.s2': [{ summary: "Sam's Bday Party", start: { dateTime: at(16, 2) }, end: { dateTime: at(18, 0) } },
                    { summary: 'Piano', start: { dateTime: at(18, 0, 1) }, end: { dateTime: at(19, 0, 1) } }],
    'calendar.w': [{ summary: 'Board review', start: { dateTime: at(13, 30) }, end: { dateTime: at(14, 0) } }],
  };
  const ITEMS = {
    'todo.b': [{ uid: 'b1', summary: 'Pick up prescription', status: 'needs_action', due: '2026-12-10', description: 'place:zone.cvs arrive · alert:b' },
               { uid: 'b2', summary: 'Old thing', status: 'completed' }],
    'todo.h': [{ uid: 'h1', summary: 'Furnace filter', status: 'needs_action', due: '2026-12-14', description: 'repeat:mo · sent:123' }],
    'todo.bw': [{ uid: 'w1', summary: 'Send the deck', status: 'needs_action' }],
  };
  const mk = (opts) => {
    const o = opts || {};
    const c = new SKc();
    const calls = [];
    c._config = { calendar: {
      people: { b: { name: 'Alex', person: 'person.b' }, t: { name: 'Sam', person: 'person.t' } },
      calendars: [{ entity: 'calendar.b', who: 'b' }, { entity: 'calendar.t', who: 't' }, { entity: 'calendar.s1', who: 'family' },
                  { entity: 'calendar.s2', who: 'family' }, { entity: 'calendar.w', who: 'b', kind: 'work' }],
      lists: [{ entity: 'todo.b', who: 'b' }, { entity: 'todo.h', who: 'house' }, { entity: 'todo.bw', who: 'b', work: true }],
      work_zones: ['zone.work'], workday: 'binary_sensor.wd' } };
    c._hass = {
      user: { id: 'u1' },
      states: { 'person.b': { state: 'Work', attributes: { user_id: 'u1' } }, 'person.t': { state: 'home', attributes: { user_id: 'u2' } },
        'zone.work': { state: '0', attributes: { friendly_name: 'Work' } }, 'zone.cvs': { state: '0', attributes: { friendly_name: 'CVS' } },
        'binary_sensor.wd': { state: 'on', attributes: {} }, 'calendar.b': { state: 'off', attributes: {} } },
      callApi: async (m, path) => { const id = path.split('?')[0].split('/')[1]; if ((o.broken || []).indexOf(id) >= 0) throw new Error('no'); return EV[id] || []; },
      callWS: async (q) => ({ items: (o.items || ITEMS)[q.entity_id] || [] }),
      callService: async (...a) => { calls.push(a); },
    };
    c._testNow = T0;
    c._render = () => {};
    c._calls = calls;
    return c;
  };
  const c = mk();
  const before = { cal: c._skCalTile(), todo: c._skTodoTile() };
  await c._skCalLoad(); await c._skTodoLoad();
  const day = c._skCalDay(T0, 'home');
  const titles = day.map((e) => e.title);
  check('cal: the same party on two shared calendars is ONE event, marked merged', titles.filter((t) => /Sam/.test(t)).length === 1 && day.find((e) => /Sam/.test(e.title)).merged === true);
  check('cal: two people\'s own calendars never merge, even with the same title and time', titles.filter((t) => t === 'Dentist').length === 2);
  check('cal: a flight 2 minutes apart under two names merges; two shared events at one time with no word in common do not', (() => {
    const d2 = c._skCalDay(T0 + 2 * 864e5, 'home'), d1 = c._skCalDay(T0 + 864e5, 'home');
    return d2.length === 1 && d2[0].merged && d1.length === 2; })());
  check('cal: work never shows on Home, and the Work lens shows only work', !titles.includes('Board review') && c._skCalDay(T0, 'work').map((e) => e.title).join() === 'Board review');
  check('cal: before anything loads, both tiles are a dash, never Free or 0', /ps-nodata/.test(before.cal) && !/Free/.test(before.cal) && /ps-nodata/.test(before.todo) && !/<b>0<\/b>/.test(before.todo));
  check('cal: the tile gives the next time and its title', /<b>2:30<\/b><small>pm<\/small>/.test(c._skCalTile()) && /Dentist/.test(c._skCalTile()));
  check('cal: the chip is a countdown, and only inside 3 hours', /in 1h 30m/.test(c._skCalChip()) && (() => { c._testNow = T0 - 5 * 36e5; const x = c._skCalChip(); c._testNow = T0; return x === ''; })());
  check('cal: during an event the chip says what is left', (() => { c._testNow = T0 + 100 * 60e3; const x = c._skCalChip(); c._testNow = T0; return /50m left/.test(x); })());
  check('cal: the reminders tile counts open Home items only (no work, no completed) and colours them by owner', (() => {
    const t = c._skTodoTile(); return /<b>2<\/b><small>to do<\/small>/.test(t) && (t.match(/<i style="--c:/g) || []).length === 2; })());
  const empty = mk({ items: {} });
  await empty._skTodoLoad();
  check('cal: lists that answered empty draw 0 · All clear', /<b>0<\/b><small>to do<\/small>/.test(empty._skTodoTile()) && /All clear/.test(empty._skTodoTile()));
  check('cal: a reminder that slipped rolls forward to Today — nothing turns red or says overdue', (() => {
    c._skCalLensPick = 'home'; const s = c._skCalSheet(); c._skCalLensPick = null; return /Today · at CVS/.test(s) && !/overdue/i.test(s) && !/ps-bad/.test(s); })());
  check('cal: the sheet opens on Work by itself for someone in a work zone on a workday', c._skCalLens() === 'work' && (() => {
    c._hass.states['binary_sensor.wd'].state = 'off'; const l = c._skCalLens(); c._hass.states['binary_sensor.wd'].state = 'on'; return l === 'home'; })());
  const one = mk({ broken: ['calendar.b'] }); await one._skCalLoad();
  const all = mk({ broken: ['calendar.b', 'calendar.t', 'calendar.s1', 'calendar.s2', 'calendar.w'] }); await all._skCalLoad();
  check('cal: one calendar not answering keeps the tile and shows a Reconnect row; all of them turns the tile amber', !/ err"/.test(one._skCalTile()) && /sk-calrecon/.test(one._skCalSheet()) && /sk-caltile err/.test(all._skCalTile()) && /Reconnect calendar/.test(all._skCalTile()));
  check('cal: an unavailable calendar entity counts as broken (Google wants the sign-in)', (() => {
    c._hass.states['calendar.b'].state = 'unavailable'; const b = c._skCalBroken().length; c._hass.states['calendar.b'].state = 'off'; return b === 1; })());
  /* writes */
  await c._skTdDone('todo.h', 'h1');
  const rep = c._calls[c._calls.length - 1];
  check('cal: ticking a monthly reminder moves its due date a month on, keeps it open, and drops the alert stamp', rep[1] === 'update_item' && rep[2].due_date === '2027-01-14' && rep[2].status === undefined && rep[2].description === 'repeat:mo' && rep[3].entity_id === 'todo.h');
  await c._skTdDone('todo.b', 'b1');
  const done = c._calls[c._calls.length - 1];
  check('cal: ticking a one-off completes it, and Undo puts it back', done[2].status === 'completed' && /data-sktdundo/.test(c._skCalToast()) && (await c._skTdUndo(), c._calls[c._calls.length - 1][2].status === 'needs_action'));
  c._skTdOpen('todo.b', 'b1');
  check('cal: editing opens with the tags read back', c._sheet === 'todoedit' && c._skTdD.zone === 'zone.cvs' && c._skTdD.alert === 'b' && c._skTdD.due === '2026-12-10');
  c._skTdD.mode = 'leave'; c._skTdD.rep = 'wk'; c._skTdD.alert = 'first';
  await c._skTdSave();
  const sv = c._calls[c._calls.length - 1];
  check('cal: saving writes the same description the Siri script and the location automation read', sv[1] === 'update_item' && sv[2].description === 'place:zone.cvs leave · alert:first · repeat:wk' && sv[2].rename === 'Pick up prescription' && c._sheet === 'cal');
  c._skTdOpen(null, null);
  check('cal: a new reminder defaults to your own list on the lens you are on', c._skTdD.list === 'todo.bw' && c._skTdD.uid === null);
  c._skTdD.title = 'Expense report'; c._skTdD.due = '2026-12-15'; c._skTdD.list = 'todo.h';
  const was = c._calls.length; await c._skTdSave();
  check('cal: adding sends add_item with the due date', c._calls.length === was + 1 && c._calls[was][1] === 'add_item' && c._calls[was][2].item === 'Expense report' && c._calls[was][2].due_date === '2026-12-15');
  check('cal: the week rail draws dots only on the Home rail, and grows to make room', /const cal = !rowsIn && this\._skCalCfg/.test(railSrc) && /H = cal \? 206 : 196/.test(railSrc) && /this\._skCalDots\(d\.ts\)/.test(railSrc));
  check('cal: every piece is CALLED, not just defined', /this\._skCalBind\(\);/.test(coreSrc) && /this\._skCalChip\(\) \+ this\._skWetChip\(\)/.test(coreSrc) &&
    /T\.cal = cal/.test(coreSrc) && /T\.todo = todo/.test(coreSrc) && /cal: \(\) => this\._skCalPage\(\)/.test(coreSrc) &&
    /this\._sheet === "cal"\) return this\._skCalSheet\(\)/.test(coreSrc) && /this\._sheet === "todoedit"\) return this\._skTodoEditSheet\(\)/.test(coreSrc) &&
    /data-v="cal"/.test(coreSrc) && /key === "today"\) return this\._pdToday\(\)/.test(padSrc) && /SK_CAL_STYLES/.test(coreSrc));
  check('cal: the desk-only tab stays off the phone dock and the pad dock', /if \(t\.desk && !this\._skHas\("desk"\)\) return false;/.test(coreSrc) && /t\.key !== "cal"/.test(padSrc));
  check('cal: lists and calendars are watched, so a Siri reminder repaints', (() => { const w = SKc.prototype._collectWatched.toString(); return /cal\.lists\.concat\(cal\.cals\)/.test(w); })());
  check('cal: form fields are 16px (iOS zooms below that)', (calSrc.match(/font-size: max\(16px/g) || []).length === 2);
  check('cal: never a zero-hiding default', !/\?\? 0\)|\|\| 0\)/.test(calSrc));
}

/* v1.145.1: the drawer inside the house apps reads one attribute, so the card settles a list first. */
{
  const SKh = globalThis.customElements.get('purdy-sky-card');
  const p = Object.create(SKh.prototype);
  const at = (state, attributes, a) => { p._hass = { states: { 'sensor.x': { state, attributes } } }; return p._skHintAttr(a); };
  const two = { hint: 'sensor.x', hint_attr: ['class', 'next'] };
  check('drawer: a hint list is published as the one attribute that has a value', () => at('A', { class: null, next: 'B' }, two) === 'next' && at('A', { class: 'C', next: 'B' }, two) === 'class' && at('A', { class: null, next: null }, two) === 'class');
  check('drawer: a single name and no name pass through', () => at('A', {}, { hint: 'sensor.x', hint_attr: 'short' }) === 'short' && at('A', {}, { hint: 'sensor.x' }) === '');
  check('drawer: the publish line settles the list', () => /hint_attr: this\._skHintAttr\(a\)/.test(SKh.prototype._skPublishNav.toString()));
}

/* v1.145.1: one range for today, a dot on the live reading, and "1 low batteries" said properly. */
{
  const NX = globalThis.customElements.get('purdy-next-card');
  const p = Object.create(NX.prototype);
  p._config = {}; p._weatherSection = () => ({ days: 7 }); p._wxLive = () => 40; p._wxDow = () => 'Sat';
  p._skTodayRange = () => ({ lo: 25, hi: 43 });
  p._wxFc = [{ ts: 1, today: true, lo: 27, hi: 40 }, { ts: 2, lo: 30, hi: 50 }];
  check('next: today reads the same range in the week list as on Home', () => { const h = p._skWeekRail().split('nx-day')[1]; return h.includes('25°') && h.includes('43°') && !h.includes('27°'); });
  check('next: and in the sky on the desk', () => { const h = p._skHeroWeek(); return h.includes('43°') && !h.includes('27°'); });
  check('next: the record of past days is left alone', () => p._skWeekRail([{ ts: 1, today: true, lo: 31, hi: 39 }]).includes('39°'));
  const hrs = [{ ts: 1, t: 33 }, { ts: 2, t: 39 }, { ts: 3, t: 20 }];
  p._wxHrs = hrs;
  check('next: the hourly line starts at the reading in the headline, and the forecast is not altered', () => /24 hours, 20° to 40°/.test(p._skWxHours()) && p._wxHrs === hrs && hrs[0].t === 33);
  {
    const t0 = Math.floor(Date.now() / 36e5) * 3600;
    const H = Array.from({ length: 40 }, (_, i) => ({ t: t0 + (i - 2) * 3600, T: i < 2 ? 99 : 50 + Math.min(i - 2, 10), pop: i === 7 ? 80 : 0 }));
    const PAD = globalThis.customElements.get('purdy-pad-card');
    [['next', p], ['iPad', Object.create(PAD.prototype)]].forEach(([n, c]) => {
      c._wxHrs = Array.from({ length: 24 }, (_, i) => ({ ts: (t0 + i * 3600) * 1000, t: 20, pop: 90 }));
      c._nxWx = () => ({ H });
      check(`${n}: the hourly chart reads the Weather app from this hour on, not the old forecast`, () => { const h = c._skWxHours(); return h.includes(n === 'next' ? '24 hours, 40° to 60°' : '24 hours, 50° to 60°') && (h.match(/class="rn"/g) || []).length === 1; });
      c._nxWx = () => null;
      check(`${n}: the old hours stand in until the app answers`, () => (c._skWxHours().match(/class="rn"/g) || []).length === 24);
    });
    p._nxWx = () => ({ H });
    check('next: the rain line reads the same hours as the chart', () => p._nxRain().startsWith('Rain at '));
    p._nxWx = () => null;
    check('next: and the old ones only without the app', () => p._nxRain() === 'Rain all day');
  }
  p._skSec = () => null; p._skVehCfgs = () => [];
  check('next: one low battery is not "batteries"', () => p._nxNeeds([{ title: '1 low batteries', tag: '1' }])[0].title === 'Low battery' && p._nxNeeds([{ title: '2 low batteries', tag: '2' }])[0].title === '2 low batteries');
}

/* v1.146.0: the Internet page keeps a record. */
{
  const NX = globalThis.customElements.get('purdy-next-card');
  const src = fs.readFileSync(new URL('../src/88u-next-net.js', import.meta.url), 'utf8');
  const nxnDays = new Function(src.slice(src.indexOf('function nxnDays'), src.indexOf('function nxnAgo')) + 'return nxnDays;')();
  const now = new Date(2026, 5, 10, 12).getTime(), H = 36e5;
  const d = nxnDays([{ t: now - 2 * H, mean: 100 }, { t: now - H, mean: 50 }], [{ t: now - 50 * H, s: 'on' }, { t: now - 26 * H, s: 'off' }, { t: now - 25 * H, s: 'on' }], now, 5);
  check('net: an unwatched day is null, a watched clean day is 0, an outage is its minutes', () => JSON.stringify(d.map((x) => x.v)) === '[null,null,0,60,30]');
  check('net: a day that was only unavailable is not a clean day', () => nxnDays([], [{ t: now - 30 * H, s: 'unavailable' }], now, 1)[0].v === null);
  const p = Object.create(NX.prototype); p._render = () => {}; p._skW = '';
  const S = (state, attributes = {}) => ({ state, attributes, last_changed: new Date(now).toISOString(), last_updated: new Date(now).toISOString() });
  p._hass = { states: { 'sensor.d': S('5'), 'device_tracker.a': S('home', { connected_ap: 'Den' }), 'switch.a': S('on'), 'device_tracker.b': S('not_home'), 'device_tracker.z': S('home', { friendly_name: 'Zed Wi-Fi' }) }, entities: { 'device_tracker.z': { platform: 'googlewifi' } } };
  p._config = { internet: { down: 'sensor.d', groups: [{ name: 'Ann', pause: true, devices: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', quiet: true }] }] } };
  const g = p._skNetGroups(), html = p._skNetGroupsHtml(g).join('');
  check('net: a device the config does not name is New and comes first', () => g[0].fresh && g[0].name === 'New device' && g[0].devs[0].name === 'Zed');
  check('net: the pause key still points at its own group', () => /data-sknetgrp="1"/.test(html) && g[1].name === 'Ann');
  check('net: a device says where it is, and the away ones are a tap off', () => />Den</.test(html) && /Show 1 away/.test(html) && g[1].devs.length === 1);
  p._nxnAll = true; p._nxnS = { seen: { b: Date.now() - 3 * H } };
  check('net: shown, an away device says when it was last here', () => />3h ago</.test(p._skNetGroupsHtml(p._skNetGroups()).join('')));
  const base = { sections: [{ type: 'lights', moods: [{ name: 'X' }, { name: 'All off' }] }], sheets: { media: { card: { apps: [{ name: 'P', activity: 'old' }, { name: 'J', activity: 'j' }, { name: 'N', activity: 'n' }] } } } };
  const was = JSON.stringify(base), t = p._nxTrim({ ...base, moods: ['All off'], links: { P: 'new', J: null } });
  check('next: moods and app links are trimmed without touching the shared config', () => t.sections[0].moods.length === 1 && t.sheets.media.card.apps.map((a) => a.activity).join() === 'new,n' && JSON.stringify(base) === was);
}

/* v1.146.0: the shelf on Listen is the house's own, kept in a to-do list. */
{
  const NX = globalThis.customElements.get('purdy-next-card');
  const mk = (items, presets) => {
    const calls = []; let n = 0; const db = items;
    const p = Object.create(NX.prototype);
    p._config = { shelf: { store: 'todo.s' } }; p._render = () => {}; p._toast = (m) => calls.push('toast ' + m);
    p._skSec = () => ({ config_entry: 'x', presets });
    p._hass = { states: { 'todo.s': { state: '0', last_updated: 'a' } },
      callWS: async (m) => { if (m.type === 'todo/item/list') return { items: db.map((x) => ({ ...x })) };
        calls.push('move'); const i = db.findIndex((x) => x.uid === m.uid), it = db.splice(i, 1)[0]; db.splice(m.previous_uid ? db.findIndex((x) => x.uid === m.previous_uid) + 1 : 0, 0, it); },
      callService: async (d, s, a) => { calls.push(s);
        if (s === 'add_item') db.push({ uid: 'u' + (++n), summary: a.item, description: a.description, status: 'needs_action' });
        if (s === 'remove_item') db.splice(db.findIndex((x) => x.uid === a.item), 1);
        if (s === 'update_item') Object.assign(db.find((x) => x.uid === a.item), { summary: a.rename, description: a.description }); } };
    return { p, db, calls };
  };
  const pre = ['A', 'B', 'C'].map((n) => ({ name: n, uri: 'u://' + n }));
  const { p, db, calls } = mk([], pre);
  check('shelf: an empty list shows the config presets', () => p._nxShList().map((c) => c.name).join('') === 'ABC');
  const names = () => db.map((x) => x.summary).join('');
  let l = p._nxShList(); l = [l[2], l[0], l[1]];
  await p._nxShSave(l);
  check('shelf: the first edit copies every preset in, in the new order', () => names() === 'CAB' && p._nxShList().every((c) => c.uid));
  calls.length = 0; l = p._nxShList().slice(); l.splice(2, 0, l.splice(0, 1)[0]);
  await p._nxShSave(l);
  check('shelf: a reorder only moves', () => names() === 'ABC' && calls.length > 0 && calls.every((c) => c === 'move'));
  p._nxSlot = 1; p._nxShPick({ uri: 'u://Z', name: 'Z', kind: 'album', image: 'http://lan/x.png' }); await p._nxShBusy;
  check('shelf: a swap keeps its place, and a picture that is not https is dropped', () => names() === 'AZC' && !p._nxShList()[1].image && p._nxShList()[1].kind === 'album');
  const a = p._nxShList().slice(); a.splice(0, 1); const b1 = p._nxShSave(a); const c2 = a.slice(); c2.splice(0, 1); await Promise.all([b1, p._nxShSave(c2)]);
  check('shelf: two quick edits both land', () => names() === 'C');
  p._nxEd = true;
  check('shelf: the last card cannot be removed', () => !/data-nxshx/.test(p._nxShHtml()) && /data-nxshadd/.test(p._nxShHtml()));
  p._hass.callService = async () => { throw new Error('no'); }; await p._nxShSave([{ name: 'Q', uri: 'u://Q', kind: 'playlist' }]);
  check('shelf: a write that fails says so', () => calls.includes('toast Not saved'));
  const q = mk([], pre).p; q._config = {}; q._nxEd = true;
  check('shelf: with no store there is nothing to edit', () => !/data-nxshx|data-nxshadd/.test(q._nxShHtml()));
  check('shelf: its press ends on the window, and a cancel ends it too', () => { const s = NX.prototype._nxShDown.toString(); return /window\.addEventListener\("pointerup"/.test(s) && /window\.addEventListener\("pointercancel"/.test(s); });
  check('shelf: the bind is called', () => /_nxShBind\(\)/.test(NX.prototype._skBind.toString()));
}

/* ---- the desk pages deal every card, once ---- */
{
  const NX = globalThis.customElements.get('purdy-next-card');
  const c = Object.create(NX.prototype); let desk = true; c._skHas = () => desk;
  const flat = (x) => x.flat().join('').split('').sort().join('');
  const house = [['L', 'T'], ['V'], ['N', 'I', 'S', 'W']];
  check('desk: House deals every card it was given, once', () => flat(c._nxDeskCols(house, 'sk-housecols')) === flat(house));
  const media = [['H', 'W'], ['h', 'a<!--nx-rooms-->R<!--/nx-rooms-->b']], out = c._nxDeskCols(media, 'sk-mediacols');
  check('desk: the room volumes move under the television and are not left behind too', () => /R/.test(out[0][2]) && !/R/.test(out[1].join('')) && /a/.test(out[1][1]) && /b/.test(out[1][1]));
  check('desk: media with no rooms is left alone', () => c._nxDeskCols([['H', 'W'], ['h', 'ab']], 'sk-mediacols')[1][1] === 'ab');
  c._nxNights = () => 'NN'; c._nxWeeks = () => 'WW'; c._nxWord = () => 'XX';
  const T = '<i id="sk-c-jtoday"></i>', N = '<i id="sk-c-jnight"></i>', P = '<i id="sk-c-naps"></i>', K = '<i id="sk-c-jweeks"></i>';
  for (const [n, cols] of [['wide', [[T, K], [N], [P]]], ['split', [[T, P], [N, K]]]]) {
    const h = c._nxBabyDesk(cols);
    check(`desk: Baby ${n} holds tonight, today, nights, naps, weeks and the word`, () => [T, N, P, 'NN', 'WW', 'XX'].every((x) => h.split(x).length === 2));
  }
  desk = false;
  check('desk: a phone is not re-dealt', () => c._nxDeskCols(house, 'sk-housecols') === null);
  check('desk: a week cell opens its own week', () => /_skJWk = el\.dataset\.nxjwk/.test(bundle));
}

/* ---- found by pressing every control on the deployed preview ---- */
{
  const rd = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  const shell = rd('70-shell-core.js'), rad = rd('89z-weather-radar.js'), wx = rd('89y-weather-card.js');
  check('press: a row that IS a button opens its own details', () => /const b = e\.target\.closest\("button"\);\s+if \(b && b !== el\) return;/.test(shell));
  const WX = globalThis.customElements.get('purdy-weather-card');
  check('press: a radar tick after the page has gone draws nothing and throws nothing', () => { const c = Object.create(WX.prototype); c._map = null; Object.defineProperty(c, 'shadowRoot', { value: { querySelector: () => null } }); c._frame(3); c._stopRadar(); return c._need(2) === null; });
  check('press: the place picker opens over the radar', () => /const rk = \[this\._find, this\._warnUp, this\._at/.test(wx) && /if \(same && this\._tab === "radar"/.test(wx));
  check('press: a rebuilt radar stops the old one first', () => /this\._pause\(\);\s+const M = \(this\._map = \{/.test(rad));
}

/* ---- the sleep editor (v1.149.0) ----
 *
 * The real night of 2026-12-26: five door visits, three wake-ups. Two of the
 * visits were the same waking, twice over, and nothing on the card could say
 * so. And a nap removed by hand came back from the permanent log.
 */
{
  const NEXT = globalThis.customElements.get('purdy-next-card');
  const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), psDay = (t) => SH.helpers.dayKey(new Date(t));
  const H = SH.helpers, day0 = NT(0, 0), at = (h, m, s) => NT(h, m, s);
  const HATCH = [
    { t: at(9, 40), s: 'playing' }, { t: at(10, 20), s: 'idle' },
    { t: at(13, 5), s: 'playing' }, { t: at(13, 45), s: 'idle' },
    { t: at(14, 20), s: 'playing' }, { t: at(15, 10), s: 'idle' },
    { t: at(19, 5, 53), s: 'playing' }, { t: NM(7, 5, 10), s: 'idle' }];
  const trip = (t) => [{ t, s: 'on' }, { t: t + 5000, s: 'off' }];
  const DOOR = [].concat(...[at(9, 42), at(10, 19, 50), at(13, 7), at(13, 44, 50), at(14, 22), at(15, 9, 50),
    at(19, 18, 40), at(22, 2, 10), at(22, 14, 5), at(22, 26, 10), at(22, 39, 5),
    NM(1, 3, 10), NM(1, 18, 5), NM(1, 52, 10), NM(5, 44, 10), NM(7, 5, 0)].map(trip));
  const raws = () => nsess(HATCH, DOOR, { now: NM(9, 0) });
  const rig = (edits, manual) => {
    const c = Object.create(NEXT.prototype), out = { set: [], manual: [], forget: [], recap: [] };
    const store = { v: edits || '' };
    Object.assign(c, { _nursery: {}, _render() { out.drew = 1; }, _nowMs: () => NM(9, 0),
      _nurserySection: () => ({ days: 7, edits: { store: 'input_text.napedits', recap_wakeups: 'input_text.r' } }),
      _napEditStore: () => 'input_text.napedits', _manualStore: () => 'input_text.man',
      _napEdits: () => parseEdits(store.v), _manualEntries: () => manual || [],
      _nurseryRaw: raws, _logForget: (l) => out.forget.push(...l),
      _manualWrite: (sec, l) => out.manual.push(l) });
    c._nurserySessions = () => napEdits(raws(), parseEdits(store.v));
    c._hass = { states: { 'input_text.r': { state: '1,2,5', last_changed: new Date(NM(7, 7)).toISOString() } },
      callService: (d, s, x) => { if (x.entity_id === 'input_text.r') out.recap.push(x.value); else { out.set.push(x.value); store.v = x.value; } } };
    return { c, out, store };
  };
  const night = (l) => l.find((s) => s.night), naps = (l) => l.filter((s) => !s.night);

  check('sleep editor: the night of 12-26 derives five wake-ups and three naps', () => night(raws()).interventions === 5 && naps(raws()).length === 3);
  check('sleep editor: Fewer twice makes that night three, at the three real times', () => {
    const { c, out } = rig(); c._skEdOpen('night'); c._skEdFewer(); c._skEdFewer(); c._skEdSave();
    const n = night(c._nurserySessions());
    const hm = n.wakeLog.map((w) => { const d = new Date(w.at); return d.getHours() + ':' + d.getMinutes(); }).join();
    return out.set.length === 1 && n.interventions === 3 && hm === '22:2,1:3,5:44' && n.edited && c._sheet === null;
  });
  check('sleep editor: and the recap moves from five to three', () => {
    const { c, out } = rig(); c._skEdOpen('night'); c._skEdFewer(); c._skEdFewer(); c._skEdSave();
    return out.recap.length === 1 && out.recap[0] === '1,2,3';
  });
  check('sleep editor: a saved night opens as it was saved, and saving it again writes nothing', () => {
    const { c, out } = rig(); c._skEdOpen('night'); c._skEdFewer(); c._skEdFewer(); c._skEdSave();
    c._skEdOpen('night'); const w = c._skEdNight().w.length; c._skEdSave();
    return w === 3 && out.set.length === 1 && out.recap.length === 1;
  });
  check('sleep editor: undoing a correction puts the sensors\' night back', () => {
    const { c, out, store } = rig(); c._skEdOpen('night'); c._skEdFewer(); c._skEdSave();
    c._skEdOpen('night'); c._skEdRevert(); c._skEdSave();
    return parseEdits(store.v).length === 0 && night(c._nurserySessions()).interventions === 5 && out.recap.length === 2;
  });
  check('sleep editor: joining two naps leaves one, over both, and the second does not come back', () => {
    const { c, out } = rig(); c._skEdOpen('nap', psDay(day0)); c._skEdJoin(1); c._skEdSave();
    const l = naps(c._nurserySessions());
    return l.length === 2 && l[1].from === at(13, 5) && l[1].wokeAt >= at(15, 5) && out.forget.includes(at(14, 20)) && out.set.length === 1;
  });
  check('sleep editor: removing a nap forgets it in the log too', () => {
    const { c, out } = rig(); c._skEdOpen('nap', psDay(day0), at(9, 40)); c._skEdRemove(); c._skEdSave();
    return naps(c._nurserySessions()).length === 2 && out.forget.length === 1 && out.forget[0] === at(9, 40);
  });
  check('sleep editor: an added nap is a logged one, not a correction', () => {
    const { c, out } = rig(); c._skEdOpen('nap', psDay(day0)); c._skEdAdd(690); c._skEdSave();
    return out.set.length === 0 && out.manual.length === 1 && out.manual[0].length === 1 && out.manual[0][0].kind === 'p' && out.manual[0][0].dur === 45;
  });
  check('sleep editor: two days\' changes are one write, and other corrections survive it', () => {
    const { c, out, store } = rig(Math.round(at(9, 40) / 60000) + '~d');
    c._skEdOpen('nap', psDay(day0)); c._skEdRemove(); c._skEdAct('mode:night'); c._skEdFewer(); c._skEdSave();
    return out.set.length === 1 && parseEdits(store.v).length === 3;
  });
  check('sleep editor: a token from before it parses and writes back unchanged', () =>
    ['29410560~51~665', '29410560~51~665~k119.869', '29410560~d'].every((t) => writeEdits(parseEdits(t)) === t));
  check('sleep editor: wake-ups and joins round-trip, an unknown length staying unknown', () => {
    const e = parseEdits(writeEdits([{ start: day0, from: 5, to: 700, checks: [], wakes: [[60, 12], [300, null]], join: [95] }]))[0];
    return e.wakes.length === 2 && e.wakes[0][1] === 12 && e.wakes[1][1] === null && e.join[0] === 95;
  });
  check('sleep editor: a night with no wake-ups is a zero, not the sensors\' count', () => {
    const e = parseEdits(writeEdits([{ start: at(19, 5, 53), from: 14, to: 719, checks: [], wakes: [] }]));
    return night(napEdits(raws(), e)).interventions === 0;
  });
  check('sleep editor: a removed nap in the permanent log stays removed', () => {
    const nap = naps(raws())[0], enc = H.logEncode(nap);
    const buried = H.logBury({ uid: 'a', summary: enc.summary, description: enc.description });
    return H.logDecode({ uid: 'a', summary: enc.summary, description: enc.description }) !== null
      && H.logDecode(Object.assign({ uid: 'a' }, buried)) === null
      && !!H.editHides([{ start: nap.from, del: true }], nap.from) && !H.editHides([{ start: nap.from, del: true }], at(13, 5));
  });
  check('sleep editor: routed, bound, styled and reachable', () =>
    ['this._skEdSheet()', 'this._skEdBind();', 'SK_SLEEPED_STYLES'].every((x) => read('88-sky-core.js').includes(x))
    && read('88e-sky-baby.js').includes('data-sedopen') && (read('88e-sky-baby.js').match(/_skEdPencil\(/g) || []).length >= 2);
}

/* v1.150.0: the server's Docker, Perf and Alerts pages. */
{
  const NX = globalThis.customElements.get('purdy-next-card');
  const src = fs.readFileSync(new URL('../src/88x-next-nas.js', import.meta.url), 'utf8');
  const F = new Function(src.slice(src.indexOf('const NXS_DAYS'), src.indexOf('Object.assign(PurdyNextCard.prototype')) + 'return { nxsEvent, nxsDays, nxsRows, nxsDur };')();
  const now = new Date(2026, 5, 20, 12).getTime(), M = 6e4, iso = (t) => new Date(t).toISOString();
  const ev = (k, from, to) => F.nxsEvent({ description: `[${k}] from ${iso(from)}${to ? ` to ${iso(to)}` : ''}` });
  check('nas: a log item is read, and anything else on the list is not', () => ev('a_b', now, now + M).to === now + M && ev('boot', now).boot && F.nxsEvent({ description: 'buy milk' }) === null && F.nxsEvent({ description: '[a] from soon' }) === null);
  const evs = [ev('one', now - 30 * M, now - 26 * M), ev('two', now - 30 * M, now - 26 * M), ev('one', now - 1500 * M, now - 1400 * M), ev('boot', now - 2880 * M), ev('boot', now - 2870 * M)];
  const d = F.nxsDays(evs, now, '2026-06-10');
  check('nas: thirty days; before the log began is no record, not a clean day', () => d.length === 30 && d[0].cls === 'none' && d[19].cls === 'ok' && d[18].cls === 'none');
  check('nas: a blip and a restart are amber, an hour stopped is red', () => d[29].cls === 'some' && d[28].cls === 'bad' && d[27].cls === 'some');
  check('nas: a log that did not answer draws no clean day', () => F.nxsDays(null, now, '2026-06-10').every((x) => x.cls === 'none'));
  check('nas: a stop still going on counts up to now', () => F.nxsDays([ev('one', now - 90 * M)], now, '2026-06-10')[29].cls === 'bad');
  const r = F.nxsRows(evs);
  check('nas: together is one row, twice in a day is one row, newest first', () => r.length === 3 && r[0].keys.length === 2 && r[2].n === 2);
  check('nas: durations', () => F.nxsDur(4 * M).join() === '4,min' && F.nxsDur(120 * M).join() === '2,h' && F.nxsDur(5 * 1440 * M).join() === '5,days');

  const T = Date.now(), S = (state, attributes = {}) => ({ state, attributes, last_changed: iso(T), last_updated: iso(T) });
  const mk = (ct, server) => {
    const p = Object.create(NX.prototype); p._render = () => {}; p._skW = ''; p._opt = {};
    p._hass = { states: { 'switch.s_container_one': S(ct, { friendly_name: 'S Container one' }), 'switch.s_container_two': S('on', { friendly_name: 'S Container two' }), 'switch.s_container_old': S('off', { friendly_name: 'S Container old' }), 'switch.vm': S('on', { friendly_name: 'S VM Home' }), 'todo.l': S('1'), 'sensor.cpu': S('12', { unit_of_measurement: '%' }), 'sensor.w': S('90', { unit_of_measurement: 'W' }), 'sensor.n': S('unavailable') } };
    p._config = { server: { prefix: 's', docker: { containers_prefix: 'switch.s_container_', always: ['one', 'two'], vms: ['switch.vm'] }, log: { entity: 'todo.l', since: '2020-01-01' }, perf: { cpu: 'sensor.cpu', power: { watts: 'sensor.w' } }, notifications: { total: 'sensor.n' }, ...server } };
    p._nxsL = { at: T, stamp: iso(T), events: [{ key: 'one', boot: false, from: T - 120 * M, to: null }], busy: false };
    return p;
  };
  const page = (p, k) => p[k](p._config.server);
  check('nas: a stopped one rises with how long and a Start on its own switch', () => { const h = page(mk('off'), '_skSysDocker'); return /Stopped 2 h</.test(h) && /class="nx-do"[^>]*data-sysw="switch.s_container_one"/.test(h) && /<b>2<\/b><small>of 3</.test(h); });
  check('nas: an unavailable one is not called stopped, nor on', () => { const h = page(mk('unavailable'), '_skSysDocker'); return !/Stopped/.test(h) && /<b>2<\/b><small>of 3</.test(h) && !/data-sysw="switch.s_container_one"/.test(h); });
  check('nas: the ones meant to be off are a count until opened', () => { const p = mk('on'); const a = page(p, '_skSysDocker'); p._nxsOff = true; const b = page(p, '_skSysDocker'); return !/container_old/.test(a) && /<span>Off<\/span><b>1</.test(a) && /data-sysw="switch.s_container_old"/.test(b); });
  check('nas: without its keys each page is the one it was', () => { const p = mk('on', { log: undefined }); p._config.server.docker = { ...p._config.server.docker, always: undefined }; return !/Always on/.test(page(p, '_skSysDocker')) && !/Trouble/.test(page(p, '_skSysAlerts')) && !/data-nxsm/.test(page(p, '_skSysPerf')); });
  check('nas: no log answer is a dash, not no trouble', () => { const p = mk('on'); p._nxsL.events = null; return /Trouble<\/span><span class="sk-ntsv"><b>—</.test(page(p, '_skSysAlerts')); });
  const g = mk('on');
  g._nxsS = { cpu: { at: T, rows: [0, 1, 2, 20, 21].map((i) => ({ t: T - 3 * 36e5 + i * 5 * M, v: 10 + i })) }, power: { at: T, rows: [], busy: false } };
  check('nas: the graph breaks where the record does', () => (page(g, '_skSysPerf').match(/class="l"/g) || []).length === 2);
  check('nas: sliding over a hole says so', () => /<b>—</.test(g._nxsReadout(0.2, 'nas-perf')) && /<b>10</.test(g._nxsReadout(21 / 24, 'nas-perf')));
  check('nas: a tapped number takes the graph', () => { g._nxsM = 'power'; return /sk-hn">Power</.test(page(g, '_skSysPerf')) && /data-nxsm="power" aria-pressed="true"/.test(page(g, '_skSysPerf')); });
  check('nas: bound, routed and watched', () => { const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    return read('88p-sky-next.js').includes('this._nxsBind();') && read('70-shell-core.js').includes('kind.startsWith("nas")') && read('77-shell-systems.js').includes('add((s.log || {}).entity)') && read('88c-sky-pages.js').includes('perf: () => this._skSysPerf(s)'); });
}

console.log(fail ? `\n${fail} FAILED, ${pass} passed` : `\nALL PASSED (${pass})`);
process.exit(fail?1:0);
