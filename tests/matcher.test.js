const { test } = require('node:test');
const { strict: assert } = require('node:assert');
global.window = {};
require('../static/catalog');
const { rank, pick } = require('../static/matcher');
const catalog=window.MM_CATALOG;
const first=(q,mode='auto')=>rank(q,mode,catalog).items[0].id;
test('language maps to the intended moment, ignoring case and punctuation',()=>{
 assert.equal(first('We FINALLY got it working!!'),'eagle');
 assert.equal(first('Our first build just passed'),'step');
 assert.equal(first('Let’s go!'),'lift');
 assert.equal(first('we did it','gif'),'landing-gif');
});
test('unrelated or negative prompts are not passed off as a match',()=>{
 assert.equal(rank('That was awkward','auto',catalog).matched,false);
 assert.equal(rank('The fix never worked','auto',catalog).matched,false);
 assert.equal(rank('Something failed but it finally works','auto',catalog).items[0].id,'eagle');
});
test('formats, fallback, and no repeat random',()=>{
 assert.equal(rank('', 'gif', catalog).items.length,2);
 assert.equal(rank('', 'video', catalog).items.length,3);
 assert.equal(rank('quokka dances','auto',catalog).matched,false);
 assert.equal(pick(catalog,'eagle',()=>0).id,'step');
});
// Satori's adversarial phrase suite: document current behavior before changing matching.
test('Satori baseline and paraphrase cases',()=>{
 assert.equal(first('we finally got it working'),'eagle');
 assert.equal(first('it is a small step'),'step');
 assert.equal(first('one small step for man'),'step');
 assert.equal(first('we have liftoff'),'lift');
});
test('unmatched speech must be distinguishable from a catalog fallback',()=>{
 for(const phrase of ['the weather is ordinary today','Houston, we have a problem','just checking in']){
   const result=rank(phrase,'auto',catalog);
   assert.equal(result.matched,false,phrase);
 }
});
test('two matches have a deterministic winner',()=>{
 const phrase='we finally got it working and now we have liftoff';
 assert.equal(first(phrase),'eagle');
});
test('negated and repeated phrases do not create misleading local matches',()=>{
 for(const phrase of ["don't launch","do not even consider launch","I am not even remotely excited","we aren't ready","never send it"]){
  const r=rank(phrase,'auto',catalog);assert.equal(r.matched,false,phrase);assert.equal(r.suppressed,true,phrase);
 }
 assert.equal(first("don't launch yet, but now let's go"),'lift');
 assert.equal(first('not only ready, but excited'),'lift');
 const r=rank('one small step','auto',catalog);
 assert.deepEqual(r.items.map(item=>item.id),['step']);
});
