const $=s=>document.querySelector(s);
let me,catalog,site,phase=1,evs={};
const api=async(u,o={})=>{const r=await fetch(u,o),j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Error '+r.status);return j;};
const post=(u,b)=>api(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
const idOk=()=>/^\d{5}$/.test($('#siteId').value);
const nameFor=(i,label,file)=>`${i}. ${$('#siteId').value}_${label}${/_PDF$/.test(label)?'.pdf':(file&&file.name.match(/\.[^.]+$/)?.[0])||'.jpg'}`;

async function init(){catalog=await api('/api/catalog');try{me=await api('/api/me');showApp();}catch{$('#login').hidden=false;}}
function showApp(){
 $('#login').hidden=true;$('#app').hidden=false;$('#logout').hidden=false;
 const staff=['supervisor','admin'].includes(me.role);$('#sup').hidden=!staff;$('#adm').hidden=me.role!=='admin';
 if(staff)loadSites();
}
$('#tabLogin').onclick=()=>{$('#tabLogin').classList.add('active');$('#tabRegister').classList.remove('active');$('#loginView').hidden=false;$('#registerView').hidden=true;$('#loginErr').textContent='';};
$('#tabRegister').onclick=()=>{$('#tabRegister').classList.add('active');$('#tabLogin').classList.remove('active');$('#registerView').hidden=false;$('#loginView').hidden=true;$('#regErr').textContent='';};
$('#loginBtn').onclick=async()=>{try{me=await post('/api/login',{username:$('#user').value,password:$('#pass').value});$('#loginErr').textContent='';showApp();}catch(e){$('#loginErr').textContent=e.message;}};
$('#regBtn').onclick=async()=>{try{me=await post('/api/register',{name:$('#regName').value,username:$('#regUser').value,password:$('#regPass').value});$('#regErr').textContent='';showApp();}catch(e){$('#regErr').textContent=e.message;}};
$('#logout').onclick=async()=>{await post('/api/logout',{});location.reload();};

async function loadSites(){
 const rows=await api('/api/sites'),t=$('#siteTable');t.innerHTML='';
 if(!rows.length){t.textContent='Aún no hay sitios. Importa tu Excel o sube una evidencia.';return;}
 rows.forEach(s=>{const b=document.createElement('button');b.className='row';
  const l=document.createElement('span');l.textContent=`${s.id} ${s.name||''}`;
  const r=document.createElement('small');r.textContent=`F1 ${s.f1}/${catalog[1].length} · F2 ${s.f2}/${catalog[2].length}`;
  b.append(l,r);b.onclick=()=>{$('#siteId').value=s.id;openSite();scrollTo(0,0);};t.append(b);});
}

async function openSite(){
 if(!idOk()){$('#work').hidden=true;$('#siteInfo').textContent='Ingresa los 5 dígitos del sitio.';return;}
 try{
  const d=await api('/api/sites/'+$('#siteId').value);site=d.site;evs={};
  d.evidences.forEach(e=>evs[`${e.phase}-${e.idx}`]=e);
  const info=$('#siteInfo');info.innerHTML='';
  const n=document.createElement('strong');n.textContent=d.inCatalog&&site.name?`${site.id}_${site.name}`:`Sitio ${site.id}`;info.append(n);
  const x=Object.entries(site.extra||{}).map(([k,v])=>`${k}: ${v}`).join(' · ');
  const p=document.createElement('span');p.textContent=x||(d.inCatalog?'':'Este ID no está en el catálogo; se registrará solo con el ID.');info.append(p);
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
  c.querySelector('.filename').textContent='Nombre: '+(ev?ev.final_name:nameFor(i,it.label));
  const st=c.querySelector('.file-status');
  if(ev){st.textContent='✓ Guardado';if(ev.drive_url){const a=document.createElement('a');a.href=ev.drive_url;a.target='_blank';a.rel='noopener';a.textContent='Ver en Drive';st.append(a);}}
  c.querySelector('input').onchange=e=>e.target.files[0]&&send(i,e.target.files[0],st);
  list.append(c);
 });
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

$('#xlsBtn').onclick=async()=>{const f=$('#xls').files[0];if(!f)return;const fd=new FormData();fd.append('file',f);
 try{const r=await api('/api/admin/import',{method:'POST',body:fd});$('#xlsMsg').textContent=`Se importaron ${r.imported} sitios.`;loadSites();}catch(e){$('#xlsMsg').textContent=e.message;}};
$('#nuBtn').onclick=async()=>{try{await post('/api/admin/users',{username:$('#nu').value,name:$('#nn').value,password:$('#np').value,role:$('#nr').value});$('#nuMsg').textContent='Usuario creado.';$('#np').value='';}catch(e){$('#nuMsg').textContent=e.message;}};
init();
