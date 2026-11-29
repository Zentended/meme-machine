(function(root){
  'use strict';
  const clean=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const negative=/\b(not working|didnt work|doesnt work|wont work|never worked|not fixed|failed|failure|broke|broken|awkward|disappointing|facepalm|sad|angry|awful|hate)\b/;
  const negator=/^(?:not|never|no|dont|didnt|wont|doesnt|isnt|wasnt|arent|werent|cant|cannot|shouldnt|wouldnt|couldnt|havent|hasnt)$/;
  // Find each occurrence inside its clause. A negated mention does not cancel a
  // second, affirmative mention after punctuation or an explicit contrast.
  function occurrences(text,key){
    const parts=key.split(' ');
    let positive=0,suppressed=false;
    for(const clause of text.split(/[.!?,;:\n]|\b(?:but|however|then|although|yet)\b/i)){
      const words=clean(clause).split(' ');
      for(let i=0;i<=words.length-parts.length;i++){
        if(!parts.every((w,j)=>w===words[i+j]))continue;
        const left=words.slice(Math.max(0,i-6),i);
        if(left.some((w,j)=>negator.test(w)&&!(w==='not'&&left[j+1]==='only')))suppressed=true;
        else positive++;
      }
    }
    return {positive,suppressed};
  }
  function rank(input,mode,catalog){
    const raw=String(input||'').trim(), q=clean(raw);
    const pool=catalog.filter(item=>mode==='auto'||item.type===mode);
    if(!q) return {items:pool,matched:false,defaulted:!raw};
    let suppressed=false;
    const rows=pool.map(item=>{
      let best=0,hits=0;
      for(const phrase of item.phrases){
        const key=clean(phrase), count=occurrences(raw,key);
        suppressed||=count.suppressed;
        if(count.positive){
          hits++;best=Math.max(best,q===key?35:key.split(' ').length*8);
        }
      }
      return {item,score:best+Math.min(hits,3)+(best>0&&item.type==='video'?.5:0)};
    }).filter(x=>x.score>0);
    if(!rows.length || (negative.test(q) && !/\b(finally (?:fixed|got|works)|now (?:fixed|works)|then it worked)\b/.test(q))) return {items:pool,matched:false,defaulted:false,suppressed};
    rows.sort((a,b)=>b.score-a.score);
    return {items:rows.map(x=>x.item),matched:true,defaulted:false};
  }
  function pick(pool,previous,random=Math.random){
    const candidates=pool.length>1?pool.filter(item=>item.id!==previous):pool;
    return candidates[Math.floor(random()*candidates.length)];
  }
  const api={clean,rank,pick};
  if(typeof module==='object'&&module.exports)module.exports=api; else root.MM_MATCH=api;
})(typeof window==='object'?window:globalThis);
