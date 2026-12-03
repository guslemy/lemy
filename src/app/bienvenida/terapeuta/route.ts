import { becomeTherapist } from "@/app/dashboard/actions";

// Quien eligió "Soy terapeuta" antes de crear su cuenta llega aquí desde el
// asistente: se activa su perfil profesional (rol + prueba gratis) y se le
// regresa al asistente ya como terapeuta, sin volver a preguntarle el rol.
export async function GET() {
  const formData = new FormData();
  formData.set("return_to", "bienvenida");
  await becomeTherapist(formData);
  // becomeTherapist siempre termina en un redirect; esto es solo por tipos.
  return new Response(null, { status: 204 });
}
