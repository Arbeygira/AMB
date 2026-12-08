import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const origins = (Deno.env.get("ALLOWED_ORIGINS") || "https://arbeygira.github.io,http://localhost:8123")
  .split(",").map(s => s.trim());

Deno.serve(async req => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Access-Control-Allow-Origin": origins.includes(origin) ? origin : origins[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.includes(origin)) return reply(403, { error: "Origen no autorizado" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "Metodo no permitido" });
  const bearer = req.headers.get("authorization");
  if (!bearer?.startsWith("Bearer ")) return reply(401, { error: "Inicia sesion" });
  const { data: auth, error: authError } = await admin.auth.getUser(bearer.slice(7));
  if (authError || !auth.user) return reply(401, { error: "Sesion invalida" });
  const { data: profile, error: profileError } = await admin.from("perfiles")
    .select("rol").eq("id", auth.user.id).single();
  if (profileError) {
    console.error("No se pudo validar el administrador", profileError.code);
    return reply(500, { error: "No se pudo validar el rol" });
  }
  if (!["admin", "dueno"].includes(profile.rol)) return reply(403, { error: "No tienes permiso para gestionar usuarios" });
  let body;
  try { body = await req.json(); }
  catch { return reply(400, { error: "Solicitud JSON invalida" }); }
  if (body.action === "delete") {
    if (profile.rol !== "admin") return reply(403, { error: "Solo administradores pueden eliminar usuarios" });
    if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id))
      return reply(400, { error: "Usuario invalido" });
    if (body.id === auth.user.id) return reply(403, { error: "No puedes eliminar tu propia cuenta" });
    // Revoca permisos primero: los JWT existentes dejan de acceder por RLS.
    const { data: target, error: targetError } = await admin.from("perfiles")
      .update({ rol: "pendiente" }).eq("id", body.id).select("id").single();
    if (targetError || !target) return reply(400, { error: "No se pudo revocar el acceso al usuario" });
    const { error } = await admin.auth.admin.deleteUser(body.id);
    if (error) {
      console.error("Fallo al eliminar usuario", error.code);
      return reply(500, { error: "No se pudo eliminar la cuenta; su acceso quedo revocado. Reintenta." });
    }
    return reply(200, { success: true });
  }
  if (body.action !== "create") return reply(400, { error: "Accion invalida" });
  const { nombre, email, password, rol } = body;
  if (typeof nombre !== "string" || !nombre.trim() || typeof email !== "string" ||
      !email.includes("@") || typeof password !== "string" || password.length < 6 || typeof rol !== "string")
    return reply(400, { error: "Completa nombre, correo, rol y contrasena (minimo 6 caracteres)" });
  if (profile.rol === "dueno" && rol !== "profesional")
    return reply(403, { error: "El Dueño solo puede crear usuarios con rol Profesional" });
  const { data: role, error: roleError } = await admin.from("roles").select("id").eq("id", rol).single();
  if (roleError || !role) return reply(400, { error: "Rol inexistente" });
  const { data, error } = await admin.auth.admin.createUser({
    email: email.trim(), password, email_confirm: true, user_metadata: { nombre: nombre.trim() },
  });
  if (error) return reply(400, { error: error.message });
  const { error: assignError } = await admin.from("perfiles")
    .update({ nombre: nombre.trim(), rol }).eq("id", data.user.id).select("id").single();
  if (assignError) {
    const { error: rollbackError } = await admin.auth.admin.deleteUser(data.user.id);
    console.error("Fallo al asignar rol", assignError.code, "rollback", rollbackError?.code);
    return reply(500, { error: rollbackError
      ? "No se pudo asignar el rol. La cuenta quedo pendiente; revisala en Administracion."
      : "No se pudo asignar el rol; la creacion fue cancelada." });
  }
  return reply(200, { success: true });
});
