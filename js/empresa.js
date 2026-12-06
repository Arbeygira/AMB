// Datos de empresa disponibles como origen en los diseños.
const Empresa = (() => {
  const origenes = {
    __empresa_nombre: "Empresa: nombre",
    __empresa_nit: "Empresa: NIT",
    __empresa_representante: "Empresa: representante legal",
    __empresa_telefono: "Empresa: teléfono",
    __empresa_correo: "Empresa: correo",
    __empresa_direccion: "Empresa: dirección"
  };
  const esOrigen = origen => Object.prototype.hasOwnProperty.call(origenes, origen);
  function valores(nombre, detalles) {
    const valor = clave => detalles === null ? null : (detalles[clave] || "");
    return {
      __empresa_nombre: nombre,
      __empresa_nit: valor("nit"),
      __empresa_representante: valor("representante"),
      __empresa_telefono: valor("telefono"),
      __empresa_correo: valor("correo"),
      __empresa_direccion: valor("direccion")
    };
  }
  function contenido(valor) {
    const el = document.createElement("div");
    el.className = "informe-valor empresa-valor";
    if (valor === null || valor === undefined) {
      el.dataset.empresaNoDisponible = "true";
      el.textContent = "Datos de empresa no disponibles";
    } else {
      el.textContent = valor;
    }
    return el;
  }
  return { origenes, esOrigen, valores, contenido };
})();
