const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function entorno() {
  const elementos = {};
  const elemento = id => {
    if (!elementos[id]) {
      const clases = new Set(id === "menuPerfil" ? ["hidden"] : []);
      const atributos = {};
      elementos[id] = {
        value: "", textContent: "", className: "", disabled: false, open: false,
        classList: { add: c => clases.add(c), remove: c => clases.delete(c), contains: c => clases.has(c) },
        setAttribute: (nombre, valor) => { atributos[nombre] = valor; },
        getAttribute: nombre => atributos[nombre]
      };
    }
    return elementos[id];
  };
  elemento("dialogPerfil").open = true;
  elemento("formClavePerfil").reset = () => {
    for (const id of ["perfilClaveActual", "perfilClaveNueva", "perfilClaveConfirmar"]) elemento(id).value = "";
  };
  const estado = {
    rpcCalls: [], updateCalls: [], signOuts: 0,
    rpcResult: { data: "Beatriz", error: null },
    authResult: { data: { user: { id: "usuario-1" } }, error: null },
    updateResult: { error: null }
  };
  const verificador = { auth: {
    signInWithPassword: () => Promise.resolve(estado.authResult),
    signOut: () => { estado.signOuts++; return Promise.resolve({ error: null }); }
  } };
  const context = vm.createContext({
    document: {
      querySelector: selector => elemento(selector.slice(1)),
      addEventListener() {}
    },
    window: { supabase: { createClient: () => verificador } },
    crypto: { randomUUID: () => "fixture" },
    SUPABASE_URL: "https://example.test", SUPABASE_KEY: "fixture",
    Editor: { esc: s => s },
    sb: {
      rpc: (nombre, args) => {
        estado.rpcCalls.push({ nombre, args });
        return Promise.resolve(estado.rpcResult);
      },
      auth: { updateUser: datos => {
        estado.updateCalls.push(datos);
        return Promise.resolve(estado.updateResult);
      } }
    }
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { guardarNombrePropio, guardarClavePropia, alternarMenuPerfil,
      sesion(u, p, r = []) { usuario = u; perfil = p; roles = r; },
      cerrar() { versionPerfil++; document.querySelector("#dialogPerfil").open = false; },
      perfil() { return perfil; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  app.sesion({ id: "usuario-1", email: "usuario@example.test" }, { nombre: "Ana", rol: "profesional" });
  const evento = { preventDefault() {} };
  return { app, estado, elemento, evento };
}

test("muestra el rol en el menú sin abrir la edición y permite cerrarlo", () => {
  const { app, elemento } = entorno();
  app.sesion({ id: "usuario-1", email: "usuario@example.test" },
    { nombre: "Ana", rol: "auxiliar" }, [{ id: "auxiliar", nombre: "Auxiliar asistencial" }]);
  elemento("dialogPerfil").open = false;
  app.alternarMenuPerfil();
  assert.equal(elemento("userRol").textContent, "Auxiliar asistencial");
  assert.equal(elemento("menuPerfil").classList.contains("hidden"), false);
  assert.equal(elemento("btnPerfil").getAttribute("aria-expanded"), "true");
  assert.equal(elemento("dialogPerfil").open, false);
  app.alternarMenuPerfil();
  assert.equal(elemento("menuPerfil").classList.contains("hidden"), true);
  assert.equal(elemento("btnPerfil").getAttribute("aria-expanded"), "false");
});

test("actualiza solo el nombre propio y muestra los errores de la RPC", async () => {
  const { app, estado, elemento, evento } = entorno();
  elemento("perfilNombre").value = "  Beatriz  ";
  await app.guardarNombrePropio(evento);
  assert.equal(estado.rpcCalls[0].nombre, "actualizar_nombre_propio");
  assert.deepEqual(JSON.parse(JSON.stringify(estado.rpcCalls[0].args)), { nuevo_nombre: "Beatriz" });
  assert.equal(app.perfil().nombre, "Beatriz");
  assert.equal(app.perfil().rol, "profesional");
  assert.equal(elemento("userInicial").textContent, "B");
  estado.rpcResult = { data: null, error: { message: "fallo simulado" } };
  elemento("perfilNombre").value = "Carla";
  await app.guardarNombrePropio(evento);
  assert.match(elemento("perfilMensaje").textContent, /fallo simulado/);
  assert.equal(app.perfil().nombre, "Beatriz");
  elemento("perfilNombre").value = "   ";
  await app.guardarNombrePropio(evento);
  assert.equal(estado.rpcCalls.length, 2);
});

test("comprueba la contraseña actual y no oculta errores ni discrepancias", async () => {
  const { app, estado, elemento, evento } = entorno();
  elemento("perfilClaveActual").value = "actual";
  elemento("perfilClaveNueva").value = "nueva123";
  elemento("perfilClaveConfirmar").value = "distinta";
  await app.guardarClavePropia(evento);
  assert.match(elemento("perfilMensaje").textContent, /no coinciden/);
  assert.equal(estado.updateCalls.length, 0);
  elemento("perfilClaveConfirmar").value = "nueva123";
  estado.authResult = { data: {}, error: { message: "Invalid login credentials" } };
  await app.guardarClavePropia(evento);
  assert.match(elemento("perfilMensaje").textContent, /contraseña incorrectos/);
  assert.equal(estado.updateCalls.length, 0);
  estado.authResult = { data: { user: { id: "usuario-1" } }, error: null };
  estado.updateResult = { error: { message: "error de Supabase" } };
  await app.guardarClavePropia(evento);
  assert.match(elemento("perfilMensaje").textContent, /error de Supabase/);
  estado.updateResult = { error: null };
  await app.guardarClavePropia(evento);
  assert.equal(elemento("perfilMensaje").textContent, "Contraseña actualizada.");
  assert.equal(elemento("perfilClaveActual").value, "");
  assert.equal(estado.signOuts, 2);
});

test("no cambia la contraseña si se cierra el perfil durante la verificación", async () => {
  const { app, estado, elemento, evento } = entorno();
  let completar;
  estado.authResult = new Promise(resolve => { completar = resolve; });
  elemento("perfilClaveActual").value = "actual";
  elemento("perfilClaveNueva").value = "nueva123";
  elemento("perfilClaveConfirmar").value = "nueva123";
  const pendiente = app.guardarClavePropia(evento);
  app.cerrar();
  completar({ data: { user: { id: "usuario-1" } }, error: null });
  await pendiente;
  assert.equal(estado.updateCalls.length, 0);
  assert.equal(estado.signOuts, 1);
});
