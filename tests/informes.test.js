const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function entorno(historias) {
  class Elemento {
    constructor() {
      this.children = [];
      this.style = {};
      this.value = "";
      this.classList = { add() {} };
      this.dataset = {};
    }
    appendChild(el) { this.children.push(el); }
    replaceChildren() { this.children = []; }
    querySelectorAll() { return []; }
  }
  const elementos = Object.fromEntries([
    "selInforme", "resultadoInformes", "estadoInformes", "btnPdfInforme", "informeDesde", "informeHasta"
  ].map(id => [id, new Elemento()]));
  elementos.informeDesde.value = "2026-04-01";
  elementos.informeHasta.value = "2026-04-30";
  const db = { llamadas: [], error: null, pendiente: null };
  const context = vm.createContext({
    document: { getElementById: id => elementos[id], createElement: () => new Elemento() },
    window: { dispatchEvent() {} }, Event: class {},
    sb: { from(tabla) {
      const consulta = { tabla, filtros: [], inicio: 0, fin: Infinity,
        select() { return this; }, order() { return this; },
        gte(campo, valor) { this.filtros.push([campo, valor, "gte"]); return this; },
        lte(campo, valor) { this.filtros.push([campo, valor, "lte"]); return this; },
        range(inicio, fin) { this.inicio = inicio; this.fin = fin; return this; },
        then(resolve, reject) {
          db.llamadas.push(this);
          const data = (tabla === "informes_formatos" ? [] : historias).filter(h =>
            this.filtros.every(([campo, valor, op]) => {
              assert.equal(campo, "datos->>fecha_consulta");
              return op === "gte" ? h.datos.fecha_consulta >= valor : h.datos.fecha_consulta <= valor;
            })).slice(this.inicio, this.fin + 1);
          return Promise.resolve(db.pendiente || { data, error: db.error }).then(resolve, reject);
        }
      };
      return consulta;
    } }
  });
  for (const archivo of ["editor.js", "empresa.js", "informes.js"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", archivo), "utf8"), context);
  return { informes: vm.runInContext("Informes", context), elementos, db };
}

const historia = (id, fecha) => ({
  id, paciente_nombre: "Paciente de prueba", paciente_documento: "TEST",
  creado_en: "2020-01-01",
  datos: { fecha_consulta: fecha, motivo: "Evaluación APH", diagnostico: "Diagnóstico registrado",
    fotos_aph: ["data:image/png;base64,prueba"] }
});

test("incluye límites de atención y todas las páginas con resumen y fotos", async () => {
  const historias = Array.from({ length: 101 }, (_, i) =>
    historia(i, i === 0 ? "2026-04-01" : i === 100 ? "2026-04-30" : "2026-04-15"));
  historias.push(historia("fuera", "2026-05-01"), historia("sin-fecha", undefined));
  const { informes, elementos, db } = entorno(historias);
  await informes.cargarFormatos();
  await informes.buscar("Empresa de prueba");
  const hojas = elementos.resultadoInformes.children;
  assert.equal(hojas.length, 101);
  assert.deepEqual(db.llamadas.filter(q => q.tabla === "historias_clinicas").map(q => q.inicio), [0, 100]);
  const valores = hojas[0].children.map(c => c.children[1]?.textContent);
  assert.ok(valores.includes("01/04/2026"));
  assert.ok(valores.some(v => v?.includes("Motivo de consulta: Evaluación APH")));
  assert.ok(valores.some(v => v?.includes("Diagnóstico: Diagnóstico registrado")));
  assert.equal(hojas[0].children.at(-1).children[1].children[0].src, "data:image/png;base64,prueba");
  assert.ok(hojas.at(-1).children.some(c => c.children[1]?.textContent === "30/04/2026"));
});

test("rechaza rangos inválidos y limpia resultados al consultar un rango vacío", async () => {
  const { informes, elementos, db } = entorno([historia(1, "2026-04-15")]);
  await informes.cargarFormatos();
  await informes.buscar("Empresa");
  const llamadas = db.llamadas.length;
  elementos.informeDesde.value = "2026-05-02";
  elementos.informeHasta.value = "2026-05-01";
  await assert.rejects(informes.buscar("Empresa"), /rango de fechas válido/);
  assert.equal(db.llamadas.length, llamadas);
  elementos.informeDesde.value = "2027-01-01";
  elementos.informeHasta.value = "2027-01-31";
  await informes.buscar("Empresa");
  assert.equal(elementos.resultadoInformes.children.length, 0);
  assert.equal(elementos.btnPdfInforme.disabled, true);
});

test("expone errores y descarta consultas pendientes después de limpiar la sesión", async () => {
  const { informes, elementos, db } = entorno([historia(1, "2026-04-15")]);
  db.error = { message: "Error simulado" };
  await assert.rejects(informes.cargarFormatos(), /Error simulado/);
  db.error = null;
  await informes.cargarFormatos();
  db.error = { message: "Consulta fallida" };
  await assert.rejects(informes.buscar("Empresa"), /Consulta fallida/);
  assert.equal(elementos.resultadoInformes.children.length, 0);
  db.error = null;
  let resolver;
  db.pendiente = new Promise(resolve => { resolver = resolve; });
  const consulta = informes.buscar("Empresa");
  await Promise.resolve();
  informes.limpiar();
  resolver({ data: [historia(1, "2026-04-15")], error: null });
  await consulta;
  assert.equal(elementos.resultadoInformes.children.length, 0);
  assert.equal(elementos.selInforme.children.length, 0);
  assert.equal(elementos.btnPdfInforme.disabled, true);
});

test("muestra la configuración de empresa vigente en el informe y señala si no está disponible", async () => {
  const { informes, elementos } = entorno([historia(1, "2026-04-15")]);
  await informes.cargarFormatos();
  informes.setFormatos([{ id: "empresa", nombre: "Empresa", campos: [
    { id: "nit", type: "text", origen: "__empresa_nit", label: "NIT", x: 0, y: 0, w: 200, h: 56 }
  ] }]);
  elementos.selInforme.value = "empresa";
  await informes.buscar("Empresa", { nit: "123-4" });
  assert.equal(elementos.resultadoInformes.children[0].children[0].children[1].textContent, "123-4");
  informes.actualizarEmpresa("Empresa", { nit: "567-8" });
  assert.equal(elementos.resultadoInformes.children[0].children[0].children[1].textContent, "567-8");
  informes.actualizarEmpresa("Empresa", null);
  assert.equal(elementos.resultadoInformes.children[0].children[0].children[1].dataset.empresaNoDisponible, "true");
});
