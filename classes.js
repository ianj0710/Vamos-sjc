'use strict';
const classroom = (() => {
  const labels = {visits:'Visits', cards:'Cards reviewed', known:'Got it', again:'Practise again', pairs:'Pairs matched', space:'Space answers (past activity)', spell:'Spell It answers', games:'Games finished'};
  const targets = ['cards','pairs','spell','games'];
  const blank = () => Object.fromEntries(Object.keys(labels).map(k => [k,0]));
  const week = (now=new Date()) => {
    const day = new Date(now.toLocaleDateString('sv-SE',{timeZone:'Europe/London'})+'T12:00:00Z');
    day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);
    return day.toISOString().slice(0,10);
  };
  let f, db, user, role, groups=[], selected, issue='', rendering=0;
  let preferredCourse='gcse';
  let queue=Promise.resolve(), pending=0, lastPulse=0;
  const ref=(...path)=>f.doc(db,...path);
  const groupRef=id=>ref('vivaClasses',id);
  const memberRef=id=>ref('vivaClasses',id,'members',user.uid);
  const box=()=>document.getElementById('classroom');
  const read=async r=>(await f.getDocFromServer(r)).data();
  async function listGroups(){
    const found=new Map();
    if(role==='teacher'){
      const owned=await f.getDocsFromServer(f.query(f.collection(db,'vivaClasses'),f.where('owner','==',user.uid)));
      owned.docs.forEach(d=>found.set(d.id,d.data()));
      const shared=await f.getDocsFromServer(f.query(f.collection(db,'vivaClassStaff'),f.where('email','==',user.email)));
      await Promise.all(shared.docs.map(async doc=>{
        const code=doc.data().code;
        if(!found.has(code))found.set(code,await read(groupRef(code)));
      }));
    }else{
      const links=await f.getDocsFromServer(f.collection(db,'vivaProfiles',user.uid,'classes'));
      const invited=new Set();
      if(googleId){
        const rosters=await f.getDocsFromServer(f.collection(db,'vivaGooglePupils',googleId,'classes'));
        rosters.docs.forEach(d=>invited.add(d.id));
      }
      const ids=new Set([...links.docs.map(d=>d.id),...invited]);
      await Promise.all([...ids].map(async code=>{
        const group=await read(groupRef(code));
        if(!group || group.deleted || (group.googleCourse && !invited.has(code)))return;
        if(invited.has(code))await ensureMember(code,group);
        found.set(code,group);
      }));
    }
    groups=[...found].filter(([,g])=>g && !g.deleted).map(([id,g])=>({...g,id})).sort((a,b)=>a.name.localeCompare(b.name));
    if(!groups.some(g=>g.id===selected))selected=groups[0]?.id;
  }
  let schoolAccount,googleId;
  async function start(account){
    schoolAccount=account;
    googleId=account.user.providerData?.find(p=>p.providerId==='google.com')?.uid;
    ({db,firestore:f,user}=account);
    try{
      role=(await read(ref('vivaProfiles',user.uid)))?.role;
      await staff.start(account);
      if(staff.approved && role!=='teacher')await chooseRole('teacher');
      if(!role)location.hash='classes';
      else {await listGroups();if(role==='student'&&selected)preferredCourse=(await read(groupRef(selected)))?.course||'gcse';record('visit')}
    }catch(e){issue='Classes could not load. Check your connection and the updated Firestore rules. '+e.message}
  }
  async function chooseRole(value){
    if(value==='teacher' && !await staff.checkOrRequest())return;
    await f.setDoc(ref('vivaProfiles',user.uid),{role:value});role=value;
    await listGroups();
  }
  async function create(name,course){
    const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code=Array.from(crypto.getRandomValues(new Uint8Array(9)),n=>alphabet[n%alphabet.length]).join('');
    await f.runTransaction(db,async t=>{
      if((await t.get(groupRef(code))).exists())throw Error('That code is taken. Please try again.');
      t.set(groupRef(code),{owner:user.uid,name,goals:{},course});
    });
    selected=code;await listGroups();
  }
  async function join(code){
    const group=await read(groupRef(code));if(!group)throw Error('Class not found. Check the code with your teacher.');
    if(group.deleted)throw Error('This class has been deleted.');
    await ensureMember(code,group);
    selected=code;await listGroups();record('visit',true);
  }
  async function ensureMember(code,group){
    await f.runTransaction(db,async t=>{
      const r=memberRef(code);if((await t.get(r)).exists())return;
      t.set(r,{name:user.displayName||user.email,week:week(),weekly:blank(),total:blank(),lastSeen:null,...(group.googleCourse?{googleId}:{})});
      t.set(ref('vivaProfiles',user.uid,'classes',code),{name:group.name});
    });
  }
  async function syncClass(){
    const data=await googleClasses.choose(schoolAccount);
    if(!data)return;
    await f.runTransaction(db,async t=>{
      const group=groupRef(data.code), snap=await t.get(group);
      const register=ref('vivaGoogleRegisters',data.code);
      let previous;
      if(snap.exists()){
        const old=snap.data();
        if(old.deleted)throw Error('This imported class has been deleted.');
        if(old.googleCourse!==data.id || old.owner!==user.uid)throw Error('This class is already linked. Ask its owner to sync it or add you as a co-teacher.');
        previous=(await t.get(register)).data();
      }else{
        t.set(group,{name:data.name,owner:user.uid,goals:{},course:data.level,googleCourse:data.id});
      }
      const oldIds=new Set(previous?.ids||[]),newIds=new Set(data.ids);
      for(const id of oldIds){
        if(!newIds.has(id))t.delete(ref('vivaGooglePupils',id,'classes',data.code));
      }
      for(const id of newIds){
        if(!oldIds.has(id))t.set(ref('vivaGooglePupils',id,'classes',data.code),{enrolled:true});
      }
      t.set(register,{ids:data.ids,names:data.names});
    });
    selected=data.code;await listGroups();notify('Class synced · '+data.ids.length+' pupils.');
  }
  function record(kind,force=false){
    if(role!=='student'||!groups.length)return;
    if(kind==='visit'&&!force&&Date.now()-lastPulse<60000)return;
    lastPulse=Date.now();
    const ids=groups.map(g=>g.id), at=new Date(),period=week(at);
    pending++;
    queue=queue.then(async()=>{
      for(const id of ids){
        await f.runTransaction(db,async t=>{
          const r=memberRef(id), old=(await t.get(r)).data();
          if(!old)return;
          const total={...old.total}, weekly=old.week===period?{...old.weekly}:blank();
          const change=k=>{total[k]++;weekly[k]++};
          const last=old.lastSeen?.toMillis()||0;
          if(at.getTime()-last>=1800000)change('visits');
          if(kind!=='visit'){change(kind);if(kind==='known'||kind==='again')change('cards')}
          t.update(r,{total,weekly,week:period,lastSeen:f.serverTimestamp()});
        });
      }
    }).catch(e=>{notify('Some class activity could not sync. Check your connection.');console.warn('Class progress sync:',e.code||'unavailable')}).finally(()=>pending--);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)record('visit')});
  document.addEventListener('pointerdown',()=>{if(Date.now()-lastPulse>300000)record('visit')});
  document.addEventListener('keydown',()=>{if(Date.now()-lastPulse>300000)record('visit')});
  window.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue=''}});
  const btn=(action,label)=>'<button data-course="'+action+'">'+label+'</button>';
  function progress(data,goals){
    const w=data?.week===week()?data.weekly:blank();
    const active=targets.filter(k=>goals[k]>0);
    return active.map(k=>'<label class="goal"><span>'+labels[k]+' <b>'+w[k]+' / '+goals[k]+'</b></span><progress max="'+goals[k]+'" value="'+Math.min(w[k],goals[k])+'"></progress></label>').join('')||'<small>No weekly goals set yet.</small>';
  }
  function stats(data){
    const values=data.week===week()?data.weekly:blank();
    return '<table><thead><tr><th>Activity</th><th>This week</th><th>Since joining</th></tr></thead><tbody>'+Object.keys(labels).map(k=>'<tr><th>'+labels[k]+'</th><td>'+values[k]+'</td><td>'+data.total[k]+'</td></tr>').join('')+'</tbody></table>';
  }
  function lastSeen(data){return data.lastSeen?.toDate().toLocaleString('en-GB',{timeZone:'Europe/London',dateStyle:'short',timeStyle:'short'})||'No visit recorded'}
  function weeklyOverview(pupils, goals) {
    const columns = targets.filter(key => key === 'cards' || key === 'games' || goals[key] > 0);
    const headings = columns.map(key => '<th scope="col">'+labels[key]+'</th>').join('');
    const rows = pupils.map((pupil,index) => {
      const counts = pupil.week === week() ? pupil.weekly : blank();
      const cells = columns.map(key => {
        const value = Number(counts?.[key]) || 0;
        const target = Number(goals[key]) || 0;
        if (!target) return '<td>'+value+'</td>';
        return '<td><b>'+value+' / '+target+'</b><progress aria-label="'+labels[key]+'" value="'+Math.min(value,target)+'" max="'+target+'"></progress></td>';
      }).join('');
      return '<tr><th scope="row"><button data-pupil="'+index+'">'+html(pupil.name)+'</button></th>'+cells+'<td>'+(counts?.visits || 0)+'</td><td>'+lastSeen(pupil)+'</td></tr>';
    }).join('');
    return '<div class="dashboard-grid"><section class="overview"><div class="progress-heading"><h3>Weekly pupil progress</h3><button type="button" id="showGoals" aria-haspopup="dialog">Set weekly goals</button></div><p>Week beginning '+week()+'</p><div class="table-scroll" tabindex="0" aria-label="Weekly pupil progress"><table><thead><tr><th scope="col">Pupil</th>'+headings+'<th scope="col">Visits</th><th scope="col">Last active</th></tr></thead><tbody>'+rows+'</tbody></table></div></section><aside id="pupilDetail" class="pupil" aria-live="polite"><h3>Activity breakdown</h3><p>Select a pupil to see their weekly and total activity.</p></aside></div>';
  }
  async function render(){
    const ticket=++rendering;
    const management=box().querySelector('details[data-manage]');
    const keepManagementOpen=management?.open && management.dataset.manage===selected;
    if(!user){box().innerHTML='<p>Sign in with Google to join a class or see your goals.</p>';return}
    if(issue){box().textContent=issue;return}
    if(!role && staff.pending){box().innerHTML='<h2>Teacher approval pending</h2><p>A ¡VamoSJC! administrator can now review your Google email address. Check back here after approval.</p>'+btn('teacher','Check approval')+' '+btn('student','Continue as student');return}
    if(!role){box().innerHTML='<h2>How will you use ¡VamoSJC!?</h2><p>Choose your role for this Google account.</p>'+btn('student','Student')+' '+btn('teacher','Teacher');return}
    box().innerHTML='<p>Loading classes…</p>';
    try{
      await queue;
      const teacher=role==='teacher';
      const group=selected?await read(groupRef(selected)):null;
      let pupils=[];
      if(group){
        if(teacher){const snapshot=await f.getDocsFromServer(f.collection(db,'vivaClasses',selected,'members'));pupils=snapshot.docs.map(d=>({...d.data(),uid:d.id})).sort((a,b)=>a.name.localeCompare(b.name))}
        else{const own=await read(memberRef(selected));if(own)pupils=[own]}
      }
      if(teacher && group?.googleCourse){
        const roster=await read(ref('vivaGoogleRegisters',selected));
        const linked=new Map(pupils.map(p=>[p.googleId,p]));
        pupils=(roster?.ids||[]).map(id=>linked.get(id)||{name:roster.names[id],week:week(),weekly:blank(),total:blank()}).sort((a,b)=>a.name.localeCompare(b.name));
      }
      let staffPanel='';
      if(teacher && group && group.owner===user.uid){
        const staffQuery=f.query(f.collection(db,'vivaClassStaff'),f.where('owner','==',user.uid));
        const assignments=await f.getDocsFromServer(staffQuery);
        const colleagues=assignments.docs.map(doc=>doc.data()).filter(item=>item.code===selected);
        const rows=colleagues.sort((a,b)=>a.email.localeCompare(b.email)).map(item=>
          '<li>'+html(item.email)+' <button type="button" data-remove-staff="'+html(item.email)+'">Remove</button></li>').join('');
        staffPanel='<details class="settings-box"><summary>Class teachers</summary><p>You own this class. Added teachers can see pupil progress and submissions, assign work and edit weekly goals.</p>'+
          (rows?'<ul>'+rows+'</ul>':'<p>You are the only teacher assigned.</p>')+
          '<form id="coTeacherForm"><label>Approved teacher’s Google email<input type="email" name="email" required autocomplete="off"></label><button class="dark">Add teacher</button></form></details>';
      }
      if(ticket!==rendering)return;
      let content='<form id="courseForm"><label>'+ (teacher?'New class name':'Class join code')+' <input name="value" required maxlength="'+(teacher?'80':'12')+'" placeholder="'+(teacher?'e.g. R15 Spanish':'Enter your teacher’s code')+'"></label>'+(teacher?'<label>Class course <select name="level">'+courses.options('gcse')+'</select></label>':'')+'<button class="dark">'+(teacher?'Create class':'Join class')+'</button></form>';
      if(teacher && groups.length)content='<details class="settings-box"><summary>Create a class</summary>'+content+'</details>';
      if(teacher)content+=btn('sync','Sync Google Classroom');
      if(!teacher)content+='<p><small>Joining shares your name and revision totals with the class teacher from today.</small></p>';
      if(!groups.length)content+=btn('refresh','Refresh classes');
      if(groups.length)content+='<label>Class <select id="courseSelect">'+groups.map(g=>'<option value="'+html(g.id)+'" '+(g.id===selected?'selected':'')+'>'+html(g.name)+'</option>').join('')+'</select></label> '+btn('refresh','Refresh');
      if(group){
        content+='<h2>'+html(group.name)+'</h2>';
        if(teacher){
          content+='<details class="settings-box" data-manage="'+html(selected)+'" '+(keepManagementOpen?'open':'')+'><summary>Manage class</summary><p>'+(group.googleCourse?'Class reference':'Student join code')+' <strong class="code">'+html(selected)+'</strong></p><form id="renameClass"><label>Class name<input name="name" required maxlength="80" value="'+html(group.name)+'"></label><button>Save name</button></form>'+staffPanel+courses.classPanel(group,true);
          if(group.owner===user.uid)content+=btn('delete','Delete class');
          content+='</details>';
          content+=weeklyOverview(pupils,group.goals || {});
        }
        content+='<section id="speakingPanel" class="curriculum"></section>';
        if(!teacher)content+=courses.classPanel(group,false);
        if(!teacher)content+='<h3>My weekly goals</h3>';
        content+='<p>Week beginning '+week()+'. A new visit starts after 30 minutes without activity. Games finished counts Match and Toro’s Tour rounds.</p>';
        if(!pupils.length && teacher)content+=group.googleCourse?'<p>No pupils on the synced register.</p>':'<p>Open Manage class to find the join code for your pupils.</p>';
        if(!teacher)for(const pupil of pupils){
          const w=pupil.week===week()?pupil.weekly:blank();
          content+='<article class="pupil">'+(teacher?'<h3>'+html(pupil.name)+'</h3>':'')+progress(pupil,group.goals)+'<p>'+w.visits+(w.visits===1?' visit':' visits')+' · '+w.cards+(w.cards===1?' card':' cards')+' · '+w.games+(w.games===1?' game':' games')+' this week</p><small>Last active '+lastSeen(pupil)+'</small><details '+(teacher?'':'open')+'><summary>Activity breakdown</summary>'+stats(pupil)+'</details></article>';
        }
      }
      if(!teacher)content+='<p>'+btn('teacher',staff.pending?'Check teacher approval':'Request teacher access')+'</p>';
      box().innerHTML=content;
      if(teacher && group){
        const trigger=$('showGoals'), dialog=$('goalEditor'), goals=group.goals||{};
        trigger.onclick=()=>{
          dialog.innerHTML='<h2 id="goalHeading">Weekly goals</h2><p>'+html(group.name)+'</p><form id="goalsForm"><p>Set a target per pupil. Use 0 to switch a target off.</p><div class="targetgrid">'+targets.map(k=>'<label>'+labels[k]+'<input type="number" name="'+k+'" min="0" max="9999" required value="'+(goals[k]||0)+'"></label>').join('')+'</div><div class="dialogactions"><button class="dark">Save goals</button><button type="button" data-close-goals>Cancel</button></div><p role="alert"></p></form>';
          const form=dialog.querySelector('form'), target=groupRef(selected);
          form.querySelector('[data-close-goals]').onclick=()=>dialog.close();
          form.onsubmit=async event=>{
            event.preventDefault();
            const values=new FormData(form);
            form.inert=true;
            dialog.oncancel=e=>e.preventDefault();
            try{
              await f.updateDoc(target,{goals:{space:0,...Object.fromEntries(targets.map(k=>[k,Number(values.get(k))]))}});
              dialog.close();await render();$('showGoals')?.focus();notify('Weekly goals saved.');
            }catch(error){form.querySelector('[role=alert]').textContent=error.message}
            finally{form.inert=false;dialog.oncancel=null}
          };
          dialog.showModal();
        };
      }
      if(teacher && pupils.length){
        const detail = $('pupilDetail');
        box().querySelectorAll('[data-pupil]').forEach(button => {
          button.onclick = () => {
            const pupil = pupils[Number(button.dataset.pupil)];
            box().querySelector('[data-pupil][aria-current]')?.removeAttribute('aria-current');
            button.setAttribute('aria-current','true');
            detail.innerHTML='<h3>'+html(pupil.name)+'</h3>'+stats(pupil)+'<p>Last active '+lastSeen(pupil)+'</p>';
            if(window.matchMedia('(max-width: 1100px)').matches)detail.scrollIntoView({block:'nearest'});
          };
        });
      }
      if(group)speaking.mount($('speakingPanel'),{f,db,user,code:selected,name:group.name,course:group.course||'gcse',teacher,pupils});
    }catch(e){if(ticket===rendering)box().textContent='Could not load class progress. '+e.message}
  }
  async function action(task){
    box().inert=true;
    try{await task();await render()}catch(e){message('Classes',e.message)}finally{box().inert=false}
  }
  document.addEventListener('click',e=>{
    const email=e.target.closest('[data-remove-staff]')?.dataset.removeStaff;
    if(email && window.confirm('Remove '+email+' from this class?')){
      const grant=ref('vivaClassStaff',selected+':'+email);
      action(()=>f.deleteDoc(grant));
      return;
    }
    const op=e.target.closest('[data-course]')?.dataset.course;
    if(op==='sync' && role==='teacher')action(syncClass);
    if(op==='delete' && role==='teacher'){
      const group=groups.find(g=>g.id===selected);
      if(group?.owner===user.uid && window.confirm('Delete “'+group.name+'” from ¡VamoSJC!? All pupils and teachers will lose access to this class and its homework. Stored records are retained. Google Classroom is unaffected.')){
        const target=groupRef(selected);
        action(async()=>{await f.updateDoc(target,{deleted:true});await listGroups();});
      }
    }
    if(op==='refresh')action(listGroups);
    if(op==='teacher'||op==='student')action(()=>chooseRole(op));
  });
  document.addEventListener('change',e=>{if(e.target.id==='courseSelect'){selected=e.target.value;render()}});
  document.addEventListener('submit',e=>{
    if(e.target.id==='renameClass'){
      e.preventDefault();
      const name=new FormData(e.target).get('name').trim(),target=groupRef(selected);
      if(!name){message('Class name','Enter a class name.');return}
      action(async()=>{await f.updateDoc(target,{name});await listGroups();});
      return;
    }
    if(e.target.id==='coTeacherForm'){
      e.preventDefault();
      const email=new FormData(e.target).get('email').trim().toLowerCase();
      if(email===user.email.toLowerCase()){message('Class teachers','You already own this class.');return}
      const code=selected, group=groups.find(item=>item.id===code);
      action(async()=>{
        try{
          await f.setDoc(ref('vivaClassStaff',code+':'+email),{code,email,name:group.name,owner:user.uid});
        }catch(error){
          if(error.code==='permission-denied')throw Error('Check the email, confirm the teacher has administrator approval, and check that the co-teacher Firestore rules are published.');
          throw error;
        }
        notify('Teacher added to '+group.name+'.');
      });
      return;
    }
    if(!['courseForm','levelForm','topicForm'].includes(e.target.id))return;
    e.preventDefault();const data=new FormData(e.target);
    if(e.target.id==='topicForm'){
      const changes=[...e.target.querySelectorAll('[name=topics]')].filter(input=>input.checked!==input.defaultChecked);
      const target=groupRef(selected);
      action(async()=>{
        if(changes.length)await f.runTransaction(db,async transaction=>{
          const current=new Set((await transaction.get(target)).data().topics||[]);
          for(const input of changes){if(input.checked)current.add(input.value);else current.delete(input.value)}
          transaction.update(target,{topics:[...current]});
        });
        notify('Class topics saved.');
      });
      return;
    }
    if(e.target.id==='levelForm'){action(()=>f.updateDoc(groupRef(selected),{course:data.get('level')}));return}
    if(e.target.id==='courseForm'){
      const value=data.get('value').trim();if(!value)return;
      action(()=>role==='teacher'?create(value,data.get('level')):join(value.toUpperCase()));
    }
  });
  return {start,render,record,get preferredCourse(){return preferredCourse}};
})();
