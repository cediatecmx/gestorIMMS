const express=require('express'),cookie=require('cookie-parser'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),
 multer=require('multer'),{Pool}=require('pg'),{google}=require('googleapis'),ExcelJS=require('exceljs'),
 {Readable}=require('stream'),fs=require('fs'),path=require('path'),CATALOG=require('./catalog');
const SECRET=process.env.JWT_SECRET; if(!SECRET){console.error('Falta JWT_SECRET');process.exit(1);}
const url=process.env.DATABASE_URL||'';
const pool=new Pool({connectionString:url,ssl:url&&!/railway\.internal|localhost|127\.0\.0\.1/.test(url)?{rejectUnauthorized:false}:false});
const q=(s,p)=>pool.query(s,p);
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:25*1024*1024}});
const app=express(); app.use(express.json(),cookie()); app.use(express.static(path.join(__dirname,'public')));
const wrap=fn=>(req,res)=>fn(req,res).catch(e=>{console.error(e);res.status(500).json({error:e.message||'Error interno'})});
const auth=(...roles)=>(req,res,next)=>{try{req.user=jwt.verify(req.cookies.t||'',SECRET)}catch{return res.status(401).json({error:'Inicia sesión'})}
 if(roles.length&&!roles.includes(req.user.role))return res.status(403).json({error:'Sin permiso'});next()};
const clean=s=>s.normalize('NFC').replace(/[\/:*?"<>|]/g,'_').trim();
const setSession=(res,u)=>{
 const me={id:u.id,username:u.username,name:u.name||u.username,role:u.role};
 res.cookie('t',jwt.sign(me,SECRET,{expiresIn:'12h'}),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:12*3600e3});
 return me;
};

/* ---------- Google Drive (o carpeta local si no está configurado) ---------- */
const hasDrive=!!process.env.GOOGLE_SERVICE_ACCOUNT_JSON&&!!process.env.GOOGLE_DRIVE_FOLDER_ID;
let _d;const drive=()=>_d||(_d=google.drive({version:'v3',auth:new google.auth.GoogleAuth({credentials:JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),scopes:['https://www.googleapis.com/auth/drive']})}));
const FOLDER='application/vnd.google-apps.folder', SH={supportsAllDrives:true};
async function folder(name,parent){
 const r=await drive().files.list({q:`name='${name.replace(/'/g,"\'")}' and '${parent}' in parents and mimeType='${FOLDER}' and trashed=false`,fields:'files(id)',includeItemsFromAllDrives:true,...SH});
 if(r.data.files[0])return r.data.files[0].id;
 return (await drive().files.create({requestBody:{name,mimeType:FOLDER,parents:[parent]},fields:'id',...SH})).data.id;
}
async function ensureSite(id){
 await q('insert into sites(id) values($1) on conflict do nothing',[id]);
 let s=(await q('select * from sites where id=$1',[id])).rows[0];
 if(hasDrive&&!s.drive_phase2_id){
  const root=s.drive_folder_id||await folder(clean(s.name?`${id}_${s.name}`:id),process.env.GOOGLE_DRIVE_FOLDER_ID);
  const p1=await folder('Fase 1',root),p2=await folder('Fase 2',root);
  s=(await q('update sites set drive_folder_id=$2,drive_phase1_id=$3,drive_phase2_id=$4 where id=$1 returning *',[id,root,p1,p2])).rows[0];
 }
 return s;
}
async function store(site,phase,name,file,oldId){
 if(!hasDrive){const d=path.join(__dirname,'local_uploads',site.id,`Fase ${phase}`);fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,name),file.buffer);return{id:null,url:null};}
 const media={mimeType:file.mimetype,body:Readable.from(file.buffer)};
 const r=oldId?await drive().files.update({fileId:oldId,requestBody:{name},media,fields:'id,webViewLink',...SH})
  :await drive().files.create({requestBody:{name,parents:[site['drive_phase'+phase+'_id']]},media,fields:'id,webViewLink',...SH});
 return{id:r.data.id,url:r.data.webViewLink};
}

/* ---------- Sesión y Registro ---------- */
app.get('/api/catalog',(_q,res)=>res.json(CATALOG));
app.post('/api/login',wrap(async(req,res)=>{
 const u=(await q('select * from users where username=$1',[String(req.body.username||'').trim().toLowerCase()])).rows[0];
 if(!u||!await bcrypt.compare(String(req.body.password||''),u.password_hash))return res.status(401).json({error:'Usuario o contraseña incorrectos'});
 res.json(setSession(res,u));}));
app.post('/api/register',wrap(async(req,res)=>{
 const username=String(req.body.username||'').trim().toLowerCase();
 const name=String(req.body.name||'').trim();
 const password=String(req.body.password||'');
 if(!/^[a-z0-9._-]{3,32}$/.test(username))return res.status(400).json({error:'Usuario inválido (3-32 caracteres: letras, números, punto o guion)'});
 if(!name||name.length<2)return res.status(400).json({error:'Ingresa tu nombre completo'});
 if(password.length<8)return res.status(400).json({error:'La contraseña debe tener al menos 8 caracteres'});
 const exists=(await q('select 1 from users where username=$1',[username])).rowCount;
 if(exists)return res.status(409).json({error:'Ese nombre de usuario ya está en uso'});
 const u=(await q('insert into users(username,password_hash,name,role) values($1,$2,$3,$4) returning id,username,name,role',
  [username,await bcrypt.hash(password,10),name,'instalador'])).rows[0];
 res.status(201).json(setSession(res,u));}));
app.post('/api/logout',(_q,res)=>{res.clearCookie('t');res.json({ok:true})});
app.get('/api/me',auth(),(req,res)=>res.json(req.user));

/* ---------- Sitios y evidencias ---------- */
const ID=/^\d{5}$/;
app.get('/api/sites',auth('supervisor','admin'),wrap(async(_q,res)=>res.json((await q(
 `select s.id,s.name,s.extra,count(e.*) filter(where e.phase=1)::int f1,count(e.*) filter(where e.phase=2)::int f2
  from sites s left join evidences e on e.site_id=s.id group by s.id order by s.id`)).rows)));
app.get('/api/sites/:id',auth(),wrap(async(req,res)=>{
 if(!ID.test(req.params.id))return res.status(400).json({error:'El ID debe tener 5 dígitos'});
 const s=(await q('select id,name,extra from sites where id=$1',[req.params.id])).rows[0];
 const e=(await q('select phase,idx,final_name,drive_url,uploaded_by,uploaded_at from evidences where site_id=$1',[req.params.id])).rows;
 res.json({site:s||{id:req.params.id,name:null,extra:{}},inCatalog:!!s,evidences:e});}));
app.put('/api/sites/:id/evidence/:phase/:idx',auth(),upload.single('file'),wrap(async(req,res)=>{
 const{id,phase,idx}=req.params,item=(CATALOG[phase]||[])[idx-1];
 if(!ID.test(id)||!item||!req.file)return res.status(400).json({error:'Datos inválidos'});
 const isPdf=req.file.mimetype==='application/pdf',isImg=req.file.mimetype.startsWith('image/');
 if(item.pdf&&!isPdf)return res.status(400).json({error:'Este apartado requiere un PDF'});
 if(!isPdf&&!isImg)return res.status(400).json({error:'Solo fotografías o PDF'});
 const ext=isPdf?'.pdf':(path.extname(req.file.originalname).toLowerCase()||'.jpg');
 const name=clean(`${idx}. ${id}_${item.label}${ext}`);
 const site=await ensureSite(id);
 const old=(await q('select drive_file_id from evidences where site_id=$1 and phase=$2 and idx=$3',[id,phase,idx])).rows[0];
 const f=await store(site,phase,name,req.file,old?.drive_file_id);
 const r=await q(`insert into evidences(site_id,phase,idx,final_name,drive_file_id,drive_url,mime,size,uploaded_by)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(site_id,phase,idx) do update set final_name=$4,drive_file_id=$5,drive_url=$6,mime=$7,size=$8,uploaded_by=$9,uploaded_at=now()
  returning phase,idx,final_name,drive_url,uploaded_by,uploaded_at`,[id,phase,idx,name,f.id,f.url,req.file.mimetype,req.file.size,req.user.username]);
 res.json(r.rows[0]);}));

/* ---------- Administración ---------- */
const cv=c=>c==null?'':typeof c==='object'?String(c.text||c.result||(c.richText||[]).map(t=>t.text).join('')||''):String(c).trim();
app.post('/api/admin/import',auth('admin'),upload.single('file'),wrap(async(req,res)=>{
 if(!req.file)return res.status(400).json({error:'Falta el archivo Excel'});
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(req.file.buffer);const ws=wb.worksheets[0];
 const head=ws.getRow(1).values.map(cv);let n=0;
 for(let r=2;r<=ws.rowCount;r++){
  const cells=ws.getRow(r).values.map(cv);let id,name='',used=-1;
  for(let c=1;c<cells.length;c++){const m=cells[c].match(/^(\d{5})(?:\s*[_\-]\s*(.*))?$/);
   if(m){id=m[1];name=(m[2]||'').trim();used=c;if(!name)name=cells.slice(c+1).find(x=>x&&!/^[\d.\-\s]+$/.test(x))||'';break;}}
  if(!id)continue;
  const extra={};cells.forEach((v,c)=>{if(v&&c!==used&&head[c])extra[head[c]]=v});
  await q(`insert into sites(id,name,extra) values($1,$2,$3) on conflict(id) do update set name=coalesce(nullif($2,''),sites.name),extra=$3`,[id,name,extra]);n++;}
 res.json({imported:n});}));
app.post('/api/admin/users',auth('admin'),wrap(async(req,res)=>{
 const{username,password,name,role}=req.body;
 if(!username||!password||password.length<8||!['instalador','supervisor','admin'].includes(role))return res.status(400).json({error:'Usuario, contraseña (mín. 8) y rol válidos'});
 await q('insert into users(username,password_hash,name,role) values($1,$2,$3,$4)',[username.trim().toLowerCase(),await bcrypt.hash(password,10),name||username,role]);
 res.json({ok:true});}));

app.use((e,_q,res,_n)=>res.status(400).json({error:e.code==='LIMIT_FILE_SIZE'?'El archivo supera 25 MB':e.message}));
(async()=>{
 await q(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
 const adminUser=(process.env.ADMIN_USER||'admin').trim().toLowerCase();
 const adminPass=process.env.ADMIN_PASSWORD||'Admin1234!';
 if(!(await q('select 1 from users where role=$1 limit 1',['admin'])).rowCount){
  await q('insert into users(username,password_hash,name,role) values($1,$2,$3,$4) on conflict(username) do update set role=$4',
   [adminUser,await bcrypt.hash(adminPass,10),'Administrador','admin']);
  console.log(`Usuario admin listo -> usuario: ${adminUser}`);
 }
 app.listen(process.env.PORT||3000,()=>console.log('Listo. Drive:',hasDrive?'activo':'NO configurado (guardando en local_uploads)'));
})().catch(e=>{console.error(e);process.exit(1)});
