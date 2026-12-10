const express=require('express'),archiver=require('archiver'),cookie=require('cookie-parser'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),
 multer=require('multer'),{Pool}=require('pg'),{google}=require('googleapis'),ExcelJS=require('exceljs'),
 {Readable}=require('stream'),fs=require('fs'),path=require('path'),CATALOG=require('./catalog');
const SECRET=process.env.JWT_SECRET;
if(!SECRET||!process.env.DATABASE_URL){console.error('FALTAN VARIABLES en Railway: '+[!SECRET&&'JWT_SECRET',!process.env.DATABASE_URL&&'DATABASE_URL'].filter(Boolean).join(', '));process.exit(1);}
process.on('unhandledRejection',e=>console.error('unhandledRejection',e));
const url=process.env.DATABASE_URL||'';
const pool=new Pool({connectionString:url,ssl:url&&!/railway\.internal|localhost|127\.0\.0\.1/.test(url)?{rejectUnauthorized:false}:false});
pool.on('error',e=>console.error('pg pool',e.message));
const q=(s,p)=>pool.query(s,p);
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:25*1024*1024}});
const app=express(); app.use(express.json(),cookie()); app.use(express.static(path.join(__dirname,'public')));
const wrap=fn=>(req,res)=>fn(req,res).catch(e=>{console.error(e);if(res.headersSent)return res.destroy(e);res.status(500).json({error:e.message||'Error interno'})});
const auth=(...roles)=>(req,res,next)=>{try{req.user=jwt.verify(req.cookies.t||'',SECRET)}catch{return res.status(401).json({error:'Inicia sesión'})}
 if(roles.length&&!roles.includes(req.user.role))return res.status(403).json({error:'Sin permiso'});next()};
const clean=s=>s.normalize('NFC').replace(/[\\/:*?"<>|]/g,'_').trim();

/* ---------- Google Drive (o carpeta local si no está configurado) ---------- */
const GJ=process.env.GOOGLE_SERVICE_ACCOUNT_JSON,GF=process.env.GOOGLE_DRIVE_FOLDER_ID;let hasDrive=false;
if(GJ&&GF){try{JSON.parse(GJ);hasDrive=true}catch{console.error('GOOGLE_SERVICE_ACCOUNT_JSON no es un JSON válido; Drive desactivado')}}
else console.log('Google Drive no configurado (opcional). Falta: '+[!GJ&&'GOOGLE_SERVICE_ACCOUNT_JSON',!GF&&'GOOGLE_DRIVE_FOLDER_ID'].filter(Boolean).join(', '));
const PERSIST=!!(process.env.UPLOAD_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH);
const STORE_DIR=path.resolve(process.env.UPLOAD_DIR||(process.env.RAILWAY_VOLUME_MOUNT_PATH?path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH,'uploads'):path.join(__dirname,'local_uploads')));
const STORAGE_OK=hasDrive||PERSIST||process.env.NODE_ENV!=='production';
let _d;const drive=()=>_d||(_d=google.drive({version:'v3',auth:new google.auth.GoogleAuth({credentials:JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),scopes:['https://www.googleapis.com/auth/drive']})}));
const FOLDER='application/vnd.google-apps.folder', SH={supportsAllDrives:true};
async function folder(name,parent){
 const r=await drive().files.list({q:`name='${name.replace(/'/g,"\\'")}' and '${parent}' in parents and mimeType='${FOLDER}' and trashed=false`,fields:'files(id)',includeItemsFromAllDrives:true,...SH});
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
 if(!hasDrive){const d=path.join(STORE_DIR,site.id,`Fase ${phase}`);fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,name),file.buffer);return{id:null,url:null};}
 const media={mimeType:file.mimetype,body:Readable.from(file.buffer)};
 const r=oldId?await drive().files.update({fileId:oldId,requestBody:{name},media,fields:'id,webViewLink',...SH})
  :await drive().files.create({requestBody:{name,parents:[site['drive_phase'+phase+'_id']]},media,fields:'id,webViewLink',...SH});
 return{id:r.data.id,url:r.data.webViewLink};
}

/* ---------- Sesión ---------- */
app.get('/api/catalog',(_q,res)=>res.json(CATALOG));
app.post('/api/login',wrap(async(req,res)=>{
 const u=(await q('select * from users where username=$1',[String(req.body.username||'').trim().toLowerCase()])).rows[0];
 if(!u||!await bcrypt.compare(String(req.body.password||''),u.password_hash))return res.status(401).json({error:'Usuario o contraseña incorrectos'});
 const me={id:u.id,username:u.username,name:u.name||u.username,role:u.role};
 res.cookie('t',jwt.sign(me,SECRET,{expiresIn:'12h'}),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:12*3600e3});res.json({...me,storageOk:STORAGE_OK});}));
app.post('/api/logout',(_q,res)=>{res.clearCookie('t');res.json({ok:true})});
app.get('/api/me',auth(),(req,res)=>res.json({...req.user,storageOk:STORAGE_OK}));

/* ---------- Sitios y evidencias ---------- */
const ID=/^\d{5}$/;
const COUNTS="count(e.*) filter(where e.phase=1)::int f1,count(e.*) filter(where e.phase=2)::int f2";
app.get('/api/sites',auth('supervisor','admin'),wrap(async(_q,res)=>res.json((await q(
 `select s.id,s.name,s.ooad,s.contrato,s.cuenta,${COUNTS} from sites s left join evidences e on e.site_id=s.id group by s.id order by s.id`)).rows)));
app.get('/api/my-sites',auth(),wrap(async(req,res)=>res.json((await q(
 `select s.id,s.name,p.data,${COUNTS} from site_plan p join sites s on s.id=p.site_id left join evidences e on e.site_id=s.id
  where p.user_id=$1 group by s.id,p.data order by p.data->>'fecha',s.id`,[req.user.id])).rows)));
app.get('/api/sites/:id',auth(),wrap(async(req,res)=>{
 const id=req.params.id;if(!ID.test(id))return res.status(400).json({error:'El ID debe tener 5 dígitos'});
 const s=(await q('select * from sites where id=$1',[id])).rows[0];
 const plan=(await q('select data from site_plan where site_id=$1 order by (user_id=$2) desc limit 1',[id,req.user.id])).rows[0];
 const e=(await q('select phase,idx,final_name,drive_url,uploaded_by,uploaded_at from evidences where site_id=$1',[id])).rows;
 const{drive_folder_id,drive_phase1_id,drive_phase2_id,created_at,...site}=s||{id};
 res.json({site,plan:plan?.data||{},inCatalog:!!s,folderUrl:drive_folder_id?`https://drive.google.com/drive/folders/${drive_folder_id}`:null,evidences:e});}));
app.get('/api/sites/:id/file/:phase/:idx',auth(),wrap(async(req,res)=>{
 const{id,phase,idx}=req.params;if(!ID.test(id)||!['1','2'].includes(phase)||!/^\d+$/.test(idx))return res.status(400).json({error:'Datos inválidos'});
 const r=(await q('select final_name,mime,drive_url from evidences where site_id=$1 and phase=$2 and idx=$3',[id,phase,idx])).rows[0];
 if(!r)return res.status(404).json({error:'Evidencia no encontrada'});
 if(r.drive_url)return res.redirect(r.drive_url);
 const f=path.join(STORE_DIR,id,`Fase ${phase}`,r.final_name);
 if(!fs.existsSync(f))return res.status(404).json({error:'El archivo ya no está en el servidor'});
 res.type(r.mime||'application/octet-stream');res.sendFile(f);}));
app.get('/api/sites/:id/export',auth(),wrap(async(req,res)=>{
 const id=req.params.id;if(!ID.test(id))return res.status(400).json({error:'El ID debe tener 5 dígitos'});
 const s=(await q('select id,name from sites where id=$1',[id])).rows[0];
 const rows=(await q('select phase,idx,final_name,drive_file_id from evidences where site_id=$1 order by phase,idx',[id])).rows;
 if(!s||!rows.length)return res.status(404).json({error:'Este sitio aún no tiene evidencias'});
 const base=clean(s.name?`${id}_${s.name}`:id);
 const enc=encodeURIComponent(base+'.zip').replace(/[()'*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
 res.setHeader('Content-Type','application/zip');
 res.setHeader('Content-Disposition',`attachment; filename="${id}.zip"; filename*=UTF-8''${enc}`);
 const z=archiver('zip',{zlib:{level:1}});z.on('error',e=>{console.error('zip',e.message);res.destroy(e)});z.pipe(res);
 [1,2].forEach(p=>z.append(Buffer.alloc(0),{name:`${base}/Fase ${p}/`}));
 const failed=[];
 for(const r of rows){
  let src;
  if(hasDrive&&!r.drive_file_id){failed.push(`${r.final_name}: no está en Drive (se subió antes de configurar Drive); vuelve a subirla`);continue;}
  try{
   if(hasDrive)src=(await drive().files.get({fileId:r.drive_file_id,alt:'media',supportsAllDrives:true},{responseType:'stream'})).data;
   else{const f=path.join(STORE_DIR,id,`Fase ${r.phase}`,r.final_name);fs.accessSync(f);src=fs.createReadStream(f);}
  }catch(e){console.error('zip archivo',r.final_name,e.message);failed.push(`${r.final_name}: ${e.code==='ENOENT'?'el archivo ya no está en el servidor; vuelve a subirlo':e.message}`);continue;}
  await new Promise((ok,no)=>{src.once('end',ok);src.once('error',no);z.append(src,{name:`${base}/Fase ${r.phase}/${r.final_name}`});});
 }
 if(failed.length)z.append(Buffer.from('No se pudieron incluir estos archivos:\r\n'+failed.join('\r\n')),{name:`${base}/ERRORES.txt`});
 await z.finalize();}));
app.put('/api/sites/:id/evidence/:phase/:idx',auth(),upload.single('file'),wrap(async(req,res)=>{
 const{id,phase,idx}=req.params,item=(CATALOG[phase]||[])[idx-1];
 if(!ID.test(id)||!item||!req.file)return res.status(400).json({error:'Datos inválidos'});
 const isPdf=req.file.mimetype==='application/pdf',isImg=req.file.mimetype.startsWith('image/');
 if(item.pdf&&!isPdf)return res.status(400).json({error:'Este apartado requiere un PDF'});
 if(!isPdf&&!isImg)return res.status(400).json({error:'Solo fotografías o PDF'});
 const ext=isPdf?'.pdf':(path.extname(req.file.originalname).toLowerCase()||'.jpg');
 const name=clean(`${idx}. ${id}_${item.label}${ext}`);
 if(!STORAGE_OK)return res.status(503).json({error:'El servidor no tiene almacenamiento permanente (falta el Volumen de Railway). El archivo NO se guardó. Avisa al administrador.'});
 const site=await ensureSite(id);
 const old=(await q('select drive_file_id from evidences where site_id=$1 and phase=$2 and idx=$3',[id,phase,idx])).rows[0];
 const f=await store(site,phase,name,req.file,old?.drive_file_id);
 const r=await q(`insert into evidences(site_id,phase,idx,final_name,drive_file_id,drive_url,mime,size,uploaded_by)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(site_id,phase,idx) do update set final_name=$4,drive_file_id=$5,drive_url=$6,mime=$7,size=$8,uploaded_by=$9,uploaded_at=now()
  returning phase,idx,final_name,drive_url,uploaded_by,uploaded_at`,[id,phase,idx,name,f.id,f.url,req.file.mimetype,req.file.size,req.user.username]);
 res.json(r.rows[0]);}));

/* ---------- Importación de Excel (Master plan / Base general) ---------- */
const cv=c=>c==null?'':c instanceof Date?c.toISOString().slice(0,10):typeof c==='object'?cv(c.result!==undefined?c.result:c.text!==undefined?c.text:(c.richText||[]).map(t=>t.text).join('')):String(c).trim();
const norm=s=>cv(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const MAP={'id':'id','nombre del sitio':'name','ooad':'ooad','domicilio':'domicilio','contrato ob':'contrato','cuenta':'cuenta','municipio':'municipio','localidad':'localidad','cp':'cp',
 'latitud':'lat','longitud':'lng','gateway':'gateway','red':'red','proveedor':'proveedor','cuadrilla':'cuadrilla','fecha programada':'fecha','horario de llegada':'horario','estatus':'estatus','kit ob':'kit','ar':'ar'};
const PLAN=['gateway','red','proveedor','cuadrilla','fecha','horario','estatus','kit','ar'];
app.post('/api/import',auth(),upload.single('file'),wrap(async(req,res)=>{
 if(!req.file)return res.status(400).json({error:'Falta el archivo Excel'});
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(req.file.buffer);
 const out={plan:0,base:0,skipped:[]};let replaced=false;
 for(const ws of wb.worksheets){
  const cols={};ws.getRow(1).eachCell((c,n)=>{const k=MAP[norm(c.value)];if(k&&!(k in cols))cols[k]=n;});
  if(!cols.id)continue;
  const kind=(cols.cuenta&&!cols.gateway&&!cols.cuadrilla)?'base':(cols.lat||cols.gateway||cols.cuadrilla)?'plan':null;
  if(!kind)continue;
  if(kind==='base'&&req.user.role!=='admin'){out.skipped.push(`Hoja "${ws.name}": la base general solo la carga el administrador`);continue;}
  if(kind==='plan'&&!replaced){await q('delete from site_plan where user_id=$1',[req.user.id]);replaced=true;}
  for(let r=2;r<=ws.rowCount;r++){
   const row=ws.getRow(r),g=k=>cols[k]?cv(row.getCell(cols[k]).value):'';
   const id=g('id');if(!ID.test(id))continue;
   const F=['name','ooad','domicilio','contrato','cuenta','municipio','localidad','cp','lat','lng'];
   await q(`insert into sites(id,${F.join(',')}) values($1,${F.map((_,i)=>'$'+(i+2)).join(',')})
    on conflict(id) do update set ${F.map((k,i)=>`${k}=coalesce(nullif($${i+2},''),sites.${k})`).join(',')}`,[id,...F.map(g)]);
   if(kind==='plan'){const d={};PLAN.forEach(k=>{if(g(k))d[k]=g(k)});
    await q('insert into site_plan(user_id,site_id,data) values($1,$2,$3) on conflict(user_id,site_id) do update set data=$3',[req.user.id,id,d]);out.plan++;}
   else out.base++;
  }
 }
 if(!out.plan&&!out.base&&!out.skipped.length)return res.status(400).json({error:'No encontré una hoja con columna ID y datos de sitios (Master plan o Base).'});
 res.json(out);}));

/* ---------- Administración ---------- */
app.post('/api/admin/users',auth('admin'),wrap(async(req,res)=>{
 const{username,password,name,role}=req.body;
 if(!username||!password||password.length<8||!['instalador','supervisor','admin'].includes(role))return res.status(400).json({error:'Usuario, contraseña (mín. 8) y rol válidos'});
 await q('insert into users(username,password_hash,name,role) values($1,$2,$3,$4)',[username.trim().toLowerCase(),await bcrypt.hash(password,10),name||username,role]);
 res.json({ok:true});}));

app.use((e,_q,res,_n)=>res.status(400).json({error:e.code==='LIMIT_FILE_SIZE'?'El archivo supera 25 MB':e.message}));
(async()=>{
 await q(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
 if(!(await q('select 1 from users limit 1')).rowCount&&process.env.ADMIN_USER&&process.env.ADMIN_PASSWORD)
  await q('insert into users(username,password_hash,name,role) values($1,$2,$3,$4)',[process.env.ADMIN_USER.toLowerCase(),await bcrypt.hash(process.env.ADMIN_PASSWORD,10),'Administrador','admin']);
 app.listen(process.env.PORT||3000,()=>console.log('Listo. Almacenamiento:',hasDrive?'Google Drive':(PERSIST?'disco permanente en ':'disco TEMPORAL en ')+STORE_DIR+(!STORAGE_OK?' (subidas bloqueadas: falta Volumen)':'')));
})().catch(e=>{console.error(e);process.exit(1)});
