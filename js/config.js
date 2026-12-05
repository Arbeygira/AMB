// ===== Configuración de Supabase =====
// URL del proyecto y clave pública (publishable/anon). Es segura para el navegador.
const SUPABASE_URL = "https://wrceouwlrkrlksqktbiy.supabase.co";
const SUPABASE_KEY = "sb_publishable_h2vRWrKpxli-vDDSsmaBvg_g4qFc5r-";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
