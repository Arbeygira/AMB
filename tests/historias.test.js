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
        or(filtro) { this.filtro = filtro; return this; },
        order() { return this; },
        range(inicio, fin) { this.inicio = inicio; this.fin = fin; return new Promise(resolve => { this.resolver = resolve; }); }
      };
      consultas.push(consulta);
      return consulta;
    } },
    clearTimeout, setTimeout
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { cargarHistorias, sesion(rol = "admin") { usuario = { id: "prueba" }; perfil = { rol }; roles = [{ id: "profesional", permisos: { historias_pdf: true } }]; online = true; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  return { app, consultas, elemento };
}

test("el administrador ve todas las historias y busca por nombre o documento", async () => {
  const { app, consultas, elemento } = entorno();
  const inicial = app.cargarHistorias();
  consultas[0].resolver({ data: [{ id: "1", paciente_nombre: "Paciente", paciente_documento: "1234" }], error: null });
  await inicial;
  assert.match(elemento("#tablaHistorias tbody").innerHTML, /Paciente/);
  elemento("#buscador").value = "Ana";
  const pendiente = app.cargarHistorias();
  assert.equal(consultas[1].filtro, "paciente_documento.ilike.%Ana%,paciente_nombre.ilike.%Ana%");
  consultas[1].resolver({ data: [{ id: "2", paciente_nombre: "Ana", paciente_documento: "99" }], error: null });
  await pendiente;
  assert.match(elemento("#tablaHistorias tbody").innerHTML, /Ana/);
});

test("otros usuarios no consultan historias con búsqueda vacía", async () => {
  const { app, consultas, elemento } = entorno();
  app.sesion("profesional");
  await app.cargarHistorias();
  assert.equal(consultas.length, 0);
  assert.match(elemento("#estadoHistorias").textContent, /nombre o documento/);
  elemento("#buscador").value = "123";
  const pendiente = app.cargarHistorias();
  assert.equal(consultas[0].filtro, "paciente_documento.ilike.%123%,paciente_nombre.ilike.%123%");
  consultas[0].resolver({ data: [], error: null });
  await pendiente;
});

test("el administrador obtiene más de una página de historias", async () => {
  const { app, consultas, elemento } = entorno();
  const pendiente = app.cargarHistorias();
  consultas[0].resolver({ data: Array.from({ length: 100 }, (_, i) =>
    ({ id: String(i), paciente_nombre: "Paciente " + i })), error: null });
  await new Promise(setImmediate);
  assert.equal(consultas[1].inicio, 100);
  consultas[1].resolver({ data: [{ id: "100", paciente_nombre: "Último" }], error: null });
  await pendiente;
  assert.match(elemento("#tablaHistorias tbody").innerHTML, /Último/);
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

test("autoriza y revoca únicamente para el usuario y la historia elegidos", async () => {
  const elementos = {};
  const respuestas = [];
  const llamadas = [];
  const context = vm.createContext({
    document: { querySelector: id => elementos[id] ||= { textContent: "", className: "" }, addEventListener() {} },
    Editor: { esc: String }, setTimeout() {}, clearTimeout() {},
    prompt: () => respuestas.shift(),
    sb: {
      from(tabla) {
        assert.equal(tabla, "perfiles");
        return { select() { return this; }, eq(campo, valor) {
          assert.equal(campo, "email"); assert.equal(valor, "usuario@example.test"); return this;
        }, async maybeSingle() { return { data: { id: "usuario", nombre: "Usuario" }, error: null }; } };
      },
      async rpc(nombre, params) { llamadas.push({ nombre, params }); return { error: null }; }
    }
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { permisoHistoria, sesion(rol) { usuario = { id: "administrador" }; perfil = { rol }; } };`
  );
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion("admin");
  respuestas.push("usuario@example.test", "24");
  await app.permisoHistoria("historia", false);
  assert.equal(llamadas[0].nombre, "conceder_edicion_historia");
  assert.equal(llamadas[0].params.historia, "historia");
  assert.equal(llamadas[0].params.destinatario, "usuario");
  assert.equal(llamadas[0].params.horas, 24);
  respuestas.push("usuario@example.test");
  await app.permisoHistoria("historia", true);
  assert.equal(llamadas[1].nombre, "revocar_edicion_historia");
  respuestas.push("usuario@example.test", "0");
  await app.permisoHistoria("historia", false);
  assert.equal(llamadas.length, 2);
  app.sesion("profesional");
  await app.permisoHistoria("historia", true);
  assert.equal(llamadas.length, 2);
});
