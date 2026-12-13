'use strict';
if(!parent.vamosDemo)location.replace('/demo/');
const session=parent.vamosDemo;
const windowUser=session?.[session.role];
const path=(...parts)=>parts.filter(Boolean).join('/');
function doc(...parts){return parts.length===1?path(parts[0],crypto.randomUUID()):path(...parts)}
const snapshot=ref=>({id:ref.split('/').pop(),ref,exists:()=>session.records.has(ref),data:()=>session.records.get(ref)});
function queryDocs(query){
 const {collection,filter,order}=typeof query==='string'?{collection:query}:query;
 const docs=[...session.records.keys()].filter(ref=>ref.startsWith(collection+'/')&&!ref.slice(collection.length+1).includes('/')).map(snapshot)
 .filter(item=>(!filter||item.data()[filter.key]===filter.value)&&(!order||item.data()[order.key]!==undefined));
 if(order)docs.sort((a,b)=>{const x=a.data()[order.key],y=b.data()[order.key];return (x>y?1:x<y?-1:0)*(order.dir==='desc'?-1:1)});
 return {docs,empty:!docs.length};
}
function batch(){
 const writes=[];
 return {get:async ref=>snapshot(ref),set:(ref,v)=>writes.push(()=>session.records.set(ref,v)),update:(ref,v)=>writes.push(()=>session.records.set(ref,{...session.records.get(ref),...v})),delete:ref=>writes.push(()=>session.records.delete(ref)),commit:async()=>writes.forEach(fn=>fn())};
}
const api={Bytes:{fromUint8Array:bytes=>({toUint8Array:()=>bytes})},doc,collection:path,where:(key,op,value)=>({filter:{key,value}}),orderBy:(key,dir)=>({order:{key,dir}}),query:(collection,...parts)=>Object.assign({collection},...parts),getDocFromServer:async ref=>snapshot(ref),getDocsFromServer:async q=>queryDocs(q),serverTimestamp:()=>session.stamp(),writeBatch:batch,
 runTransaction:async(db,fn)=>{const tx=batch();const result=await fn(tx);await tx.commit();return result},
 setDoc:async(ref,v)=>session.records.set(ref,v),deleteDoc:async ref=>session.records.delete(ref),updateDoc:async(ref,v)=>session.records.set(ref,{...session.records.get(ref),...v})};
async function connectAccounts(){
 const user=windowUser;
 for(const topic of Object.values(courseMenu).flat()){
   const cards=topic.id==='gcse-town'?[...topic.sample,...starter.cards.filter(card=>!topic.sample.some(sample=>sample.es===card.es))]:topic.sample;
   topic.demoCount=cards.length;
   session.records.set('vivaCourseTopics/'+topic.id,{cards});
 }
 const key='demoSets/'+user.uid;
 return {user,firestore:api,db:'',load:async()=>session.records.get(key)||{revision:0},save:async(state,revision)=>{session.records.set(key,{state,revision:revision+1});return revision+1}};
}
const staff={approved:windowUser?.uid==='demo-teacher',pending:false,start:async()=>{}};
const googleClasses={choose:async()=>{message('Google Classroom sync','On the school site, a teacher can import their Google Classroom register. This preview uses the six fictional pupils in R15 Spanish.');return null}};
window.vivaFirebaseConfig={apiKey:'demo'};
