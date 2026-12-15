import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowLeft, Camera, ChevronRight, UserRound } from 'lucide-react';
import './council-test.css';
type Choice='yes'|'no';
type Roster={student_id:string;display_name:string;has_photo:boolean};
type Group={id:string;title:string};
type Role='teacher'|'coord';
type Stage='check'|'activate'|'classes'|'student'|'review'|'done'|'report';
const apiPath='/supabase-proxy/functions/v1/conselho-ejatec';
const draftPrefix='auristela-council-2026:';
function clearDrafts(){try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(draftPrefix))sessionStorage.removeItem(k);}}catch{/* private mode */}}
function loadDraft(id:string):Record<string,Choice>{try{return JSON.parse(sessionStorage.getItem(draftPrefix+id)||'{}');}catch{return {};}}
async function rpc(action:string,body:Record<string,unknown>={},signal?:AbortSignal){
 const r=await fetch(apiPath,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,...body}),signal});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(d.error||'O Conselho está temporariamente indisponível.'),{status:r.status});
 return d;
}
function readInvite(){
 const parsed=new URLSearchParams(window.location.hash.slice(1)), t=parsed.get('convite')||'';
 return /^[A-Za-z0-9_-]{43}$/.test(t)?t:'';
}
type ReportStudent={student_id?:string;name:string;count:number;has_photo?:boolean;unanimous?:boolean};
type CouncilReport={submitted:number;students:ReportStudent[]};
function ReportRow({student,classId,onExpired}:{student:ReportStudent;classId:string;onExpired:(e:unknown)=>void}){
 const [expanded,setExpanded]=useState(false),[image,setImage]=useState(''),[failed,setFailed]=useState(false);
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 async function toggle(){
  if(expanded){request.current?.abort();setExpanded(false);setImage('');return;}
  if(!student.student_id)return;
  const c=new AbortController();request.current=c;setFailed(false);setExpanded(true);
  try{
   const data=await rpc('photo',{classId,studentId:student.student_id},c.signal);
   if(!c.signal.aborted){if(typeof data.jpeg==='string'&&/^[A-Za-z0-9+/=]+$/.test(data.jpeg))setImage(data.jpeg);else setFailed(true);}
  }catch(e){
   if(!c.signal.aborted){if((e as {status?:number}).status===401)onExpired(e);else setFailed(true);}
  }
 }
 return <li style={{display:'block'}}>
  <div style={{display:'flex',alignItems:'center',gap:8,minHeight:44}}>
   <span style={{flex:'1 1 auto',minWidth:0,overflowWrap:'anywhere',...(student.unanimous?{color:'#991b1b',fontWeight:800}:{})}}>{student.name}{student.unanimous&&<small style={{display:'block'}}>Unanimidade</small>}</span>
   {student.has_photo&&student.student_id&&<button type="button" className="cc-btn" aria-expanded={expanded} aria-label={expanded?'Ocultar foto de '+student.name:'Ver foto de '+student.name} style={{flex:'0 0 44px',minHeight:44,padding:0,display:'inline-grid',placeItems:'center'}} onClick={()=>void toggle()}><Camera size={18} aria-hidden="true"/></button>}
   <strong>{student.count}</strong>
  </div>
  {expanded&&<div style={{padding:'4px 0 8px'}}>{image&&!failed?<img alt={'Foto de identificação de '+student.name} src={'data:image/jpeg;base64,'+image} onError={()=>setFailed(true)} draggable={false} style={{width:120,maxWidth:'100%',height:'auto',maxHeight:150,objectFit:'contain',borderRadius:10,display:'block'}}/>:<small role="status">{failed?'Não foi possível abrir a foto.':'Carregando foto…'}</small>}</div>}
 </li>;
}
export default function CouncilLive({onBack}:{onBack:()=>void}){
 const [invite,setInvite]=useState(readInvite),[stage,setStage]=useState<Stage>('check'),[role,setRole]=useState<Role>('teacher'),[groups,setGroups]=useState<Group[]>([]);
 const [group,setGroup]=useState<Group|null>(null),[students,setStudents]=useState<Roster[]>([]),[idx,setIdx]=useState(0);
 const [votes,setVotes]=useState<Record<string,Choice>>({}),[photo,setPhoto]=useState<{id:string;data:string}|null>(null);
 const [failedPhoto,setFailedPhoto]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [report,setReport]=useState<CouncilReport>();
 const pointer=useRef<{id:number;x:number;y:number}|null>(null);
 const who=students[idx];
 const pending=students.filter(s=>!votes[s.student_id]).length,marked=students.filter(s=>votes[s.student_id]==='yes');
 function onError(e:unknown){const x=e as Error & {status?:number};setError(x.message||'Não foi possível concluir.');if(x.status===401){clearDrafts();setPhoto(null);setStudents([]);setGroups([]);setGroup(null);setVotes({});setReport(undefined);setStage('activate');}}
 async function verify(signal?:AbortSignal){try{const d=await rpc('classes',{},signal);setRole(d.role);setGroups(d.classes||[]);setStage('classes');}catch(e){if((e as Error).name!=='AbortError'){onError(e);setStage('activate');}}}
 useEffect(()=>{const c=new AbortController();if(invite){window.history.replaceState(null,'',window.location.pathname+window.location.search);setStage('activate');}else{void verify(c.signal);}return()=>c.abort();},[invite]);
 async function open(g:Group){if(busy)return;setBusy(true);setError('');try{
   setGroup(g);setIdx(0);setPhoto(null);setFailedPhoto('');
   if(role==='coord'){setReport(await rpc('report',{classId:g.id}));setStage('report');}
   else{const d=await rpc('roster',{classId:g.id});const ls=d.students as Roster[];setStudents(ls);
     const previous=new Set<string>(d.saved?.marked_ids||[]), draft=loadDraft(g.id);
     const valid:Record<string,Choice>={};
     for(const a of ls){const v=draft[a.student_id];if(v==='yes'||v==='no')valid[a.student_id]=v;else if(d.saved)valid[a.student_id]=previous.has(a.student_id)?'yes':'no';}
     setVotes(valid);setStage('student');}
 }catch(e){onError(e);}finally{setBusy(false);}}
 useEffect(()=>{if(stage!=='student'||!group||!who?.has_photo)return;const c=new AbortController();
   const studentId=who.student_id;setFailedPhoto('');
   void rpc('photo',{classId:group.id,studentId},c.signal).then(x=>{if(!c.signal.aborted&&/^[A-Za-z0-9+/=]+$/.test(x.jpeg))setPhoto({id:studentId,data:x.jpeg});}).catch(e=>{if(!c.signal.aborted){if(e.status===401)onError(e);else setFailedPhoto(studentId);}});
   return()=>c.abort();
 },[group,who,stage]);
 async function activate(){if(busy||!invite)return;setBusy(true);setError('');try{await rpc('activate',{invite});clearDrafts();setInvite('');}catch(e){onError(e);}finally{setBusy(false);}}
 async function logout(){setBusy(true);setError('');try{await rpc('logout');clearDrafts();setStudents([]);setPhoto(null);setGroup(null);setReport(undefined);onBack();}catch(e){onError(e);}finally{setBusy(false);}}
 function change(v:Choice){if(!who||!group)return;const next={...votes,[who.student_id]:v};setVotes(next);try{sessionStorage.setItem(draftPrefix+group.id,JSON.stringify(next));}catch{/* no storage */}}
 function move(by:number){setIdx(i=>Math.max(0,Math.min(i+by,students.length-1)));}
 function next(){if(!who)return;if(!votes[who.student_id])change('no');if(idx===students.length-1)setStage('review');else move(1);}
 function swipe(e:PointerEvent<HTMLElement>){const p=pointer.current;pointer.current=null;if(!p||p.id!==e.pointerId)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;if(Math.abs(dx)>55&&Math.abs(dx)>1.3*Math.abs(dy))move(dx<0?1:-1);}
 async function submit(){if(!group||pending||busy||!students.length)return;setBusy(true);setError('');try{await rpc('submit',{classId:group.id,reviewed:students.map(s=>({id:s.student_id,state:votes[s.student_id]}))});try{sessionStorage.removeItem(draftPrefix+group.id);}catch{/* private mode */}setStage('done');}catch(e){onError(e);}finally{setBusy(false);}}
 return <main className="cc-live">
 {stage==='check'&&<section className="cc-panel">Verificando acesso ao Conselho…</section>}
 {stage==='activate'&&<section className="cc-panel"><p className="cc-kicker">CONSELHO DE CLASSE</p><h1>Ativar meu acesso</h1><p>{invite?'Confirme neste navegador para acessar o Conselho.':'Abra o link individual que a coordenação enviou no WhatsApp. Depois de ativar, você poderá voltar pelo menu do app.'}</p>{invite&&<button className="cc-btn cc-primary" onClick={activate} disabled={busy}>Ativar meu acesso</button>} <button className="cc-btn" onClick={onBack}>Voltar</button></section>}
 {stage==='classes'&&<section className="cc-panel"><button onClick={onBack} className="cc-btn">‹ Menu</button> <button onClick={logout} disabled={busy} className="cc-btn">Encerrar acesso</button><p className="cc-kicker">CONSELHO DE CLASSE</p><h1>{role==='coord'?'Consolidado por turma':'Escolha sua turma'}</h1>{groups.length===0&&<p>Nenhuma turma está vinculada a este acesso.</p>}{groups.map(g=><button key={g.id} className="cc-class" onClick={()=>void open(g)} disabled={busy}>{g.title}<ChevronRight size={20}/></button>)}</section>}
 {stage==='student'&&who&&<section className="cc-student"><div className="cc-top"><button className="cc-back" aria-label="Minhas turmas" onClick={()=>setStage('classes')}><ArrowLeft size={20}/></button><span>{group?.title}</span><b>{idx+1} de {students.length}</b></div><div className="cc-photo" onPointerDown={e=>{if(e.button===0){pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);}}} onPointerUp={swipe} onPointerCancel={()=>{pointer.current=null;}}>{photo?.id===who.student_id?<img alt={'Foto de identificação de '+who.display_name} draggable={false} src={'data:image/jpeg;base64,'+photo.data}/>:<><UserRound size={190} strokeWidth={.75}/><small>{!who.has_photo||failedPhoto===who.student_id?'Sem foto':'Carregando foto…'}</small></>}</div><h2>{who.display_name}</h2><button className="cc-btn cc-primary" aria-pressed={votes[who.student_id]==='yes'} onClick={()=>change(votes[who.student_id]==='yes'?'no':'yes')}>{votes[who.student_id]==='yes'?'Indicado para o Conselho ✓':'Indicar para o Conselho'}</button><div className="cc-nav"><button className="cc-btn" disabled={!idx} onClick={()=>move(-1)}>‹ Anterior</button><button className="cc-btn" onClick={next}>{idx===students.length-1?'Revisar indicações ›':'Próximo ›'}</button></div></section>}
 {stage==='student'&&!who&&<section className="cc-panel"><p>Nenhum estudante está disponível nesta turma.</p><button className="cc-btn" onClick={()=>setStage('classes')}>Minhas turmas</button></section>}
 {stage==='review'&&<section className="cc-panel"><p className="cc-kicker">CONSELHO DE CLASSE · ETAPA FINAL</p><h1>Revisar indicações</h1><p>{group?.title} · {students.length-pending}/{students.length} revisados</p>{marked.length===0&&<p>Nenhum estudante indicado.</p>}<ul>{marked.map(r=><li key={r.student_id}><span>{r.display_name}</span><button className="cc-btn" onClick={()=>{setIdx(students.indexOf(r));setStage('student');}}>Editar</button></li>)}</ul>{pending>0&&<p>Volte e reveja os {pending} casos que ficaram sem resposta.</p>}<div className="cc-nav"><button className="cc-btn" onClick={()=>setStage('student')}>Voltar e ajustar</button><button disabled={pending>0||busy} className="cc-btn cc-primary" onClick={()=>void submit()}>Enviar indicações</button></div></section>}
 {stage==='done'&&<section className="cc-panel"><h1>Indicações enviadas</h1><p>A coordenação já pode consultar o consolidado dessa turma.</p><button className="cc-btn cc-primary" onClick={()=>setStage('classes')}>Minhas turmas</button></section>}
 {stage==='report'&&report&&<section className="cc-panel"><button className="cc-btn" onClick={()=>setStage('classes')}>‹ Turmas</button><h1>Consolidado do Conselho</h1><p>{group?.title} · {report.submitted} envio(s)</p><ul>{report.students.map(x=><ReportRow key={x.student_id??x.name} student={x} classId={group?.id??''} onExpired={onError}/>)}</ul>{!report.students.length&&<p>Nenhuma indicação nesta turma.</p>}</section>}
 {error&&<p role="alert" className="cc-panel">{error}</p>}
 </main>;
}
