'use strict';
const courses=(()=>{
  const names={ks3:'KS3 Spanish',gcse:'Pearson Edexcel GCSE Spanish · 1SP1',alevel:'Pearson Edexcel A Level Spanish · 9SP0'};
  const topics=Object.values(courseMenu).flat();
  const byId=new Map(topics.map(topic=>[topic.id,topic]));
  let active=null, selection=0;
  const opts=(items,value)=>items.map(([id,label])=>'<option value="'+html(id)+'" '+(id===value?'selected':'')+'>'+html(label)+'</option>').join('');
  const options=value=>opts(Object.entries(names),value);
  const topicOptions=(level,value)=>opts(courseMenu[level].map(t=>[t.id,t.title]),value);
  function controls(){
    $('libraryCourse').innerHTML=options(classroom.preferredCourse);
    changeLevel();
  }
  function changeLevel(){
    const level=$('libraryCourse').value;
    $('libraryTopic').innerHTML=topicOptions(level);
    updateDescription();
  }
  function updateDescription(){
    $('grammarEntry').hidden=!cloud || $('libraryCourse').value!=='gcse';
    const topic=byId.get($('libraryTopic').value);
    $('courseInfo').textContent=cloud?topic.total+' cards in this topic.':topic.sample.length+' sample cards. Sign in for the full topic.';
  }
  async function open(id){
    const topic=byId.get(id);if(!topic)return;
    const ticket=++selection;
    const level=id.split('-')[0];
    $('libraryCourse').value=level;$('libraryTopic').innerHTML=topicOptions(level,id);$('libraryTopic').value=id;updateDescription();
    let cards=topic.sample;
    if(cloud){
      const f=accounts.firestore;
      try{
        const snapshot=await f.getDocFromServer(f.doc(accounts.db,'vivaCourseTopics',id));
        if(!snapshot.exists())throw Error('The full topic has not been imported. Ask your ¡VamoSJC! administrator to import the course cards.');
        cards=snapshot.data().cards;
      }catch(e){if(ticket===selection)message('Course topic unavailable',e.message);return}
    }
    if(ticket!==selection)return;
    active={id,name:topic.title,cards,course:level,official:true};
    closeGame();location.hash='studio';show('studio');render();
  }
  function classPanel(group,teacher){
    const level=group.course||'gcse';
    const assigned=(group.topics||[]).filter(id=>byId.has(id));
    let result='<section class="curriculum"><h3>Class course</h3>';
    if(teacher)result+='<form id="levelForm"><label>Course <select name="level">'+options(level)+'</select></label> <button>Save course</button></form>';
    else result+='<p>'+html(names[level])+'</p>';
    result+='<button data-browse="'+level+'">Browse class course</button><h3>Assigned topics</h3>';
    if(teacher){
      const groups=Object.entries(courseMenu).map(([key,items])=>
        '<div data-topic-level="'+key+'" '+(key===level?'':'hidden')+'>'+items.map(t=>
          '<label><input type="checkbox" name="topics" value="'+html(t.id)+'" '+(assigned.includes(t.id)?'checked':'')+'>'+html(t.title)+'</label>'
        ).join('')+'</div>').join('');
      result+='<form id="topicForm"><label>Show topics from <select id="assignLevel">'+options(level)+'</select></label>'+
        '<div class="topic-actions"><button type="button" data-pick="all">Select all</button> <button type="button" data-pick="none">Deselect all</button></div>'+
        '<fieldset><legend>Topics to assign</legend>'+groups+'</fieldset><button class="dark">Save topics</button></form>';
    }else if(assigned.length){
      result+='<ul>'+assigned.map(id=>'<li><button data-study="'+html(id)+'">'+html(names[id.split('-')[0]]+' · '+byId.get(id).title)+'</button></li>').join('')+'</ul>';
    }else result+='<p>Your teacher’s topic selections will appear here.</p>';
    return result+'</section>';
  }
  async function importBank(file){
    if(!file)return;
    const status=$('importStatus');status.textContent='Checking course cards…';
    try{
      const bank=JSON.parse(await file.text()), batch=accounts.firestore.writeBatch(accounts.db);
      for(const t of topics){
        const cards=bank[t.id];if(!Array.isArray(cards)||cards.length!==t.total||cards.some(c=>typeof c.es!=='string'||!c.es.trim()||typeof c.en!=='string'||!c.en.trim()))throw Error('Choose the course-cards.json supplied with this version of ¡VamoSJC!.');
        batch.set(accounts.firestore.doc(accounts.db,'vivaCourseTopics',t.id),{cards});
      }
      await batch.commit();status.textContent='Imported '+topics.length+' topics. Signed-in pupils can now open the full course cards.';
    }catch(e){status.textContent='Import failed. '+e.message}
  }
  document.addEventListener('change',e=>{
    if(e.target.id==='libraryCourse')changeLevel();
    if(e.target.id==='libraryTopic')updateDescription();
    if(e.target.id==='assignLevel')for(const group of e.target.form.querySelectorAll('[data-topic-level]'))group.hidden=group.dataset.topicLevel!==e.target.value;
    if(e.target.id==='bankFile')importBank(e.target.files[0]);
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.pick){
      for(const input of b.form.querySelectorAll('[data-topic-level]:not([hidden]) input'))input.checked=b.dataset.pick==='all';
    }
    if(b.dataset.browse){$('libraryCourse').value=b.dataset.browse;changeLevel();location.hash='studio';show('studio');$('libraryCourse').focus()}
    if(b.dataset.study)open(b.dataset.study);
    if(b.id==='openCourse')open($('libraryTopic').value);
  });
  return {names,options,classPanel,controls,updateDescription,get active(){return active},clear(){active=null;selection++}};
})();
