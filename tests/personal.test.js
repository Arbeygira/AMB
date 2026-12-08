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

test("recupera datos fuera del diseño y rechaza imágenes inválidas sin descartarlos", () => {
  const personal = entorno();
  personal.cargar([{ id: "1", seccion: "equipo", campos: { nombre: "Ana", fotos: [png] } }]);
  personal.validar({ secciones: [] });
  assert.equal(personal.recuperados({ secciones: [] }), 1);
  const sinCampos = { secciones: [{ ...plantilla, campos: [] }] };
  personal.validar(sinCampos);
  assert.equal(personal.recuperados(sinCampos), 1);
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  personal.cargar([{ id: "1", seccion: "equipo", campos: { nombre: "Ana" } }]);
  const cambioTipo = { secciones: [{ ...plantilla, campos: [{ id: "nombre", type: "select", options: ["Luis"] }] }] };
  personal.validar(cambioTipo);
  assert.equal(personal.recuperados(cambioTipo), 1);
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

test("crea una hoja inicial por plantilla sin recrear las eliminadas", () => {
  const personal = entorno();
  const otra = { id: "otro", tipo: "personal", campos: [] };
  personal.inicializar({ secciones: [plantilla, otra] });
  assert.equal(personal.obtener().length, 2);
  personal.inicializar({ secciones: [plantilla, otra] });
  assert.equal(personal.obtener().length, 2);
  personal.eliminar(personal.obtener()[0].id);
  const guardado = personal.obtener();
  const inicializadas = personal.obtenerInicializadas();
  personal.limpiar();
  personal.cargar(guardado, inicializadas);
  personal.inicializar({ secciones: [plantilla, otra] });
  assert.equal(personal.obtener().length, 1);
  assert.equal(personal.obtener()[0].seccion, "otro");
  personal.eliminar(personal.obtener()[0].id);
  const sinPersonas = personal.obtener();
  const plantillasGuardadas = personal.obtenerInicializadas();
  personal.limpiar();
  personal.cargar(sinPersonas, plantillasGuardadas);
  personal.inicializar({ secciones: [plantilla, otra] });
  assert.equal(personal.obtener().length, 0);
  personal.limpiar();
  personal.cargar([{ id: "anterior", seccion: "equipo", campos: { nombre: "Ana" } }]);
  personal.inicializar(formato);
  assert.equal(personal.obtener().length, 1);
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
});

test("adapta las fotos de personal al campo y respeta el tamaño configurado", () => {
  class Elemento {
    constructor(tipo) {
      this.tipo = tipo; this.children = []; this.dataset = {};
      this.style = { setProperty: (nombre, valor) => { this.style[nombre] = valor; } };
      this.clases = new Set();
      this.classList = { add: nombre => this.clases.add(nombre) };
    }
    appendChild(el) { this.children.push(el); }
    replaceChildren() { this.children = []; }
    addEventListener() {}
    set innerHTML(valor) {
      const box = new Elemento("box");
      box.partes = Object.fromEntries([".fotos-grid", ".inp-foto-camara", ".inp-foto-archivo",
        ".foto-tomar", ".foto-subir", ".fotos-acciones"].map(id => [id, new Elemento(id)]));
      this.box = box;
    }
    querySelector(selector) {
      if (selector === "[data-campo]") return this.box;
      return this.partes?.[selector] || null;
    }
  }
  const context = vm.createContext({
    document: { createElement: tipo => new Elemento(tipo) }, window: { dispatchEvent() {} },
    Event: class {}, Empresa: { esOrigen: () => false },
    Editor: { contenidoCampo: () => "", ajustarTexto() {} }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "personal.js"), "utf8"), context);
  const personal = vm.runInContext("Personal", context);
  personal.configurar(true, () => {});
  const campos = [
    { id: "automatico", type: "foto", label: "Certificado", x: 0, y: 0, w: 370, h: 300 },
    { id: "fijo", type: "foto", label: "Diploma", x: 400, y: 0, w: 370, h: 300, fotoTamano: 100 }
  ];
  personal.cargar([{ id: "1", seccion: "equipo", campos: { automatico: [png, png], fijo: [png] } }]);
  const root = new Elemento("root");
  personal.render(root, { secciones: [{ id: "equipo", tipo: "personal", campos }] }, {}, () => {});
  const [automatico, fijo] = root.children[0].children.map(c => c.box);
  assert.equal(automatico.clases.has("fotos-personal-auto"), true);
  assert.equal(automatico.style["--foto-alto"], "220px");
  assert.equal(automatico.partes[".fotos-grid"].children.length, 2);
  assert.equal(fijo.clases.has("fotos-personal-auto"), false);
  assert.equal(fijo.style["--foto-tamano"], "100px");
  assert.equal(personal.obtener()[0].campos.automatico.length, 2);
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
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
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
  personal.cargar([{ id: "1", seccion: "equipo", campos: { nombre: "Ana", firma: png, fotos: [png], extra: "Dato anterior" } }]);
  const diseño = { id: "diseno", nombre: "Diseño", campos: [], portada: [], secciones: [plantilla] };
  const elementos = {};
  const elemento = selector => elementos[selector] ||= {
    value: "", innerHTML: "", textContent: "", inert: false, disabled: false,
    classList: { add() {} }
  };
  elemento("#nombreInforme").value = "Informe de prueba";
  elemento("#informeDesde").value = "2026-04-01";
  elemento("#informeHasta").value = "2026-04-30";
  elemento("#incluirAtenciones").checked = false;
  let guardado;
  let contextoInforme = { desde: "2026-04-01", hasta: "2026-04-30", incluirAtenciones: false };
  const informes = {
    contexto: () => contextoInforme,
    seleccionado: () => diseño, formatos: () => [diseño],
    cargarFormatos: async () => {}, buscar: async () => {}, descartarResultado() {},
    predeterminado: () => []
  };
  const portadaContext = vm.createContext({});
  for (const archivo of ["empresa.js", "portada.js"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", archivo), "utf8"), portadaContext);
  const portada = vm.runInContext("Portada", portadaContext);
  await portada.cargar({ evento: "Evento" });
  let falloGuardar = false;
  const sb = { rpc(nombre, params) {
    assert.equal(nombre, "guardar_informe");
    if (falloGuardar) return { maybeSingle: async () => ({ data: null, error: {
      code: "57014", message: "canceling statement due to statement timeout"
    } }) };
    guardado = { nombre: params.informe_nombre, desde: params.informe_desde, hasta: params.informe_hasta,
      formato_id: params.informe_formato, datos: params.informe_datos, creado_por: "usuario",
      id: "guardado", actualizado_en: "fecha" };
    return { maybeSingle: async () => ({ data: { id: "guardado", actualizado_en: "fecha" }, error: null }) };
  }, from(tabla) {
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
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { guardarInformeCompleto, abrirInformeGuardado,
      sesion() { usuario = { id: "usuario" }; perfil = { rol: "admin" }; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  falloGuardar = true;
  await app.guardarInformeCompleto();
  assert.match(elemento("#toast").textContent, /no recargues/);
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  assert.equal(portada.obtener().evento, "Evento");
  assert.equal(elemento("#formInforme").inert, false);
  falloGuardar = false;
  await app.guardarInformeCompleto();
  assert.equal(guardado.datos.personal[0].campos.nombre, "Ana");
  assert.equal(guardado.datos.personal[0].campos.firma, png);
  assert.equal(guardado.datos.personal[0].campos.extra, "Dato anterior");
  assert.equal(guardado.datos.evento, "Evento");
  assert.equal(guardado.datos.incluir_atenciones, false);
  assert.ok(guardado.datos.personal_plantillas.includes("equipo"));
  elemento("#informeDesde").value = "2026-05-01";
  elemento("#informeHasta").value = "2026-05-31";
  await app.guardarInformeCompleto();
  assert.match(elemento("#toast").textContent, /rango/);
  assert.equal(guardado.desde, "2026-04-01");
  contextoInforme = { desde: "2026-05-01", hasta: "2026-05-31", incluirAtenciones: false };
  await app.guardarInformeCompleto();
  assert.equal(guardado.desde, "2026-05-01");
  assert.equal(guardado.hasta, "2026-05-31");
  assert.equal(guardado.datos.personal[0].campos.nombre, "Ana");
  assert.equal(guardado.datos.evento, "Evento");
  personal.limpiar();
  elemento("#incluirAtenciones").checked = true;
  elemento("#selInformeGuardado").value = "guardado";
  await app.abrirInformeGuardado();
  assert.equal(elemento("#informeDesde").value, "2026-05-01");
  assert.equal(elemento("#informeHasta").value, "2026-05-31");
  assert.equal(elemento("#incluirAtenciones").checked, false);
  assert.equal(personal.obtener()[0].campos.nombre, "Ana");
  assert.equal(personal.obtener()[0].campos.fotos[0], png);
  assert.equal(personal.obtener()[0].campos.extra, "Dato anterior");
  assert.equal(portada.obtener().evento, "Evento");
  delete guardado.datos.incluir_atenciones;
  delete guardado.datos.personal_plantillas;
  elemento("#incluirAtenciones").checked = false;
  await app.abrirInformeGuardado();
  assert.equal(elemento("#incluirAtenciones").checked, true);
});

test("no exporta el informe si el rango visible todavía no se ha actualizado", async () => {
  const elementos = {};
  const elemento = selector => elementos[selector] ||= {
    value: "", checked: true, textContent: "", children: [{}], classList: { add() {} }
  };
  elemento("#informeDesde").value = "2026-05-01";
  elemento("#informeHasta").value = "2026-05-31";
  const context = vm.createContext({
    document: { querySelector: elemento, addEventListener() {} },
    Editor: { esc: String },
    Informes: { contexto: () => ({ desde: "2026-04-01", hasta: "2026-04-30", incluirAtenciones: true }) },
    Portada: { ocupada: () => false }, Personal: { ocupada: () => false },
    setTimeout() {}, clearTimeout() {}
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { pdfInforme, sesion() { usuario = { id: "usuario" }; perfil = { rol: "admin" }; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  await app.pdfInforme();
  assert.match(elemento("#toast").textContent, /rango/);
});

test("al cambiar la opción regenera y revierte la selección si falla", async () => {
  const elementos = {};
  const elemento = selector => elementos[selector] ||= {
    checked: false, disabled: false, inert: false, textContent: "", classList: { add() {} }
  };
  let contexto = { incluirAtenciones: true };
  let error = false;
  const informes = {
    contexto: () => contexto, cargarFormatos: async () => {},
    buscar: async () => {
      if (error) throw new Error("Fallo de consulta");
      contexto = { incluirAtenciones: elemento("#incluirAtenciones").checked };
    }
  };
  const context = vm.createContext({
    document: { querySelector: elemento, addEventListener() {} },
    Editor: { esc: String }, Informes: informes,
    Portada: { ocupada: () => false }, Personal: { ocupada: () => false },
    setTimeout() {}, clearTimeout() {}
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { cambiarAtenciones, sesion() { usuario = { id: "usuario" }; perfil = { rol: "admin" }; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  await app.cambiarAtenciones();
  assert.equal(contexto.incluirAtenciones, false);
  error = true;
  elemento("#incluirAtenciones").checked = true;
  await app.cambiarAtenciones();
  assert.equal(elemento("#incluirAtenciones").checked, false);
  assert.match(elemento("#toast").textContent, /Fallo de consulta/);
  assert.equal(elemento("#formInforme").inert, false);
});
