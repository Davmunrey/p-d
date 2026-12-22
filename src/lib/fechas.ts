import { IDIOMA, ZONA_HORARIA } from "@/config/constants";

/**
 * CÓMO SE ESCRIBEN LAS FECHAS EN ESTA BODA
 *
 * El Sistema de marca lo fija en su lista de repaso: «Fecha siempre como
 * 26 · 06 · 2027 o «26 de junio de 2027»». Aquí viven los formateadores con
 * nombre para que ninguna pantalla se invente el suyo — la landing, el Save
 * the Date y el pie escriben la fecha con las mismas funciones.
 *
 * Todo pasa por `Intl` y por la zona horaria de la boda: la ceremonia es a
 * una hora de Madrid, y un servidor en otra zona no puede cambiar el día.
 */

const formatoCorto = new Intl.DateTimeFormat(IDIOMA, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: ZONA_HORARIA,
});

/**
 * `26 · 06 · 2027`, como en todas las piezas de la marca.
 *
 * Se compone a partir de las partes que da `Intl`, no cortando la cadena
 * formateada: el orden de día y mes depende del idioma, y trocear texto
 * formateado es la forma clásica de acabar publicando el mes como día.
 */
export function fechaEnPuntos(fecha: Date): string {
  const partes = Object.fromEntries(
    formatoCorto.formatToParts(fecha).map((parte) => [parte.type, parte.value]),
  );
  return [partes.day, partes.month, partes.year].join(" · ");
}

const formatoConDia = new Intl.DateTimeFormat(IDIOMA, {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: ZONA_HORARIA,
});

const formatoLargo = new Intl.DateTimeFormat(IDIOMA, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: ZONA_HORARIA,
});

const formatoDia = new Intl.DateTimeFormat(IDIOMA, { weekday: "long", timeZone: ZONA_HORARIA });

const formatoAnio = new Intl.DateTimeFormat(IDIOMA, {
  year: "numeric",
  timeZone: ZONA_HORARIA,
});

/**
 * «Sábado 26 de junio»: la cabecera del programa y de la víspera, y la fecha
 * de la tarjeta del Save the Date.
 *
 * Sin coma y sin año, con la inicial en mayúscula: así la escribe la entrega.
 * `Intl` en castellano devuelve «sábado, 26 de junio», con la coma que la RAE
 * pide en una fecha completa; aquí es un rótulo, no una frase, y la entrega
 * la quita. Se compone desde las partes para no depender de dónde ponga
 * `Intl` la coma en cada versión del motor.
 */
export function fechaConDia(fecha: Date): string {
  const partes = Object.fromEntries(
    formatoConDia.formatToParts(fecha).map((parte) => [parte.type, parte.value]),
  );
  const dia = partes.weekday.charAt(0).toUpperCase() + partes.weekday.slice(1);
  return `${dia} ${partes.day} de ${partes.month}`;
}

/** «1 de mayo de 2027»: los plazos (alojamiento, RSVP). Sin día de la semana. */
export function fechaLarga(fecha: Date): string {
  return formatoLargo.format(fecha);
}

/** «viernes», en minúscula: para meterlo dentro de una frase. */
export function nombreDelDia(fecha: Date): string {
  return formatoDia.format(fecha);
}

/**
 * El día anterior, contado en la zona de la boda. La víspera de una boda a
 * las 00:30 del sábado es el viernes, no el jueves que saldría restando
 * veinticuatro horas en UTC y formateando en Madrid… ni el propio sábado.
 * Restar un día de calendario sobre el instante y dejar que `Intl` lo lea en
 * la zona de la boda da el día que la gente tiene en la cabeza.
 */
export function vispera(fecha: Date): Date {
  return new Date(fecha.getTime() - 24 * 60 * 60 * 1000);
}

/**
 * «2027»: el año solo. Con `fechaConDia` compone «Sábado 26 de junio de
 * 2027», lo que oye en la tarjeta del Save the Date quien no la ve. En la zona
 * de la boda, como todo lo demás: una ceremonia en Nochevieja no cambia de
 * año por el servidor.
 */
export function anio(fecha: Date): string {
  return formatoAnio.format(fecha);
}

/**
 * ¿Es `texto` un día que existe en el calendario, como `2027-02-28`?
 *
 * NO BASTA CON `Date.parse`: V8 «arregla» los días imposibles en vez de
 * rechazarlos. `2027-02-31` se convierte en el 3 de marzo y `2027-04-31` en el
 * 1 de mayo, los dos sin `NaN`. Así que una fecha inventada pasaba la
 * comprobación de la acción, llegaba a Postgres, y Postgres —que sí sabe
 * cuántos días tiene febrero— contestaba con un 22008 que nadie traducía.
 *
 * La prueba es de ida y vuelta: se lee, se vuelve a escribir, y tiene que dar
 * exactamente lo mismo. Un día que no existe sale cambiado.
 */
export function esDiaDeCalendario(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const instante = Date.parse(`${texto}T00:00:00Z`);
  if (Number.isNaN(instante)) return false;
  return new Date(instante).toISOString().slice(0, 10) === texto;
}

/**
 * Un día de calendario —«2026-09-01», como lo guarda una columna `date`—
 * convertido en un instante para poder formatearlo: el mediodía de ese día en
 * UTC. A medianoche, una zona al oeste de Greenwich lo pintaría como el día
 * anterior; a mediodía cae en el mismo día en cualquier zona habitada.
 */
export function diaDeCalendario(texto: string): Date {
  return new Date(`${texto}T12:00:00Z`);
}

const formatoDiaDeCalendario = new Intl.DateTimeFormat(IDIOMA, {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: ZONA_HORARIA,
});

/**
 * El día de calendario de un instante EN LA ZONA DE LA BODA, como `2027-06-26`.
 *
 * Para comparar días, no para enseñarlos: dos instantes del mismo día de Madrid
 * dan la misma cadena aunque en UTC caigan en días distintos, y como va de
 * mayor a menor (año, mes, día) se puede comparar con `<` y `>`. Se compone con
 * las partes de `Intl` por la misma razón que `fechaEnPuntos`.
 */
export function diaEnLaBoda(instante: Date): string {
  const partes = Object.fromEntries(
    formatoDiaDeCalendario.formatToParts(instante).map((parte) => [parte.type, parte.value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}

const formatoHora = new Intl.DateTimeFormat(IDIOMA, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: ZONA_HORARIA,
});

/** «18:00», en la hora de la boda y no en la del servidor ni en la de quien mira. */
export function horaDeLaBoda(fecha: Date): string {
  return formatoHora.format(fecha);
}
