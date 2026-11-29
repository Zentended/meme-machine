'use strict';
(() => {
const $=id=>document.getElementById(id);
const catalog=window.MM_CATALOG, match=window.MM_MATCH, yt=window.MM_YT;
const sample=yt?.segment({videoId:'1qNeGSJaQ9Q',cue:"it's alive",title:"It's Alive! · Frankenstein (Movieclips)",start:140,end:155});
let savedYouTube=[],youtubePlayback=null;
if(yt){try{savedYouTube=yt.read(localStorage);}catch{}}
const gifKey=window.MM_CONFIG?.giphyClientKey||'';
const screen=$('screen'), stage=$('stage');
let results=[],index=0,current=null,objectUrl=null,request=null,round=0,localQueue=false;
let activeNode=null, recognition=null, installEvent=null, queueLabel='', matchedCount=0;
const say=message=>{$('status').textContent=message;};
const mode=()=>$('mode').value;
try{$('full').checked=localStorage.getItem('mm-full')!=='false';}catch{}
function setExpanded(expanded,restore=false){
  const was=screen.classList.contains('expanded');
  screen.classList.toggle('expanded',expanded);
  document.body.classList.toggle('expanded',expanded);
  $('exit').hidden=!expanded;
  if(expanded&&!was) $('exit').focus({preventScroll:true});
  if(!expanded&&was&&restore) $('fire').focus({preventScroll:true});
}
function stopMedia(){
  const old=stage.querySelector('video');
  activeNode=null;
  youtubePlayback?.destroy();youtubePlayback=null;
  $('yt-play-help').hidden=true;$('yt-open').removeAttribute('href');
  $('play-sound').hidden=true;$('play-sound').onclick=null;
  if(old){old.pause();old.removeAttribute('src');old.load();}
  stage.replaceChildren();
  $('player-actions').hidden=true;
  $('replay').hidden=true;
  $('share').disabled=true;
  $('credit').hidden=true;
  current=null;
}
function showYouTube(item){
  if(!navigator.onLine){setExpanded(false,true);say('Saved YouTube reactions need internet. Starter reactions work offline.');return;}
  const frame=document.createElement('iframe');
  activeNode=frame;
  frame.className='youtube-player';frame.title=item.title;
  frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen=true;
  frame.referrerPolicy='strict-origin-when-cross-origin';
  frame.src=yt.embed(item,window.location.origin);
  stage.append(frame);
  $('yt-play-help').hidden=false;$('yt-open').href=item.source;
  $('player-actions').hidden=false;$('replay').hidden=false;
  $('share').disabled=false;$('credit').hidden=false;$('source').href=item.source;
  $('credit-name').textContent=' · YouTube';
  setExpanded($('full').checked);
  say(item.title+' · Loading YouTube…');
  youtubePlayback=yt.mount(item,frame,{report:message=>{if(activeNode===frame)say(message);}});
}
function show(item, label=''){
  if(!item)return;
  stopMedia(); current=item;
  if(item.provider==='youtube'){showYouTube(item);return;}
  const video=item.type==='video'; const node=document.createElement(video?'video':'img');
  activeNode=node;
  const isActive=()=>activeNode===node;
  const prefix=label ? label+' · ' : '';
  const title=prefix+item.title;
  let durationLabel='';
  const recovery=$('play-sound');
  const showStatus=()=>say(title+durationLabel+(recovery.hidden?'':' · Tap play for sound'));
  const tryPlay=()=>{
    if(!isActive())return;
    node.muted=false;
    node.play().catch(error=>{
      if(!isActive()||!node.paused)return;
      if(error?.name==='AbortError')return;
      if(error?.name==='NotSupportedError'){
        stopMedia();setExpanded(false,true);say('Could not play this video. Try Next or another file.');return;
      }
      recovery.hidden=false;showStatus();
    });
  };
  if(video){
    recovery.onclick=tryPlay;
    node.onplaying=()=>{
      if(!isActive())return;
      recovery.hidden=true;showStatus();
    };
    node.controls=true;node.playsInline=true;node.preload='auto';node.muted=false;
    if(item.poster)node.poster=item.poster;
    node.onloadedmetadata=()=>{
      if(!isActive())return;
      if(!Number.isFinite(node.duration)||node.duration<5||node.duration>20){
        stopMedia();setExpanded(false,true);
        say('That video is outside 5–20 seconds. Choose another clip.');return;
      }
      durationLabel=' · '+node.duration.toFixed(1)+'s';showStatus();
    };
    node.onended=()=>{if(isActive())say(title+' · Replay or Next');};
  } else node.alt=item.title;
  node.onerror=()=>{if(isActive()){stopMedia();setExpanded(false,true);say('Could not play this media. Try Next or another file.');}};
  node.src=item.url;
  stage.append(node);
  if(item.provider==='giphy'){
    const badge=document.createElement('img');
    badge.className='giphy-mark';badge.alt='Powered by GIPHY';
    badge.src='/static/icons/powered-by-giphy.png';stage.append(badge);
  }
  $('player-actions').hidden=false;
  $('replay').hidden=!video;
  $('share').disabled=!item.source;
  if(item.source){
    $('credit').hidden=false;$('source').href=item.source;
    $('credit-name').textContent=item.credit?' · '+item.credit:'';
  }
  setExpanded($('full').checked);
  say(title);
  if(video)tryPlay();
}
function nextRound(){
  cancelVoice();
  $('try-youtube').hidden=true;
  round++;if(request)request.abort();request=null;
  $('fire').removeAttribute('aria-busy');
  return round;
}
function releaseFile(){
  if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
}
function queue(items,n=0,label='',related=items.length){
  results=items;index=n;queueLabel=label;matchedCount=related;
  if(items.length)show(items[n],label);
  else{stopMedia();setExpanded(false,true);say('No media found for this format.');}
}
function safeHttps(value,hosts){
  try{const u=new URL(value);return u.protocol==='https:'&&hosts.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))?value:'';}catch{return '';}
}
async function provider(query,ticket){
  const controller=new AbortController(); request=controller;
  const timer=setTimeout(()=>controller.abort(),2800);
  try{
    const url=new URL('https://api.giphy.com/v1/gifs/search');
    url.search=new URLSearchParams({api_key:gifKey,q:query,limit:'12',rating:'pg-13'});
    const res=await fetch(url,{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
    if(!res.ok)throw Error('Provider unavailable');
    const body=await res.json();
    if(ticket!==round)return [];
    return (Array.isArray(body.data)?body.data:[]).flatMap(x=>{
      const media=safeHttps(x?.images?.fixed_width?.url||x?.images?.original?.url,['giphy.com']);
      const source=safeHttps(x?.url,['giphy.com']);
      return media&&source?[{id:'giphy-'+x.id,type:'gif',title:x.title||'Reaction GIF',url:media,source,credit:'Powered by GIPHY',provider:'giphy'}]:[];
    });
  } finally {clearTimeout(timer);if(request===controller)request=null;}
}
async function search(){
  const ticket=nextRound(), query=$('q').value.trim(), selected=mode();
  const ranked=match.rank(query,selected,catalog);
  localQueue=false;
  const saved=selected!=='gif'&&yt?.match(savedYouTube,query);
  if(saved){queue([saved]);releaseFile();return;}
  if(ranked.matched){
    // Search itself never plays these alternatives; only an explicit Next can.
    const rest=match.rank('',selected,catalog).items.filter(it=>!ranked.items.includes(it));
    queue([...ranked.items,...rest],0,'',ranked.items.length);releaseFile();return;
  }
  if(ranked.defaulted){queue(ranked.items);releaseFile();return;}
  results=[];stopMedia();releaseFile();setExpanded(false,true);
  if(ranked.suppressed||!/[a-z0-9]/.test(match.clean(query))){
    say('No matching reaction. Staying quiet.');return;
  }
  if(selected!=='gif'&&yt&&navigator.onLine){
    $('youtube-miss').href=yt.discover(query);$('try-youtube').hidden=false;
  }
  if(selected==='video'){
    say(navigator.onLine&&yt?'No matching starter video. You can search on YouTube.':'No matching starter video.');return;
  }
  if([...query].length>50||!gifKey||!navigator.onLine){
    say('No matching reaction. Staying quiet.');return;
  }
  $('fire').setAttribute('aria-busy','true');say('Looking for a reaction…');
  try{
    const items=await provider(query,ticket);
    if(ticket!==round)return;
    if(items.length)queue(items);
    else say('No matching reaction. Staying quiet.');
  } catch {
    if(ticket===round)say('Live GIF search unavailable. No reaction played.');
  } finally {if(ticket===round)$('fire').removeAttribute('aria-busy');}
}
function next(){
  cancelVoice();
  if($('fire').hasAttribute('aria-busy'))return;
  if(!results.length||localQueue){search();return;}
  if(results.length<2){show(results[0],queueLabel);return;}
  index=(index+1)%results.length;show(results[index],index>=matchedCount?'Starter catalog · browsing':queueLabel);
}
function random(){
  nextRound();localQueue=false;
  const pool=match.rank('',mode(),catalog).items;
  const chosen=match.pick(pool,current?.id);
  queue(pool,chosen?pool.indexOf(chosen):0);releaseFile();
}
$('ask').addEventListener('submit',e=>{e.preventDefault();search();});
$('q').addEventListener('input',()=>{
  if(yt)$('youtube-search').href=yt.discover($('q').value);
  if(recognition||request){nextRound();say('Ready to search your typed request.');}
});
$('q').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();search();}});
$('mode').onchange=()=>{if(recognition){cancelVoice();say('Ready to search in this format.');}if(current||$('fire').hasAttribute('aria-busy'))search();};
$('full').onchange=()=>{
  try{localStorage.setItem('mm-full',String($('full').checked));}catch{}
  if(current)setExpanded($('full').checked);
};
$('exit').onclick=()=>setExpanded(false,true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')setExpanded(false,true);});
$('next').onclick=next;$('player-next').onclick=next;$('random').onclick=random;
$('replay').onclick=()=>{if(youtubePlayback){youtubePlayback.replay();return;}const node=stage.querySelector('video');if(node){node.currentTime=0;$('play-sound').onclick?.();}};
$('file').onchange=()=>{
  const file=$('file').files?.[0];if(!file)return;
  $('file').value='';
  const gif=file.type==='image/gif'||/\.gif$/i.test(file.name);
  if(!gif&&!file.type.startsWith('video/')&&!/\.(mp4|webm|mov|m4v)$/i.test(file.name)){say('Choose a GIF or video file.');return;}
  nextRound(); stopMedia();releaseFile();objectUrl=URL.createObjectURL(file);localQueue=true;
  queue([{id:'local',url:objectUrl,type:gif?'gif':'video',title:file.name}]);
};
$('share').onclick=async()=>{
  if(!current?.source)return;
  try{
    if(navigator.share)await navigator.share({title:current.title,url:current.source});
    else if(navigator.clipboard){await navigator.clipboard.writeText(current.source);say('Original source link copied.');}
    else say('Use the Original source link to share.');
  }catch(e){if(e.name!=='AbortError')say('Use the Original source link to share.');}
};
function clearVoice(r){
  if(recognition!==r)return false;
  recognition=null;$('mic').setAttribute('aria-pressed','false');
  return true;
}
function cancelVoice(){
  const r=recognition;
  if(r&&clearVoice(r)){try{r.abort();}catch{}}
}
$('mic').onclick=()=>{
  if(recognition){cancelVoice();say('Voice cancelled.');return;}
  const Voice=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Voice){$('q').focus();say('In-app voice isn’t available here. Try your keyboard microphone.');return;}
  nextRound();results=[];localQueue=false;stopMedia();releaseFile();setExpanded(false);
  const r=new Voice(); recognition=r;r.lang='en-US';r.interimResults=false;r.continuous=false;
  r.onstart=()=>{
    if(recognition!==r)return;
    $('mic').setAttribute('aria-pressed','true');say('Listening…');
  };
  r.onresult=e=>{
    if(!clearVoice(r))return;
    const words=e.results?.[e.resultIndex||0]?.[0]?.transcript?.trim();
    if(!words){say('I didn’t catch that. Try again or type it.');return;}
    $('q').value=words.slice(0,160);if(yt)$('youtube-search').href=yt.discover(words);search();
  };
  r.onerror=e=>{
    if(!clearVoice(r))return;
    if(e.error!=='aborted')say('Voice unavailable ('+e.error+'). Try your keyboard microphone.');
    else say('Voice cancelled.');
  };
  r.onend=()=>{if(clearVoice(r))say('I didn’t catch that. Try again or type it.');};
  try{r.start();}catch{if(clearVoice(r))say('Couldn’t start voice. Try your keyboard microphone.');}
};
if(yt){
  const msg=text=>{$('yt-message').textContent=text;};
  const renderSaved=()=>{
    $('yt-list').replaceChildren();
    for(const item of savedYouTube){
      const row=document.createElement('li');
      const label=document.createElement('span');label.textContent=item.cue+' · '+item.seconds+'s ';
      const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';
      remove.setAttribute('aria-label','Remove '+item.cue);
      remove.onclick=()=>persist(savedYouTube.filter(other=>other.cue!==item.cue),'Removed.');
      row.append(label);row.append(remove);$('yt-list').append(row);
    }
  };
  function persist(items,message){
    try{yt.save(localStorage,items);}catch{msg('This browser could not save the reaction.');return false;}
    savedYouTube=items;renderSaved();msg(message);return true;
  }
  $('youtube-search').href=yt.discover($('q').value);
  $('save-youtube').addEventListener('submit',e=>{
    e.preventDefault();
    const item=yt.segment({cue:$('yt-cue').value,url:$('yt-url').value,title:$('yt-title').value,start:$('yt-start').value,end:$('yt-end').value});
    if(!item){msg('Use a YouTube video link, a phrase and a 5–20 second time range.');return;}
    const others=savedYouTube.filter(other=>other.cue!==item.cue);
    if(others.length>=40){msg('Remove a saved reaction first (40 maximum).');return;}
    persist([item,...others],'Saved on this device. Say or type the exact phrase and use AUTO or VIDEO.');
  });
  if(sample)$('yt-sample').onclick=()=>{
    nextRound();localQueue=false;queue([sample]);releaseFile();
  };
  renderSaved();
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').textContent='Install Meme Machine';});
window.addEventListener('appinstalled',()=>{installEvent=null;$('install').hidden=true;});
if(matchMedia('(display-mode: standalone)').matches)$('install').hidden=true;
$('install').onclick=async()=>{
  if(!installEvent){say('In Android Chrome, open ⋮ and choose Install app or Add to Home screen.');return;}
  try{const e=installEvent;installEvent=null;await e.prompt();
    if((await e.userChoice).outcome==='accepted')say('Installation requested.');
  }catch{say('Use your browser menu to install.');}
};
if('serviceWorker' in navigator&&isSecureContext){
  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}),{once:true});
}
})();
