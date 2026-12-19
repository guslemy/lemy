"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { readOrigenInBrowser } from "@/lib/origen-registro";
import { loginEmailHasAccount } from "@/app/login/actions";

// Login alterno para quien no tiene (o no quiere usar) cuenta de Google —
// funciona con cualquier proveedor de correo (Hotmail, Outlook, Yahoo, etc.).
export function EmailAuthForm({ next, startInSignup = false }: { next?: string; startInSignup?: boolean }) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">(startInSignup ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "check-email" | "reset-sent">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const supabase = createClient();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatus("loading");

    if (mode === "forgot") {
      // El link del correo pasa por /auth/callback (que ya sabe crear la
      // sesión) y de ahí aterriza en /restablecer-contrasena para elegir la
      // nueva contraseña. Supabase responde igual exista o no el correo, así
      // que no revelamos qué correos tienen cuenta.
      const callbackUrl = new URL("/auth/confirm", window.location.origin);
      callbackUrl.searchParams.set("next", "/restablecer-contrasena");
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: callbackUrl.toString(),
      });
      if (error) {
        setErrorMsg(traducirError(error.message));
        setStatus("idle");
        return;
      }
      setStatus("reset-sent");
      return;
    }

    if (mode === "login") {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        // Mensajes específicos: correo sin cuenta vs contraseña incorrecta.
        if (error.message.includes("Invalid login credentials")) {
          const has = await loginEmailHasAccount(email);
          if (has === false) {
            setErrorMsg("No encontramos una cuenta con ese correo. Revisa que esté bien escrito o crea tu cuenta.");
          } else if (has === true) {
            setErrorMsg("La contraseña es incorrecta. Puedes volver a intentarlo o restablecerla con «¿Olvidaste tu contraseña?». Si creaste tu cuenta con Google, entra con el botón de Google.");
          } else {
            setErrorMsg(traducirError(error.message));
          }
        } else {
          setErrorMsg(traducirError(error.message));
        }
        setStatus("idle");
        return;
      }

      // Cuenta desactivada desde el panel de admin — no la dejamos entrar,
      // aunque la contraseña sea correcta.
      if (data.user) {
        const { data: profileRow } = await supabase
          .from("profiles")
          .select("deactivated_at, account_closed_at")
          .eq("id", data.user.id)
          .maybeSingle();
        if (profileRow?.deactivated_at) {
          await supabase.auth.signOut();
          setErrorMsg(
            "Esta cuenta está archivada y tu información está a salvo. Si quieres recuperarla o crees que es un error, escríbenos a hola@lemy.mx."
          );
          setStatus("idle");
          return;
        }
        // Cuenta cerrada por el propio usuario (ver dashboard/cerrar-cuenta).
        if (profileRow?.account_closed_at) {
          await supabase.auth.signOut();
          setErrorMsg("Esta cuenta fue cerrada. Si quieres volver, escríbenos a hola@lemy.mx.");
          setStatus("idle");
          return;
        }
      }

      router.push(next || "/dashboard");
      router.refresh();
    } else {
      if (fullName.trim().length < 2) {
        setErrorMsg("Escribe tu nombre completo.");
        setStatus("idle");
        return;
      }
      if (phone.replace(/\D/g, "").length < 10) {
        setErrorMsg("Escribe un teléfono válido (al menos 10 dígitos).");
        setStatus("idle");
        return;
      }

      const confirmUrl = new URL("/auth/confirm", window.location.origin);
      // Siempre se manda `next` (aunque sea el default): la plantilla del correo
      // de confirmación de Supabase arma su link como
      // {{ .RedirectTo }}&token_hash=..., así que esta URL TIENE que traer ya
      // un "?" para que el "&" siguiente sea válido.
      confirmUrl.searchParams.set("next", next || "/dashboard");

      // Origen de registro (utm_*) — viaja en los datos del signUp para que
      // sobreviva si la persona confirma su correo desde otro dispositivo
      // (ahí la cookie ya no estaría). Ver lib/origen-registro.ts.
      const origen = readOrigenInBrowser();

      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: confirmUrl.toString(),
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            whatsapp_opt_in: whatsappOptIn,
            ...(origen ? { origen } : {}),
          },
        },
      });
      if (error) {
        setErrorMsg(traducirError(error.message));
        setStatus("idle");
        return;
      }
      setStatus("check-email");
    }
  };

  if (status === "check-email") {
    return (
      <p className="max-w-sm text-center text-[0.9rem] text-[#3E4B44]">
        Te mandamos un correo a <strong className="text-forest">{email}</strong>. Ábrelo y dale
        clic al link para activar tu cuenta. Si no lo ves en unos minutos, revisa tu carpeta de spam.
      </p>
    );
  }

  if (status === "reset-sent") {
    return (
      <p className="max-w-sm text-center text-[0.9rem] text-[#3E4B44]">
        Si <strong className="text-forest">{email}</strong> tiene una cuenta en Lemy, te mandamos un
        correo con el link para elegir una contraseña nueva. Revisa también tu carpeta de spam.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      {mode === "forgot" && (
        <p className="text-[0.88rem] text-[#3E4B44]">
          Escribe el correo de tu cuenta y te mandamos un link para elegir una contraseña nueva.
        </p>
      )}
      {mode === "signup" && (
        <>
          <input
            type="text"
            required
            minLength={2}
            placeholder="Nombre completo"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="input-lemy"
          />
          <input
            type="tel"
            required
            minLength={10}
            placeholder="Teléfono (para tu terapeuta)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="input-lemy"
          />
          <label className="flex items-start gap-2.5 text-left text-[0.82rem] text-[#3E4B44]">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-forest"
            />
            <span>
              Acepto recibir avisos de mis citas por WhatsApp. Puedo darme de baja cuando quiera.
            </span>
          </label>
          {/* "¿Cómo te enteraste?" ahora es una pregunta obligatoria del asistente de
              bienvenida (/bienvenida), no de este formulario. */}
        </>
      )}
      <input
        type="email"
        required
        placeholder="tu@correo.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="input-lemy"
      />
      {mode !== "forgot" && (
        <input
          type="password"
          required
          minLength={6}
          placeholder="Contraseña (mínimo 6 caracteres)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="input-lemy"
        />
      )}

      {mode === "login" && (
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setMode("forgot");
          }}
          className="self-end text-[0.82rem] text-[#7C877F] underline"
        >
          ¿Olvidaste tu contraseña?
        </button>
      )}

      {errorMsg && <p className="text-[0.85rem] text-rose-deep">{errorMsg}</p>}

      <button
        type="submit"
        disabled={status === "loading"}
        className="rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-sage-white transition-all duration-200 active:scale-95 hover:bg-forest-deep disabled:opacity-50"
      >
        {status === "loading"
          ? "Un momento..."
          : mode === "login"
            ? "Entrar"
            : mode === "forgot"
              ? "Mandarme el link"
              : "Crear cuenta"}
      </button>

      {mode === "login" ? (
        <a href="/empezar" className="text-center text-[0.85rem] text-[#7C877F] underline">
          ¿Primera vez? Crea tu cuenta
        </a>
      ) : (
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setMode("login");
          }}
          className="text-[0.85rem] text-[#7C877F] underline"
        >
          {mode === "forgot" ? "Volver a entrar" : "¿Ya tienes cuenta? Entra"}
        </button>
      )}
    </form>
  );
}

function traducirError(message: string): string {
  if (message.includes("Invalid login credentials")) {
    return "Correo o contraseña incorrectos.";
  }
  if (message.includes("User already registered")) {
    return "Ese correo ya tiene una cuenta — mejor entra en vez de crear una nueva.";
  }
  if (message.includes("Password should be")) {
    return "La contraseña necesita al menos 6 caracteres.";
  }
  if (message.includes("Unable to validate email address") || message.includes("invalid")) {
    return "Ese correo no es válido — revisa que esté bien escrito.";
  }
  if (message.includes("rate limit")) {
    return "Hiciste varios intentos seguidos. Espera un par de minutos y vuelve a intentar.";
  }
  // Antes cualquier error no reconocido (ej. algo específico de ciertos
  // proveedores de correo como Hotmail/Outlook/Yahoo) se mostraba como
  // "Algo salió mal, intenta de nuevo" sin ninguna pista de qué pasó en
  // realidad — imposible de diagnosticar a partir de un reporte de usuario.
  // Ahora se muestra el mensaje real de Supabase debajo del genérico.
  return `Algo salió mal. Intenta de nuevo. (${message})`;
}
