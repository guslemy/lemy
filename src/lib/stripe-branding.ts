import type Stripe from "stripe";

// Branding de Lemy en la página de pago de Stripe. Los cobros son Direct charges
// en la cuenta Express del terapeuta, así que Checkout usa el branding de ESA
// cuenta (no el de la plataforma). Si está vacío, Stripe muestra el texto del
// estado de cuenta (p. ej. "Gema Gabri"). Aquí se le pone logo, color y nombre.
// Idempotente y nunca lanza: si falla, el pago sigue funcionando sin branding.
const LOGO_PATH = "/brand/stripe-logo.png";
const PRIMARY = "#172620";
const SECONDARY = "#A38373";

const done = new Set<string>();

export async function ensureLemyBranding(stripe: Stripe, accountId: string, therapistName?: string | null): Promise<void> {
  if (done.has(accountId)) return;
  try {
    const account = await stripe.accounts.retrieve(accountId);
    const b = account.settings?.branding;
    if (b?.logo && b?.icon && account.business_profile?.name) {
      done.add(accountId);
      return;
    }

    // Stripe exige un archivo distinto por propósito: business_logo e business_icon.
    let logoId: string | null = null;
    let iconId: string | null = null;
    if (!b?.logo || !b?.icon) {
      const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";
      const res = await fetch(`${base}${LOGO_PATH}`);
      if (!res.ok) throw new Error(`No se pudo leer el logo (${res.status})`);
      const data = Buffer.from(await res.arrayBuffer());
      const upload = (purpose: "business_logo" | "business_icon") =>
        stripe.files.create({
          purpose,
          file: { data, name: `lemy-${purpose}.png`, type: "application/octet-stream" },
        });
      if (!b?.logo) logoId = (await upload("business_logo")).id;
      if (!b?.icon) iconId = (await upload("business_icon")).id;
    }

    await stripe.accounts.update(accountId, {
      settings: {
        branding: {
          ...(logoId ? { logo: logoId } : {}),
          ...(iconId ? { icon: iconId } : {}),
          primary_color: PRIMARY,
          secondary_color: SECONDARY,
        },
      },
    });

    // Nombre comercial: por separado, porque en cuentas Express puede estar restringido.
    if (!account.business_profile?.name) {
      try {
        await stripe.accounts.update(accountId, {
          business_profile: { name: therapistName ? `Lemy · ${therapistName}` : "Lemy" },
        });
      } catch (err) {
        console.error("[branding] no se pudo fijar el nombre comercial:", err instanceof Error ? err.message : err);
      }
    }
    done.add(accountId);
  } catch (err) {
    console.error("[branding] no se pudo aplicar el branding de Lemy:", err instanceof Error ? err.message : err);
  }
}
