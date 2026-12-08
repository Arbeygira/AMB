const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function finPagina() {
  const fuente = fs.readFileSync(path.join(__dirname, "..", "js", "pdf.js"), "utf8")
    .replace("return { mostrar, cerrar };", "return { mostrar, cerrar, finPagina };");
  const context = vm.createContext({});
  vm.runInContext(fuente, context);
  return vm.runInContext("Pdf.finPagina", context);
}

function canvas(oscuro = false) {
  return { width: 100, height: 300, getContext: () => ({
    getImageData: (_x, _y, ancho, alto) => ({
      data: new Uint8ClampedArray(ancho * alto * 4).fill(oscuro ? 0 : 255)
    })
  }) };
}

test("evita dividir imágenes superpuestas aunque estén en distinto orden", () => {
  const cortar = finPagina();
  const fin = cortar(canvas(), 0, 100, [{ top: 60, bottom: 90 }, { top: 80, bottom: 120 }]);
  assert.ok(fin <= 60);
});

test("rechaza páginas sin corte seguro o con imágenes mayores que la página", () => {
  const cortar = finPagina();
  assert.throws(() => cortar(canvas(), 0, 100, [{ top: 0, bottom: 110 }]), /demasiado alto/);
  assert.throws(() => cortar(canvas(true), 0, 100, []), /espacio seguro/);
});

function visor(movil, conPdfjs = true) {
  const elementos = {};
  const eventosVentana = {};
  const renderizadas = [];
  const revocadas = [];
  let destruido = false;
  class Elemento {
    constructor() {
      this.style = {}; this.children = []; this.eventos = {}; this.clientWidth = 400;
      this.classList = { toggle: (nombre, valor) => { this[nombre] = valor; } };
    }
    addEventListener(nombre, fn) { this.eventos[nombre] = fn; }
    replaceChildren(...hijos) { this.children = hijos; }
    removeAttribute(nombre) { delete this[nombre]; }
    setAttribute(nombre, valor) { this[nombre] = valor; }
    showModal() { this.open = true; }
    getContext() { return { drawImage() {} }; }
    toDataURL() { return "data:image/png;base64,AA=="; }
  }
  const get = id => elementos[id] ||= new Elemento();
  const doc = { numPages: 2, async getPage(numero) {
    return {
      getViewport: ({ scale }) => ({ width: 612 * scale, height: 792 * scale }),
      render: () => { renderizadas.push(numero); return { promise: Promise.resolve(), cancel() {} }; },
      cleanup() {}
    };
  } };
  const pdfjsLib = conPdfjs ? {
    GlobalWorkerOptions: {},
    getDocument: () => ({ promise: Promise.resolve(doc), destroy: async () => { destruido = true; } })
  } : undefined;
  const html2canvas = async () => ({ width: 816, height: 1056, toDataURL: () => "data:image/png;base64,AA==" });
  class JsPdf {
    addImage() {}
    addPage() {}
    output() { return new Blob(["pdf"]); }
  }
  const context = vm.createContext({
    document: { getElementById: get, createElement: () => new Elemento(), fonts: { ready: Promise.resolve() } },
    window: { html2canvas, jspdf: { jsPDF: JsPdf }, pdfjsLib, devicePixelRatio: 2,
      matchMedia: () => ({ matches: movil }), addEventListener: (nombre, fn) => { eventosVentana[nombre] = fn; } },
    html2canvas, Blob, Uint8Array, console,
    URL: { createObjectURL: () => "blob:pdf-prueba", revokeObjectURL: valor => revocadas.push(valor) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "pdf.js"), "utf8"), context);
  return { pdf: vm.runInContext("Pdf", context), get, renderizadas, revocadas,
    destruido: () => destruido };
}

test("en móvil muestra páginas, permite zoom y libera el PDF al cerrar", async () => {
  const { pdf, get, renderizadas, revocadas, destruido } = visor(true);
  await pdf.mostrar({ id: "hojaFormulario", getBoundingClientRect: () => ({ width: 816 }) });
  assert.equal(get("visorPdf").open, true);
  assert.equal(get("pdfFrame").hidden, true);
  assert.equal(get("pdfMovil").hidden, false);
  assert.equal(get("pdfPagina").textContent, "Página 1 de 2");
  assert.equal(get("pdfLienzo").children.length, 1);
  get("pdfSiguiente").eventos.click();
  await new Promise(setImmediate);
  assert.equal(get("pdfPagina").textContent, "Página 2 de 2");
  assert.deepEqual(renderizadas, [1, 2]);
  const anterior = get("pdfLienzo").children[0].width;
  get("pdfAmpliar").eventos.click();
  await new Promise(setImmediate);
  assert.ok(get("pdfLienzo").children[0].width > anterior);
  assert.equal(get("descargarPdf").href, "blob:pdf-prueba");
  pdf.cerrar();
  assert.equal(get("pdfLienzo").children.length, 0);
  assert.deepEqual(revocadas, ["blob:pdf-prueba"]);
  assert.equal(destruido(), true);
});

test("en escritorio conserva el visor original y en móvil informa si falta PDF.js", async () => {
  const escritorio = visor(false, false);
  await escritorio.pdf.mostrar({ id: "hojaFormulario", getBoundingClientRect: () => ({ width: 816 }) });
  assert.equal(escritorio.get("pdfFrame").src, "blob:pdf-prueba");
  assert.equal(escritorio.get("pdfMovil").hidden, true);
  const movil = visor(true, false);
  await movil.pdf.mostrar({ id: "resultadoInformes", children: [{ id: "pagina", getBoundingClientRect: () => ({ width: 816 }) }] });
  assert.match(movil.get("pdfEstado").textContent, /No se pudo abrir el visor/);
  assert.equal(movil.get("descargarPdf").download, "informe-atencion.pdf");
});
