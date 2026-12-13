'use strict';
const googleClasses = (() => {
  async function list(token, path, key, params = {}) {
    const rows = [];
    let pageToken = '';
    do {
      const url = new URL('https://classroom.googleapis.com/v1/' + path);
      url.search = new URLSearchParams({...params,pageSize:'100',pageToken});
      const response = await fetch(url,{headers:{Authorization:'Bearer '+token}});
      const body = await response.json();
      if (!response.ok) throw Error(body.error?.message || 'Google Classroom could not load.');
      rows.push(...(body[key] || []));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return rows;
  }
  async function choose(account) {
    const token = await account.classroomToken();
    const courses = await list(token,'courses','courses',{teacherId:'me',courseStates:'ACTIVE'});
    if (!courses.length) throw Error('No active Google Classroom courses were found for this teacher.');
    const picker = document.createElement('dialog');
    picker.setAttribute('aria-label','Import Google Classroom');
    picker.innerHTML='<form method="dialog"><h2>Sync a Google Classroom</h2><label>Class <select name="class"></select></label><label>Spanish course for a new class <select name="level"><option value="gcse">GCSE</option><option value="ks3">KS3</option><option value="alevel">A Level</option></select></label><p>Import the current register or refresh a previously imported class. Pupils access it with their school Google account.</p><button value="sync" class="dark">Sync class</button> <button value="cancel">Cancel</button></form>';
    for (const course of courses) picker.querySelector('[name=class]').add(new Option([course.name,course.section].filter(Boolean).join(' · '),course.id));
    document.body.append(picker);
    picker.showModal();
    await new Promise(resolve=>picker.addEventListener('close',resolve,{once:true}));
    const id=picker.querySelector('[name=class]').value, level=picker.querySelector('[name=level]').value;
    picker.remove();
    if(picker.returnValue!=='sync')return;
    const course=courses.find(entry=>entry.id===id);
    const students=await list(token,'courses/'+encodeURIComponent(id)+'/students','students');
    const names=Object.fromEntries(students.map(s=>[s.userId,s.profile.name.fullName]));
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('classroom:'+id)));
    const code=Array.from(bytes.slice(0,9),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join('');
    return {id,level,code,name:course.name.slice(0,80),names,ids:Object.keys(names)};
  }
  return {choose};
})();
