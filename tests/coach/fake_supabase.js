const KEY='dcoach_auth'; const sess=()=>JSON.parse(sessionStorage.getItem('fake_tab_auth')||localStorage.getItem(KEY)||'null');
const users={'coach@x.vn':'c1','a@x.vn':'a1'};
const DB=JSON.parse(localStorage.getItem('fakedb')||'null')||{
 profiles:[{id:'c1',role:'coach',full_name:'Dino',coach_id:null,status:'active',created_at:'2026-11-01',avatar_path:null},
           {id:'a1',role:'client',full_name:'Khách A',phone:'090',coach_id:'c1',status:'active',created_at:'2026-11-20',avatar_path:null}],
 health_intakes:[],measurements:[],progress_photos:[],inbody_scans:[],assessments:[],coach_notes:[],achievements:[],daily_steps:[],ai_settings:[],ai_messages:[],ai_usage:[],ai_action_log:[],recipes:[],notifications:[],coach_broadcasts:[],
 exercises:[{id:'e1',name_vi:'Lăn foam cơ khép',corrective_step:'inhibit',tags:['ohsa:knees_in']},{id:'e2',name_vi:'Đi ngang với band',corrective_step:'activate',tags:['ohsa:knees_in']},{id:'e3',name_vi:'Squat với band quanh gối',corrective_step:'integrate',tags:['ohsa:knees_in']}]};
const persist=()=>localStorage.setItem('fakedb',JSON.stringify(DB));
let n=0; const uid=()=>'id'+(++n)+Date.now();
function canSee(t,row,me){const prof=DB.profiles.find(p=>p.id===me);
  if(['exercises','foods','meal_templates','day_plan_templates','recipes'].includes(t))return true;
  if(t==='program_templates'||t==='message_templates')return row.coach_id===me;
  if(t==='ai_summaries')return prof?.role==='coach'&&DB.profiles.find(p=>p.id===row.client_id)?.coach_id===me;
  if(t==='ai_summary_usage')return prof?.role==='coach'&&row.coach_id===me;
  if(t==='posture_ai_results')return prof?.role==='coach'&&DB.profiles.find(p=>p.id===row.client_id)?.coach_id===me;
  if(t==='monthly_reports'){const c=DB.profiles.find(p=>p.id===row.client_id); return (prof?.role==='coach'&&c?.coach_id===me)||(row.client_id===me&&row.status==='sent');}
  if(t==='profiles')return row.id===me||row.coach_id===me||row.id===prof?.coach_id;
  if(t==='coach_notes')return prof?.role==='coach';
  if(t==='push_subscriptions'||t==='push_prefs'||t==='notifications')return row.user_id===me;
  if(t==='coach_broadcasts')return prof?.role==='coach'&&row.coach_id===me;
  if(t==='calendar_feeds'||t==='client_exercise_prefs'){const c=DB.profiles.find(p=>p.id===row.client_id);return row.client_id===me||(t==='client_exercise_prefs'&&prof?.role==='coach'&&c?.coach_id===me);}
  const c=DB.profiles.find(p=>p.id===row.client_id);return row.client_id===me||c?.coach_id===me;}
function reloadDB(){const x=localStorage.getItem('fakedb');if(x){const d=JSON.parse(x);for(const k of Object.keys(d))DB[k]=d[k];}}
function Q(t){reloadDB();const isMissing=Array.isArray(DB.__missingTables)&&DB.__missingTables.includes(t);if(!isMissing)DB[t]||=[];const me=sess()?.user.id;let f=[],ords=[],lim=null,off=0,op='select',payload=null,conf=null,ignoreDup=false,wantSel=false;
 const rows=()=>{let r=DB[t].filter(x=>canSee(t,x,me)&&f.every(fn=>fn(x)));r.sort((a,b)=>{for(const o of ords){if(a[o.k]===b[o.k])continue;return (a[o.k]>b[o.k]?1:-1)*(o.asc?1:-1)}return 0});if(off||lim)r=r.slice(off,lim?off+lim:undefined);return r;};
 const COACH_ONLY=['ai_settings','recipes','nutrition_targets','meal_slots','meal_options','alerts','exercises','foods','meal_templates','day_plan_templates','programs','phases','sessions','session_blocks','block_items','program_templates','tracked_lifts','packages','package_uses'];
 const KIDS={meal_slots:['meal_options','slot_id'],programs:['phases','program_id'],phases:['sessions','phase_id'],sessions:['session_blocks','session_id'],session_blocks:['block_items','block_id']};
 const cascade=(tt,ids)=>{const k=KIDS[tt];if(!k||!ids.length)return;DB[k[0]]||=[];const kids=DB[k[0]].filter(x=>ids.includes(x[k[1]]));DB[k[0]]=DB[k[0]].filter(x=>!kids.includes(x));cascade(k[0],kids.map(x=>x.id));};
 const isCoach = DB.profiles.find(p=>p.id===me)?.role==='coach';
 const isAdhocAllowed = () => {
   if (isCoach) return true;
   const arr2 = Array.isArray(payload) ? payload : [payload];
   if (t === 'sessions') {
     if (op === 'insert' || op === 'upsert') return arr2.every(r => r.client_id === me && r.adhoc === true && r.mode === 'self');
     if (op === 'update') {
       const tg = rows(); if (!tg.length) return false;
       if (!tg.every(r => r.client_id === me && r.adhoc === true && r.mode === 'self')) return false;
       if (payload.client_id && payload.client_id !== me) return false;
       if (payload.adhoc !== undefined && !payload.adhoc) return false;
       if (payload.mode && payload.mode !== 'self') return false;
       return true;
     }
     if (op === 'delete') { const tg = rows(); return tg.length > 0 && tg.every(r => r.client_id === me && r.adhoc === true && r.mode === 'self'); }
   }
   if (t === 'session_blocks') {
     const getS = (sid) => DB.sessions?.find(s => s.id === sid);
     if (op === 'insert' || op === 'upsert') return arr2.every(r => { const s = getS(r.session_id); return r.client_id === me && s && s.client_id === me && s.adhoc === true && s.mode === 'self'; });
     if (op === 'update' || op === 'delete') { const tg = rows(); return tg.length > 0 && tg.every(r => { const s = getS(r.session_id); return r.client_id === me && s && s.client_id === me && s.adhoc === true && s.mode === 'self'; }); }
   }
   if (t === 'block_items') {
     const getS = (bid) => { const b = DB.session_blocks?.find(x => x.id === bid); return b ? DB.sessions?.find(s => s.id === b.session_id) : null; };
     if (op === 'insert' || op === 'upsert') return arr2.every(r => { const s = getS(r.block_id); return r.client_id === me && s && s.client_id === me && s.adhoc === true && s.mode === 'self'; });
     if (op === 'update' || op === 'delete') { const tg = rows(); return tg.length > 0 && tg.every(r => { const s = getS(r.block_id); return r.client_id === me && s && s.client_id === me && s.adhoc === true && s.mode === 'self'; }); }
   }
   return false;
 };
 const exec=()=>{ if(isMissing) return {data:null,error:{code:'42P01',message:`relation "public.${t}" does not exist`}};
  if(op==='__bad_in_uuid') return {data:null,error:{code:'22P02',message:'invalid input syntax for type uuid: "null"'}};
  if(op!=='select'&&typeof window!=='undefined'){ (window.__dbWrites ||= []).push({table:t,op}); }
  if(op!=='select'&&COACH_ONLY.includes(t)&&!isCoach&&!isAdhocAllowed()) return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='client_exercise_prefs'&&op!=='select'){
    const arr0=Array.isArray(payload)?payload:[payload];
    if(arr0.some(r=>!r||r.client_id!==me)) return {data:null,error:{message:'new row violates row-level security policy'}};
    if(arr0.some(r=>r.note!=null&&String(r.note).length>1000)) return {data:null,error:{message:'check constraint violated'}};
    if(arr0.some(r=>r.video_url!=null&&!/^https:\/\//i.test(r.video_url))) return {data:null,error:{message:'check constraint violated'}};
  }
  if((t==='ai_usage'||t==='ai_summaries'||t==='ai_summary_usage')&&op!=='select') return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='message_templates'&&!isCoach) return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='ai_messages'&&(op==='insert'||op==='upsert'||op==='update'||(op==='delete'&&!isCoach))) return {data:null,error:{message:'new row violates row-level security policy'}};
  if(!isCoach&&t==='achievements'&&(op==='update'||op==='delete')) return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='push_subscriptions'&&op==='update') return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='notifications'&&op!=='select'){
    if(op!=='update') return {data:null,error:{message:'new row violates row-level security policy'}};
    const keys=Object.keys(payload||{});
    if(keys.some(k=>k!=='read_at')) return {data:null,error:{message:'Chỉ được đánh dấu đã đọc'}};
  }
  if(t==='coach_broadcasts'&&op!=='select') return {data:null,error:{message:'new row violates row-level security policy'}};
  const arr=Array.isArray(payload)?payload:[payload];
  if(t==='posture_ai_results'&&op!=='select'){
    if(op==='insert'&&!isCoach&&arr.every(r=>r&&r.client_id===me)) {/* client INSERT allowed */}
    else if(!isCoach) return {data:null,error:{message:'new row violates row-level security policy'}};
  }
  if(t==='posture_submissions'&&!isCoach&&op!=='select'){
    if(op==='insert'&&arr.some(r=>!r||r.client_id!==me||r.coach_confirmed===true||r.status==='confirmed')) return {data:null,error:{message:'new row violates row-level security policy'}};
    if(op==='update'&&(payload?.coach_confirmed===true||payload?.status==='confirmed')) return {data:null,error:{message:'new row violates row-level security policy'}};
    if(op==='delete') return {data:null,error:{message:'new row violates row-level security policy'}};
  }
  if(t==='monthly_reports'&&!isCoach&&op!=='select') return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='calendar_feeds'&&op!=='select'){
    if(isCoach) return {data:null,error:{message:'new row violates row-level security policy'}};
    if((op==='insert'||op==='upsert')&&arr.some(r=>!r||r.client_id!==me)) return {data:null,error:{message:'new row violates row-level security policy'}};
    if((op==='update'||op==='delete')&&rows().some(r=>r.client_id!==me)) return {data:null,error:{message:'new row violates row-level security policy'}};
  }
  if(t==='run_imports'&&op!=='select') return {data:null,error:{message:'new row violates row-level security policy'}};
  if(t==='daily_steps'&&(op==='insert'||op==='upsert')){for(const r of arr){if(r&&(r.steps<0||r.steps>200000))return{data:null,error:{message:'check constraint violated'}};}}
  if(t==='ai_action_log'&&op!=='select'){
    if((op==='insert'||op==='upsert')&&arr.some(r=>!r||(!isCoach&&r.client_id!==me))) return {data:null,error:{message:'new row violates row-level security policy'}};
    if(op==='update'||op==='delete') return {data:null,error:{message:'permission denied for table ai_action_log'}};
  }
  if(t==='sessions'&&(op==='insert'||op==='upsert')&&arr.some(r=>r&&r.adhoc===null)){
    return {data:null,error:{code:'23502',message:'null value in column "adhoc" of relation "sessions" violates not-null constraint'}};
  }
  if(op==='insert'){
    const keys=(conf||'').split(',').map(s=>s.trim()).filter(Boolean);
    const toAdd=[];
    for(const p of arr){
      if(keys.length&&ignoreDup&&DB[t].some(x=>keys.every(k=>x[k]===p[k]))) continue;
      const r={id:uid(),created_at:new Date().toISOString(),entered_by:me,measured_on:new Date().toISOString().slice(0,10),scanned_on:new Date().toISOString().slice(0,10),...p};
      if(DB[t].some(x=>x.id===r.id))return{data:null,error:{message:'duplicate key value violates unique constraint'}};
      if(keys.length&&!ignoreDup&&DB[t].some(x=>keys.every(k=>x[k]===r[k])))return{data:null,error:{message:'duplicate key value violates unique constraint'}};
      if(t==='messages'){r.author_id=me;r.read_at=null;}
      guardRow(t,r,null);
      toAdd.push(r);
    }
    if(wantSel && toAdd.some(r=>!canSee(t,r,me))) return {data:null,error:{message:'new row violates row-level security policy'}};
    DB[t].push(...toAdd);persist();
    if(t==='messages')for(const r of toAdd)RT.postMessage({table:t,row:r});
    return{data:wantSel?(Array.isArray(payload)?toAdd:(toAdd[0]||null)):null,error:null};
  }
  if(op==='upsert'){const keys=(conf||'id').split(',');const snapshot=structuredClone(DB[t]);const out=[];for(const p of arr){const ex=DB[t].find(x=>keys.every(k=>x[k]===p[k]));if(ex){if(!ignoreDup){const o={...ex};Object.assign(ex,p);guardRow(t,ex,o);}out.push(ex);}else{const r={id:uid(),created_at:new Date().toISOString(),entered_by:me,...p};guardRow(t,r,null);DB[t].push(r);out.push(r);}}if(wantSel && out.some(r=>!canSee(t,r,me))){DB[t]=snapshot;return{data:null,error:{message:'new row violates row-level security policy'}};}if(t==='session_feedback')out.forEach(feedbackTrigger);persist();return{data:wantSel?out:null,error:null};}
  if(op==='update'){const upd=rows();upd.forEach(x=>{const o={...x};Object.assign(x,payload);guardRow(t,x,o);});persist();return{data:wantSel?structuredClone(upd):null,error:null};}
  if(op==='delete'){const del=rows();DB[t]=DB[t].filter(x=>!del.includes(x));cascade(t,del.map(x=>x.id));persist();return{error:null};}
  return{data:structuredClone(rows()),error:null};};
 const api={select(){wantSel=true;return api},eq(k,v){f.push(x=>x[k]===v);return api},in(k,arr){if((k==='id'||k.endsWith('_id'))&&Array.isArray(arr)&&arr.some(v=>v==null||v==='null'||v==='undefined')){op='__bad_in_uuid';return api;}f.push(x=>arr.includes(x[k]));return api},gte(k,v){f.push(x=>x[k]>=v);return api},lte(k,v){f.push(x=>x[k]<=v);return api},gt(k,v){f.push(x=>x[k]>v);return api},lt(k,v){f.push(x=>x[k]<v);return api},neq(k,v){f.push(x=>x[k]!==v);return api},is(k,v){f.push(x=>v===null?x[k]==null:x[k]===v);return api},not(k,o,v){f.push(x=>o==='is'&&v===null?x[k]!=null:x[k]!==v);return api},overlaps(k,arr){f.push(x=>(x[k]||[]).some(v=>arr.includes(v)));return api},
  order(k,o={}){ords.push({k,asc:o.ascending!==false});return api},limit(l){lim=l;return api},range(a,b){off=a;lim=b-a+1;return api},
  insert(p,o={}){op='insert';payload=p;conf=o.onConflict;ignoreDup=!!o.ignoreDuplicates;return api},upsert(p,o={}){op='upsert';payload=p;conf=o.onConflict;ignoreDup=!!o.ignoreDuplicates;return api},update(p){op='update';payload=p;return api},delete(){op='delete';return api},
  single(){const x=exec();if(x.error)return Promise.resolve(x);const r=[].concat(x.data??[]);return Promise.resolve(r.length===1?{data:r[0],error:null}:{data:null,error:{message:'not found'}})},
  maybeSingle(){const x=exec();return Promise.resolve({data:[].concat(x.data??[])[0]||null,error:x.error})},
  then(res,rej){return new Promise(r=>r(exec())).then(res,rej)}};return api;}


// ---- Realtime giả lập (BroadcastChannel giữa các tab) + trigger cảnh báo như 0007 ----
const RT=new BroadcastChannel('fake-rt'); const subs=new Set();
const RTin=new BroadcastChannel('fake-rt'); RTin.onmessage=(e)=>{const {table,row}=e.data;const me=sess()?.user.id;
  for(const s of subs){if(s.table!==table)continue;const m=/^(\w+)=eq\.(.+)$/.exec(s.filter||'');if(m&&String(row[m[1]])!==m[2])continue;if(!canSee(table,row,me))continue;s.cb({new:row});}};
function feedbackTrigger(fb){if(!fb.completed)return;DB.alerts||=[];const add=(kind,message)=>{const ex=DB.alerts.find(a=>a.client_id===fb.client_id&&a.kind===kind&&a.ref_key===fb.session_id);
  if(ex){ex.message=message;ex.resolved_at=null;}else DB.alerts.push({id:uid(),client_id:fb.client_id,kind,ref_id:fb.session_id,ref_key:fb.session_id,message,created_at:new Date().toISOString(),resolved_at:null});};
  if(fb.pain?.length)add('pain','Khách báo đau: '+fb.pain.map(p=>`${p.area} (${p.level}/5)`).join(', '));
  const painSwap = (DB.set_logs || []).find(l => {
    const b = (DB.block_items || []).find(it => it.id === l.block_item_id);
    const blk = (DB.session_blocks || []).find(sb => sb.id === b?.block_id);
    return blk?.session_id === fb.session_id && (l.swap_reason === 'Đau/khó chịu' || l.swap_reason === 'pain');
  });
  if (painSwap) add('pain', 'Khách đổi bài do đau/khó chịu');
  if(fb.session_rpe>=9.5){const day=id=>DB.sessions?.find(s=>s.id===id)?.scheduled_on||'';const prev=(DB.session_feedback||[]).filter(f=>f.client_id===fb.client_id&&f.completed&&f.session_id!==fb.session_id&&day(f.session_id)<=day(fb.session_id)).sort((a,b)=>day(b.session_id).localeCompare(day(a.session_id)))[0];
    if(prev?.session_rpe>=9.5)add('high_rpe','RPE buổi ≥ 9,5 hai buổi liên tiếp');}}


// ---- Giả lập trigger 0008: check-in / báo cáo giai đoạn ----
function guardRow(t,n,o){const me=sess()?.user.id,coach=DB.profiles.find(p=>p.id===me)?.role==='coach';
  const self=coach&&n.client_id===me; // DINO-014: coach tự làm khách của mình → không chặn
  if(t==='weekly_checkins'&&self){ if(o&&n.coach_reply!==o.coach_reply)n.replied_at=new Date().toISOString(); n.updated_at=new Date().toISOString(); return; }
  if(t==='phase_reviews'&&self){ if(o&&(n.coach_summary!==o.coach_summary||n.next_decisions!==o.next_decisions)&&n.client_agreed_at===o.client_agreed_at)n.client_agreed_at=null; n.status=n.coach_agreed_at&&n.client_agreed_at?'agreed':'open'; return; }
  if(t==='weekly_checkins'){ if(!coach){n.coach_reply=o?o.coach_reply:null;n.replied_at=o?o.replied_at:null;}
    else if(o){for(const k of ['avg_weight_kg','sleep_score','stress_score','energy_score','hardest','client_note','sessions_pct','eat_pct'])n[k]=o[k]; if(n.coach_reply!==o.coach_reply)n.replied_at=new Date().toISOString();}
    n.updated_at=new Date().toISOString();}
  if(t==='phase_reviews'){ if(!coach){for(const k of ['coach_summary','next_decisions','coach_agreed_at'])n[k]=o?o[k]:null;} else {for(const k of ['client_feedback','client_agreed_at'])n[k]=o?o[k]:null;}
    if(o&&(n.coach_summary!==o.coach_summary||n.next_decisions!==o.next_decisions)&&n.client_agreed_at===o.client_agreed_at)n.client_agreed_at=null;
    n.status=n.coach_agreed_at&&n.client_agreed_at?'agreed':'open';}}

// ---- Storage giả lập: lưu dataURL trong localStorage, áp luật thư mục đầu = client_id ----
const SKEY='fakestore'; const store=()=>JSON.parse(localStorage.getItem(SKEY)||'{}'); const saveStore=(o)=>localStorage.setItem(SKEY,JSON.stringify(o));
function canPath(path){if(!path||typeof path!=='string') return false; const me=sess()?.user.id; const cid=path.split('/')[0]; const c=DB.profiles.find(p=>p.id===cid); return cid===me||c?.coach_id===me;}
const canStorageRead=(bucket,path)=>{if(!canPath(path)) return false; if(bucket==='posture_frames'){const me=sess()?.user.id; return DB.profiles.find(p=>p.id===me)?.role==='coach';} return true;};
const canStorageUpdate=(bucket,path)=>{if(!canStorageRead(bucket,path)) return false; if(bucket==='avatars'){const me=sess()?.user.id; return path.split('/')[0]===me;} return true;};
const toDataURL=(blob)=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(blob);});
const storageApi={from:(bucket)=>({
  async upload(path,blob,opts){ if(!canPath(path)) return {error:{message:'new row violates row-level security policy'}}; if(opts?.upsert && (!canStorageRead(bucket,path) || !canStorageUpdate(bucket,path))) return {error:{message:'new row violates row-level security policy'}}; const s=store(); if(s[path]&&!opts?.upsert) return {error:{message:'The resource already exists'}}; s[path]={type:blob.type,size:blob.size,data:await toDataURL(blob)}; saveStore(s); return {data:{path},error:null}; },
  async createSignedUrls(paths){ const s=store(); return {data:paths.map(p=>({path:p,signedUrl:(canStorageRead(bucket,p)&&s[p])?s[p].data:null,error:null})),error:null}; },
  async remove(paths){ const s=store(); for(const p of paths){ if(!canStorageRead(bucket,p)) return {error:{message:'denied'}}; delete s[p]; } saveStore(s); return {data:[],error:null}; },
})};
const vnToday=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const functionsApi={async invoke(name,opts={}){
  reloadDB();
  const me=sess()?.user?.id;
  if(name==='push-notify'){
    if(!me) return {data:null,error:{status:401,context:{status:401,error:'unauthorized'}}};
    await new Promise(r=>setTimeout(r,60));
    reloadDB();
    DB.push_calls||=[];
    DB.push_calls.push({kind:opts?.body?.kind,ref_id:opts?.body?.ref_id,caller:me,at:new Date().toISOString()});
    persist();
    return {data:{ok:true,sent:1,skipped:null},error:null};
  }
  if(name==='ai-coach-summary'){
    if(!me) return {data:null,error:{status:401,context:{status:401,error:'unauthorized'}}};
    const caller=DB.profiles.find(p=>p.id===me);
    if(!caller||caller.role!=='coach') return {data:null,error:{status:403,context:{status:403,error:'forbidden_coach_only'}}};
    const cid=opts?.body?.client_id;
    const ws=opts?.body?.week_start||'2026-11-23';
    const force=Boolean(opts?.body?.force);
    DB.ai_summaries||=[]; DB._sum_calls=(DB._sum_calls||0)+1;
    const existing=DB.ai_summaries.find(x=>x.client_id===cid&&x.week_start===ws);
    if(!force&&existing) return {data:{...existing,cached:true},error:null};
    if(DB._sum_mock==='quota') return {data:null,error:{status:429,context:{status:429,error:'quota_exceeded'}}};
    if(DB._sum_mock==='unavailable') return {data:null,error:{status:502,context:{status:502,error:'ai_unavailable'}}};
    const content=DB._sum_reply||`Tập luyện: Khách tập tốt tuần ${ws}.\nDinh dưỡng: Tuân thủ ổn định.\nHồi phục: Giấc ngủ và năng lượng tốt.\nGợi ý cho coach: Tiếp tục giữ tải và hỏi thăm sau buổi nặng.`;
    const row={id:existing?.id||uid(),client_id:cid,week_start:ws,content,model:'mock-gpt-oss-120b',created_at:new Date().toISOString()};
    DB.ai_summaries=DB.ai_summaries.filter(x=>!(x.client_id===cid&&x.week_start===ws));
    DB.ai_summaries.push(row);
    persist();
    return {data:{...row,cached:false},error:null};
  }
  if(name==='intervals-link'){
    if(!me) return {data:null,error:{status:401,context:{status:401,error:'unauthorized'}}};
    const caller=DB.profiles.find(p=>p.id===me);
    if(!caller||caller.role!=='client') return {data:null,error:{status:403,context:{status:403,error:'clients_only'}}};
    reloadDB();
    DB.intervals_links||=[]; DB.run_imports||=[];
    const act=String(opts?.body?.action||'status');
    const mask=(id)=>id.length<=4?id:`${id.slice(0,2)}…${id.slice(-3)}`;
    if(act==='status'){
      const lk=DB.intervals_links.find(x=>x.client_id===me);
      if(!lk) return {data:{linked:false},error:null};
      const cnt=DB.run_imports.filter(r=>r.client_id===me).length;
      return {data:{linked:true,enabled:lk.enabled!==false,athlete:mask(String(lk.athlete_id)),last_synced_at:lk.last_synced_at||null,last_error:lk.last_error||null,linked_at:lk.created_at,runs_imported:cnt},error:null};
    }
    if(act==='unlink'){
      DB.intervals_links=DB.intervals_links.filter(x=>x.client_id!==me);
      persist();
      return {data:{linked:false},error:null};
    }
    if(act==='link'){
      const ath=String(opts?.body?.athlete_id||'').trim();
      const key=String(opts?.body?.api_key||'').trim();
      if(!/^i?\d{1,12}$/.test(ath)) return {data:null,error:{status:400,context:{status:400,error:'bad_athlete_id'}}};
      if(key.length<10||key.length>200||/\s/.test(key)) return {data:null,error:{status:400,context:{status:400,error:'bad_api_key'}}};
      if(DB._watch_mock==='rejected'||key==='reject_me_key') return {data:null,error:{status:400,context:{status:400,error:'intervals_rejected'}}};
      if(DB._watch_mock==='unreachable') return {data:null,error:{status:502,context:{status:502,error:'intervals_unreachable'}}};
      DB.intervals_links=DB.intervals_links.filter(x=>x.client_id!==me);
      const row={client_id:me,athlete_id:ath,api_key:key,enabled:true,last_error:null,last_synced_at:DB._watch_sync_at||null,created_at:new Date().toISOString()};
      DB.intervals_links.push(row);
      persist();
      return {data:{linked:true,athlete:mask(ath)},error:null};
    }
    return {data:null,error:{status:400,context:{status:400,error:'bad_action'}}};
  }
  if(name!=='ai-coach') return {data:null,error:{status:404,context:{status:404,error:'not_found'}}};
  if(!me) return {data:null,error:{status:401,context:{status:401,error:'unauthorized'}}};
  const msg=typeof opts?.body?.message==='string'?opts.body.message.trim():'';
  if(!msg||msg.length>500) return {data:null,error:{status:400,context:{status:400,error:'invalid_message'}}};
  if(DB._ai_mock==='unavailable') return {data:null,error:{status:502,context:{status:502,error:'ai_unavailable'}}};
  if(DB._ai_mock==='busy') return {data:null,error:{status:503,context:{status:503,error:'ai_busy'}}};
  if(DB._ai_mock==='not_configured') return {data:null,error:{status:503,context:{status:503,error:'ai_not_configured'}}};
  DB.ai_settings||=[]; DB.ai_usage||=[]; DB.ai_messages||=[];
  const callerProf=DB.profiles.find(x=>x.id===me);
  const isCoachUnlimited=callerProf?.role==='coach';
  const st=DB.ai_settings.find(x=>x.client_id===me);
  if(!isCoachUnlimited&&(!st||!st.enabled||DB._ai_mock==='disabled')) return {data:null,error:{status:403,context:{status:403,error:'disabled'}}};
  const day=vnToday(), limit=Number(st?.daily_limit)||20;
  let u=DB.ai_usage.find(x=>x.client_id===me&&x.day===day);
  if(!isCoachUnlimited&&(DB._ai_mock==='quota'||(u&&u.count>=limit))) return {data:null,error:{status:429,context:{status:429,error:'quota',remaining:0}}};
  let remaining=null;
  if(!isCoachUnlimited){
    if(!u){u={client_id:me,day,count:0};DB.ai_usage.push(u);}
    u.count+=1;
    remaining=Math.max(0,limit-u.count);
  }
  const reply=DB._ai_reply||`Trả lời cho: ${msg}`;
  const rawActs=Array.isArray(DB._ai_actions)?DB._ai_actions:[];
  const actions=rawActs.filter(a=>(a?.t==='meal'&&(isCoachUnlimited||st?.allow_meal_actions!==false))||(a?.t==='session'&&(isCoachUnlimited||st?.allow_session_actions!==false)));
  const t0=Date.now();
  const astId=uid();
  DB.ai_messages.push({id:uid(),client_id:me,role:'user',content:msg,actions:null,created_at:new Date(t0).toISOString()});
  DB.ai_messages.push({id:astId,client_id:me,role:'assistant',content:reply,actions:actions.length?actions:null,created_at:new Date(t0+1).toISOString()});
  persist();
  return {data:{reply,remaining,unlimited:isCoachUnlimited,actions,message_id:astId},error:null};
}};
export function createClient(){return{auth:{getSession:async()=>({data:{session:sess()}}),
 signInWithPassword:async({email,password})=>users[email]&&password==='password1'?(localStorage.setItem(KEY,JSON.stringify({user:{id:users[email]}})),{error:null}):{error:{message:'Invalid login credentials'}},
 signOut:async()=>localStorage.removeItem(KEY),updateUser:async()=>({error:null}),
 resetPasswordForEmail:async(email,opts={})=>{reloadDB();DB._reset_calls||=[];DB._reset_calls.push({email,redirectTo:opts?.redirectTo||null,at:new Date().toISOString()});persist();return {error:null};},
 onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:Q,storage:storageApi,functions:functionsApi,
 async rpc(name,args={}){
   reloadDB();
   const me=sess()?.user?.id;
   const caller=DB.profiles.find(p=>p.id===me);
   if(name==='send_coach_broadcast'){
     if(!caller||caller.role!=='coach') return {data:null,error:{message:'Chỉ Coach mới được gửi thông báo chung'}};
     const title=String(args.p_title||'').trim().slice(0,120);
     const body=String(args.p_body||'').trim().slice(0,500);
     if(!title||!body) return {data:null,error:{message:'Tiêu đề và nội dung không được để trống'}};
     const reqIds=Array.isArray(args.p_client_ids)&&args.p_client_ids.length?args.p_client_ids:null;
     const targets=DB.profiles.filter(p=>p.role==='client'&&p.coach_id===me&&(reqIds?reqIds.includes(p.id):p.status==='active')).map(p=>p.id);
     if(!targets.length) return {data:null,error:{message:'Không có khách hàng hợp lệ để gửi'}};
     DB.coach_broadcasts||=[]; DB.notifications||=[];
     const bid=uid();
     const nowIso=new Date().toISOString();
     DB.coach_broadcasts.push({id:bid,coach_id:me,title,body,recipient_ids:targets,recipient_count:targets.length,created_at:nowIso});
     for(const cid of targets){
       const nrow={id:uid(),user_id:cid,kind:'coach_broadcast',title,body,link:'#/client',ref_id:bid,created_at:nowIso,read_at:null};
       DB.notifications.push(nrow);
       RT.postMessage({table:'notifications',row:nrow});
     }
     persist();
     return {data:[{broadcast_id:bid,recipient_ids:targets,sent_count:targets.length}],error:null};
   }
   return {data:null,error:{message:`function ${name} not found`}};
 },
 channel(){const ch={subs:[],on(type,cfg,cb){this.subs.push({table:cfg.table,filter:cfg.filter,cb});return this},subscribe(){this.subs.forEach(x=>subs.add(x));return this}};return ch;},
 removeChannel(ch){ch.subs.forEach(x=>subs.delete(x));}};}
