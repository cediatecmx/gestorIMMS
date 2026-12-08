# Gestor de evidencias

Node.js + Express + PostgreSQL + Google Drive. Pensado para desplegarse en Railway.

## 1. Google Drive (una sola vez)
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
- Entra con el administrador, crea usuarios (instalador / supervisor) e importa tu Excel.
- **Excel:** primera fila con encabezados. Cada fila debe tener el ID de 5 dígitos, ya sea solo o junto al nombre
  (`73207_UMR LEÓN CÁRDENAS (LA ARDILLA)`). Las demás columnas (coordenadas, estado, etc.) se muestran como datos del sitio.
- El instalador escribe el ID, sube cada evidencia y el servidor la guarda en
  `Instalaciones/73207_NOMBRE/Fase 1/1. 73207_FACHADA.jpg`. Subir de nuevo en un apartado reemplaza el archivo.

## Prueba local
Con Postgres local: copia `.env.example` a `.env`, ajústalo y corre `npm install && node --env-file=.env server.js`.
Sin Google configurado, los archivos se guardan en `local_uploads/`.
