'use strict';
const records=new Map();
const stamp=(ms=Date.now())=>({toDate:()=>new Date(ms),toMillis:()=>ms,valueOf:()=>ms});
const day=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return d.toLocaleDateString('sv-SE',{timeZone:'Europe/London'})};
const monday=new Date(day(0)+'T12:00:00Z');
monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
const group='vivaClasses/DEMOCLASS', task=group+'/speakingTasks/town';
const people=['Alba Rowan','Mateo Finch','Celia Vale','Leo Linden','Inés Brook','Nico Reed'];
const teacher={uid:'demo-teacher',displayName:'Ms Clara Sol',email:'clara@example.invalid'};
const student={uid:'p0',displayName:people[0],email:'alba@example.invalid'};
records.set(group,{owner:teacher.uid,name:'R15 Spanish',course:'gcse',topics:['gcse-town','gcse-travel'],goals:{cards:30,pairs:12,space:8,spell:10,games:3}});
records.set('vivaProfiles/'+teacher.uid,{role:'teacher'});
records.set('vivaProfiles/p0',{role:'student'});
records.set('vivaProfiles/p0/classes/DEMOCLASS',{name:'R15 Spanish'});
records.set(task,{title:'Un paseo por mi barrio',text:'Describe two places in your town. Give an opinion and explain why. Record your answer or write a short response.',due:day(3),link:'',voice:false,at:stamp()});
people.forEach((name,i)=>{
 const cards=[18,32,24,8,29,12][i],again=2+i;
 const weekly={cards,again,known:cards-again,visits:2+i%4,pairs:4+i*2,space:i+2,spell:4+i,games:1+i%3};
 records.set(group+'/members/p'+i,{name,weekly,total:Object.fromEntries(Object.entries(weekly).map(([k,v])=>[k,v*4])),week:monday.toISOString().slice(0,10),lastSeen:stamp(Date.now()-(i+1)*3600000)});
 if(i===1||i===2)records.set(task+'/replies/p'+i,{text:i===1?'En mi barrio hay un parque y una biblioteca. Me gusta el parque porque es tranquilo.':'Mi ciudad tiene un mercado y una estación. Prefiero el mercado porque es animado.',link:'',voice:false,at:stamp(Date.now()-86400000)});
});
records.set(task+'/replies/p1/feedback/one',{text:'You gave a clear reason with porque. Can you add a comparison?',voice:false,at:stamp(),author:teacher.uid});
window.vamosDemo={records,stamp,teacher,student,role:'student'};
const frame=document.getElementById('preview');
function openRole(role){
 window.vamosDemo.role=role;
 document.querySelectorAll('[data-role]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.role===role)));
 frame.title='Interactive Vamos '+role+' view';
 frame.src='studio.html?role='+role+(role==='teacher'?'#classes':'#studio');
}
document.querySelectorAll('[data-role]').forEach(button=>button.onclick=()=>{if(window.vamosDemo.role!==button.dataset.role)openRole(button.dataset.role)});
openRole('student');
