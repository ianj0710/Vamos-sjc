'use strict';
const toroAssets = new URL('tour-art/', document.currentScript.src);
function playToroTour(cards, direction, onExit, onMiss) {
  const root = document.getElementById('activity');
  const promptSide = direction === 'en' ? 'en' : 'es';
  const answerSide = promptSide === 'es' ? 'en' : 'es';
  const deck = cards.filter(c => c.es?.trim() && c.en?.trim());
  const stops = [
    ['Barcelona','Sagrada Família','sagrada'],['Barcelona','Camp Nou','camp'],
    ['Madrid','Santiago Bernabéu','bernabeu'],['Granada','La Alhambra','alhambra'],
    ['Sevilla','Plaza de España','plaza']
  ];
  const end = 1000;
  root.innerHTML = '<section class="runner"><div class="runner-title"><h2>Toro’s Tour</h2><button data-act="exit">Back to studio</button></div><div class="runner-hud"><strong data-place></strong><span data-oranges>0 oranges</span><span data-distance></span><button data-pause>Pause</button></div><div class="checkpoint-track"><span>Next question</span><span data-check>0 / 5 obstacles</span><progress max="5" value="0"></progress></div><div class="runner-field"><canvas width="600" height="620" aria-label="Three-lane cobbled street with Toro running towards the top"></canvas><div class="runner-overlay"><div class="runner-panel" role="group"></div></div></div><div class="runner-controls"><button data-left aria-label="Steer left">← Left</button><button data-right aria-label="Steer right">Right →</button></div></section>';
  const find = selector => root.querySelector(selector);
  const canvas = find('canvas'), ctx = canvas.getContext('2d');
  const panel = find('.runner-panel'), overlay = find('.runner-overlay'), pause = find('[data-pause]');
  const pictures = {};
  let mode='ready', distance=0, lane=0, x=0, nextBarrier=38, barriers=[], lastTime=0, frame=0;
  let dodged=0, collisions=0, questionIndex=0, order=[], review=[], stopIndex=-1, reported=false;
  let lastMetres=-1, passed=0, questions=0, oranges=0, fruit=[],  firstTry=0;
  const updateCheckpoint=()=>{
    find('[data-check]').textContent=(passed%5)+' / 5 obstacles';
    find('.checkpoint-track progress').value=passed%5;
  };
  function shuffle(items){
    const copy=[...items];
    for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}
    return copy;
  }
  function box(title,body){
    overlay.hidden=false;
    panel.innerHTML='<h3>'+html(title)+'</h3>'+body;
    panel.querySelector('button')?.focus({preventScroll:true});
  }
  function start(){
    if(!deck.length)return;
    mode='run';overlay.hidden=true;pause.disabled=false;lastTime=0;
    pause.focus({preventScroll:true});
    frame=requestAnimationFrame(loop);
  }
  function suspend(){
    if(mode!=='run')return;
    mode='paused';cancelAnimationFrame(frame);pause.disabled=true;
    box('Tour paused','<button class="dark">Resume run</button>');
    panel.querySelector('button').onclick=start;
  }
  function leave(){
    mode='closed';cancelAnimationFrame(frame);
    document.removeEventListener('keydown',key);
    document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('blur',suspend);
    onExit();
  }
  function visibility(){if(document.hidden)suspend()}
  function steer(step){if(mode==='run'&&!gate?.marked)lane=Math.max(-1,Math.min(1,lane+step))}
  function key(e){
    if(root.hidden||e.altKey||e.ctrlKey||e.metaKey)return;
    if(mode==='run'&&['ArrowLeft','ArrowRight','a','d'].includes(e.key)){
      e.preventDefault();if(!e.repeat)steer(['ArrowLeft','a'].includes(e.key)?-1:1);
    }else if(mode==='run'&&e.key==='Escape')suspend();
  }
  find('[data-left]').onclick=()=>steer(-1);find('[data-right]').onclick=()=>steer(1);
  let touchX=null;
  canvas.onpointerdown=e=>{touchX=e.clientX;canvas.setPointerCapture(e.pointerId)};
  canvas.onpointerup=e=>{if(touchX!==null){const delta=e.clientX-touchX;steer(Math.abs(delta)>12?Math.sign(delta):e.clientX<canvas.getBoundingClientRect().left+canvas.clientWidth/2?-1:1)}touchX=null};
  canvas.onpointercancel=()=>{touchX=null};
  pause.onclick=suspend;find('[data-act=exit]').onclick=leave;
  window.addEventListener('blur',suspend);
  document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',key);

  const norm=s=>s.trim().normalize('NFC').toLocaleLowerCase();
  const board = document.createElement('div');
  board.className='tourGate';
  board.hidden=true;
  find('.runner-field').insertBefore(board,overlay);
  let gate=null;
  const extras=[
    ['rojo','red'],['verde','green'],['azul','blue'],['ayer','yesterday'],['hoy','today'],['mañana','tomorrow'],
    ['el jardín','the garden'],['la playa','the beach'],['la tienda','the shop'],['la calle','the street'],
    ['correr','to run'],['comprar','to buy'],['vender','to sell'],['bailar','to dance'],
    ['en casa','at home'],['por la tarde','in the afternoon'],['a veces','sometimes'],
    ['Me gusta viajar.','I like travelling.'],['Vivo en Madrid.','I live in Madrid.'],['Quiero estudiar español.','I want to study Spanish.'],
    ['El sábado voy al parque con mi familia.','On Saturday I go to the park with my family.'],
    ['Mis amigos van a la playa en verano.','My friends go to the beach in summer.'],
    ['Siempre desayuno en casa antes de ir al colegio.','I always have breakfast at home before going to school.']
  ].map(([es,en])=>({es,en}));
  function canonical(value,side){
    const clean=norm(value).replace(/[.!?¡¿]/g,'').replace(/\s+/g,' ');
    return side==='en' ? clean.replace(/^the /,'') : clean;
  }
  function shape(value,side){
    const words=canonical(value,side).split(' ').length;
    if(words===1)return 1;
    if(words<=3 && !/[.!?]$/.test(value))return 2;
    return 3;
  }
  function quiz(reason){
    questions++;
    if(questionIndex>=order.length){
      const previous=order[order.length-1];
      order=shuffle(deck);questionIndex=0;
      if(order.length>1 && order[0]===previous)[order[0],order[1]]=[order[1],order[0]];
    }
    const card=order[questionIndex++],correct=card[answerSide];
    const promptKey=c=>canonical(c[promptSide],promptSide);
    const answerKey=w=>canonical(w,answerSide);
    const aliases=c=>[c[answerSide],...(answerSide==='en'?c.alternatives||[]:[])].map(answerKey);
    const used=new Set(deck.filter(c=>promptKey(c)===promptKey(card)).flatMap(aliases));
    const options=[correct];
    const size=shape(correct,answerSide);
    const category=c=>{
      if (/^(el|la|los|las) /i.test(c.es)) return 'noun';
      if (/^to /i.test(c.en)) return 'verb';
      return 'other';
    };
    const candidates=[...shuffle(deck),...shuffle([...starter.cards,...extras])];
    candidates.sort((a,b)=>Number(category(b)===category(card))-Number(category(a)===category(card)));
    for(const c of candidates){
      if(promptKey(c)===promptKey(card) || aliases(c).some(w=>used.has(w)))continue;
      if(shape(c[answerSide],answerSide)!==size)continue;
      if(shape(card[promptSide],promptSide)===1 && shape(c[promptSide],promptSide)===3)continue;
      aliases(c).forEach(w=>used.add(w));
      options.push(c[answerSide]);
      if(options.length===3)break;
    }
    const choices=shuffle(options);
    if(choices.length<3){
      // A sparse deck can still use all three lanes, with closed lanes clearly marked.
      while(choices.length<3)choices.push('×');
    }
    board.style.setProperty('--travel','0%');
    gate={card,choices,correct,time:0,duration:size===3?8:5,marked:false};
    board.hidden=false;
    board.innerHTML='<div role="status"><small>'+html(reason)+' Steer through the translation</small><strong lang="'+promptSide+'">'+html(card[promptSide])+'</strong></div><div class="routeOptions">'+choices.map((w,i)=>'<button lang="'+answerSide+'" data-route="'+i+'">'+html(w)+'</button>').join('')+'</div>';
    gate.buttons=[...board.querySelectorAll('button')];
    gate.buttons.forEach((button,i)=>button.onclick=()=>{if(gate&&!gate.marked)lane=i-1;});
    frame=requestAnimationFrame(loop);
  }
  function advanceGate(dt){
    gate.time+=dt;
    const fraction=Math.min(1,gate.time/gate.duration);
    board.style.setProperty('--travel',fraction*38+'%');
    gate.buttons.forEach((b,i)=>b.classList.toggle('selected',i===lane+1));
    if(!gate.marked && fraction===1){
      gate.marked=true;
      const ok=gate.choices[lane+1]===gate.correct;
      if(ok)firstTry++;
      else if(!review.includes(gate.card)){review.push(gate.card);onMiss?.(gate.card);}
      gate.buttons.forEach((b,i)=>{
        b.disabled=true;
        if(gate.choices[i]===gate.correct)b.classList.add('good');
        else if(i===lane+1)b.classList.add('bad');
      });
      board.querySelector('small').textContent=ok?'✓ Correct!':'✗ Incorrect · Correct translation';
      board.querySelector('strong').textContent=gate.correct;
    }
    if(gate.time>=gate.duration+1.5){
      gate=null;board.hidden=true;updateCheckpoint();
    }
  }
  function finish(){
    mode='done';pause.disabled=true;
    if(!reported){reported=true;classroom.record('games')}
    box('¡Llegaste a Sevilla!','<p>1,000 m · '+dodged+' obstacles dodged · '+oranges+' oranges collected</p><p>'+firstTry+' / '+questions+' vocabulary questions correct first time.</p>'+
      (review.length?'<h4>Words to revisit</h4><ul>'+review.map(c=>'<li>'+html(c.es)+' · '+html(c.en)+'</li>').join('')+'</ul>':'')+
      '<button class="dark">Run again</button>');
    panel.querySelector('button').onclick=()=>{leave();show('activity');playToroTour(cards,direction,onExit,onMiss)};
  }

  // depth 0 is the far end of the street. Objects move down as Toro runs north.
  function at(depth){return {y:381+depth*238,half:10+depth*275}}
  function polygon(points,color){
    ctx.fillStyle=color;ctx.beginPath();points.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.closePath();ctx.fill();
  }
  function sprite(name,cx,bottom,w){
    const img=pictures[name];if(!img?.naturalWidth)return;
    const h=w*img.naturalHeight/img.naturalWidth;
    ctx.drawImage(img,cx-w/2,bottom-h,w,h);
  }
  function barrier(b){
    const p=(distance-b.at)/100+0.82;if(p<0||p>1.12)return;
    const {y,half}=at(p),cx=300+b.lane*half*.63,k=.32+p*.83;
    ctx.save();ctx.translate(cx,y);ctx.scale(k,k);
    ctx.fillStyle='#71472e55';ctx.beginPath();ctx.ellipse(0,3,23,6,0,0,7);ctx.fill();
    if(b.type==='crate'){
      ctx.fillStyle='#875231';ctx.fillRect(-19,-29,38,30);
      ctx.fillStyle='#daa158';ctx.fillRect(-16,-26,32,23);
      polygon([[-16,-25],[-12,-26],[17,-4],[12,-3]],'#a66c36');
    }else if(b.type==='cart'){
      ctx.fillStyle='#483b30';
      for(const a of [-19,19]){ctx.beginPath();ctx.arc(a,-3,6,0,7);ctx.fill()}
      ctx.fillStyle='#9c633f';ctx.fillRect(-25,-21,50,17);
      ctx.fillStyle='#ef9e38';for(let n=0;n<5;n++){ctx.beginPath();ctx.arc(-18+n*9,-23,5,0,7);ctx.fill()}
      ctx.fillStyle='#665441';ctx.fillRect(-23,-48,3,31);ctx.fillRect(20,-48,3,31);
      for(let n=0;n<6;n++){ctx.fillStyle=n%2?'#ffe6b0':'#b95848';ctx.fillRect(-27+n*9,-51,9,9)}
    }else{
      polygon([[-14,0],[-3,-34],[3,-34],[15,0]],'#e56b30');
      polygon([[-9,-12],[-6,-20],[7,-20],[10,-12]],'#fff0ce');
      ctx.fillStyle='#794428';ctx.fillRect(-19,0,38,5);
    }ctx.restore();
  }
  function paint(){
    const idx=Math.min(4,Math.floor(distance/200)), progress=(distance%200)/200;
    if(idx!==stopIndex){stopIndex=idx;find('[data-place]').textContent=stops[idx][0]+' · '+stops[idx][1]}
    if(Math.floor(distance)!==lastMetres){lastMetres=Math.floor(distance);find('[data-distance]').textContent=lastMetres+' / 1,000 m'}
    // Each stop is a single street painting. Move into the scene along its vanishing point.
    function scene(name,amount,alpha){
      const img=pictures[name];if(!img?.naturalWidth)return;
      const zoom=1.02+.17*amount, w=600*zoom,h=620*zoom;
      ctx.globalAlpha=alpha;
      ctx.drawImage(img,(600-w)/2-x*3,(620-h)*.48,w,h);
      // Scroll the actual painted cobbles towards the viewer around the road's vanishing point.
      // Overlapping zoom cycles keep the ground moving without a visible reset.
      ctx.save();
      ctx.beginPath();ctx.moveTo(300,397);ctx.lineTo(585,620);ctx.lineTo(15,620);ctx.closePath();ctx.clip();
      const phase=(distance/17)%1;
      for(const t of [phase,(phase+.5)%1]){
        const stretch=1+t*.16;
        ctx.globalAlpha=alpha*.78*Math.sin(Math.PI*t)**2;
        const groundWidth=w*stretch,groundHeight=h*stretch;
        ctx.drawImage(img,(600-groundWidth)/2-x*3,(620-h)*.48-(groundHeight-h)*.64,groundWidth,groundHeight);
      }
      ctx.restore();
      ctx.globalAlpha=1;
    }
    const previous=idx>0 && progress<.12;
    ctx.fillStyle='#efd7b7';ctx.fillRect(0,0,600,620);
    if(previous)scene(stops[idx-1][2],1,1);
    scene(stops[idx][2],progress,previous?progress/.12:1);
    // Project small dashes of sunlight down the road to show speed.
    for(let i=0;i<14;i++){
      const depth=((i/14+distance/112)%1)**1.7;
      const pos=at(depth), side=i%2?1:-1;
      ctx.fillStyle='rgba(255,232,173,'+(.09+depth*.16)+')';
      ctx.fillRect(300+side*pos.half*.87,pos.y,2+depth*6,1+depth*2);
    }
    for(const item of fruit){
      const depth=(distance-item.at)/100+.82;
      if(depth<0||depth>1.1)continue;
      const pos=at(depth),cx=300+item.lane*pos.half*.63,r=4+depth*10;
      ctx.fillStyle='#603e2140';ctx.beginPath();ctx.ellipse(cx,pos.y+3,r,r*.3,0,0,7);ctx.fill();
      const cy=pos.y-r-5+Math.sin(item.at+distance*.15)*2;
      ctx.fillStyle='#ffac27';ctx.strokeStyle='#9c541b';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(cx,cy,r,0,7);ctx.fill();ctx.stroke();
      ctx.fillStyle='#487240';ctx.beginPath();ctx.ellipse(cx+r*.27,cy-r,r*.48,r*.2,-.45,0,7);ctx.fill();
    }
    for(const b of [...barriers].reverse())if(b.at>=distance)barrier(b);
    if(gate && !gate.marked){
      const depth=.12+.7*gate.time/gate.duration;
      const pos=at(depth), span=pos.half*.63;
      for(let i=-1;i<=1;i++){
        const center=300+i*span;
        ctx.strokeStyle=i===lane?'#ffda52':'#fffaf0';
        ctx.lineWidth=4+depth*3;
        ctx.beginPath();
        ctx.moveTo(center-span*.43,pos.y);
        ctx.lineTo(center-span*.43,pos.y-110*depth);
        ctx.lineTo(center+span*.43,pos.y-110*depth);
        ctx.lineTo(center+span*.43,pos.y);
        ctx.stroke();
      }
    }
    const p=at(.82),bob=mode==='run'?Math.sin(distance*1.28)*3:0;
    const bullX=300+x*p.half*.63;
    ctx.fillStyle='#49332345';ctx.beginPath();ctx.ellipse(bullX,p.y+5,26,7,0,0,7);ctx.fill();
    sprite('bull',bullX,p.y+12+bob,70);
    for(const b of [...barriers].reverse())if(b.at<distance)barrier(b);
  }
  function loop(now){
    if(mode!=='run')return;
    if(!root.isConnected||root.hidden){leave();return}
    const dt=lastTime?Math.min(.05,(now-lastTime)/1000):0;lastTime=now;
    x+=(lane-x)*Math.min(1,dt*14);
    if(gate){
      // Keep the street moving while spacing the next obstacle beyond the gates.
      const travel=Math.min(end-distance,dt*2);
      distance+=travel;
      for(const item of [...barriers,...fruit]) item.at+=travel;
      nextBarrier+=travel;
      advanceGate(dt);
      paint();
      frame=requestAnimationFrame(loop);
      return;
    }
    const before=distance;
    distance=Math.min(end,distance+dt*(18+distance*.009));
    while(nextBarrier<end-12 && nextBarrier<distance+86){
      const obstacleLane=Math.floor(Math.random()*3)-1;
      barriers.push({at:nextBarrier,lane:obstacleLane,type:['crate','cone','cart'][Math.floor(Math.random()*3)]});
      const safeLanes=[-1,0,1].filter(l=>l!==obstacleLane);
      fruit.push({at:nextBarrier-3,lane:safeLanes[Math.floor(Math.random()*2)]});
      nextBarrier+=25+Math.random()*12;
    }
    fruit=fruit.filter(item=>{
      if(before<item.at && distance>=item.at && Math.abs(x-item.lane)<.52){
        oranges++;find('[data-oranges]').textContent=oranges+(oranges===1?' orange':' oranges');return false;
      }
      return distance-item.at<18;
    });
    barriers=barriers.filter(b=>distance-b.at<23);
    for(const b of barriers){
      if(before<b.at && distance>=b.at){
        passed++;
        const hit=Math.abs(x-b.lane)<.52, checkpoint=passed%5===0;
        if(hit){collisions++;barriers=barriers.filter(item=>item!==b)}else dodged++;
        updateCheckpoint();
        if(hit||checkpoint){
          if(checkpoint){find('[data-check]').textContent='Checkpoint reached';find('.checkpoint-track progress').value=5}
          paint();
          quiz(checkpoint?'Checkpoint '+(passed/5)+'!':'Obstacle hit!');
          return;
        }
      }
    }
    paint();
    if(distance>=end){finish();return}
    frame=requestAnimationFrame(loop);
  }
  for(const name of ['bull',...stops.map(s=>s[2])]){
    const img=new Image();pictures[name]=img;
    img.onload=()=>{if(mode==='ready')paint()};img.src=new URL((name==='bull'?name:'street-'+name)+'.webp',toroAssets);
  }
  paint();pause.disabled=true;
  box('Toro’s Tour',deck.length?'<p>Steer with ← and → or tap the buttons. Collect oranges and dodge the obstacles. Every fifth obstacle brings a vocabulary question. Hitting one brings a question too. Steer into the correct lane before the gates reach Toro, or tap an answer to change lanes.</p><button class="dark">Start run</button>':'<p>Add a card with a Spanish and English side to run.</p>');
  if(deck.length)panel.querySelector('button').onclick=start;
}
