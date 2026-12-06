// Datos independientes para cada persona incluida en un informe.
const Personal = (() => {
  let personas = [];
  let inicializadas = new Set();
  let editable = false;
  let avisar = () => {};
  let revision = 0;
  let pendientes = 0;
  let firmas = [];
  const copia = valor => JSON.parse(JSON.stringify(valor));
  const imagenValida = valor => typeof valor === "string" && /^data:image\/(?:png|jpeg|webp);base64,/.test(valor);
  const secciones = formato => (formato.secciones || []).filter(s => s.tipo === "personal");

  function configurar(puede, toast) { editable = puede; avisar = toast; }
  function limpiar() { revision++; personas = []; inicializadas = new Set(); firmas = []; }
  function obtener() { return copia(personas); }
  function obtenerInicializadas() { return [...inicializadas]; }
  function comprobar(valor, plantillas) {
    if (valor === undefined) valor = [];
    if (!Array.isArray(valor) || valor.some(p => !p || typeof p.id !== "string" ||
        typeof p.seccion !== "string" || !p.campos || typeof p.campos !== "object" || Array.isArray(p.campos) ||
        (p.etiquetas !== undefined && (!p.etiquetas || typeof p.etiquetas !== "object" || Array.isArray(p.etiquetas)))) ||
        new Set(valor.map(p => p.id)).size !== valor.length)
      throw new Error("Los datos guardados del personal tienen un formato inválido.");
    if (plantillas !== undefined && (!Array.isArray(plantillas) || plantillas.some(id => typeof id !== "string")))
      throw new Error("Las plantillas de personal guardadas tienen un formato inválido.");
    return valor;
  }
  function cargar(valor, plantillas) {
    valor = comprobar(valor, plantillas);
    revision++;
    personas = copia(valor);
    inicializadas = new Set([...(plantillas || []), ...personas.map(p => p.seccion)]);
  }
  function agregar(seccion) {
    if (!editable) throw new Error("No tienes permiso para modificar el informe.");
    personas.push({ id: crypto.randomUUID(), seccion: seccion.id, campos: {} });
    inicializadas.add(seccion.id);
  }
  function inicializar(formato) {
    if (!editable) return;
    secciones(formato).forEach(seccion => {
      if (!inicializadas.has(seccion.id)) agregar(seccion);
    });
  }
  function eliminar(id) {
    if (!editable) throw new Error("No tienes permiso para modificar el informe.");
    personas = personas.filter(p => p.id !== id);
  }
  function validar(formato) {
    for (const persona of personas) {
      for (const valor of Object.values(persona.campos)) {
        if (Array.isArray(valor)) {
          if (valor.some(f => !imagenValida(f))) throw new Error("Hay fotos de personal inválidas.");
        } else if (typeof valor !== "string" && typeof valor !== "boolean") {
          throw new Error("Hay datos de personal con un formato inválido.");
        }
      }
    }
  }
  function estructura(persona, formato) {
    const seccion = secciones(formato).find(s => s.id === persona.seccion);
    const originales = seccion?.campos || [];
    const perdidos = [];
    const incompatibles = new Set();
    Object.entries(persona.campos).forEach(([id, valor]) => {
      const campo = originales.find(c => c.id === id);
      const compatible = campo && !Empresa.esOrigen(campo.origen) &&
        (campo.type === "foto" ? Array.isArray(valor) :
          campo.type === "firma" ? typeof valor === "string" && (!valor || imagenValida(valor)) :
          campo.type === "checkbox" ? typeof valor === "boolean" :
          campo.type === "select" ? typeof valor === "string" && (!valor || (campo.options || []).includes(valor)) :
          campo.type === "date" ? typeof valor === "string" && (!valor ||
            (/^\d{4}-\d{2}-\d{2}$/.test(valor) && Number.isFinite(Date.parse(valor)) &&
              new Date(valor).toISOString().slice(0, 10) === valor)) :
          campo.type === "number" ? typeof valor === "string" && (!valor ||
            /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(valor)) :
          ["text", "textarea"].includes(campo.type) && typeof valor === "string");
      if (compatible) return;
      if (campo) incompatibles.add(id);
      if (valor === "" || (Array.isArray(valor) && !valor.length)) return;
      const type = Array.isArray(valor) ? "foto" : typeof valor === "boolean" ? "checkbox" :
        imagenValida(valor) ? "firma" : "textarea";
      perdidos.push({ id, type, label: persona.etiquetas?.[id] || campo?.label || "Campo " + id });
    });
    const campos = originales.filter(c => !incompatibles.has(c.id));
    if (!seccion || perdidos.length) {
      let y = Math.max(24, ...campos.map(c => c.y + c.h + 16));
      campos.push({ id: "__titulo_personal_recuperado", type: "title",
        label: "Información de personal fuera del diseño", x: 24, y, w: 768, h: 40 });
      y += 56;
      perdidos.forEach(c => {
        const h = c.type === "foto" ? 360 : c.type === "firma" ? 144 : c.type === "checkbox" ? 56 : 120;
        campos.push({ ...c, x: 24, y, w: 768, h });
        y += h + 16;
      });
    }
    return { campos, recuperados: !seccion || perdidos.length > 0 };
  }
  function recuperados(formato) {
    return personas.filter(persona => estructura(persona, formato).recuperados).length;
  }
  function controles(formato, activo, actualizar) {
    const panel = document.getElementById("gestionPersonal");
    const plantillas = secciones(formato);
    panel.classList.toggle("hidden", !editable || !activo || (!plantillas.length && !personas.length));
    const seleccionar = document.getElementById("selPlantillaPersonal");
    const anterior = seleccionar.value;
    seleccionar.replaceChildren();
    plantillas.forEach(s => {
      const opcion = document.createElement("option");
      opcion.value = s.id; opcion.textContent = s.nombre;
      seleccionar.appendChild(opcion);
    });
    if (plantillas.some(s => s.id === anterior)) seleccionar.value = anterior;
    document.getElementById("btnAgregarPersonal").disabled = !plantillas.length;
    const lista = document.getElementById("listaPersonal");
    lista.replaceChildren();
    personas.forEach((p, i) => {
      const fila = document.createElement("div");
      fila.className = "personal-fila";
      const nombre = document.createElement("span");
      nombre.textContent = `${plantillas.find(s => s.id === p.seccion)?.nombre || "Plantilla no disponible"} ${i + 1}`;
      const quitar = document.createElement("button");
      quitar.type = "button"; quitar.className = "btn small danger"; quitar.textContent = "Quitar";
      quitar.addEventListener("click", () => {
        if (pendientes) { avisar("Espera a que terminen de cargarse las fotos.", "error"); return; }
        if (!confirm("¿Quitar esta persona y sus datos del informe?")) return;
        eliminar(p.id); actualizar();
      });
      fila.append(nombre, quitar); lista.appendChild(fila);
    });
    document.getElementById("btnAgregarPersonal").onclick = () => {
      if (pendientes) { avisar("Espera a que terminen de cargarse las fotos.", "error"); return; }
      const seccion = plantillas.find(s => s.id === seleccionar.value);
      if (!seccion) { avisar("Selecciona una plantilla de personal.", "error"); return; }
      agregar(seccion); actualizar();
    };
  }
  function firma(div, canvas, campo, persona) {
    canvas.width = Math.max(64, campo.w - 2);
    canvas.height = Math.max(40, campo.h - 24);
    const ctx = canvas.getContext("2d");
    ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    let lista = !persona.campos[campo.id];
    if (!lista) {
      const img = new Image();
      const carga = new Promise((resolve, reject) => {
        img.onload = () => { ctx.drawImage(img, 0, 0, canvas.width, canvas.height); lista = true; resolve(); };
        img.onerror = () => reject(new Error("No se pudo cargar una firma del personal."));
      }).catch(error => error);
      firmas.push(carga);
      img.src = persona.campos[campo.id];
    }
    let dibujando = false;
    const pos = e => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
    };
    canvas.addEventListener("pointerdown", e => {
      if (!editable) return;
      if (!lista) { avisar("Espera a que cargue la firma.", "error"); return; }
      e.preventDefault(); canvas.setPointerCapture(e.pointerId); dibujando = true;
      const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.1, y); ctx.stroke();
      persona.campos[campo.id] = canvas.toDataURL("image/png");
      (persona.etiquetas ||= {})[campo.id] = campo.label;
    });
    canvas.addEventListener("pointermove", e => {
      if (!dibujando) return;
      const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke();
      persona.campos[campo.id] = canvas.toDataURL("image/png");
    });
    ["pointerup", "pointercancel"].forEach(evento => canvas.addEventListener(evento, () => { dibujando = false; }));
    const borrar = div.querySelector(".firma-limpiar");
    borrar.disabled = !editable;
    borrar.addEventListener("click", () => {
      if (!lista) { avisar("Espera a que cargue la firma.", "error"); return; }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      persona.campos[campo.id] = "";
    });
  }
  function fotos(box, campo, persona, ajustar, actualizar) {
    const grid = box.querySelector(".fotos-grid");
    if (campo.fotoTamano) box.style.setProperty("--foto-tamano", Math.max(48, Math.min(768, campo.fotoTamano)) + "px");
    else {
      box.classList.add("fotos-personal-auto");
      box.style.setProperty("--foto-alto", Math.max(48, campo.h - 80) + "px");
    }
    function pintar() {
      grid.replaceChildren();
      (persona.campos[campo.id] || []).forEach((src, i) => {
        const thumb = document.createElement("div"); thumb.className = "foto-thumb";
        const img = document.createElement("img"); img.src = src; img.alt = `Foto ${i + 1}`;
        img.addEventListener("click", () => {
          const visor = document.createElement("div"); visor.className = "lightbox";
          const ampliada = document.createElement("img"); ampliada.src = src; ampliada.alt = "Foto ampliada";
          visor.appendChild(ampliada); visor.addEventListener("click", () => visor.remove());
          document.body.appendChild(visor);
        });
        thumb.appendChild(img);
        if (editable) {
          const borrar = document.createElement("button"); borrar.type = "button";
          borrar.className = "foto-borrar"; borrar.textContent = "✕"; borrar.title = "Eliminar foto";
          borrar.addEventListener("click", () => {
            if (!confirm("¿Eliminar esta foto?")) return;
            persona.campos[campo.id].splice(i, 1); pintar();
          });
          thumb.appendChild(borrar);
        }
        grid.appendChild(thumb);
      });
      ajustar();
    }
    const camara = box.querySelector(".inp-foto-camara");
    const archivos = box.querySelector(".inp-foto-archivo");
    box.querySelector(".foto-tomar").addEventListener("click", () => camara.click());
    box.querySelector(".foto-subir").addEventListener("click", () => archivos.click());
    [camara, archivos].forEach(input => input.addEventListener("change", async () => {
      const seleccion = [...input.files]; input.value = "";
      if (!seleccion.length || !editable) return;
      const actual = revision;
      pendientes++;
      try {
        const nuevas = await Promise.all(seleccion.map(file => new Promise((resolve, reject) => {
          Editor.procesarImagen(file, data => data ? resolve(data) : reject(new Error("No se pudo procesar una imagen.")));
        })));
        if (actual !== revision || !personas.includes(persona)) return;
        persona.campos[campo.id] = (persona.campos[campo.id] || []).concat(nuevas);
        (persona.etiquetas ||= {})[campo.id] = campo.label;
        actualizar();
      } catch (error) { if (actual === revision) avisar(error.message, "error"); }
      finally { pendientes--; }
    }));
    if (!editable) box.querySelector(".fotos-acciones").classList.add("hidden");
    pintar();
  }
  function render(root, formato, empresa, actualizar) {
    firmas = [];
    personas.forEach(persona => {
      const { campos } = estructura(persona, formato);
      const sheet = document.createElement("section");
      sheet.id = "informe_personal_" + persona.id;
      sheet.className = "sheet informe-hoja informe-portada";
      const divs = {};
      campos.forEach(campo => {
        const div = document.createElement("div");
        div.className = "campo tipo-" + (Empresa.esOrigen(campo.origen) ? "text" : campo.type);
        div.dataset.campoLayout = campo.id;
        Object.assign(div.style, { left: campo.x + "px", top: campo.y + "px", width: campo.w + "px", height: campo.h + "px" });
        if (Empresa.esOrigen(campo.origen)) {
          const label = document.createElement("label"); label.textContent = campo.label;
          div.append(label, Empresa.contenido(empresa?.[campo.origen]));
        } else {
          div.innerHTML = Editor.contenidoCampo(campo, false);
        }
        sheet.appendChild(div);
        divs[campo.id] = div;
      });
      root.appendChild(sheet);
      function ajustar() {
        Editor.ajustarTexto(sheet, campos);
        window.dispatchEvent(new Event("resize"));
      }
      function condiciones() {
        campos.forEach(c => {
          if (c.visible_si) divs[c.id].style.display = persona.campos[c.visible_si] ? "" : "none";
        });
      }
      campos.forEach(campo => {
        const div = divs[campo.id];
        const input = div.querySelector("[data-campo]");
        if (!input) return;
        if (campo.type === "firma") firma(div, input, campo, persona);
        else if (campo.type === "foto") fotos(input, campo, persona, ajustar, actualizar);
        else {
          if (campo.type === "checkbox") input.checked = !!persona.campos[campo.id];
          else input.value = persona.campos[campo.id] ?? "";
          input.disabled = !editable;
          input.addEventListener("input", () => {
            persona.campos[campo.id] = campo.type === "checkbox" ? input.checked : input.value;
            (persona.etiquetas ||= {})[campo.id] = campo.label;
            condiciones(); ajustar();
          });
        }
      });
      condiciones(); ajustar();
    });
  }
  async function esperarFirmas() {
    const error = (await Promise.all(firmas)).find(valor => valor instanceof Error);
    if (error) throw error;
  }
  return { configurar, limpiar, obtener, obtenerInicializadas, comprobar, cargar, agregar, eliminar, inicializar, validar, recuperados, controles, render,
    ocupada: () => pendientes > 0, esperarFirmas };
})();
