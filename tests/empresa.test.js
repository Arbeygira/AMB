const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function entorno() {
  const elementos = {};
  const elemento = id => elementos[id] ||= {
    value: "", textContent: "", className: "", disabled: false,
    classList: { add() {}, remove() {}, toggle() {} },
    reportValidity: () => true
  };
  const estado = { llamadas: [], error: null, actualizaciones: [] };
  const context = vm.createContext({
    document: { querySelector: s => elemento(s.slice(1)), addEventListener() {} },
    window: {}, Editor: { esc: s => s }, setTimeout: () => 1, clearTimeout() {},
    Informes: { actualizarEmpresa: (...args) => estado.actualizaciones.push(args) },
    sb: { rpc(nombre, args) {
      estado.llamadas.push({ nombre, args: JSON.parse(JSON.stringify(args)) });
      return Promise.resolve({ error: estado.error });
    } }
  });
  const archivo = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const fuente = archivo.replace(
    "return { nuevaHistoria, abrirHistoria, eliminarHistoria, permisoHistoria, cambiarRol, eliminarUsuario, editarRol, eliminarRol };",
    `return { guardarConfig, sesion(d) {
      usuario = { id: "usuario-1" }; perfil = { rol: "admin" };
      config = { nombre: "Empresa original", logo: "", otro: "conservado" };
      detallesEmpresa = d;
    }, estado() { return { config, detallesEmpresa }; } };`
  );
  assert.notEqual(fuente, archivo);
  vm.runInContext(fuente, context);
  const app = vm.runInContext("App", context);
  return { app, estado, elemento };
}

test("guarda los datos públicos y restringidos juntos sin perder configuración previa", async () => {
  const { app, estado, elemento } = entorno();
  app.sesion({ nit: "anterior", adicional: "conservado" });
  for (const [id, valor] of Object.entries({
    cfgNombre: " Nueva empresa ", cfgNit: " 123-4 ", cfgRepresentante: " Ana ",
    cfgTelefono: " 123 ", cfgCorreo: " info@example.test ", cfgDireccion: " Calle 1 ", cfgPie: " Pie propio "
  })) elemento(id).value = valor;
  await app.guardarConfig();
  const llamada = estado.llamadas[0];
  assert.equal(llamada.nombre, "guardar_configuracion_empresa");
  assert.deepEqual(llamada.args.config_publica, { nombre: "Nueva empresa", logo: "", otro: "conservado", pie: "Pie propio" });
  assert.deepEqual(llamada.args.detalles, { nit: "123-4", adicional: "conservado", representante: "Ana",
    telefono: "123", correo: "info@example.test", direccion: "Calle 1" });
  assert.equal(elemento("textoPie").textContent, "Pie propio");
  assert.equal(estado.actualizaciones.length, 1);
});

test("no aplica ni sobrescribe los datos cuando falla el guardado o no se cargaron", async () => {
  const { app, estado, elemento } = entorno();
  app.sesion({ nit: "anterior" });
  elemento("cfgNombre").value = "Cambio";
  elemento("cfgNit").value = "nuevo";
  estado.error = { message: "Fallo de base de datos" };
  await app.guardarConfig();
  assert.equal(app.estado().config.nombre, "Empresa original");
  assert.equal(app.estado().detallesEmpresa.nit, "anterior");
  assert.match(elemento("toast").textContent, /Fallo de base de datos/);
  assert.equal(estado.actualizaciones.length, 0);
  app.sesion(null);
  await app.guardarConfig();
  assert.equal(estado.llamadas.length, 1);
  assert.match(elemento("toast").textContent, /Recarga antes de guardar/);
});
