import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccionArriba } from "@/components/panel/accion-arriba";
import { Desplegable } from "@/components/panel/desplegable";
import { BotonEnvio } from "@/components/ui/boton-envio";
import { CampoSeleccion, CampoTexto } from "@/components/ui/campo";
import { EtiquetaEstado, type VarianteEtiqueta } from "@/components/ui/etiqueta-estado";
import { Cuerpo, Etiqueta, Titulo2, Titulo3 } from "@/components/ui/tipografia";
import {
  IDIOMA,
  LARGOS_DE_CAMPO,
  MAXIMO_ACOMPANANTES,
  RUTA_ACCESO,
  RUTA_INVITADOS,
  ZONA_HORARIA,
} from "@/config/constants";
import { obtenerGrupos, type GrupoInvitacion } from "@/lib/bbdd/invitados";
import { filtrarGrupos, leerFiltros, ordenarGrupos } from "@/lib/filtro-invitados";
import { t, type ClaveCopy } from "@/lib/copy";
import { accesoActual } from "@/lib/sesion";

import { crearInvitacion } from "./acciones";
import { AvisoEstado } from "./aviso";

/** El alta, al final de la lista: el botón de debajo del título salta aquí. */
const ANCLA_NUEVA_INVITACION = "nueva-invitacion";

/** El título de la pestaña: así el lector de pantalla anuncia a qué pantalla se llega. */
export const metadata: Metadata = { title: t("panel.invitados.titulo") };

/**
 * BODA-50 · LAS INVITACIONES
 *
 * Una fila por invitación, no por persona. Es como se organiza una boda de
 * verdad: no se invita a ciento veinte personas sueltas, se invita a treinta
 * familias, y cada una contesta por todos los suyos desde un solo enlace.
 *
 * LA BÚSQUEDA VA POR `GET` Y SIN JAVASCRIPT. Un `<form method="get">` deja el
 * filtro en la URL, así que se puede compartir, marcar y recargar sin perderlo
 * — y funciona antes de que cargue nada. Filtrar en el servidor con ciento
 * veinte filas sería una ida y vuelta por letra tecleada para nada.
 *
 * UN LECTOR VE PERO NO CREA: el formulario de alta no se le enseña. La
 * protección de verdad es RLS y la comprobación de `puede_editar()` dentro de
 * la función; esto es no ofrecer lo que va a fallar.
 */
export const dynamic = "force-dynamic";

const formatoFecha = new Intl.DateTimeFormat(IDIOMA, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: ZONA_HORARIA,
});

interface Parametros {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const soloTexto = (valor: string | string[] | undefined) =>
  typeof valor === "string" ? valor : "";

/**
 * Las columnas que se pueden llevar al fichero. El orden es el de la tabla que
 * espera quien la recibe: primero de quién es la invitación, luego quién es la
 * persona, y al final lo que come.
 */
const COLUMNAS_EXPORTABLES: readonly { id: string; clave: ClaveCopy }[] = [
  { id: "grupo", clave: "panel.invitados.columnaNombreGrupo" },
  { id: "lado", clave: "panel.invitados.columnaLado" },
  { id: "nombre", clave: "panel.invitados.columnaNombre" },
  { id: "apellidos", clave: "panel.invitados.columnaApellidos" },
  { id: "nino", clave: "panel.invitados.columnaEsNino" },
  { id: "respuesta", clave: "panel.invitados.columnaRespuesta" },
  { id: "menu", clave: "panel.invitados.columnaMenu" },
  { id: "alergias", clave: "panel.invitados.columnaAlergias" },
];

export default async function PaginaInvitados({ searchParams }: Parametros) {
  const acceso = await accesoActual();
  if (!acceso) redirect(RUTA_ACCESO);

  const consulta = await searchParams;
  // Los MISMOS filtros y el mismo orden que la exportación. Ver
  // `lib/filtro-invitados.ts`.
  const filtros = leerFiltros((clave) => soloTexto(consulta[clave]) || null);
  const { busqueda } = filtros;

  const grupos = await obtenerGrupos();
  const puedeEditar = acceso.rol !== "lector";

  const hayFiltro =
    filtros.estado !== "todos" ||
    filtros.lado !== "todos" ||
    filtros.acompanantes !== "todas" ||
    filtros.orden !== "nombre";
  const visibles = ordenarGrupos(filtrarGrupos(grupos, filtros), filtros.orden);

  return (
    <>
      <header className="max-w-texto">
        <Titulo2 como="h1">{t("panel.invitados.titulo")}</Titulo2>
        <Cuerpo className="mt-pila">{t("panel.invitados.descripcion")}</Cuerpo>
      </header>
      {/*
        LA ACCIÓN, ARRIBA. Estaba al final, debajo de la lista y de la
        exportación: con cuarenta invitaciones, crear la siguiente exigía bajar
        seis mil píxeles para encontrar el botón. Importar la hoja y ver quién
        no ha contestado son pestañas del módulo, encima del título.
      */}
      {puedeEditar ? (
        <AccionArriba ancla={ANCLA_NUEVA_INVITACION}>
          {t("panel.invitados.accionNueva")}
        </AccionArriba>
      ) : null}

      <AvisoEstado estado={soloTexto(consulta.estado)} />

      {/* Filtro por GET: queda en la URL y funciona sin JavaScript. */}
      {/*
        BUSCAR ES LO DE CADA DÍA; FILTRAR Y ORDENAR, DE VEZ EN CUANDO. Los cinco
        campos a la vez empujaban la lista una pantalla entera. Plegados siguen
        en el mismo formulario, y si hay un filtro puesto salen abiertos: una
        lista recortada sin decir por qué parece que falta gente.
      */}
      <form method="get" className="mt-elemento">
        <div className="flex items-end gap-interno-compacto">
          <CampoTexto
            etiqueta={t("panel.invitados.buscarAyuda")}
            className="min-w-0 flex-1"
            name="buscar"
            type="search"
            defaultValue={busqueda}
          />
          <BotonEnvio jerarquia="secundario">{t("panel.invitados.buscar")}</BotonEnvio>
        </div>
        <Desplegable
          titulo={t("panel.invitados.filtrarYOrdenar")}
          abierto={hayFiltro}
          className="mt-interno-compacto"
        >
          <div className="grid grid-cols-2 gap-interno lg:grid-cols-4">
            <CampoSeleccion
              etiqueta={t("panel.invitados.filtrarEstado")}
              name="estado_filtro"
              defaultValue={filtros.estado}
            >
              <option value="todos">{t("panel.invitados.todos")}</option>
              <option value="sin-contestar">{t("panel.invitados.sinContestar")}</option>
              <option value="contestado">{t("panel.invitados.contestado")}</option>
            </CampoSeleccion>
            <CampoSeleccion
              etiqueta={t("panel.invitados.lado")}
              name="lado_filtro"
              defaultValue={filtros.lado}
            >
              <option value="todos">{t("panel.invitados.todos")}</option>
              <option value="novia">{t("panel.invitados.lados.novia")}</option>
              <option value="novio">{t("panel.invitados.lados.novio")}</option>
              <option value="ambos">{t("panel.invitados.lados.ambos")}</option>
            </CampoSeleccion>
            <CampoSeleccion
              etiqueta={t("panel.invitados.filtrarAcompanantes")}
              name="acompanantes"
              defaultValue={filtros.acompanantes}
            >
              <option value="todas">{t("panel.invitados.acompanantesTodas")}</option>
              <option value="con">{t("panel.invitados.acompanantesCon")}</option>
              <option value="sin">{t("panel.invitados.acompanantesSin")}</option>
            </CampoSeleccion>
            <CampoSeleccion
              etiqueta={t("panel.invitados.ordenar")}
              name="orden"
              defaultValue={filtros.orden}
            >
              <option value="nombre">{t("panel.invitados.ordenes.nombre")}</option>
              <option value="sin-contestar">{t("panel.invitados.ordenes.sinContestar")}</option>
              <option value="personas">{t("panel.invitados.ordenes.personas")}</option>
              <option value="envio">{t("panel.invitados.ordenes.envio")}</option>
            </CampoSeleccion>
          </div>
        </Desplegable>
      </form>

      {grupos.length === 0 ? (
        <Cuerpo className="mt-bloque">{t("panel.invitados.vacio")}</Cuerpo>
      ) : visibles.length === 0 ? (
        <Cuerpo className="mt-bloque">{t("panel.invitados.sinResultados")}</Cuerpo>
      ) : (
        <ul className="mt-bloque grid gap-interno-compacto">
          {visibles.map((grupo) => (
            <li key={grupo.id}>
              {/*
                UNA FILA POR INVITACIÓN, CON SU ESTADO EN UNA PALABRA. «0 sí · 0
                no · 3 sin contestar» había que descifrarlo cincuenta y cinco
                veces; «Sin mandar» o «Vienen 2 de 3» se ve sin leer.
              */}
              <Link
                href={`${RUTA_INVITADOS}/${grupo.id}`}
                prefetch={false}
                className="flex items-center justify-between gap-interno rounded-tarjeta border border-borde px-interno py-interno-compacto transicion-color hover:border-borde-marca hover:bg-superficie-tenue"
              >
                <span className="min-w-0">
                  <span className="block font-titulo text-cuerpo-grande text-tinta">
                    {grupo.nombre}
                  </span>
                  <span className="block text-pequeno text-tinta-suave">
                    {grupo.personas === 1
                      ? t("panel.invitados.personasUna")
                      : t("panel.invitados.personasCuenta", { personas: grupo.personas })}
                    {grupo.invitacionEnviadaEn
                      ? ` · ${t("panel.invitados.listaMandadaEn", {
                          fecha: formatoFecha.format(grupo.invitacionEnviadaEn),
                        })}`
                      : null}
                  </span>
                </span>
                <EstadoDeLaInvitacion grupo={grupo} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {/*
        LA DESCARGA SE LLEVA EL FILTRO PUESTO.

        Los filtros y el orden viajan como campos ocultos, así que el fichero
        contiene exactamente las filas que se están viendo. Es un `GET` a una
        ruta y no una acción de servidor porque el resultado es un fichero: hay
        que poner cabeceras para que el navegador lo descargue en vez de
        pintarlo.

        Lo ve también un lector: exportar es leer, y quien puede mirar la lista
        puede llevársela.
      */}
      {visibles.length > 0 ? (
        <Desplegable titulo={t("panel.invitados.exportarTitulo")} className="mt-elemento">
          <Cuerpo className="max-w-texto text-pequeno">
            {t("panel.invitados.exportarAyuda")}
          </Cuerpo>

          <form method="get" action={`${RUTA_INVITADOS}/exportar`} className="mt-elemento">
            <input type="hidden" name="buscar" value={busqueda} />
            <input type="hidden" name="estado_filtro" value={filtros.estado} />
            <input type="hidden" name="lado_filtro" value={filtros.lado} />
            <input type="hidden" name="acompanantes" value={filtros.acompanantes} />
            <input type="hidden" name="orden" value={filtros.orden} />

            <fieldset className="border-0 p-0">
              <legend className="text-etiqueta uppercase tracking-etiqueta text-tinta-suave">
                {t("panel.invitados.columnas")}
              </legend>
              <div className="mt-pila flex flex-wrap gap-interno-compacto">
                {COLUMNAS_EXPORTABLES.map((columna) => (
                  <label
                    key={columna.id}
                    className="flex min-h-control-compacto cursor-pointer items-center gap-interno-compacto rounded-etiqueta border border-borde px-interno py-linea transicion-color has-checked:border-borde-marca has-checked:bg-superficie-tenue"
                  >
                    <input
                      type="checkbox"
                      name="columna"
                      value={columna.id}
                      defaultChecked
                      className="casilla-marca transicion-color"
                    />
                    <span className="text-pequeno text-tinta">{t(columna.clave)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <BotonEnvio jerarquia="secundario" className="mt-elemento">
              {t("panel.invitados.exportar")}
            </BotonEnvio>
          </form>
        </Desplegable>
      ) : null}

      {puedeEditar ? (
        <section
          id={ANCLA_NUEVA_INVITACION}
          className="mt-bloque scroll-mt-bloque border-t border-borde pt-bloque"
        >
          <Titulo3 como="h2">{t("panel.invitados.nuevaTitulo")}</Titulo3>
          <Cuerpo className="mt-pila max-w-texto">{t("panel.invitados.nuevaAyuda")}</Cuerpo>

          <form action={crearInvitacion} className="mt-elemento grid max-w-texto gap-interno">
            <CampoTexto
              etiqueta={t("panel.invitados.nombreGrupo")}
              name="nombre"
              required
              autoComplete="off"
              maxLength={LARGOS_DE_CAMPO["grupos_invitacion.nombre"]}
            />
            <CampoSeleccion
              etiqueta={t("panel.invitados.lado")}
              name="lado"
              defaultValue="ambos"
            >
              <option value="novia">{t("panel.invitados.lados.novia")}</option>
              <option value="novio">{t("panel.invitados.lados.novio")}</option>
              <option value="ambos">{t("panel.invitados.lados.ambos")}</option>
            </CampoSeleccion>
            <CampoTexto
              etiqueta={t("panel.invitados.maximoAcompanantes")}
              ayuda={t("panel.invitados.maximoAcompanantesAyuda")}
              name="maximo_acompanantes"
              type="number"
              min={0}
              max={MAXIMO_ACOMPANANTES}
              defaultValue={0}
            />
            <div>
              <BotonEnvio>{t("panel.invitados.crear")}</BotonEnvio>
            </div>
          </form>
        </section>
      ) : (
        <Etiqueta className="mt-bloque">{t("panel.invitados.errorSinPermiso")}</Etiqueta>
      )}
    </>
  );
}

/** Cómo va esa invitación, en una o dos palabras: lo que se busca al mirar la lista. */
function EstadoDeLaInvitacion({ grupo }: { grupo: GrupoInvitacion }) {
  const { personas, confirmados, rechazados, pendientes, invitacionEnviadaEn } = grupo;

  const [variante, frase]: [VarianteEtiqueta, string] =
    personas === 0
      ? ["aviso", t("panel.invitados.estados.vacia")]
      : confirmados + rechazados === 0
        ? invitacionEnviadaEn
          ? ["neutra", t("panel.invitados.estados.esperando")]
          : ["contorno", t("panel.invitados.estados.sinMandar")]
        : confirmados === 0 && pendientes === 0
          ? [
              "contorno",
              t(`panel.invitados.estados.${personas === 1 ? "noViene" : "noVienen"}`),
            ]
          : confirmados === personas
            ? [
                "exito",
                t(`panel.invitados.estados.${personas === 1 ? "viene" : "vienenTodos"}`),
              ]
            : [
                pendientes > 0 ? "neutra" : "exito",
                t("panel.invitados.estados.vienenAlgunos", { confirmados, personas }),
              ];

  return (
    <EtiquetaEstado variante={variante} tamano="compacta" className="shrink-0">
      {frase}
    </EtiquetaEstado>
  );
}
