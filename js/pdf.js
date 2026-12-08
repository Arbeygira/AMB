const Pdf = (() => {
  let url = null;
  function finPagina(canvas, inicio, alto, imagenes = null) {
    const limite = Math.min(canvas.height, inicio + alto);
    if (limite === canvas.height) return limite;
    let corte = limite;
    if (imagenes) {
      let anterior;
      do {
        anterior = corte;
        for (const imagen of imagenes) {
          if (imagen.top < corte && imagen.bottom > corte) {
            if (imagen.top <= inicio + 1) throw new Error("Un elemento es demasiado alto para una página. Reduce su tamaño en el diseño.");
            corte = Math.floor(imagen.top);
          }
        }
      } while (corte < anterior);
    }
    const margen = imagenes ? corte - inicio - 1 : Math.min(Math.round(alto * 0.08), limite - inicio - 1);
    if (margen < 1) throw new Error("No se encontró un espacio seguro para dividir el informe.");
    const pixeles = canvas.getContext("2d").getImageData(0, corte - margen, canvas.width, margen).data;
    for (let fila = margen - 1; fila >= 0; fila--) {
      let oscuros = 0;
      for (let x = 0; x < canvas.width; x += 3) {
        const i = (fila * canvas.width + x) * 4;
        if (pixeles[i] < 220 || pixeles[i + 1] < 220 || pixeles[i + 2] < 220) oscuros++;
      }
      if (oscuros <= canvas.width / 3 * (imagenes ? 0.005 : 0.02)) {
        const fin = corte - margen + fila + 1;
        if (!imagenes || !imagenes.some(imagen => imagen.top < fin && imagen.bottom > fin)) return fin;
      }
    }
    if (imagenes) throw new Error("No se encontró un espacio seguro entre el texto y las imágenes para dividir el informe. Ajusta el diseño.");
    return limite;
  }
  async function mostrar(sheet) {
    if (!window.html2canvas || !window.jspdf) throw new Error("No se cargaron las herramientas PDF. Recarga la página.");
    await document.fonts.ready;
    const hojas = sheet.id === "resultadoInformes" ? [...sheet.children] : [sheet];
    if (!hojas.length) throw new Error("No hay páginas para exportar.");
    const pdf = new window.jspdf.jsPDF({ unit: "pt", format: "letter", compress: true });
    let primera = true;
    // Captura cada atencion por separado para no exceder el limite de altura de canvas.
    for (const hoja of hojas) {
      const atencion = hoja.id.startsWith("informe_atencion_");
      const altoContenido = atencion ? Math.max(1056, ...[...hoja.children]
        .filter(el => el.style.display !== "none")
        .map(el => el.offsetTop + el.offsetHeight + 24)) : null;
      const rect = hoja.getBoundingClientRect();
      const factor = rect.width / 816 || 1;
      const imagenes = atencion ? [...hoja.querySelectorAll("img")].filter(img => img.getClientRects().length)
        .map(img => {
          const r = img.getBoundingClientRect();
          return { top: (r.top - rect.top) / factor * 1.5, bottom: (r.bottom - rect.top) / factor * 1.5 };
        }) : null;
      if (atencion) {
        const textos = document.createTreeWalker(hoja, NodeFilter.SHOW_TEXT);
        while (textos.nextNode()) {
          if (!textos.currentNode.textContent.trim()) continue;
          const rango = document.createRange();
          rango.selectNodeContents(textos.currentNode);
          for (const r of rango.getClientRects()) {
            if (r.width && r.height) imagenes.push({
              top: Math.max(0, (r.top - rect.top) / factor * 1.5 - 2),
              bottom: (r.bottom - rect.top) / factor * 1.5 + 2
            });
          }
        }
      }
      const canvas = await html2canvas(hoja, {
        scale: 1.5, backgroundColor: "#fff", width: 816, windowWidth: 1200,
        ...(atencion ? { height: altoContenido } : {}),
        onclone: doc => {
          const clone = doc.getElementById(hoja.id);
          const report = clone.closest("#resultadoInformes");
          if (report) Object.assign(report.style, { transform: "none", margin: "0", width: "816px" });
          Object.assign(clone.style, { transform: "none", margin: "0", boxShadow: "none", width: "816px" });
          if (atencion) Object.assign(clone.style, { height: altoContenido + "px", minHeight: "0" });
          clone.closest(".view").style.display = "block";
          clone.parentElement.style.overflow = "visible";
          doc.querySelectorAll(".topbar,.site-footer,.login-overlay,.lightbox,dialog").forEach(el => el.remove());
          clone.querySelectorAll(".firma-limpiar,.fotos-acciones,.foto-borrar,.portada-controles").forEach(el => el.remove());
          clone.querySelectorAll("input:not([type=checkbox]):not([type=file]),textarea,select").forEach(el => {
            const text = doc.createElement("div");
            text.className = "pdf-value";
            text.textContent = el.value;
            el.replaceWith(text);
          });
          clone.querySelectorAll(".fotos-box").forEach(el => { el.style.overflow = "visible"; });
        },
      });
      const pageHeight = Math.round(canvas.width * 792 / 612);
      if (atencion && canvas.height <= pageHeight * 1.15) {
        if (!primera) pdf.addPage();
        primera = false;
        const ancho = Math.min(612, 792 * canvas.width / canvas.height);
        pdf.addImage(canvas.toDataURL("image/png"), "PNG", (612 - ancho) / 2, 0,
          ancho, canvas.height * ancho / canvas.width, undefined, "FAST");
        canvas.width = canvas.height = 0;
        continue;
      }
      for (let y = 0; y < canvas.height;) {
        const fin = finPagina(canvas, y, pageHeight, imagenes);
        const page = document.createElement("canvas");
        page.width = canvas.width;
        page.height = fin - y;
        page.getContext("2d").drawImage(canvas, 0, y, canvas.width, page.height, 0, 0, page.width, page.height);
        if (!primera) pdf.addPage();
        primera = false;
        pdf.addImage(page.toDataURL("image/png"), "PNG", 0, 0, 612, page.height * 612 / page.width, undefined, "FAST");
        y = fin;
      }
      canvas.width = canvas.height = 0;
    }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(pdf.output("blob"));
    document.getElementById("pdfFrame").src = url;
    document.getElementById("descargarPdf").href = url;
    document.getElementById("descargarPdf").download = sheet.id === "resultadoInformes" ? "informe-atencion.pdf" : "historia-clinica.pdf";
    document.getElementById("pdfFrame").title = sheet.id === "resultadoInformes" ? "Informe de atención en PDF" : "Historia clínica en PDF";
    document.getElementById("visorPdf").showModal();
  }
  function cerrar() {
    document.getElementById("pdfFrame").removeAttribute("src");
    document.getElementById("descargarPdf").removeAttribute("href");
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  return { mostrar, cerrar };
})();
