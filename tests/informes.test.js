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
    querySelector() { return null; }
    get offsetHeight() { return parseFloat(this.style.height) || 0; }
  }
  const elementos = Object.fromEntries([
    "selInforme", "resultadoInformes", "estadoInformes", "btnPdfInforme", "informeDesde", "informeHasta", "incluirAtenciones"
  ].map(id => [id, new Elemento()]));
  elementos.informeDesde.value = "2026-04-01";
  elementos.informeHasta.value = "2026-04-30";
  elementos.incluirAtenciones.checked = true;
  const db = { llamadas: [], error: null, pendiente: null, formatos: [] };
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
          const data = (tabla === "informes_formatos" ? db.formatos : historias).filter(h =>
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
  return { informes: vm.runInContext("Informes", context), elementos, db, context };
}

const historia = (id, fecha) => ({
  id, paciente_nombre: "Paciente de prueba", paciente_documento: "TEST",
  creado_en: "2020-01-01",
  datos: { fecha_consulta: fecha, motivo: "Evaluación APH", enfermedad_actual: "Antecedente registrado",
    diagnostico: "Diagnóstico registrado", plan: "Plan registrado",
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
  assert.ok(valores.some(v => v?.includes("Plan de manejo: Plan registrado")));
  assert.ok(!valores.some(v => v?.includes("Antecedente registrado") || v?.includes("Diagnóstico registrado")));
  assert.equal(hojas[0].children.at(-1).children[1].children[0].src, "data:image/png;base64,prueba");
  assert.ok(hojas.at(-1).children.some(c => c.children[1]?.textContent === "30/04/2026"));
});

test("informa si faltan motivo y plan sin eliminar otros datos clínicos de sus campos", async () => {
  const registro = historia(1, "2026-04-15");
  delete registro.datos.motivo;
  delete registro.datos.plan;
  const { informes, elementos } = entorno([registro]);
  await informes.cargarFormatos();
  informes.setFormatos([{ id: "diseno", nombre: "Diseño", campos: [
    { id: "resumen", type: "textarea", origen: "resumen", label: "Resumen", x: 0, y: 0, w: 200, h: 80 },
    { id: "diagnostico", type: "textarea", origen: "diagnostico", label: "Diagnóstico", x: 0, y: 100, w: 200, h: 80 }
  ] }]);
  elementos.selInforme.value = "diseno";
  await informes.buscar("Empresa");
  const campos = elementos.resultadoInformes.children[0].children;
  assert.match(campos[0].children[1].textContent, /Sin motivo de consulta ni plan/);
  assert.equal(campos[1].children[1].textContent, "Diagnóstico registrado");
});

test("avisa cuando una atención deberá reducirse para caber en una hoja", async () => {
  const { informes, elementos } = entorno([historia(1, "2026-04-15")]);
  await informes.cargarFormatos();
  informes.setFormatos([{ id: "extenso", nombre: "Extenso", campos: [
    { id: "plan", type: "textarea", origen: "plan", label: "Plan", x: 0, y: 0, w: 200, h: 1200 }
  ] }]);
  elementos.selInforme.value = "extenso";
  await informes.buscar("Empresa");
  assert.match(elementos.estadoInformes.textContent, /revisa su legibilidad/);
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

test("repite las secciones de atención por cada historia y conserva sus datos", async () => {
  const { informes, elementos } = entorno([historia(1, "2026-04-15"), historia(2, "2026-04-16")]);
  await informes.cargarFormatos();
  informes.setFormatos([{ id: "extra", nombre: "Con secciones", campos: [],
    secciones: [{ id: "detalle", tipo: "atencion", campos: [
      { id: "dato", type: "textarea", origen: "diagnostico", label: "Diagnóstico", x: 0, y: 0, w: 200, h: 80 }
    ] }]
  }]);
  elementos.selInforme.value = "extra";
  await informes.buscar("Empresa");
  const hojas = elementos.resultadoInformes.children;
  assert.equal(hojas.length, 4);
  assert.equal(hojas[1].children[0].children[1].textContent, "Diagnóstico registrado");
  assert.equal(hojas[3].children[0].children[1].textContent, "Diagnóstico registrado");
  assert.notEqual(hojas[1].id, hojas[3].id);
});

test("al desactivar atenciones no consulta historias y al activarlas vuelve a mostrarlas", async () => {
  const { informes, elementos, db } = entorno([historia(1, "2026-04-15")]);
  await informes.cargarFormatos();
  elementos.incluirAtenciones.checked = false;
  await informes.buscar("Empresa");
  assert.equal(db.llamadas.filter(q => q.tabla === "historias_clinicas").length, 0);
  assert.equal(elementos.resultadoInformes.children.length, 0);
  assert.equal(informes.contexto().incluirAtenciones, false);
  assert.match(elementos.estadoInformes.textContent, /desactivadas/);
  elementos.incluirAtenciones.checked = true;
  await informes.buscar("Empresa");
  assert.equal(db.llamadas.filter(q => q.tabla === "historias_clinicas").length, 1);
  assert.equal(elementos.resultadoInformes.children.length, 1);
});

test("ignora consultas de atenciones anteriores cuando se desactivan", async () => {
  const { informes, elementos, db } = entorno([historia(1, "2026-04-15")]);
  await informes.cargarFormatos();
  let resolver;
  db.pendiente = new Promise(resolve => { resolver = resolve; });
  const anterior = informes.buscar("Empresa");
  await Promise.resolve();
  elementos.incluirAtenciones.checked = false;
  await informes.buscar("Empresa");
  resolver({ data: [historia(1, "2026-04-15")], error: null });
  await anterior;
  assert.equal(elementos.resultadoInformes.children.length, 0);
  assert.equal(informes.contexto().incluirAtenciones, false);
});

test("al actualizar el rango conserva portada y personal y sustituye las atenciones", async () => {
  const { informes, elementos, context } = entorno([
    historia(1, "2026-04-15"), historia(2, "2026-05-15")
  ]);
  for (const archivo of ["portada.js", "personal.js"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", archivo), "utf8"), context);
  const portada = vm.runInContext("Portada", context);
  const personal = vm.runInContext("Personal", context);
  await portada.cargar({ evento: "Evento", presentacion: "Texto organizado", campos: { nota: "Dato manual" } });
  personal.cargar([{ id: "persona-1", seccion: "equipo", campos: { nombre: "Ana", firma: "data:image/png;base64,cHJ1ZWJh" } }], ["equipo"]);
  portada.render = () => {};
  personal.controles = () => {};
  personal.render = () => {};
  elementos.gestionPersonal = { classList: { add() {} } };
  await informes.cargarFormatos();
  await informes.buscar("Empresa");
  assert.match(elementos.resultadoInformes.children[0].id, /atencion_1_/);
  elementos.informeDesde.value = "2026-05-01";
  elementos.informeHasta.value = "2026-05-31";
  await informes.buscar("Empresa");
  assert.equal(elementos.resultadoInformes.children.length, 1);
  assert.match(elementos.resultadoInformes.children[0].id, /atencion_2_/);
  assert.equal(informes.contexto().desde, "2026-05-01");
  assert.equal(portada.obtener().presentacion, "Texto organizado");
  assert.equal(portada.obtener().campos.nota, "Dato manual");
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  assert.equal(personal.obtener()[0].campos.firma, "data:image/png;base64,cHJ1ZWJh");
});

test("conserva el resultado anterior durante la consulta y si falla la actualización", async () => {
  const { informes, elementos, db } = entorno([historia(1, "2026-04-15")]);
  await informes.cargarFormatos();
  await informes.buscar("Empresa");
  const anterior = elementos.resultadoInformes.children[0];
  elementos.informeDesde.value = "2026-05-01";
  elementos.informeHasta.value = "2026-05-31";
  let resolver;
  db.pendiente = new Promise(resolve => { resolver = resolve; });
  const actualizacion = informes.buscar("Empresa");
  await Promise.resolve();
  assert.equal(elementos.resultadoInformes.children[0], anterior);
  resolver({ data: null, error: { message: "Sin conexión" } });
  await assert.rejects(actualizacion, /Sin conexión/);
  assert.equal(elementos.resultadoInformes.children[0], anterior);
  assert.equal(informes.contexto().desde, "2026-04-01");
  assert.match(elementos.estadoInformes.textContent, /resultado anterior/);
  db.pendiente = null;
  await informes.buscar("Empresa");
  assert.equal(elementos.resultadoInformes.children.length, 0);
  assert.equal(informes.contexto().desde, "2026-05-01");
});
test("recupera las secciones adicionales de un diseño guardado", async () => {
  const { informes, db } = entorno([]);
  db.formatos = [{ id: "guardado", layout: { nombre: "Diseño", campos: [], portada: [],
    secciones: [{ id: "extra", nombre: "Detalle", tipo: "portada", campos: [] }] } }];
  await informes.cargarFormatos();
  assert.equal(informes.formatos()[0].secciones[0].nombre, "Detalle");
});

test("amplía texto largo y desplaza los campos posteriores sin modificar el diseño", () => {
  const context = vm.createContext({ document: {}, window: {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "editor.js"), "utf8"), context);
  const editor = vm.runInContext("Editor", context);
  const texto = { scrollHeight: 300, clientHeight: 50 };
  const a = { dataset: { campoLayout: "a" }, style: {}, querySelector: () => texto };
  const b = { dataset: { campoLayout: "b" }, style: {}, querySelector: () => null };
  const hoja = { children: [a, b], style: {} };
  const campos = [
    { id: "a", type: "textarea", x: 0, y: 0, w: 200, h: 80 },
    { id: "b", type: "text", x: 0, y: 100, w: 200, h: 56 }
  ];
  editor.ajustarTexto(hoja, campos);
  assert.equal(a.style.height, "330px");
  assert.equal(b.style.top, "350px");
  assert.equal(campos[1].y, 100);
});

test("amplía el campo de anexos y desplaza los campos posteriores", () => {
  const context = vm.createContext({ document: {}, window: {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "editor.js"), "utf8"), context);
  const editor = vm.runInContext("Editor", context);
  const galeria = { scrollHeight: 450, clientHeight: 150 };
  const a = { dataset: { campoLayout: "a" }, style: {}, querySelector: selector => selector.includes(".portada-anexos") ? galeria : null };
  const b = { dataset: { campoLayout: "b" }, style: {}, querySelector: () => null };
  const hoja = { children: [a, b], style: {} };
  editor.ajustarTexto(hoja, [
    { id: "a", type: "foto", origen: "anexo", y: 0, h: 200 },
    { id: "b", type: "text", y: 220, h: 56 }
  ]);
  assert.equal(a.style.height, "500px");
  assert.equal(b.style.top, "520px");
});
