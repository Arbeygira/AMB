# AMB · Historia Clínica

Aplicación web de **historia clínica** con **editor visual del formato** (arrastra los campos con el mouse para reubicarlos y redimensionarlos) y base de datos en **Supabase**. Es un sitio 100 % estático: funciona en **GitHub Pages** y luego puede migrarse tal cual a **Hostinger**.

🔗 **Demo (GitHub Pages):** https://arbeygira.github.io/AMB/

## Funcionalidades

- 📋 **Listado de historias**: búsqueda por nombre o documento, abrir, editar y eliminar.
- 📝 **Formulario de historia clínica**: datos del paciente, consulta, antecedentes, signos vitales, examen físico, diagnóstico y plan. Impresión en tamaño carta (`🖨️ Imprimir`).
- 🎨 **Editor de formato**: 
  - Arrastra cualquier campo con el mouse para cambiar su posición.
  - Redimensiona con el borde derecho (ancho) e inferior (alto).
  - Agrega campos nuevos (texto, texto largo, fecha, número, lista, casilla, títulos).
  - Edita etiqueta, tipo y opciones desde el panel de propiedades.
  - El diseño se guarda en Supabase y se aplica automáticamente al formulario.
- ☁️ **Supabase**: las historias y el formato se guardan en la nube. Si no hay conexión, el formato usa respaldo local (localStorage).

## Configuración inicial (una sola vez)

### 1. Crear las tablas en Supabase

1. Entra a tu proyecto: https://wrceouwlrkrlksqktbiy.supabase.co
2. Ve a **SQL Editor → New query**.
3. Copia el contenido de [`sql/schema.sql`](sql/schema.sql), pégalo y presiona **Run**.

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

## Seguridad (importante para producción)

Las políticas del script SQL permiten acceso anónimo para que la demo funcione sin inicio de sesión. Antes de usarla con pacientes reales:

1. Activa **Supabase Auth** (correo/contraseña).
2. Cambia las políticas RLS a `to authenticated`.
3. Agrega la pantalla de inicio de sesión en la app.

Las historias clínicas contienen datos sensibles: no publiques datos reales mientras el acceso sea anónimo.
