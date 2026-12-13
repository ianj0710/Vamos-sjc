'use strict';
const staff = (() => {
  const ownerEmail = 'ijones@stjohnscollegecardiff.com';
  let db, api, user, approved=false, pending=false, administrator=false;
  const entry=(collection,email)=>api.doc(db,collection,email);
  const ownTeacher=()=>entry('vivaTeachers',user.email);
  const ownRequest=()=>entry('vivaTeacherRequests',user.email);
  const panel=()=>document.getElementById('adminPanel');

  async function start(account){
    ({db,firestore:api,user}=account);
    const founder=user.emailVerified && user.email===ownerEmail;
    const teacher=founder?null:(await api.getDocFromServer(ownTeacher())).data();
    approved=Boolean(founder||teacher?.enabled);
    administrator=Boolean(founder||(approved&&teacher?.admin));
    pending=!approved && (await api.getDocFromServer(ownRequest())).exists();
    document.getElementById('adminLink').hidden=!administrator;
  }

  async function checkOrRequest(){
    if(approved)return true;
    const result=await api.runTransaction(db,async tx=>{
      const teacher=await tx.get(ownTeacher());
      if(teacher.data()?.enabled)return true;
      if(!(await tx.get(ownRequest())).exists())tx.set(ownRequest(),{requestedAt:api.serverTimestamp()});
      return false;
    });
    approved=result;pending=!approved;
    if(pending)notify('Your teacher request is awaiting approval.');
    return approved;
  }

  function button(action,email,label){
    return '<button type="button" data-staff="'+action+'" data-email="'+html(email)+'">'+label+'</button>';
  }
  async function render(){
    if(!administrator)return;
    const area=panel();
    area.textContent='Loading teacher accounts…';
    try{
      const [requests,teachers]=await Promise.all(['vivaTeacherRequests','vivaTeachers'].map(name=>api.getDocsFromServer(api.collection(db,name))));
      const pendingRows=requests.docs.map(d=>'<li><strong>'+html(d.id)+'</strong><div>'+button('approve',d.id,'Approve teacher')+button('decline',d.id,'Decline')+'</div></li>').join('');
      const teacherRows=teachers.docs.filter(d=>d.data().enabled && d.id!==ownerEmail).sort((a,b)=>a.id.localeCompare(b.id)).map(d=>{
        const isAdmin=d.data().admin===true;
        return '<li><div><strong>'+html(d.id)+'</strong><small>'+(isAdmin?'Administrator':'Teacher')+'</small></div>'+
          (d.id===user.email?'':button(isAdmin?'demote':'promote',d.id,isAdmin?'Remove admin access':'Make admin'))+'</li>';
      }).join('');
      area.innerHTML='<section class="course-import"><h2>Course library</h2><label>Import course-cards.json <input type="file" id="bankFile" accept=".json"></label><p id="importStatus" role="status"></p></section><button type="button" data-staff="refresh">Refresh</button><h2>Pending requests ('+requests.size+')</h2>'+
        (pendingRows?'<ul>'+pendingRows+'</ul>':'<p>No teachers waiting for approval.</p>')+
        '<h2>Approved staff</h2><ul><li><div><strong>'+html(ownerEmail)+'</strong><small>Founding administrator</small></div></li>'+teacherRows+'</ul>';
    }catch(e){area.textContent='Could not load teacher approvals. '+e.message}
  }

  async function decide(action,email){
    const teacher=entry('vivaTeachers',email);
    if(action==='promote'||action==='demote'){
      await api.updateDoc(teacher,{admin:action==='promote'});return;
    }
    const request=entry('vivaTeacherRequests',email);
    await api.runTransaction(db,async tx=>{
      if(!(await tx.get(request)).exists())throw Error('Another administrator has already reviewed this request.');
      if(action==='approve' && !(await tx.get(teacher)).data()?.enabled)tx.set(teacher,{enabled:true});
      tx.delete(request);
    });
  }

  document.addEventListener('click',async event=>{
    const control=event.target.closest('[data-staff]');
    if(!control||!administrator)return;
    const action=control.dataset.staff,email=control.dataset.email;
    if(action==='refresh'){await render();return}
    const question={promote:'Allow '+email+' to approve teachers and appoint other administrators?',demote:'Remove administrator rights from '+email+'? They will keep their teacher access.',decline:'Decline the teacher request from '+email+'?'};
    if(question[action]&&!window.confirm(question[action]))return;
    panel().inert=true;
    try{await decide(action,email);notify('Staff access updated.')}catch(e){message('Teacher approvals',e.message)}
    finally{await render();panel().inert=false}
  });
  return {start,checkOrRequest,render,get approved(){return approved},get pending(){return pending}};
})();
