"use server";

import { redirect } from "next/navigation";

import { RUTA_ACCESO, RUTA_MANDAR } from "@/config/constants";
import { esIdentificador } from "@/lib/identificador";
import { clienteServidor, hayAutenticacion } from "@/lib/supabase/servidor";

/**
 * «NO LA HE MANDADO»: la devuelve a la cola.
 *
 * Abrir WhatsApp no es mandar: se puede cancelar, o elegir mal el contacto.
 * Como la invitación se anota al abrirlo, sin esto se quedaba «mandada» para
 * siempre y esa familia no se enteraba de la boda. El enlace que se emitió no
 * se toca: al volver a mandarla se emite otro.
 */
export async function devolverALaCola(datos: FormData): Promise<void> {
  const grupoId = String(datos.get("grupo_id") ?? "");
  if (!hayAutenticacion) redirect(RUTA_ACCESO);
  if (!esIdentificador(grupoId)) redirect(`${RUTA_MANDAR}?estado=no-existe`);

  const supabase = await clienteServidor();
  const { data, error } = await supabase
    .from("grupos_invitacion")
    .update({ invitacion_enviada_en: null })
    .eq("id", grupoId)
    .select("id");

  if (error) {
    console.error("No se pudo devolver la invitación a la cola:", error);
    redirect(`${RUTA_MANDAR}?estado=error`);
  }
  if (!data.length) redirect(`${RUTA_MANDAR}?estado=sin-permiso`);
  redirect(`${RUTA_MANDAR}?estado=devuelta&grupo=${grupoId}`);
}
