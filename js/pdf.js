const Pdf = (() => {
  let url = null;
  function finPagina(canvas, inicio, alto) {
    const limite = Math.min(canvas.height, inicio + alto);
    if (limite === canvas.height) return limite;
    const margen = Math.min(Math.round(alto * 0.08), limite - inicio - 1);
    const pixeles = canvas.getContext("2d").getImageData(0, limite - margen, canvas.width, margen).data;
    for (let fila = margen - 1; fila >= 0; fila--) {
      let oscuros = 0;
      for (let x = 0; x < canvas.width; x += 3) {
        const i = (fila * canvas.width + x) * 4;
        if (pixeles[i] < 220 || pixeles[i + 1] < 220 || pixeles[i + 2] < 220) oscuros++;
      }
      if (oscuros <= canvas.width / 3 * 0.02) return limite - margen + fila + 1;
    }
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
      const canvas = await html2canvas(hoja, {
        scale: 1.5, backgroundColor: "#fff", width: 816, windowWidth: 1200,
        onclone: doc => {
          const clone = doc.getElementById(hoja.id);
          const report = clone.closest("#resultadoInformes");
          if (report) Object.assign(report.style, { transform: "none", margin: "0", width: "816px" });
          Object.assign(clone.style, { transform: "none", margin: "0", boxShadow: "none", width: "816px" });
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
      for (let y = 0; y < canvas.height;) {
        const fin = finPagina(canvas, y, pageHeight);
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
