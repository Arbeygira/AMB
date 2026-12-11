# AMB · Historia Clínica

Aplicación web de **historia clínica** con **editor visual del formato** (arrastra los campos con el mouse para reubicarlos y redimensionarlos), **inicio de sesión con roles** y base de datos en **Supabase**. Es un sitio 100 % estático: funciona en **GitHub Pages** y luego puede migrarse tal cual a **Hostinger**. Diseño **responsive** (funciona en computador, tablet y celular).

🔗 **Demo (GitHub Pages):** https://arbeygira.github.io/AMB/

## Funcionalidades

- 📋 **Listado de historias**: busca por nombre o documento completo o parcial. El administrador ve todas las historias al entrar; para otros usuarios el listado permanece vacío hasta que escriban una búsqueda. El administrador puede seleccionar uno o varios usuarios con permiso de consulta para autorizarles la edición de una historia específica entre 1 y 720 horas, o seleccionar autorizaciones para revocarlas. La base de datos comprueba el vencimiento al guardar; si vence mientras se edita, solicita una nueva autorización antes de guardar. Solo el administrador puede eliminar historias.
- 📝 **Formulario de historia clínica**: datos del paciente, consulta, antecedentes, signos vitales, examen físico, diagnóstico y plan. PDF tamaño carta con fotos y firmas (`Ver PDF`). En celulares y tabletas el visor permite cambiar de página, ampliar o reducir y descargar el PDF. Selector de formato para elegir el diseño con el que se diligencia cada historia.
- 🎨 **Editor de formato**: 
  - Arrastra cualquier campo con el mouse para cambiar su posición.
  - Redimensiona con el borde derecho (ancho) e inferior (alto).
  - Las guías muestran hojas tamaño carta (816 × 1056 px) y un margen recomendado de 24 px. Los saltos son aproximados: el PDF puede ajustarlos para evitar cortar texto y el contenido largo puede desplazar campos.
  - Agrega campos nuevos (texto, texto largo, fecha, número, lista, casilla, títulos, **imagen/logo**, **texto fijo/pie de página**).
  - Edita etiqueta, tipo y opciones desde el panel de propiedades.
  - 📷 **Imagen de encabezado**: agrega un campo tipo "Imagen / Logo", selecciónalo y usa «Subir imagen…».
  - 📄 **Pie de página**: campo tipo "Texto fijo / Pie de página" con el texto que quieras.
  - ⤷ **Campos condicionales**: cualquier campo puede mostrarse solo cuando se marca una casilla (ej.: al marcar "¿Requiere traslado?" se despliegan "¿A dónde se traslada?" y "¿Quién recibe?"). Configúralo en "Mostrar solo si está marcada la casilla".
  - ✍ **Firmas digitales**: campo tipo "Firma" que se dibuja con el **mouse, pantalla táctil o lápiz** directamente sobre la historia; la firma se guarda con la historia y sale en la impresión. Botón ✕ para borrarla y volver a firmar.
  - 📷 **Fotos para atenciones APH**: campo tipo "Fotos" que permite **tomar foto con la cámara** (en celular/tablet) o **subir imágenes** desde el dispositivo. Galería de miniaturas con visor ampliado (clic en la foto) y borrado individual. En el formato por defecto la sección "Registro fotográfico (APH)" se despliega al marcar la casilla "¿Atención prehospitalaria (APH)?".
  - 🗂 **Varios formatos**: crea, duplica, renombra y elimina formatos; cada historia recuerda el formato con que fue creada.
- ☁️ **Supabase**: las historias y los formatos se guardan en la nube. Si no hay conexión, los formatos usan respaldo local (localStorage).
- **Informes de atención**: selecciona un rango inclusivo de fechas de consulta/atención (`fecha_consulta`) para obtener una hoja por atención con paciente, fecha, resumen del motivo de consulta y plan de manejo, y fotos APH. Las historias sin fecha de consulta no se incluyen. Descarga todas las hojas en un PDF.
  - Cada sección de atención se ajusta proporcionalmente a una página del PDF, sin recortar texto ni deformar fotos; si contiene mucho texto o muchas fotos, pueden verse muy pequeños. Los demás datos clínicos permanecen en la historia y pueden añadirse al diseño mediante sus propios campos. En celular y tableta puedes ampliar la vista del informe y desplazarla horizontalmente.
  - Para cambiar el rango de un informe, modifica las fechas y pulsa **Generar / actualizar informe**: se conservan los datos de portada y personal, y se sustituyen las atenciones por las del nuevo rango. Guarda el informe para persistir las fechas. Si falla la consulta, se mantiene el resultado anterior y puedes reintentar.
  - En el PDF, las secciones de atención se ajustan a una página cuando es posible sin reducirlas más de aproximadamente un 13 %. Si el contenido necesita más espacio se usan páginas adicionales, procurando no cortar texto ni fotos; si no se encuentra un corte seguro se informa el error.
  - **Editar diseño** reutiliza el editor con arrastre, tamaños, logos y pie de página. En «Dato del informe» enlaza cada campo con el dato que debe mostrar; también puedes usar campos personalizados del formato clínico.
  - Crea, duplica, renombra, guarda y elimina varios diseños de informes sin modificar los formatos de historias.
  - En el editor agrega o duplica secciones «Por informe» (contenido editable una vez) o «Por atención» (se repiten para cada historia). Renómbralas, organiza sus campos y guarda el diseño; las secciones adicionales aparecen después de la portada o de cada atención, respectivamente. En portada y secciones por informe, los campos normales sin origen o con origen «Campo editable personalizado» se rellenan y guardan independientemente. Usa «Evento», «Período» o «Presentación» solo para sus datos correspondientes.
  - Para el personal que atenderá, en «Editar diseño» crea una sección **Personal editable (repetible)**, o selecciona una sección existente y usa «Copiar como personal» para reutilizar sus campos sin modificar la original. Edita los campos y guarda el formato. Los campos normales se diligencian manualmente; se admiten texto, fechas, números, listas, casillas, firmas y fotos. Al generar el informe aparece una primera hoja por plantilla; en «Personal del informe» puedes agregar o quitar personas y completar cada hoja. Estas personas son independientes de las historias clínicas. El administrador y el Dueño pueden diligenciar y guardar el informe; otros usuarios autorizados pueden consultarlo.
  - Desmarca **Incluir atenciones de historias clínicas** cuando no las necesites: el informe conserva la portada y el personal, no consulta historias y no altera los registros clínicos. La opción se guarda con el informe; al reactivarla se consultan las atenciones del rango de fechas.
  - Los campos de texto largo crecen según su contenido y desplazan los campos situados debajo. Otros datos que no caben siguen bloqueando la exportación.
  - Para las fotos, selecciona el campo de tipo «Fotos» en el editor y define el tamaño de cada foto; vacío conserva el tamaño automático. En las plantillas de personal, el tamaño automático aprovecha el espacio del campo para certificados sin deformarlos; varias fotos amplían el campo. En historias se configura en el formato clínico y en informes, en el diseño del informe. Los logos se redimensionan con las dimensiones del campo de imagen.
  - La portada se completa desde la visualización con evento, período, presentación y firma del representante dibujada o subida. Puedes agregar campos editables personalizados.
  - En «Editar diseño → Sección → Portada» ubica los campos y agrega varios datos de tipo «Anexo de documentación». Cada campo permite subir PDF o imágenes; todas sus páginas aparecen una sola vez dentro del campo, que crece si es necesario. Ajusta el tamaño del campo o «Tamaño de cada foto» para cambiar su visualización. Se admiten hasta 6 MB de anexos en total, 30 páginas por PDF y 50 páginas de anexos por informe.
  - El administrador y los usuarios con rol **Dueño** guardan, abren y eliminan informes compartidos; las historias no se modifican. Al abrir un informe se vuelven a consultar las atenciones actuales de su rango, por lo que su contenido puede cambiar si las historias cambian. El rol Dueño no administra usuarios ni edita diseños o historias.
  - Si cambia el diseño y algún dato ya diligenciado deja de tener un campo, se muestra en una sección de recuperación y se incluye al guardar o exportar, sin borrarlo. Restaura los campos en el diseño si quieres volver a ubicarlos en su posición original.
- 🔐 **Inicio de sesión y roles** (Supabase Auth):
  - El **administrador** crea usuarios de cualquier rol desde Administración; el **Dueño** solo puede crear usuarios Profesionales. No hay registro público.
  - Rol **admin**: gestiona formatos, configuración de la empresa y usuarios.
  - Rol **profesional**: crea historias nuevas y visualiza PDF; puede editar una historia guardada solo si el administrador le concede acceso temporal. No puede eliminarlas.
  - **Roles personalizados**: el administrador crea/edita roles con permisos para crear historias, visualizar PDF, administrar formatos, configurar la empresa, **consultar informes** y **editar diseños de informes**. La edición temporal de historias se concede por usuario e historia; solo el administrador elimina historias y modifica o elimina usuarios y roles.
  - Rol **pendiente**: sin acceso (cualquier cuenta creada por fuera de la app queda bloqueada hasta que el admin la apruebe).
  - La seguridad se aplica también en la base de datos (políticas RLS): sin sesión aprobada no hay acceso a historias ni formatos.
- 🏢 **Configuración de la empresa** (Administración, para usuarios con permiso de configurar empresa): nombre, logo, NIT, representante legal, teléfono, correo y dirección. El nombre, logo y texto personalizado del pie web son públicos; los demás datos solo están disponibles para usuarios autorizados. Si dejas el pie vacío se muestran los derechos de autor predeterminados.
  - En el editor de historias y en las secciones Atención o Portada del editor de informes, agrega un campo y selecciona su dato de empresa en **Origen del dato**. No cambia los diseños existentes. Los datos se muestran en el documento y su PDF, pero no se guardan dentro de la historia o del informe: se usa la configuración vigente al generar o abrir el documento.
- **Mi perfil**: el botón de perfil muestra el rol y las opciones de editar perfil o cerrar sesión. Cada usuario autorizado puede cambiar su nombre y contraseña desde «Editar perfil». Para cambiar la contraseña se solicita la actual; el correo y el rol permanecen bajo control del administrador. Supabase puede requerir autenticación reciente según su configuración.
- 📱 **Responsive**: en pantallas pequeñas el menú se despliega, el perfil muestra una inicial y la hoja se escala automáticamente. El estado de conexión y los derechos de autor aparecen en el pie de página.

## Configuración inicial (una sola vez)

### 1. Crear las tablas en Supabase

1. Entra a tu proyecto: https://wrceouwlrkrlksqktbiy.supabase.co
2. Ve a **SQL Editor → New query**.
3. Ejecuta [`sql/schema.sql`](sql/schema.sql), después [`sql/actualizacion-01.sql`](sql/actualizacion-01.sql) y [`sql/actualizacion-02.sql`](sql/actualizacion-02.sql).
4. Antes de ejecutar la actualización 03, crea la cuenta inicial del administrador en Supabase (**Authentication → Users → Add user**, con "Auto Confirm"). Si tu cuenta admin ya existe, no la recrees.
5. Ejecuta [`sql/actualizacion-03.sql`](sql/actualizacion-03.sql). Esta migración restringe edición/eliminación de historias a administradores y agrega los roles configurables. No vuelvas a ejecutar migraciones anteriores después: restaurarían permisos antiguos.
6. Despliega la función `manage-users` como se indica abajo. Después crea/elimina usuarios desde Administración. Puedes desactivar los registros públicos en Supabase Auth: la función usa la API administrativa, no `signUp`.
7. Ejecuta [`sql/actualizacion-04.sql`](sql/actualizacion-04.sql) para habilitar informes y sus diseños. No requiere redesplegar la función. El administrador tiene acceso; para otros usuarios marca **Consultar informes** en su rol y, si corresponde, **Editar diseños de informes** (requiere consultar). Los permisos de edición/eliminación de historias no cambian.
8. Ejecuta [`sql/actualizacion-05.sql`](sql/actualizacion-05.sql) para crear el rol Dueño y guardar informes completos. Si ya existe un rol con id `dueno`, la migración se detiene sin cambiarlo: revisa ese rol antes de continuar. El administrador asigna el nuevo rol desde Administración. Los informes guardados solo son accesibles al administrador y al Dueño.
9. Ejecuta [`sql/actualizacion-06.sql`](sql/actualizacion-06.sql) para impedir que se elimine un diseño usado por informes guardados.
10. Ejecuta [`sql/actualizacion-07.sql`](sql/actualizacion-07.sql) para permitir que cada usuario autorizado actualice únicamente su propio nombre. Sin esta migración, cambiar el nombre mostrará un error; el rol y el correo no son editables desde el perfil.
11. Ejecuta [`sql/actualizacion-08.sql`](sql/actualizacion-08.sql) para proteger los datos de contacto y habilitar el guardado atómico de la configuración de empresa. No almacenes información privada en el pie web, que es público.
12. Ejecuta [`sql/actualizacion-09.sql`](sql/actualizacion-09.sql) antes de publicar la versión que habilita la edición temporal de historias. La autorización se comprueba en la base de datos y no requiere modificar historias existentes.
13. Ejecuta [`sql/actualizacion-10.sql`](sql/actualizacion-10.sql) antes de publicar la versión que guarda informes mediante la función con tiempo ampliado. El límite es de 50 segundos para esa operación; si sigue agotándose, revisa el rendimiento y el tamaño de los datos en Supabase.

### Función de administración de usuarios (obligatoria para crear/eliminar cuentas)

La clave `service_role` nunca debe estar en el navegador ni en GitHub. La función valida el JWT y el rol: solo el administrador puede eliminar usuarios o crear cuentas de cualquier rol; el Dueño solo puede crear Profesionales.

**Desde el panel de Supabase:**
1. En **Edge Functions → Deploy a new function → Via Editor**, crea `manage-users` (o actualízala si ya existe).
2. Copia [`supabase/functions/manage-users/index.ts`](supabase/functions/manage-users/index.ts) al editor y despliega.
3. Desactiva **Verify JWT / Enforce JWT verification** en la configuración de esta función. La función verifica explícitamente el token con `auth.getUser`; no acepta llamadas anónimas ni de usuarios no administradores.
4. Las variables `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las proporciona Supabase en el servidor. No copies ninguna clave privada a la aplicación.
5. Si migras a Hostinger, configura el secreto `ALLOWED_ORIGINS` con los orígenes autorizados separados por comas, por ejemplo `https://arbeygira.github.io,https://tu-dominio.com` (sin rutas ni barra final). Redespliega la función para habilitar la creación de usuarios Profesionales por el Dueño.

**Alternativa con Supabase CLI autenticada:**
```powershell
supabase functions deploy manage-users --project-ref wrceouwlrkrlksqktbiy
```

El administrador no puede borrar su propia cuenta. Al borrar otro usuario, primero se revoca su acceso y después se elimina de Auth; las historias se conservan. Si Auth falla, se informa el error y el usuario queda pendiente, sin permisos.

### 2. Activar GitHub Pages

1. En el repositorio https://github.com/Arbeygira/AMB ve a **Settings → Pages**.
2. En **Source** elige `Deploy from a branch`, rama `main`, carpeta `/ (root)`.
3. Guarda. En 1-2 minutos la página estará en `https://arbeygira.github.io/AMB/`.

## Estructura del proyecto

```
index.html              → Página principal: historias, formulario, editor, informes y administración
css/styles.css          → Estilos
js/config.js            → URL y clave pública de Supabase
js/layout-default.js    → Formato por defecto de la historia clínica
js/editor.js            → Editor drag & drop del formato
js/empresa.js           → Datos de empresa disponibles en los diseños
js/informes.js          → Informes por fechas, datos y diseños independientes
js/portada.js           → Portada editable, firma y anexos del informe
js/pdf.js               → Visor y exportación PDF de historias e informes
js/app.js               → Lógica principal y CRUD con Supabase
sql/schema.sql          → Script de creación de tablas y políticas
```

## Migración a Hostinger

Cuando quieras pasar a Hostinger, sube la página, los estilos, scripts y favicon a `public_html`. No subas las carpetas `sql/`, `supabase/` ni `.github/`. La base de datos y la función administrativa siguen en Supabase; agrega el dominio a `ALLOWED_ORIGINS`.

## Validación

Con Node.js, ejecuta `node --test tests/*.test.js` para comprobar historias, informes, portada, perfil y configuración de empresa sin conectarse a Supabase.

## Seguridad

Con las actualizaciones 03 y 09, RLS aplica permisos por rol y autoriza la edición temporal solo para la historia, usuario y plazo concedidos. Solo administradores eliminan historias y modifican o eliminan cuentas/roles; el Dueño puede crear cuentas Profesionales. Los demás crean historias y consultan PDF según sus permisos. Un rol con permiso de crear también debe tener permiso de PDF. Los roles de sistema no se eliminan y los personalizados no se pueden eliminar mientras tengan usuarios asignados.
