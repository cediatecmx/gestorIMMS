# Gestor de evidencias

Node.js + Express + PostgreSQL + Google Drive. Pensado para desplegarse en Railway.

## 0. Almacenamiento local en Railway (sin Drive)
Railway borra el disco del servidor en cada despliegue, así que hay que adjuntar un **Volumen**:
1. En el servicio de la app: *Settings → Volumes → New Volume* (o clic derecho en el lienzo → Volume) y monta en `/data`.
2. Agrega la variable `UPLOAD_DIR=/data/uploads` (Railway también define `RAILWAY_VOLUME_MOUNT_PATH` y la app lo detecta sola).
3. Redespliega. En *Deploy Logs* debe decir `Almacenamiento: disco permanente en /data/uploads`.
Si no hay volumen, las subidas se bloquean con un aviso para no perder archivos. Los archivos quedan en `/data/uploads/ID/Fase N/`.

## 1. Google Drive (OPCIONAL, para más adelante)
1. En Google Cloud: crea un proyecto, habilita **Google Drive API** y crea una **cuenta de servicio**; descarga su llave JSON.
2. En Google Drive crea (o usa) una **Unidad compartida**, y dentro una carpeta raíz, por ejemplo `Instalaciones`.
3. Agrega el correo de la cuenta de servicio como **Colaborador/Administrador de contenido** de esa Unidad compartida.
4. Copia el ID de la carpeta raíz (la parte final de su URL).

## 2. Railway
1. Sube este proyecto a un repositorio de GitHub y crea en Railway **New Project → Deploy from GitHub**.
2. Agrega el plugin **PostgreSQL** al mismo proyecto.
3. En el servicio de la app, pestaña *Variables*:
   - `DATABASE_URL` = referencia a la variable de Postgres (`${{Postgres.DATABASE_URL}}`)
   - `JWT_SECRET` = texto largo aleatorio
   - `ADMIN_USER` y `ADMIN_PASSWORD` = tu administrador inicial (solo se crea si no hay usuarios)
   - `GOOGLE_DRIVE_FOLDER_ID` = ID de la carpeta raíz
   - `GOOGLE_SERVICE_ACCOUNT_JSON` = contenido completo del JSON de la cuenta de servicio
   - `NODE_ENV` = `production`
4. En *Settings → Networking* genera el dominio público. Las tablas se crean solas al arrancar.

## 3. Uso
- Entra con el administrador, crea usuarios (instalador / supervisor) y carga la **base general**: el archivo Layout (hoja `Base`: ID, nombre, OOAD, domicilio, contrato, cuenta). Solo el administrador puede cargarla.
- **Cada instalador** sube su propio **Master plan** (hoja con ID, latitud, longitud, gateway, red, cuadrilla, fecha, estatus...). Se vincula con la base por el ID. Si el plan cambia, lo vuelve a subir y reemplaza el anterior.
- El instalador ve "Mis sitios asignados" ordenados por fecha, o escribe el ID a mano. Al abrir un sitio ve contrato, cuenta, domicilio, gateway, red, ubicación en Google Maps y su carpeta de Drive.
- Cada evidencia se guarda como `Instalaciones/73207_NOMBRE/Fase 1/1. 73207_FACHADA.jpg`. Subir de nuevo en un apartado reemplaza el archivo.

## 4. Probar en Windows (PowerShell)
1. Instala Node.js LTS: `winget install OpenJS.NodeJS.LTS` (cierra y abre PowerShell después).
2. Descomprime el zip, entra a la carpeta (`cd ruta\gestor`) y ejecuta `npm install`.
3. Base de datos, elige una:
   - Más fácil: usa la de Railway. En el servicio Postgres copia la variable `DATABASE_PUBLIC_URL`.
   - Local: `winget install PostgreSQL.PostgreSQL`, crea una base `evidencias` y usa `postgres://postgres:TU_CLAVE@localhost:5432/evidencias`.
4. Copia `.env.example` a `.env` y llena `DATABASE_URL`, `JWT_SECRET`, `ADMIN_USER`, `ADMIN_PASSWORD`. Deja Google vacío para probar: los archivos se guardan en `local_uploads\`.
5. Ejecuta `node --env-file=.env server.js` y abre http://localhost:3000.
La cámara del teléfono necesita HTTPS, así que esa prueba hazla ya desplegado en Railway.
