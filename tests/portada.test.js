const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function entorno() {
  class Elemento {
    constructor(tipo) {
      this.tipo = tipo; this.children = []; this.style = {}; this.eventos = {};
      this.className = ""; this.value = ""; this.files = []; this.dataset = {};
    }
    appendChild(el) { this.children.push(el); }
    append(...els) { this.children.push(...els); }
    setAttribute() {}
    addEventListener(nombre, fn) { this.eventos[nombre] = fn; }
    getContext() { return { drawImage() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }; }
    toDataURL() { return "data:image/jpeg;base64,cGFnZQ=="; }
  }
  class Imagen {
    set src(valor) { this.valor = valor; queueMicrotask(() => this.onload()); }
  }
  let opciones;
  const pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument(op) {
      opciones = op;
      return { promise: Promise.resolve({
        numPages: 3,
        getPage: async () => ({
          getViewport: () => ({ width: 600, height: 800 }),
          render: () => ({ promise: Promise.resolve() }), cleanup() {}
        }),
        destroy: async () => {}
      }) };
    }
  };
  const context = vm.createContext({
    document: { createElement: tipo => new Elemento(tipo) }, window: { pdfjsLib },
    Image: Imagen, Editor: { contenidoCampo: () => "", ajustarTexto() {} }, crypto: { randomUUID: () => "archivo" },
    atob: valor => Buffer.from(valor, "base64").toString("binary"), Uint8Array, Map, Set,
    FileReader: class { readAsDataURL(file) { this.result = file.data; queueMicrotask(() => this.onload()); } }
  });
  for (const archivo of ["empresa.js", "portada.js"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", archivo), "utf8"), context);
  return { portada: vm.runInContext("Portada", context), Elemento, opciones: () => opciones };
}

test("guarda los campos editables personalizados sin alterar los datos de las historias", () => {
  const { portada, Elemento } = entorno();
  portada.configurar(true, () => {});
  const root = new Elemento("root");
  const formato = { portada: [
    { id: "evento", type: "text", origen: "evento", label: "Evento", x: 0, y: 0, w: 200, h: 56 },
    { id: "extra", type: "textarea", origen: "personalizado", label: "Observación", x: 0, y: 80, w: 200, h: 80 }
  ] };
  portada.render(root, formato, () => {});
  const evento = root.children[0].children[0].children[1];
  const extra = root.children[0].children[1].children[1];
  evento.value = "Evento de prueba"; evento.eventos.input();
  extra.value = "Observación de prueba"; extra.eventos.input();
  assert.equal(portada.obtener().evento, "Evento de prueba");
  assert.equal(portada.obtener().campos.extra, "Observación de prueba");
  const modificado = { portada: [formato.portada[0]] };
  portada.validar(modificado);
  assert.equal(portada.recuperados(modificado)[0].label, "Observación");
  const recuperada = new Elemento("root");
  portada.render(recuperada, modificado, () => {});
  assert.equal(recuperada.children[1].children[1].children[1].value, "Observación de prueba");
  portada.validar(formato);
});

test("muestra datos de empresa en la portada sin guardarlos como datos del informe", () => {
  const { portada, Elemento } = entorno();
  const root = new Elemento("root");
  const formato = { portada: [
    { id: "nit", type: "text", origen: "__empresa_nit", label: "NIT", x: 0, y: 0, w: 200, h: 56 }
  ] };
  portada.render(root, formato, () => {}, { __empresa_nit: "123-4" });
  assert.equal(root.children[0].children[0].children[1].textContent, "123-4");
  assert.equal(portada.obtener().campos.nit, undefined);
  const sinDatos = new Elemento("root");
  portada.render(sinDatos, formato, () => {}, { __empresa_nit: null });
  assert.equal(sinDatos.children[0].children[0].children[1].dataset.empresaNoDisponible, "true");
});

test("restaura todas las páginas PDF y recupera anexos sin posición en el diseño", async () => {
  const { portada, Elemento, opciones } = entorno();
  const anexo = { id: "archivo", nombre: "documento.pdf", tipo: "application/pdf", data: "data:application/pdf;base64,JVBERg==" };
  await portada.cargar({ anexos: { documentos: [anexo] } });
  const formato = { portada: [
    { id: "documentos", type: "foto", origen: "anexo", label: "Documentos", x: 0, y: 0, w: 400, h: 300 }
  ] };
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  assert.equal(root.children.length, 1);
  const imagenes = root.children[0].children[0].children[1].children;
  assert.equal(imagenes.length, 3);
  assert.deepEqual(imagenes.map(img => img.alt), ["Documentos - página 1", "Documentos - página 2", "Documentos - página 3"]);
  assert.equal(opciones().isEvalSupported, false);
  portada.validar({ portada: [] });
  const recuperado = new Elemento("root");
  portada.render(recuperado, { portada: [] }, () => {});
  assert.equal(recuperado.children.length, 2);
  assert.equal(recuperado.children[1].children[1].children[1].children.length, 3);
  portada.validar(formato);
  portada.limpiar();
  assert.deepEqual(Object.keys(portada.obtener().anexos), []);
});

test("muestra cada imagen una sola vez dentro de su campo y conserva su tamaño al reabrir", async () => {
  const { portada, Elemento } = entorno();
  const archivos = ["uno", "dos"].map(id => ({
    id, nombre: id + ".png", tipo: "image/png", data: "data:image/png;base64,cGFnZQ=="
  }));
  const campo = { id: "fotos", type: "foto", origen: "anexo", label: "Fotos", x: 0, y: 0, w: 400, h: 300, fotoTamano: 160 };
  await portada.cargar({ anexos: { fotos: archivos } });
  const datos = portada.obtener();
  portada.limpiar();
  await portada.cargar(datos);
  const root = new Elemento("root");
  portada.render(root, { portada: [campo] }, () => {});
  assert.equal(root.children.length, 1);
  const imagenes = root.children[0].children[0].children[1].children;
  assert.equal(imagenes.length, 2);
  assert.equal(imagenes[0].style.height, "160px");
  assert.equal(imagenes[0].style.maxWidth, "160px");
  assert.equal(portada.obtener().anexos.fotos.length, 2);
});

test("las secciones adicionales por informe conservan y validan sus campos propios", () => {
  const { portada, Elemento } = entorno();
  portada.configurar(true, () => {});
  const formato = { portada: [], secciones: [{ id: "extra", tipo: "portada", campos: [
    { id: "observacion", type: "text", origen: "personalizado", label: "Observación", x: 0, y: 0, w: 200, h: 56 }
  ] }] };
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  assert.equal(root.children.length, 2);
  const input = root.children[1].children[0].children[1];
  input.value = "Dato independiente";
  input.eventos.input();
  assert.equal(portada.obtener().campos.observacion, "Dato independiente");
  portada.validar(formato);
  portada.validar({ portada: [] });
  assert.equal(portada.recuperados({ portada: [] })[0].label, "Observación");
});

test("recupera datos de portada al cambiar el diseño y los conserva al reabrir", async () => {
  const { portada, Elemento } = entorno();
  await portada.cargar({ evento: "Evento anterior", presentacion: "Texto anterior",
    campos: { observacion: "Dato guardado" }, etiquetas: { observacion: "Observación" } });
  const formato = { portada: [] };
  portada.validar(formato);
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  const campos = root.children[1].children.slice(1);
  assert.deepEqual(campos.map(c => c.children[1].value), ["Evento anterior", "Texto anterior", "Dato guardado"]);
  const datos = portada.obtener();
  portada.limpiar();
  await portada.cargar(datos);
  portada.validar(formato);
  assert.equal(portada.obtener().campos.observacion, "Dato guardado");
});

test("los campos normales y personalizados de portada se editan por separado", async () => {
  const { portada, Elemento } = entorno();
  portada.configurar(true, () => {});
  const formato = { portada: [
    { id: "uno", type: "text", label: "Nombre", x: 0, y: 0, w: 200, h: 56 },
    { id: "dos", type: "textarea", origen: "personalizado", label: "Detalle", x: 0, y: 80, w: 200, h: 80 }
  ] };
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  const uno = root.children[0].children[0].children[1];
  const dos = root.children[0].children[1].children[1];
  uno.value = "Ana"; uno.eventos.input();
  dos.value = "Dato independiente"; dos.eventos.input();
  portada.validar(formato);
  assert.equal(portada.obtener().campos.uno, "Ana");
  assert.equal(portada.obtener().campos.dos, "Dato independiente");
  const guardado = portada.obtener();
  portada.limpiar();
  await portada.cargar(guardado);
  const reabierto = new Elemento("root");
  portada.render(reabierto, formato, () => {});
  assert.equal(reabierto.children[0].children[0].children[1].value, "Ana");
  assert.equal(reabierto.children[0].children[1].children[1].value, "Dato independiente");
});

test("los campos repetidos con el mismo origen conservan valores independientes", async () => {
  const { portada, Elemento } = entorno();
  portada.configurar(true, () => {});
  const primero = { id: "uno", type: "text", origen: "evento", label: "Evento", x: 0, y: 0, w: 200, h: 56 };
  const segundo = { id: "dos", type: "text", origen: "evento", label: "Otro dato", x: 0, y: 80, w: 200, h: 56 };
  const formato = { portada: [primero, segundo] };
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  const a = root.children[0].children[0].children[1];
  const b = root.children[0].children[1].children[1];
  a.value = "Primer valor"; a.eventos.input();
  b.value = "Segundo valor"; b.eventos.input();
  portada.validar(formato);
  const guardado = portada.obtener();
  portada.limpiar();
  await portada.cargar(guardado);
  const reabierto = new Elemento("root");
  portada.render(reabierto, formato, () => {});
  assert.equal(reabierto.children[0].children[0].children[1].value, "Primer valor");
  assert.equal(reabierto.children[0].children[1].children[1].value, "Segundo valor");
  const sinPrimero = { portada: [segundo] };
  portada.validar(sinPrimero);
  const recuperado = new Elemento("root");
  portada.render(recuperado, sinPrimero, () => {});
  assert.equal(recuperado.children[0].children[0].children[1].value, "Segundo valor");
  assert.equal(recuperado.children[1].children[1].children[1].value, "Primer valor");
});

test("recupera un valor cuando cambia el tipo de su campo", async () => {
  const { portada, Elemento } = entorno();
  await portada.cargar({ campos: { dato: "Texto anterior" }, etiquetas: { dato: "Dato" } });
  const formato = { portada: [{ id: "dato", type: "checkbox", label: "Dato", x: 0, y: 0, w: 200, h: 56 }] };
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  portada.validar(formato);
  assert.equal(root.children[0].children.length, 0);
  assert.equal(root.children[1].children[1].children[1].value, "Texto anterior");
  assert.equal(portada.obtener().campos.dato, "Texto anterior");
});
