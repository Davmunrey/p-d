import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AvisoPanel } from "@/components/panel/aviso-panel";
import { Desplegable } from "@/components/panel/desplegable";
import { BotonEnvio } from "@/components/ui/boton-envio";
import { EnlaceSuave } from "@/components/ui/enlace-suave";
import { Cuerpo, Etiqueta, Titulo2, Titulo3 } from "@/components/ui/tipografia";
import {
  COOKIE_MENSAJE_INVITACION,
  IDIOMA,
  RUTA_ACCESO,
  RUTA_INVITADOS,
  RUTA_MANDAR,
  RUTA_PENDIENTES,
  ZONA_HORARIA,
} from "@/config/constants";
import { avisoDe } from "@/lib/avisos";
import { obtenerGrupos, type GrupoInvitacion } from "@/lib/bbdd/invitados";
import { t, type ClaveCopy } from "@/lib/copy";
import { accesoActual } from "@/lib/sesion";

import { devolverALaCola } from "./acciones";
import { FormularioMandar } from "./formulario";

export const metadata: Metadata = { title: t("panel.mandar.titulo") };

/**
 * LA COLA DE ENVÍO: LAS INVITACIONES QUE FALTAN, DE UNA EN UNA
 *
 * Mandar cincuenta y cinco invitaciones eran cincuenta y cinco viajes: abrir la
 * ficha, bajar hasta «Emitir enlace», bajar otra vez hasta WhatsApp, volver y
 * buscar en la lista por dónde se iba. Aquí la siguiente ya está puesta: se
 * lee para quién es, se toca una vez y al volver de WhatsApp espera otra.
 *
 * EN LA COLA SÓLO ENTRA QUIEN PUEDE RECIBIRLA: sin mandar, con alguien dentro
 * y sin respuesta. Si alguien del grupo ya ha contestado es que tiene su
 * enlace, y emitirle otro se lo rompería.
 *
 * LA POSICIÓN VA EN LA URL (`?desde=`), así que «dejarla para luego» es un
 * enlace, se puede volver atrás y funciona sin JavaScript.
 */
export const dynamic = "force-dynamic";

const AVISOS: Record<string, { clave: ClaveCopy; error: boolean }> = {
  devuelta: { clave: "panel.mandar.devuelta", error: false },
  "ya-mandada": { clave: "panel.mandar.yaMandada", error: true },
  "no-existe": { clave: "panel.invitados.errorNoExiste", error: true },
  "sin-permiso": { clave: "panel.invitados.errorSinPermiso", error: true },
  error: { clave: "panel.invitados.errorGuardar", error: true },
};

const formatoFecha = new Intl.DateTimeFormat(IDIOMA, {
  day: "numeric",
  month: "long",
  timeZone: ZONA_HORARIA,
});
const enumerar = new Intl.ListFormat(IDIOMA, { type: "conjunction" });

const sinRespuestas = (grupo: GrupoInvitacion) => grupo.confirmados + grupo.rechazados === 0;

interface Parametros {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PaginaMandar({ searchParams }: Parametros) {
  const acceso = await accesoActual();
  if (!acceso) redirect(RUTA_ACCESO);
  if (acceso.rol === "lector") redirect(RUTA_INVITADOS);

  const consulta = await searchParams;
  const de = (clave: string) => {
    const valor = consulta[clave];
    return typeof valor === "string" ? valor : "";
  };

  const [grupos, galletas] = await Promise.all([obtenerGrupos(), cookies()]);

  const sinMandar = grupos.filter(
    (grupo) => !grupo.invitacionEnviadaEn && sinRespuestas(grupo),
  );
  const cola = sinMandar.filter((grupo) => grupo.personas > 0);
  const vacias = sinMandar.filter((grupo) => grupo.personas === 0);

  // «Desde» puede ser una que ya se mandó en otra pestaña: se empieza por la primera.
  const posicion = Math.max(
    0,
    cola.findIndex((grupo) => grupo.id === de("desde")),
  );
  const actual = cola[posicion];
  const siguiente = cola.length > 1 ? cola[(posicion + 1) % cola.length] : undefined;

  const total = grupos.length - vacias.length;
  const mandadas = total - cola.length;
  const reciente = grupos.find(
    (grupo) => grupo.id === de("mandada") && grupo.invitacionEnviadaEn,
  );
  const aviso = avisoDe(AVISOS, de("estado"));
  const nombreDelAviso = grupos.find((grupo) => grupo.id === de("grupo"))?.nombre ?? "";

  return (
    <div className="max-w-texto">
      <header>
        <Titulo2 como="h1">{t("panel.mandar.titulo")}</Titulo2>
        {total > 0 ? (
          <div className="mt-pila">
            <p className="text-cuerpo text-tinta-suave tabular-nums">
              {t("panel.mandar.progreso", { mandadas, total })}
            </p>
            <progress
              value={mandadas}
              max={total}
              aria-label={t("panel.mandar.progreso", { mandadas, total })}
              className="progreso-panel mt-interno-compacto"
            />
          </div>
        ) : null}
      </header>

      {/*
        LO QUE ACABA DE PASAR, CON SU MARCHA ATRÁS. Se anota al abrir WhatsApp,
        y abrirlo no es mandarla: quien se eche atrás lo dice aquí.
      */}
      {reciente ? (
        <form
          action={devolverALaCola}
          className="mt-elemento flex flex-wrap items-center justify-between gap-interno-compacto rounded-campo bg-exito-fondo px-interno py-interno-compacto"
        >
          <input type="hidden" name="grupo_id" value={reciente.id} />
          <p role="status" className="text-pequeno text-exito-tinta">
            {t("panel.mandar.mandada", { grupo: reciente.nombre })}
          </p>
          <BotonEnvio jerarquia="terciario">{t("panel.mandar.deshacer")}</BotonEnvio>
        </form>
      ) : aviso ? (
        <AvisoPanel error={aviso.error} className="mt-elemento">
          {t(aviso.clave, { grupo: nombreDelAviso })}
        </AvisoPanel>
      ) : null}

      {actual ? (
        <section
          key={actual.id}
          aria-labelledby="para-quien"
          className="mt-elemento rounded-tarjeta border border-borde-marca bg-superficie p-interno"
        >
          <Etiqueta>
            {cola.length === 1
              ? t("panel.mandar.faltaUna")
              : t("panel.mandar.faltan", { cuantas: cola.length })}
          </Etiqueta>
          <h2
            id="para-quien"
            className="mt-interno-compacto font-titulo text-titulo-2 leading-titulo-corto text-tinta"
          >
            {actual.nombre}
          </h2>
          <Cuerpo className="mt-interno-compacto text-pequeno">
            {actual.personas === 1
              ? t("panel.mandar.persona", { nombres: actual.nombresPersonas[0] })
              : t("panel.mandar.personas", {
                  cuantas: actual.personas,
                  nombres: enumerar.format(actual.nombresPersonas),
                })}
          </Cuerpo>

          {actual.tokenEmitidoEn ? (
            <p className="mt-interno rounded-campo bg-aviso-fondo p-interno text-pequeno text-aviso-tinta">
              {t("panel.mandar.yaTeniaEnlace", {
                fecha: formatoFecha.format(actual.tokenEmitidoEn),
              })}
            </p>
          ) : null}

          <div className="mt-interno">
            <FormularioMandar
              grupoId={actual.id}
              mensaje={
                galletas.get(COOKIE_MENSAJE_INVITACION)?.value ?? t("panel.mandar.plantilla")
              }
              siguiente={`${RUTA_MANDAR}?${new URLSearchParams({
                mandada: actual.id,
                ...(siguiente ? { desde: siguiente.id } : {}),
              })}`}
            />
          </div>

          {siguiente ? (
            <p className="mt-interno-compacto text-center">
              <EnlaceSuave href={`${RUTA_MANDAR}?desde=${siguiente.id}`} discreto>
                {t("panel.mandar.saltar")}
              </EnlaceSuave>
            </p>
          ) : null}
        </section>
      ) : (
        <section className="mt-elemento">
          {total > 0 ? <Titulo3 como="h2">{t("panel.mandar.todasTitulo")}</Titulo3> : null}
          <Cuerpo className="mt-pila">
            {total > 0 ? t("panel.mandar.todasTexto") : t("panel.mandar.ningunaTexto")}
          </Cuerpo>
          <EnlaceSuave href={total > 0 ? RUTA_PENDIENTES : RUTA_INVITADOS} className="mt-pila">
            {t(total > 0 ? "panel.resumen.verPendientes" : "panel.resumen.irAInvitados")}
          </EnlaceSuave>
        </section>
      )}

      {cola.length > 1 ? (
        <Desplegable
          className="mt-elemento"
          titulo={t("panel.mandar.verTodas", { cuantas: cola.length })}
        >
          <ul className="divide-y divide-borde border-y border-borde">
            {cola.map((grupo) => (
              <li key={grupo.id}>
                <Link
                  href={`${RUTA_MANDAR}?desde=${grupo.id}`}
                  prefetch={false}
                  aria-current={grupo.id === actual?.id ? "true" : undefined}
                  className="flex min-h-control items-center justify-between gap-interno text-cuerpo text-tinta transicion-color hover:text-tinta-marca aria-[current]:font-medium"
                >
                  <span>{grupo.nombre}</span>
                  <span className="text-pequeno text-tinta-suave tabular-nums">
                    {grupo.personas === 1
                      ? t("panel.invitados.personasUna")
                      : t("panel.invitados.personasCuenta", { personas: grupo.personas })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Desplegable>
      ) : null}

      {vacias.length > 0 ? (
        <Desplegable
          className="mt-elemento"
          titulo={t("panel.mandar.vaciasTitulo", { cuantas: vacias.length })}
        >
          <Cuerpo className="text-pequeno">{t("panel.mandar.vaciasAyuda")}</Cuerpo>
          <ul className="mt-pila divide-y divide-borde border-y border-borde">
            {vacias.map((grupo) => (
              <li key={grupo.id}>
                <Link
                  href={`${RUTA_INVITADOS}/${grupo.id}`}
                  prefetch={false}
                  className="flex min-h-control items-center text-cuerpo text-tinta transicion-color hover:text-tinta-marca"
                >
                  {grupo.nombre}
                </Link>
              </li>
            ))}
          </ul>
        </Desplegable>
      ) : null}
    </div>
  );
}
