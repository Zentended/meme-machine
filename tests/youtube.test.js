const test=require('node:test'), assert=require('node:assert/strict');
const yt=require('../static/youtube');
const id='1qNeGSJaQ9Q';
const options={url:'https://www.youtube.com/watch?v='+id,cue:'It’s Alive!',title:'Movieclips',start:140,end:155};
test('validate canonical source and five-to-twenty second range',()=>{
 for(const url of [options.url,'https://youtu.be/'+id,'https://m.youtube.com/shorts/'+id+'?feature=share']){
  const s=yt.segment({...options,url});
  assert.equal(s.videoId,id);assert.equal(s.cue,'its alive');assert.equal(s.seconds,15);
  assert.equal(new URL(s.source).searchParams.get('t'),'140s');
 }
 for(const url of ['https://youtube.com.bad.example/watch?v='+id,'https://youtube.com@bad.example/watch?v='+id,'http://youtu.be/'+id,'https://www.youtube.com/watch?v=garbage','https://www.youtube.com:8080/watch?v='+id])
  assert.equal(yt.segment({...options,url}),null);
 for(const end of [139,144,161,'150.2','',null])assert.equal(yt.segment({...options,end}),null);
 assert.equal(yt.segment({...options,end:145}).seconds,5);
 assert.equal(yt.segment({...options,end:160}).seconds,20);
});
test('discovery sends exact query only to an explicit YouTube link; no API key',()=>{
 const url=new URL(yt.discover('cats & hats'));
 assert.equal(url.origin,'https://www.youtube.com');assert.equal(url.pathname,'/results');
 assert.deepEqual([...url.searchParams],[['search_query','cats & hats']]);
});
test('save round trip keeps exact matching on this device and rejects malformed records',()=>{
 let raw='';const storage={setItem:(k,v)=>{raw=v;},getItem:()=>raw};
 const item=yt.segment(options);yt.save(storage,[item]);const items=yt.read(storage);
 assert.deepEqual(items,[item]);
 assert.equal(yt.match(items,"IT'S alive"),items[0]); assert.equal(yt.match(items,'is it alive'),null);
 raw='{"items":false}';assert.deepEqual(yt.read(storage),[]);
 raw='[null,{}]';assert.deepEqual(yt.read(storage),[]);
});
test('embed keeps native controls, exact parameters and private-mode origin',()=>{
 const url=new URL(yt.embed(yt.segment(options),'https://example.test'));
 assert.equal(url.origin,'https://www.youtube-nocookie.com');
 assert.equal(url.pathname,'/embed/'+id);
 for(const [key,value] of Object.entries({start:'140',end:'155',autoplay:'0',playsinline:'1',controls:'1',enablejsapi:'1',origin:'https://example.test'}))
  assert.equal(url.searchParams.get(key),value);
});
test('waits for majority visibility; replay maintains bounds and old callbacks are ignored',async()=>{
 const trace=[],reports=[];let visibility,handlers,current;
 const win={IntersectionObserver:class{
  constructor(callback){visibility=callback;} observe(){} disconnect(){trace.push('disconnect');}
 },YT:{Player:class{
  constructor(_,opts){current=this;handlers=opts.events;}
  playVideo(){trace.push('play');} loadVideoById(q){trace.push(q);} destroy(){trace.push('destroy');}
 }}};
 const playback=yt.mount(yt.segment(options),{}, {win,report:m=>reports.push(m)});await Promise.resolve();
 handlers.onReady({target:current});
 visibility([{isIntersecting:true,intersectionRatio:.5}]);assert.deepEqual(trace,[]);
 visibility([{isIntersecting:true,intersectionRatio:.7}]);visibility([{isIntersecting:true,intersectionRatio:1}]);
 assert.deepEqual(trace,['play']);
 handlers.onAutoplayBlocked();assert.match(reports.at(-1),/Use Play/);
 handlers.onStateChange({data:1});assert.doesNotMatch(reports.at(-1),/Use Play/);
 handlers.onStateChange({data:0});assert.match(reports.at(-1),/Replay or Next/);
 assert.equal(playback.replay(),true);
 assert.deepEqual(trace.at(-1),{videoId:id,startSeconds:140,endSeconds:155});
 playback.destroy();handlers.onAutoplayBlocked();assert.match(reports.at(-1),/Replay or Next/);
 assert.deepEqual(trace.slice(-2),['disconnect','destroy']);
});
