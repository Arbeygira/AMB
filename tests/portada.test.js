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
  assert.throws(() => portada.validar({ portada: [formato.portada[0]] }), /campos personalizados/);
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

test("restaura todas las páginas PDF y rechaza anexos sin posición en el diseño", async () => {
  const { portada, Elemento, opciones } = entorno();
  const anexo = { id: "archivo", nombre: "documento.pdf", tipo: "application/pdf", data: "data:application/pdf;base64,JVBERg==" };
  await portada.cargar({ anexos: { documentos: [anexo] } });
  const formato = { portada: [
    { id: "documentos", type: "foto", origen: "anexo", label: "Documentos", x: 0, y: 0, w: 400, h: 300 }
  ] };
  const root = new Elemento("root");
  portada.render(root, formato, () => {});
  assert.equal(root.children.length, 4);
  assert.equal(opciones().isEvalSupported, false);
  assert.throws(() => portada.validar({ portada: [] }), /anexos/);
  portada.validar(formato);
  portada.limpiar();
  assert.deepEqual(Object.keys(portada.obtener().anexos), []);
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
  assert.throws(() => portada.validar({ portada: [] }), /campos personalizados/);
});
