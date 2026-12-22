"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { BotonEnvio } from "@/components/ui/boton-envio";
import { CampoTextoLargo } from "@/components/ui/campo";
import {
  LIMITE_MENSAJE_INVITACION,
  RUTA_MANDAR_ENVIAR,
  URL_WHATSAPP,
} from "@/config/constants";
import { t } from "@/lib/copy";

/**
 * EL FORMULARIO DE LA COLA: un toque, WhatsApp, y al volver ya está la
 * siguiente.
 *
 * SIN JAVASCRIPT es un formulario corriente: la ruta contesta con una
 * redirección a WhatsApp y al volver atrás se recarga la cola.
 *
 * CON ÉL, LA COLA NO SE PIERDE. En el móvil se abre la aplicación y esta
 * página se queda detrás; en el ordenador, WhatsApp va a su pestaña. La pestaña
 * se abre en el propio toque y se rellena después: abierta tras la respuesta,
 * el navegador la bloquearía por no venir de un gesto.
 *
 * SE AVANZA AL VOLVER, NO AL ENVIAR. Cambiar la tarjeta mientras se abre
 * WhatsApp enseñaría un momento el nombre de otra familia.
 */
export function FormularioMandar({
  grupoId,
  mensaje,
  siguiente,
}: {
  grupoId: string;
  mensaje: string;
  /** Adónde ir cuando se vuelve de WhatsApp: la siguiente de la cola. */
  siguiente: string;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const mandada = useRef(false);

  useEffect(() => {
    const alVolver = () => {
      if (!mandada.current || document.visibilityState !== "visible") return;
      mandada.current = false;
      router.replace(siguiente);
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pageshow", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pageshow", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [router, siguiente]);

  async function alEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setEnviando(true);

    const datos = new FormData(evento.currentTarget);
    const conRaton = window.matchMedia("(pointer: fine)").matches;
    const pestana = conRaton ? window.open("", "_blank") : null;

    try {
      const respuesta = await fetch(RUTA_MANDAR_ENVIAR, {
        method: "POST",
        body: datos,
        headers: { accept: "application/json" },
      });
      const { destino } = (await respuesta.json()) as { destino: string };

      if (!destino.startsWith(URL_WHATSAPP)) {
        pestana?.close();
        router.replace(destino);
        return;
      }
      mandada.current = true;
      if (pestana) pestana.location.href = destino;
      else window.location.href = destino;
    } catch {
      // Sin respuesta no se sabe si llegó a emitirse: la cola lo dice al releer.
      pestana?.close();
      router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      method="post"
      action={RUTA_MANDAR_ENVIAR}
      onSubmit={alEnviar}
      className="grid gap-interno"
    >
      <input type="hidden" name="grupo_id" value={grupoId} />
      <CampoTextoLargo
        etiqueta={t("panel.mandar.mensaje")}
        ayuda={t("panel.mandar.mensajeAyuda")}
        name="mensaje"
        rows={4}
        maxLength={LIMITE_MENSAJE_INVITACION}
        defaultValue={mensaje}
      />
      <BotonEnvio
        tamano="grande"
        className="w-full"
        disabled={enviando}
        aria-busy={enviando || undefined}
      >
        {enviando ? t("panel.mandar.enviando") : t("panel.mandar.enviar")}
      </BotonEnvio>
    </form>
  );
}
