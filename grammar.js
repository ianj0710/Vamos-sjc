'use strict';
const grammar = (() => {
  const prefix = '¡Vamos! GCSE grammar v1\n';
  const topics = Object.entries(grammarBank);
  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  function draw(keys) {
    const pools = shuffle(keys).map(key => shuffle(grammarBank[key].items.map((_, index) => [key,index])));
    const limit = Math.min(keys.length === 1 ? 10 : 20, pools.reduce((n,pool) => n + pool.length, 0));
    const questions = [];
    while (questions.length < limit) {
      for (const pool of pools) if (pool.length && questions.length < limit) questions.push(pool.pop());
    }
    return shuffle(questions);
  }
  function decode(text) {
    if (!text?.startsWith(prefix)) return null;
    try {
      const data = JSON.parse(text.slice(prefix.length));
      const ids = Array.isArray(data) ? data : data.ids;
      ids.hard = data.hard === true;
      if (Array.isArray(ids) && ids.length && ids.every(pair => Array.isArray(pair) && Object.hasOwn(grammarBank,pair[0]) && Number.isInteger(pair[1]) && grammarBank[pair[0]].items[pair[1]])) return ids;
    } catch {}
    return null;
  }
  function describe(ids) {
    return (ids.hard ? 'Hard · Type answers' : 'Easy · Multiple choice')+' · '+[...new Set(ids.map(([key]) => grammarBank[key].name))].join(' · ');
  }
  const modal = document.getElementById('grammarDialog');
  function heading(title) {
    modal.innerHTML = '<button type="button" class="grammarClose" aria-label="Close quiz">×</button><h2 id="grammarHeading">'+html(title)+'</h2><div class="grammarBody"></div>';
    modal.querySelector('.grammarClose').onclick = () => modal.close();
    if (!modal.open) modal.showModal();
    return modal.querySelector('.grammarBody');
  }
  function picker(ctx) {
    if (!cloud || (ctx && !ctx.teacher)) return;
    const body = heading(ctx ? 'Assign a grammar quiz' : 'GCSE grammar practice');
    const groups = [topics.slice(0,11),topics.slice(11)];
    body.innerHTML = '<form>'+(ctx ? '<label>Task title<input name="title" maxlength="120" value="GCSE grammar quiz" required></label><label>Due date<input type="date" name="due" required></label>' : '')+
      '<label>Difficulty<select name="difficulty"><option value="easy">Easy · Multiple choice</option><option value="hard">Hard · Type answers</option></select></label>'+
      (ctx?'':'<label><input type="checkbox" name="infinite"> Infinite practice · finish whenever you like</label>')+
      '<p>Choose one topic for 10 questions or mix topics for 20.</p>'+
      groups.map((group,i) => '<fieldset><legend>'+(i ? 'Grammar points' : 'Tenses and moods')+'</legend><div class="grammarTopics">'+group.map(([key,t]) => '<label><input type="checkbox" name="topic" value="'+key+'"> '+html(t.name)+'</label>').join('')+'</div></fieldset>').join('')+
      '<p role="status"></p><button class="dark" disabled>'+(ctx ? 'Assign to class' : 'Start quiz')+'</button></form>';
    const form = body.querySelector('form'), status = form.querySelector('[role=status]'), submit = form.querySelector('button');
    const selected = () => new FormData(form).getAll('topic');
    form.onchange = () => {
      const keys = selected(), count = draw(keys).length;
      submit.disabled = !count;
      const endless = form.elements.infinite?.checked;
      status.textContent = endless ? 'Infinite practice · '+keys.length+' topics selected' :
        keys.length > 20 ? 'This round will sample 20 of your '+keys.length+' topics.' :
        count ? count+' questions · '+keys.length+' topics selected' : '';
    };
    const taskRef = ctx && ctx.f.doc(ctx.f.collection(ctx.db,'vivaClasses',ctx.code,'speakingTasks'));
    form.onsubmit = async event => {
      event.preventDefault();
      const ids = draw(selected());
      if (!ids.length) return;
      ids.hard = form.elements.difficulty.value === 'hard';
      if (!ctx) { play(ids,null,null,form.elements.infinite.checked ? selected() : null); return; }
      const data = new FormData(form);
      if (!data.get('title').trim()) {status.textContent='Enter a task title.';return;}
      form.inert = true;
      try {
        await ctx.f.setDoc(taskRef,{title:data.get('title').trim(),due:data.get('due'),text:prefix+JSON.stringify({ids,hard:ids.hard}),at:ctx.f.serverTimestamp(),voice:false,link:''});
        modal.close();notify('Grammar quiz assigned.');ctx.refresh();
      } catch(e) {status.textContent='Could not assign quiz. '+e.message;}
      finally {form.inert=false;}
    };
  }
  function normal(value) {
    return value.normalize('NFC').toLowerCase().trim().replace(/[¡¿!?.,]/g,'').replace(/\s+/g,' ');
  }
  function play(ids,ctx,replyRef,endless) {
    if (!cloud) return;
    const body = heading('GCSE grammar quiz'), results = [];
    const pools = new Map();
    let rotation = [];
    function pick() {
      if (!endless) return ids[results.length];
      if (!rotation.length) rotation = shuffle(endless);
      const key = rotation.pop();
      if (!pools.get(key)?.length) pools.set(key,shuffle(grammarBank[key].items.map((_,i)=>i)));
      return [key,pools.get(key).pop()];
    }
    function next() {
      const [key,index] = pick(), topic = grammarBank[key];
      const [prompt,answer,...others] = topic.items[index];
      body.innerHTML = '<p>Question '+(results.length+1)+(endless?'':' of '+ids.length)+' · '+html(topic.name)+'</p>'+
        '<h3 tabindex="-1">'+html(prompt)+'</h3><div class="grammarAnswers"></div><div aria-live="polite"></div>'+
        (endless?'<button type="button" data-finish>Finish &amp; review</button>':'');
      const choices = body.querySelector('.grammarAnswers'), feedback = body.querySelector('[aria-live]');
      const stop = body.querySelector('[data-finish]');
      if (stop) {stop.disabled = !results.length;stop.onclick = finish;}
      let marked = false;
      function mark(value) {
        if (marked || !normal(value)) return;
        marked = true;
        const correct = normal(value)===normal(answer);
        results.push({key,prompt,value,answer,correct});
        if (stop) stop.disabled = false;
        for (const b of choices.querySelectorAll('button')) {
          b.disabled = true;
          if (b.textContent===answer) b.classList.add('right');
          else if (b.textContent===value) b.classList.add('wrong');
        }
        const input=choices.querySelector('input');
        if (input) {input.readOnly=true;input.classList.add(correct?'right':'wrong');}
        const done = !endless && results.length===ids.length;
        feedback.innerHTML='<p class="'+(correct?'right':'wrong')+'"><strong>'+
          (correct?'✓ Correct!':'✗ Incorrect. The answer is '+html(answer)+'.')+'</strong></p><p>'+html(topic.rule)+
          '</p><small>Booklet p. '+html(topic.pages)+'</small><p><button class="dark">'+(done?'See results':'Next question')+'</button></p>';
        const button=feedback.querySelector('button');
        button.onclick=done?finish:next;
        button.focus();
      }
      if (ids.hard) {
        choices.innerHTML='<form><label>Type the missing word or the Spanish answer<input required lang="es" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="120"></label><div class="letters"></div><button class="dark">Check answer</button></form>';
        const form=choices.querySelector('form'), input=form.querySelector('input');
        for(const letter of 'áéíóúüñ'){
          const b=document.createElement('button');
          b.type='button';b.textContent=letter;
          b.onclick=()=>{input.setRangeText(letter,input.selectionStart,input.selectionEnd,'end');input.focus();};
          form.querySelector('.letters').append(b);
        }
        form.onsubmit=e=>{e.preventDefault();mark(input.value.trim());};
        input.focus();
      } else {
        body.querySelector('h3').focus();
        for(const option of shuffle([answer,...others])){
          const b=document.createElement('button');
          b.textContent=option;b.onclick=()=>mark(option);choices.append(b);
        }
      }
    }
    function finish() {
      const score = results.filter(r=>r.correct).length+' / '+results.length;
      const counts = new Map();
      for (const {key,correct} of results) {
        const count=counts.get(key)||[0,0];
        count[0]+=Number(correct);count[1]++;counts.set(key,count);
      }
      const lines=[...counts].map(([key,[right,total]])=>grammarBank[key].name+' · '+right+' / '+total);
      const mistakes = results.filter(r=>!r.correct);
      const review = [...mistakes,...results.filter(r=>r.correct)].map(r=>
        '<li class="'+(r.correct?'right':'wrong')+'"><strong>'+html(grammarBank[r.key].name)+' · '+(r.correct?'✓ Correct':'✗ Incorrect')+
        '</strong><br>'+html(r.prompt)+'<br>Your answer: '+html(r.value)+(r.correct?'':'<br>Correct answer: '+html(r.answer)+' · p. '+html(grammarBank[r.key].pages))+'</li>').join('');
      body.innerHTML='<h3>Your score: '+score+'</h3><ul>'+lines.map(line=>'<li>'+html(line)+'</li>').join('')+
        '</ul><p role="status"></p><button class="dark"></button><h3>Answer review</h3><ol class="review">'+review+'</ol>';
      modal.scrollTop=0;
      const button=body.querySelector('button'), status=body.querySelector('[role=status]');
      if (!ctx) {button.textContent='Choose another quiz';button.onclick=()=>picker();return;}
      button.textContent='Submit result';
      button.onclick=async()=>{
        button.disabled=true;
        try {
          await ctx.f.runTransaction(ctx.db,async tx=>{
            if (!(await tx.get(replyRef)).exists()) tx.set(replyRef,{text:'Grammar quiz: '+score+'\n'+lines.join('\n'),at:ctx.f.serverTimestamp(),voice:false,link:''});
          });
          button.textContent='Submitted';status.textContent='Your teacher can now see your result.';ctx.refresh();
        } catch(e){status.textContent='Could not submit your result. Please retry. '+e.message;button.disabled=false;}
      };
    }
    next();
  }
  document.getElementById('grammarPractice').onclick=()=>picker();
  return {picker,play,decode,describe};
})();
