const Pdf = (() => {
  let url = null;
  async function mostrar(sheet) {
    if (!window.html2canvas || !window.jspdf) throw new Error("No se cargaron las herramientas PDF. Recarga la página.");
    await document.fonts.ready;
    const canvas = await html2canvas(sheet, {
      scale: 1.5, backgroundColor: "#fff", width: 816, windowWidth: 1200,
      onclone: doc => {
        const clone = doc.getElementById(sheet.id);
        Object.assign(clone.style, { transform: "none", margin: "0", boxShadow: "none", width: "816px" });
        clone.closest(".view").style.display = "block";
        clone.parentElement.style.overflow = "visible";
        doc.querySelectorAll(".topbar,.login-overlay,.lightbox,dialog").forEach(el => el.remove());
        clone.querySelectorAll(".firma-limpiar,.fotos-acciones,.foto-borrar").forEach(el => el.remove());
        clone.querySelectorAll("input:not([type=checkbox]),textarea,select").forEach(el => {
          const text = doc.createElement("div");
          text.className = "pdf-value";
          text.textContent = el.value;
          el.replaceWith(text);
        });
        clone.querySelectorAll(".fotos-box").forEach(el => { el.style.overflow = "visible"; });
      },
    });
    const pdf = new window.jspdf.jsPDF({ unit: "pt", format: "letter", compress: true });
    const pageHeight = Math.round(canvas.width * 792 / 612);
    for (let y = 0; y < canvas.height; y += pageHeight) {
      const page = document.createElement("canvas");
      page.width = canvas.width;
      page.height = Math.min(pageHeight, canvas.height - y);
      page.getContext("2d").drawImage(canvas, 0, y, canvas.width, page.height, 0, 0, page.width, page.height);
      if (y > 0) pdf.addPage();
      pdf.addImage(page.toDataURL("image/png"), "PNG", 0, 0, 612, page.height * 612 / page.width, undefined, "FAST");
    }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(pdf.output("blob"));
    document.getElementById("pdfFrame").src = url;
    document.getElementById("descargarPdf").href = url;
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
