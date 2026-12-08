const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function servidor(rol) {
  const acciones = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: "solicitante" } }, error: null }),
      admin: {
        createUser: async datos => { acciones.push(["crear", datos]); return { data: { user: { id: "nuevo" } }, error: null }; },
        deleteUser: async id => { acciones.push(["eliminar", id]); return { error: null }; }
      }
    },
    from(tabla) {
      return {
        select() { return this; }, eq() { return this; },
        update(datos) { acciones.push(["actualizar", datos]); return this; },
        async single() { return { data: tabla === "perfiles" ? { id: "nuevo", rol } : { id: "profesional" }, error: null }; }
      };
    }
  };
  let handler;
  const context = vm.createContext({
    createClient: () => client, Request, Response, console,
    Deno: { env: { get: nombre => ({ SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: "prueba" })[nombre] },
      serve: fn => { handler = fn; } }
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "manage-users", "index.ts"), "utf8")
    .replace(/^import .*;\s*/, "")
    .replace(/Deno\.env\.get\(("SUPABASE_[A-Z_]+")\)!/g, "Deno.env.get($1)")
    .replace("status: number", "status").replace("body: object", "body");
  vm.runInContext(archivo, context);
  return { acciones, pedir: body => handler(new Request("https://example.test", {
    method: "POST", headers: { authorization: "Bearer token", "content-type": "application/json" }, body: JSON.stringify(body)
  })) };
}

test("el Dueño solo crea usuarios profesionales y no puede eliminarlos ni asignar otros roles", async () => {
  const { acciones, pedir } = servidor("dueno");
  const datos = { action: "create", nombre: "Prueba", email: "u@example.test", password: "123456", rol: "profesional" };
  assert.equal((await pedir(datos)).status, 200);
  assert.equal(acciones.filter(a => a[0] === "crear").length, 1);
  assert.equal((await pedir({ ...datos, rol: "admin" })).status, 403);
  assert.equal((await pedir({ ...datos, rol: "dueno" })).status, 403);
  assert.equal((await pedir({ action: "delete", id: "00000000-0000-0000-0000-000000000001" })).status, 403);
  assert.equal((await pedir({ action: "update", rol: "admin" })).status, 400);
  assert.equal(acciones.filter(a => a[0] === "crear").length, 1);
  assert.equal(acciones.filter(a => a[0] === "eliminar").length, 0);
});

test("otros usuarios no pueden crear cuentas y el administrador conserva esa facultad", async () => {
  const datos = { action: "create", nombre: "Prueba", email: "u@example.test", password: "123456", rol: "admin" };
  assert.equal((await servidor("profesional").pedir(datos)).status, 403);
  assert.equal((await servidor("admin").pedir(datos)).status, 200);
});

test("el Dueño ve el formulario de creación sin controles de modificación ni eliminación", async () => {
  const elementos = {};
  const elemento = selector => elementos[selector] ||= {
    value: "", innerHTML: "", textContent: "", disabled: false,
    classList: { toggle(nombre, ocultar) { this[nombre] = ocultar; }, add() {}, remove() {} }
  };
  const llamadas = [];
  const context = vm.createContext({
    document: { querySelector: elemento, addEventListener() {} },
    Editor: { esc: String }, setTimeout() {}, clearTimeout() {},
    sb: { functions: { async invoke(_nombre, { body }) { llamadas.push(body); return { data: { success: true }, error: null }; } } }
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { abrirAdmin, crearUsuario, sesion() { usuario = { id: "dueño" }; perfil = { rol: "dueno" }; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion();
  app.abrirAdmin();
  assert.equal(elemento("#panelUsuarios").classList.hidden, false);
  assert.equal(elemento("#tablaUsuariosWrap").classList.hidden, true);
  assert.equal(elemento("#panelRoles").classList.hidden, true);
  assert.equal(elemento("#nuRol").value, "profesional");
  elemento("#nuNombre").value = "Prueba";
  elemento("#nuEmail").value = "u@example.test";
  elemento("#nuPass").value = "123456";
  await app.crearUsuario();
  assert.equal(llamadas[0].rol, "profesional");
  elemento("#nuNombre").value = "Prueba";
  elemento("#nuEmail").value = "u@example.test";
  elemento("#nuPass").value = "123456";
  elemento("#nuRol").value = "admin";
  await app.crearUsuario();
  assert.equal(llamadas.length, 1);
});
