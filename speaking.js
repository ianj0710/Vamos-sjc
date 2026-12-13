'use strict';
const speaking=(()=>{
  const maxBytes=850000;
  const supported=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'];
  const button=(action,label)=>'<button type="button" data-speech="'+action+'">'+label+'</button>';
  const ukDay=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(d);
  const dateLabel=s=>new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'});
  function driveLink(value){
    const link=value.trim();
    if(!link)return '';
    let url;try{url=new URL(link)}catch{}
    if(!url||url.protocol!=='https:'||!['drive.google.com','docs.google.com'].includes(url.host)||url.username||url.password)
      throw Error('Paste a Google Drive sharing link beginning with https://drive.google.com or https://docs.google.com.');
    return url.href;
  }
  function attachment(link){
    if(!link)return '';
    try{return '<a class="driveAttachment" href="'+html(driveLink(link))+'" target="_blank" rel="noopener noreferrer">Open Google Drive attachment ↗</a>'}catch{return ''}
  }
  const stamp=value=>value?.toDate().toLocaleString('en-GB',{timeZone:'Europe/London',dateStyle:'medium',timeStyle:'short'})||'';
  function completion(reply,deadline){
    if(!reply)return ukDay(new Date())>deadline?'Overdue':'Awaiting submission';
    return ukDay(reply.at.toDate())>deadline?'Complete · late':'Complete';
  }
  // Keep each audio file separate so listing a class never downloads recordings.
  function audioPlayer(host,ctx,parent){
    const play=document.createElement('button');play.type='button';play.textContent='Load voice recording';host.append(play);
    play.onclick=async()=>{
      play.disabled=true;
      try{
        const clip=(await ctx.f.getDocFromServer(ctx.f.doc(parent,'audio','clip'))).data();
        if(!clip)throw Error('Recording unavailable.');
        if(!host.isConnected)return;
        const player=document.createElement('audio');player.controls=true;
        const url=URL.createObjectURL(new Blob([clip.bytes.toUint8Array()],{type:clip.mime}));
        player.src=url;play.replaceWith(player);
        const observer=new MutationObserver(()=>{if(!player.isConnected){URL.revokeObjectURL(url);observer.disconnect()}});
        observer.observe(document.body,{childList:true,subtree:true});
      }catch(e){play.disabled=false;play.textContent='Retry recording';notify(e.message)}
    };
  }
  function recordingControl(form){
    let rec=null,stream=null,timer=null,clock=null,closed=false,blob=null,url='',busy=false;
    const status=form.querySelector('.micState'), preview=form.querySelector('audio');
    const start=form.querySelector('[data-speech=record]'), stop=form.querySelector('[data-speech=stop]'),clear=form.querySelector('[data-speech=clear]');
    function stopTracks(){stream?.getTracks().forEach(t=>t.stop());stream=null;clearTimeout(timer);clearInterval(clock)}
    function reset(){blob=null;if(url)URL.revokeObjectURL(url);url='';preview.removeAttribute('src');preview.hidden=true;clear.hidden=true}
    function finishUI(){busy=false;start.disabled=false;stop.hidden=true}
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){start.disabled=true;status.textContent='Microphone recording is unavailable in this browser. You can type your message instead.'}
    start.onclick=async()=>{
      busy=true;start.disabled=true;status.textContent='Waiting for microphone permission…';
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(closed){stopTracks();return}
        const mime=supported.find(type=>MediaRecorder.isTypeSupported(type));
        if(!mime)throw Error('This browser does not support the available recording formats.');
        const recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:32000});rec=recorder;
        let chunks=[],size=0,failed=false;const began=Date.now();
        recorder.ondataavailable=e=>{size+=e.data.size;chunks.push(e.data);if(size>maxBytes&&recorder.state==='recording')recorder.stop()};
        recorder.onerror=()=>{failed=true;status.textContent='Recording failed. Try again or attach audio from Drive.';stopTracks();finishUI()};
        recorder.onstop=()=>{
          stopTracks();finishUI();if(closed||failed)return;
          const next=new Blob(chunks,{type:recorder.mimeType});chunks=[];
          if(!next.size||next.size>maxBytes){status.textContent='Could not save this clip. Try a shorter recording or use a Drive link.';return}
          reset();blob=next;url=URL.createObjectURL(blob);preview.src=url;preview.hidden=false;clear.hidden=false;
          status.textContent='Recording ready. Listen back or record again.';
        };
        recorder.start(500);stop.hidden=false;status.textContent='Recording… 0 s';
        clock=setInterval(()=>status.textContent='Recording… '+Math.floor((Date.now()-began)/1000)+' s',500);
        timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},120000);
      }catch(e){stopTracks();finishUI();if(!closed)status.textContent=e.name==='NotAllowedError'?'Microphone access was declined. Allow it in your browser or type your message.':e.message}
    };
    stop.onclick=()=>{if(rec?.state==='recording'){stop.disabled=true;rec.stop();stop.disabled=false}};
    clear.onclick=()=>{reset();status.textContent='Recording removed.'};
    return {get blob(){return blob},get busy(){return busy},dispose(){closed=true;if(rec?.state==='recording')rec.stop();stopTracks();reset()}};
  }
  function editor(ctx,task,recipient=null){
    const creating=!task, modal=$('speechEditor');
    const tasks=ctx.f.collection(ctx.db,'vivaClasses',ctx.code,'speakingTasks');
    const ref=recipient?ctx.f.doc(ctx.f.collection(recipient.reply,'feedback')):creating?ctx.f.doc(tasks):ctx.f.doc(tasks,task.id,'replies',ctx.user.uid);
    const heading=recipient?'Feedback for '+recipient.name:creating?'Set speaking homework':'Reply to '+task.title;
    modal.innerHTML='<h2 id="speechHeading">'+html(heading)+'</h2><p>'+html(ctx.name)+'</p><form>'+
      (creating?'<label>Title<input name="title" maxlength="120" required placeholder="e.g. Describe your town"></label><label>Deadline (UK time, end of day)<input type="date" name="due" required></label><label>Instructions<textarea name="text" maxlength="8000" rows="4" required></textarea></label>':
      '<label>'+(recipient?'Written feedback':'Your written response')+'<textarea name="text" maxlength="8000" rows="4"></textarea></label>')+
      (recipient?'':'<label>Google Drive file or folder link (optional)<input type="url" name="link" maxlength="2000" placeholder="https://drive.google.com/…"></label><small>In Drive, give '+(creating?'your class':'your teacher')+' access, then paste the sharing link here.</small>')+
      '<fieldset><legend>Voice recording (up to 2 minutes)</legend>'+button('record','Record')+' '+button('stop','Stop recording')+' '+button('clear','Remove clip')+
      '<p class="micState" role="status"></p><audio controls hidden></audio></fieldset><p class="notice" role="alert"></p><div class="dialogactions"><button type="submit" class="dark">'+(recipient?'Send feedback':creating?'Set homework':'Mark as complete')+'</button>'+button('cancel','Cancel')+'</div></form>';
    const form=modal.querySelector('form');form.querySelector('[data-speech=stop]').hidden=true;form.querySelector('[data-speech=clear]').hidden=true;
    const mic=recordingControl(form);let saving=false;
    modal.oncancel=e=>{if(saving)e.preventDefault()};
    modal.onclose=()=>mic.dispose();form.querySelector('[data-speech=cancel]').onclick=()=>modal.close();modal.showModal();
    form.onsubmit=async e=>{
      e.preventDefault();if(saving)return;
      const err=form.querySelector('.notice');err.textContent='';
      try{
        if(mic.busy)throw Error('Stop the recording before submitting.');
        const data=new FormData(form),text=data.get('text').trim(),link=driveLink(data.get('link')||''),clip=mic.blob;
        if(creating&&(!data.get('title').trim()||!text))throw Error('Enter a title and instructions.');
        if(!creating&&!text&&!link&&!clip)throw Error(recipient?'Write feedback or record a message first.':'Add a written response, Drive link or recording first.');
        saving=true;form.inert=true;err.textContent='Saving…';
        const payload={text,link,voice:!!clip,at:ctx.f.serverTimestamp()};
        if(recipient){delete payload.link;payload.author=ctx.user.uid}
        if(creating)Object.assign(payload,{title:data.get('title').trim(),due:data.get('due')});
        const batch=ctx.f.writeBatch(ctx.db);batch.set(ref,payload);
        if(clip)batch.set(ctx.f.doc(ref,'audio','clip'),{bytes:ctx.f.Bytes.fromUint8Array(new Uint8Array(await clip.arrayBuffer())),mime:clip.type.split(';')[0]});
        await batch.commit();modal.close();notify(recipient?'Feedback sent.':creating?'Homework assigned.':'Homework marked complete.');
        if(recipient)recipient.reload();else ctx.refresh();
      }catch(e){err.textContent=e.message}finally{saving=false;form.inert=false}
    };
  }
  function responseDetail(data,ref,ctx){
    const div=document.createElement('div');
    div.innerHTML='<p class="hwText">'+html(data.text)+'</p>'+attachment(data.link)+'<small>Submitted '+html(stamp(data.at))+' UK</small>';
    if(data.voice)audioPlayer(div,ctx,ref);
    return div;
  }
  function feedbackPanel(ctx,task,reply,name){
    const section=document.createElement('section'),heading=document.createElement('h4'),list=document.createElement('div');
    heading.textContent='Teacher feedback';section.className='feedback-panel';section.append(heading,list);
    async function reload(){
      list.textContent='Loading feedback…';
      try{
        const f=ctx.f, notes=await f.getDocsFromServer(f.query(f.collection(reply,'feedback'),f.orderBy('at')));
        list.textContent=notes.empty?'No feedback yet.':'';
        for(const entry of notes.docs){
          const note=entry.data(), item=document.createElement('article');
          item.innerHTML='<small>'+html(stamp(note.at))+' UK</small><p class="hwText">'+html(note.text)+'</p>';
          if(note.voice)audioPlayer(item,ctx,entry.ref);
          list.append(item);
        }
      }catch(error){list.textContent='Could not load feedback. '+error.message}
    }
    if(ctx.teacher){
      const add=document.createElement('button');add.textContent='Give feedback';
      add.onclick=()=>editor(ctx,task,{reply,name,reload});section.append(add);
    }
    reload();return section;
  }
  async function displayTask(box,ctx,task){
    const f=ctx.f,ref=f.doc(ctx.db,'vivaClasses',ctx.code,'speakingTasks',task.id);
    const quiz=typeof grammar==='undefined'?null:grammar.decode(task.text);
    box.innerHTML='<p class="hwText">'+html(quiz ? grammar.describe(quiz)+' · '+quiz.length+' questions' : task.text)+'</p>'+attachment(task.link);
    if(task.voice)audioPlayer(box,ctx,ref);
    if(ctx.teacher){
      const remove=document.createElement('button');remove.textContent='Delete homework';remove.className='danger-action';
      remove.onclick=async()=>{
        if(!window.confirm('Delete “'+task.title+'” for '+ctx.name+'? The class will lose access to the task, submissions and feedback.'))return;
        remove.disabled=true;
        try{await f.setDoc(ref,{deleted:true});notify('Homework deleted.');ctx.refresh()}
        catch(error){remove.disabled=false;notify('Could not delete homework. '+error.message)}
      };
      box.append(remove);
    }
    const replies=f.collection(ref,'replies');
    if(ctx.teacher){
      const snapshot=await f.getDocsFromServer(replies), byUid=new Map(snapshot.docs.map(d=>[d.id,d.data()]));
      const heading=document.createElement('h4');heading.textContent=ctx.pupils.filter(p=>byUid.has(p.uid)).length+' of '+ctx.pupils.length+' complete';box.append(heading);
      for(const pupil of ctx.pupils){
        const reply=byUid.get(pupil.uid);const row=document.createElement(reply?'details':'p');
        const label=pupil.name+' · '+completion(reply,task.due);
        if(reply){const summary=document.createElement('summary');summary.textContent=label;const replyRef=f.doc(replies,pupil.uid);row.append(summary,responseDetail(reply,replyRef,ctx));
          row.ontoggle=()=>{if(row.open){row.ontoggle=null;row.append(feedbackPanel(ctx,task,replyRef,pupil.name))}}}
        else row.textContent=label;box.append(row);
      }
    }else{
      const own=f.doc(replies,ctx.user.uid),reply=(await f.getDocFromServer(own)).data();
      const p=document.createElement('p');p.textContent=completion(reply,task.due);box.append(p);
      if(reply)box.append(responseDetail(reply,own,ctx),feedbackPanel(ctx,task,own,ctx.user.displayName));
      else{const b=document.createElement('button');b.textContent=quiz?'Start assigned quiz':'Reply to homework';b.onclick=()=>quiz?grammar.play(quiz,ctx,own):editor(ctx,task);box.append(b)}
    }
  }
  async function mount(panel,ctx){
    const token=Symbol();panel.loadToken=token;
    ctx.refresh=()=>{if(panel.isConnected)mount(panel,ctx)};
    panel.innerHTML='<h3>Class homework</h3>'+(ctx.teacher && typeof grammar!=='undefined' && ctx.course==='gcse'?button('grammar','Assign grammar quiz')+' ':'')+(ctx.teacher?button('set','Set speaking homework')+' ':'')+button('refresh','Refresh homework')+'<div class="hwList" aria-live="polite">Loading…</div>';
    panel.querySelector('[data-speech=grammar]')?.addEventListener('click',()=>grammar.picker(ctx));
    panel.querySelector('[data-speech=set]')?.addEventListener('click',()=>editor(ctx,null));
    panel.querySelector('[data-speech=refresh]').onclick=ctx.refresh;
    const list=panel.querySelector('.hwList');
    try{
      const f=ctx.f, tasks=await f.getDocsFromServer(f.query(f.collection(ctx.db,'vivaClasses',ctx.code,'speakingTasks'),f.orderBy('due','desc')));
      if(panel.loadToken!==token||!panel.isConnected)return;
      list.textContent=tasks.empty?'No homework set for this class.':'';
      for(const doc of tasks.docs){
        const task={...doc.data(),id:doc.id},details=document.createElement('details'),body=document.createElement('div'),summary=document.createElement('summary');
        summary.textContent=task.title+' · Due '+dateLabel(task.due);details.append(summary,body);list.append(details);
        let loaded=false;details.ontoggle=async()=>{if(!details.open||loaded)return;loaded=true;try{await displayTask(body,ctx,task)}catch(e){body.textContent='Could not load responses. '+e.message;loaded=false}};
      }
    }catch(e){list.textContent='Could not load homework. '+e.message}
  }
  return {mount};
})();
