const $=s=>document.querySelector(s);
let me,catalog,site,phase=1,evs={};
const api=async(u,o={})=>{const r=await fetch(u,o),j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Error '+r.status);return j;};
const post=(u,b)=>api(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
const idOk=()=>/^\d{5}$/.test($('#siteId').value);
const nameFor=(i,label,file)=>`${i}. ${$('#siteId').value}_${label}${/_PDF$/.test(label)?'.pdf':(file&&file.name.match(/\.[^.]+$/)?.[0])||'.jpg'}`;

async function init(){catalog=await api('/api/catalog');try{me=await api('/api/me');showApp();}catch{$('#login').hidden=false;}}
async function showApp(){
 $('#login').hidden=true;$('#app').hidden=false;$('#driveWarn').hidden=me.storageOk!==false;$('#logout').hidden=false;
 const staff=['supervisor','admin'].includes(me.role);$('#sup').hidden=!staff;$('#adm').hidden=me.role!=='admin';
 $('#planHint').textContent=me.role==='admin'?'Sube el Master plan o el archivo Layout (hoja Base) para cargar datos generales, contratos y cuentas.':'Sube tu Master plan (Excel) para ver tus sitios asignados y sus datos. Puedes volver a subirlo si cambia.';
 await loadMine();if(staff)loadSites();
}
$('#loginBtn').onclick=async()=>{try{me=await post('/api/login',{username:$('#user').value,password:$('#pass').value});$('#loginErr').textContent='';showApp();}catch(e){$('#loginErr').textContent=e.message;}};
$('#logout').onclick=async()=>{await post('/api/logout',{});location.reload();};

async function loadSites(){
 const rows=await api('/api/sites'),t=$('#siteTable');t.innerHTML='';
 if(!rows.length){t.textContent='Aún no hay sitios. Importa tu Excel o sube una evidencia.';return;}
 rows.forEach(s=>{const b=document.createElement('button');b.className='row';
  const l=document.createElement('span');l.textContent=`${s.id} ${s.name||''}`;
  const r=document.createElement('small');r.textContent=`F1 ${s.f1}/${catalog[1].length} · F2 ${s.f2}/${catalog[2].length}`;
  b.append(l,r);b.onclick=()=>{$('#siteId').value=s.id;openSite();scrollTo(0,0);};t.append(b);});
}

async function loadMine(){
 const rows=await api('/api/my-sites'),t=$('#mineList');t.innerHTML='';$('#mine').hidden=!rows.length;
 rows.forEach(s=>{const b=document.createElement('button');b.className='row';
  const l=document.createElement('span');l.textContent=`${s.id} ${s.name||''}`;
  const r=document.createElement('small');r.textContent=`${s.data.fecha||''} ${s.data.estatus||''} · F1 ${s.f1}/${catalog[1].length} · F2 ${s.f2}/${catalog[2].length}`;
  b.append(l,r);b.onclick=()=>{$('#siteId').value=s.id;openSite();scrollTo(0,0);};t.append(b);});
}
const maps=(la,ln)=>`https://www.google.com/maps?q=${la},${ln}`;
async function openSite(){
 if(!idOk()){$('#work').hidden=true;$('#siteInfo').textContent='Ingresa los 5 dígitos del sitio.';return;}
 try{
  const d=await api('/api/sites/'+$('#siteId').value);site=d.site;evs={};
  d.evidences.forEach(e=>evs[`${e.phase}-${e.idx}`]=e);
  const info=$('#siteInfo');info.innerHTML='';
  const n=document.createElement('strong');n.textContent=site.name?`${site.id}_${site.name}`:`Sitio ${site.id}`;info.append(n);
  if(!d.inCatalog){info.append('Este ID no está en tus bases; se registrará solo con el ID.');}
  else{
   const kv=document.createElement('div');kv.className='kv';const p=d.plan;
   [['Contrato',site.contrato],['Cuenta',site.cuenta],['Estado',site.ooad],['Domicilio',site.domicilio],['Municipio',[site.municipio,site.localidad,site.cp].filter(Boolean).join(' · ')],
    ['Gateway',p.gateway],['Red',p.red],['Fecha',[p.fecha,p.horario].filter(Boolean).join(' ')],['Estatus',p.estatus],['Cuadrilla',p.cuadrilla],['Kit',p.kit],['AR',p.ar]]
    .forEach(([k,v])=>{if(!v)return;const a=document.createElement('b'),b=document.createElement('span');a.textContent=k;b.textContent=v;kv.append(a,b);});
   if(site.lat&&site.lng){const a=document.createElement('b'),b=document.createElement('a');a.textContent='Ubicación';b.href=maps(site.lat,site.lng);b.target='_blank';b.rel='noopener';b.textContent=`${site.lat}, ${site.lng}`;kv.append(a,b);}
   if(d.folderUrl){const a=document.createElement('b'),b=document.createElement('a');a.textContent='Evidencias';b.href=d.folderUrl;b.target='_blank';b.rel='noopener';b.textContent='Abrir carpeta en Drive';kv.append(a,b);}
   info.append(kv);
  }
  $('#work').hidden=false;render();
 }catch(e){$('#siteInfo').textContent=e.message;}
}
$('#siteId').addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,5);openSite();});
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{phase=+b.dataset.phase;document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));render();});

function render(){
 const items=catalog[phase];
 document.querySelectorAll('.tab').forEach(b=>{const p=b.dataset.phase,done=Object.keys(evs).filter(k=>k.startsWith(p+'-')).length;
  b.innerHTML=`Fase ${p} <span>${done}/${catalog[p].length}</span>`;});
 const list=$('#evidenceList');list.innerHTML='';let done=0;
 items.forEach((it,k)=>{
  const i=k+1,ev=evs[`${phase}-${i}`];if(ev)done++;
  const c=document.createElement('div');c.className='evidence';
  c.innerHTML=`<div class="evidence-top"><span class="num"></span><div class="ev-title"></div><span class="badge"></span></div><div class="filename"></div><input class="file-input" type="file" accept="${it.pdf?'application/pdf':'image/*,application/pdf'}"><div class="file-status"></div>`;
  c.querySelector('.num').textContent=i;c.querySelector('.ev-title').textContent=it.label.replace(/_PDF$/,'');
  const bd=c.querySelector('.badge');bd.textContent=ev?'Subido':'Pendiente';bd.classList.add(ev?'ok':'pend');
  if(it.hint||it.url){const h=document.createElement('div');h.className='ev-hint';if(it.hint)h.textContent=it.hint;if(it.url){const a=document.createElement('a');a.href=it.url;a.target='_blank';a.rel='noopener';a.textContent='Abrir '+it.url;h.append(a);}c.querySelector('.filename').after(h);}
  c.querySelector('.filename').textContent='Nombre: '+(ev?ev.final_name:nameFor(i,it.label));
  const st=c.querySelector('.file-status');
  if(ev){st.textContent='✓ Guardado';{const a=document.createElement('a');a.href=ev.drive_url||`/api/sites/${site.id}/file/${phase}/${i}`;a.target='_blank';a.rel='noopener';a.textContent=ev.drive_url?'Ver en Drive':'Ver archivo';st.append(a);}}
  c.querySelector('input').onchange=e=>e.target.files[0]&&send(i,e.target.files[0],st);
  list.append(c);
 });
 const n=Object.keys(evs).length,z=$('#zipBtn');z.classList.toggle('off',!n);
 z.textContent=n?`⬇ Descargar ZIP del sitio (${n} archivo${n>1?'s':''})`:'⬇ Descargar ZIP (aún no hay evidencias)';
 $('#phaseTitle').textContent=`Fase ${phase} · Evidencias`;$('#counter').textContent=`${done}/${items.length}`;
 $('#progressFill').style.width=done/items.length*100+'%';
}

async function shrink(f){
 if(!f.type.startsWith('image/'))return f;
 try{const b=await createImageBitmap(f),s=Math.min(1,2000/Math.max(b.width,b.height)),c=document.createElement('canvas');
  c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext('2d').drawImage(b,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));return new File([blob],f.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});}
 catch{return f;}
}
async function send(i,file,st){
 st.className='file-status';st.textContent='Subiendo…';
 try{const fd=new FormData();fd.append('file',await shrink(file));
  evs[`${phase}-${i}`]=await api(`/api/sites/${site.id}/evidence/${phase}/${i}`,{method:'PUT',body:fd});render();
  if(!$('#sup').hidden)loadSites();
 }catch(e){st.className='file-status err';st.textContent='✗ '+e.message+' · vuelve a intentarlo';}
}

$('#xlsBtn').onclick=async()=>{const f=$('#xls').files[0],m=$('#xlsMsg');if(!f){m.textContent='Elige un archivo .xlsx';return;}
 const fd=new FormData();fd.append('file',f);m.textContent='Cargando…';
 try{const r=await api('/api/import',{method:'POST',body:fd});
  m.textContent=[r.plan&&`Plan: ${r.plan} sitios`,r.base&&`Base general: ${r.base} sitios`,...r.skipped].filter(Boolean).join(' · ');
  await loadMine();if(!$('#sup').hidden)loadSites();}catch(e){m.textContent=e.message;}};
$('#nuBtn').onclick=async()=>{try{await post('/api/admin/users',{username:$('#nu').value,name:$('#nn').value,password:$('#np').value,role:$('#nr').value});$('#nuMsg').textContent='Usuario creado.';$('#np').value='';}catch(e){$('#nuMsg').textContent=e.message;}};
$('#zipBtn').onclick=async()=>{
 const z=$('#zipBtn');if(!site||z.classList.contains('off'))return;
 z.classList.add('off');z.textContent='Preparando ZIP… puede tardar un momento';
 try{const r=await fetch(`/api/sites/${site.id}/export`);
  if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||'Error '+r.status);}
  const b=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(b);
  a.download=(site.name?`${site.id}_${site.name}`:site.id).replace(/[\\/:*?"<>|]/g,'_')+'.zip';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }catch(e){alert('No se pudo descargar el ZIP: '+e.message);}
 finally{z.classList.remove('off');render();}
};
init();
