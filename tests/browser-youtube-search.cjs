/* In-app search and playback UI exercised with simulated Google API/iframe. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.MM_TEST_URL||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:412,height:915},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const p=await ctx.newPage(),requests=[],errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.route('**/static/config.js',r=>r.fulfill({body:'window.MM_CONFIG={youtubeSearchEnabled:true};',contentType:'text/javascript'}));
  await p.route('https://developers.google.com/**',r=>r.fulfill({status:204}));
  await p.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:'<button>Native Play</button>'}));
  await p.route('https://www.youtube.com/iframe_api',r=>r.fulfill({contentType:'text/javascript',body:`window.YT={Player:class{
   constructor(frame,opts){this.frame=frame;setTimeout(()=>opts.events.onReady({target:this}),0);this.events=opts.events;}
   playVideo(){this.events.onStateChange({data:1});} destroy(){this.frame.remove();}
  }};window.onYouTubeIframeAPIReady();`}));
  let code=200;
  await p.route('**/api/youtube-search',r=>{
   requests.push({method:r.request().method(),params:r.request().postDataJSON()});
   return r.fulfill({status:code,json:{items:[
    {videoId:'xyZ4QQHK02Q',title:'Longer workout',channel:'Example',seconds:107},
    {videoId:'1qNeGSJaQ9Q',title:'Fast oddball reaction!',channel:'Example',seconds:13},
    {videoId:'a123456789b',title:'Uncertain length',seconds:null}
   ]}});
  });
  const type=async text=>{await p.locator('#q').fill(text);await p.locator('#fire').click();};
  const status=t=>p.waitForFunction(t=>document.querySelector('#status').textContent.includes(t),t);
  await p.goto(base);await p.locator('#mode').selectOption('video');
  await type("It's alive!");
  await p.locator('iframe.youtube-player').waitFor();
  assert.equal(new URL(await p.locator('iframe').getAttribute('src')).searchParams.get('start'),'140');
  assert.equal(requests.length,0);
  await p.locator('#exit').click();
  await type('fast oddball reaction');await status('13s on YouTube');
  const frame=p.locator('iframe.youtube-player');
  assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('end'),'13');
  assert.deepEqual(requests,[{method:'POST',params:{q:'fast oddball reaction'}}]);
  await p.locator('#exit').click();
  assert.match((await p.locator('#youtube-result-list li').allTextContents()).join('|'),/^Longer workout.*\|Fast oddball reaction/m);
  await type('unrelated query');await status('Pick a clip');
  assert.equal(await frame.count(),0);
  await p.getByRole('button',{name:'Set cue'}).click();
  assert.equal(await p.locator('#yt-url').inputValue(),'https://www.youtube.com/watch?v=xyZ4QQHK02Q');
  assert.equal(await p.locator('#yt-start').inputValue(),'');
  code=429;await type('another interesting clip');await status('reached its limit');
  assert.equal(await p.locator('#try-youtube').isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log('PASS: exact saved sample, live search request, metadata-gated auto play, retained result order, longer video cue and quota fallback (YouTube mocked).');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
