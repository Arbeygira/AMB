// ===== Lógica principal: vistas, formulario y Supabase =====

const App = (() => {
  const FORMATO_DEFAULT_ID = "historia_clinica";
  let formatos = [];         // [{id, nombre, campos}]
  let formatoEditorId = null;// formato abierto en el editor
  let formatoFormId = null;  // formato usado por el formulario
  let historias = [];        // caché de la lista
  let historiaId = null;     // id de la historia en edición (null = nueva)
  let online = false;        // hay conexión con Supabase
  let usuario = null;        // usuario autenticado (Supabase Auth)
  let perfil = null;         // {rol, nombre} del usuario
  let appIniciada = false;   // ya se cargaron datos tras iniciar sesión
  let config = { nombre: "AMB · Historia Clínica", logo: "" };

  // ---------- Utilidades ----------
  const $ = sel => document.querySelector(sel);
  const esc = Editor.esc;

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
  function mostrarVista(nombre) {
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    document.querySelectorAll(".tab").forEach(t =>
      t.classList.toggle("active", t.dataset.view === nombre));
    $("#view-" + nombre).classList.add("active");
    if (nombre === "lista") cargarHistorias();
    if (nombre === "editor") abrirEditor();
    if (nombre === "admin") abrirAdmin();
    // Re-renderiza el formulario con el formato vigente conservando lo digitado
    if (nombre === "formulario") renderFormulario(leerFormulario());
    ajustarEscala();
  }

  // ---------- Responsive: escala la hoja en pantallas angostas ----------
  function ajustarEscala() {
    ["#hojaFormulario", "#hojaEditor"].forEach(sel => {
      const sheet = $(sel);
      const cont = sheet.parentElement;
      if (!cont.clientWidth) return; // vista oculta
      const esc = Math.min(1, cont.clientWidth / 816);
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

  // ---------- Autenticación (Supabase Auth) ----------
  function manejarSesion(sesion) {
    usuario = sesion && sesion.user ? sesion.user : null;
    if (!usuario) {
      perfil = null;
      appIniciada = false;
      historias = [];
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
    await cargarFormatos();
    renderFormulario({});
    mostrarVista("lista");
  }

  async function cargarPerfil() {
    let data = null;
    try {
      const resp = await sb.from("perfiles").select("*").eq("id", usuario.id).maybeSingle();
      data = resp.data;
    } catch (e) { /* tabla aún no creada */ }
    perfil = data || { rol: "profesional", nombre: usuario.email };
    if (perfil.rol === "pendiente") {
      // Cuenta sin aprobar: se cierra la sesión y se informa
      mostrarErrorLogin("Tu cuenta está pendiente de aprobación por el administrador.", true);
      await sb.auth.signOut();
      return false;
    }
    $("#userNombre").textContent =
      (perfil.nombre || usuario.email) + (perfil.rol === "admin" ? " · admin" : "");
    $("#userChip").classList.remove("hidden");
    aplicarRol();
    return true;
  }

  function aplicarRol() {
    const esAdmin = !!usuario && perfil && perfil.rol === "admin";
    $("#tabEditor").classList.toggle("hidden", !esAdmin);
    $("#tabAdmin").classList.toggle("hidden", !esAdmin);
    if (!esAdmin) {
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
    await sb.auth.signOut();
  }

  // ---------- Configuración de la empresa ----------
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
    $("#cfgNombre").value = config.nombre;
    const hayLogo = !!config.logo;
    $("#cfgLogoPreview").classList.toggle("hidden", !hayLogo);
    $("#btnCfgLogoQuitar").classList.toggle("hidden", !hayLogo);
    if (hayLogo) $("#cfgLogoPreview").src = config.logo;
    cargarUsuarios();
  }

  async function guardarConfig() {
    config.nombre = $("#cfgNombre").value.trim() || "AMB · Historia Clínica";
    const { error } = await sb.from("configuracion").upsert({
      id: "empresa", datos: config, actualizado_en: new Date().toISOString()
    });
    if (error) { toast("Error al guardar: " + error.message, "error"); return; }
    aplicarConfig();
    toast("✔ Configuración guardada", "ok");
  }

  // ---------- Usuarios y roles ----------
  async function crearUsuario() {
    const nombre = $("#nuNombre").value.trim();
    const email = $("#nuEmail").value.trim();
    const pass = $("#nuPass").value;
    const rol = $("#nuRol").value;
    if (!nombre || !email || !pass) { toast("Completa nombre, correo y contraseña", "error"); return; }
    if (pass.length < 6) { toast("La contraseña debe tener al menos 6 caracteres", "error"); return; }
    $("#btnCrearUsuario").disabled = true;
    try {
      // Cliente temporal: crea la cuenta SIN afectar la sesión del administrador
      const sbTemp = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, storageKey: "amb-temp" }
      });
      const { data, error } = await sbTemp.auth.signUp({
        email, password: pass, options: { data: { nombre } }
      });
      if (error) { toast("Error: " + traducirErrorAuth(error.message), "error"); return; }
      // El trigger lo deja 'pendiente'; el admin le asigna el rol elegido
      const nuevoId = data.user && data.user.id;
      if (nuevoId) {
        const { error: e2 } = await sb.from("perfiles").update({ rol, nombre }).eq("id", nuevoId);
        if (e2) { toast("Usuario creado, pero no se pudo asignar el rol: " + e2.message, "error"); }
      }
      toast(`✔ Usuario ${email} creado con rol ${rol}`, "ok");
      $("#nuNombre").value = ""; $("#nuEmail").value = ""; $("#nuPass").value = "";
      cargarUsuarios();
    } finally {
      $("#btnCrearUsuario").disabled = false;
    }
  }

  async function cargarUsuarios() {
    const { data, error } = await sb.from("perfiles").select("*").order("creado_en");
    const tbody = $("#tablaUsuarios tbody");
    if (error) {
      tbody.innerHTML = `<tr><td colspan="4" class="muted">No se pudieron cargar los usuarios: ${esc(error.message)}. ¿Ejecutaste sql/actualizacion-01.sql?</td></tr>`;
      return;
    }
    tbody.innerHTML = (data || []).map(u => `
      <tr>
        <td><strong>${esc(u.nombre || "—")}</strong>${u.id === usuario.id ? ' <span class="muted">(tú)</span>' : ""}</td>
        <td>${esc(u.email || "—")}</td>
        <td>
          <select class="sel-rol" onchange="App.cambiarRol('${u.id}', this.value)" ${u.id === usuario.id ? "disabled title=\"No puedes cambiar tu propio rol\"" : ""}>
            <option value="profesional" ${u.rol === "profesional" ? "selected" : ""}>profesional</option>
            <option value="admin" ${u.rol === "admin" ? "selected" : ""}>admin</option>
            <option value="pendiente" ${u.rol === "pendiente" ? "selected" : ""}>pendiente (sin acceso)</option>
          </select>
        </td>
        <td>${fecha(u.creado_en)}</td>
      </tr>`).join("");
  }

  async function cambiarRol(id, rol) {
    const { error } = await sb.from("perfiles").update({ rol }).eq("id", id);
    if (error) {
      toast("Error al cambiar el rol: " + error.message, "error");
      cargarUsuarios();
      return;
    }
    toast("✔ Rol actualizado", "ok");
  }

  // ---------- Gestión de formatos (varios diseños guardados) ----------
  const getFormato = id => formatos.find(f => f.id === id) || formatos[0];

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
    const opciones = formatos.map(f =>
      `<option value="${f.id}">${esc(f.nombre)}</option>`).join("");
    const selE = $("#selFormato"), selF = $("#selFormatoForm");
    selE.innerHTML = opciones; selF.innerHTML = opciones;
    selE.value = formatoEditorId; selF.value = formatoFormId;
    $("#inpNombreFormato").value = getFormato(formatoEditorId)?.nombre || "";
  }

  function abrirEditor() {
    const f = getFormato(formatoEditorId);
    formatoEditorId = f.id;
    syncSelectores();
    Editor.cargar(f.campos);
  }

  // Vuelca los cambios del editor al formato en memoria antes de cambiar o guardar
  function commitEditor() {
    const f = getFormato(formatoEditorId);
    if (!f) return;
    if ($("#view-editor").classList.contains("active")) f.campos = Editor.obtenerLayout();
    f.nombre = $("#inpNombreFormato").value.trim() || f.nombre;
  }

  function cambiarFormatoEditor(id) {
    commitEditor();
    formatoEditorId = id;
    abrirEditor();
  }

  function nuevoFormato(duplicar) {
    commitEditor();
    const base = duplicar ? getFormato(formatoEditorId) : null;
    const nombre = duplicar ? base.nombre + " (copia)" : "Nuevo formato " + (formatos.length + 1);
    const f = formatoNuevo(nombre, base ? base.campos : LAYOUT_DEFAULT);
    formatos.push(f);
    formatoEditorId = f.id;
    abrirEditor();
    toast("Formato creado: edítalo y presiona «Guardar formato»", "");
  }

  async function eliminarFormato() {
    const f = getFormato(formatoEditorId);
    if (!confirm(`¿Eliminar el formato "${f.nombre}"?`)) return;
    if (online) {
      const { error } = await sb.from("formatos").delete().eq("id", f.id);
      if (error) { toast("Error: " + error.message, "error"); return; }
    }
    formatos = formatos.filter(x => x.id !== f.id);
    if (!formatos.length) {
      formatos = [{ id: FORMATO_DEFAULT_ID, nombre: "Formato principal", campos: JSON.parse(JSON.stringify(LAYOUT_DEFAULT)) }];
    }
    if (formatoFormId === f.id) formatoFormId = formatos[0].id;
    formatoEditorId = formatos[0].id;
    localStorage.setItem("amb_formatos", JSON.stringify(formatos));
    abrirEditor();
    toast("Formato eliminado", "ok");
  }

  async function guardarFormato() {
    commitEditor();
    const f = getFormato(formatoEditorId);
    syncSelectores();
    localStorage.setItem("amb_formatos", JSON.stringify(formatos));
    if (!online) {
      toast("Formato guardado localmente (sin conexión a Supabase)", "ok");
      return;
    }
    const { error } = await sb.from("formatos").upsert({
      id: f.id,
      layout: { nombre: f.nombre, campos: f.campos },
      actualizado_en: new Date().toISOString()
    });
    if (error) {
      toast("Error al guardar en Supabase: " + error.message, "error");
    } else {
      toast(`✔ Formato "${f.nombre}" guardado en Supabase`, "ok");
    }
  }

  function restablecerFormato() {
    if (!confirm("¿Restablecer este formato al diseño original? Se perderán los cambios de diseño no guardados.")) return;
    Editor.cargar(LAYOUT_DEFAULT);
    toast("Formato restablecido (recuerda guardar)", "");
  }

  // ---------- Renderizar formulario según el formato ----------
  function renderFormulario(datos = {}) {
    const sheet = $("#hojaFormulario");
    const campos = getFormato(formatoFormId)?.campos || [];
    sheet.innerHTML = "";
    const divs = {};
    let maxY = 0;
    campos.forEach(campo => {
      const div = document.createElement("div");
      div.className = "campo tipo-" + campo.type;
      Object.assign(div.style, {
        left: campo.x + "px", top: campo.y + "px",
        width: campo.w + "px", height: campo.h + "px"
      });
      div.innerHTML = Editor.contenidoCampo(campo, false);
      sheet.appendChild(div);
      divs[campo.id] = div;
      maxY = Math.max(maxY, campo.y + campo.h);

      const input = div.querySelector("[data-campo]");
      if (input) {
        if (input.tagName === "CANVAS") initFirma(div, input, campo, datos[campo.id]);
        else if (input.classList.contains("fotos-box")) initFotos(input, datos[campo.id]);
        else if (input.type === "checkbox") input.checked = !!datos[campo.id];
        else input.value = datos[campo.id] ?? "";
      }
    });
    sheet.style.minHeight = Math.max(1056, maxY + 60) + "px";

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
    actualizarCondicionales();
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
  function initFotos(box, valor) {
    box._fotos = Array.isArray(valor) ? valor.slice() : [];
    const grid = box.querySelector(".fotos-grid");
    const inpCamara = box.querySelector(".inp-foto-camara");
    const inpArchivo = box.querySelector(".inp-foto-archivo");

    function pintar() {
      grid.innerHTML = box._fotos.map((f, i) =>
        `<div class="foto-thumb">` +
        `<img src="${f}" alt="Foto ${i + 1}" />` +
        `<button type="button" class="foto-borrar" data-i="${i}" title="Eliminar foto">✕</button>` +
        `</div>`).join("");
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
    if (!online) { renderLista(); return; }
    const { data, error } = await sb.from("historias_clinicas")
      .select("id, paciente_nombre, paciente_documento, creado_en, actualizado_en")
      .order("actualizado_en", { ascending: false });
    if (error) {
      toast("Error cargando historias: " + error.message, "error");
      return;
    }
    historias = data || [];
    renderLista();
  }

  function renderLista() {
    const filtro = $("#buscador").value.trim().toLowerCase();
    const filtradas = historias.filter(h =>
      !filtro ||
      (h.paciente_nombre || "").toLowerCase().includes(filtro) ||
      (h.paciente_documento || "").toLowerCase().includes(filtro));

    const tbody = $("#tablaHistorias tbody");
    tbody.innerHTML = filtradas.map(h => `
      <tr>
        <td><strong>${esc(h.paciente_nombre || "(sin nombre)")}</strong></td>
        <td>${esc(h.paciente_documento || "—")}</td>
        <td>${fecha(h.creado_en)}</td>
        <td>${fecha(h.actualizado_en)}</td>
        <td class="t-right">
          <button class="btn small" onclick="App.abrirHistoria('${h.id}')">✏️ Abrir</button>
          <button class="btn small danger" onclick="App.eliminarHistoria('${h.id}')">🗑</button>
        </td>
      </tr>`).join("");
    $("#listaVacia").classList.toggle("hidden", filtradas.length > 0);
  }

  const fecha = iso => iso ? new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "—";

  function nuevaHistoria() {
    historiaId = null;
    $("#formTitulo").textContent = "Nueva historia clínica";
    mostrarVista("formulario");
    renderFormulario({});
  }

  async function abrirHistoria(id) {
    const { data, error } = await sb.from("historias_clinicas")
      .select("*").eq("id", id).single();
    if (error) { toast("Error: " + error.message, "error"); return; }
    historiaId = id;
    $("#formTitulo").textContent = "Historia de " + (data.paciente_nombre || "(sin nombre)");
    // Usa el formato con el que se creó la historia, si aún existe
    const fmt = (data.datos || {})._formato;
    if (fmt && formatos.some(f => f.id === fmt)) formatoFormId = fmt;
    syncSelectores();
    mostrarVista("formulario");
    renderFormulario(data.datos || {});
  }

  async function guardarHistoria() {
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
    }
  }

  async function eliminarHistoria(id) {
    if (!confirm("¿Eliminar esta historia clínica? Esta acción no se puede deshacer.")) return;
    const { error } = await sb.from("historias_clinicas").delete().eq("id", id);
    if (error) { toast("Error: " + error.message, "error"); return; }
    toast("Historia eliminada", "ok");
    cargarHistorias();
  }

  // ---------- Inicio ----------
  async function init() {
    document.querySelectorAll(".tab").forEach(t =>
      t.addEventListener("click", () => mostrarVista(t.dataset.view)));
    $("#btnNueva").addEventListener("click", nuevaHistoria);
    $("#btnGuardarHistoria").addEventListener("click", guardarHistoria);
    $("#btnImprimir").addEventListener("click", () => window.print());
    $("#buscador").addEventListener("input", renderLista);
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
    // Administración
    $("#btnCrearUsuario").addEventListener("click", crearUsuario);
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
    window.addEventListener("resize", ajustarEscala);

    Editor.init();
    cargarConfig(); // visible también sin sesión (pantalla de login)

    // Sesión de Supabase Auth
    sb.auth.onAuthStateChange((_evento, sesion) => manejarSesion(sesion));
    const { data } = await sb.auth.getSession();
    manejarSesion(data ? data.session : null);
  }

  document.addEventListener("DOMContentLoaded", init);

  return { nuevaHistoria, abrirHistoria, eliminarHistoria, cambiarRol };
})();
