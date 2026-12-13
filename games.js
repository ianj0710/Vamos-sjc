(() => {
  'use strict';
  const titles = {cards:'Flashcards', match:'Match pairs', space:'Space game', spell:'Spell it'};
  const language = {es:'Spanish', en:'English'};
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const norm = value => value.normalize('NFC').toLocaleLowerCase().trim().replace(/[’‘]/g,"'").replace(/[¿¡]/g,'').replace(/[.?!]+$/,'').replace(/\s+/g,' ');
  const unaccent = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const shuffle = source => {
    const copy = [...source];
    for (let i=copy.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [copy[i],copy[j]]=[copy[j],copy[i]];
    }
    return copy;
  };
  let closePrevious = () => {};
  window.playActivity = (mode, cards, direction, onExit, onMiss) => {
    closePrevious();
    const root = document.getElementById('activity');
    const q = direction === 'en' ? 'en' : 'es';
    const a = q === 'en' ? 'es' : 'en';
    const deck = shuffle(cards.filter(c => typeof c.es === 'string' && typeof c.en === 'string' && c.es.trim() && c.en.trim()));
    const missed = new Set();
    let at=0, correct=0, answered=false, lane=0, choices=[], stage='play', pool=deck, chosen=null, pairs=0, errors=0, matchStarted=0;
    let timer, keyboard;
    const clear = () => {
      clearInterval(timer);
      if(keyboard) document.removeEventListener('keydown',keyboard);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      root.onclick=null;
      root.onsubmit=null;
    };
    closePrevious=clear;
    const miss = card => { missed.add(card); if(onMiss) onMiss(card); };
    const btn=(act,label,cl='')=>'<button type="button" class="vg-btn '+cl+'" data-act="'+act+'">'+label+'</button>';
    const time = ms => Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
    function frame(body, meta=''){
      root.innerHTML='<section class="vg-shell"><div class="vg-head"><div><span class="vg-kicker">'+language[q]+' to '+language[a]+'</span><h2>'+titles[mode]+'</h2></div>'+btn('exit','Close activity','vg-quiet')+'</div>'+(meta?'<p class="vg-meta">'+meta+'</p>':'')+body+'</section>';
    }
    function summary() {
      if(mode==='space'||mode==='match')classroom.record('games');
      stage='done'; clearInterval(timer);
      const result=mode==='match'?pairs+(pairs===1?' pair':' pairs')+' matched · '+errors+' incorrect '+(errors===1?'attempt':'attempts')+' · '+time(Date.now()-matchStarted):mode==='cards'?correct+' of '+pool.length+' marked as known':correct+' of '+pool.length+' correct';
      frame('<div class="vg-finish"><h3>Round complete</h3><p>'+result+'</p><div class="vg-actions">'+(missed.size?btn('retry','Practise '+missed.size+' missed '+(missed.size===1?'card':'cards'),'vg-primary'):'')+btn('again','Play again')+btn('exit','Back to set')+'</div></div>');
      root.querySelector('.vg-finish button').focus();
    }
    function advance() {
      at++; answered=false;
      if(at>=pool.length) return summary();
      render();
    }
    function render(){
      const card=pool[at];
      if(!card) { frame('<p>Add a card with both a Spanish and an English side to start.</p>'); return; }
      const meta='Card '+(at+1)+' of '+pool.length;
      if(mode==='cards'){
        frame('<button class="vg-flip" type="button" data-act="flip"><span>'+language[answered?a:q]+'</span><strong>'+escape(card[answered?a:q])+'</strong><small>'+(answered?'Show prompt':'Reveal answer')+'</small></button><div class="vg-actions">'+(answered?btn('miss','Practise again')+btn('know','Got it','vg-primary'):'')+(('speechSynthesis' in window)?btn('audio','Listen in Spanish','vg-quiet'):'')+'</div>',meta);
        root.querySelector('[data-act="'+(answered?'know':'flip')+'"]').focus({preventScroll:true});
      } else if(mode==='spell'){
        frame('<h3 class="vg-prompt">'+escape(card[q])+'</h3><form class="vg-form"><label for="vg-answer">Type the '+language[a]+'</label><input id="vg-answer" autocomplete="off" autocapitalize="off" spellcheck="false" required lang="'+a+'">'+(a==='es'?'<div class="vg-accents">' + Array.from('áéíóúüñ¿¡').map(ch=>btn('accent',ch)).join('')+'</div>':'')+'<button class="vg-btn vg-primary" type="submit">Check answer</button></form><div class="vg-feedback" aria-live="polite"></div>',meta);
        root.querySelector('input').focus({preventScroll:true});
      } else if(mode==='space'){
        const distractors=shuffle(deck.filter(x=>norm(x[q])!==norm(card[q])&&norm(x[a])!==norm(card[a])));
        const used=new Set([norm(card[a])]); choices=[card];
        for(const x of distractors){if(!used.has(norm(x[a]))) {choices.push(x);used.add(norm(x[a]));} if(choices.length===3) break;}
        choices=shuffle(choices);lane=Math.floor(choices.length/2);
        frame('<h3 class="vg-prompt">'+escape(card[q])+'</h3><div class="vg-space"><div class="vg-lanes" style="--count:'+choices.length+'">'+choices.map((c,i)=>'<button type="button" data-act="lane" data-i="'+i+'"><span>'+escape(c[a])+'</span></button>').join('')+'</div><div class="vg-ship" aria-hidden="true">▲</div></div><p class="vg-hint">Choose a target or steer with the arrow keys. Press Enter to launch.</p><div class="vg-actions">'+btn('launch','Launch','vg-primary')+'</div><div class="vg-feedback" aria-live="polite"></div>',meta+' · '+correct+' correct');
        setLane(lane);
        root.querySelector('[data-act="launch"]').focus({preventScroll:true});
      } else if(mode==='match'){
        matchStarted=Date.now(); pairs=0; errors=0; chosen=null;
        const selected=[];const qs=new Set(),as=new Set();
        for(const c of pool){if(qs.has(norm(c[q]))||as.has(norm(c[a]))) continue;selected.push(c);qs.add(norm(c[q]));as.add(norm(c[a]));if(selected.length===6) break;}
        pool=selected;
        const items=shuffle(pool.flatMap((c,i)=>[q,a].map(side=>({text:c[side],i,side}))));
        frame('<div class="vg-score"><span class="vg-pairs">0 of '+pool.length+' pairs</span><span class="vg-clock">0:00</span></div><p>Select a '+language[q]+' card and its '+language[a]+' partner, in either order.</p><div class="vg-tiles">'+items.map(x=>'<button type="button" data-act="tile" data-i="'+x.i+'" data-lang="'+x.side+'" lang="'+x.side+'"><small>'+language[x.side]+'</small>'+escape(x.text)+'</button>').join('')+'</div><div class="vg-feedback" aria-live="polite"></div>');
        clearInterval(timer); timer=setInterval(()=>{const el=root.querySelector('.vg-clock');if(el) el.textContent=time(Date.now()-matchStarted);},500);
        root.querySelector('[data-act="tile"]').focus({preventScroll:true});
      }
    }
    function setLane(n){
      lane=Math.max(0,Math.min(n,choices.length-1));
      root.querySelectorAll('[data-act="lane"]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===lane)));
      root.querySelector('.vg-space').style.setProperty('--pos',((lane+.5)*100/choices.length)+'%');
    }
    function mark(ok,message){
      classroom.record(mode);
      answered=true; if(ok)correct++;else miss(pool[at]);
      root.querySelector('.vg-feedback').innerHTML='<p class="'+(ok?'vg-good':'vg-review')+'">'+escape(message)+'</p>'+btn('next',at===pool.length-1?'See results':'Next card','vg-primary');
      root.querySelector('[data-act="next"]').focus({preventScroll:true});
    }
    root.onsubmit=e=>{
      e.preventDefault(); if(mode!=='spell'||answered) return;
      const input=root.querySelector('input');const got=norm(input.value),want=norm(pool[at][a]);
      if(!got) return;
      const english = [want,...(pool[at].alternatives || []).map(norm)];
      const noun = /^(el|la|los|las) /.test(norm(pool[at].es)) || !/\s/.test(norm(pool[at].es)) && !want.startsWith('to ');
      const ok = got===want || (a==='en' && english.some(value=>{
        if (value===got) return true;
        if (!noun && !value.startsWith('the ')) return false;
        return value.replace(/^the /,'')===got.replace(/^the /,'');
      })); let message=ok?'Correct.':'Answer: '+pool[at][a];
      if(!ok&&a==='es'){
        if(unaccent(want)===unaccent(got))message='Check the accent or special letter: '+pool[at].es;
        else if(/^(el|la|los|las|un|una|unos|unas) /.test(want)&&want.replace(/^\S+ /,'')===got)message='Remember the article: '+pool[at].es;
      }
      root.querySelectorAll('.vg-form button, .vg-form input').forEach(el=>el.disabled=true); mark(ok,message);
    };
    root.onclick=e=>{
      const el=e.target.closest('button[data-act]');if(!el||!root.contains(el)) return;
      const act=el.dataset.act;
      if(act==='exit'){clear(); onExit?.();return;}
      if(act==='again'||act==='retry'){
        const source=act==='retry'?[...missed]:deck;
        window.playActivity(act==='retry'?'cards':mode,source,q,onExit,onMiss);return;
      }
      if(stage!=='play')return;
      if(act==='flip'){answered=!answered;render();}
      if(act==='know'||act==='miss'){classroom.record(act==='know'?'known':'again');if(act==='know')correct++;else miss(pool[at]);advance();}
      if(act==='audio'){const u=new SpeechSynthesisUtterance(pool[at].es);u.lang='es-ES';u.rate=.85;window.speechSynthesis.cancel();window.speechSynthesis.speak(u);}
      if(act==='next')advance();
      if(act==='accent'){const input=root.querySelector('input');input.setRangeText(el.textContent,input.selectionStart,input.selectionEnd,'end');input.focus();}
      if(act==='lane'&&!answered){setLane(Number(el.dataset.i));root.querySelector('[data-act="launch"]').focus({preventScroll:true});}
      if(act==='launch'&&!answered){
        const ok=choices[lane]===pool[at];
        el.disabled=true;root.querySelector('.vg-space').classList.add('vg-launched');
        root.querySelectorAll('[data-act="lane"]').forEach(t=>t.disabled=true);
        mark(ok,ok?'Target reached!':'The correct target was '+pool[at][a]+'.');
      }
      if(act==='tile'){
        if(chosen===el){el.removeAttribute('aria-pressed');chosen=null;return;}
        if(!chosen||chosen.dataset.lang===el.dataset.lang){chosen?.removeAttribute('aria-pressed');chosen=el;el.setAttribute('aria-pressed','true');return;}
        if(chosen.dataset.i===el.dataset.i){
          classroom.record('pairs');pairs++;chosen.disabled=el.disabled=true;
          root.querySelector('.vg-pairs').textContent=pairs+' of '+pool.length+' pairs';
          root.querySelector('.vg-feedback').textContent='Pair matched.';
        }else{
          errors++;miss(pool[+chosen.dataset.i]);miss(pool[+el.dataset.i]);
          root.querySelector('.vg-feedback').textContent='Those cards mean different things. Try another pair.';
        }
        chosen.removeAttribute('aria-pressed');chosen=null;
        if(pairs===pool.length)summary();
      }
    };
    keyboard=e=>{
      if(mode!=='space'||stage!=='play'||answered||e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setLane(lane+(e.key==='ArrowLeft'?-1:1));root.querySelector('[data-act="launch"]').focus();}
    };
    document.addEventListener('keydown',keyboard);render();
  };
})();
