"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { slugify } from "@/lib/slugify";
import { cleanCityInput } from "@/lib/ciudades";
import { ensureTherapistShell, uniqueTherapistSlug } from "@/lib/supabase/ensure-therapist";
import { RESERVED_SLUGS } from "@/lib/reserved-slugs";
import { FOUNDING_MEMBER_LIMIT, TRIAL_DAYS } from "@/lib/stripe";
import { dispatch } from "@/lib/notifications/engine";
import { therapistWelcome, internalVerificationSubmitted } from "@/lib/notifications/emailTemplates";
import { getResendClient, NOTIFICATIONS_FROM_EMAIL, isResendConfigured } from "@/lib/resend";

// Bandeja del equipo a la que llegan los avisos internos (documentos de
// verificación nuevos, etc.) — a petición de Gustavo (2026-09-27). No pasa
// por dispatch() porque el destinatario no es un perfil de usuario de Lemy,
// es la bandeja del equipo, así que no tiene sentido chequear preferencias
// de notificación de nadie ni registrar esto en notification_log.
const TEAM_INBOX = "notificaciones@lemy.mx";

// Deja pasar "instagram.com/tu_usuario" sin obligar a que escriban
// "https://" a mano — si ya trae protocolo, no lo toca.
function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

// Paso 1 del onboarding: alguien con cuenta de paciente decide activarse
// como terapeuta. Cambia el rol, crea el registro base en `therapists`, le
// da 15 días de prueba gratis, y si es de los primeros 30 en activarse lo
// marca como "fundador" (30% de descuento 3 meses + precio bloqueado 1 año,
// cuando se suscriba).
export async function becomeTherapist(formData?: FormData) {
  // Desde el asistente de bienvenida se regresa ahí en vez de al panel.
  const fromWizard = formData?.get("return_to") === "bienvenida";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // .select("id") para saber cuántas filas cambió el update: si la persona no
  // tiene fila en `profiles` (o RLS la bloquea), Supabase NO lanza error — solo
  // actualiza 0 filas, y antes el botón parecía "no hacer nada". Ahora se
  // registra el motivo y se avisa en pantalla.
  const { data: roleRows, error: roleError } = await supabase
    .from("profiles")
    .update({ role: "therapist" })
    .eq("id", user.id)
    .select("id");
  if (roleError || !roleRows || roleRows.length === 0) {
    console.error("becomeTherapist: no se pudo cambiar el rol", {
      userId: user.id,
      error: roleError?.message ?? "0 filas actualizadas (¿falta la fila en profiles o RLS?)",
    });
    redirect("/dashboard?activar_error=1");
  }

  const shellOk = await ensureTherapistShell(supabase, user);
  if (!shellOk) {
    redirect("/dashboard?activar_error=1");
  }

  const { data: existing } = await supabase
    .from("therapists")
    .select("trial_ends_at, display_name")
    .eq("id", user.id)
    .maybeSingle();

  // Solo la primera vez: si ya tenía trial asignado (reactivación), no lo
  // reiniciamos ni volvemos a mandar el correo de bienvenida.
  if (!existing?.trial_ends_at) {
    const { count: founderCount } = await supabase
      .from("therapists")
      .select("id", { count: "exact", head: true })
      .eq("is_founding_member", true);

    const isFounder = (founderCount ?? 0) < FOUNDING_MEMBER_LIMIT;
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await supabase
      .from("therapists")
      .update({ trial_ends_at: trialEndsAt, is_founding_member: isFounder })
      .eq("id", user.id);

    // Correo 1 de la secuencia de onboarding: cuenta creada, sin pago
    // todavía — invita a elegir plan con la tabla comparativa. No debe
    // bloquear la activación de la cuenta si falla.
    //
    // OJO: no usar emailOf(supabase, user.id) aquí — ese helper llama
    // auth.admin.getUserById, que requiere la service_role key. Este
    // `supabase` es el cliente de sesión normal (clave anónima), así que esa
    // llamada fallaría en silencio (sin lanzar error) y el correo nunca se
    // mandaría. Como el usuario ya está autenticado en esta misma función,
    // user.email ya trae el dato — no hace falta ninguna llamada extra.
    try {
      const email = user.email ?? null;
      const { subject, html } = therapistWelcome({
        name: existing?.display_name || user.user_metadata?.full_name || "ahí",
      });
      await dispatch({
        supabase,
        type: "therapist_welcome",
        relatedId: user.id,
        recipientId: user.id,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
    } catch (err) {
      console.error("Error mandando correo de bienvenida de terapeuta:", err);
    }
  }

  revalidatePath("/dashboard");
  redirect(fromWizard ? "/bienvenida" : "/dashboard?tab=perfil");
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Paso 2: guarda todo el perfil (datos básicos + especialidades + enfoques
// + foto, si viene una nueva en el mismo submit). Antes la foto se subía con
// un botón "Subir foto" aparte — Gustavo pidió que se guarde junto con todo
// lo demás, con un solo click en "Guardar cambios".
// El propio terapeuta decide cuándo marcar "is_published".
export async function saveTherapistProfile(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Foto de perfil (opcional): si viene un archivo nuevo, se valida y sube
  // primero — falla rápido antes de tocar el resto del perfil, igual que
  // antes cuando era su propia acción. Si no viene archivo (el terapeuta
  // solo editó texto), photo_url queda undefined y no se toca la columna.
  let photo_url: string | undefined;
  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (!photoFile.type.startsWith("image/")) {
      redirect("/dashboard?tab=perfil&perfil_error=foto");
    }
    if (photoFile.size > MAX_PHOTO_BYTES) {
      redirect("/dashboard?tab=perfil&perfil_error=foto_grande");
    }

    const ext = photoFile.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/foto.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("therapist-photos")
      .upload(path, photoFile, { upsert: true, contentType: photoFile.type });

    if (uploadError) {
      console.error("Error subiendo foto de perfil:", uploadError);
      redirect("/dashboard?tab=perfil&perfil_error=foto");
    }

    const { data: publicUrlData } = supabase.storage.from("therapist-photos").getPublicUrl(path);
    // Le pegamos la hora como query param para reventar el caché del
    // navegador cuando alguien reemplaza su foto con la misma ruta.
    photo_url = `${publicUrlData.publicUrl}?v=${Date.now()}`;
  }

  const display_name = String(formData.get("display_name") || "").trim() || "Terapeuta";
  const tagline = String(formData.get("tagline") || "").trim() || null;
  const bio = String(formData.get("bio") || "").trim() || null;
  const city = cleanCityInput(String(formData.get("city") || "")) || "Oaxaca de Juárez";
  const zona = String(formData.get("zona") || "").trim() || null;
  const country = String(formData.get("country") || "").trim() || "México";
  const state = String(formData.get("state") || "").trim() || null;

  // Idiomas: checkboxes fijos (ver lib/perfil-catalogos.ts) + un campo libre
  // "Otro" para lo que no esté en la lista — se guardan juntos en el mismo
  // text[] de siempre.
  const languagesChecked = formData.getAll("languages").map(String);
  const languagesOtro = String(formData.get("languages_otro") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const languagesCombined = [...languagesChecked, ...languagesOtro];
  const languages = languagesCombined.length ? languagesCombined : ["Español"];

  // "A quién atiendes" pasó de texto libre a checkboxes de rango de edad
  // (población atendida, ver Notion). Mismo campo client_niches de siempre.
  const client_niches = formData.getAll("client_niches").map(String);
  const therapy_types = formData.getAll("therapy_types").map(String);

  const gender = String(formData.get("gender") || "").trim() || null;
  const profession = String(formData.get("profession") || "").trim() || null;
  const professional_license_number =
    String(formData.get("professional_license_number") || "").trim() || null;
  const university = String(formData.get("university") || "").trim() || null;
  const graduation_year = formData.get("graduation_year")
    ? Number(formData.get("graduation_year"))
    : null;
  const birth_date = String(formData.get("birth_date") || "").trim() || null;

  const price_min = formData.get("price_min") ? Number(formData.get("price_min")) : null;
  const price_max = formData.get("price_max") ? Number(formData.get("price_max")) : null;
  const is_online_available = formData.get("is_online_available") === "on";
  const is_in_person_available = formData.get("is_in_person_available") === "on";
  const address = is_in_person_available
    ? String(formData.get("address") || "").trim() || null
    : null;
  const wantsPublished = formData.get("is_published") === "on";
  const phone = String(formData.get("phone") || "").trim() || null;

  const instagram_url = normalizeUrl(String(formData.get("instagram_url") || ""));
  const facebook_url = normalizeUrl(String(formData.get("facebook_url") || ""));
  const tiktok_url = normalizeUrl(String(formData.get("tiktok_url") || ""));
  const whatsapp_public = String(formData.get("whatsapp_public") || "").trim() || null;
  const booking_policy_url = normalizeUrl(String(formData.get("booking_policy_url") || ""));

  await supabase.from("profiles").update({ phone }).eq("id", user.id);

  // No se puede publicar sin prueba vigente ni suscripción activa — evita
  // que un perfil quede visible en el buscador sin que haya pago de por
  // medio (una vez pasado el trial).
  let is_published = wantsPublished;
  let blockedBySubscription = false;
  if (wantsPublished) {
    const { data: billing } = await supabase
      .from("therapists")
      .select("trial_ends_at, subscription_status")
      .eq("id", user.id)
      .maybeSingle();

    const trialActive = billing?.trial_ends_at
      ? new Date(billing.trial_ends_at).getTime() > Date.now()
      : false;
    const subscriptionActive = billing?.subscription_status === "active";

    if (!trialActive && !subscriptionActive) {
      is_published = false;
      blockedBySubscription = true;
    }
  }

  let slug = slugify(String(formData.get("slug") || "") || display_name);
  if (RESERVED_SLUGS.has(slug)) {
    redirect("/dashboard?tab=perfil&perfil_error=slug_reservado");
  }
  const { data: clash } = await supabase
    .from("therapists")
    .select("id")
    .eq("slug", slug)
    .neq("id", user.id)
    .maybeSingle();
  if (clash) slug = await uniqueTherapistSlug(supabase, display_name, user.id);

  await supabase
    .from("therapists")
    .update({
      display_name,
      slug,
      tagline,
      bio,
      city,
      zona,
      country,
      state,
      gender,
      birth_date,
      profession,
      professional_license_number,
      university,
      graduation_year,
      therapy_types,
      languages,
      client_niches,
      price_min,
      price_max,
      is_online_available,
      is_in_person_available,
      address,
      is_published,
      instagram_url,
      facebook_url,
      tiktok_url,
      whatsapp_public,
      booking_policy_url,
      ...(photo_url ? { photo_url } : {}),
    })
    .eq("id", user.id);

  const specialtyIds = formData.getAll("specialties").map(String);
  await supabase.from("therapist_specialties").delete().eq("therapist_id", user.id);
  if (specialtyIds.length) {
    await supabase
      .from("therapist_specialties")
      .insert(specialtyIds.map((specialty_id) => ({ therapist_id: user.id, specialty_id })));
  }

  const approachIds = formData.getAll("approaches").map(String);
  await supabase.from("therapist_approaches").delete().eq("therapist_id", user.id);
  if (approachIds.length) {
    await supabase
      .from("therapist_approaches")
      .insert(approachIds.map((approach_id) => ({ therapist_id: user.id, approach_id })));
  }

  // Catálogo de servicios con precio propio (migración 0031): catálogo fijo,
  // el terapeuta solo marca cuáles ofrece y les pone precio + duración. Cada
  // servicio marcado trae sus propios campos price_<id>/duration_<id> (ver
  // TherapistServicesFields) — a diferencia de posgrado/formación continua,
  // aquí no hace falta el patrón de arreglos paralelos porque el catálogo es
  // fijo y acotado, así que se puede indexar por id directo. Se descarta
  // cualquier servicio marcado sin precio válido (>0) o con una duración
  // fuera de las 3 permitidas — defensivo, la UI ya no debería dejar pasar
  // eso, pero el price check de la tabla (`price > 0`) tiraría la insert
  // completa si se colara uno malo.
  const serviceIds = formData.getAll("service_ids").map(String);
  const serviceRows = serviceIds
    .map((service_id) => {
      const price = Number(formData.get(`price_${service_id}`));
      const duration_min = Number(formData.get(`duration_${service_id}`));
      return { therapist_id: user.id, service_id, price, duration_min };
    })
    .filter((r) => r.price > 0 && [30, 45, 60].includes(r.duration_min));

  await supabase.from("therapist_services").delete().eq("therapist_id", user.id);
  if (serviceRows.length) {
    await supabase.from("therapist_services").insert(serviceRows);
  }

  // Formación de posgrado y formación continua: filas repetibles, todas las
  // del mismo campo comparten `name` en el form (ver PostgraduateEducation-
  // Fields / ContinuingEducationFields), así que getAll() regresa arreglos
  // paralelos en el mismo orden — se descarta cualquier fila que haya
  // quedado totalmente vacía (por ejemplo, un renglón que se agregó y nunca
  // se llenó).
  const pgDegreeTypes = formData.getAll("pg_degree_type").map(String);
  const pgProgramNames = formData.getAll("pg_program_name").map(String);
  const pgInstitutions = formData.getAll("pg_institution").map(String);
  const pgYears = formData.getAll("pg_completion_year").map(String);
  const pgLicenses = formData.getAll("pg_license_number").map(String);

  const postgraduateRows = pgDegreeTypes
    .map((degree_type, i) => ({
      therapist_id: user.id,
      degree_type: degree_type.trim(),
      program_name: (pgProgramNames[i] ?? "").trim(),
      institution: (pgInstitutions[i] ?? "").trim(),
      completion_year: pgYears[i] ? Number(pgYears[i]) : null,
      license_number: (pgLicenses[i] ?? "").trim() || null,
    }))
    .filter((r) => r.degree_type || r.program_name || r.institution);

  await supabase.from("therapist_postgraduate_studies").delete().eq("therapist_id", user.id);
  if (postgraduateRows.length) {
    await supabase.from("therapist_postgraduate_studies").insert(postgraduateRows);
  }

  const ceTypes = formData.getAll("ce_education_type").map(String);
  const ceNames = formData.getAll("ce_name").map(String);
  const ceInstitutions = formData.getAll("ce_institution").map(String);
  const ceYears = formData.getAll("ce_year").map(String);
  const ceHours = formData.getAll("ce_hours").map(String);

  const continuingEdRows = ceTypes
    .map((education_type, i) => ({
      therapist_id: user.id,
      education_type: education_type.trim(),
      name: (ceNames[i] ?? "").trim(),
      institution: (ceInstitutions[i] ?? "").trim() || null,
      year: ceYears[i] ? Number(ceYears[i]) : null,
      hours: ceHours[i] ? Number(ceHours[i]) : null,
    }))
    .filter((r) => r.education_type || r.name);

  await supabase.from("therapist_continuing_education").delete().eq("therapist_id", user.id);
  if (continuingEdRows.length) {
    await supabase.from("therapist_continuing_education").insert(continuingEdRows);
  }

  revalidatePath("/dashboard");
  revalidatePath("/buscar");
  revalidatePath("/test");
  revalidatePath(`/${slug}`);

  if (blockedBySubscription) {
    redirect("/dashboard?tab=perfil&perfil_error=suscripcion");
  }
  redirect("/dashboard?tab=perfil&perfil_guardado=1");
}

const DOC_TIPOS = ["cedula", "identificacion", "titulo"] as const;
type DocTipo = (typeof DOC_TIPOS)[number];

// Documentos de verificación (cédula, identificación oficial, título
// opcional) — bucket privado "therapist-documents" (ver migración 0030).
// Acción separada de saveTherapistProfile a propósito: es un envío formal
// para revisión, no un dato de perfil cualquiera, y una vez que el equipo
// de Lemy aprueba la verificación esta sección se bloquea por completo (ver
// dashboard/perfil/page.tsx) para que no puedan reemplazar documentos ya
// aprobados sin pasar de nuevo por revisión.
//
// (2026-10-19) Los archivos YA NO viajan por esta Server Action: Vercel
// rechaza cualquier petición de más de ~4.5 MB (en todos los planes), y dos
// fotos de celular lo pasan fácil. Ahora el navegador sube cada archivo
// directo a Supabase Storage (las políticas de 0030 lo permiten solo en la
// carpeta del propio usuario) y esta acción solo recibe las RUTAS ya
// subidas, las valida y registra. Además ya no hace falta volver a subir un
// documento que ya estaba guardado: solo se reemplazan los que vienen en
// `paths`.
export async function saveVerificationDocuments(paths: Partial<Record<DocTipo, string>>, returnTo?: "bienvenida") {
  // Desde el asistente de bienvenida se regresa ahí (errores incluidos), no al panel.
  const errUrl = (code: string) => (returnTo ? `/bienvenida?error=documentos` : `/dashboard?tab=perfil&perfil_error=${code}`);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: therapist } = await supabase
    .from("therapists")
    .select("verification_status, display_name")
    .eq("id", user.id)
    .maybeSingle();

  // Defensivo: la UI ya oculta este formulario si está verificado, pero por
  // si acaso alguien lo manda igual (formulario viejo en caché, etc.).
  if (therapist?.verification_status === "verified") {
    redirect(errUrl("verificado_bloqueado"));
  }

  // Cada ruta tiene que ser exactamente "<mi id>/<tipo>.<extensión>" — así
  // nadie puede registrar como suyo un archivo de otra carpeta.
  const newPaths: Partial<Record<DocTipo, string>> = {};
  for (const tipo of DOC_TIPOS) {
    const p = paths[tipo];
    if (!p) continue;
    if (!new RegExp(`^${user.id}/${tipo}\\.[a-z0-9]{1,5}$`).test(p)) {
      redirect(errUrl("documento_invalido"));
    }
    newPaths[tipo] = p;
  }

  const { data: existing } = await supabase
    .from("therapist_credentials")
    .select("tipo, documento_url")
    .eq("therapist_id", user.id)
    .in("tipo", [...DOC_TIPOS]);
  const existingByTipo = new Map((existing ?? []).map((c) => [c.tipo as string, c.documento_url as string]));

  if (!newPaths.cedula && !existingByTipo.has("cedula")) {
    redirect(errUrl("documento_faltante_cedula"));
  }
  if (!newPaths.identificacion && !existingByTipo.has("identificacion")) {
    redirect(errUrl("documento_faltante_identificacion"));
  }

  // Confirma que los archivos que dicen haber subido sí existen en Storage.
  if (Object.keys(newPaths).length > 0) {
    const { data: files } = await supabase.storage.from("therapist-documents").list(user.id);
    const names = new Set((files ?? []).map((f) => `${user.id}/${f.name}`));
    for (const p of Object.values(newPaths)) {
      if (!names.has(p)) redirect(errUrl("documento"));
    }
  }

  // Solo reemplaza los tipos que vienen en este envío; los demás se conservan.
  const replacedTipos = Object.keys(newPaths) as DocTipo[];
  if (replacedTipos.length > 0) {
    await supabase
      .from("therapist_credentials")
      .delete()
      .eq("therapist_id", user.id)
      .in("tipo", replacedTipos);

    await supabase.from("therapist_credentials").insert(
      replacedTipos.map((tipo) => ({
        therapist_id: user.id,
        tipo,
        documento_url: newPaths[tipo]!,
      }))
    );

    // Si el archivo nuevo tiene otra extensión (ej. antes .pdf, ahora .jpg),
    // el viejo quedaría huérfano en Storage — se borra (mejor esfuerzo).
    const orphans = replacedTipos
      .map((tipo) => existingByTipo.get(tipo))
      .filter((old, i): old is string => !!old && old !== newPaths[replacedTipos[i]]);
    if (orphans.length > 0) {
      await supabase.storage.from("therapist-documents").remove(orphans);
    }

    // Si ya lo habían rechazado y vuelve a mandar documentos, regresa a
    // "pendiente" para que aparezca de nuevo en el aviso del admin. Se hace
    // con service client a propósito: el terapeuta no debería poder cambiar
    // su propio estado de verificación desde el cliente normal.
    if (therapist?.verification_status === "rejected") {
      await createServiceClient()
        .from("therapists")
        .update({ verification_status: "pending" })
        .eq("id", user.id);
    }
  }

  try {
    if (isResendConfigured()) {
      const { subject, html } = internalVerificationSubmitted({
        therapistName: therapist?.display_name || "Un terapeuta",
        therapistId: user.id,
      });
      await getResendClient().emails.send({
        from: NOTIFICATIONS_FROM_EMAIL,
        to: TEAM_INBOX,
        subject,
        html,
      });
    }
  } catch (err) {
    console.error("Error mandando alerta interna de documentos de verificación:", err);
  }

  revalidatePath("/dashboard");
  redirect(returnTo ? "/bienvenida" : "/dashboard?tab=perfil&perfil_documentos_guardados=1");
}
