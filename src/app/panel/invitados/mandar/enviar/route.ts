import { NextResponse, type NextRequest } from "next/server";

import {
  COOKIE_MENSAJE_INVITACION,
  DIAS_RECUERDO_MENSAJE,
  LIMITE_MENSAJE_INVITACION,
  RUTA_ACCESO,
  RUTA_INVITACION,
  RUTA_INVITADOS,
  RUTA_MANDAR,
  URL_WHATSAPP,
} from "@/config/constants";
import { esIdentificador } from "@/lib/identificador";
import { accesoActual } from "@/lib/sesion";
import { clienteServidor } from "@/lib/supabase/servidor";
import { urlDelSitio } from "@/lib/url-sitio";

/**
 * MANDAR UNA INVITACIÓN DE UN TOQUE: emite su enlace, la anota como mandada y
 * lleva a WhatsApp con el mensaje escrito.
 *
 * ES UNA RUTA Y NO UNA ACCIÓN DE SERVIDOR porque la contestan dos: el
 * formulario a pelo, con una redirección, y la pantalla con JavaScript, que
 * pide la dirección en JSON para abrir WhatsApp sin perder la cola de vista.
 *
 * PRIMERO SE RESERVA Y DESPUÉS SE EMITE. La base guarda la huella del enlace y
 * no el enlace, así que emitir otro anula el anterior: con dos toques seguidos,
 * el segundo dejaba muerto el que acababa de irse por WhatsApp. La reserva es
 * un `update` que sólo toca la fila si seguía sin mandar, y de dos peticiones a
 * la vez sólo una la consigue. Si después falla la emisión, se suelta.
 *
 * QUIÉN PUEDE LO DECIDE LA BASE: la política de `grupos_invitacion` y la
 * función que rota el enlace exigen `puede_editar()`.
 */
export const dynamic = "force-dynamic";

const VER_OTRA = 303;

export async function POST(peticion: NextRequest) {
  const quiereJson = peticion.headers.get("accept")?.includes("application/json") ?? false;

  const irA = (destino: string) =>
    quiereJson
      ? NextResponse.json({ destino })
      : new NextResponse(null, { status: VER_OTRA, headers: { Location: destino } });
  const volver = (estado: string) => irA(`${RUTA_MANDAR}?estado=${estado}`);

  /*
    SÓLO DESDE NUESTRA PÁGINA. Next lo comprueba en las acciones de servidor;
    en una ruta hay que hacerlo: sin esto, un formulario de otra web podría
    anular enlaces con la sesión de quien lo abra.
  */
  if (!mismoOrigen(peticion)) return new NextResponse(null, { status: 403 });

  const acceso = await accesoActual();
  if (!acceso) return irA(RUTA_ACCESO);
  if (acceso.rol === "lector") return volver("sin-permiso");

  const datos = await peticion.formData();
  const grupoId = String(datos.get("grupo_id") ?? "");
  const mensaje = String(datos.get("mensaje") ?? "")
    .trim()
    .slice(0, LIMITE_MENSAJE_INVITACION);
  if (!esIdentificador(grupoId)) return volver("no-existe");

  const sitio = urlDelSitio();
  if (!sitio) {
    console.error("Sin dirección del sitio no se puede componer el enlace de la invitación.");
    return volver("error");
  }

  const supabase = await clienteServidor();
  const { data: reservada, error: errorAlReservar } = await supabase
    .from("grupos_invitacion")
    .update({ invitacion_enviada_en: new Date().toISOString() })
    .eq("id", grupoId)
    .is("invitacion_enviada_en", null)
    .select("id");

  if (errorAlReservar) {
    console.error("No se pudo anotar el envío:", errorAlReservar);
    return volver("error");
  }
  if (!reservada.length) return volver("ya-mandada");

  const { data: token, error } = await supabase.rpc("rotar_token_invitacion", {
    p_grupo_id: grupoId,
  });
  if (error || !token) {
    console.error("No se pudo emitir el enlace:", error);
    await supabase
      .from("grupos_invitacion")
      .update({ invitacion_enviada_en: null })
      .eq("id", grupoId);
    return volver("error");
  }

  const enlace = new URL(`${RUTA_INVITACION}/${encodeURIComponent(String(token))}`, sitio);
  const texto = [mensaje, enlace.toString()].filter(Boolean).join("\n");
  const respuesta = irA(`${URL_WHATSAPP}?text=${encodeURIComponent(texto)}`);

  respuesta.cookies.set(COOKIE_MENSAJE_INVITACION, mensaje, {
    httpOnly: true,
    sameSite: "lax",
    secure: sitio.protocol === "https:",
    path: RUTA_INVITADOS,
    maxAge: DIAS_RECUERDO_MENSAJE * 24 * 60 * 60,
  });
  return respuesta;
}

/** El navegador siempre manda `Origin` en un `POST`: tiene que ser el nuestro. */
function mismoOrigen(peticion: NextRequest): boolean {
  const origen = peticion.headers.get("origin");
  const anfitrion = peticion.headers.get("x-forwarded-host") ?? peticion.headers.get("host");
  if (!origen || !URL.canParse(origen)) return false;
  return new URL(origen).host === anfitrion;
}
