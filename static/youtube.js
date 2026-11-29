/* Store cue points, not media. All YouTube playback uses the official embed. */
(function(root){
'use strict';
const ID=/^[A-Za-z0-9_-]{11}$/;
const STORE='mm-saved-youtube-v1';
const clean=text=>String(text||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function videoId(value){
  try{
    const u=new URL(value), h=u.hostname;
    if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
    const segments=u.pathname.split('/').filter(Boolean);
    const watchHost=['youtube.com','www.youtube.com','m.youtube.com'].includes(h);
    let id='';
    if(h==='youtu.be'&&segments.length===1)id=segments[0];
    if(watchHost&&u.pathname==='/watch')id=u.searchParams.get('v')||'';
    if(watchHost&&['shorts','embed'].includes(segments[0])&&segments.length===2)id=segments[1];
    return ID.test(id)?id:'';
  }catch{return '';}
}
function segment(input={}){
  if(!input||typeof input!=='object')return null;
  const id=input.url?videoId(input.url):String(input.videoId||'');
  const cue=clean(input.cue), title=String(input.title||'').trim().slice(0,100);
  const asNumber=value=>/^\d{1,5}$/.test(String(value))?Number(value):NaN;
  const start=asNumber(input.start),end=asNumber(input.end);
  if(!ID.test(id)||!cue||cue.length>120||!title||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end-start<5||end-start>20)return null;
  return Object.freeze({id:'yt-'+id+'-'+start+'-'+end,videoId:id,cue,title,start,end,
    type:'video',provider:'youtube',seconds:end-start,
    source:'https://www.youtube.com/watch?'+new URLSearchParams({v:id,t:start+'s'})});
}
function match(items,query){return items.find(item=>item.cue===clean(query))||null;}
function read(storage){
  try{
    const value=JSON.parse(storage.getItem(STORE)||'[]');
    return Array.isArray(value)?value.slice(0,40).map(segment).filter(Boolean):[];
  }catch{return [];}
}
function save(storage,items){storage.setItem(STORE,JSON.stringify(items.slice(0,40)));}
function discover(query){
  const text=String(query||'').trim().slice(0,160);
  return 'https://www.youtube.com/results?'+new URLSearchParams({search_query:text||'movie reaction original audio'});
}
function embed(item,origin){
  return 'https://www.youtube-nocookie.com/embed/'+item.videoId+'?'+new URLSearchParams({
    start:String(item.start),end:String(item.end),controls:'1',playsinline:'1',autoplay:'0',enablejsapi:'1',origin
  });
}
let apiPromise;
function api(win,doc){
  if(win.YT?.Player)return Promise.resolve(win.YT);
  if(!apiPromise)apiPromise=new Promise((resolve,reject)=>{
    const script=doc.createElement('script');
    const previous=win.onYouTubeIframeAPIReady;
    let complete=false;
    const done=(err)=>{
      if(complete)return;
      complete=true;clearTimeout(timer);
      if(win.onYouTubeIframeAPIReady===ready)win.onYouTubeIframeAPIReady=previous;
      if(err){script.remove();reject(err);}else resolve(win.YT);
    };
    function ready(){try{previous?.();}finally{done();}}
    const timer=setTimeout(()=>done(Error('YouTube controls did not load')),7500);
    win.onYouTubeIframeAPIReady=ready;script.async=true;script.src='https://www.youtube.com/iframe_api';
    script.onerror=()=>done(Error('YouTube controls unavailable'));
    doc.head.append(script);
  }).catch(err=>{apiPromise=null;throw err;});
  return apiPromise;
}
function mount(item,frame,{win=root,doc=win.document,report=()=>{}}={}){
  let player,observer,playTimer,closed=false,ready=false,attempted=false,visible=false;
  const label=item.title+' · '+item.seconds+'s on YouTube';
  const manual=()=>report(label+' · Use Play in the YouTube player for sound.');
  const waitForPlay=()=>{
    clearTimeout(playTimer);
    playTimer=setTimeout(()=>{if(!closed)manual();},5500);
  };
  const attempt=()=>{
    if(!closed&&ready&&visible&&!attempted){
      attempted=true;waitForPlay();try{player.playVideo();}catch{clearTimeout(playTimer);manual();}
    }
  };
  if(win.IntersectionObserver){
    observer=new win.IntersectionObserver(entries=>{
      visible=entries.some(e=>e.isIntersecting&&e.intersectionRatio>.5);
      attempt();
    },{threshold:[.5,.51,1]});
    observer.observe(frame);
  }
  const changed=e=>{
    if(closed)return;
    if(e.data===1){clearTimeout(playTimer);attempted=true;report(label);}
    if(e.data===0){clearTimeout(playTimer);report(label+' · Replay or Next');}
  };
  const timer=setTimeout(()=>{if(!closed&&!ready)manual();},9000);
  api(win,doc).then(YT=>{
    if(closed)return;
    player=new YT.Player(frame,{
      events:{
        onReady:e=>{if(!closed){clearTimeout(timer);player=e.target;ready=true;attempt();}},
        onStateChange:changed,
        onAutoplayBlocked:()=>{if(!closed){clearTimeout(playTimer);manual();}},
        onError:()=>{if(!closed){clearTimeout(timer);clearTimeout(playTimer);observer?.disconnect();report('This video cannot play here. Use Original source to open it on YouTube.');}}
      }
    });
  }).catch(()=>{if(!closed)manual();});
  return {
    replay(){
      if(!ready||closed){manual();return false;}
      // seekTo would discard the segment end. Reload the same start and end.
      waitForPlay();
      try{player.loadVideoById({videoId:item.videoId,startSeconds:item.start,endSeconds:item.end});}
      catch{clearTimeout(playTimer);manual();return false;}
      return true;
    },
    destroy(){closed=true;clearTimeout(timer);clearTimeout(playTimer);observer?.disconnect();player?.destroy();}
  };
}
const out={videoId,segment,match,read,save,discover,embed,mount};
if(typeof module==='object'&&module.exports)module.exports=out;else root.MM_YT=out;
})(typeof window==='object'?window:globalThis);
