const {test}=require('node:test');
const {strict:assert}=require('node:assert');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
function fixture({key='',online=true,deferVoice=false,play=async()=>{},fetch=()=>{throw Error('Unexpected network request')}}={}){
 class Element {
  value='';hidden=false;checked=false;children=[];attrs={};listeners={};
  classList={contains:()=>false,toggle:()=>{}};
  querySelector(name){return this.children.find(n=>n.tag===name)}
  append(n){this.children.push(n)}
  replaceChildren(){this.children=[]}
  setAttribute(a,v){this.attrs[a]=v}
  hasAttribute(a){return a in this.attrs}
  removeAttribute(a){delete this.attrs[a]}
  addEventListener(a,fn){this.listeners[a]=fn}
  paused=true;duration=13;
  focus(){} load(){} pause(){this.paused=true} play(){return play(this)}
 }
 const e={};
 const get=id=>e[id]??(e[id]=new Element());
 const stage=get('stage');
 const recognitions=[]; const words='one small step';
 const window={MM_CONFIG:{giphyClientKey:key},addEventListener(){},
  SpeechRecognition:class{
    start(){recognitions.push(this);this.onstart();if(!deferVoice){this.result(words);this.onend();}}
    result(transcript){this.onresult({results:[[{transcript}]]});}
    abort(){this.onerror({error:'aborted'});}
  }};
 const context=vm.createContext({window,navigator:{onLine:online},URL,URLSearchParams,AbortController,fetch,setTimeout,clearTimeout,matchMedia:()=>({matches:false}),document:{body:new Element(),getElementById:get,createElement:tag=>Object.assign(new Element(),{tag}),addEventListener(){}}});
 for(const file of ['catalog.js','matcher.js','app.js'])vm.runInContext(readFileSync(join(__dirname,'..','static',file),'utf8'),context);
 const search=(text,mode='video')=>{get('q').value=text;get('mode').value=mode;get('ask').listeners.submit({preventDefault(){}})};
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 return {get,search,settle,recognitions,media:()=>stage.children[0],status:()=>get('status').textContent};
}
test('exact video and GIF prompts map to distinct media; mock voice runs the search without another tap',()=>{
 const f=fixture();
 for(const [q,mode,media] of [['one small step','video','one-small-step.mp4'],['we finally got it working','video','eagle-has-landed.mp4'],['let’s go','video','liftoff.mp4'],['we did it','gif','landing.gif']]){
  f.search(q,mode);assert.ok(f.media().src.endsWith(media),q);
 }
 f.get('mode').value='video';f.get('mic').onclick();assert.ok(f.media().src.endsWith('one-small-step.mp4'));
});
test('unmatched and explicitly negated requests stay silent, including after a real match',()=>{
 const f=fixture();
 f.search('we finally got it working');assert.ok(f.media());
 f.search('that was awkward');assert.equal(f.media(),undefined);
 assert.match(f.status(),/No matching starter/);
 f.get('next').onclick();assert.equal(f.media(),undefined);
 f.search("don't launch",'auto');assert.equal(f.media(),undefined);
 assert.match(f.status(),/Staying quiet/);
 f.get('random').onclick();assert.ok(f.media());
});
test('unmatched GIF goes directly to GIPHY in order, with badge and unmodified media URL',async()=>{
 const requested=[];
 const response=['a','b'].map(id=>({id,url:'https://giphy.com/gifs/'+id,images:{fixed_width:{url:'https://media.giphy.com/'+id+'.gif?cid=original'}}}));
 const f=fixture({key:'fakeBrowserKey123',fetch:async u=>{requested.push(u);return {ok:true,json:async()=>({data:response})}}});
 f.search('cheeseburgers & fries','gif');await f.settle();
 assert.equal(requested.length,1);assert.equal(requested[0].origin,'https://api.giphy.com');
 assert.equal(requested[0].searchParams.get('q'),'cheeseburgers & fries');
 assert.equal(f.media().src,'https://media.giphy.com/a.gif?cid=original');
 assert.equal(f.get('stage').children[1].alt,'Powered by GIPHY');
 f.get('next').onclick();assert.equal(f.media().src,'https://media.giphy.com/b.gif?cid=original');
 f.search('one small step','video');await f.settle();assert.equal(requested.length,1);
});
test('provider failure, empty results and offline mode stay quiet',async()=>{
 const f=fixture({key:'fakeBrowserKey123',fetch:async()=>{throw Error('network test')}});
 f.search('that was awkward','gif');await f.settle();assert.match(f.status(),/Live GIF search unavailable/);
 let network=0;const o=fixture({key:'fakeBrowserKey123',online:false,fetch:()=>{network++;throw Error('offline')}});
 o.search('that was awkward','gif');await o.settle();assert.equal(network,0);assert.match(o.status(),/Staying quiet/);assert.equal(o.media(),undefined);
 const empty=fixture({key:'fakeBrowserKey123',fetch:async()=>({ok:true,json:async()=>({data:[]})})});
 empty.search('that was awkward','gif');await empty.settle();assert.equal(empty.media(),undefined);assert.match(empty.status(),/Staying quiet/);
});
const blocked=()=>Object.assign(new Error('gesture required'),{name:'NotAllowedError'});
test('blocked sound is recoverable in the player and metadata cannot hide it',async()=>{
 let allowed=false;
 const f=fixture({play:async node=>{
  if(!allowed)throw blocked();
  node.paused=false;node.onplaying();
 }});
 f.search('one small step');const node=f.media();
 await f.settle();assert.equal(f.get('play-sound').hidden,false);
 assert.equal(f.get('player-actions').hidden,false);
 node.onloadedmetadata();assert.match(f.status(),/13.0s · Tap play for sound/);
 allowed=true;f.get('play-sound').onclick();await f.settle();
 assert.equal(f.get('play-sound').hidden,true);assert.doesNotMatch(f.status(),/Tap play/);
 node.currentTime=9;f.get('replay').onclick();assert.equal(node.currentTime,0);
});
test('old play promise and error cannot alter a replacement of the same catalog item', async()=>{
 let reject;let calls=0;
 const f=fixture({play:node=>{
  if(calls++===0)return new Promise((_,r)=>reject=r);
  node.paused=false;node.onplaying();return Promise.resolve();
 }});
 f.search('one small step');const first=f.media();
 f.search('one small step');const second=f.media();assert.notEqual(second,first);
 reject(blocked());first.onerror();await f.settle();
 assert.equal(f.media(),second);assert.equal(f.get('play-sound').hidden,true);
});
test('metadata rejects videos outside the allowed duration',()=>{
 const f=fixture();f.search('launch');const node=f.media();
 node.duration=4.9;node.onloadedmetadata();assert.equal(f.media(),undefined);
 assert.match(f.status(),/outside 5–20 seconds/);
});
test('typed input and Random supersede late recognizer callbacks',()=>{
 const f=fixture({deferVoice:true});const mic=f.get('mic');
 mic.onclick();const [first]=f.recognitions;
 f.get('q').value='we finally got it working';f.get('q').listeners.input();
 first.result('launch');first.onend();assert.equal(f.get('q').value,'we finally got it working');
 f.search(f.get('q').value);assert.match(f.status(),/Eagle/);
 mic.onclick();const second=f.recognitions[1];f.get('random').onclick();const current=f.status();
 second.onerror({error:'network'});second.onstart();assert.equal(f.status(),current);
 assert.equal(mic.attrs['aria-pressed'],'false');
});
test('cancel then restart has a single current recognizer',()=>{
 const f=fixture({deferVoice:true});f.get('mode').value='video';const mic=f.get('mic');
 mic.onclick();const [first]=f.recognitions;
 mic.onclick();mic.onclick();const second=f.recognitions[1];
 first.result('launch');first.onend();assert.equal(mic.attrs['aria-pressed'],'true');
 second.result('one small step');second.result('launch');second.onend();
 assert.match(f.status(),/One small step/);assert.equal(mic.attrs['aria-pressed'],'false');
});
test('a superseded provider response cannot replace a newer result',async()=>{
 let finish;
 const f=fixture({key:'fakeBrowserKey123',fetch:()=>new Promise(resolve=>finish=resolve)});
 f.search('test unexpected provider phrase','gif');f.search('launch');
 finish({ok:true,json:async()=>({data:[{id:'later',url:'https://giphy.com/gifs/later',images:{fixed_width:{url:'https://media.giphy.com/later.gif'}}}]})});
 await f.settle();assert.match(f.media().src,/liftoff.mp4$/);assert.equal(f.get('fire').hasAttribute('aria-busy'),false);
});
test('starting a mic session cancels an existing search and ignores its late results',async()=>{
 let finish;
 const f=fixture({key:'fakeBrowserKey123',deferVoice:true,fetch:()=>new Promise(resolve=>finish=resolve)});
 f.search('look up a reaction','gif');f.get('mic').onclick();assert.equal(f.status(),'Listening…');
 finish({ok:false});await f.settle();assert.equal(f.status(),'Listening…');
 f.get('mode').value='video';f.recognitions[0].result('launch');assert.match(f.media().src,/liftoff.mp4$/);
});
test('an explicitly requested Next can browse starter alternatives without treating them as matches',()=>{
 const f=fixture();
 f.search('one small step');assert.ok(f.media().src.endsWith('one-small-step.mp4'));
 f.get('player-next').onclick();assert.notEqual(f.media().src.split('/').pop(),'one-small-step.mp4');
 assert.match(f.status(),/Starter catalog · browsing/);
});
