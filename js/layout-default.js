// ===== Formato por defecto de la Historia Clínica =====
// Cada campo: id, label, type (text|textarea|date|number|select|checkbox|title),
// x, y (posición en px dentro de la hoja), w, h (tamaño), options (para select).
// La hoja mide 816px de ancho (tamaño carta a 96dpi) con 24px de margen interno.

const LAYOUT_DEFAULT = [
  // ---------- Encabezado ----------
  { id: "logo",             label: "Logo / Encabezado",       type: "image",    x: 24,  y: 8,   w: 140, h: 48 },
  { id: "titulo_hc",        label: "HISTORIA CLÍNICA",        type: "title",    x: 180, y: 12,  w: 612, h: 40 },

  // ---------- Datos del paciente ----------
  { id: "sec_paciente",     label: "1. DATOS DEL PACIENTE",   type: "title",    x: 24,  y: 64,  w: 768, h: 28 },
  { id: "nombre",           label: "Nombres y apellidos",     type: "text",     x: 24,  y: 100, w: 384, h: 56 },
  { id: "tipo_doc",         label: "Tipo de documento",       type: "select",   x: 416, y: 100, w: 184, h: 56, options: ["CC", "TI", "CE", "RC", "Pasaporte"] },
  { id: "documento",        label: "Número de documento",     type: "text",     x: 608, y: 100, w: 184, h: 56 },
  { id: "fecha_nacimiento", label: "Fecha de nacimiento",     type: "date",     x: 24,  y: 164, w: 184, h: 56 },
  { id: "edad",             label: "Edad",                    type: "number",   x: 216, y: 164, w: 96,  h: 56 },
  { id: "sexo",             label: "Sexo",                    type: "select",   x: 320, y: 164, w: 136, h: 56, options: ["Masculino", "Femenino", "Otro"] },
  { id: "estado_civil",     label: "Estado civil",            type: "select",   x: 464, y: 164, w: 160, h: 56, options: ["Soltero(a)", "Casado(a)", "Unión libre", "Divorciado(a)", "Viudo(a)"] },
  { id: "telefono",         label: "Teléfono",                type: "text",     x: 632, y: 164, w: 160, h: 56 },
  { id: "direccion",        label: "Dirección de residencia", type: "text",     x: 24,  y: 228, w: 384, h: 56 },
  { id: "eps",              label: "EPS / Aseguradora",       type: "text",     x: 416, y: 228, w: 192, h: 56 },
  { id: "ocupacion",        label: "Ocupación",               type: "text",     x: 616, y: 228, w: 176, h: 56 },

  // ---------- Consulta ----------
  { id: "sec_consulta",     label: "2. CONSULTA",             type: "title",    x: 24,  y: 300, w: 768, h: 28 },
  { id: "fecha_consulta",   label: "Fecha de consulta",       type: "date",     x: 24,  y: 336, w: 184, h: 56 },
  { id: "motivo",           label: "Motivo de consulta",      type: "textarea", x: 216, y: 336, w: 576, h: 72 },
  { id: "enfermedad_actual",label: "Enfermedad actual",       type: "textarea", x: 24,  y: 416, w: 768, h: 88 },

  // ---------- Antecedentes ----------
  { id: "sec_antecedentes", label: "3. ANTECEDENTES",         type: "title",    x: 24,  y: 516, w: 768, h: 28 },
  { id: "ant_personales",   label: "Personales / Patológicos",type: "textarea", x: 24,  y: 552, w: 384, h: 80 },
  { id: "ant_familiares",   label: "Familiares",              type: "textarea", x: 416, y: 552, w: 376, h: 80 },
  { id: "ant_quirurgicos",  label: "Quirúrgicos",             type: "textarea", x: 24,  y: 640, w: 384, h: 72 },
  { id: "alergias",         label: "Alergias",                type: "textarea", x: 416, y: 640, w: 376, h: 72 },

  // ---------- Signos vitales ----------
  { id: "sec_vitales",      label: "4. SIGNOS VITALES",       type: "title",    x: 24,  y: 724, w: 768, h: 28 },
  { id: "ta",               label: "T.A. (mmHg)",             type: "text",     x: 24,  y: 760, w: 120, h: 56 },
  { id: "fc",               label: "F.C. (lpm)",              type: "number",   x: 152, y: 760, w: 112, h: 56 },
  { id: "fr",               label: "F.R. (rpm)",              type: "number",   x: 272, y: 760, w: 112, h: 56 },
  { id: "temp",             label: "Temp (°C)",               type: "number",   x: 392, y: 760, w: 112, h: 56 },
  { id: "sat",              label: "SatO₂ (%)",               type: "number",   x: 512, y: 760, w: 112, h: 56 },
  { id: "peso",             label: "Peso (kg)",               type: "number",   x: 632, y: 760, w: 76,  h: 56 },
  { id: "talla",            label: "Talla (cm)",              type: "number",   x: 716, y: 760, w: 76,  h: 56 },

  // ---------- Examen físico y diagnóstico ----------
  { id: "sec_examen",       label: "5. EXAMEN FÍSICO",        type: "title",    x: 24,  y: 832, w: 768, h: 28 },
  { id: "examen_fisico",    label: "Hallazgos del examen físico", type: "textarea", x: 24, y: 868, w: 768, h: 96 },
  { id: "sec_dx",           label: "6. DIAGNÓSTICO Y PLAN",   type: "title",    x: 24,  y: 976, w: 768, h: 28 },
  { id: "diagnostico",      label: "Diagnóstico(s)",          type: "textarea", x: 24,  y: 1012, w: 768, h: 72 },
  { id: "plan",             label: "Plan de manejo / Tratamiento", type: "textarea", x: 24, y: 1092, w: 768, h: 88 },
  { id: "remision",         label: "¿Requiere traslado / remisión?", type: "checkbox", x: 24, y: 1192, w: 220, h: 36 },
  { id: "profesional",      label: "Profesional que atiende", type: "text",     x: 256, y: 1188, w: 320, h: 56 },
  { id: "registro_prof",    label: "Registro profesional",    type: "text",     x: 584, y: 1188, w: 208, h: 56 },

  // Campos condicionales: solo se muestran si se marca la casilla "remision"
  { id: "remision_destino", label: "¿A dónde se traslada / remite?", type: "text", x: 24,  y: 1256, w: 384, h: 56, visible_si: "remision" },
  { id: "remision_recibe",  label: "¿Quién recibe al paciente?",     type: "text", x: 416, y: 1256, w: 376, h: 56, visible_si: "remision" },

  // ---------- Registro fotográfico (APH) ----------
  { id: "sec_aph",   label: "7. REGISTRO FOTOGRÁFICO (APH)", type: "title",    x: 24, y: 1328, w: 768, h: 28 },
  { id: "aph",       label: "¿Atención prehospitalaria (APH)?", type: "checkbox", x: 24, y: 1364, w: 300, h: 36 },
  { id: "fotos_aph", label: "Fotos de la atención", type: "foto", x: 24, y: 1408, w: 768, h: 170, visible_si: "aph" },

  // ---------- Firmas (mouse / táctil / lápiz) ----------
  { id: "firma_profesional", label: "Firma del profesional", type: "firma", x: 24,  y: 1596, w: 376, h: 108 },
  { id: "firma_paciente",    label: "Firma del paciente",    type: "firma", x: 416, y: 1596, w: 376, h: 108 },

  // ---------- Pie de página ----------
  { id: "pie_pagina",       label: "Pie de página", type: "label", x: 24, y: 1720, w: 768, h: 48,
    text: "Institución AMB · Dirección · Teléfono · Correo\nDocumento generado por el sistema de historia clínica" }
];
