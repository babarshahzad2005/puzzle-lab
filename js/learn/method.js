// Learn guidance contract (owned by the method/solver module).
//
// guide(state) -> Guidance
//   step        1..7 current lesson, 8 = solved
//   goal        { title, detail }   title <= 26 chars; detail one sentence <= 90 chars
//   stage       { id, title }       sub-goal inside the step, e.g. 'daisy' / 'Make the daisy.'
//   case        { id, name, spot } | null   the situation to recognise; spot = how to see it (<= 90 chars)
//   focus       { piece: { kind: 'edge'|'corner', id }, at: { kind, slot }, target: { kind, slot } } | null
//               id = piece identity (cubeState edgeNames/cornerNames index = its home slot);
//               at = where it is now; target = where this sequence puts it (slot indices)
//   front       'F'|'R'|'B'|'L'     state-frame face the player should look at for this sequence
//   algorithm   { id, name, moves: string[] (as seen with `front` facing you, e.g. ['R','U',"R'","U'"]),
//                 repeat: string|null ('Repeat until the corner is solved.') } | null
//   sequence    string[]            state-frame tokens to play now (setup turns, then the algorithm)
//   algorithmStart  index in sequence where the algorithm begins (== sequence.length if none)
//   hints       [find, where, which] short sentences for the hint ladder (<= 90 chars each)
//
// lessons: 7 entries { step, title, lines: [l1, l2], goal, algorithms: [{ id, name, moves, note }] }
// practiceState(step, random) -> state with steps < step solved and step unsolved (white on D)
// demoState(step, caseId) -> a typical state for the "Watch" stage of that step/case
//
import { currentStep, steps } from './beginnerSolver.js';
import { applyMoves, createState, parse, edgeNames, cornerNames } from './cubeState.js';
export { currentStep };

export function canonicalToState(tokens, front = 'F') {
  const n = 'FRBL'.indexOf(front);
  if (n < 0) throw new RangeError('Front must be F, R, B or L');
  return parse(tokens).map(t => 'FRBL'.includes(t[0]) ? 'FRBL'[('FRBL'.indexOf(t[0]) + n) % 4] + t.slice(1) : t);
}
const tops = [[], ['U'], ["U'"], ['U2']];
const fronts = [...'FRBL'];
const range = (a,b) => Array.from({length:b-a}, (_,i)=>a+i);
const words = {D:'white', U:'yellow', F:'green', B:'blue', L:'red', R:'orange'};
const alg = (id,name,text,note='') => ({id,name,moves:parse(text),note});
const lift = alg('lift-petal','Lift a petal','F2');
const middle = alg('raise-petal','Raise a petal','F');
const flip = alg('flip-top-edge','Flip a top edge',"F U' R");
const drop = alg('match-drop','Match and drop','F2');
const hand = alg('right-hand','Right-hand move',"R U R' U'",'Repeat until the corner is solved.');
const right = alg('to-right','To the right',"U R U' R' U' F' U F");
const left = alg('to-left','To the left',"U' L' U L U F U' F'");
const cross = alg('yellow-cross','Yellow cross',"F R U R' U' F'",'Dot becomes L, then line, then cross.');
const sune = alg('sune','Sune',"R U R' U R U2 R'",'Match the top again, then repeat if needed.');
const swap = alg('corner-swap','Corner swap',"U R U' L' U R' U' L",'Keep a placed corner at front-right; repeat if needed.');
const twist = alg('twist-corner','Twist a corner',"R' D' R D",'The cube looks scrambled mid-way. Keep going.');
const align = alg('align-top','Align the top','U');
const lessonGoals = ["Make a white cross on the bottom with side colours matching their centres.", "Put white corners on the bottom between matching side centres.", "Fill the middle layer with edges matching both centres beside them.", "Make a yellow cross on top; the corners can wait.", "Match the yellow edges to their side centres.", "Put yellow corners between matching centres, even if yellow faces sideways.", "Turn each yellow corner to face up, then line up the top."];
[lift,middle,flip,drop,hand,right,left,cross,sune,swap,twist,align].forEach((a,i)=>a.note=["Lift the white edge towards the yellow centre.", "Raise the white edge beside the yellow centre.", "Flip the white sticker upwards beside yellow.", "Match the side colour, then turn twice to put white on the bottom.", "Repeat at front-right until white faces down and the sides match.", "Match the front centre, then place the edge in the middle on the right.", "Match the front centre, then place the edge in the middle on the left.", "Keep yellow on top. The dot becomes an L, then a line, then a cross.", "Turn the top after these moves and check the matching side colours.", "Keep a matching corner at front-right while the others change places.", "Keep green in front. Do R\u2032 D\u2032 R D in pairs until yellow faces up on that corner. The rest of the cube looks scrambled meanwhile. Then turn only the top to bring the next twisted corner to front-right. Finish every corner, then align the top.", "Turn only the top until its sides match the centres."][i]);
export const lessons = steps.map((lines,i)=>({step:i+1,title:lines[0],lines,goal:lessonGoals[i],algorithms:[[lift,middle,flip,drop],[hand],[right,left],[cross],[sune,align],[swap],[twist,align]][i]}));
const definitions = [
 ['bottom-edge','Bottom white edge','A white edge is in the bottom layer.'],
 ['middle-edge','Middle white edge','A white edge is between two side centres.'],
 ['sideways-top-edge','White faces sideways','A top edge has white facing a side.'],
 ['match-drop','Match and drop','A white petal is above the yellow centre ring.'],
 ['top-corner','White corner on top','A white corner is in the top layer.'],
 ['stuck-corner','Stuck corner','A bottom white corner is misplaced or twisted.'],
 ['edge-right','Edge goes right','A top edge without yellow belongs to the right.'],
 ['edge-left','Edge goes left','A top edge without yellow belongs to the left.'],
 ['stuck-edge','Stuck middle edge','A middle edge is misplaced or flipped.'],
 ['dot','Yellow dot','No yellow edge stickers face up.'],
 ['l','Yellow L','Two adjacent yellow edge stickers face up.'],
 ['line','Yellow line','Two opposite yellow edge stickers face up.'],
 ['adjacent','Adjacent matches','Two neighbouring top edges match their centres.'],
 ['opposite','Opposite matches','Two opposite top edges match their centres.'],
 ['align','Align the top','The top edges need a top turn to match their centres.'],
 ['one-corner','One corner in place','One yellow corner is between its three matching centres.'],
 ['no-corner','No corner in place','No yellow corner is between its matching centres.'],
 ['twist','Yellow faces sideways','A correctly placed yellow corner has yellow facing sideways.']
];
export const cases = definitions.map(([id,name,spot])=>({id,name,spot}));
const caseById = Object.fromEntries(cases.map(c=>[c.id,c]));
function result(s,step,id,a,front='F',setup=[],count=1,kind=null,piece=null) {
 const body = Array.from({length:count},()=>canonicalToState(a.moves,front)).flat();
 const sequence=[...setup,...body];
 const after=applyMoves(s,sequence), key=kind==='edge'?'edges':'corners', divisor=kind==='edge'?2:3;
 const focus=kind?{piece:{kind,id:piece},at:{kind,slot:Math.floor(s[key][piece]/divisor)},target:{kind,slot:Math.floor(after[key][piece]/divisor)}}:null;
 const label=kind?[...(kind==='edge'?edgeNames:cornerNames)[piece]].map(f=>words[f]).join('\u2013'):null;
 return {step,goal:{title:lessons[step-1].title,detail:lessons[step-1].goal},stage:step===1?{id:id==='match-drop'?'cross':'daisy',title:id==='match-drop'?'Make the white cross.':'Make the daisy.'}:null,case:caseById[id],focus,front,algorithm:{...a,repeat:count>1?`Repeat ${count} times.`:a.note||null},sequence,algorithmStart:setup.length,hints:[label?`Find the ${label} ${kind}.`:caseById[id].spot,kind?`Hold ${words[front]} in front; ${kind==='corner'?'use the front-right slot':'match its side colour to the centre'}.`:`Hold ${words[front]} in front.`, `Use “${a.name}”: ${a.moves.join(' ')}.`],repetitions:count};
}
const petals=s=>range(0,4).filter(i=>s.edges[i]>=16 && s.edges[i]%2===0);
const solved=(s,key,i,d)=>s[key][i]===i*d;
function firstLayers(s,step) {
 if(step===1) {
  const p=petals(s);
  if(range(0,4).every(i=>p.includes(i)||s.edges[i]===i*2)) {
   for(const i of p) for(const u of tops) {
    const front=fronts[i], t=applyMoves(s,[...u,front+'2']);
    if(t.edges[i]===i*2) return result(s,1,'match-drop',drop,front,u,1,'edge',i);
   }
  }
  // Keep completed cross arms whenever a petal can be built without disturbing them.
  const completed = range(0,4).filter(i => s.edges[i] === i*2);
  const unfinished = range(0,4).filter(i => !p.includes(i) && !completed.includes(i));
  let fallback;
  for(const i of [...unfinished, ...completed]) {
   const slot=Math.floor(s.edges[i]/2);
   const recipes=slot<4?[lift,alg('raise-petal','Raise a petal','F')]:slot<8?[middle,alg('raise-petal','Raise a petal',"F'")]:[flip];
   for(const a of recipes) for(const front of fronts) for(const u of tops) {
    const t=applyMoves(s,[...u,...canonicalToState(a.moves,front)]);
    if(petals(t).includes(i)&&p.every(j=>petals(t).includes(j))) {
     const recipe = [s,1,slot<4?'bottom-edge':slot<8?'middle-edge':'sideways-top-edge',a,front,u,1,'edge',i];
     if(completed.every(j => t.edges[j] === j*2)) return result(...recipe);
     fallback ??= recipe;
    }
   }
  }
  // A sideways bottom edge first moves into the middle layer.
  for(const i of range(0,4).filter(i=>s.edges[i]<8)) for(const front of fronts) for(const suffix of ['',"'"]) for(const u of tops) {
   const a=alg('raise-petal','Raise a petal','F'+suffix),t=applyMoves(s,[...u,...canonicalToState(a.moves,front)]);
   if(t.edges[i]>=8&&t.edges[i]<16&&p.every(j=>petals(t).includes(j))) {
    const recipe = [s,1,'bottom-edge',a,front,u,1,'edge',i];
    if(completed.every(j => t.edges[j] === j*2)) return result(...recipe);
    fallback ??= recipe;
   }
  }
  if(fallback) return result(...fallback);
 }
 if(step===2) {
  for(const i of range(0,4).filter(i=>s.corners[i]>=12)) for(const u of tops) for(let n=1;n<=5;n++) {
   const front=fronts[i], seq=Array.from({length:n},()=>canonicalToState(hand.moves,front)).flat();
   const t=applyMoves(s,[...u,...seq]);
   if(t.corners[i]===i*3) return result(s,2,'top-corner',hand,front,u,n,'corner',i);
  }
  const i=range(0,4).find(i=>s.corners[i]!==i*3);
  return result(s,2,'stuck-corner',hand,fronts[Math.floor(s.corners[i]/3)],[],1,'corner',i);
 }
 if(step===3) {
  for(const i of range(4,8).filter(i=>s.edges[i]>=16)) for(const a of [right,left]) for(const front of fronts) for(const u of tops) {
   const t=applyMoves(s,[...u,...canonicalToState(a.moves,front)]);
   if(t.edges[i]===i*2) return result(s,3,a===right?'edge-right':'edge-left',a,front,u,1,'edge',i);
  }
  const i=range(4,8).find(i=>s.edges[i]!==i*2), slot=Math.floor(s.edges[i]/2);
  return result(s,3,'stuck-edge',right,fronts[[4,5,6,7].indexOf(slot)],[],1,'edge',i);
 }
 throw new Error('Unrecognised first-layer case');
}
// Small finite last-layer policy. Only the specified named algorithm and U setup
// are transitions; distances are built backwards once, not searched per solve.
const policies=new Map();
function signature(s,step) {return step===4?range(8,12).map(i=>s.edges[i]).sort((a,b)=>a-b).join(','):step===5?Array.from(s.edges.slice(8)).join(','):Array.from(s.corners.slice(4),v=>Math.floor(v/3)).join(',');}
function lastPolicy(step) {
 if(policies.has(step))return policies.get(step);
 const a={4:cross,5:sune,6:swap}[step], options=[];
 for(const front of fronts) for(const u of (step===6?[[]]:tops)) options.push({a,front,u,seq:[...u,...canonicalToState(a.moves,front)]});
 if(step===5)for(const u of tops.slice(1))options.push({a:{...align,moves:u},front:'F',u:[],seq:u});
 const inverse=t=>[...t].reverse().map(m=>m.endsWith('2')?m:m.endsWith("'")?m[0]:m+"'");
 const start=createState(), table=new Map([[signature(start,step),null]]), queue=[start];
 for(let k=0;k<queue.length;k++)for(const o of options) {
  const s=applyMoves(queue[k],inverse(o.seq)),key=signature(s,step);
  const t=applyMoves(s,o.u), f=fronts.indexOf(o.front);
  let valid=true;
  if(step===4){const up=range(8,12).filter(i=>t.edges[i]%2===0).map(i=>Math.floor(t.edges[i]/2)-8);valid=up.length===0 || (up.length===2 && (Math.abs(up[0]-up[1])===2 ? up.includes((f+1)%4)&&up.includes((f+3)%4) : up.includes((f+2)%4)&&up.includes((f+3)%4)));}
  if(step===5&&o.a.id!=='align-top'){const matched=range(8,12).filter(i=>t.edges[i]===i*2).map(i=>i-8);valid=matched.length===2&&(Math.abs(matched[0]-matched[1])===2||matched.includes((f+2)%4)&&matched.includes((f+1)%4));}
  if(step===6){const placed=range(4,8).filter(i=>Math.floor(s.corners[i]/3)===i);valid=placed.length===0||placed.includes(f+4);}
  if(valid&&!table.has(key)){table.set(key,o);queue.push(s);}
 }
 policies.set(step,table);return table;
}
const teaching = {"bottom-edge": ["Find a white edge in the bottom layer.", "keep yellow on top.", "Lift the petal towards the yellow centre."], "middle-edge": ["Find a white edge between two side centres.", "look beside the front centre.", "Raise the petal; white ends up beside the yellow centre."], "sideways-top-edge": ["Find a top edge with white facing sideways.", "look along the top row.", "Flip the top edge; white ends up facing up."], "match-drop": ["Find a white petal beside the yellow centre.", "match its side to its centre with a top turn.", "Match and drop; white joins the cross on the bottom."], "top-corner": ["Find a white corner in the top layer.", "put it above its matching home at front-right.", "Repeat the right-hand move; white ends up on the bottom."], "stuck-corner": ["Find a bottom white corner with mismatched colours.", "keep the trapped corner at front-right.", "Use the right-hand move to lift the corner out."], "edge-right": ["Find a top edge with no yellow that belongs on the right.", "match its side to the front centre with a top turn.", "Use To the right; the edge fits between matching centres."], "edge-left": ["Find a top edge with no yellow that belongs on the left.", "match its side to the front centre with a top turn.", "Use To the left; the edge fits between matching centres."], "stuck-edge": ["Find a middle edge with mismatched side colours.", "keep the trapped edge at front-right.", "Use To the right to bring the trapped edge to the top."], "dot": ["Find the yellow centre with no yellow edges facing up.", "any side works; keep yellow on top.", "Use Yellow cross; the dot becomes a small yellow L."], "l": ["Find two yellow edges making a small L on top.", "turn the top so the L points to the back-left.", "Use Yellow cross; the L becomes a yellow line."], "line": ["Find two yellow edges making a straight line on top.", "turn the top so the line runs left to right.", "Use Yellow cross; four yellow edges now face up."], "adjacent": ["Find two nearby top edges matching their side centres.", "turn the top so the matches sit at back and right.", "Use Sune, then check which yellow edges match their centres."], "opposite": ["Find two opposite top edges matching their centres.", "the matches sit opposite each other; any side works.", "Use Sune, then turn the top to find two nearby matches."], "align": ["Find yellow edges waiting above their side centres.", "turn only the top to match the side centres.", "Align the top; each yellow edge matches its side centre."], "one-corner": ["Find a yellow corner between its three colour centres.", "keep that matching corner at front-right.", "Use Corner swap; check the other corners for matching colours."], "no-corner": ["Find yellow corners with none in the matching place.", "keep yellow on top as corners change places.", "Use Corner swap; look for a corner between matching centres."], "twist": ["Find a corner with yellow facing sideways.", "turn only the top to bring each corner to front-right.", "Do R\u2032 D\u2032 R D in pairs until this corner has yellow facing up."]};
for (const c of cases) c.spot = teaching[c.id][0].replace(/^Find /, "Look for ");
export function guide(s) {
 const g=guideRaw(s);
 if(g.case) {
  const [find,where,which]=teaching[g.case.id];
  const front=words[g.front];
  let first=find, second=`Hold ${front} in front; ${where}`;
  // Name the exact piece (the Spot line already describes the situation).
  if(g.focus){
   const {kind,id}=g.focus.piece;
   first=`Find the ${[...(kind==='edge'?edgeNames:cornerNames)[id]].map(f=>words[f]).join('–')} ${kind}.`;
   const sides=[...(kind==='edge'?edgeNames:cornerNames)[id]].filter(f=>f!=='D').map(f=>words[f]);
   if(g.case.id==='top-corner')second=`Hold ${front} in front; turn the top until it sits between ${sides[0]} and ${sides[1]}.`;
   if(g.case.id==='match-drop')second=`Turn the top until its ${sides[0]} side is above the ${sides[0]} centre.`;
  }
  // Pattern steps: the Spot line already says what to look for.
  if(!g.focus)first='';
  if(g.step===5 && g.algorithmStart>0) {
   const setup = g.sequence[0];
   const turn = setup === 'U2' ? 'halfway around' : setup === "U'" ? 'right' : 'left';
   g.case = {...g.case, spot:'Look at the side colours of the four yellow edges on top.'};
   second = `Hold ${front} in front with yellow up. Turn the top ${turn} to find two matches.`;
  }
  g.hints=[first,second,which];
 }
 return g;
}
function guideRaw(s) {
 const step=currentStep(s);
 if(step===8)return {step,goal:{title:'Solved.',detail:'All colours match their centres.'},stage:null,case:null,focus:null,front:'F',algorithm:null,sequence:[],algorithmStart:0,hints:[]};
 if(step<=3)return firstLayers(s,step);
 if(step<=6){
  const o=lastPolicy(step).get(signature(s,step));
  if(!o)throw new Error(`Unrecognised step ${step}`);
  const t=applyMoves(s,o.u);
  let id;
  if(step===4){const slots=range(8,12).filter(i=>t.edges[i]%2===0).map(i=>Math.floor(t.edges[i]/2));id=slots.length===0?'dot':Math.abs(slots[0]-slots[1])===2?'line':'l';}
  if(step===5){const matches=range(8,12).filter(i=>t.edges[i]===i*2);id=o.a.id==='align-top'?'align':matches.length===2&&Math.abs(matches[0]-matches[1])===2?'opposite':'adjacent';}
  if(step===6)id=range(4,8).some(i=>Math.floor(s.corners[i]/3)===i)?'one-corner':'no-corner';
  const g=result(s,step,id,o.a,o.front,o.u);
  g.hints[1]=step===4?(id==='l'?'Hold the L at back-left.':id==='line'?'Hold the line left-to-right.':'Hold any side in front.') : step===5?(id==='adjacent'?'Hold the matching edges at back and right.':id==='opposite'?'Hold either matching edge in front.':'Turn only the top to match the centres.') : id==='one-corner'?'Hold the placed corner at front-right.':'Start from any side; then find a placed corner.';
  return g;
 }
 const out=result(s,7,'twist',twist), parts=[];let t=s,sequence=[];
 for(let position=0;position<4;position++) {
  const i=range(4,8).find(i=>Math.floor(t.corners[i]/3)===4);let count=0;
  while(t.corners[i]%3!==0&&count<6){t=applyMoves(t,[...twist.moves,...twist.moves]);sequence.push(...twist.moves,...twist.moves);count+=2;}
  if(count)parts.push({start:sequence.length-count*4,case:caseById.twist,algorithm:twist,repetitions:count});
  t=applyMoves(t,['U']);sequence.push('U');parts.push({start:sequence.length-1,case:caseById.align,algorithm:align,repetitions:1});
 }
 out.sequence=sequence;out.parts=parts;out.algorithmStart=parts.find(p=>p.algorithm.id==='twist-corner').start;out.hints=['Find a yellow corner facing sideways.','Keep the same front; turn only the top between corners.',twist.note];return out;
}
export function practiceState(step,random=Math.random) {
 return practiceScript(step,random).state;
}
// The moves (state frame, from a solved white-on-D cube) that reach a practice
// position for `step`: a scramble, then the guide's own plans for earlier steps.
// The controller replays them instantly on the real cube.
export function practiceScript(step,random=Math.random) {
 if(!Number.isInteger(step)||step<1||step>7)throw new RangeError('Step must be 1-7');
 for(let attempt=0;attempt<100;attempt++){
  const moves=Array.from({length:25},()=> 'UDLRFB'[Math.floor(random()*6)]+['',"'",'2'][Math.floor(random()*3)]);
  let s=applyMoves(createState(),moves);
  for(let n=0;n<100;n++){const g=guide(s);if(g.step===step)return {moves,state:s};if(g.step>step)break;moves.push(...g.sequence);s=applyMoves(s,g.sequence);}
 }
 throw new Error('Could not generate requested practice step');
}
export function demoState(step,caseId) {
 let seed=1729;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let n=0;n<2000;n++){let s=practiceState(step,random);for(let k=0;k<30;k++){const g=guide(s);if(g.step!==step)break;if(!caseId||g.case.id===caseId)return s;s=applyMoves(s,g.sequence);}}
 throw new RangeError(`No demo for step ${step}: ${caseId}`);
}
