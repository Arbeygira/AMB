const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function entorno() {
  const elementos = {};
  function elemento(selector) {
    if (!elementos[selector]) elementos[selector] = {
      value: "", innerHTML: "", textContent: "",
      classList: { toggle() {}, add() {} }
    };
    return elementos[selector];
  }
  const consultas = [];
  const context = vm.createContext({
    document: { querySelector: elemento, addEventListener() {} },
    Editor: { esc: String },
    sb: { from(tabla) {
      assert.equal(tabla, "historias_clinicas");
      const consulta = {
        select() { return this; },
        ilike(campo, valor) { this.campo = campo; this.valor = valor; return this; },
        order() { return new Promise(resolve => { this.resolver = resolve; }); }
      };
      consultas.push(consulta);
      return consulta;
    } },
    clearTimeout, setTimeout
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { cargarHistorias, sesion() { usuario = { id: "prueba" }; perfil = { rol: "admin" }; online = true; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  return { app, consultas, elemento };
}

test("no consulta sin documento y busca solo por documento parcial", async () => {
  const { app, consultas, elemento } = entorno();
  await app.cargarHistorias();
  assert.equal(consultas.length, 0);
  elemento("#buscador").value = "123";
  const pendiente = app.cargarHistorias();
  assert.equal(consultas[0].campo, "paciente_documento");
  assert.equal(consultas[0].valor, "%123%");
  consultas[0].resolver({ data: [{ id: "1", paciente_nombre: "Paciente", paciente_documento: "1234" }], error: null });
  await pendiente;
  assert.match(elemento("#tablaHistorias tbody").innerHTML, /Paciente/);
  elemento("#buscador").value = "";
  await app.cargarHistorias();
  assert.equal(elemento("#tablaHistorias tbody").innerHTML, "");
  assert.equal(consultas.length, 1);
});

test("descarta respuestas antiguas y no permite consultas con comodines", async () => {
  const { app, consultas, elemento } = entorno();
  elemento("#buscador").value = "123";
  const anterior = app.cargarHistorias();
  elemento("#buscador").value = "456";
  const actual = app.cargarHistorias();
  consultas[1].resolver({ data: [{ id: "2", paciente_nombre: "Actual", paciente_documento: "456" }], error: null });
  await actual;
  consultas[0].resolver({ data: [{ id: "1", paciente_nombre: "Anterior", paciente_documento: "123" }], error: null });
  await anterior;
  assert.match(elemento("#tablaHistorias tbody").innerHTML, /Actual/);
  assert.doesNotMatch(elemento("#tablaHistorias tbody").innerHTML, /Anterior/);
  elemento("#buscador").value = "%";
  await app.cargarHistorias();
  assert.equal(consultas.length, 2);
  assert.equal(elemento("#tablaHistorias tbody").innerHTML, "");
  assert.match(elemento("#estadoHistorias").textContent, /no puede contener/);
});
