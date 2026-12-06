// Portada y datos propios del informe; no modifica historias clinicas.
const Portada = (() => {
  const ORIGENES = {
    evento: "Evento", periodo: "Período", presentacion: "Presentación",
    firma_representante: "Firma del representante", anexo: "Anexo de documentación",
    personalizado: "Campo editable personalizado"
  };
  const DEFAULT = [
    { id: "titulo_portada", type: "title", label: "INFORME DE ATENCIÓN", x: 24, y: 24, w: 768, h: 40 },
    { id: "evento", type: "text", origen: "evento", label: "Evento", x: 24, y: 80, w: 768, h: 56 },
    { id: "periodo", type: "text", origen: "periodo", label: "Período", x: 24, y: 152, w: 768, h: 56 },
    { id: "presentacion", type: "textarea", origen: "presentacion", label: "Presentación", x: 24, y: 224, w: 768, h: 240 },
    { id: "firma_representante", type: "firma", origen: "firma_representante", label: "Firma del representante", x: 24, y: 480, w: 384, h: 128 },
    { id: "anexo_1", type: "foto", origen: "anexo", label: "Anexo de documentación", x: 24, y: 624, w: 768, h: 360 }
  ];
  const limite = 6 * 1024 * 1024;
  let datos = { evento: "", periodo: "", presentacion: "", firma_representante: "", anexos: {}, campos: {} };
  let vistas = new Map();
  let revision = 0;
  let pendientes = 0;
  let cargasFirma = [];
  let editable = false;
  let avisar = () => {};
  const copia = valor => JSON.parse(JSON.stringify(valor));
  const predeterminada = () => copia(DEFAULT);

  function configurar(puede, toast) { editable = puede; avisar = toast; }
  function obtener() { return copia(datos); }
  function limpiar() {
    revision++;
    datos = { evento: "", periodo: "", presentacion: "", firma_representante: "", anexos: {}, campos: {} };
    vistas = new Map();
    cargasFirma = [];
  }
  function leerArchivo(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
      reader.readAsDataURL(file);
    });
  }
  async function paginas(archivo, maximo = 50) {
    if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(archivo.tipo) ||
        typeof archivo.data !== "string" ||
        !archivo.data.startsWith("data:" + archivo.tipo + ";base64,"))
      throw new Error("El anexo tiene un tipo de archivo inválido.");
    if (archivo.tipo !== "application/pdf") {
      if (maximo < 1) throw new Error("El informe supera el límite de 50 páginas de anexos.");
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve; img.onerror = () => reject(new Error("La imagen del anexo no es válida."));
        img.src = archivo.data;
      });
      return [archivo.data];
    }
    if (!window.pdfjsLib) throw new Error("No se cargó el visor PDF. Recarga la página.");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    const bytes = Uint8Array.from(atob(archivo.data.split(",")[1]), c => c.charCodeAt(0));
    const doc = await window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    try {
      if (doc.numPages > 30) throw new Error("El PDF supera el límite de 30 páginas por archivo.");
      if (doc.numPages > maximo) throw new Error("El informe supera el límite de 50 páginas de anexos.");
      const resultado = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 1200 / Math.max(original.width, original.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
        resultado.push(canvas.toDataURL("image/jpeg", 0.88));
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
      return resultado;
    } finally { await doc.destroy(); }
  }
  async function cargar(valor) {
    const actual = ++revision;
    const siguiente = { evento: "", periodo: "", presentacion: "", firma_representante: "",
      ...copia(valor || {}), anexos: copia(valor?.anexos || {}), campos: copia(valor?.campos || {}) };
    if (siguiente.firma_representante &&
        !/^data:image\/(?:png|jpeg|webp);base64,/.test(siguiente.firma_representante))
      throw new Error("La firma guardada no es una imagen válida.");
    const nuevas = new Map();
    let cantidad = 0;
    for (const archivos of Object.values(siguiente.anexos)) {
      for (const archivo of archivos) {
        const vista = await paginas(archivo, 50 - cantidad);
        cantidad += vista.length;
        nuevas.set(archivo.id, vista);
      }
    }
    if (actual !== revision) return false;
    datos = siguiente;
    vistas = nuevas;
    return true;
  }
  async function adjuntar(campo, files, actualizar) {
    if (pendientes) { avisar("Espera a que termine la carga anterior.", "error"); return; }
    const actual = revision;
    pendientes++;
    try {
      const existentes = Object.values(datos.anexos).flat();
      let total = existentes.reduce((n, a) => n + a.data.length, 0);
      const nuevos = [];
      const previews = new Map();
      let cantidad = [...vistas.values()].reduce((n, v) => n + v.length, 0);
      for (const file of files) {
        if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(file.type))
          throw new Error("Solo se admiten PDF e imágenes JPG, PNG o WebP.");
        if (file.size > limite) throw new Error("Los anexos superan el límite conjunto de 6 MB.");
        const data = await leerArchivo(file);
        total += data.length;
        if (total > limite * 4 / 3) throw new Error("Los anexos superan el límite conjunto de 6 MB.");
        const archivo = { id: crypto.randomUUID(), nombre: file.name, tipo: file.type, data };
        const vista = await paginas(archivo, 50 - cantidad);
        cantidad += vista.length;
        previews.set(archivo.id, vista);
        nuevos.push(archivo);
      }
      if (actual !== revision) return;
      datos.anexos[campo.id] = (datos.anexos[campo.id] || []).concat(nuevos);
      previews.forEach((v, k) => vistas.set(k, v));
      actualizar();
    } catch (error) { if (actual === revision) avisar("No se pudo adjuntar: " + error.message, "error"); }
    finally { pendientes--; }
  }

  function campoPortada(campo, continuaciones, actualizar, empresa) {
    const div = document.createElement("div");
    div.className = "campo tipo-" + (Empresa.esOrigen(campo.origen) ? "text" : campo.type);
    div.dataset.campoLayout = campo.id;
    Object.assign(div.style, { left: campo.x + "px", top: campo.y + "px", width: campo.w + "px", height: campo.h + "px" });
    if (!campo.origen) { div.innerHTML = Editor.contenidoCampo(campo, true); return div; }
    const label = document.createElement("label");
    label.textContent = campo.label;
    div.appendChild(label);
    if (Empresa.esOrigen(campo.origen)) {
      div.appendChild(Empresa.contenido(empresa?.[campo.origen]));
    } else if (["evento", "periodo", "presentacion", "personalizado"].includes(campo.origen)) {
      const el = document.createElement(campo.origen === "presentacion" || campo.type === "textarea" ? "textarea" : "input");
      el.setAttribute("aria-label", campo.label);
      el.value = campo.origen === "personalizado" ? (datos.campos[campo.id] || "") : (datos[campo.origen] || "");
      el.disabled = !editable;
      el.addEventListener("input", () => {
        if (campo.origen === "personalizado") datos.campos[campo.id] = el.value;
        else datos[campo.origen] = el.value;
        if (el.tagName === "TEXTAREA") {
          const sheet = div.parentElement;
          Editor.ajustarTexto(sheet, sheet._campos);
          window.dispatchEvent(new Event("resize"));
        }
      });
      div.appendChild(el);
    } else if (campo.origen === "firma_representante") {
      const box = document.createElement("div");
      box.className = "firma-box";
      const canvas = document.createElement("canvas");
      canvas.className = "firma-canvas";
      canvas.setAttribute("aria-label", campo.label);
      canvas.width = Math.max(64, campo.w);
      canvas.height = Math.max(40, campo.h - 24);
      box.appendChild(canvas);
      div.appendChild(box);
      const ctx = canvas.getContext("2d");
      ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
      const img = new Image();
      let firmaLista = !datos.firma_representante;
      if (!firmaLista) {
        const carga = new Promise((resolve, reject) => {
          img.onload = () => { ctx.drawImage(img, 0, 0, canvas.width, canvas.height); firmaLista = true; resolve(); };
          img.onerror = () => reject(new Error("No se pudo cargar la imagen de la firma."));
        }).catch(error => error);
        cargasFirma.push(carga);
        img.src = datos.firma_representante;
      }
      let dibujando = false;
      function pos(e) {
        const r = canvas.getBoundingClientRect();
        return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
      }
      canvas.addEventListener("pointerdown", e => {
        if (!editable) return;
        if (!firmaLista) { avisar("Espera a que termine de cargar la firma.", "error"); return; }
        e.preventDefault(); canvas.setPointerCapture(e.pointerId); dibujando = true;
        const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.1, y); ctx.stroke();
        datos.firma_representante = canvas.toDataURL("image/png");
      });
      canvas.addEventListener("pointermove", e => {
        if (!dibujando) return;
        const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke();
        datos.firma_representante = canvas.toDataURL("image/png");
      });
      ["pointerup", "pointercancel"].forEach(evento => canvas.addEventListener(evento, () => { dibujando = false; }));
      if (editable) {
        const controles = document.createElement("div");
        controles.className = "portada-controles";
        const subir = document.createElement("input");
        subir.type = "file"; subir.accept = "image/png,image/jpeg,image/webp";
        subir.setAttribute("aria-label", "Subir " + campo.label);
        subir.addEventListener("change", async () => {
          if (pendientes) { avisar("Espera a que termine la carga anterior.", "error"); return; }
          const actual = revision;
          const archivo = subir.files[0];
          if (!archivo) return;
          if (!["image/png", "image/jpeg", "image/webp"].includes(archivo.type) || archivo.size > limite) {
            avisar("La firma debe ser una imagen JPG, PNG o WebP de máximo 6 MB.", "error"); return;
          }
          pendientes++;
          try {
            const data = await leerArchivo(archivo);
            await paginas({ tipo: archivo.type, data }, 1);
            if (actual === revision) { datos.firma_representante = data; actualizar(); }
          }
          catch (error) { avisar(error.message, "error"); }
          finally { pendientes--; }
        });
        const borrar = document.createElement("button");
        borrar.type = "button"; borrar.textContent = "Borrar firma";
        borrar.addEventListener("click", () => { datos.firma_representante = ""; actualizar(); });
        controles.append(subir, borrar); div.appendChild(controles);
      }
    } else if (campo.origen === "anexo") {
      const archivos = datos.anexos[campo.id] || [];
      const imagenes = archivos.flatMap(a => vistas.get(a.id) || []);
      if (imagenes.length) {
        const img = document.createElement("img");
        img.className = "portada-anexo";
        img.src = imagenes[0]; img.alt = "Primera página del anexo";
        div.appendChild(img);
        archivos.forEach(archivo => {
          (vistas.get(archivo.id) || []).forEach(src => continuaciones.push({ src, label: campo.label }));
        });
      }
      if (editable) {
        const controles = document.createElement("div");
        controles.className = "portada-controles";
        const subir = document.createElement("input");
        subir.type = "file"; subir.multiple = true; subir.accept = "application/pdf,image/png,image/jpeg,image/webp";
        subir.setAttribute("aria-label", "Subir " + campo.label);
        subir.addEventListener("change", () => adjuntar(campo, [...subir.files], actualizar));
        controles.appendChild(subir);
        archivos.forEach(archivo => {
          const borrar = document.createElement("button");
          borrar.type = "button"; borrar.textContent = "Quitar " + archivo.nombre;
          borrar.addEventListener("click", () => {
            datos.anexos[campo.id] = datos.anexos[campo.id].filter(a => a.id !== archivo.id);
            vistas.delete(archivo.id); actualizar();
          });
          controles.appendChild(borrar);
        });
        div.appendChild(controles);
      }
    }
    return div;
  }

  function render(root, formato, actualizar, empresa) {
    cargasFirma = [];
    const continuaciones = [];
    const secciones = [{ id: "principal", campos: formato.portada || predeterminada() },
      ...(formato.secciones || []).filter(s => s.tipo === "portada")];
    secciones.forEach(seccion => {
      const sheet = document.createElement("section");
      sheet.id = seccion.id === "principal" ? "informe_portada" : "informe_portada_" + seccion.id;
      sheet.className = "sheet informe-hoja informe-portada";
      sheet._campos = seccion.campos;
      sheet.style.height = Math.ceil(Math.max(1056, ...seccion.campos.map(c => c.y + c.h + 24)) / 1056) * 1056 + "px";
      [...seccion.campos].sort((a, b) => a.y - b.y || a.x - b.x)
        .forEach(campo => sheet.appendChild(campoPortada(campo, continuaciones, actualizar, empresa)));
      root.appendChild(sheet);
      Editor.ajustarTexto(sheet, seccion.campos);
    });
    continuaciones.forEach((pagina, i) => {
      const hoja = document.createElement("section");
      hoja.id = "informe_anexo_" + i; hoja.className = "sheet informe-hoja portada-pagina-anexo";
      const img = document.createElement("img"); img.src = pagina.src; img.alt = pagina.label;
      hoja.appendChild(img); root.appendChild(hoja);
    });
  }
  async function esperarFirma() {
    const resultados = await Promise.all(cargasFirma);
    const error = resultados.find(r => r instanceof Error);
    if (error) throw error;
  }
  function validar(formato) {
    const campos = (formato.portada || predeterminada()).concat(
      ...(formato.secciones || []).filter(s => s.tipo === "portada").map(s => s.campos));
    const origenes = new Set(campos.map(c => c.origen));
    if (["evento", "periodo", "presentacion", "firma_representante"].some(id => datos[id] && !origenes.has(id)))
      throw new Error("Hay información de portada que no aparece en este diseño. Restablece sus campos antes de exportar.");
    const ids = new Set(campos.filter(c => c.origen === "anexo").map(c => c.id));
    if (Object.entries(datos.anexos).some(([id, archivos]) => archivos.length && !ids.has(id)))
      throw new Error("Hay anexos que no tienen un campo en este diseño. Restablece el campo de anexo antes de exportar.");
    const personalizados = new Set(campos.filter(c => c.origen === "personalizado").map(c => c.id));
    if (Object.entries(datos.campos).some(([id, valor]) => valor && !personalizados.has(id)))
      throw new Error("Hay campos personalizados que no aparecen en este diseño. Restáuralos antes de exportar.");
  }
  return { configurar, obtener, limpiar, cargar, render, predeterminada, origenes: ORIGENES,
    ocupada: () => pendientes > 0, esperarFirma, validar };
})();
