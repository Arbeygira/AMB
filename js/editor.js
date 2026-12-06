// ===== Editor de formato: arrastre y redimensionado con el mouse =====
// Permite mover cada campo libremente por la hoja, cambiar su tamaño,
// editar etiqueta/tipo y guardar el diseño en Supabase.

const Editor = (() => {
  const GRID = 8; // tamaño de la cuadrícula para alinear
  let layout = [];          // arreglo de campos en edición
  let seleccionado = null;  // id del campo seleccionado
  let drag = null;          // estado del arrastre en curso
  let origenes = null;

  const hoja = () => document.getElementById("hojaEditor");

  // ---------- Renderizado ----------
  function render() {
    const sheet = hoja();
    sheet.innerHTML = "";
    layout.forEach(campo => sheet.appendChild(crearBloque(campo)));
    ajustarAltoHoja(sheet);
    actualizarPanel();
    window.dispatchEvent(new Event("resize")); // recalcula la escala responsive
  }

  function ajustarAltoHoja(sheet) {
    const maxY = layout.reduce((m, c) => Math.max(m, c.y + c.h), 0);
    sheet.style.minHeight = Math.ceil(Math.max(1056, maxY + 24) / 1056) * 1056 + "px";
  }

  function crearBloque(campo) {
    const div = document.createElement("div");
    div.className = "campo tipo-" + campo.type;
    div.dataset.id = campo.id;
    Object.assign(div.style, {
      left: campo.x + "px", top: campo.y + "px",
      width: campo.w + "px", height: campo.h + "px"
    });
    if (campo.id === seleccionado) div.classList.add("seleccionado");
    if (campo.visible_si) {
      div.classList.add("condicional");
      div.title = "Campo condicional: se muestra solo si se marca la casilla asociada";
    }

    div.innerHTML = contenidoCampo(campo, true);

    // Manijas de redimensionado (ancho y alto)
    const hE = document.createElement("div");
    hE.className = "resize-handle";
    const hS = document.createElement("div");
    hS.className = "resize-handle-s";
    div.appendChild(hE);
    div.appendChild(hS);

    div.addEventListener("mousedown", e => iniciarDrag(e, campo, div,
      e.target === hE ? "resize-w" : e.target === hS ? "resize-h" : "move"));
    return div;
  }

  // Genera el HTML interno de un campo (compartido con el formulario real)
  function contenidoCampo(campo, soloVista) {
    const dis = soloVista ? "tabindex=\"-1\"" : "";
    if (soloVista && typeof Empresa !== "undefined" && Empresa.esOrigen(campo.origen))
      return `<label>${esc(campo.label)}</label><div class="informe-valor">${esc(Empresa.origenes[campo.origen])}</div>`;
    switch (campo.type) {
      case "title":
        return `<div class="titulo-seccion">${esc(campo.label)}</div>`;
      case "image":
        return campo.src
          ? `<img class="img-campo" src="${campo.src}" alt="${esc(campo.label)}" />`
          : `<div class="img-placeholder">📷 ${esc(campo.label || "Imagen")}<br><small>Selecciónala y usa «Subir imagen…»</small></div>`;
      case "label":
        return `<div class="texto-estatico">${esc(campo.text || campo.label).replace(/\n/g, "<br>")}</div>`;
      case "firma":
        if (soloVista) {
          return `<label>${esc(campo.label)}</label><div class="firma-placeholder">✍ Área de firma</div>`;
        }
        return `<label>${esc(campo.label)}</label>` +
          `<div class="firma-box">` +
          `<canvas class="firma-canvas" data-campo="${campo.id}"></canvas>` +
          `<button type="button" class="firma-limpiar" title="Borrar firma">✕</button>` +
          `</div>`;
      case "foto":
        if (soloVista) {
          return `<label>${esc(campo.label)}</label><div class="foto-placeholder">📷 Fotos (subir / tomar con cámara)</div>`;
        }
        return `<label>${esc(campo.label)}</label>` +
          `<div class="fotos-box" data-campo="${campo.id}">` +
          `<div class="fotos-acciones">` +
          `<button type="button" class="btn small foto-tomar">📷 Tomar foto</button>` +
          `<button type="button" class="btn small foto-subir">🖼 Subir fotos</button>` +
          `</div>` +
          `<div class="fotos-grid"></div>` +
          `<input type="file" accept="image/*" capture="environment" class="hidden inp-foto-camara" />` +
          `<input type="file" accept="image/*" multiple class="hidden inp-foto-archivo" />` +
          `</div>`;
      case "textarea":
        return `<label>${esc(campo.label)}</label><textarea ${dis} data-campo="${campo.id}"></textarea>`;
      case "select": {
        const ops = (campo.options || []).map(o => `<option>${esc(o)}</option>`).join("");
        return `<label>${esc(campo.label)}</label><select ${dis} data-campo="${campo.id}"><option value=""></option>${ops}</select>`;
      }
      case "checkbox":
        return `<input type="checkbox" ${dis} data-campo="${campo.id}" /><label>${esc(campo.label)}</label>`;
      default:
        return `<label>${esc(campo.label)}</label><input type="${campo.type}" ${dis} data-campo="${campo.id}" />`;
    }
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  // ---------- Arrastre con el mouse ----------
  function iniciarDrag(e, campo, div, modo) {
    e.preventDefault();
    seleccionar(campo.id);
    // factor de escala de la hoja (responsive) para convertir px de pantalla a px de hoja
    const esc = hoja().getBoundingClientRect().width / hoja().offsetWidth || 1;
    drag = {
      campo, div, modo, esc,
      startX: e.clientX, startY: e.clientY,
      origX: campo.x, origY: campo.y, origW: campo.w, origH: campo.h
    };
    div.classList.add("arrastrando");
    document.addEventListener("mousemove", moverDrag);
    document.addEventListener("mouseup", finalizarDrag);
  }

  function moverDrag(e) {
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / drag.esc;
    const dy = (e.clientY - drag.startY) / drag.esc;
    const c = drag.campo;

    if (drag.modo === "move") {
      c.x = snap(Math.max(0, Math.min(816 - c.w, drag.origX + dx)));
      c.y = snap(Math.max(0, drag.origY + dy));
      drag.div.style.left = c.x + "px";
      drag.div.style.top = c.y + "px";
    } else if (drag.modo === "resize-w") {
      c.w = snap(Math.max(64, Math.min(816 - c.x, drag.origW + dx)));
      drag.div.style.width = c.w + "px";
    } else {
      c.h = snap(Math.max(28, drag.origH + dy));
      drag.div.style.height = c.h + "px";
    }
    ajustarAltoHoja(hoja());
    sincronizarProps(c);
  }

  function finalizarDrag() {
    if (drag) {
      drag.div.classList.remove("arrastrando");
      ajustarAltoHoja(hoja());
      window.dispatchEvent(new Event("resize"));
    }
    drag = null;
    document.removeEventListener("mousemove", moverDrag);
    document.removeEventListener("mouseup", finalizarDrag);
  }

  const snap = v => Math.round(v / GRID) * GRID;

  // ---------- Selección y panel de propiedades ----------
  function seleccionar(id) {
    seleccionado = id;
    hoja().querySelectorAll(".campo").forEach(d =>
      d.classList.toggle("seleccionado", d.dataset.id === id));
    document.getElementById("btnEliminarCampo").disabled = !id;
    actualizarPanel();
  }

  function campoSel() {
    return layout.find(c => c.id === seleccionado) || null;
  }

  function actualizarPanel() {
    const c = campoSel();
    document.getElementById("propsVacio").classList.toggle("hidden", !!c);
    document.getElementById("propsForm").classList.toggle("hidden", !c);
    if (!c) return;
    document.getElementById("propLabel").value = c.label;
    document.getElementById("propTipo").value = c.type;
    document.getElementById("propOpciones").value = (c.options || []).join(", ");
    document.getElementById("propTexto").value = c.text || "";
    document.getElementById("propOrigen").value = c.origen || "";
    document.getElementById("propFotoTamano").value = c.fotoTamano || "";
    // Casillas disponibles para condicionar la visibilidad de este campo
    const selCond = document.getElementById("propCondicion");
    selCond.innerHTML = '<option value="">(siempre visible)</option>' +
      layout.filter(f => f.type === "checkbox" && f.id !== c.id)
        .map(f => `<option value="${f.id}">${esc(f.label)}</option>`).join("");
    selCond.value = c.visible_si || "";
    mostrarWraps(c.type);
    sincronizarProps(c);
  }

  function mostrarWraps(tipo) {
    document.getElementById("propOpcionesWrap").classList.toggle("hidden", tipo !== "select");
    document.getElementById("propTextoWrap").classList.toggle("hidden", tipo !== "label");
    document.getElementById("propImagenWrap").classList.toggle("hidden", tipo !== "image");
    document.getElementById("propFotoTamanoWrap").classList.toggle("hidden", tipo !== "foto");
  }

  function sincronizarProps(c) {
    if (c.id !== seleccionado) return;
    document.getElementById("propX").value = c.x;
    document.getElementById("propY").value = c.y;
    document.getElementById("propW").value = c.w;
    document.getElementById("propH").value = c.h;
  }

  function aplicarProps() {
    const c = campoSel();
    if (!c) return;
    c.label = document.getElementById("propLabel").value || c.label;
    c.type = document.getElementById("propTipo").value;
    if (c.type === "select") {
      c.options = document.getElementById("propOpciones").value
        .split(",").map(s => s.trim()).filter(Boolean);
    }
    if (c.type === "label") c.text = document.getElementById("propTexto").value;
    if (c.type === "foto") {
      const tamano = parseInt(document.getElementById("propFotoTamano").value, 10);
      if (Number.isFinite(tamano)) c.fotoTamano = Math.max(48, Math.min(768, tamano));
      else delete c.fotoTamano;
    }
    if (origenes) {
      const origen = document.getElementById("propOrigen").value;
      if (origen) c.origen = origen; else delete c.origen;
      if (typeof Empresa !== "undefined" && Empresa.esOrigen(origen) && !["text", "textarea"].includes(c.type))
        c.type = "text";
    }
    const cond = document.getElementById("propCondicion").value;
    if (cond) c.visible_si = cond; else delete c.visible_si;
    c.x = num("propX", c.x); c.y = num("propY", c.y);
    c.w = Math.max(64, num("propW", c.w)); c.h = Math.max(28, num("propH", c.h));
    mostrarWraps(c.type);
    render();
    seleccionar(c.id);
  }

  const num = (id, def) => {
    const v = parseInt(document.getElementById(id).value, 10);
    return Number.isFinite(v) ? v : def;
  };

  // ---------- Agregar / eliminar campos ----------
  function agregarCampo() {
    const id = "campo_" + Date.now().toString(36);
    const maxY = layout.reduce((m, c) => Math.max(m, c.y + c.h), 0);
    layout.push({ id, label: "Nuevo campo", type: "text", x: 24, y: maxY + 16, w: 320, h: 56 });
    render();
    seleccionar(id);
    const sheet = hoja();
    sheet.parentElement.scrollTop = sheet.scrollHeight;
  }

  function eliminarCampo() {
    if (!seleccionado) return;
    layout = layout.filter(c => c.id !== seleccionado);
    seleccionado = null;
    render();
  }

  // ---------- Carga de imágenes (encabezado / logo) ----------
  // Redimensiona la imagen a máx. 1000px y la guarda como data URL dentro del formato.
  function procesarImagen(file, cb) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const MAX = 1000;
      const factor = Math.min(1, MAX / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * factor);
      canvas.height = Math.round(img.height * factor);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const esPng = file.type === "image/png";
      cb(canvas.toDataURL(esPng ? "image/png" : "image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); cb(null); };
    img.src = url;
  }

  // ---------- API pública ----------
  function cargar(datos, fuentes = null) {
    origenes = fuentes;
    document.getElementById("propOrigenWrap").classList.toggle("hidden", !origenes);
    document.getElementById("propOrigen").innerHTML = '<option value="">Campo manual / contenido fijo (sin origen)</option>' +
      Object.entries(origenes || {}).map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join("");
    layout = JSON.parse(JSON.stringify(datos && (datos.length || origenes) ? datos : LAYOUT_DEFAULT));
    seleccionado = null;
    render();
  }

  function obtenerLayout() {
    return JSON.parse(JSON.stringify(layout));
  }

  function ajustarTexto(sheet, campos) {
    const anteriores = [];
    let fondo = 1056;
    [...campos].sort((a, b) => a.y - b.y || a.x - b.x).forEach(campo => {
      const div = [...sheet.children].find(el => el.dataset.campoLayout === campo.id);
      if (!div) return;
      const desplazamiento = anteriores.reduce((max, anterior) =>
        anterior.fin <= campo.y ? Math.max(max, anterior.desplazamiento + anterior.extra) : max, 0);
      div.style.top = (campo.y + desplazamiento) + "px";
      div.style.height = campo.h + "px";
      const texto = campo.type === "textarea" ? div.querySelector("textarea, .informe-valor:not(.informe-fotos)") :
        campo.type === "foto" || campo.origen === "anexo" ? div.querySelector(".fotos-box, .informe-fotos, .portada-anexos") : null;
      const extra = texto ? Math.max(0, texto.scrollHeight - texto.clientHeight) : 0;
      div.style.height = (campo.h + extra) + "px";
      anteriores.push({ fin: campo.y + campo.h, desplazamiento, extra });
      fondo = Math.max(fondo, campo.y + desplazamiento + campo.h + extra + 24);
    });
    sheet.style.height = Math.ceil(fondo / 1056) * 1056 + "px";
  }

  function init() {
    document.getElementById("btnAgregarCampo").addEventListener("click", agregarCampo);
    document.getElementById("btnEliminarCampo").addEventListener("click", eliminarCampo);
    ["propLabel", "propTipo", "propOpciones", "propTexto", "propCondicion", "propOrigen", "propFotoTamano", "propX", "propY", "propW", "propH"].forEach(id =>
      document.getElementById(id).addEventListener("change", aplicarProps));
    // Subida de imagen para el campo seleccionado
    const inpImagen = document.getElementById("inpImagen");
    document.getElementById("btnSubirImagen").addEventListener("click", () => inpImagen.click());
    inpImagen.addEventListener("change", () => {
      const c = campoSel();
      const file = inpImagen.files[0];
      inpImagen.value = "";
      if (!c || !file) return;
      procesarImagen(file, dataUrl => {
        if (!dataUrl) return;
        c.src = dataUrl;
        render();
        seleccionar(c.id);
      });
    });
    // clic en zona vacía deselecciona
    hoja().addEventListener("mousedown", e => {
      if (e.target === hoja()) seleccionar(null);
    });
  }

  return { init, cargar, obtenerLayout, contenidoCampo, esc, procesarImagen, ajustarTexto };
})();
