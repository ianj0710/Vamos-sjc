'use strict';
const $=id=>document.getElementById(id);
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const starter={id:'ciudad',name:'Mi ciudad',cards:[
['el barrio','the neighbourhood'],['la biblioteca','the library'],['el ayuntamiento','the town hall'],['la estación','the station'],['la plaza','the square'],['el mercado','the market'],['el polideportivo','the sports centre'],['a la derecha','on the right'],['cerca de','near'],['al lado de','next to'],['Lo mejor de mi barrio es el parque.','The best thing about my neighbourhood is the park.'],['Si pudiera, mejoraría el transporte público.','If I could, I would improve public transport.']
].map(([es,en])=>({es,en}))};
const modes=[['toro','Toro’s Tour','Dodge obstacles on Spanish streets','T','#fee5ac','#993f2a'],['cards','Flashcards','Flip, listen and recall','Aa','#deead5','#47693f'],['match','Match pairs','Pair up the translations','◈','#fae6ad','#8c6027'],['spell','Spell it','Type the missing translation','ñ','#f8d7c4','#985332']];
const key='viva.gcsespanish.v1';
let accounts=null, cloud=false, accountError='';
let state={sets:[],missed:{},current:'ciudad'},revision=0,email='',ready=!cloud,saving=false,dirty=false,blocked=false,view='studio';
function notify(s){$('status').textContent=s;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('status').textContent='',5000)}
async function persist(){if(!cloud){try{localStorage.setItem(key,JSON.stringify(state))}catch{notify('Browser storage unavailable. Changes last for this visit.')}return}
 dirty=true;if(saving||!ready||blocked)return;saving=true;
 try{while(dirty){dirty=false;revision=await accounts.save(JSON.parse(JSON.stringify(state)),revision)}}
 catch(e){dirty=true;blocked=true;message('Changes could not sync',String(e.message||e)+' Keep this tab open to copy any unsaved cards. Reload to retrieve your last saved set.')}finally{saving=false}}
const deck=()=>courses.active||state.sets.find(s=>s.id===state.current)||starter;
const signature=c=>JSON.stringify([c.es,c.en]);
function closeGame(){if(view==='activity'){$('activity').querySelector('[data-act=exit]')?.click()}}
function show(next){if(next==='admin' && $('adminLink').hidden)next='classes';view=next;$('adminLink').classList.toggle('active',next==='admin');if(next==='admin')staff.render();$('classesLink').classList.toggle('active',next==='classes');if(next==='classes')classroom.render();['home','sets','activity','classes','admin'].forEach(k=>$(k).hidden=(k==='home'?'studio':k)!==next);$('studioLink').classList.toggle('active',next==='studio'||next==='activity');$('setsLink').classList.toggle('active',next==='sets')}
function render(){const s=deck();$('title').textContent=s.name;$('desc').textContent=s.official?courses.names[s.course]:s===starter?'Places, directions and opinions about your town.':'Your Spanish words and phrases, ready to practise.';$('kind').textContent=s.official?(cloud?'COURSE TOPIC':'COURSE SAMPLE'):s===starter?'STARTER SET':'YOUR SET';$('count').textContent=s.cards.length+' cards';$('retry').disabled=!s.cards.some(c=>(state.missed[s.id]||[]).includes(signature(c)));$('edit').textContent=(s.official||s===starter)?'Make a copy':'Edit set';$('vocab').innerHTML=s.cards.map(c=>'<div class="row"><b lang="es">'+html(c.es)+'</b><span>'+html(c.en)+'</span></div>').join('');$('setlist').innerHTML=[starter,...state.sets].map((d,i)=>'<div class="setrow"><button data-set="'+i+'">'+html(d.name)+'</button><span>'+d.cards.length+' cards</span></div>').join('')}
function saveMiss(s,c){const list=state.missed[s.id]||=[];if(!list.includes(signature(c))){list.push(signature(c));persist()}}
function play(mode,missOnly=false){if(!ready)return;const s=deck();let cards=s.cards;if(missOnly)cards=cards.filter(c=>(state.missed[s.id]||[]).includes(signature(c)));else if(mode==='match'){const short=cards.filter(c=>c.es.length<=38&&c.en.length<=42);if(short.length>=2)cards=short}
 show('activity');window.scrollTo(0,0);if(mode==='toro'){playToroTour(cards,$('direction').value,()=>{show('studio');render()},c=>saveMiss(s,c));return}playActivity(mode,cards,$('direction').value,()=>{show('studio');render()},c=>saveMiss(s,c))}
function dialog(markup){$('dialogbody').innerHTML=markup;if(!$('modal').open)$('modal').showModal()}
function message(title,body){dialog('<h2>'+html(title)+'</h2><p>'+html(body)+'</p><button data-close>Close</button>')}
function editor(existing){if(!ready)return;const pairs=existing?.cards||[{es:'',en:''},{es:'',en:''}];dialog('<h2>'+(!existing?'Create a set':(existing.official||existing===starter)?'Copy study set':'Edit set')+'</h2><form id="editor"><label>Set title<input id="setname" maxlength="80" required></label><p>Spanish and English</p><div id="pairs"></div><button type="button" id="add">＋ Add card</button><details><summary>Paste from Google Sheets</summary><label>Paste two columns, Spanish first<textarea id="paste" rows="4"></textarea></label><button type="button" id="import">Add pasted cards</button></details><p class="notice" id="error" role="status"></p><div class="dialogactions"><button class="dark">Save set</button><button type="button" data-close>Cancel</button></div></form>');$('setname').value=existing?((existing.official||existing===starter)?existing.name+' – my copy':existing.name):'';
 function add(c){const row=document.createElement('div');row.className='pair';row.innerHTML='<input placeholder="Spanish" aria-label="Spanish" lang="es"><input placeholder="English" aria-label="English"><button type="button" aria-label="Remove card">×</button>';row.children[0].value=c.es;row.children[1].value=c.en;row.lastChild.onclick=()=>row.remove();$('pairs').append(row)}
 pairs.forEach(add);$('add').onclick=()=>{add({es:'',en:''});$('pairs').lastChild.firstChild.focus()};$('import').onclick=()=>{const rows=$('paste').value.trim().split(/\r?\n/).map(r=>r.split('\t'));if(rows.some(r=>r.length!==2||r.some(v=>!v.trim()))){$('error').textContent='Paste two complete columns copied from Sheets.';return}rows.forEach(([es,en])=>add({es,en}));$('paste').value='';$('error').textContent=rows.length+' cards added.'};
 $('editor').onsubmit=e=>{e.preventDefault();const cards=[...$('pairs').children].map(r=>({es:r.children[0].value.trim(),en:r.children[1].value.trim()})).filter(c=>c.es||c.en);const name=$('setname').value.trim();if(!name||!cards.length||cards.some(c=>!c.es||!c.en)){$('error').textContent='Give the set a title and complete both sides of each card.';return}const id=existing&&!existing.official&&existing!==starter?existing.id:crypto.randomUUID();const saved={id,name,cards};const idx=state.sets.findIndex(x=>x.id===id);if(idx<0)state.sets.push(saved);else state.sets[idx]=saved;courses.clear();state.current=id;$('modal').close();persist();location.hash='studio';show('studio');render()}}
$('modes').innerHTML=modes.map(([id,name,desc,icon,bg,fg])=>'<button class="mode" data-mode="'+id+'"><span class="art" style="--bg:'+bg+';--fg:'+fg+'"><i aria-hidden="true">'+icon+'</i></span><strong>'+name+'</strong><small>'+desc+'</small></button>').join('');
document.addEventListener('click',e=>{const b=e.target.closest('button,a');if(!b)return;if(b.hasAttribute('data-close'))$('modal').close();else if(b.hasAttribute('data-create'))editor(null);else if(b.dataset.mode)play(b.dataset.mode);else if(b.dataset.set!==undefined){courses.clear();state.current=[starter,...state.sets][Number(b.dataset.set)].id;persist();location.hash='studio';show('studio');render()}else if(b===$('studioLink')||b===$('setsLink')||b.classList.contains('brand')){closeGame();show(b===$('setsLink')?'sets':'studio')}});
$('startTour').onclick=()=>play('toro');$('start').onclick=()=>play('cards');$('retry').onclick=()=>play('cards',true);$('edit').onclick=()=>editor(deck());$('account').onclick=async()=>{
 if(!accounts){message('Google sign-in', accountError || 'Google sign-in will be available once the site owner connects Firebase. Guest sets are saved in this browser.');return}
 if(cloud){dialog('<h2>Google account</h2><p>'+html(email)+'</p><button id="signout">Sign out</button> <button data-close>Close</button>');
 $('signout').onclick=async()=>{if(saving||dirty){notify('Changes have not finished syncing.');return}try{await accounts.signOut()}catch(e){notify(e.message)}};return}
 try{await accounts.signIn()}catch(e){if(e.code!=='auth/popup-closed-by-user')message('Could not sign in',e.message)}
};
window.addEventListener('hashchange',()=>{closeGame();show(location.hash==='#admin'?'admin':location.hash==='#classes'?'classes':location.hash==='#sets'?'sets':'studio');render()});
async function init(){
 const configured=Boolean(window.vivaFirebaseConfig?.apiKey);
 ready=false;
 document.querySelectorAll('main').forEach(x=>x.inert=true);
 $('account').disabled=true;
 if(configured){
   try{accounts=await connectAccounts(window.vivaFirebaseConfig)}
   catch(e){accountError='Google sign-in could not connect. Reload to try again. '+e.message}
 }
 cloud=Boolean(accounts?.user);
 $('account').disabled=true;
 $('account').textContent=windowUser.displayName;
 if(cloud){
   email=accounts.user.email || 'Signed in with Google';
   try{const result=await accounts.load();if(result.state)state=result.state;revision=result.revision}
   catch(e){message('Could not load your saved sets','Check your connection and Firestore access, then reload. '+e.message);return}
 }else{
   try{const saved=localStorage.getItem(key);if(saved)state=JSON.parse(saved)}catch{notify('Local saving is unavailable.')}
 }
 if(cloud)await classroom.start(accounts);
 courses.controls();
 ready=true;
 document.querySelectorAll('main').forEach(x=>x.inert=false);
 show(location.hash==='#admin'?'admin':location.hash==='#classes'?'classes':location.hash==='#sets'?'sets':'studio');render();
}
window.addEventListener('beforeunload', event=>{if(cloud&&(dirty||saving)){event.preventDefault();event.returnValue=''}});
if(windowUser?.uid==='demo-teacher')document.querySelector('.demo-task').hidden=true;
if(session)init();
