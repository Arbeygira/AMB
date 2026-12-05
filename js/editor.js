// ===== Editor de formato: arrastre y redimensionado con el mouse =====
// Permite mover cada campo libremente por la hoja, cambiar su tamaño,
// editar etiqueta/tipo y guardar el diseño en Supabase.

const Editor = (() => {
  const GRID = 8; // tamaño de la cuadrícula para alinear
  let layout = [];          // arreglo de campos en edición
  let seleccionado = null;  // id del campo seleccionado
  let drag = null;          // estado del arrastre en curso

  const hoja = () => document.getElementById("hojaEditor");

  // ---------- Renderizado ----------
  function render() {
    const sheet = hoja();
    sheet.innerHTML = "";
    layout.forEach(campo => sheet.appendChild(crearBloque(campo)));
    ajustarAltoHoja(sheet);
    actualizarPanel();
  }

  function ajustarAltoHoja(sheet) {
    const maxY = layout.reduce((m, c) => Math.max(m, c.y + c.h), 0);
    sheet.style.minHeight = Math.max(1056, maxY + 60) + "px";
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
    switch (campo.type) {
      case "title":
        return `<div class="titulo-seccion">${esc(campo.label)}</div>`;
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
    drag = {
      campo, div, modo,
      startX: e.clientX, startY: e.clientY,
      origX: campo.x, origY: campo.y, origW: campo.w, origH: campo.h
    };
    div.classList.add("arrastrando");
    document.addEventListener("mousemove", moverDrag);
    document.addEventListener("mouseup", finalizarDrag);
  }

  function moverDrag(e) {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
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
    sincronizarProps(c);
  }

  function finalizarDrag() {
    if (drag) {
      drag.div.classList.remove("arrastrando");
      ajustarAltoHoja(hoja());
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
    document.getElementById("propOpcionesWrap").classList.toggle("hidden", c.type !== "select");
    sincronizarProps(c);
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
    c.x = num("propX", c.x); c.y = num("propY", c.y);
    c.w = Math.max(64, num("propW", c.w)); c.h = Math.max(28, num("propH", c.h));
    document.getElementById("propOpcionesWrap").classList.toggle("hidden", c.type !== "select");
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

  // ---------- API pública ----------
  function cargar(datos) {
    layout = JSON.parse(JSON.stringify(datos && datos.length ? datos : LAYOUT_DEFAULT));
    seleccionado = null;
    render();
  }

  function obtenerLayout() {
    return JSON.parse(JSON.stringify(layout));
  }

  function init() {
    document.getElementById("btnAgregarCampo").addEventListener("click", agregarCampo);
    document.getElementById("btnEliminarCampo").addEventListener("click", eliminarCampo);
    ["propLabel", "propTipo", "propOpciones", "propX", "propY", "propW", "propH"].forEach(id =>
      document.getElementById(id).addEventListener("change", aplicarProps));
    // clic en zona vacía deselecciona
    hoja().addEventListener("mousedown", e => {
      if (e.target === hoja()) seleccionar(null);
    });
  }

  return { init, cargar, obtenerLayout, contenidoCampo, esc };
})();
