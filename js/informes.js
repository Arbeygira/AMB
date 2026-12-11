const Informes = (() => {
  const esc = Editor.esc;
  const $ = id => document.getElementById(id);
  const ORIGENES = {
    nombre: "Paciente", documento: "Documento", fecha_consulta: "Fecha de atención",
    resumen: "Resumen de atención", fotos: "Fotos de atención", motivo: "Motivo de consulta",
    enfermedad_actual: "Enfermedad actual", diagnostico: "Diagnóstico", plan: "Plan de manejo",
    profesional: "Profesional", empresa: "Empresa", rango: "Rango de fechas"
  };
  const DEFAULT = [
    { id: "titulo_informe", label: "INFORME DE ATENCIÓN", type: "title", x: 24, y: 24, w: 768, h: 40 },
    { id: "empresa", label: "Empresa", type: "text", origen: "empresa", x: 24, y: 80, w: 768, h: 56 },
    { id: "paciente", label: "Paciente", type: "text", origen: "nombre", x: 24, y: 152, w: 496, h: 56 },
    { id: "fecha", label: "Fecha de atención", type: "text", origen: "fecha_consulta", x: 536, y: 152, w: 256, h: 56 },
    { id: "documento", label: "Documento", type: "text", origen: "documento", x: 24, y: 224, w: 300, h: 56 },
    { id: "rango", label: "Período del informe", type: "text", origen: "rango", x: 340, y: 224, w: 452, h: 56 },
    { id: "resumen", label: "Resumen de la atención", type: "textarea", origen: "resumen", x: 24, y: 296, w: 768, h: 280 },
    { id: "fotos", label: "Registro fotográfico", type: "foto", origen: "fotos", x: 24, y: 592, w: 768, h: 360 }
  ];
  let formatos = [];
  let registros = [];
  let contexto = null;
  let cargado = false;
  let consulta = 0;

  function predeterminado() { return JSON.parse(JSON.stringify(DEFAULT)); }
  function seleccionado() { return formatos.find(f => f.id === $("selInforme").value) || formatos[0]; }
  function setFormatos(lista) {
    const id = $("selInforme").value;
    formatos = lista;
    $("selInforme").innerHTML = formatos.map(f => `<option value="${esc(f.id)}">${esc(f.nombre)}</option>`).join("");
    if (formatos.some(f => f.id === id)) $("selInforme").value = id;
  }
  async function cargarFormatos() {
    if (cargado) return;
    const actual = consulta;
    const { data, error } = await sb.from("informes_formatos").select("id, layout").order("id");
    if (actual !== consulta) return;
    if (error) throw new Error("No se pudieron cargar los diseños de informes: " + error.message + ". Verifica la actualización 04.");
    setFormatos(data.length ? data.map(f => ({ id: f.id, nombre: f.layout.nombre, campos: f.layout.campos, portada: f.layout.portada, secciones: f.layout.secciones || [] })) :
      [{ id: "informe_principal", nombre: "Informe de atención", campos: predeterminado() }]);
    cargado = true;
  }
  function descartarResultado() {
    consulta++;
    registros = [];
    contexto = null;
    $("resultadoInformes").replaceChildren();
    $("btnPdfInforme").disabled = true;
    if (typeof Personal !== "undefined") $("gestionPersonal").classList.add("hidden");
  }
  function limpiar() {
    cargado = false;
    formatos = [];
    descartarResultado();
    $("selInforme").replaceChildren();
    $("estadoInformes").textContent = "";
    $("incluirAtenciones").checked = true;
    if (typeof Portada !== "undefined") Portada.limpiar();
    if (typeof Personal !== "undefined") Personal.limpiar();
  }
  function fecha(valor) {
    return /^\d{4}-\d{2}-\d{2}$/.test(valor || "") ? valor.split("-").reverse().join("/") : valor || "";
  }
  function datosInforme(historia) {
    const d = historia.datos || {};
    return {
      ...d,
      nombre: historia.paciente_nombre || d.nombre || "",
      documento: historia.paciente_documento || d.documento || "",
      fecha_consulta: fecha(d.fecha_consulta),
      empresa: contexto.empresa,
      ...Empresa.valores(contexto.empresa, contexto.detalles),
      rango: `${fecha(contexto.desde)} - ${fecha(contexto.hasta)}`,
      resumen: ["motivo", "plan"]
        .filter(k => d[k]).map(k => `${ORIGENES[k]}: ${d[k]}`).join("\n\n") || "Sin motivo de consulta ni plan de manejo registrados.",
      fotos: Object.values(d).filter(Array.isArray).flat()
        .filter(f => typeof f === "string" && /^data:image\/(?:png|jpeg|webp);base64,/.test(f))
    };
  }
  function crearCampo(campo, datos) {
    const div = document.createElement("div");
    div.className = "campo tipo-" + (Empresa.esOrigen(campo.origen) ? "text" : campo.type);
    div.dataset.campoLayout = campo.id;
    Object.assign(div.style, { left: campo.x + "px", top: campo.y + "px", width: campo.w + "px", height: campo.h + "px" });
    if (!campo.origen) {
      // Titulos, logo y pie fijos utilizan el mismo renderizador que las historias.
      div.innerHTML = Editor.contenidoCampo(campo, true);
      div.querySelectorAll("input,select,textarea").forEach(el => { el.disabled = true; });
      return div;
    }
    const label = document.createElement("label");
    label.textContent = campo.label;
    div.appendChild(label);
    const valor = datos[campo.origen];
    if (Empresa.esOrigen(campo.origen)) {
      div.appendChild(Empresa.contenido(valor));
      return div;
    }
    const contenido = document.createElement("div");
    contenido.className = "informe-valor";
    if (Array.isArray(valor)) {
      contenido.classList.add("informe-fotos");
      const columnas = Math.max(1, Math.ceil(Math.sqrt(valor.length * campo.w / Math.max(1, campo.h - 24))));
      if (campo.fotoTamano) {
        const tamano = Math.max(48, Math.min(768, campo.fotoTamano, campo.w - 16));
        contenido.style.gridTemplateColumns = `repeat(auto-fill, ${tamano}px)`;
        contenido.style.gridAutoRows = tamano + "px";
      } else {
        contenido.style.gridTemplateColumns = `repeat(${columnas}, minmax(0, 1fr))`;
        contenido.style.gridTemplateRows = `repeat(${Math.max(1, Math.ceil(valor.length / columnas))}, minmax(0, 1fr))`;
      }
      if (!valor.length) contenido.textContent = "Sin fotos registradas.";
      valor.forEach(src => {
        const img = document.createElement("img");
        img.src = src;
        img.alt = "Foto de la atención";
        contenido.appendChild(img);
      });
    } else contenido.textContent = typeof valor === "boolean" ? (valor ? "Sí" : "No") : String(valor ?? "");
    div.appendChild(contenido);
    return div;
  }
  function render() {
    const root = $("resultadoInformes");
    root.replaceChildren();
    const formato = seleccionado();
    if (!contexto || !formato) {
      if (typeof Personal !== "undefined") $("gestionPersonal").classList.add("hidden");
      return;
    }
    if (typeof Portada !== "undefined") Portada.render(root, formato, render, Empresa.valores(contexto.empresa, contexto.detalles));
    let errorPersonal = "";
    if (typeof Personal !== "undefined") {
      Personal.inicializar(formato);
      Personal.controles(formato, true, render);
      try {
        Personal.validar(formato);
        Personal.render(root, formato, Empresa.valores(contexto.empresa, contexto.detalles), render);
      } catch (error) { errorPersonal = error.message; }
    }
    let atencionExtensa = false;
    registros.forEach(historia => {
      const datos = datosInforme(historia);
      const secciones = [{ id: "principal", campos: formato.campos },
        ...(formato.secciones || []).filter(s => s.tipo === "atencion")];
      secciones.forEach(seccion => {
        const sheet = document.createElement("section");
        sheet.id = "informe_atencion_" + historia.id + "_" + seccion.id;
        sheet.className = "sheet informe-hoja";
        sheet.style.height = Math.ceil(Math.max(1056, ...seccion.campos.map(c => c.y + c.h + 24)) / 1056) * 1056 + "px";
        seccion.campos.forEach(c => {
          const condicion = seccion.campos.find(f => f.id === c.visible_si);
          if (c.visible_si && !datos[condicion?.origen]) return;
          sheet.appendChild(crearCampo(c, datos));
        });
        root.appendChild(sheet);
        Editor.ajustarTexto(sheet, seccion.campos);
        if (sheet.offsetHeight > 1056) atencionExtensa = true;
      });
    });
    $("btnPdfInforme").disabled = !root.children.length;
    $("estadoInformes").textContent = contexto.incluirAtenciones
      ? `${registros.length} atención(es) entre ${fecha(contexto.desde)} y ${fecha(contexto.hasta)}.`
      : "Atenciones clínicas desactivadas para este informe.";
    if (errorPersonal) $("estadoInformes").textContent += " " + errorPersonal;
    if (atencionExtensa)
      $("estadoInformes").textContent += " Las atenciones extensas se reducirán para caber en una hoja; revisa su legibilidad en el PDF.";
    if ((typeof Portada !== "undefined" && Portada.recuperados(formato).length) ||
        (typeof Personal !== "undefined" && Personal.recuperados(formato)))
      $("estadoInformes").textContent += " Hay información fuera del diseño; aparece en secciones de recuperación y se conserva al guardar.";
    window.dispatchEvent(new Event("resize"));
    if ([...root.querySelectorAll(".informe-valor:not(.informe-fotos)")].some(el => el.scrollHeight > el.clientHeight + 1))
      $("estadoInformes").textContent += " Hay texto que no cabe: amplía los campos en el diseño antes de exportar PDF.";
  }
  async function buscar(empresa, detalles = null) {
    const desde = $("informeDesde").value, hasta = $("informeHasta").value;
    const incluirAtenciones = $("incluirAtenciones").checked;
    if (!desde || !hasta || desde > hasta) throw new Error("Selecciona un rango de fechas válido (desde no puede ser posterior a hasta).");
    const actual = ++consulta;
    $("estadoInformes").textContent = incluirAtenciones ? "Consultando atenciones…" : "Generando informe…";
    const lista = [];
    try {
      // PostgREST limita las respuestas: paginamos para no truncar el informe.
      for (let inicio = 0; incluirAtenciones; inicio += 100) {
        const { data, error } = await sb.from("historias_clinicas")
          .select("id, paciente_nombre, paciente_documento, datos")
          .gte("datos->>fecha_consulta", desde).lte("datos->>fecha_consulta", hasta)
          .order("datos->>fecha_consulta").order("id").range(inicio, inicio + 99);
        if (actual !== consulta) return;
        if (error) throw new Error("Error consultando atenciones: " + error.message);
        lista.push(...data);
        if (data.length < 100) break;
      }
    } catch (error) {
      if (actual !== consulta) return;
      $("estadoInformes").textContent = contexto
        ? "No se pudo actualizar el informe. Se conserva el resultado anterior."
        : "No se pudo generar el informe.";
      throw error;
    }
    registros = lista;
    contexto = { desde, hasta, empresa, detalles, incluirAtenciones };
    render();
  }
  function actualizarEmpresa(empresa, detalles) {
    if (!contexto) return;
    contexto.empresa = empresa;
    contexto.detalles = detalles;
    render();
  }
  function init() {
    const hoy = new Date();
    const date = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    $("informeDesde").value = date(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    $("informeHasta").value = date(hoy);
    $("selInforme").addEventListener("change", render);
  }
  return { init, limpiar, cargarFormatos, formatos: () => formatos, setFormatos, seleccionado, predeterminado,
    contexto: () => contexto, origenes: ORIGENES, buscar, render, actualizarEmpresa, descartarResultado };
})();
