import { expect, test, type Locator, type Page } from "./utiles/origen-propio";
import postgres from "postgres";

import copy from "../../content/copy.es.json";
import { RUTA_ACCESO, RUTA_CONTENIDO, RUTA_PANEL } from "../../src/config/constants";
import { laPista, olvidarDestinos, seguirLaPista, ultimoDestino } from "./utiles/rastro";

/**
 * BODA-129 · Las cuatro listas de contenido, escritas desde el panel
 *
 * LO QUE HAY QUE DEMOSTRAR NO ES QUE EL FORMULARIO GUARDE, sino que lo que se
 * escribe aquí sale en la web y que lo que se retira deja de salir. Hasta este
 * ticket, el programa, las rutas, el dress code y las preguntas sólo se podían
 * tocar por SQL: un test que mirase únicamente el panel daría por bueno
 * exactamente el fallo que #163 viene a cerrar.
 *
 * Por eso cada paso se comprueba en tres sitios: la decisión del servidor, la
 * base de datos y la landing. Con RLS de por medio esto no es celo — una
 * escritura prohibida no da error, devuelve cero filas—, así que sin mirar la
 * base un «ya está en la web» puede ser mentira.
 *
 * SE DEJA TODO COMO ESTABA. Las filas de prueba se borran y la visibilidad de
 * las secciones se restaura pase lo que pase: sin eso, un fallo aquí deja la
 * landing sin dress code y `regalos-dresscode.spec.ts` falla por un motivo que
 * no tiene nada que ver con lo que está probando.
 *
 * Sólo corre en el trabajo de CI que levanta el Supabase de verdad: el panel
 * necesita sesión, y sin servidor de autenticación no hay pantalla que ver.
 */

const CORREO_CON_ACCESO = process.env.CORREO_CON_ACCESO;
const CONTRASENA = process.env.CONTRASENA_PRUEBAS;
const cadena = process.env.DATABASE_URL;

/** Con esto empieza todo lo que escribe este fichero, y por esto se borra. */
const MARCA = "E2E129";

/** Lo que se afirma cuando la acción no dejó ningún destino: falla y se lee. */
const SIN_DESTINO = "(la acción no redirigió)";

/** Las secciones que este fichero enciende y apaga. */
const SECCIONES_TOCADAS = [
  "dresscode",
  "programa",
  "preboda",
  "alojamiento",
  "planes",
] as const;

const comun = copy.panel.contenido.listas.comun;

test.describe.configure({ mode: "serial" });

async function conBase<T>(trabajo: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(cadena!, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await trabajo(sql);
  } finally {
    await sql.end();
  }
}

interface Consejo {
  id: string;
  titulo: string;
  texto: string;
  orden: number;
  publicado: boolean;
}

function leerConsejos(): Promise<Consejo[]> {
  return conBase(
    (sql) => sql<Consejo[]>`
      select id, titulo, texto, orden, publicado
        from public.consejos_vestimenta
       where titulo like ${`${MARCA}%`}
       order by orden
    `,
  );
}

interface Hito {
  id: string;
  titulo: string;
  momento: string;
}

function leerHitos(): Promise<Hito[]> {
  return conBase(
    (sql) => sql<Hito[]>`
      select id, titulo, momento::text as momento
        from public.hitos_programa
       where titulo like ${`${MARCA}%`}
       order by orden
    `,
  );
}

/**
 * TODA la lista, no sólo lo que escribe este fichero.
 *
 * Hace falta para poder afirmar que una ficha nueva nace LA ÚLTIMA, que es una
 * afirmación sobre la lista entera: mirando sólo las dos de la marca, una ficha
 * que naciera en medio de las del seed pasaría desapercibida. Pasó.
 */
function leerTodosLosConsejos(): Promise<{ titulo: string; orden: number }[]> {
  return conBase(
    (sql) => sql<{ titulo: string; orden: number }[]>`
      select titulo, orden from public.consejos_vestimenta order by orden
    `,
  );
}

function borrarLoDePrueba(): Promise<void> {
  return conBase(async (sql) => {
    await sql`delete from public.consejos_vestimenta where titulo like ${`${MARCA}%`}`;
    await sql`delete from public.hitos_programa where titulo like ${`${MARCA}%`}`;
    await sql`delete from public.alojamientos where nombre like ${`${MARCA}%`}`;
    await sql`delete from public.planes where titulo like ${`${MARCA}%`}`;
    await sql`delete from public.medios where seccion = 'planes' and texto_alternativo ->> 'es' like ${`${MARCA}%`}`;
  });
}

function verVisibilidad(): Promise<{ seccion: string; visible: boolean }[]> {
  return conBase(
    (sql) => sql<{ seccion: string; visible: boolean }[]>`
      select seccion::text as seccion, visible
        from public.secciones_landing
       where seccion::text = any(${SECCIONES_TOCADAS as unknown as string[]})
    `,
  );
}

function encenderSeccion(seccion: string, visible: boolean): Promise<unknown> {
  return conBase(
    (sql) => sql`
      update public.secciones_landing
         set visible = ${visible}
       where seccion = ${seccion}::public.seccion_landing
    `,
  );
}

async function entrar(pagina: Page) {
  // Se engancha ANTES de la primera navegación: lo que hace falta saber es a
  // dónde dijo la acción que fuera, y eso sólo se ve escuchando desde el
  // principio.
  seguirLaPista(pagina);
  await pagina.goto(RUTA_ACCESO);
  await pagina.getByLabel(copy.acceso.correo, { exact: true }).fill(CORREO_CON_ACCESO!);
  await pagina.getByLabel(copy.acceso.contrasena, { exact: true }).fill(CONTRASENA!);
  await pagina.getByRole("button", { name: copy.acceso.entrar }).click();
  await expect(pagina).toHaveURL(new RegExp(RUTA_PANEL));
}

/**
 * ESPERA A QUE LA ACCIÓN HAYA DECIDIDO, Y DEJA LA PANTALLA EN SU DESTINO.
 *
 * Es la misma pieza que usan `panel-medios`, `panel-proveedores` y
 * `panel-contenido`, y por el mismo motivo: #126. El servidor responde con su
 * `x-action-redirect` y el enrutador de cliente no siempre lo aplica, así que
 * afirmar sobre `role="status"` justo después del clic falla con «element(s)
 * not found» aunque la acción haya ido perfecta.
 *
 * NO ES AFLOJAR EL TEST: se sigue exigiendo el estado EXACTO —`creada` y no
 * `sin-permiso`, que es el diagnóstico entero— y todo lo que viene después. Lo
 * único que deja de afirmarse es que el navegador aplique la redirección, que
 * es #126 y tiene su propia incidencia.
 */
async function esperarEstado(pagina: Page, esperado: string, porDefecto: string) {
  const destinoEsperado = `estado=${esperado}`;

  try {
    await expect
      .poll(() => ultimoDestino(pagina) ?? SIN_DESTINO, { timeout: 15_000 })
      .toContain(destinoEsperado);
  } catch (fallo) {
    throw new Error(
      `${(fallo as Error).message}\n\nLo que hizo la pestaña:\n${laPista(pagina)}`,
    );
  }

  const destino = ultimoDestino(pagina);
  // Consumido: el destino de esta acción no puede valer por el de la siguiente.
  olvidarDestinos(pagina);

  // Y se va al destino SIEMPRE, aunque la barra ya lo lleve puesto: un rescate
  // anterior deja esa misma dirección, y «ya estoy ahí» acabaría mirando la
  // pantalla de hace dos pasos, sin lo que se acaba de escribir.
  await pagina.goto(destino ?? `${porDefecto}?${destinoEsperado}`);
  await pagina.waitForLoadState("networkidle");
}

/**
 * LA LISTA DE FICHAS, Y NO CUALQUIER LISTA DE LA PÁGINA.
 *
 * En esta pantalla hay dos más: el menú del panel y, en el programa, el
 * conmutador de los dos días. Contando `getByRole("listitem")` a secas se
 * contarían las tres. Se acota por el nombre accesible que la propia lista
 * lleva, que es el título de la lista en su `h2` invisible.
 */
function laLista(pagina: Page, titulo: string): Locator {
  return pagina.getByRole("list", { name: titulo });
}

/** Una ficha, localizada por su título y no por su posición. */
function fichaDe(pagina: Page, titulo: string, ficha: string): Locator {
  return laLista(pagina, titulo)
    .getByRole("listitem")
    .filter({ has: pagina.getByRole("heading", { name: ficha }) });
}

/**
 * UN BOTÓN DE UNA FICHA, POR SU NOMBRE ACCESIBLE ENTERO.
 *
 * En una lista de dieciocho hay dieciocho «Borrar», así que cada botón lleva
 * dentro el título de su ficha en texto oculto. Se busca por el nombre completo
 * —«Borrar» más el título— y con `exact`, que de paso comprueba lo que exige la
 * regla del nombre en la etiqueta (WCAG 2.5.3): el rótulo VISIBLE va entero y
 * al principio del nombre accesible. Con un `aria-label` esto no se cumpliría,
 * y quien maneja el ordenador por voz dice lo que lee.
 */
function botonDe(ficha: Locator, rotulo: string, titulo: string): Locator {
  return ficha.getByRole("button", { name: `${rotulo} ${titulo}`, exact: true });
}

/**
 * EL CONMUTADOR DE LOS DOS DÍAS, Y NO EL MENÚ DEL PANEL.
 *
 * «Día de la boda» es además el nombre de un módulo del panel —el guion de la
 * jornada—, así que buscar ese enlace a secas encuentra dos y Playwright se
 * planta. El conmutador es un `nav` con el título de la lista por nombre
 * accesible; el menú del panel tiene el suyo.
 */
function conmutadorDe(pagina: Page, titulo: string): Locator {
  return pagina.getByRole("navigation", { name: titulo });
}

/**
 * EL AVISO DE ESTA PANTALLA, Y NO EL DE NEXT.
 *
 * El anunciador de rutas de Next también es `role="alert"`, así que buscarlo a
 * secas encuentra dos y Playwright se planta. Los avisos del panel viven dentro
 * de su `<main>`; el de Next, fuera. Es la misma trampa que ya documenta
 * `panel-ajustes.spec.ts`.
 */
function avisoDe(pagina: Page): Locator {
  return pagina.locator("main").getByRole("alert");
}

/**
 * El formulario de alta, que es el único que no lleva ficha: los de edición
 * mandan el identificador de la suya en un campo oculto.
 */
function formularioDeAlta(pagina: Page): Locator {
  return pagina
    .locator("form")
    .filter({ has: pagina.getByRole("button", { name: comun.anadir, exact: true }) });
}

const RUTA_DRESSCODE = `${RUTA_CONTENIDO}/dresscode`;
const RUTA_ALOJAMIENTOS = `${RUTA_CONTENIDO}/alojamientos`;
const ALOJAMIENTOS = copy.panel.contenido.listas.alojamientos;
const RUTA_PROGRAMA = `${RUTA_CONTENIDO}/programa`;
const RUTA_PLANES = `${RUTA_CONTENIDO}/planes`;
const PLANES = copy.panel.contenido.listas.planes;
const DRESSCODE = copy.panel.contenido.listas.dresscode;
const PROGRAMA = copy.panel.contenido.listas.programa;

test.describe("Las listas de contenido de la web", () => {
  test.skip(
    !CORREO_CON_ACCESO || !CONTRASENA || !cadena,
    "Necesita el Supabase local: sólo corre en el trabajo de CI que lo levanta.",
  );

  test.beforeAll(async () => {
    // Se parte de las secciones encendidas para que «no sale en la web» sólo
    // pueda significar una cosa. Apagarlas es lo que prueba un test concreto.
    for (const seccion of SECCIONES_TOCADAS) await encenderSeccion(seccion, true);
    await borrarLoDePrueba();
  });

  /*
    SE RESTAURA A «ENCENDIDA», NO A LO QUE HUBIERA. Y no es pereza de no guardar
    el estado previo: las tres nacen visibles en las migraciones, y guardarlo
    sería peor. En CI esto se reintenta hasta dos veces, así que una primera
    pasada que fallara dejando el dress code apagado haría que el reintento
    guardase «apagado» como original y lo dejase así al terminar — y entonces
    quien falla es `regalos-dresscode.spec.ts`, que ni toca esta pantalla. Un
    fallo tiene que salir en el fichero que lo causa.
  */
  test.afterAll(async () => {
    await borrarLoDePrueba();
    for (const seccion of SECCIONES_TOCADAS) await encenderSeccion(seccion, true);
  });

  test("una ficha nueva sale en la web, retirarla la esconde y borrarla la quita", async ({
    page,
  }) => {
    const titulo = `${MARCA} Ellas`;
    const texto = `${MARCA} Vestido largo, y zapato que aguante hierba.`;

    await entrar(page);
    await page.goto(RUTA_DRESSCODE);

    // --- alta ---------------------------------------------------------------
    const alta = formularioDeAlta(page);
    await alta.getByLabel(DRESSCODE.tituloConsejo).fill(titulo);
    await alta.getByLabel(DRESSCODE.texto).fill(texto);
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();

    await esperarEstado(page, "creada", RUTA_DRESSCODE);
    await expect(page.getByRole("status").filter({ hasText: comun.avisoCreada })).toBeVisible();

    const [recienNacida] = await leerConsejos();
    expect(
      recienNacida,
      "el alta tiene que estar en la base, no sólo en la pantalla",
    ).toBeTruthy();
    expect(recienNacida.texto).toBe(texto);
    expect(recienNacida.publicado, "nace publicada: quien la escribe quiere que se vea").toBe(
      true,
    );

    // Y en la web, que es lo único que importa de verdad.
    await page.goto("/");
    await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
    await expect(page.getByText(texto)).toBeVisible();

    // --- retirar ------------------------------------------------------------
    await page.goto(RUTA_DRESSCODE);
    await expect(fichaDe(page, DRESSCODE.titulo, titulo)).toContainText(comun.enLaWeb);

    await botonDe(fichaDe(page, DRESSCODE.titulo, titulo), comun.retirar, titulo).click();

    await esperarEstado(page, "retirada", RUTA_DRESSCODE);

    const [retirada] = await leerConsejos();
    expect(retirada.publicado).toBe(false);
    expect(retirada.texto, "retirar no borra: el texto sigue guardado").toBe(texto);

    await page.goto("/");
    await expect(page.getByRole("heading", { name: titulo })).toHaveCount(0);

    // --- borrar, con su pregunta --------------------------------------------
    await page.goto(RUTA_DRESSCODE);
    await expect(fichaDe(page, DRESSCODE.titulo, titulo)).toContainText(comun.retirada);

    await botonDe(fichaDe(page, DRESSCODE.titulo, titulo), comun.borrar, titulo).click();

    await esperarEstado(page, "confirmar-borrado", RUTA_DRESSCODE);
    await expect(
      avisoDe(page),
      "borrar no puede pasar de un solo clic: una ficha borrada no vuelve",
    ).toHaveText(comun.borrarPregunta.replace("{ficha}", titulo));

    expect(await leerConsejos(), "preguntar no es borrar").toHaveLength(1);

    await page.getByRole("button", { name: comun.borrarConfirmar }).click();
    await esperarEstado(page, "borrada", RUTA_DRESSCODE);

    expect(await leerConsejos()).toHaveLength(0);
    await expect(fichaDe(page, DRESSCODE.titulo, titulo)).toHaveCount(0);
  });

  /**
   * CASO DE ERROR · UNA FICHA QUE SE BORRÓ EN OTRA PESTAÑA.
   *
   * Al lector se le corta antes de escribir, así que si la base no toca
   * ninguna fila es que la ficha ya no está. Retirarla, guardarla o moverla
   * decía «no tenéis permiso» —y quien lo leía era el dueño de la boda—; ahora
   * dice lo que pasó, como ya hacía borrarla.
   */
  test("retirar una ficha que se borró mientras tanto dice que ya no existe", async ({
    page,
  }) => {
    const titulo = `${MARCA} Fantasma`;
    await conBase(
      (sql) => sql`
        insert into public.consejos_vestimenta (titulo, texto, orden)
        values (${titulo}, ${`${MARCA} Se borra en otra pestaña.`}, 999)
      `,
    );

    await entrar(page);
    await page.goto(RUTA_DRESSCODE);
    const ficha = fichaDe(page, DRESSCODE.titulo, titulo);
    await expect(ficha).toHaveCount(1);

    // En otra pestaña, alguien la borra.
    await conBase(
      (sql) => sql`delete from public.consejos_vestimenta where titulo = ${titulo}`,
    );

    await botonDe(ficha, comun.retirar, titulo).click();
    await esperarEstado(page, "no-encontrada", RUTA_DRESSCODE);
    await expect(avisoDe(page)).toHaveText(comun.errorNoEncontrada);
  });

  test("al borrar se ofrece retirarla, que es lo que casi siempre se quería", async ({
    page,
  }) => {
    /*
      LA SALIDA SUAVE. Quien llega a la pregunta ya ha pulsado «Borrar» una vez,
      así que repetirle la advertencia no ayuda: lo que ayuda es ofrecerle lo que
      probablemente buscaba —que deje de verse— sin perder lo escrito.
    */
    const titulo = `${MARCA} Ellos`;

    await entrar(page);
    await page.goto(RUTA_DRESSCODE);

    const alta = formularioDeAlta(page);
    await alta.getByLabel(DRESSCODE.tituloConsejo).fill(titulo);
    await alta.getByLabel(DRESSCODE.texto).fill(`${MARCA} Traje, y corbata si apetece.`);
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();
    await esperarEstado(page, "creada", RUTA_DRESSCODE);

    await botonDe(fichaDe(page, DRESSCODE.titulo, titulo), comun.borrar, titulo).click();
    await esperarEstado(page, "confirmar-borrado", RUTA_DRESSCODE);

    await page.getByRole("button", { name: comun.borrarMejorRetirar }).click();
    await esperarEstado(page, "retirada", RUTA_DRESSCODE);

    const [sigueAhi] = await leerConsejos();
    expect(sigueAhi, "la salida suave no puede borrar nada").toBeTruthy();
    expect(sigueAhi.publicado).toBe(false);
  });

  /*
    EL PROGRAMA ES SÓLO EL DEL DÍA. La víspera tuvo su pestaña con horario; hoy
    es un lugar en Ajustes. Lo que se escribe aquí va al día de la boda, y una
    dirección vieja con `?variante=preboda` cae en él, no en una lista de hitos
    que ya no salen en ninguna parte.
  */
  test("el programa escribe en el día de la boda, sin pestaña de la víspera", async ({
    page,
  }) => {
    const delDia = `${MARCA} Brindis en el jardín`;

    /*
      LA TARJETA DEL PROGRAMA SE ENCABEZA CON LA HORA, no con el evento: es por
      lo que se busca en la lista de un día. Una hora que el seed no use, para
      que la ficha sea de este test y de nadie más.
    */
    const hora = "23:45";

    await entrar(page);
    await page.goto(RUTA_PROGRAMA);
    await expect(conmutadorDe(page, PROGRAMA.titulo), "sin pestañas que elegir").toHaveCount(0);

    const alta = formularioDeAlta(page);
    await alta.getByLabel(PROGRAMA.hora).fill(hora);
    await alta.getByLabel(PROGRAMA.titulo_).fill(delDia);
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();

    await esperarEstado(page, "creada", RUTA_PROGRAMA);

    const [hito] = await leerHitos();
    expect(hito, "el hito tiene que existir").toBeTruthy();
    expect(hito.momento, "escrito en el programa, guardado en el día").toBe("boda");

    // Se ve en la lista, encabezada por la hora y con el evento debajo...
    await expect(fichaDe(page, PROGRAMA.titulo, hora)).toBeVisible();
    await expect(fichaDe(page, PROGRAMA.titulo, hora)).toContainText(delDia);

    /*
      Y SE LLAMA POR EL EVENTO, NO POR LA HORA. «¿Borramos «23:45»?» no pregunta
      nada, así que el nombre accesible de sus botones lleva el título. Se
      comprueba aquí porque es la única lista donde encabezar y nombrar no
      coinciden — en las otras pasaría desapercibido si se rompiera.
    */
    await expect(
      botonDe(fichaDe(page, PROGRAMA.titulo, hora), comun.borrar, delDia),
    ).toBeVisible();

    // CASO DE ERROR · la dirección vieja de la víspera enseña el día, sin sus hitos.
    await page.goto(`${RUTA_PROGRAMA}?variante=preboda`);
    await expect(fichaDe(page, PROGRAMA.titulo, hora)).toBeVisible();
    await expect(laLista(page, PROGRAMA.titulo)).not.toContainText(
      "(DES) Vermut de bienvenida",
    );
  });

  test("un obligatorio en blanco no guarda nada, y se dice cuál falta", async ({ page }) => {
    /*
      SE MANDA UN ESPACIO, NO EL CAMPO VACÍO. El `required` del navegador ya para
      lo vacío; lo que este test defiende es la validación del SERVIDOR, que es
      la que queda cuando el `required` no está —bundle a medio cargar, o un
      formulario mandado a mano—. Un espacio pasa el `required` y no es un
      título.
    */
    const antes = await leerConsejos();

    await entrar(page);
    await page.goto(RUTA_DRESSCODE);

    const alta = formularioDeAlta(page);
    await alta.getByLabel(DRESSCODE.tituloConsejo).fill("   ");
    await alta.getByLabel(DRESSCODE.texto).fill(`${MARCA} Un texto que sí está escrito.`);
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();

    await esperarEstado(page, "falta", RUTA_DRESSCODE);

    await expect(
      page.getByText(comun.errorFalta.replace("{campo}", DRESSCODE.tituloConsejo)),
      "el error va pegado al campo que falla, no sólo arriba",
    ).toBeVisible();

    /*
      SE COMPARA CONTRA LO QUE HABÍA, NO CONTRA CERO. Aquí ponía `toHaveLength(0)`
      y CI tenía razón en tumbarlo: el test de la salida suave deja a propósito
      una ficha retirada —esa es toda su gracia—, así que la tabla no está vacía
      cuando se llega. Lo que este test afirma no es «no hay nada», es «este
      envío no escribió nada», y eso es una diferencia, no un número.
    */
    expect(await leerConsejos(), "no se guarda nada a medias").toHaveLength(antes.length);
  });

  /**
   * QUÉ INCLUYE CADA HOTEL Y HASTA CUÁNDO SE RESERVA. Lo que se compara entre
   * dos hoteles antes de elegir —parking, desayuno— y el plazo del propio
   * hotel, que no es el de confirmar asistencia. Se escriben aquí y salen en
   * la web junto al hotel.
   */
  test("lo que incluye un hotel y su plazo se escriben aquí y salen junto a él", async ({
    page,
  }) => {
    const nombre = `${MARCA} Hotel de las Estrellas`;

    await entrar(page);
    await page.goto(RUTA_ALOJAMIENTOS);

    const alta = formularioDeAlta(page);
    await alta.getByLabel(ALOJAMIENTOS.nombre, { exact: true }).fill(nombre);
    await alta
      .getByLabel(ALOJAMIENTOS.incluye, { exact: true })
      .fill("Parking incluido\n\nDesayuno no incluido\n");
    await alta.getByLabel(ALOJAMIENTOS.plazo, { exact: true }).fill("2026-09-01");
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();
    await esperarEstado(page, "creada", RUTA_ALOJAMIENTOS);

    const [enLaBase] = await conBase(
      (sql) => sql<{ incluye: string; fecha: string }[]>`
        select incluye, fecha_limite_reserva::text as fecha
          from public.alojamientos where nombre = ${nombre}
      `,
    );
    expect(enLaBase.fecha).toBe("2026-09-01");

    await page.goto("/");
    const hotel = page
      .locator("#alojamiento li")
      .filter({ has: page.getByRole("heading", { name: nombre }) });
    // Dos etiquetas: la línea en blanco no es una tercera.
    await expect(hotel.getByRole("listitem")).toHaveText([
      "Parking incluido",
      "Desayuno no incluido",
    ]);
    await expect(hotel).toContainText(
      copy.alojamiento.plazo.replace("{fecha}", "1 de septiembre de 2026"),
    );
  });

  /** CASO DE ERROR · Un día que no existe no se guarda, y se dice en su campo. */
  test("un plazo que no es un día de verdad no se guarda", async ({ page }) => {
    const nombre = `${MARCA} Hotel del 31 de febrero`;

    await entrar(page);
    await page.goto(RUTA_ALOJAMIENTOS);

    const alta = formularioDeAlta(page);
    await alta.getByLabel(ALOJAMIENTOS.nombre, { exact: true }).fill(nombre);
    /*
      Sin el selector del navegador, que ya no deja escribirlo: decide el
      servidor. Y CON CUIDADO DE QUE REACT NO SE ENTERE. Cada vez que React
      pinta un `<input>` —al hidratar, y en cualquier repintado que provoque
      escribir en él— le vuelve a poner su `type`; un campo de fecha con
      «2026-02-31» dentro se queda vacío, y se guardaba el hotel sin plazo.
      Así que se espera a que haya hidratado (las propiedades que React cuelga
      del nodo lo dicen) y el valor se pone sin eventos, que es lo que no
      provoca repintado.
    */
    const plazo = alta.getByLabel(ALOJAMIENTOS.plazo, { exact: true });
    await expect
      .poll(() =>
        plazo.evaluate((input) => Object.keys(input).some((k) => k.startsWith("__reactProps"))),
      )
      .toBe(true);
    await plazo.evaluate((input: HTMLInputElement) => {
      input.setAttribute("type", "text");
      input.value = "2026-02-31";
    });
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();

    await esperarEstado(page, "fecha", RUTA_ALOJAMIENTOS);
    await expect(
      page.getByText(comun.errorFecha.replace("{campo}", ALOJAMIENTOS.plazo)),
    ).toBeVisible();
    const guardados = await conBase(
      (sql) => sql`select 1 from public.alojamientos where nombre = ${nombre}`,
    );
    expect(guardados, "no se guarda nada a medias").toHaveLength(0);
  });

  /**
   * PLANES POR LA ZONA. Lo que haríais vosotros en la ciudad, escrito aquí y
   * pintado en la web como una tarjeta, bajo un título que lleva la ciudad de
   * Ajustes.
   */
  test("un plan escrito aquí sale en la web como una tarjeta, con la ciudad en el título", async ({
    page,
  }) => {
    const titulo = `${MARCA} Subid a la catedral al atardecer`;
    const texto = `${MARCA} Las vidrieras se encienden con el sol de poniente.`;

    await entrar(page);
    await page.goto(RUTA_PLANES);

    const alta = formularioDeAlta(page);
    await alta.getByLabel(PLANES.tituloPlan, { exact: true }).fill(titulo);
    await alta.getByLabel(PLANES.texto, { exact: true }).fill(texto);
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();
    await esperarEstado(page, "creada", RUTA_PLANES);

    const [enLaBase] = await conBase(
      (sql) => sql<{ texto: string; publicado: boolean }[]>`
        select texto, publicado from public.planes where titulo = ${titulo}
      `,
    );
    expect(enLaBase).toEqual({ texto, publicado: true });

    const [{ ciudad }] = await conBase(
      (sql) => sql<{ ciudad: string }[]>`
        select ciudad_ceremonia as ciudad from public.configuracion_boda
      `,
    );

    await page.goto("/");
    const seccion = page.locator("#planes");
    await expect(
      seccion.getByRole("heading", {
        level: 2,
        name: copy.planes.titulo.replace("{ciudad}", ciudad),
      }),
    ).toBeVisible();
    const tarjeta = seccion.getByRole("listitem").filter({
      has: page.getByRole("heading", { level: 3, name: titulo }),
    });
    await expect(tarjeta).toContainText(texto);
  });

  /**
   * LAS FOTOS DE LOS PLANES, EN SEPIA COMO EL MAPA. Vengan de un banco de
   * imágenes o de vuestro móvil, en la web salen todas con el tono del plano
   * del final; y sólo ellas: la foto de portada sigue en color.
   */
  test("la foto de un plan sale en el tono del mapa, y sólo ella", async ({ page }) => {
    const titulo = `${MARCA} Entrad en la catedral con sol`;
    await conBase(async (sql) => {
      const [{ orden }] = await sql<{ orden: number }[]>`
        select coalesce(max(orden) + 1, 0) as orden from public.medios where seccion = 'planes'
      `;
      const [{ id }] = await sql<{ id: string }[]>`
        insert into public.medios (ruta_almacenamiento, texto_alternativo, seccion, orden, ancho, alto, publicado)
        values ('planes/e2e-catedral.jpg', ${sql.json({ es: `${MARCA} La catedral al sol` })},
                'planes', ${orden}, 1200, 900, true)
        returning id
      `;
      await sql`insert into public.planes (titulo, medio_id) values (${titulo}, ${id})`;
    });

    await page.goto("/");
    const tarjeta = page
      .locator("#planes")
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", { level: 3, name: titulo }),
      });
    const foto = tarjeta.getByRole("img", { name: `${MARCA} La catedral al sol` });
    await expect(foto).toBeAttached();
    const filtro = await foto.evaluate((img) => getComputedStyle(img).filter);
    expect(filtro).toContain("grayscale(1)");
    expect(filtro).toContain("sepia(");

    // CASO DE ERROR · El tono no se escapa: fuera de los planes, las fotos van en color.
    const fueraDeLosPlanes = await page.evaluate(() =>
      [...document.querySelectorAll("main img")]
        .filter((img) => !img.closest("#planes"))
        .map((img) => getComputedStyle(img).filter),
    );
    expect(fueraDeLosPlanes.length, "hay otras fotos en la página").toBeGreaterThan(0);
    expect(fueraDeLosPlanes.filter((f) => f.includes("sepia"))).toEqual([]);
  });

  /** CASO DE ERROR · Un plan sin título no se guarda, y se dice qué falta. */
  test("un plan sin título no se guarda, y se dice qué falta", async ({ page }) => {
    const texto = `${MARCA} Un plan que no dice cuál es.`;

    await entrar(page);
    await page.goto(RUTA_PLANES);

    const alta = formularioDeAlta(page);
    // Un espacio pasa el `required` del navegador y no es un título: decide el servidor.
    await alta.getByLabel(PLANES.tituloPlan, { exact: true }).fill("   ");
    await alta.getByLabel(PLANES.texto, { exact: true }).fill(texto);
    await alta.getByRole("button", { name: comun.anadir, exact: true }).click();

    await esperarEstado(page, "falta", RUTA_PLANES);
    await expect(
      page.getByText(comun.errorFalta.replace("{campo}", PLANES.tituloPlan)),
    ).toBeVisible();

    const guardados = await conBase(
      (sql) => sql`select 1 from public.planes where texto = ${texto}`,
    );
    expect(guardados, "no se guarda nada a medias").toHaveLength(0);
  });

  test("si la sección está apagada se avisa, y se puede encender desde aquí", async ({
    page,
  }) => {
    /*
      EL DESCONCIERTO DE #163, EN PEQUEÑO: se escriben tres fichas, no se ve
      ninguna en la web, y no hay forma de saber por qué. Con la sección apagada
      la pantalla lo dice y ofrece el interruptor, en vez de dejar que alguien lo
      descubra por eliminación.
    */
    await encenderSeccion("dresscode", false);

    await entrar(page);
    await page.goto(RUTA_DRESSCODE);

    const aviso = comun.seccionApagada.replace(
      "{seccion}",
      copy.navegacion.secciones.dresscode,
    );
    await expect(page.getByText(aviso)).toBeVisible();

    const encender = comun.encenderSeccion.replace(
      "{seccion}",
      copy.navegacion.secciones.dresscode,
    );
    await page.getByRole("button", { name: encender }).click();

    await esperarEstado(page, "mostrada", RUTA_CONTENIDO);

    const [dresscode] = (await verVisibilidad()).filter((fila) => fila.seccion === "dresscode");
    expect(dresscode.visible, "el interruptor tiene que haber girado en la base").toBe(true);

    // Y de vuelta en la lista ya no hay nada que avisar.
    await page.goto(RUTA_DRESSCODE);
    await expect(page.getByText(aviso)).toHaveCount(0);
  });

  test("mover una ficha cambia el orden en la base, y en el mismo sentido", async ({
    page,
  }) => {
    /*
      SE COMPRUEBA CONTRA LA BASE PORQUE ES EL FALLO QUE NO SE VE: si el botón
      del primero mueve la ficha equivocada, la lista queda ordenada de otra
      manera y hay que acordarse de cómo estaba para darse cuenta. La permuta en
      sí tiene su unitario; lo que se prueba aquí es que lo que decide se
      escribe, que son N `update` y RLS puede callar en cualquiera de ellos.
    */
    const primera = `${MARCA} Primera`;
    const segunda = `${MARCA} Segunda`;

    /*
      SÓLO LAS DOS DE ESTE TEST, y no todas las de la marca: el test de la salida
      suave deja a propósito una ficha retirada, y el seed trae las suyas. Lo que
      se afirma es el orden RELATIVO de estas dos, que es lo que el botón mueve;
      `leerConsejos()` ya viene ordenado por `orden`, así que filtrar no lo
      altera.
    */
    const enOrden = async () =>
      (await leerConsejos())
        .filter((fila) => fila.titulo === primera || fila.titulo === segunda)
        .map((fila) => fila.titulo);

    await entrar(page);

    for (const titulo of [primera, segunda]) {
      await page.goto(RUTA_DRESSCODE);
      const alta = formularioDeAlta(page);
      await alta.getByLabel(DRESSCODE.tituloConsejo).fill(titulo);
      await alta.getByLabel(DRESSCODE.texto).fill(`${MARCA} Texto de ${titulo}.`);
      await alta.getByRole("button", { name: comun.anadir, exact: true }).click();
      await esperarEstado(page, "creada", RUTA_DRESSCODE);
    }

    /*
      LAS DOS ÚLTIMAS DE LA LISTA ENTERA, y no sólo en su orden relativo. El
      seed espacia los órdenes —0, 10, 20— y comparando sólo entre ellas una
      ficha nacida en medio de las del seed daría por buena la lista. Daba.
    */
    expect(
      (await leerTodosLosConsejos()).slice(-2).map((fila) => fila.titulo),
      "una ficha nueva nace la última, que es donde la pone quien la escribe",
    ).toEqual([primera, segunda]);

    await botonDe(
      fichaDe(page, DRESSCODE.titulo, primera),
      copy.panel.contenido.bajarOrden,
      primera,
    ).click();

    await esperarEstado(page, "movida", RUTA_DRESSCODE);

    expect(await enOrden()).toEqual([segunda, primera]);

    // La última de la lista no tiene a dónde bajar, así que ese botón no se
    // pinta: apagado se leería como «esto está roto».
    await expect(fichaDe(page, DRESSCODE.titulo, primera)).toBeVisible();
    await expect(
      botonDe(
        fichaDe(page, DRESSCODE.titulo, primera),
        copy.panel.contenido.bajarOrden,
        primera,
      ),
    ).toHaveCount(0);
  });

  /** Un consejo de prueba escrito directamente en la base, publicado y al final. */
  function crearConsejo(titulo: string, texto: string): Promise<string> {
    return conBase(async (sql) => {
      const [fila] = await sql<{ id: string }[]>`
        insert into public.consejos_vestimenta (titulo, texto, orden)
        values (${titulo}, ${texto},
                (select coalesce(max(orden), 0) + 1 from public.consejos_vestimenta))
        returning id
      `;
      return fila.id;
    });
  }

  /**
   * CASO DE ERROR · editar con un obligatorio en blanco. El error salía bajo el
   * campo VACÍO del formulario de alta, y la ficha editada volvía cerrada con
   * lo cambiado perdido. Tiene que volver a su ficha, abierta y a la vista.
   */
  test("un error al editar se dice en su ficha, abierta, y no en el alta", async ({ page }) => {
    const titulo = `${MARCA} Editar en blanco`;
    const texto = `${MARCA} Lo que ya estaba escrito.`;
    const id = await crearConsejo(titulo, texto);

    await entrar(page);
    await page.goto(RUTA_DRESSCODE);

    const ficha = fichaDe(page, DRESSCODE.titulo, titulo);
    await ficha.locator("summary").click();
    await ficha.getByLabel(DRESSCODE.texto).fill("   ");
    await botonDe(ficha, comun.guardar, titulo).click();

    await esperarEstado(page, "falta", RUTA_DRESSCODE);

    const error = comun.errorFalta.replace("{campo}", DRESSCODE.texto);
    await expect(ficha.locator("details")).toHaveAttribute("open", "");
    await expect(ficha.getByText(error)).toBeVisible();
    await expect(formularioDeAlta(page).getByText(error)).toHaveCount(0);

    const [guardado] = await conBase(
      (sql) => sql<{ texto: string }[]>`
        select texto from public.consejos_vestimenta where id = ${id}
      `,
    );
    expect(guardado.texto, "un error de validación no escribe nada").toBe(texto);
  });

  test("en el móvil, pedir borrar la última ficha deja la pregunta a la vista", async ({
    page,
  }) => {
    const titulo = `${MARCA} La de abajo`;
    await crearConsejo(titulo, `${MARCA} Para borrar desde el móvil.`);

    await page.setViewportSize({ width: 390, height: 844 });
    await entrar(page);
    await page.goto(RUTA_DRESSCODE);

    await botonDe(fichaDe(page, DRESSCODE.titulo, titulo), comun.borrar, titulo).click();
    await esperarEstado(page, "confirmar-borrado", RUTA_DRESSCODE);

    // La página vuelve a cargarse, y tiene que llegar a la ficha, no arriba.
    await expect(page.getByRole("button", { name: comun.borrarMejorRetirar })).toBeInViewport();
  });

  test("con la sección apagada, añadir no dice que ya está en la web", async ({ page }) => {
    const titulo = `${MARCA} Con la sección apagada`;
    await encenderSeccion("dresscode", false);
    try {
      await entrar(page);
      await page.goto(RUTA_DRESSCODE);

      const alta = formularioDeAlta(page);
      await alta.getByLabel(DRESSCODE.tituloConsejo).fill(titulo);
      await alta.getByLabel(DRESSCODE.texto).fill(`${MARCA} Se guarda, pero no se ve.`);
      await alta.getByRole("button", { name: comun.anadir, exact: true }).click();
      await esperarEstado(page, "creada", RUTA_DRESSCODE);

      // Dos `status` en pantalla: el acuse y el aviso de la sección apagada.
      await expect(
        page.getByRole("status").filter({ hasText: comun.avisoCreadaApagada }),
      ).toBeVisible();
      await expect(page.getByText(comun.avisoCreada, { exact: true })).toHaveCount(0);
      const ficha = fichaDe(page, DRESSCODE.titulo, titulo);
      await expect(ficha).toContainText(comun.publicada);
      await expect(ficha.getByText(comun.enLaWeb, { exact: true })).toHaveCount(0);
    } finally {
      await encenderSeccion("dresscode", true);
    }
  });

  /**
   * DOS HORAS PARA LA MISMA CEREMONIA. La de Ajustes sale en la portada; la del
   * programa es texto libre. Si no casan se avisa al escribirlo, que es cuando
   * se puede arreglar, y si casan no se dice nada.
   */
  test("el programa avisa si nada empieza a la hora de Ajustes, y calla si casa", async ({
    page,
  }) => {
    const aviso = page.getByText(
      copy.panel.contenido.listas.programa.horaDistinta.split("{hora}")[1],
    );
    const antes = await conBase(
      (sql) => sql<{ id: string; hora: string }[]>`select id, hora from public.hitos_programa`,
    );
    const [{ hora }] = await conBase(
      (sql) => sql<{ hora: string }[]>`
        select to_char(fecha_hora_ceremonia at time zone zona_horaria, 'HH24:MI') as hora
          from public.configuracion_boda
      `,
    );
    await entrar(page);
    try {
      await conBase((sql) => sql`update public.hitos_programa set hora = 'de madrugada'`);
      await page.goto("/panel/contenido/programa");
      await expect(aviso).toBeVisible();

      await conBase(
        (sql) => sql`
          update public.hitos_programa set hora = ${`sobre las ${hora}`}
           where id = (select id from public.hitos_programa where publicado order by orden limit 1)
        `,
      );
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(aviso).toHaveCount(0);
    } finally {
      await conBase(async (sql) => {
        for (const fila of antes) {
          await sql`update public.hitos_programa set hora = ${fila.hora} where id = ${fila.id}`;
        }
      });
    }
  });
});
