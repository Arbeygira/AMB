// ===== Lógica principal: vistas, formulario y Supabase =====

const App = (() => {
  const FORMATO_ID = "historia_clinica";
  let layoutActual = [];     // formato vigente para el formulario
  let historias = [];        // caché de la lista
  let historiaId = null;     // id de la historia en edición (null = nueva)
  let online = false;        // hay conexión con Supabase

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
    if (nombre === "editor") Editor.cargar(layoutActual);
  }

  // ---------- Formato (layout) ----------
  async function cargarFormato() {
    // 1) intenta Supabase, 2) localStorage, 3) formato por defecto
    try {
      const { data, error } = await sb.from("formatos")
        .select("layout").eq("id", FORMATO_ID).maybeSingle();
      if (error) throw error;
      setConexion("ok", "Supabase conectado");
      if (data && Array.isArray(data.layout) && data.layout.length) {
        layoutActual = data.layout;
        return;
      }
    } catch (e) {
      console.warn("Supabase no disponible:", e.message);
      if (/could not find the table|schema cache/i.test(e.message || "")) {
        setConexion("error", "Faltan tablas — ejecuta sql/schema.sql en Supabase");
      } else {
        setConexion("error", "Sin conexión — modo local");
      }
    }
    const local = localStorage.getItem("amb_formato");
    layoutActual = local ? JSON.parse(local) : JSON.parse(JSON.stringify(LAYOUT_DEFAULT));
  }

  async function guardarFormato() {
    layoutActual = Editor.obtenerLayout();
    localStorage.setItem("amb_formato", JSON.stringify(layoutActual));
    if (!online) {
      toast("Formato guardado localmente (sin conexión a Supabase)", "ok");
      return;
    }
    const { error } = await sb.from("formatos")
      .upsert({ id: FORMATO_ID, layout: layoutActual, actualizado_en: new Date().toISOString() });
    if (error) {
      toast("Error al guardar en Supabase: " + error.message, "error");
    } else {
      toast("✔ Formato guardado en Supabase", "ok");
    }
  }

  function restablecerFormato() {
    if (!confirm("¿Restablecer el formato original? Se perderán los cambios de diseño no guardados.")) return;
    Editor.cargar(LAYOUT_DEFAULT);
    toast("Formato restablecido (recuerda guardar)", "");
  }

  // ---------- Renderizar formulario según el formato ----------
  function renderFormulario(datos = {}) {
    const sheet = $("#hojaFormulario");
    sheet.innerHTML = "";
    let maxY = 0;
    layoutActual.forEach(campo => {
      const div = document.createElement("div");
      div.className = "campo tipo-" + campo.type;
      Object.assign(div.style, {
        left: campo.x + "px", top: campo.y + "px",
        width: campo.w + "px", height: campo.h + "px"
      });
      div.innerHTML = Editor.contenidoCampo(campo, false);
      sheet.appendChild(div);
      maxY = Math.max(maxY, campo.y + campo.h);

      const input = div.querySelector("[data-campo]");
      if (input) {
        if (input.type === "checkbox") input.checked = !!datos[campo.id];
        else input.value = datos[campo.id] ?? "";
      }
    });
    sheet.style.minHeight = Math.max(1056, maxY + 60) + "px";
  }

  function leerFormulario() {
    const datos = {};
    document.querySelectorAll("#hojaFormulario [data-campo]").forEach(input => {
      datos[input.dataset.campo] = input.type === "checkbox" ? input.checked : input.value;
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
    renderFormulario({});
    mostrarVista("formulario");
  }

  async function abrirHistoria(id) {
    const { data, error } = await sb.from("historias_clinicas")
      .select("*").eq("id", id).single();
    if (error) { toast("Error: " + error.message, "error"); return; }
    historiaId = id;
    $("#formTitulo").textContent = "Historia de " + (data.paciente_nombre || "(sin nombre)");
    renderFormulario(data.datos || {});
    mostrarVista("formulario");
  }

  async function guardarHistoria() {
    const datos = leerFormulario();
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

    Editor.init();
    await cargarFormato();
    renderFormulario({});
    cargarHistorias();
  }

  document.addEventListener("DOMContentLoaded", init);

  return { nuevaHistoria, abrirHistoria, eliminarHistoria };
})();
