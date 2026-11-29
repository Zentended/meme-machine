/* Cross-origin requests are mocked here, not evidence of YouTube or Android playback. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.MM_TEST_URL||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const p=await ctx.newPage(),errors=[],frameLoads=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.route('https://www.youtube-nocookie.com/**',route=>{
   frameLoads.push(new URL(route.request().url()));
   return route.fulfill({contentType:'text/html',body:'<button>Native Play</button>'});
  });
  const script=`window.__mmYT={commands:[]};
    window.YT={Player:class{
      constructor(frame,opts){this.frame=frame;this.events=opts.events;window.__mmYT.player=this;setTimeout(()=>this.events.onReady({target:this}),0);}
      playVideo(){window.__mmYT.commands.push('play');this.events.onAutoplayBlocked();}
      loadVideoById(q){window.__mmYT.commands.push(q);this.events.onStateChange({data:1});}
      destroy(){window.__mmYT.commands.push('destroy');this.frame.remove();}
    }};window.onYouTubeIframeAPIReady();`;
  await p.route('https://www.youtube.com/iframe_api',route=>route.fulfill({contentType:'text/javascript',body:script}));
  await p.goto(base);
  const status=t=>p.waitForFunction(t=>document.querySelector('#status').textContent.includes(t),t);
  const type=async text=>{await p.locator('#q').fill(text);await p.locator('#fire').click();};
  await type('we finally got it working');
  await p.waitForFunction(()=>document.querySelector('#stage video')?.currentTime>0.1);
  assert.equal(await p.locator('video').evaluate(v=>v.muted),false);
  assert.equal(frameLoads.length,0);
  await p.locator('#exit').click();
  await p.locator('#q').fill('a new reaction');
  await p.locator('#mode').selectOption('video');
  await type('a new reaction');
  assert.equal(new URL(await p.locator('#youtube-miss').getAttribute('href')).searchParams.get('search_query'),'a new reaction');
  await p.locator('#youtube-setup summary').click();
  await p.locator('#yt-sample').click();
  await status('Use Play in the YouTube player');
  const iframe=p.locator('iframe.youtube-player');
  const box=await iframe.boundingBox();
  assert.ok(box.width>=200&&box.height>=200);
  assert.equal(frameLoads[0].searchParams.get('start'),'140');assert.equal(frameLoads[0].searchParams.get('end'),'155');
  assert.ok(await p.locator('#yt-play-help').isVisible());
  await p.locator('#replay').click();
  assert.deepEqual(await p.evaluate(()=>window.__mmYT.commands.at(-1)),{videoId:'1qNeGSJaQ9Q',startSeconds:140,endSeconds:155});
  await p.evaluate(()=>window.__mmYT.player.events.onStateChange({data:0}));
  await status('Replay or Next');
  await p.locator('#exit').click();
  for(const [id,value] of Object.entries({'yt-cue':'nice work test','yt-title':'Sample','yt-url':'https://youtu.be/1qNeGSJaQ9Q','yt-start':'142','yt-end':'152'}))
    await p.locator('#'+id).fill(value);
  await p.locator('#save-youtube button').click();
  await p.locator('#yt-list').getByText('nice work test').waitFor();
  await p.reload();
  await p.locator('#mode').selectOption('video');await type('Nice work test!');
  await status('Sample');
  assert.equal(new URL(await iframe.getAttribute('src')).searchParams.get('end'),'152');
  await p.locator('#exit').click();
  await p.locator('#random').click();
  assert.equal(await iframe.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: local audible-track playback path, keyless discovery, native-sized embed and fallback, exact replay, save/reload, and old frame cleanup (YouTube simulated).');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
