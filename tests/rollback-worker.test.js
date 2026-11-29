const {test}=require('node:test');
const {strict:assert}=require('node:assert');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const worker=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
function go(fetch,cached=new Response('cached 0.5'),{path='/',mode='navigate',source=worker}={}){
 const handlers={};
 const origin='https://example.test';
 const scope={self:{addEventListener:(event,fn)=>handlers[event]=fn},URL,Response,
  location:{origin},caches:{open:async()=>({match:async()=>cached})},fetch};
 vm.runInNewContext(source,scope);
 let response;
 handlers.fetch({request:{url:new URL(path,origin).href,method:'GET',mode,headers:new Headers()},respondWith:r=>response=r});
 return response;
}
test('a connected visit shows the server release, even with 0.5 cached', async()=>{
 let cache;
 const result=await go((_,opts)=>{cache=opts.cache;return new Response('rolled back 0.4')});
 assert.equal(cache,'no-store');
 assert.equal(await result.text(),'rolled back 0.4');
});
test('a disconnected visit still shows the cached release',async()=>{
 assert.equal(await (await go(()=>{throw new TypeError('offline')})).text(),'cached 0.5');
});
test('a transient server failure can use cache but an actual server response does not hide behind it',async()=>{
 assert.equal(await (await go(()=>new Response('unavailable',{status:503}))).text(),'cached 0.5');
 assert.equal((await go(()=>new Response('not found',{status:404}))).status,404);
});
test('versioned boot scripts are cached offline; rollback page scripts bypass the candidate worker',async()=>{
 const never=()=>{throw new Error('unexpected fetch');};
 for(const script of ['app','matcher','catalog','youtube']){
  const candidate=await go(never,new Response('candidate bytes'),
    {path:'/assets/0.6.3/'+script+'.js',mode:'cors'});
  assert.equal(await candidate.text(),'candidate bytes');
  assert.equal(go(never,new Response('not the previous preview script'),{path:'/assets/0.6.1/'+script+'.js',mode:'cors'}),undefined);
  assert.equal(go(never,new Response('not the previous preview script'),{path:'/assets/0.6.2/'+script+'.js',mode:'cors'}),undefined);
  // undefined means the worker didn't intercept the request; the browser goes to the rolled-back server.
  assert.equal(go(never,new Response('not the old script'),{path:'/static/'+script+'.js',mode:'cors'}),undefined);
 }
});

test('YouTube network requests bypass the app service worker',()=>{
 const never=()=>{throw new Error('unexpected fetch');};
 assert.equal(go(never,new Response('never'),{path:'https://www.youtube-nocookie.com/embed/a',mode:'cors'}),undefined);
});
