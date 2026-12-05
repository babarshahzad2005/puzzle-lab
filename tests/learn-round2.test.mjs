import test from 'node:test';
import assert from 'node:assert/strict';
import { LearnController } from '../js/learn/LearnController.js';
import * as progress from '../js/learn/progress.js';
test('step attempts retain maximum hints across sequences and ignore undo advancement', () => {
 progress.reset(); const c = new LearnController({});
 c.observeStep(1); c.rung=3; c.noteHint(); c.rung=1; c.noteHint(); c.observeStep(1);
 assert.equal(c.attempt.hints,3); c.observeStep(2);
 assert.equal(progress.load().steps[1].practised,1); assert.equal(progress.load().steps[1].clean,0);
 c.undoing=true; c.observeStep(1); c.observeStep(2);
 assert.equal(progress.load().steps[1].practised,1);
});
test('practice completion stops recording and reports learnedNow', () => {
 progress.reset(); progress.recordStep(3,{hints:0,moves:2}); progress.recordStep(3,{hints:0,moves:2});
 const c=new LearnController({}); c.mode='practice'; c.practiceStep=3; c.observeStep(3); c.observeStep(4);
 assert.equal(c.done,true); assert.equal(c.result,'Step 3 learned.'); c.observeStep(5);
 assert.equal(progress.load().steps[4].practised,0);
});

test('the Lessons sheet opens after a legacy pass without a recorded best', t => {
 const original = globalThis.document;
 t.after(() => { globalThis.document = original; progress.reset(); });
 const element = () => ({ append() {}, setAttribute() {}, focus() {}, replaceChildren(...children) { this.children = children; } });
 const list = element(), footer = element(), close = element();
 const dialog = { open: false, showModal() { this.open = true; }, querySelector: () => close };
 globalThis.document = {
   createElement: element, dispatchEvent() {},
   querySelector: key => ({ '#learn-lesson-list': list, '#learn-progress-actions': footer, '#learn-lessons-dialog': dialog })[key],
 };
 progress.reset();
 progress.recordTest({ passed: true });
 new LearnController({}).openLessons();
 assert.equal(dialog.open, true);
 assert.match(footer.children[0].textContent, /Passed/);
 assert.equal(list.children.length, 7);
});

test('practising a learned step shows mastery after additional clean completions', t => {
 const original = globalThis.document;
 t.after(() => { globalThis.document = original; progress.reset(); });
 const line = {}, actions = { replaceChildren() {}, append() {} };
 globalThis.document = {
   createElement: () => ({}),
   querySelector: key => key === '#learn-result' ? line : actions,
 };
 progress.reset();
 for (let i = 0; i < 4; i++) progress.recordStep(2, { hints: 0 });
 const c = new LearnController({});
 c.mode = 'practice'; c.practiceStep = 2;
 c.modeUI();
 assert.equal(line.textContent, 'Practice · Learned');
});
