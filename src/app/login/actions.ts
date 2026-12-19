"use server";

import { createServiceClient } from "@/lib/supabase/service";

// Tras un "credenciales inválidas" del login con correo, distingue si ese correo tiene cuenta en
// Lemy, para dar un mensaje específico ("no existe" vs "contraseña incorrecta"). Decisión de
// producto (dic 2026): se prioriza la claridad sobre ocultar qué correos tienen cuenta.
export async function loginEmailHasAccount(email: string): Promise<boolean | null> {
  const clean = String(email ?? "").trim().toLowerCase();
  if (!clean || clean.length > 254 || !clean.includes("@")) return null;
  try {
    const { data, error } = await createServiceClient().rpc("lemy_existing_emails", { p_emails: [clean] });
    if (error) return null;
    return (data ?? []).length > 0;
  } catch {
    return null;
  }
}
