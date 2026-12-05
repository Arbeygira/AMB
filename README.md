# AMB · Historia Clínica

Aplicación web de **historia clínica** con **editor visual del formato** (arrastra los campos con el mouse para reubicarlos y redimensionarlos), **inicio de sesión con roles** y base de datos en **Supabase**. Es un sitio 100 % estático: funciona en **GitHub Pages** y luego puede migrarse tal cual a **Hostinger**. Diseño **responsive** (funciona en computador, tablet y celular).

🔗 **Demo (GitHub Pages):** https://arbeygira.github.io/AMB/

## Funcionalidades

- 📋 **Listado de historias**: búsqueda por nombre o documento, abrir, editar y eliminar.
- 📝 **Formulario de historia clínica**: datos del paciente, consulta, antecedentes, signos vitales, examen físico, diagnóstico y plan. Impresión en tamaño carta (`🖨️ Imprimir`). Selector de formato para elegir el diseño con el que se diligencia cada historia.
- 🎨 **Editor de formato**: 
  - Arrastra cualquier campo con el mouse para cambiar su posición.
  - Redimensiona con el borde derecho (ancho) e inferior (alto).
  - Agrega campos nuevos (texto, texto largo, fecha, número, lista, casilla, títulos, **imagen/logo**, **texto fijo/pie de página**).
  - Edita etiqueta, tipo y opciones desde el panel de propiedades.
  - 📷 **Imagen de encabezado**: agrega un campo tipo "Imagen / Logo", selecciónalo y usa «Subir imagen…».
  - 📄 **Pie de página**: campo tipo "Texto fijo / Pie de página" con el texto que quieras.
  - ⤷ **Campos condicionales**: cualquier campo puede mostrarse solo cuando se marca una casilla (ej.: al marcar "¿Requiere traslado?" se despliegan "¿A dónde se traslada?" y "¿Quién recibe?"). Configúralo en "Mostrar solo si está marcada la casilla".
  - ✍ **Firmas digitales**: campo tipo "Firma" que se dibuja con el **mouse, pantalla táctil o lápiz** directamente sobre la historia; la firma se guarda con la historia y sale en la impresión. Botón ✕ para borrarla y volver a firmar.
  - 📷 **Fotos para atenciones APH**: campo tipo "Fotos" que permite **tomar foto con la cámara** (en celular/tablet) o **subir imágenes** desde el dispositivo. Galería de miniaturas con visor ampliado (clic en la foto) y borrado individual. En el formato por defecto la sección "Registro fotográfico (APH)" se despliega al marcar la casilla "¿Atención prehospitalaria (APH)?".
  - 🗂 **Varios formatos**: crea, duplica, renombra y elimina formatos; cada historia recuerda el formato con que fue creada.
- ☁️ **Supabase**: las historias y los formatos se guardan en la nube. Si no hay conexión, los formatos usan respaldo local (localStorage).
- 🔐 **Inicio de sesión y roles** (Supabase Auth):
  - Solo el **administrador crea los usuarios** desde la pestaña Administración (no hay registro público).
  - Rol **admin**: gestiona formatos, configuración de la empresa y usuarios.
  - Rol **profesional**: crea y edita historias clínicas.
  - Rol **pendiente**: sin acceso (cualquier cuenta creada por fuera de la app queda bloqueada hasta que el admin la apruebe).
  - La seguridad se aplica también en la base de datos (políticas RLS): sin sesión aprobada no hay acceso a historias ni formatos.
- 🏢 **Configuración de la empresa** (pestaña Administración, solo admin): nombre de la aplicación y logo propios, que aparecen en la barra superior, la pantalla de login y como favicon.
- 📱 **Responsive**: en pantallas pequeñas la hoja se escala automáticamente y la interfaz se adapta.

## Configuración inicial (una sola vez)

### 1. Crear las tablas en Supabase

1. Entra a tu proyecto: https://wrceouwlrkrlksqktbiy.supabase.co
2. Ve a **SQL Editor → New query**.
3. Ejecuta [`sql/schema.sql`](sql/schema.sql), después [`sql/actualizacion-01.sql`](sql/actualizacion-01.sql) y [`sql/actualizacion-02.sql`](sql/actualizacion-02.sql).
4. En **Authentication → Providers → Email** desactiva **"Confirm email"**.
5. Crea la cuenta del administrador en Supabase (**Authentication → Users → Add user**, con "Auto Confirm"). El primer perfil creado queda como admin. Después crea el resto de usuarios desde la app (⚙️ Administración → Crear usuario).

### 2. Activar GitHub Pages

1. En el repositorio https://github.com/Arbeygira/AMB ve a **Settings → Pages**.
2. En **Source** elige `Deploy from a branch`, rama `main`, carpeta `/ (root)`.
3. Guarda. En 1-2 minutos la página estará en `https://arbeygira.github.io/AMB/`.

## Estructura del proyecto

```
index.html              → Página principal (3 vistas: lista, formulario, editor)
css/styles.css          → Estilos
js/config.js            → URL y clave pública de Supabase
js/layout-default.js    → Formato por defecto de la historia clínica
js/editor.js            → Editor drag & drop del formato
js/app.js               → Lógica principal y CRUD con Supabase
sql/schema.sql          → Script de creación de tablas y políticas
```

## Migración a Hostinger

Cuando quieras pasar a Hostinger, solo sube los archivos del proyecto (todo excepto la carpeta `sql/`) a la carpeta `public_html` por el **Administrador de archivos** o por FTP. No requiere PHP ni base de datos en Hostinger: la base de datos sigue siendo Supabase.

## Seguridad

Con la actualización 01, el acceso a historias y formatos requiere inicio de sesión (políticas RLS por usuario autenticado). Los formatos y la configuración solo los modifican administradores. Para eliminar usuarios usa el panel de Supabase (**Authentication → Users**).
