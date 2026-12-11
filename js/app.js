// ===== Lógica principal: vistas, formulario y Supabase =====

const App = (() => {
  const FORMATO_DEFAULT_ID = "historia_clinica";
  let formatos = [];         // [{id, nombre, campos}]
  let formatoEditorId = null;// formato abierto en el editor
  let formatoFormId = null;  // formato usado por el formulario
  let historias = [];        // caché de la lista
  let versionBusquedaHistorias = 0;
  let esperaBusquedaHistorias = null;
  let historiaId = null;     // id de la historia en edición (null = nueva)
  let edicionTemporal = false;
  let versionPermisos = 0;
  let historiaPermiso = null;
  let revocarPermisos = false;
  let guardandoPermisos = false;
  let online = false;        // hay conexión con Supabase
  let usuario = null;        // usuario autenticado (Supabase Auth)
  let perfil = null;         // {rol, nombre} del usuario
  let roles = [];
  let rolEditando = null;
  let modoInforme = false;
  let formatoEditorClinicoId = null;
  let parteEditorInforme = "campos";
  let informeGuardado = null;
  let abriendoInforme = false;
  const permisosDisponibles = {
    historias_crear: "Crear historias", historias_pdf: "Visualizar PDF",
    formatos_editar: "Administrar formatos", empresa_editar: "Configurar empresa",
    informes_ver: "Consultar informes", informes_editar: "Editar diseños de informes"
  };
  let appIniciada = false;   // ya se cargaron datos tras iniciar sesión
  let config = { nombre: "AMB · Historia Clínica", logo: "" };
  let detallesEmpresa = null;
  let versionPerfil = 0;

  // ---------- Utilidades ----------
  const $ = sel => document.querySelector(sel);
  const esc = Editor.esc;
  const esAdmin = () => !!usuario && perfil?.rol === "admin";
  const puedeCrearUsuarios = () => !!usuario && (esAdmin() || perfil?.rol === "dueno");
  const puedeCompletarInforme = () => !!usuario && (esAdmin() || perfil?.rol === "dueno");
  const puede = permiso => !!usuario && !!perfil && perfil.rol !== "pendiente" &&
    (esAdmin() || roles.find(r => r.id === perfil.rol)?.permisos?.[permiso] === true);
  function exigir(autorizado) {
    if (!autorizado) toast("No tienes permiso para esta acción.", "error");
    return autorizado;
  }
  const soloLectura = () => !!historiaId && !esAdmin() && !edicionTemporal;
  const permisoEditor = () => modoInforme ? "informes_editar" : "formatos_editar";

  function toast(msg, tipo = "") {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast " + tipo;
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.add("hidden"), 3200);
  }

  function setConexion(estado, texto) {
    const el = $("#connStatus");
    el.className = "conn-status " + estado;
    el.querySelector(".conn-text").textContent = texto;
    online = estado === "ok";
  }

  // ---------- Navegación entre vistas ----------
  function cerrarMenu() {
    $("#menuPrincipal").classList.remove("menu-abierto");
    $("#btnMenu").setAttribute("aria-expanded", "false");
    $("#btnMenu").setAttribute("aria-label", "Abrir menú de navegación");
  }

  function mostrarVista(nombre) {
    if (!exigir(nombre === "editor" ? puede(permisoEditor()) :
      nombre === "informes" ? puede("informes_ver") :
      nombre === "admin" ? puedeCrearUsuarios() || puede("empresa_editar") :
      nombre === "formulario" ? !!usuario && !!perfil : true)) return;
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    document.querySelectorAll(".tab").forEach(t =>
      t.classList.toggle("active", t.dataset.view === nombre));
    $("#view-" + nombre).classList.add("active");
    if (nombre === "lista") cargarHistorias();
    if (nombre === "editor") abrirEditor();
    if (nombre === "admin") abrirAdmin();
    if (nombre === "informes") abrirInformes();
    // Re-renderiza el formulario con el formato vigente conservando lo digitado
    if (nombre === "formulario") renderFormulario(leerFormulario());
    ajustarEscala();
  }

  // ---------- Responsive: escala la hoja en pantallas angostas ----------
  let zoomInforme = 1;
  function ajustarEscala() {
    ["#hojaFormulario", "#hojaEditor", "#resultadoInformes"].forEach(sel => {
      const sheet = $(sel);
      const cont = sheet.parentElement;
      if (!cont.clientWidth) return; // vista oculta
      const esc = Math.min(1, cont.clientWidth / 816 * (sel === "#resultadoInformes" ? zoomInforme : 1));
      if (esc < 1) {
        sheet.style.transform = `scale(${esc})`;
        sheet.style.transformOrigin = "top left";
        sheet.style.marginRight = -(816 * (1 - esc)) + "px";
        sheet.style.marginBottom = -(sheet.offsetHeight * (1 - esc)) + "px";
      } else {
        sheet.style.transform = "";
        sheet.style.marginRight = "";
        sheet.style.marginBottom = "";
      }
    });
  }

  function ajustarZoomInforme(zoom) {
    zoomInforme = Math.max(1, Math.min(3, zoom));
    ajustarEscala();
  }

  // ---------- Autenticación (Supabase Auth) ----------
  function manejarSesion(sesion) {
    usuario = sesion && sesion.user ? sesion.user : null;
    if (!usuario) {
      cerrarMenu();
      cerrarMenuPerfil();
      versionPerfil++;
      $("#formClavePerfil").reset();
      if ($("#dialogPerfil").open) $("#dialogPerfil").close();
      $("#userNombre").textContent = "";
      $("#userInicial").textContent = "";
      $("#userRol").textContent = "";
      $("#perfilNombre").value = "";
      $("#perfilCorreo").textContent = "";
      detallesEmpresa = null;
      ["cfgNit", "cfgRepresentante", "cfgTelefono", "cfgCorreo", "cfgDireccion"].forEach(id => { $("#" + id).value = ""; });
      perfil = null;
      appIniciada = false;
      historias = [];
      versionBusquedaHistorias++;
      versionPermisos++;
      historiaPermiso = null;
      if ($("#dialogPermisos").open) $("#dialogPermisos").close();
      clearTimeout(esperaBusquedaHistorias);
      $("#buscador").value = "";
      formatos = [];
      roles = [];
      modoInforme = false;
      informeGuardado = null;
      Informes.limpiar();
      $("#selInformeGuardado").innerHTML = '<option value="">Nuevo informe</option>';
      $("#nombreInforme").value = "";
      historiaId = null;
      edicionTemporal = false;
      $("#hojaFormulario").replaceChildren();
      $("#hojaEditor").replaceChildren();
      $("#tablaHistorias tbody").replaceChildren();
      $("#tablaUsuarios tbody").replaceChildren();
      $("#visorPdf").close();
      Pdf.cerrar();
      $("#loginOverlay").classList.remove("hidden");
      $("#userChip").classList.add("hidden");
      setConexion("", "Esperando inicio de sesión");
      aplicarRol();
      return;
    }
    $("#loginOverlay").classList.add("hidden");
    if (!appIniciada) {
      appIniciada = true;
      iniciarApp();
    }
  }

  async function iniciarApp() {
    const autorizado = await cargarPerfil();
    if (!autorizado) return;
    const solicitante = usuario.id;
    await cargarDetallesEmpresa(solicitante);
    if (usuario?.id !== solicitante) return;
    await cargarFormatos();
    renderFormulario({});
    mostrarVista("lista");
  }

  async function cargarPerfil() {
    const { data, error } = await sb.from("perfiles").select("*").eq("id", usuario.id).maybeSingle();
    if (error || !data) {
      mostrarErrorLogin("No se pudo cargar tu perfil. " + (error?.message || "Solicita ayuda al administrador."));
      $("#loginOverlay").classList.remove("hidden");
      appIniciada = false;
      return false;
    }
    perfil = data;
    if (perfil.rol === "pendiente") {
      // Cuenta sin aprobar: se cierra la sesión y se informa
      mostrarErrorLogin("Tu cuenta está pendiente de aprobación por el administrador.", true);
      await sb.auth.signOut();
      return false;
    }
    const { data: lista, error: errorRoles } = await sb.from("roles").select("*").order("nombre");
    if (errorRoles) {
      mostrarErrorLogin("No se pudieron cargar los permisos: " + errorRoles.message);
      $("#loginOverlay").classList.remove("hidden");
      appIniciada = false;
      return false;
    }
    roles = lista;
    actualizarNombreVisible();
    $("#userChip").classList.remove("hidden");
    aplicarRol();
    return true;
  }

  function aplicarRol() {
    $("#tabEditor").classList.toggle("hidden", !puede("formatos_editar"));
    $("#tabInformes").classList.toggle("hidden", !puede("informes_ver"));
    $("#btnDisenarInforme").classList.toggle("hidden", !puede("informes_editar"));
    $("#gestionInformes").classList.toggle("hidden", !puedeCompletarInforme());
    Portada.configurar(puedeCompletarInforme(), toast);
    Personal.configurar(puedeCompletarInforme(), toast);
    $("#tabAdmin").classList.toggle("hidden", !puedeCrearUsuarios() && !puede("empresa_editar"));
    $("#tabNueva").classList.toggle("hidden", !puede("historias_crear"));
    $("#btnNueva").classList.toggle("hidden", !puede("historias_crear"));
    if (!puedeCrearUsuarios() && !puede(permisoEditor()) && !puede("empresa_editar")) {
      if ($("#view-editor").classList.contains("active") ||
          $("#view-admin").classList.contains("active")) {
        mostrarVista("lista");
      }
    }
  }

  function mostrarErrorLogin(msg, esInfo) {
    const el = $("#loginError");
    el.textContent = msg;
    el.className = "login-error" + (esInfo ? " info" : "");
  }

  function traducirErrorAuth(msg) {
    if (/invalid login credentials/i.test(msg)) return "Correo o contraseña incorrectos.";
    if (/already registered/i.test(msg)) return "Ese correo ya está registrado. Inicia sesión.";
    if (/at least 6 characters/i.test(msg)) return "La contraseña debe tener al menos 6 caracteres.";
    if (/valid email/i.test(msg)) return "Ingresa un correo válido.";
    if (/rate limit/i.test(msg)) return "Demasiados intentos. Espera un momento.";
    return msg;
  }

  async function enviarLogin() {
    const email = $("#loginEmail").value.trim();
    const pass = $("#loginPass").value;
    if (!email || !pass) { mostrarErrorLogin("Ingresa correo y contraseña."); return; }
    $("#btnLogin").disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email, password: pass });
      if (error) { mostrarErrorLogin(traducirErrorAuth(error.message)); return; }
      $("#loginError").classList.add("hidden");
    } finally {
      $("#btnLogin").disabled = false;
    }
  }

  async function salir() {
    const { error } = await sb.auth.signOut();
    if (error) toast("No se pudo cerrar la sesión: " + error.message, "error");
  }

  function actualizarNombreVisible() {
    const nombre = (perfil.nombre || usuario.email || "").trim();
    $("#userNombre").textContent = nombre;
    $("#userInicial").textContent = (Array.from(nombre)[0] || "?").toLocaleUpperCase();
  }

  function cerrarMenuPerfil() {
    $("#menuPerfil").classList.add("hidden");
    $("#btnPerfil").setAttribute("aria-expanded", "false");
  }

  function alternarMenuPerfil() {
    if (!usuario || !perfil) return;
    if (!$("#menuPerfil").classList.contains("hidden")) {
      cerrarMenuPerfil();
      return;
    }
    cerrarMenu();
    $("#userRol").textContent = roles.find(r => r.id === perfil.rol)?.nombre || perfil.rol;
    $("#menuPerfil").classList.remove("hidden");
    $("#btnPerfil").setAttribute("aria-expanded", "true");
  }

  function mensajePerfil(mensaje, error = false) {
    const el = $("#perfilMensaje");
    el.textContent = mensaje;
    el.className = "perfil-mensaje" + (error ? " error" : "");
  }

  function abrirPerfil() {
    if (!usuario || !perfil || $("#dialogPerfil").open) return;
    cerrarMenu();
    cerrarMenuPerfil();
    versionPerfil++;
    $("#perfilNombre").value = perfil.nombre || "";
    $("#perfilCorreo").textContent = usuario.email || "";
    $("#perfilMensaje").className = "perfil-mensaje hidden";
    $("#formClavePerfil").reset();
    $("#dialogPerfil").showModal();
  }

  async function guardarNombrePropio(evento) {
    evento.preventDefault();
    if (!usuario || !perfil) return;
    const nombre = $("#perfilNombre").value.trim();
    if (!nombre || Array.from(nombre).length > 100) {
      mensajePerfil("El nombre debe tener entre 1 y 100 caracteres.", true);
      return;
    }
    const solicitante = usuario.id;
    const version = versionPerfil;
    const boton = $("#guardarNombrePerfil");
    boton.disabled = true;
    try {
      const { data, error } = await sb.rpc("actualizar_nombre_propio", { nuevo_nombre: nombre });
      if (error) throw error;
      if (typeof data !== "string" || !data.trim()) throw new Error("Respuesta de perfil inválida.");
      if (usuario?.id !== solicitante || !perfil) return;
      perfil.nombre = data;
      actualizarNombreVisible();
      if (version === versionPerfil && $("#dialogPerfil").open) {
        $("#perfilNombre").value = data;
        mensajePerfil("Nombre actualizado.");
      } else {
        toast("Nombre actualizado.");
      }
    } catch (error) {
      if (usuario?.id !== solicitante) return;
      const texto = "No se pudo actualizar el nombre: " + (error.message || String(error));
      if (version === versionPerfil && $("#dialogPerfil").open) mensajePerfil(texto, true);
      else toast(texto, "error");
    } finally {
      boton.disabled = false;
    }
  }

  async function guardarClavePropia(evento) {
    evento.preventDefault();
    if (!usuario || !perfil) return;
    const actual = $("#perfilClaveActual").value;
    const nueva = $("#perfilClaveNueva").value;
    if (!actual || nueva.length < 6) {
      mensajePerfil("Ingresa la contraseña actual y una nueva de al menos 6 caracteres.", true);
      return;
    }
    if (nueva !== $("#perfilClaveConfirmar").value) {
      mensajePerfil("Las contraseñas nuevas no coinciden.", true);
      return;
    }
    const solicitante = usuario.id;
    const email = usuario.email;
    const version = versionPerfil;
    if (!email) { mensajePerfil("La cuenta no tiene un correo para verificar la contraseña.", true); return; }
    const boton = $("#guardarClavePerfil");
    boton.disabled = true;
    let verificador;
    let autenticado = false;
    let resultado = "";
    let esError = false;
    try {
      verificador = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
          storageKey: "amb-verificacion-" + crypto.randomUUID() }
      });
      const { data, error } = await verificador.auth.signInWithPassword({ email, password: actual });
      if (error) throw error;
      autenticado = true;
      if (data.user?.id !== solicitante) throw new Error("No se pudo verificar la identidad de la cuenta.");
      if (usuario?.id !== solicitante || version !== versionPerfil || !$("#dialogPerfil").open) return;
      const { error: errorCambio } = await sb.auth.updateUser({ password: nueva });
      if (errorCambio) throw errorCambio;
      resultado = "Contraseña actualizada.";
      if (usuario?.id === solicitante && version === versionPerfil) $("#formClavePerfil").reset();
    } catch (error) {
      resultado = "No se pudo cambiar la contraseña: " + traducirErrorAuth(error.message || String(error));
      esError = true;
    } finally {
      if (autenticado) {
        try {
          const { error } = await verificador.auth.signOut({ scope: "local" });
          if (error) throw error;
        } catch (error) {
          resultado += " No se pudo cerrar la sesión de verificación: " + (error.message || String(error));
          esError = true;
        }
      }
      boton.disabled = false;
      if (resultado && usuario?.id === solicitante) {
        if (version === versionPerfil && $("#dialogPerfil").open) mensajePerfil(resultado.trim(), esError);
        else toast(resultado.trim(), esError ? "error" : "");
      }
    }
  }

  // ---------- Configuración de la empresa ----------
  async function cargarDetallesEmpresa(solicitante) {
    try {
      const { data, error } = await sb.from("configuracion").select("datos").eq("id", "empresa_detalles").maybeSingle();
      if (error) throw error;
      if (data && (!data.datos || typeof data.datos !== "object" || Array.isArray(data.datos)))
        throw new Error("Los datos guardados no son válidos.");
      if (usuario?.id === solicitante) detallesEmpresa = data ? data.datos : {};
    } catch (error) {
      if (usuario?.id === solicitante) {
        detallesEmpresa = null;
        toast("No se pudieron cargar los datos de empresa: " + (error.message || String(error)), "error");
      }
    }
  }

  async function cargarConfig() {
    try {
      const { data } = await sb.from("configuracion").select("datos").eq("id", "empresa").maybeSingle();
      if (data && data.datos) config = { ...config, ...data.datos };
    } catch (e) { /* tabla aún no creada */ }
    aplicarConfig();
  }

  function aplicarConfig() {
    document.title = config.nombre;
    $("#brandTitle").textContent = config.nombre;
    $("#textoPie").textContent = config.pie || `© ${new Date().getFullYear()} ${config.nombre}. Todos los derechos reservados.`;
    $("#loginNombre").textContent = config.nombre;
    const hayLogo = !!config.logo;
    $("#brandLogo").classList.toggle("hidden", !hayLogo);
    $("#brandBadge").classList.toggle("hidden", hayLogo);
    $("#loginLogo").classList.toggle("hidden", !hayLogo);
    if (hayLogo) {
      $("#brandLogo").src = config.logo;
      $("#loginLogo").src = config.logo;
    }
    $("#favicon").href = config.logo || "favicon.svg";
  }

  function abrirAdmin() {
    $("#panelEmpresa").classList.toggle("hidden", !puede("empresa_editar"));
    $("#panelUsuarios").classList.toggle("hidden", !puedeCrearUsuarios());
    $("#tablaUsuariosWrap").classList.toggle("hidden", !esAdmin());
    $("#panelRoles").classList.toggle("hidden", !esAdmin());
    $("#cfgNombre").value = config.nombre;
    $("#cfgPie").value = config.pie || "";
    ["nit", "representante", "telefono", "correo", "direccion"].forEach(clave => {
      const id = "cfg" + clave[0].toUpperCase() + clave.slice(1);
      $("#" + id).value = detallesEmpresa?.[clave] || "";
    });
    const hayLogo = !!config.logo;
    $("#cfgLogoPreview").classList.toggle("hidden", !hayLogo);
    $("#btnCfgLogoQuitar").classList.toggle("hidden", !hayLogo);
    if (hayLogo) $("#cfgLogoPreview").src = config.logo;
    if (esAdmin()) {
      renderRoles();
      cargarUsuarios();
    } else if (puedeCrearUsuarios()) {
      $("#nuRol").innerHTML = '<option value="profesional">Profesional</option>';
      $("#nuRol").value = "profesional";
    }
  }

  async function guardarConfig() {
    if (!exigir(puede("empresa_editar"))) return;
    if (detallesEmpresa === null) { toast("No se pudieron cargar los datos de empresa. Recarga antes de guardar.", "error"); return; }
    if (!$("#cfgCorreo").reportValidity()) return;
    const publico = { ...config, nombre: $("#cfgNombre").value.trim() || "AMB · Historia Clínica", pie: $("#cfgPie").value.trim() };
    const detalles = { ...detallesEmpresa };
    ["nit", "representante", "telefono", "correo", "direccion"].forEach(clave => {
      const id = "cfg" + clave[0].toUpperCase() + clave.slice(1);
      detalles[clave] = $("#" + id).value.trim();
    });
    const solicitante = usuario.id;
    const boton = $("#btnGuardarConfig");
    boton.disabled = true;
    try {
      const { error } = await sb.rpc("guardar_configuracion_empresa", { config_publica: publico, detalles });
      if (error) throw error;
      if (usuario?.id !== solicitante) return;
      config = publico;
      detallesEmpresa = detalles;
      aplicarConfig();
      Informes.actualizarEmpresa(config.nombre, detallesEmpresa);
      toast("✔ Configuración guardada", "ok");
    } catch (error) {
      if (usuario?.id === solicitante) toast("Error al guardar: " + (error.message || String(error)), "error");
    } finally { boton.disabled = false; }
  }

  // ---------- Usuarios y roles ----------
  async function crearUsuario() {
    if (!exigir(puedeCrearUsuarios())) return;
    const nombre = $("#nuNombre").value.trim();
    const email = $("#nuEmail").value.trim();
    const pass = $("#nuPass").value;
    const rol = $("#nuRol").value;
    if (!esAdmin() && rol !== "profesional") { toast("Solo puedes crear usuarios con rol Profesional.", "error"); return; }
    if (!nombre || !email || !pass) { toast("Completa nombre, correo y contraseña", "error"); return; }
    if (pass.length < 6) { toast("La contraseña debe tener al menos 6 caracteres", "error"); return; }
    $("#btnCrearUsuario").disabled = true;
    try {
      await gestionarUsuario({ action: "create", nombre, email, password: pass, rol });
      toast(`✔ Usuario ${email} creado con rol ${rol}`, "ok");
      $("#nuNombre").value = ""; $("#nuEmail").value = ""; $("#nuPass").value = "";
      if (esAdmin()) cargarUsuarios();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      $("#btnCrearUsuario").disabled = false;
    }
  }

  async function cargarUsuarios() {
    if (!exigir(esAdmin())) return;
    const { data, error } = await sb.from("perfiles").select("*").order("creado_en");
    const tbody = $("#tablaUsuarios tbody");
    if (error) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted">No se pudieron cargar los usuarios: ${esc(error.message)}</td></tr>`;
      return;
    }
    tbody.innerHTML = (data || []).map(u => `
      <tr>
        <td><strong>${esc(u.nombre || "—")}</strong>${u.id === usuario.id ? ' <span class="muted">(tú)</span>' : ""}</td>
        <td>${esc(u.email || "—")}</td>
        <td>
          <select class="sel-rol" onchange="App.cambiarRol('${u.id}', this.value)" ${u.id === usuario.id ? "disabled title=\"No puedes cambiar tu propio rol\"" : ""}>
            ${roles.map(r => `<option value="${esc(r.id)}" ${r.id === u.rol ? "selected" : ""}>${esc(r.nombre)}</option>`).join("")}
          </select>
        </td>
        <td>${fecha(u.creado_en)}</td>
        <td><button class="btn small danger" onclick="App.eliminarUsuario('${u.id}')" ${u.id === usuario.id ? "disabled" : ""}>Eliminar usuario</button></td>
      </tr>`).join("");
  }

  async function cambiarRol(id, rol) {
    if (!exigir(esAdmin() && id !== usuario.id)) return;
    const { error } = await sb.from("perfiles").update({ rol }).eq("id", id).select("id").single();
    if (error) {
      toast("Error al cambiar el rol: " + error.message, "error");
      cargarUsuarios();
      return;
    }
    toast("✔ Rol actualizado", "ok");
  }

  async function gestionarUsuario(body) {
    const { data, error } = await sb.functions.invoke("manage-users", { body });
    if (error) {
      let mensaje = error.message;
      if (error.context instanceof Response) {
        const respuesta = await error.context.text();
        try { mensaje = JSON.parse(respuesta).error || mensaje; }
        catch { mensaje = respuesta || mensaje; }
      }
      throw new Error("No se pudo gestionar el usuario: " + mensaje + ". Verifica la función manage-users en Supabase.");
    }
    if (!data?.success) throw new Error(data?.error || "Supabase no confirmó la operación.");
  }

  async function eliminarUsuario(id) {
    if (!exigir(esAdmin() && id !== usuario.id)) return;
    if (!confirm("¿Eliminar definitivamente esta cuenta? Sus historias se conservarán.")) return;
    try {
      await gestionarUsuario({ action: "delete", id });
      toast("Usuario eliminado", "ok");
      await cargarUsuarios();
    } catch (error) { toast(error.message, "error"); }
  }

  function renderRoles() {
    const seleccionado = $("#nuRol").value || "profesional";
    $("#nuRol").innerHTML = roles.filter(r => r.id !== "pendiente")
      .map(r => `<option value="${esc(r.id)}">${esc(r.nombre)}</option>`).join("");
    $("#nuRol").value = roles.some(r => r.id === seleccionado) ? seleccionado : "profesional";
    $("#tablaRoles tbody").innerHTML = roles.map(r => `<tr>
      <td>${esc(r.nombre)}</td>
      <td>${r.id === "admin" ? "Todos (exclusivo administrador)" :
        Object.keys(permisosDisponibles).filter(p => r.permisos[p]).map(p => permisosDisponibles[p]).join(", ") || "Sin acceso"}</td>
      <td>${!["admin","pendiente"].includes(r.id) ? `<button class="btn small" onclick="App.editarRol('${r.id}')">Editar</button>` : ""}
      ${!["admin","profesional","pendiente"].includes(r.id) ? `<button class="btn small danger" onclick="App.eliminarRol('${r.id}')">Eliminar</button>` : ""}</td>
    </tr>`).join("");
  }

  function editarRol(id) {
    if (!exigir(esAdmin())) return;
    const r = roles.find(r => r.id === id);
    rolEditando = id;
    $("#rolNombre").value = r.nombre;
    ["Crear","Pdf","Formatos","Empresa","InformesVer","InformesEditar"].forEach((s, i) => {
      $("#rol" + s).checked = r.permisos[Object.keys(permisosDisponibles)[i]] === true;
    });
  }

  async function guardarRol(e) {
    e.preventDefault();
    if (!exigir(esAdmin())) return;
    if ($("#rolCrear").checked && !$("#rolPdf").checked) {
      toast("Un rol que crea historias también debe poder visualizar su PDF.", "error");
      return;
    }
    if ($("#rolInformesEditar").checked && !$("#rolInformesVer").checked) {
      toast("Un rol que edita diseños de informes debe poder consultar informes.", "error");
      return;
    }
    const registro = { id: rolEditando || "rol_" + crypto.randomUUID().replace(/-/g, ""),
      nombre: $("#rolNombre").value.trim(), permisos: {
        historias_crear: $("#rolCrear").checked, historias_pdf: $("#rolPdf").checked,
        formatos_editar: $("#rolFormatos").checked, empresa_editar: $("#rolEmpresa").checked,
        informes_ver: $("#rolInformesVer").checked, informes_editar: $("#rolInformesEditar").checked
      } };
    const consulta = rolEditando ? sb.from("roles").update(registro).eq("id", rolEditando) :
      sb.from("roles").insert(registro);
    const { data, error } = await consulta.select().single();
    if (error) { toast("No se pudo guardar el rol: " + error.message, "error"); return; }
    roles = roles.filter(r => r.id !== data.id).concat(data);
    nuevoRol();
    renderRoles();
    cargarUsuarios();
    toast("Rol guardado", "ok");
  }

  function nuevoRol() {
    rolEditando = null;
    $("#formRol").reset();
  }

  async function eliminarRol(id) {
    if (!exigir(esAdmin())) return;
    if (!confirm("¿Eliminar este rol? No se puede eliminar si tiene usuarios asignados.")) return;
    const { error } = await sb.from("roles").delete().eq("id", id).select("id").single();
    if (error) { toast("No se pudo eliminar el rol: " + error.message, "error"); return; }
    roles = roles.filter(r => r.id !== id);
    nuevoRol();
    renderRoles();
    toast("Rol eliminado", "ok");
  }

  // ---------- Gestión de formatos (varios diseños guardados) ----------
  const getFormato = id => formatos.find(f => f.id === id) || formatos[0];
  const formatosEditor = () => modoInforme ? Informes.formatos() : formatos;
  const getFormatoEditor = () => formatosEditor().find(f => f.id === formatoEditorId) || formatosEditor()[0];
  const tablaEditor = () => modoInforme ? "informes_formatos" : "formatos";
  const seccionEditor = () => getFormatoEditor()?.secciones?.find(s => s.id === parteEditorInforme);
  const esPortadaEditor = () => parteEditorInforme === "portada" || seccionEditor()?.tipo === "portada";
  const esPersonalEditor = () => seccionEditor()?.tipo === "personal";
  const defaultEditor = () => modoInforme ? (esPersonalEditor() ? [] : esPortadaEditor() ? Portada.predeterminada() : Informes.predeterminado()) : LAYOUT_DEFAULT;
  const fuentesEditor = () => ({
    ...(modoInforme && esPersonalEditor() ? {} : modoInforme && esPortadaEditor() ? Portada.origenes : modoInforme ? {
      ...Object.fromEntries(formatos.flatMap(f => f.campos.filter(c => !["title","image","label","firma","foto"].includes(c.type))
        .map(c => [c.id, c.label]))), ...Informes.origenes
    } : {}),
    ...Empresa.origenes
  });

  // Convierte formatos antiguos (arreglo plano) al nuevo esquema {nombre, campos}
  function normalizar(id, layout) {
    if (Array.isArray(layout)) return { id, nombre: "Formato principal", campos: layout };
    return { id, nombre: layout.nombre || "Sin nombre", campos: layout.campos || [] };
  }

  function formatoNuevo(nombre, campos) {
    return {
      id: "fmt_" + Date.now().toString(36),
      nombre,
      campos: JSON.parse(JSON.stringify(campos || LAYOUT_DEFAULT))
    };
  }

  async function cargarFormatos() {
    let lista = [];
    try {
      const { data, error } = await sb.from("formatos").select("id, layout");
      if (error) throw error;
      setConexion("ok", "Supabase conectado");
      lista = (data || []).map(r => normalizar(r.id, r.layout));
    } catch (e) {
      console.warn("Supabase no disponible:", e.message);
      if (/could not find the table|schema cache/i.test(e.message || "")) {
        setConexion("error", "Faltan tablas — ejecuta sql/schema.sql en Supabase");
      } else {
        setConexion("error", "Sin conexión — modo local");
      }
    }
    if (!lista.length) {
      const local = localStorage.getItem("amb_formatos");
      lista = local ? JSON.parse(local) : [];
    }
    if (!lista.length) {
      lista = [{ id: FORMATO_DEFAULT_ID, nombre: "Formato principal", campos: JSON.parse(JSON.stringify(LAYOUT_DEFAULT)) }];
    }
    formatos = lista;
    formatoEditorId = formatoFormId = formatos[0].id;
    syncSelectores();
  }

  function syncSelectores() {
    const opciones = formatosEditor().map(f =>
      `<option value="${f.id}">${esc(f.nombre)}</option>`).join("");
    const selE = $("#selFormato"), selF = $("#selFormatoForm");
    selE.innerHTML = opciones;
    selF.innerHTML = formatos.map(f => `<option value="${f.id}">${esc(f.nombre)}</option>`).join("");
    selE.value = formatoEditorId; selF.value = formatoFormId;
    $("#inpNombreFormato").value = getFormatoEditor()?.nombre || "";
  }

  function abrirEditor() {
    const f = getFormatoEditor();
    if (!f) { toast("No hay un diseño disponible para editar.", "error"); return; }
    formatoEditorId = f.id;
    syncSelectores();
    $("#tituloEditor").textContent = modoInforme ? "Editor de diseño de informes" : "Editor de formato";
    $("#parteInformeWrap").classList.toggle("hidden", !modoInforme);
    $("#accionesSeccion").classList.toggle("hidden", !modoInforme);
    $("#avisoPersonalEditor").classList.toggle("hidden", !modoInforme || (!esPersonalEditor() && !esPortadaEditor()));
    $("#parteInforme").innerHTML = '<option value="campos">Atención</option><option value="portada">Portada</option>' +
      (f.secciones || []).map(s => `<option value="${esc(s.id)}">${esc(s.nombre)} (${s.tipo === "personal" ? "personal editable" : s.tipo === "portada" ? "informe" : "atención clínica"})</option>`).join("");
    $("#parteInforme").value = parteEditorInforme;
    const campos = modoInforme && seccionEditor() ? seccionEditor().campos :
      modoInforme && parteEditorInforme === "portada" ? (f.portada || Portada.predeterminada()) : f.campos;
    Editor.cargar(campos, fuentesEditor());
  }

  // Vuelca los cambios del editor al formato en memoria antes de cambiar o guardar
  function commitEditor() {
    const f = getFormatoEditor();
    if (!f) return;
    if ($("#view-editor").classList.contains("active")) {
      if (modoInforme && seccionEditor()) seccionEditor().campos = Editor.obtenerLayout();
      else if (modoInforme && parteEditorInforme === "portada") f.portada = Editor.obtenerLayout();
      else f.campos = Editor.obtenerLayout();
    }
    f.nombre = $("#inpNombreFormato").value.trim() || f.nombre;
  }

  function cambiarFormatoEditor(id) {
    commitEditor();
    formatoEditorId = id;
    if (modoInforme && !["campos", "portada"].includes(parteEditorInforme) && !seccionEditor()) parteEditorInforme = "campos";
    abrirEditor();
  }

  function nuevoFormato(duplicar) {
    if (!exigir(puede(permisoEditor()))) return;
    commitEditor();
    const base = duplicar ? getFormatoEditor() : null;
    const nombre = duplicar ? base.nombre + " (copia)" : (modoInforme ? "Nuevo informe " : "Nuevo formato ") + (formatosEditor().length + 1);
    const f = formatoNuevo(nombre, base ? base.campos : (modoInforme ? Informes.predeterminado() : defaultEditor()));
    if (modoInforme) f.portada = base?.portada ? JSON.parse(JSON.stringify(base.portada)) : Portada.predeterminada();
    if (modoInforme) f.secciones = base?.secciones ? JSON.parse(JSON.stringify(base.secciones)) : [];
    formatosEditor().push(f);
    formatoEditorId = f.id;
    if (modoInforme) parteEditorInforme = "campos";
    abrirEditor();
    toast("Formato creado: edítalo y presiona «Guardar formato»", "");
  }

  async function eliminarFormato() {
    if (!exigir(puede(permisoEditor()))) return;
    const informe = modoInforme;
    const f = getFormatoEditor();
    if (!confirm(`¿Eliminar el formato "${f.nombre}"?`)) return;
    if (informe && !online) { toast("Sin conexión: no se puede eliminar el diseño de informe.", "error"); return; }
    if (online) {
      const { error } = await sb.from(tablaEditor()).delete().eq("id", f.id);
      if (error) { toast("Error: " + error.message, "error"); return; }
    }
    if (informe) {
      let lista = Informes.formatos().filter(x => x.id !== f.id);
      if (!lista.length) lista = [{ id: "informe_principal", nombre: "Informe de atención", campos: Informes.predeterminado() }];
      Informes.setFormatos(lista);
      if (modoInforme) { formatoEditorId = lista[0].id; abrirEditor(); }
      Informes.render();
      toast("Diseño de informe eliminado", "ok");
      return;
    }
    formatos = formatos.filter(x => x.id !== f.id);
    if (!formatos.length) {
      formatos = [{ id: FORMATO_DEFAULT_ID, nombre: "Formato principal", campos: JSON.parse(JSON.stringify(LAYOUT_DEFAULT)) }];
    }
    if (formatoFormId === f.id) formatoFormId = formatos[0].id;
    if (!modoInforme) formatoEditorId = formatos[0].id;
    localStorage.setItem("amb_formatos", JSON.stringify(formatos));
    if (!modoInforme) abrirEditor();
    toast("Formato eliminado", "ok");
  }

  async function guardarFormato() {
    if (!exigir(puede(permisoEditor()))) return;
    const informe = modoInforme;
    commitEditor();
    const f = getFormatoEditor();
    syncSelectores();
    if (!modoInforme) localStorage.setItem("amb_formatos", JSON.stringify(formatos));
    if (!online) {
      if (modoInforme) { toast("Sin conexión: no se puede guardar el diseño de informe.", "error"); return; }
      toast("Formato guardado localmente (sin conexión a Supabase)", "ok");
      return;
    }
    const { error } = await sb.from(tablaEditor()).upsert({
      id: f.id,
      layout: { nombre: f.nombre, campos: f.campos, ...(informe ? { portada: f.portada || Portada.predeterminada(), secciones: f.secciones || [] } : {}) },
      actualizado_en: new Date().toISOString()
    });
    if (error) {
      toast("Error al guardar en Supabase: " + error.message, "error");
    } else {
      if (informe) {
        Informes.setFormatos(Informes.formatos());
        $("#selInforme").value = f.id;
        Informes.render();
      }
      toast(`✔ Formato "${f.nombre}" guardado en Supabase`, "ok");
    }
  }

  function restablecerFormato() {
    if (!exigir(puede(permisoEditor()))) return;
    if (!confirm("¿Restablecer este formato al diseño original? Se perderán los cambios de diseño no guardados.")) return;
    Editor.cargar(defaultEditor(), fuentesEditor());
    toast("Formato restablecido (recuerda guardar)", "");
  }

  function nuevaSeccion(duplicar, paraPersonal = false) {
    if (!exigir(puede("informes_editar"))) return;
    commitEditor();
    const f = getFormatoEditor();
    const original = seccionEditor();
    const tipo = paraPersonal ? "personal" : duplicar ? (seccionEditor()?.tipo || (esPortadaEditor() ? "portada" : "atencion")) : $("#tipoSeccion").value;
    const nombre = prompt("Nombre de la sección:", duplicar ? (original?.nombre || (esPortadaEditor() ? "Portada" : "Atención")) + (paraPersonal ? " (personal)" : " (copia)") : "Nueva sección");
    if (nombre === null) return;
    if (!nombre.trim()) { toast("Escribe un nombre para la sección.", "error"); return; }
    const campos = duplicar ? Editor.obtenerLayout() : [];
    const ids = new Map(campos.map(c => [c.id, "campo_" + crypto.randomUUID()]));
    campos.forEach(c => {
      c.id = ids.get(c.id);
      if (c.visible_si && ids.has(c.visible_si)) c.visible_si = ids.get(c.visible_si);
      if (paraPersonal && !Empresa.esOrigen(c.origen)) delete c.origen;
    });
    const seccion = { id: "seccion_" + crypto.randomUUID(), nombre: nombre.trim(), tipo, campos };
    if (!f.secciones) f.secciones = [];
    f.secciones.push(seccion);
    parteEditorInforme = seccion.id;
    abrirEditor();
  }

  function renombrarSeccion() {
    if (!exigir(puede("informes_editar"))) return;
    const s = seccionEditor();
    if (!s) { toast("Selecciona una sección adicional para renombrarla.", "error"); return; }
    const nombre = prompt("Nombre de la sección:", s.nombre);
    if (nombre === null) return;
    if (!nombre.trim()) { toast("Escribe un nombre para la sección.", "error"); return; }
    commitEditor(); s.nombre = nombre.trim(); abrirEditor();
  }

  function eliminarSeccion() {
    if (!exigir(puede("informes_editar"))) return;
    const s = seccionEditor();
    if (!s) { toast("Selecciona una sección adicional para eliminarla.", "error"); return; }
    if (!confirm(`¿Eliminar la sección "${s.nombre}" del diseño?`)) return;
    const f = getFormatoEditor();
    f.secciones = f.secciones.filter(item => item.id !== s.id);
    parteEditorInforme = "campos";
    abrirEditor();
  }

  // ---------- Renderizar formulario según el formato ----------
  function renderFormulario(datos = {}) {
    const sheet = $("#hojaFormulario");
    const campos = getFormato(formatoFormId)?.campos || [];
    sheet.innerHTML = "";
    const divs = {};
    const valoresEmpresa = Empresa.valores(config.nombre, detallesEmpresa);
    let maxY = 0;
    campos.forEach(campo => {
      const div = document.createElement("div");
      div.className = "campo tipo-" + (Empresa.esOrigen(campo.origen) ? "text" : campo.type);
      div.dataset.campoLayout = campo.id;
      Object.assign(div.style, {
        left: campo.x + "px", top: campo.y + "px",
        width: campo.w + "px", height: campo.h + "px"
      });
      if (Empresa.esOrigen(campo.origen)) {
        const label = document.createElement("label");
        label.textContent = campo.label;
        div.append(label, Empresa.contenido(valoresEmpresa[campo.origen]));
      } else {
        div.innerHTML = Editor.contenidoCampo(campo, false);
      }
      sheet.appendChild(div);
      divs[campo.id] = div;
      maxY = Math.max(maxY, campo.y + campo.h);

      const input = div.querySelector("[data-campo]");
      if (input) {
        if (input.tagName === "CANVAS") initFirma(div, input, campo, datos[campo.id]);
        else if (input.classList.contains("fotos-box")) initFotos(input, datos[campo.id], campo, () => Editor.ajustarTexto(sheet, campos));
        else if (input.type === "checkbox") input.checked = !!datos[campo.id];
        else input.value = datos[campo.id] ?? "";
      }
    });
    sheet.style.minHeight = Math.max(1056, maxY + 60) + "px";
    Editor.ajustarTexto(sheet, campos);

    // Campos condicionales: se muestran solo si su casilla asociada está marcada
    function actualizarCondicionales() {
      campos.forEach(c => {
        if (!c.visible_si || !divs[c.id]) return;
        const chk = sheet.querySelector(`[data-campo="${c.visible_si}"]`);
        divs[c.id].style.display = chk && chk.checked ? "" : "none";
      });
    }
    sheet.onchange = e => {
      if (e.target.type === "checkbox") actualizarCondicionales();
    };
    sheet.oninput = e => {
      if (e.target.tagName === "TEXTAREA") {
        Editor.ajustarTexto(sheet, campos);
        ajustarEscala();
      }
    };
    actualizarCondicionales();
    sheet.classList.toggle("solo-lectura", soloLectura());
    if (soloLectura()) sheet.querySelectorAll("input,select,textarea,button").forEach(el => { el.disabled = true; });
    $("#btnGuardarHistoria").classList.toggle("hidden", historiaId ? soloLectura() : !puede("historias_crear"));
    $("#selFormatoForm").disabled = soloLectura();
    $("#btnImprimir").classList.toggle("hidden", !puede("historias_pdf"));
    ajustarEscala();
  }

  // ---------- Firma con mouse, táctil o lápiz (Pointer Events) ----------
  function initFirma(div, canvas, campo, valor) {
    const box = canvas.parentElement;
    // Tamaño real del lienzo (si la vista está oculta usa el tamaño del campo)
    canvas.width = box.clientWidth || Math.max(60, campo.w - 2);
    canvas.height = box.clientHeight || Math.max(40, campo.h - 24);
    const ctx = canvas.getContext("2d");
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1f2a37";

    canvas._dataGuardada = valor || ""; // respaldo por si se lee antes de que cargue la imagen
    if (valor) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas._firmado = true;
      };
      img.src = valor;
    }

    let dibujando = false;
    const pos = e => {
      const r = canvas.getBoundingClientRect();
      return [
        (e.clientX - r.left) * (canvas.width / r.width),
        (e.clientY - r.top) * (canvas.height / r.height)
      ];
    };
    canvas.addEventListener("pointerdown", e => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      dibujando = true;
      const [x, y] = pos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.1, y + 0.1); // permite marcar puntos
      ctx.stroke();
      canvas._firmado = true;
    });
    canvas.addEventListener("pointermove", e => {
      if (!dibujando) return;
      const [x, y] = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
    });
    ["pointerup", "pointercancel"].forEach(ev =>
      canvas.addEventListener(ev, () => { dibujando = false; }));

    div.querySelector(".firma-limpiar").addEventListener("click", () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas._firmado = false;
      canvas._dataGuardada = "";
    });
  }

  // ---------- Fotos (subir o tomar con la cámara) para atenciones APH ----------
  function initFotos(box, valor, campo, actualizar) {
    box._fotos = Array.isArray(valor) ? valor.slice() : [];
    if (campo.fotoTamano) box.style.setProperty("--foto-tamano", Math.max(48, Math.min(768, campo.fotoTamano)) + "px");
    const grid = box.querySelector(".fotos-grid");
    const inpCamara = box.querySelector(".inp-foto-camara");
    const inpArchivo = box.querySelector(".inp-foto-archivo");

    function pintar() {
      grid.innerHTML = box._fotos.map((f, i) =>
        `<div class="foto-thumb">` +
        `<img src="${f}" alt="Foto ${i + 1}" />` +
        `<button type="button" class="foto-borrar" data-i="${i}" title="Eliminar foto">✕</button>` +
        `</div>`).join("");
      actualizar();
    }

    function agregarArchivos(files) {
      [...files].forEach(file =>
        Editor.procesarImagen(file, dataUrl => {
          if (!dataUrl) return;
          box._fotos.push(dataUrl);
          pintar();
        }));
    }

    box.querySelector(".foto-tomar").addEventListener("click", () => inpCamara.click());
    box.querySelector(".foto-subir").addEventListener("click", () => inpArchivo.click());
    [inpCamara, inpArchivo].forEach(inp =>
      inp.addEventListener("change", () => {
        agregarArchivos(inp.files);
        inp.value = "";
      }));

    grid.addEventListener("click", e => {
      const btn = e.target.closest(".foto-borrar");
      if (btn) {
        if (!confirm("¿Eliminar esta foto?")) return;
        box._fotos.splice(parseInt(btn.dataset.i, 10), 1);
        pintar();
        return;
      }
      const img = e.target.closest("img");
      if (img) verFoto(img.src);
    });

    pintar();
  }

  // Visor de foto a pantalla completa (clic para cerrar)
  function verFoto(src) {
    const o = document.createElement("div");
    o.className = "lightbox";
    o.innerHTML = `<img src="${src}" alt="Foto ampliada" />`;
    o.addEventListener("click", () => o.remove());
    document.body.appendChild(o);
  }

  function leerFormulario() {
    const datos = {};
    document.querySelectorAll("#hojaFormulario [data-campo]").forEach(input => {
      if (input.tagName === "CANVAS") {
        datos[input.dataset.campo] = input._firmado
          ? input.toDataURL("image/png")
          : (input._dataGuardada || "");
      } else if (input.classList.contains("fotos-box")) {
        datos[input.dataset.campo] = input._fotos || [];
      } else if (input.type === "checkbox") {
        datos[input.dataset.campo] = input.checked;
      } else {
        datos[input.dataset.campo] = input.value;
      }
    });
    return datos;
  }

  // ---------- CRUD de historias ----------
  async function cargarHistorias() {
    const filtro = $("#buscador").value.trim();
    const version = ++versionBusquedaHistorias;
    historias = [];
    renderLista(true);
    if ((!filtro && !esAdmin()) || !puede("historias_pdf")) return;
    if (/[%_*\\(),"]/.test(filtro)) {
      $("#estadoHistorias").textContent = "La búsqueda no puede contener %, _, *, \\, paréntesis, comas ni comillas.";
      return;
    }
    if (!online) {
      $("#estadoHistorias").textContent = "Sin conexión: no se pueden consultar historias.";
      return;
    }
    $("#estadoHistorias").textContent = "Consultando historias…";
    const resultados = [];
    for (let inicio = 0; ; inicio += 100) {
      let consulta = sb.from("historias_clinicas")
        .select("id, paciente_nombre, paciente_documento, creado_en, actualizado_en");
      if (filtro) consulta = consulta.or(`paciente_documento.ilike.%${filtro}%,paciente_nombre.ilike.%${filtro}%`);
      const { data, error } = await consulta.order("actualizado_en", { ascending: false })
        .order("id").range(inicio, inicio + 99);
      if (version !== versionBusquedaHistorias) return;
      if (error) {
        $("#estadoHistorias").textContent = "No se pudieron consultar las historias.";
        toast("Error cargando historias: " + error.message, "error");
        return;
      }
      resultados.push(...data);
      if (data.length < 100) break;
    }
    historias = resultados;
    renderLista();
  }

  function renderLista(consultando = false) {
    const filtro = $("#buscador").value.trim();
    const filtradas = filtro || esAdmin() ? historias : [];

    const tbody = $("#tablaHistorias tbody");
    tbody.innerHTML = filtradas.map(h => `
      <tr>
        <td><strong>${esc(h.paciente_nombre || "(sin nombre)")}</strong></td>
        <td>${esc(h.paciente_documento || "—")}</td>
        <td>${fecha(h.creado_en)}</td>
        <td>${fecha(h.actualizado_en)}</td>
        <td class="t-right">
          <button class="btn small" onclick="App.abrirHistoria('${h.id}')">${esAdmin() ? "Editar" : "Abrir"}</button>
          ${esAdmin() ? `<button class="btn small" onclick="App.permisoHistoria('${h.id}', false)">Autorizar edición</button>
          <button class="btn small" onclick="App.permisoHistoria('${h.id}', true)">Revocar edición</button>` : ""}
          ${esAdmin() ? `<button class="btn small danger" onclick="App.eliminarHistoria('${h.id}')">Eliminar</button>` : ""}
        </td>
      </tr>`).join("");
    $("#listaVacia").classList.toggle("hidden", consultando || (!filtro && !esAdmin()) || filtradas.length > 0);
    $("#estadoHistorias").textContent = filtro || esAdmin() ? "" : "Escribe un nombre o documento para consultar historias.";
  }

  const fecha = iso => iso ? new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "—";

  function nuevaHistoria() {
    if (!exigir(puede("historias_crear"))) return;
    historiaId = null;
    edicionTemporal = false;
    $("#formTitulo").textContent = "Nueva historia clínica";
    mostrarVista("formulario");
    renderFormulario({});
  }

  async function abrirHistoria(id) {
    if (!exigir(puede("historias_pdf"))) return;
    const solicitante = usuario.id;
    let habilitada = false;
    if (!esAdmin()) {
      const permiso = await sb.rpc("puede_editar_historia", { historia: id });
      if (usuario?.id !== solicitante) return;
      if (permiso.error) { toast("No se pudo verificar el permiso de edición: " + permiso.error.message, "error"); return; }
      habilitada = permiso.data === true;
    }
    const { data, error } = await sb.from("historias_clinicas")
      .select("*").eq("id", id).single();
    if (usuario?.id !== solicitante) return;
    if (error) { toast("Error: " + error.message, "error"); return; }
    historiaId = id;
    edicionTemporal = habilitada;
    $("#formTitulo").textContent = "Historia de " + (data.paciente_nombre || "(sin nombre)");
    // Usa el formato con el que se creó la historia, si aún existe
    const fmt = (data.datos || {})._formato;
    if (fmt && formatos.some(f => f.id === fmt)) formatoFormId = fmt;
    syncSelectores();
    mostrarVista("formulario");
    renderFormulario(data.datos || {});
    if (!esAdmin() && !edicionTemporal) {
      await verPdf();
      mostrarVista("lista");
    }
  }

  async function guardarHistoria() {
    if (!exigir(historiaId ? !soloLectura() : puede("historias_crear"))) return;
    if ($("#btnGuardarHistoria").disabled) return;
    const datos = leerFormulario();
    datos._formato = formatoFormId; // recuerda el formato usado
    if (!datos.nombre && !datos.documento) {
      toast("Ingresa al menos el nombre o el documento del paciente", "error");
      return;
    }
    if (!online) {
      toast("Sin conexión a Supabase: no se puede guardar la historia", "error");
      return;
    }
    const registro = {
      datos,
      paciente_nombre: datos.nombre || "",
      paciente_documento: datos.documento || "",
      actualizado_en: new Date().toISOString()
    };
    $("#btnGuardarHistoria").disabled = true;
    try {
      let resp;
      if (historiaId) {
        resp = await sb.from("historias_clinicas").update(registro).eq("id", historiaId).select("id").single();
      } else {
        resp = await sb.from("historias_clinicas").insert(registro).select("id").single();
      }
      if (resp.error) {
        toast("Error al guardar: " + resp.error.message, "error");
      } else {
        historiaId = resp.data.id;
        $("#formTitulo").textContent = "Historia de " + (registro.paciente_nombre || "(sin nombre)");
        toast("✔ Historia guardada correctamente", "ok");
        if (!esAdmin()) mostrarVista("lista");
      }
    } finally { $("#btnGuardarHistoria").disabled = false; }
  }

  async function permisoHistoria(id, revocar) {
    if (!exigir(esAdmin())) return;
    if (guardandoPermisos) return;
    const version = ++versionPermisos;
    const solicitante = usuario.id;
    historiaPermiso = id;
    revocarPermisos = revocar;
    $("#tituloPermisos").textContent = revocar ? "Revocar edición de esta historia" : "Autorizar edición de esta historia";
    $("#detallePermisos").textContent = "Selecciona uno o varios usuarios.";
    $("#horasPermisosWrap").classList.toggle("hidden", revocar);
    $("#usuariosPermisos").replaceChildren();
    $("#estadoPermisos").textContent = "Cargando usuarios…";
    $("#aplicarPermisos").disabled = true;
    if (!$("#dialogPermisos").open) $("#dialogPermisos").showModal();
    async function consultarUsuarios() {
      const lista = [];
      for (let inicio = 0; ; inicio += 100) {
        const { data, error } = await sb.from("perfiles").select("id,nombre,email,rol")
          .order("nombre").order("id", { ascending: true })
          .range(inicio, inicio + 99);
        if (error) throw new Error(error.message);
        lista.push(...data);
        if (data.length < 100) return lista;
      }
    }
    try {
      const [personas, permisos] = await Promise.all([
        consultarUsuarios(),
        (async () => {
          const lista = [];
          for (let inicio = 0; ; inicio += 100) {
            const { data, error } = await sb.from("permisos_edicion_historia").select("usuario_id,vence_en")
              .eq("historia_id", id).order("usuario_id").range(inicio, inicio + 99);
            if (error) throw new Error(error.message);
            lista.push(...data);
            if (data.length < 100) return lista;
          }
        })()
      ]);
      if (version !== versionPermisos || usuario?.id !== solicitante || !esAdmin()) return;
      const porUsuario = new Map(permisos.map(p => [p.usuario_id, p]));
      const elegibles = personas.filter(p => revocar ? porUsuario.has(p.id) :
        !["admin", "pendiente"].includes(p.rol) && roles.some(r => r.id === p.rol && r.permisos?.historias_pdf));
      elegibles.forEach(persona => {
        const label = document.createElement("label");
        label.className = "permisos-opcion";
        const casilla = document.createElement("input");
        casilla.type = "checkbox"; casilla.value = persona.id;
        casilla.dataset.nombre = persona.nombre || persona.email || "Usuario";
        const texto = document.createElement("span");
        const permiso = porUsuario.get(persona.id);
        texto.textContent = `${persona.nombre || "Sin nombre"} (${persona.email || "sin correo"})` +
          (permiso ? ` — autorización hasta ${fecha(permiso.vence_en)}` : "");
        label.append(casilla, texto); $("#usuariosPermisos").appendChild(label);
      });
      $("#estadoPermisos").textContent = elegibles.length ? "" : revocar
        ? "Esta historia no tiene autorizaciones para revocar."
        : "No hay usuarios autorizados para consultar historias.";
      $("#aplicarPermisos").disabled = !elegibles.length;
    } catch (error) {
      if (version === versionPermisos && usuario?.id === solicitante)
        $("#estadoPermisos").textContent = "No se pudieron cargar los usuarios: " + error.message;
    }
  }

  async function aplicarPermisosHistoria() {
    if (!exigir(esAdmin()) || guardandoPermisos || !historiaPermiso) return;
    const seleccion = [...$("#usuariosPermisos").querySelectorAll('input[type="checkbox"]:checked')];
    if (!seleccion.length) { $("#estadoPermisos").textContent = "Selecciona al menos un usuario."; return; }
    const horas = Number($("#horasPermisos").value);
    if (!revocarPermisos && (!Number.isInteger(horas) || horas < 1 || horas > 720)) {
      $("#estadoPermisos").textContent = "La duración debe ser un número entero entre 1 y 720 horas."; return;
    }
    const solicitante = usuario.id, historia = historiaPermiso, revocar = revocarPermisos, version = versionPermisos;
    guardandoPermisos = true;
    $("#aplicarPermisos").disabled = true;
    $("#cancelarPermisos").disabled = true;
    $("#estadoPermisos").textContent = "Actualizando autorizaciones…";
    const errores = [];
    let completos = 0;
    try {
      for (const casilla of seleccion) {
        if (usuario?.id !== solicitante || version !== versionPermisos) return;
        const params = { historia, destinatario: casilla.value };
        if (!revocar) params.horas = horas;
        const { error } = await sb.rpc(revocar ? "revocar_edicion_historia" : "conceder_edicion_historia", params);
        if (usuario?.id !== solicitante || version !== versionPermisos) return;
        if (error) errores.push(casilla.dataset.nombre + ": " + error.message);
        else { completos++; casilla.checked = false; }
      }
      if (errores.length) {
        $("#estadoPermisos").textContent = `${completos} autorización(es) actualizada(s). No se pudo actualizar: ${errores.join("; ")}`;
      } else {
        $("#dialogPermisos").close();
        toast(`${completos} autorización(es) ${revocar ? "revocada(s)" : "concedida(s)"}.`, "ok");
      }
    } catch (error) {
      if (usuario?.id === solicitante && version === versionPermisos)
        $("#estadoPermisos").textContent = `${completos} autorización(es) actualizada(s). Error: ${error.message}`;
    } finally {
      guardandoPermisos = false;
      $("#aplicarPermisos").disabled = false;
      $("#cancelarPermisos").disabled = false;
    }
  }

  async function eliminarHistoria(id) {
    if (!exigir(esAdmin())) return;
    if (!confirm("¿Eliminar esta historia clínica? Esta acción no se puede deshacer.")) return;
    const { error } = await sb.from("historias_clinicas").delete().eq("id", id).select("id").single();
    if (error) { toast("Error: " + error.message, "error"); return; }
    toast("Historia eliminada", "ok");
    cargarHistorias();
  }

  async function verPdf() {
    if (!exigir(puede("historias_pdf"))) return;
    const valores = [...$("#hojaFormulario").querySelectorAll(".empresa-valor")]
      .filter(el => el.parentElement.style.display !== "none");
    if (valores.some(el => el.dataset.empresaNoDisponible)) {
      toast("No se cargaron los datos de empresa. Recarga antes de generar el PDF.", "error"); return;
    }
    if (valores.some(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
      toast("Un dato de empresa no cabe en el diseño. Amplía el campo antes de generar el PDF.", "error"); return;
    }
    const solicitante = usuario.id;
    $("#btnImprimir").disabled = true;
    try {
      await Pdf.mostrar($("#hojaFormulario"));
      if (usuario?.id !== solicitante) $("#visorPdf").close();
    }
    catch (error) { toast("No se pudo generar el PDF: " + error.message, "error"); }
    finally { $("#btnImprimir").disabled = false; }
  }

  async function listarInformesGuardados() {
    if (!puedeCompletarInforme()) return;
    const solicitante = usuario.id;
    const lista = [];
    for (let inicio = 0; ; inicio += 100) {
      const { data, error } = await sb.from("informes_guardados")
        .select("id,nombre,actualizado_en").order("actualizado_en", { ascending: false }).order("id").range(inicio, inicio + 99);
      if (usuario?.id !== solicitante) return;
      if (error) throw new Error("No se pudieron cargar los informes guardados: " + error.message + ". Verifica la actualización 05.");
      lista.push(...data);
      if (data.length < 100) break;
    }
    const sel = $("#selInformeGuardado");
    const anterior = informeGuardado?.id || "";
    sel.innerHTML = '<option value="">Nuevo informe</option>' +
      lista.map(r => `<option value="${esc(r.id)}">${esc(r.nombre)}</option>`).join("");
    sel.value = anterior;
  }

  async function abrirInformeGuardado() {
    if (!exigir(puedeCompletarInforme())) return;
    if (Portada.ocupada() || Personal.ocupada() || abriendoInforme) { toast("Espera a que termine la operación en curso.", "error"); return; }
    const id = $("#selInformeGuardado").value;
    if (!id) { toast("Selecciona un informe guardado.", "error"); return; }
    if (Informes.contexto() && !confirm("¿Abrir otro informe? Los cambios no guardados se perderán.")) return;
    const solicitante = usuario.id;
    abriendoInforme = true;
    $("#btnAbrirInforme").disabled = true;
    $("#formInforme").inert = true;
    $("#resultadoInformes").inert = true;
    try {
      const { data, error } = await sb.from("informes_guardados").select("*").eq("id", id).single();
      if (usuario?.id !== solicitante) return;
      if (error) throw new Error("No se pudo abrir el informe: " + error.message);
      if ($("#selInformeGuardado").value !== id) throw new Error("La selección cambió; abre el informe deseado de nuevo.");
      await Informes.cargarFormatos();
      if (data.formato_id === "informe_principal" && !Informes.formatos().some(f => f.id === data.formato_id)) {
        Informes.setFormatos(Informes.formatos().concat([{
          id: "informe_principal", nombre: "Informe de atención", campos: Informes.predeterminado()
        }]));
      }
      if (!Informes.formatos().some(f => f.id === data.formato_id))
        throw new Error("El diseño del informe ya no existe. Restaura ese diseño antes de abrirlo.");
      const { personal, personal_plantillas, incluir_atenciones, ...datosPortada } = data.datos || {};
      if (incluir_atenciones !== undefined && typeof incluir_atenciones !== "boolean")
        throw new Error("La configuración de atenciones del informe guardado es inválida.");
      Personal.comprobar(personal, personal_plantillas);
      if (!await Portada.cargar(datosPortada)) return;
      if (usuario?.id !== solicitante) return;
      Personal.cargar(personal, personal_plantillas);
      informeGuardado = { id: data.id, actualizado_en: data.actualizado_en };
      $("#nombreInforme").value = data.nombre;
      $("#informeDesde").value = data.desde;
      $("#informeHasta").value = data.hasta;
      $("#incluirAtenciones").checked = incluir_atenciones !== false;
      $("#selInforme").value = data.formato_id;
      Informes.descartarResultado();
      await Informes.buscar(config.nombre, detallesEmpresa);
    } catch (error) { toast(error.message, "error"); }
    finally {
      abriendoInforme = false; $("#btnAbrirInforme").disabled = false;
      $("#formInforme").inert = false; $("#resultadoInformes").inert = false;
    }
  }

  function nuevoInformeGuardado() {
    if (!exigir(puedeCompletarInforme())) return;
    if (Portada.ocupada() || Personal.ocupada() || abriendoInforme) { toast("Espera a que termine la operación en curso.", "error"); return; }
    if (!confirm("¿Iniciar un informe nuevo? Los cambios no guardados se perderán.")) return;
    informeGuardado = null;
    $("#selInformeGuardado").value = "";
    $("#nombreInforme").value = "";
    Portada.limpiar();
    Personal.limpiar();
    Informes.render();
  }

  async function eliminarInformeGuardado() {
    if (!exigir(puedeCompletarInforme())) return;
    if (Portada.ocupada() || Personal.ocupada() || abriendoInforme) { toast("Espera a que termine la operación en curso.", "error"); return; }
    const id = $("#selInformeGuardado").value;
    if (!id) { toast("Selecciona un informe guardado.", "error"); return; }
    if (!confirm("¿Eliminar este informe? Las historias clínicas no se modificarán.")) return;
    const solicitante = usuario.id;
    $("#btnEliminarInforme").disabled = true;
    try {
      const { error } = await sb.from("informes_guardados").delete().eq("id", id).select("id").single();
      if (usuario?.id !== solicitante) return;
      if (error) throw new Error("No se pudo eliminar el informe: " + error.message);
      if (informeGuardado?.id === id) {
        informeGuardado = null;
        $("#nombreInforme").value = "";
        Portada.limpiar();
        Personal.limpiar();
        Informes.render();
      }
      try {
        await listarInformesGuardados();
        toast("Informe eliminado.", "ok");
      } catch (error) { toast("Informe eliminado, pero " + error.message, "error"); }
    } catch (error) { toast(error.message, "error"); }
    finally { $("#btnEliminarInforme").disabled = false; }
  }

  function jsonOrdenado(valor) {
    if (Array.isArray(valor)) return valor.map(jsonOrdenado);
    if (valor && typeof valor === "object")
      return Object.fromEntries(Object.keys(valor).sort().map(k => [k, jsonOrdenado(valor[k])]));
    return valor;
  }

  async function guardarInformeCompleto() {
    if (!exigir(puedeCompletarInforme())) return;
    if (Portada.ocupada() || Personal.ocupada() || abriendoInforme) { toast("Espera a que terminen de cargarse los archivos.", "error"); return; }
    const nombre = $("#nombreInforme").value.trim();
    const contexto = Informes.contexto();
    if ($("#selInformeGuardado").value !== (informeGuardado?.id || "")) {
      toast("Abre el informe seleccionado o inicia uno nuevo antes de guardar.", "error"); return;
    }
    if (!nombre) { toast("Escribe un nombre para el informe.", "error"); return; }
    if (!contexto || contexto.desde !== $("#informeDesde").value || contexto.hasta !== $("#informeHasta").value ||
        contexto.incluirAtenciones !== $("#incluirAtenciones").checked) {
      toast("Genera el informe con el rango y la opción de atenciones actuales antes de guardarlo.", "error"); return;
    }
    try { Portada.validar(Informes.seleccionado()); Personal.validar(Informes.seleccionado()); }
    catch (error) { toast(error.message, "error"); return; }
    const registro = { nombre, desde: contexto.desde, hasta: contexto.hasta,
      formato_id: Informes.seleccionado().id, datos: { ...Portada.obtener(), personal: Personal.obtener(),
        personal_plantillas: Personal.obtenerInicializadas(), incluir_atenciones: contexto.incluirAtenciones } };
    const solicitante = usuario.id;
    $("#btnGuardarInforme").disabled = true;
    $("#formInforme").inert = true;
    $("#resultadoInformes").inert = true;
    try {
      const formato = Informes.seleccionado();
      const guardado = await sb.from("informes_formatos").select("layout").eq("id", formato.id).maybeSingle();
      if (usuario?.id !== solicitante) return;
      if (guardado.error) throw new Error("No se pudo verificar el diseño: " + guardado.error.message);
      const layout = guardado.data?.layout || (formato.id === "informe_principal"
        ? { campos: Informes.predeterminado(), portada: Portada.predeterminada() } : null);
      if (!layout || JSON.stringify(jsonOrdenado([formato.campos, formato.portada || Portada.predeterminada(), formato.secciones || []])) !==
          JSON.stringify(jsonOrdenado([layout.campos, layout.portada || Portada.predeterminada(), layout.secciones || []])))
        throw new Error("El diseño tiene cambios sin guardar o cambió en otro equipo. Guarda o recarga el diseño antes de guardar el informe.");
      const { data, error } = await sb.rpc("guardar_informe", {
        informe_id: informeGuardado?.id || null, version_anterior: informeGuardado?.actualizado_en || null,
        informe_nombre: registro.nombre, informe_desde: registro.desde, informe_hasta: registro.hasta,
        informe_formato: registro.formato_id, informe_datos: registro.datos
      }).maybeSingle();
      if (usuario?.id !== solicitante) return;
      if (error) throw new Error(error.code === "57014"
        ? "La base de datos agotó el tiempo para guardar. La información sigue en pantalla; no recargues. Revisa el rendimiento y el tamaño del informe en Supabase."
        : "No se pudo guardar el informe: " + error.message);
      if (!data) throw new Error("El informe cambió o fue eliminado. Ábrelo de nuevo antes de guardar.");
      informeGuardado = data;
      try {
        await listarInformesGuardados();
        toast("Informe guardado correctamente.", "ok");
      } catch (error) { toast("Informe guardado, pero " + error.message, "error"); }
    } catch (error) { toast(error.message, "error"); }
    finally {
      $("#formInforme").inert = false;
      $("#resultadoInformes").inert = false;
      $("#btnGuardarInforme").disabled = false;
    }
  }

  async function abrirInformes() {
    try {
      await Informes.cargarFormatos();
      if (puedeCompletarInforme()) await listarInformesGuardados();
      if ($("#view-informes").classList.contains("active")) Informes.render();
    }
    catch (error) {
      $("#estadoInformes").textContent = error.message;
      toast(error.message, "error");
    }
  }

  async function buscarInforme(e) {
    e.preventDefault();
    if (!exigir(puede("informes_ver"))) return false;
    if (Portada.ocupada() || Personal.ocupada() || abriendoInforme) { toast("Espera a que termine la operación en curso.", "error"); return false; }
    $("#btnBuscarInforme").disabled = true;
    $("#formInforme").inert = true;
    $("#resultadoInformes").inert = true;
    try {
      await Informes.cargarFormatos();
      await Informes.buscar(config.nombre, detallesEmpresa);
      return !!Informes.contexto();
    } catch (error) { toast(error.message, "error"); return false; }
    finally {
      $("#btnBuscarInforme").disabled = false;
      $("#formInforme").inert = false; $("#resultadoInformes").inert = false;
    }
  }

  async function cambiarAtenciones() {
    const anterior = Informes.contexto();
    if (!anterior) return;
    const solicitante = usuario?.id;
    if (!await buscarInforme({ preventDefault() {} }) && usuario?.id === solicitante)
      $("#incluirAtenciones").checked = anterior.incluirAtenciones;
  }

  async function disenarInforme() {
    if (!exigir(puede("informes_editar"))) return;
    try {
      await Informes.cargarFormatos();
      if (!modoInforme) formatoEditorClinicoId = formatoEditorId;
      modoInforme = true;
      parteEditorInforme = "campos";
      formatoEditorId = Informes.seleccionado().id;
      mostrarVista("editor");
    } catch (error) { toast(error.message, "error"); }
  }

  async function pdfInforme() {
    if (!exigir(puede("informes_ver"))) return;
    if (Portada.ocupada() || Personal.ocupada() || abriendoInforme) { toast("Espera a que terminen de cargarse los archivos.", "error"); return; }
    if (!$("#resultadoInformes").children.length) { toast("Genera primero un informe.", "error"); return; }
    const contexto = Informes.contexto();
    if (!contexto || contexto.desde !== $("#informeDesde").value || contexto.hasta !== $("#informeHasta").value ||
        contexto.incluirAtenciones !== $("#incluirAtenciones").checked) {
      toast("Actualiza el informe con el rango y la opción de atenciones actuales antes de exportar.", "error"); return;
    }
    if ($("#resultadoInformes").querySelector("[data-empresa-no-disponible]")) {
      toast("No se cargaron los datos de empresa. Recarga antes de generar el PDF.", "error"); return;
    }
    if ([...$("#resultadoInformes").querySelectorAll(".informe-valor:not(.informe-fotos)")]
      .some(el => el.scrollHeight > el.clientHeight + 1)) {
      toast("Hay texto que no cabe en el diseño. Amplía esos campos antes de exportar el PDF.", "error");
      return;
    }
    if ([...$("#resultadoInformes").querySelectorAll(".informe-portada textarea")]
      .some(el => el.scrollHeight > el.clientHeight + 1)) {
      toast("La presentación no cabe en el diseño. Amplía el campo antes de exportar.", "error"); return;
    }
    if ([...$("#resultadoInformes").querySelectorAll('.informe-portada input:not([type="file"]):not([type="checkbox"])')]
      .some(el => el.scrollWidth > el.clientWidth + 1)) {
      toast("Un texto de portada no cabe en el diseño. Amplía el campo antes de exportar.", "error"); return;
    }
    const solicitante = usuario.id;
    $("#btnPdfInforme").disabled = true;
    $("#formInforme").inert = true;
    $("#resultadoInformes").inert = true;
    try {
      Portada.validar(Informes.seleccionado());
      Personal.validar(Informes.seleccionado());
      await Portada.esperarFirma();
      await Personal.esperarFirmas();
      await Promise.all([...$("#resultadoInformes").querySelectorAll("img")].map(img => img.decode()));
      await Pdf.mostrar($("#resultadoInformes"));
      if (usuario?.id !== solicitante) $("#visorPdf").close();
    } catch (error) { toast("No se pudo generar el PDF: " + (error.message || String(error)), "error"); }
    finally {
      $("#formInforme").inert = false;
      $("#resultadoInformes").inert = false;
      $("#btnPdfInforme").disabled = !$("#resultadoInformes").children.length;
    }
  }

  // ---------- Inicio ----------
  async function init() {
    $("#btnMenu").addEventListener("click", () => {
      cerrarMenuPerfil();
      const abierto = $("#menuPrincipal").classList.toggle("menu-abierto");
      $("#btnMenu").setAttribute("aria-expanded", String(abierto));
      $("#btnMenu").setAttribute("aria-label", abierto ? "Cerrar menú de navegación" : "Abrir menú de navegación");
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !$("#menuPerfil").classList.contains("hidden")) {
        cerrarMenuPerfil();
        $("#btnPerfil").focus();
        e.preventDefault();
        return;
      }
      if (e.key === "Escape" && $("#menuPrincipal").classList.contains("menu-abierto") && !$("#dialogPerfil").open) {
        cerrarMenu();
        $("#btnMenu").focus();
      }
    });
    document.addEventListener("click", e => {
      if (!$("#userChip").contains(e.target)) cerrarMenuPerfil();
    });
    $("#userChip").addEventListener("focusout", e => {
      if (e.relatedTarget && !$("#userChip").contains(e.relatedTarget)) cerrarMenuPerfil();
    });
    document.querySelectorAll(".tab").forEach(t =>
      t.addEventListener("click", () => {
        cerrarMenu();
        if (t.dataset.view === "formulario") { nuevaHistoria(); return; }
        if (t.dataset.view === "editor" && modoInforme) {
          modoInforme = false;
          formatoEditorId = formatos.find(f => f.id === formatoEditorClinicoId)?.id || formatos[0]?.id;
        }
        mostrarVista(t.dataset.view);
      }));
    $("#btnNueva").addEventListener("click", nuevaHistoria);
    $("#btnGuardarHistoria").addEventListener("click", guardarHistoria);
    $("#aplicarPermisos").addEventListener("click", aplicarPermisosHistoria);
    $("#cancelarPermisos").addEventListener("click", () => { if (!guardandoPermisos) $("#dialogPermisos").close(); });
    $("#dialogPermisos").addEventListener("cancel", e => { if (guardandoPermisos) e.preventDefault(); });
    $("#dialogPermisos").addEventListener("close", () => { versionPermisos++; historiaPermiso = null; });
    $("#btnImprimir").addEventListener("click", verPdf);
    $("#cerrarPdf").addEventListener("click", () => $("#visorPdf").close());
    $("#visorPdf").addEventListener("close", Pdf.cerrar);
    $("#formInforme").addEventListener("submit", buscarInforme);
    $("#reducirVistaInforme").addEventListener("click", () => ajustarZoomInforme(zoomInforme - 0.25));
    $("#ampliarVistaInforme").addEventListener("click", () => ajustarZoomInforme(zoomInforme + 0.25));
    $("#ajustarVistaInforme").addEventListener("click", () => ajustarZoomInforme(1));
    $("#incluirAtenciones").addEventListener("change", cambiarAtenciones);
    $("#btnDisenarInforme").addEventListener("click", disenarInforme);
    $("#btnAbrirInforme").addEventListener("click", abrirInformeGuardado);
    $("#btnNuevoInforme").addEventListener("click", nuevoInformeGuardado);
    $("#btnGuardarInforme").addEventListener("click", guardarInformeCompleto);
    $("#btnEliminarInforme").addEventListener("click", eliminarInformeGuardado);
    $("#parteInforme").addEventListener("change", e => {
      commitEditor();
      parteEditorInforme = e.target.value;
      abrirEditor();
    });
    $("#btnNuevaSeccion").addEventListener("click", () => nuevaSeccion(false));
    $("#btnDuplicarSeccion").addEventListener("click", () => nuevaSeccion(true));
    $("#btnCopiarPersonal").addEventListener("click", () => nuevaSeccion(true, true));
    $("#btnRenombrarSeccion").addEventListener("click", renombrarSeccion);
    $("#btnEliminarSeccion").addEventListener("click", eliminarSeccion);
    $("#btnPdfInforme").addEventListener("click", pdfInforme);
    $("#buscador").addEventListener("input", () => {
      versionBusquedaHistorias++;
      clearTimeout(esperaBusquedaHistorias);
      historias = [];
      renderLista(true);
      if ($("#buscador").value.trim() || esAdmin())
        esperaBusquedaHistorias = setTimeout(cargarHistorias, 300);
    });
    $("#btnGuardarFormato").addEventListener("click", guardarFormato);
    $("#btnRestablecer").addEventListener("click", restablecerFormato);
    // Gestión de formatos
    $("#selFormato").addEventListener("change", e => cambiarFormatoEditor(e.target.value));
    $("#inpNombreFormato").addEventListener("change", () => { commitEditor(); syncSelectores(); });
    $("#btnNuevoFormato").addEventListener("click", () => nuevoFormato(false));
    $("#btnDuplicarFormato").addEventListener("click", () => nuevoFormato(true));
    $("#btnEliminarFormato").addEventListener("click", eliminarFormato);
    // Cambio de formato en el formulario (conserva lo digitado donde coincida)
    $("#selFormatoForm").addEventListener("change", e => {
      const datos = leerFormulario();
      formatoFormId = e.target.value;
      renderFormulario(datos);
    });
    // Inicio de sesión
    $("#btnLogin").addEventListener("click", enviarLogin);
    $("#loginPass").addEventListener("keydown", e => { if (e.key === "Enter") enviarLogin(); });
    $("#btnSalir").addEventListener("click", salir);
    $("#btnPerfil").addEventListener("click", alternarMenuPerfil);
    $("#btnEditarPerfil").addEventListener("click", abrirPerfil);
    $("#cerrarPerfil").addEventListener("click", () => $("#dialogPerfil").close());
    $("#dialogPerfil").addEventListener("close", () => {
      versionPerfil++;
      $("#formClavePerfil").reset();
      if (usuario && perfil) $("#btnPerfil").focus();
    });
    $("#formNombrePerfil").addEventListener("submit", guardarNombrePropio);
    $("#formClavePerfil").addEventListener("submit", guardarClavePropia);
    // Administración
    $("#btnCrearUsuario").addEventListener("click", crearUsuario);
    $("#formRol").addEventListener("submit", guardarRol);
    $("#btnCancelarRol").addEventListener("click", nuevoRol);
    $("#btnGuardarConfig").addEventListener("click", guardarConfig);
    $("#btnCfgLogo").addEventListener("click", () => $("#inpCfgLogo").click());
    $("#inpCfgLogo").addEventListener("change", () => {
      const file = $("#inpCfgLogo").files[0];
      $("#inpCfgLogo").value = "";
      if (!file) return;
      Editor.procesarImagen(file, dataUrl => {
        if (!dataUrl) return;
        config.logo = dataUrl;
        $("#cfgLogoPreview").src = dataUrl;
        $("#cfgLogoPreview").classList.remove("hidden");
        $("#btnCfgLogoQuitar").classList.remove("hidden");
      });
    });
    $("#btnCfgLogoQuitar").addEventListener("click", () => {
      config.logo = "";
      $("#cfgLogoPreview").classList.add("hidden");
      $("#btnCfgLogoQuitar").classList.add("hidden");
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 700) cerrarMenu();
      ajustarEscala();
    });

    Editor.init();
    Informes.init();
    cargarConfig(); // visible también sin sesión (pantalla de login)

    // Sesión de Supabase Auth
    sb.auth.onAuthStateChange((_evento, sesion) => {
      setTimeout(() => manejarSesion(sesion), 0);
    });
    const { data } = await sb.auth.getSession();
    manejarSesion(data ? data.session : null);
  }

  document.addEventListener("DOMContentLoaded", init);

  return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };
})();
