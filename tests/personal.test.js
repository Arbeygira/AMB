const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function entorno() {
  let secuencia = 0;
  const context = vm.createContext({
    crypto: { randomUUID: () => `persona-${++secuencia}` },
    Empresa: { esOrigen: origen => origen?.startsWith("__empresa_") }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "personal.js"), "utf8"), context);
  const personal = vm.runInContext("Personal", context);
  personal.configurar(true, () => {});
  return personal;
}

const plantilla = {
  id: "equipo", tipo: "personal", campos: [
    { id: "nombre", type: "text" }, { id: "observacion", type: "textarea" },
    { id: "firma", type: "firma" }, { id: "fotos", type: "foto" },
    { id: "habilitado", type: "checkbox" }
  ]
};
const formato = { secciones: [plantilla] };
const png = "data:image/png;base64,cHJ1ZWJh";

test("mantiene copias independientes y restaura datos, firmas y fotos", () => {
  const personal = entorno();
  personal.agregar(plantilla);
  personal.agregar(plantilla);
  const guardado = personal.obtener();
  guardado[0].campos = { nombre: "Ana", firma: png, fotos: [png], habilitado: true };
  guardado[1].campos = { nombre: "Luis", observacion: "Turno de noche" };
  personal.cargar(guardado);
  personal.validar(formato);
  assert.notEqual(personal.obtener()[0].id, personal.obtener()[1].id);
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  assert.equal(personal.obtener()[1].campos.nombre, "Luis");
  guardado[0].campos.nombre = "Modificado";
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  personal.eliminar(personal.obtener()[0].id);
  assert.equal(personal.obtener()[0].campos.nombre, "Luis");
  personal.limpiar();
  assert.equal(personal.obtener().length, 0);
});

test("evita guardar datos huérfanos o imágenes inválidas sin descartarlos", () => {
  const personal = entorno();
  personal.cargar([{ id: "1", seccion: "equipo", campos: { nombre: "Ana", fotos: [png] } }]);
  assert.throws(() => personal.validar({ secciones: [] }), /plantilla no aparece/);
  assert.throws(() => personal.validar({ secciones: [{ ...plantilla, campos: [] }] }), /sin campo editable/);
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  personal.cargar([{ id: "2", seccion: "equipo", campos: { fotos: ["no es imagen"] } }]);
  assert.throws(() => personal.validar(formato), /fotos de personal inválidas/);
  assert.throws(() => personal.cargar([{ id: "1", seccion: "equipo", campos: {} }, { id: "1", seccion: "equipo", campos: {} }]), /formato inválido/);
});

test("respeta el permiso de edición y abre informes antiguos sin personal", () => {
  const personal = entorno();
  personal.cargar(undefined);
  assert.equal(personal.obtener().length, 0);
  personal.configurar(false, () => {});
  assert.throws(() => personal.agregar(plantilla), /permiso/);
  assert.throws(() => personal.eliminar("1"), /permiso/);
});

test("copia una sección clínica como plantilla manual sin alterar la original", () => {
  const campos = [
    { id: "nombre", type: "text", origen: "nombre", label: "Nombre", x: 0, y: 0, w: 200, h: 56 },
    { id: "casilla", type: "checkbox", origen: "campo_clinico", label: "Confirmar", x: 0, y: 80, w: 200, h: 56 },
    { id: "nota", type: "textarea", origen: "plan", visible_si: "casilla", label: "Nota", x: 0, y: 160, w: 200, h: 80 }
  ];
  const diseño = { id: "diseno", nombre: "Diseño", campos, secciones: [] };
  const elementos = {};
  const elemento = selector => elementos[selector] ||= {
    value: "", innerHTML: "", textContent: "",
    classList: { contains: () => true, toggle() {}, add() {} }
  };
  let secuencia = 0;
  const context = vm.createContext({
    document: { querySelector: elemento, addEventListener() {} },
    Editor: { esc: String, obtenerLayout: () => JSON.parse(JSON.stringify(campos)), cargar() {} },
    Informes: { formatos: () => [diseño], origenes: {}, predeterminado: () => [] },
    Portada: { origenes: {}, predeterminada: () => [] },
    Empresa: { origenes: {}, esOrigen: origen => origen?.startsWith("__empresa_") },
    crypto: { randomUUID: () => `nuevo-${++secuencia}` },
    prompt: () => "Personal", setTimeout() {}, clearTimeout() {}
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { nuevaSeccion, sesion() { usuario = { id: "usuario" }; perfil = { rol: "admin" };
      modoInforme = true; formatoEditorId = "diseno"; parteEditorInforme = "campos"; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  app.nuevaSeccion(true, true);
  const nueva = diseño.secciones[0];
  assert.equal(nueva.tipo, "personal");
  assert.equal(nueva.campos[0].origen, undefined);
  assert.equal(diseño.campos[0].origen, "nombre");
  assert.equal(nueva.campos[2].visible_si, nueva.campos[1].id);
  assert.notEqual(nueva.campos[1].id, "casilla");
});

test("guarda y abre el personal junto con el informe sin modificar historias", async () => {
  const personal = entorno();
  personal.cargar([{ id: "1", seccion: "equipo", campos: { nombre: "Ana", firma: png, fotos: [png] } }]);
  const diseño = { id: "diseno", nombre: "Diseño", campos: [], portada: [], secciones: [plantilla] };
  const elementos = {};
  const elemento = selector => elementos[selector] ||= {
    value: "", innerHTML: "", textContent: "", inert: false, disabled: false,
    classList: { add() {} }
  };
  elemento("#nombreInforme").value = "Informe de prueba";
  elemento("#informeDesde").value = "2026-04-01";
  elemento("#informeHasta").value = "2026-04-30";
  let guardado;
  const informes = {
    contexto: () => ({ desde: "2026-04-01", hasta: "2026-04-30" }),
    seleccionado: () => diseño, formatos: () => [diseño],
    cargarFormatos: async () => {}, buscar: async () => {},
    predeterminado: () => []
  };
  const portada = {
    ocupada: () => false, validar() {}, obtener: () => ({ evento: "Evento" }),
    predeterminada: () => [], cargar: async datos => { assert.equal(datos.evento, "Evento"); return true; }
  };
  const sb = { from(tabla) {
    if (tabla === "informes_formatos") return {
      select() { return this; }, eq() { return this; },
      maybeSingle: async () => ({ data: { layout: diseño }, error: null })
    };
    assert.equal(tabla, "informes_guardados");
    return {
      insert(registro) { guardado = { ...registro, id: "guardado", actualizado_en: "fecha" }; return this; },
      select() { return this; }, eq() { return this; }, order() { return this; },
      maybeSingle: async () => ({ data: { id: "guardado", actualizado_en: "fecha" }, error: null }),
      range: async () => ({ data: [], error: null }),
      single: async () => ({ data: guardado, error: null })
    };
  } };
  const context = vm.createContext({
    document: { querySelector: elemento, addEventListener() {} },
    Editor: { esc: String }, Personal: personal, Portada: portada, Informes: informes, sb,
    setTimeout() {}, clearTimeout() {}, confirm: () => true
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { guardarInformeCompleto, abrirInformeGuardado,
      sesion() { usuario = { id: "usuario" }; perfil = { rol: "admin" }; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  await app.guardarInformeCompleto();
  assert.equal(guardado.datos.personal[0].campos.nombre, "Ana");
  assert.equal(guardado.datos.personal[0].campos.firma, png);
  personal.limpiar();
  elemento("#selInformeGuardado").value = "guardado";
  await app.abrirInformeGuardado();
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  assert.equal(personal.obtener()[0].campos.fotos[0], png);
});
