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
