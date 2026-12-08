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
  const llamadas = [];
  let falloOtro = false;
  class Elemento {
    constructor() {
      this.children = []; this.dataset = {}; this.value = ""; this.textContent = "";
      this.classList = { toggle() {} };
    }
    append(...els) { this.children.push(...els); }
    appendChild(el) { this.children.push(el); }
    replaceChildren() { this.children = []; }
    querySelectorAll() { return this.children.map(label => label.children[0]).filter(c => c.checked); }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const elemento = id => elementos[id] ||= new Elemento();
  elemento("#horasPermisos").value = "24";
  const context = vm.createContext({
    document: { querySelector: elemento, createElement: () => new Elemento(), addEventListener() {} },
    Editor: { esc: String }, setTimeout() {}, clearTimeout() {},
    sb: {
      from(tabla) {
        return { select() { return this; }, eq() { return this; }, order() { return this; },
          async range() { return { data: tabla === "perfiles"
            ? [{ id: "usuario", nombre: "Usuario", email: "usuario@example.test", rol: "profesional" },
              { id: "otro", nombre: "Otro", email: "otro@example.test", rol: "profesional" }]
            : [{ usuario_id: "usuario", vence_en: "2026-12-10T00:00:00Z" }], error: null }; }
        };
      },
      async rpc(nombre, params) {
        llamadas.push({ nombre, params });
        return { error: falloOtro && params.destinatario === "otro" ? { message: "Fallo simulado" } : null };
      }
    }
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { permisoHistoria, aplicarPermisosHistoria, sesion(rol) { usuario = { id: "administrador" }; perfil = { rol };
      roles = [{ id: "profesional", permisos: { historias_pdf: true } }]; } };`
  );
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion("admin");
  await app.permisoHistoria("historia", false);
  const opciones = elemento("#usuariosPermisos").children;
  assert.equal(opciones.length, 2);
  opciones[0].children[0].checked = true;
  opciones[1].children[0].checked = true;
  await app.aplicarPermisosHistoria();
  assert.equal(llamadas[0].nombre, "conceder_edicion_historia");
  assert.equal(llamadas[0].params.historia, "historia");
  assert.equal(llamadas[0].params.destinatario, "usuario");
  assert.equal(llamadas[0].params.horas, 24);
  assert.equal(llamadas[1].params.destinatario, "otro");
  await app.permisoHistoria("historia", true);
  assert.equal(elemento("#usuariosPermisos").children.length, 1);
  elemento("#usuariosPermisos").children[0].children[0].checked = true;
  await app.aplicarPermisosHistoria();
  assert.equal(llamadas[2].nombre, "revocar_edicion_historia");
  elemento("#horasPermisos").value = "0";
  await app.permisoHistoria("historia", false);
  elemento("#usuariosPermisos").children[0].children[0].checked = true;
  await app.aplicarPermisosHistoria();
  assert.equal(llamadas.length, 3);
  app.sesion("profesional");
  await app.permisoHistoria("historia", true);
  assert.equal(llamadas.length, 3);
  app.sesion("admin");
  elemento("#horasPermisos").value = "24";
  await app.permisoHistoria("historia", false);
  const pendientes = elemento("#usuariosPermisos").children;
  pendientes[0].children[0].checked = true;
  pendientes[1].children[0].checked = true;
  falloOtro = true;
  await app.aplicarPermisosHistoria();
  assert.equal(pendientes[0].children[0].checked, false);
  assert.equal(pendientes[1].children[0].checked, true);
  assert.match(elemento("#estadoPermisos").textContent, /1 autorización.*Fallo simulado/);
});
