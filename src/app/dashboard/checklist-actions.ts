"use server";

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

// Marca (una sola vez) que el terapeuta ya compartió su enlace: tacha ese paso del checklist.
export async function markLinkShared() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const db = createServiceClient();
  await db.from("therapists").update({ link_shared_at: new Date().toISOString() }).eq("id", user.id).is("link_shared_at", null);
}
