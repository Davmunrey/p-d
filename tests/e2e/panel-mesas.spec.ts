import { expect, test, type Locator, type Page } from "./utiles/origen-propio";
import postgres from "postgres";

import copy from "../../content/copy.es.json";
import {
  PASO_PLANO_MESAS,
  RUTA_ACCESO,
  RUTA_MESAS,
  RUTA_MESAS_EXPORTAR,
  RUTA_MESAS_PLANO,
  RUTA_MESAS_REPARTO,
  RUTA_PANEL,
  SEPARACION_COLOCAR_MESA,
} from "../../src/config/constants";
import {
  ANCLA_NUEVA,
  ANCLA_PLANO,
  ANCLA_SIN_MESA,
  anclaDeMesa,
} from "../../src/app/panel/mesas/estado";
import { laPista, seguirLaPista } from "./utiles/rastro";

/**
 * BODA-83 (#59) y BODA-84 (#60) · El plano de la sala y el reparto
 *
 * LO QUE JUSTIFICA ESTE SPEC ES EL CASO DE ERROR: pasarse de la capacidad. La
 * base **no se niega** —la tabla admite a propósito que una mesa se pase,
 * porque durante el reparto se pasa todo el rato— así que el único sitio donde
 * ese tope existe es la acción de servidor. Un test que sólo mirase la pantalla
 * daría por bueno un panel que dice «guardado» y sienta a once personas en una
 * mesa de ocho, y eso se descubre el día de la boda contando sillas.
 *
 * POR ESO TODO SE COMPRUEBA CONTRA LA BASE y no sólo contra el HTML. Con RLS de
 * por medio el fallo es especialmente fácil: una escritura prohibida no da
 * error, devuelve cero filas.
 *
 * Sólo corre en el trabajo de CI que levanta el Supabase de verdad: el panel
 * necesita sesión, y sin servidor de autenticación no hay pantalla que ver.
 */

const CORREO_CON_ACCESO = process.env.CORREO_CON_ACCESO;
const CONTRASENA = process.env.CONTRASENA_PRUEBAS;
const cadena = process.env.DATABASE_URL;

const MARCA = "(DES) E2E Mesas";

/**
 * La forma que marca la presidencia. No se importa de `lib/bbdd/mesas`, que es
 * `server-only`; el `satisfies` la ata a las formas que el panel sabe nombrar.
 */
const FORMA_PRESIDENCIA = "imperial" satisfies keyof typeof copy.panel.mesas.formas;

/**
 * El centro del lienzo. «Colocar en el plano» ya no deja ahí la mesa: el centro
 * es la pista de baile, y dos mesas colocadas seguidas acababan una encima de
 * otra. Se busca el primer hueco libre alrededor.
 */
const CENTRO = 5000;

async function conBase<T>(trabajo: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(cadena!, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await trabajo(sql);
  } finally {
    await sql.end();
  }
}

async function entrar(pagina: Page) {
  await pagina.goto(RUTA_ACCESO);
  await pagina.getByLabel(copy.acceso.correo, { exact: true }).fill(CORREO_CON_ACCESO!);
  await pagina.getByLabel(copy.acceso.contrasena, { exact: true }).fill(CONTRASENA!);
  await pagina.getByRole("button", { name: copy.acceso.entrar }).click();
  await expect(pagina).toHaveURL(new RegExp(RUTA_PANEL));
}

/**
 * LAS SECCIONES SE LOCALIZAN POR SU TÍTULO Y NO POR SU POSICIÓN.
 *
 * En esta pantalla hace además otro trabajo: «Nombre», «Capacidad» y «Mesa de…»
 * son la etiqueta correcta en tantos formularios como mesas haya, y eso está
 * bien —son nombres y son capacidades—. Lo que no puede hacer el test es
 * resolver la ambigüedad con `.first()`, porque entonces reordenar la pantalla
 * cambia en silencio qué mesa se está tocando y el test sigue en verde probando
 * otra cosa. Con el título por delante, mover una sección no rompe nada y
 * renombrar su título rompe aquí, que es donde se quiere.
 */
function seccion(pagina: Page, titulo: string) {
  return pagina
    .locator("section")
    .filter({ has: pagina.getByRole("heading", { name: titulo }) });
}

/** Interpola como `t()`: los rótulos con `{mesa}` dentro se escriben una vez. */
function conValores(plantilla: string, valores: Record<string, string | number>): string {
  return plantilla.replace(/\{(\w+)\}/g, (todo, clave: string) =>
    clave in valores ? String(valores[clave]) : todo,
  );
}

/**
 * LAS MESAS SON TRES PESTAÑAS: «Por sentar», el plano y «Mesa a mesa». Se
 * cambia de una a otra como lo haría alguien, pulsando la pestaña, y no
 * tecleando la dirección.
 */
async function irALaPestana(pagina: Page, rotulo: string, ruta: string): Promise<void> {
  await pagina
    .getByRole("navigation", {
      name: conValores(copy.panel.pestanas.de, { modulo: copy.panel.modulos.mesas }),
    })
    .getByRole("link", { name: rotulo, exact: true })
    .click();
  await expect(pagina).toHaveURL(new RegExp(`${ruta}$`));
}

/* -------------------------------------------------------------------------- */
/*  A dónde dijo la acción que fuéramos                                       */
/* -------------------------------------------------------------------------- */

/**
 * EL FALLO INTERMITENTE #126 ES AFIRMAR LA URL DEL NAVEGADOR A PELO.
 *
 * Cada formulario de esta pantalla hace `POST` a una acción de servidor que
 * escribe y **redirige** con el resultado en la URL. Mirar la barra de
 * direcciones mete dos cosas en el mismo cronómetro —la escritura y que el
 * enrutador de cliente aplique la navegación— y en una máquina de CI cargada la
 * segunda a veces no llega a tiempo. El test falla entonces por algo que no es
 * lo que estaba probando.
 *
 * Lo que de verdad hay que afirmar es **el destino que devolvió la acción**, que
 * viaja en las cabeceras de esa misma respuesta: `location` por el camino sin
 * JavaScript y `x-action-redirect` por el de acción de servidor. Eso dice si la
 * acción hizo su trabajo, independientemente de lo rápido que vaya el navegador.
 *
 * Después se comprueba que la pestaña acabó ahí, con un `goto` de rescate si el
 * enrutador se quedó atrás: la pantalla tiene que estar en el sitio correcto
 * para poder leer el aviso, pero llegar tarde no es un fallo del módulo.
 *
 * Se guarda en un `WeakMap` porque cada test tiene su propia `page` y fuera de
 * CI corren en paralelo.
 */
const destinos = new WeakMap<Page, string[]>();

function anotarDestinos(pagina: Page): void {
  const vistos: string[] = [];
  destinos.set(pagina, vistos);

  pagina.on("response", (respuesta) => {
    if (respuesta.request().method() !== "POST") return;
    const cabeceras = respuesta.headers();
    const destino = cabeceras["location"] ?? cabeceras["x-action-redirect"];
    // `x-action-redirect` llega como `/ruta?estado=algo;push`: el modo sobra.
    if (destino) vistos.push(destino.split(";")[0]);
  });
}

/** Se olvida lo anterior antes de cada acción: un destino viejo la daría por buena. */
function olvidarDestinos(pagina: Page): void {
  destinos.get(pagina)?.splice(0);
}

function ultimoDestino(pagina: Page): string {
  const vistos = destinos.get(pagina);
  return vistos?.[vistos.length - 1] ?? "";
}

/** Pulsa un botón olvidando antes lo que devolvió la acción anterior. */
async function enviar(pagina: Page, boton: Locator): Promise<void> {
  olvidarDestinos(pagina);
  await boton.click();
}

async function esperarEstado(pagina: Page, esperado: string): Promise<void> {
  const patron = new RegExp(`estado=${esperado}(&|$)`);

  try {
    await expect.poll(() => ultimoDestino(pagina), { timeout: 30_000 }).toMatch(patron);
  } catch (fallo) {
    /*
      SI NO REDIRIGE, LO SIGUIENTE QUE HAY QUE SABER ES QUÉ SE VE. Una acción
      que lanza no cambia la URL: Next pinta el `error.tsx` del panel en el
      sitio. Visto sólo desde fuera, eso es indistinguible de «no ha pasado
      nada», y son dos cosas muy distintas.
    */
    const enPantalla = await pagina
      .locator("main")
      .innerText()
      .catch(() => "(no se pudo leer la pantalla)");
    throw new Error(
      `${(fallo as Error).message}\n\nLo que hizo la pestaña:\n${laPista(pagina)}` +
        `\n\nLa pantalla decía:\n${enPantalla.slice(0, 600)}`,
    );
  }

  // El destino era el correcto. Que la pestaña llegue es otra cosa, y si se
  // queda atrás se la lleva a mano en vez de tumbar el test por lentitud.
  try {
    await expect(pagina).toHaveURL(patron, { timeout: 10_000 });
  } catch {
    await pagina.goto(ultimoDestino(pagina));
    await expect(pagina).toHaveURL(patron);
  }
}

/* -------------------------------------------------------------------------- */
/*  El escenario, montado por SQL                                             */
/* -------------------------------------------------------------------------- */

/**
 * LO QUE HAY QUE BORRAR AL ACABAR, POR IDENTIFICADOR Y NO POR PREFIJO.
 *
 * Borrar todo lo que empiece por la marca es lo cómodo y es una carrera:
 * `fullyParallel` reparte los tests de este fichero entre varios procesos, y el
 * `afterAll` del primero en terminar se llevaría por delante los datos que otro
 * está usando en ese momento. Lo anotado aquí es de este proceso y de nadie más.
 */
const mesasCreadas: string[] = [];
const gruposCreados: string[] = [];

async function crearMesa(nombre: string, capacidad: number): Promise<string> {
  const id = await conBase(async (sql) => {
    const [mesa] = await sql<{ id: string }[]>`
      insert into public.mesas (nombre, capacidad)
      values (${nombre}, ${capacidad})
      returning id
    `;
    return mesa.id;
  });
  mesasCreadas.push(id);
  return id;
}

/**
 * Un grupo de invitación con su gente.
 *
 * `confirmado` decide si contestan que sí o si se quedan sin contestar, que son
 * las dos bolsas distintas de la pantalla. Se contesta insertando en
 * `confirmaciones` como haría el RSVP —el histórico es de sólo inserción y un
 * trigger deja vigente la última— en lugar de tocar nada a mano.
 */
async function crearGrupo(
  nombre: string,
  cuantos: number,
  confirmado: boolean,
): Promise<string> {
  const id = await conBase(async (sql) => {
    const [grupo] = await sql<{ id: string }[]>`
      insert into public.grupos_invitacion (nombre, huella_token)
      values (${nombre}, public.huella_token(${`tok-${nombre}`}))
      returning id
    `;

    for (let numero = 1; numero <= cuantos; numero += 1) {
      await sql`
        insert into public.invitados (grupo_id, nombre, apellidos)
        values (${grupo.id}, ${`${MARCA} Comensal ${numero}`}, '(DES)')
      `;
    }

    if (confirmado) {
      await sql`
        insert into public.confirmaciones
          (invitado_id, estado, origen, necesita_autobus)
        select i.id, 'confirmado', 'publico', false
          from public.invitados as i
         where i.grupo_id = ${grupo.id}
      `;
    }

    return grupo.id;
  });

  gruposCreados.push(id);
  return id;
}

async function posicionDe(mesaId: string): Promise<{ x: number; y: number }> {
  const [fila] = await conBase(
    (sql) => sql<{ posicion_x: string | null; posicion_y: string | null }[]>`
      select posicion_x, posicion_y from public.mesas where id = ${mesaId}
    `,
  );
  expect(fila?.posicion_x, "la mesa tiene que estar colocada").not.toBeNull();
  return { x: Number(fila.posicion_x), y: Number(fila.posicion_y) };
}

/** Que la pestaña volvió a ese sitio de la pantalla, y no a la cabecera. */
async function volvioA(pagina: Page, ancla: string): Promise<void> {
  await expect(pagina).toHaveURL(new RegExp(`#${ancla}$`));
}

async function cuantosSentados(mesaId: string): Promise<number> {
  const [fila] = await conBase(
    (sql) => sql<{ cuantos: string }[]>`
      select count(*) as cuantos from public.invitados where mesa_id = ${mesaId}
    `,
  );
  return Number(fila.cuantos);
}

test.describe("El plano de mesas y el reparto", () => {
  /*
    CADA PASO DE ESTA PANTALLA ES UN VIAJE COMPLETO: escribir en la base,
    redirigir, y repintar entera una página `force-dynamic` que lee mesas,
    invitados y alergias. En el trabajo de CI que levanta Supabase en Docker eso
    no cabe en el plazo por defecto, y el síntoma no es un fallo honesto sino
    uno que aparece en un punto distinto en cada intento.
  */
  test.slow();

  test.skip(
    !CORREO_CON_ACCESO || !CONTRASENA || !cadena,
    "Necesita el Supabase local: solo corre en el trabajo de CI que lo levanta.",
  );

  test.beforeEach(({ page }) => {
    seguirLaPista(page);
    anotarDestinos(page);
  });

  test.afterAll(async () => {
    if (!cadena) return;
    // Los grupos primero: `on delete cascade` se lleva sus invitados y sus
    // respuestas. Las mesas después, que ya no tienen a nadie sentado.
    await conBase(async (sql) => {
      if (gruposCreados.length > 0) {
        await sql`delete from public.grupos_invitacion where id in ${sql(gruposCreados)}`;
      }
      if (mesasCreadas.length > 0) {
        await sql`delete from public.mesas where id in ${sql(mesasCreadas)}`;
      }
    });
  });

  /**
   * CAMINO FELIZ · BODA-83 · Se crea una mesa, se coloca, se mueve, y la
   * posición sobrevive a recargar.
   *
   * La comprobación que importa es la última: el plano no vale nada si al
   * volver a abrir la pantalla las mesas han vuelto a su sitio de antes. Por eso
   * la posición se afirma **contra la base** y después se vuelve a pedir la
   * página con la URL limpia, sin fiarse de lo que quedó pintado.
   */
  test("una mesa se crea, se coloca en el plano y se queda donde la dejas", async ({
    page,
  }) => {
    const nombre = `${MARCA} Redonda ${Date.now()}`;

    await entrar(page);
    // El alta vive en «Mesa a mesa», debajo de todas las mesas.
    await page.goto(RUTA_MESAS_REPARTO);

    const alta = seccion(page, copy.panel.mesas.nuevaTitulo);
    await alta.getByLabel(copy.panel.mesas.campoNombre, { exact: true }).fill(nombre);
    await alta.getByLabel(copy.panel.mesas.campoCapacidad, { exact: true }).fill("8");
    await enviar(page, alta.getByRole("button", { name: copy.panel.mesas.crear }));
    await esperarEstado(page, "creada");

    const [creada] = await conBase(
      (sql) => sql<{ id: string; posicion_x: string | null }[]>`
        select id, posicion_x from public.mesas where nombre = ${nombre}
      `,
    );
    expect(creada, "la mesa tiene que existir en la base, no sólo en pantalla").toBeDefined();
    // Se apunta para poder borrarla al acabar: la creó la pantalla, no el SQL.
    mesasCreadas.push(creada.id);
    // Nace sin colocar: crear una mesa no es decidir dónde va.
    expect(creada.posicion_x).toBeNull();

    // Colocarla la deja en un hueco libre, no en el centro de la pista.
    const suya = seccion(page, nombre);
    await enviar(page, suya.getByRole("button", { name: copy.panel.mesas.colocar }));
    await esperarEstado(page, "colocada");

    const [colocada] = await conBase(
      (sql) => sql<{ posicion_x: string | null; posicion_y: string | null }[]>`
        select posicion_x, posicion_y from public.mesas where id = ${creada.id}
      `,
    );
    expect(colocada.posicion_x, "colocar tiene que guardar una posición").not.toBeNull();
    expect(
      [Number(colocada.posicion_x), Number(colocada.posicion_y)],
      "el centro es la pista: una mesa colocada no cae encima",
    ).not.toEqual([CENTRO, CENTRO]);

    // Colocar lleva al plano, con sus flechas debajo: un empujón a la derecha
    // la mueve exactamente un paso.
    await expect(page).toHaveURL(new RegExp(RUTA_MESAS_PLANO));
    await enviar(
      page,
      seccion(page, copy.panel.mesas.planoTitulo).getByRole("button", {
        name: conValores(copy.panel.mesas.empujarDerecha, { mesa: nombre }),
      }),
    );
    await esperarEstado(page, "movida");

    const [movida] = await conBase(
      (sql) => sql<{ posicion_x: string; posicion_y: string }[]>`
        select posicion_x, posicion_y from public.mesas where id = ${creada.id}
      `,
    );
    expect(Number(movida.posicion_x)).toBe(Number(colocada.posicion_x) + PASO_PLANO_MESAS);
    expect(Number(movida.posicion_y), "empujar a la derecha no toca la vertical").toBe(
      Number(colocada.posicion_y),
    );

    /*
      SE VUELVE A LA URL LIMPIA, sin `?estado=`. Con `page.reload()` la
      dirección conservaría el estado del paso anterior y cualquier espera
      posterior se cumpliría sola, encontrando el rastro de lo ya hecho.
    */
    await page.goto(RUTA_MESAS_REPARTO);
    await expect(
      seccion(page, nombre).getByLabel(copy.panel.mesas.campoPosicionX, { exact: true }),
    ).toHaveValue(String(Number(colocada.posicion_x) + PASO_PLANO_MESAS));

    // Y la mesa está en el plano, con su rótulo y su ocupación.
    await irALaPestana(page, copy.panel.pestanas.plano, RUTA_MESAS_PLANO);
    await expect(
      seccion(page, copy.panel.mesas.planoTitulo).getByRole("link", { name: nombre }),
    ).toBeVisible();

    /*
      LA EXPORTACIÓN VA POR LA MISMA SESIÓN: `page.request` comparte el tarro de
      cookies del navegador, así que esto prueba la ruta tal y como la usa quien
      pulsa el botón, y no una petición anónima que RLS dejaría vacía.
    */
    const fichero = await page.request.get(RUTA_MESAS_EXPORTAR);
    expect(fichero.status()).toBe(200);
    const texto = await fichero.text();
    // El BOM no es opcional: sin él Excel rompe la mitad de los apellidos.
    expect(texto.startsWith("\ufeff"), "el CSV tiene que llevar BOM UTF-8").toBe(true);
    expect(texto).toContain(nombre);
  });

  /**
   * CASO DE ERROR · Con la base fallando, la exportación NO entrega un fichero.
   *
   * Antes `obtenerMesas()` devolvía `[]` ante error y la ruta contestaba 200
   * con sólo la cabecera: un CSV verosímil que le decía a la finca que no había
   * ninguna mesa que montar. Se simula la caída quitándole a `authenticated`
   * el permiso de lectura sobre `mesas`, y se devuelve al acabar.
   */
  /**
   * LOS DATOS DE CADA MESA VAN PLEGADOS, Y SE ABREN SOLOS SI HAY ALGO QUE DECIR.
   *
   * Abiertos en todas las mesas eran seis campos por mesa entre el reparto. El
   * camino feliz: la mesa sale con sus datos plegados. El caso de error: una
   * capacidad que no vale vuelve con el formulario de ESA mesa abierto, junto
   * al aviso, y no hay que ir a buscarlo.
   */
  test("los datos de una mesa van plegados, y se abren solos si fallan", async ({ page }) => {
    const nombre = `${MARCA} Plegada ${Date.now()}`;
    await crearMesa(nombre, 8);

    await entrar(page);
    await page.goto(RUTA_MESAS_REPARTO);
    await page.waitForLoadState("networkidle");

    const datos = seccion(page, nombre).locator("details");
    await expect(datos, "los datos de la mesa salen plegados").not.toHaveAttribute("open");

    await datos.locator("summary").click();
    const capacidad = datos.getByLabel(copy.panel.mesas.campoCapacidad, { exact: true });
    // Sin el tope del campo, para que lo rechace el servidor y no el navegador.
    await capacidad.evaluate((campo) => campo.removeAttribute("max"));
    await capacidad.fill("99");
    await enviar(page, datos.getByRole("button", { name: copy.panel.mesas.guardar }));
    await esperarEstado(page, "capacidad");

    await expect(
      seccion(page, nombre).locator("details"),
      "vuelve con los datos de esa mesa abiertos",
    ).toHaveAttribute("open");
    const [guardada] = await conBase(
      (sql) =>
        sql<
          { capacidad: number }[]
        >`select capacidad from public.mesas where nombre = ${nombre}`,
    );
    expect(guardada.capacidad, "una capacidad que no vale no se guarda").toBe(8);
  });

  /**
   * LOS DESPLEGABLES DEL REPARTO TIENEN SITIO, DE LA TABLETA AL PORTÁTIL. Con
   * el punto de ruptura de la pantalla, a 820 px la fila del grupo dejaba el
   * desplegable en 30 px —«Sentar al grupo entero» se comía el resto—. Y con
   * la fila del grupo en línea, a 1280 px se quedaba en 97: «Elegir r». Ahora
   * la fila mide su tarjeta, el formulario se mide a sí mismo, y se apilan
   * cuando no caben.
   */
  test("de la tableta al portátil, ningún desplegable del reparto se queda sin sitio", async ({
    page,
  }) => {
    const sello = Date.now();
    const mesaId = await crearMesa(`${MARCA} Tableta ${sello}`, 8);
    // Un grupo sin sentar: es el que lleva la fila con «Sentar al grupo entero».
    await crearGrupo(`${MARCA} Tableta ${sello}`, 2, true);
    // Y uno sentado, para que «Mesa a mesa» tenga su desplegable de «Cambiar».
    const sentado = await crearGrupo(`${MARCA} Tableta sentada ${sello}`, 1, true);
    await conBase(
      (sql) => sql`update public.invitados set mesa_id = ${mesaId} where grupo_id = ${sentado}`,
    );
    await page.setViewportSize({ width: 820, height: 1180 });
    await entrar(page);

    for (const ruta of [RUTA_MESAS, RUTA_MESAS_REPARTO]) {
      await page.goto(ruta);
      await page.waitForLoadState("networkidle");

      for (const ancho of [820, 1024, 1280, 1440]) {
        await page.setViewportSize({ width: ancho, height: 1180 });
        const anchos = await page
          .locator('select[name="mesa_id"]')
          .evaluateAll((desplegables) =>
            desplegables
              .map((desplegable) => desplegable.getBoundingClientRect().width)
              .filter((medida) => medida > 0),
          );
        expect(anchos.length, `en ${ruta} hace falta alguien a quien sentar`).toBeGreaterThan(
          0,
        );
        // Lo que ocupa «Elegir mesa…» con su flecha: por debajo, no se lee.
        expect(Math.min(...anchos), `${ruta} a ${ancho} px`).toBeGreaterThanOrEqual(160);
      }
    }
  });

  test("si la base falla, no se descarga un reparto vacío que parezca de verdad", async ({
    page,
  }) => {
    test.skip(!cadena, "Hace falta DATABASE_URL para simular la caída.");

    // Con sesión, o la prueba no prueba nada: sin ella la ruta redirige a la
    // puerta y el 200 que se lee es el del formulario de entrar, con la base
    // sana o rota.
    await entrar(page);

    try {
      await conBase((sql) => sql`revoke select on public.mesas from authenticated`);

      const fichero = await page.request.get(RUTA_MESAS_EXPORTAR);
      expect(fichero.status()).not.toBe(200);
      expect(fichero.headers()["content-disposition"] ?? "").not.toContain("attachment");
    } finally {
      await conBase((sql) => sql`grant select on public.mesas to authenticated`);
    }
  });

  /**
   * CAMINO FELIZ · BODA-84 · Sentar al grupo entero lo saca de pendientes y
   * suma en el recuento de la mesa.
   */
  test("sentar a un grupo entero lo quita de la lista y lo suma a la mesa", async ({
    page,
  }) => {
    const sello = Date.now();
    const nombreMesa = `${MARCA} Banquete ${sello}`;
    const nombreGrupo = `${MARCA} Familia ${sello}`;

    const mesaId = await crearMesa(nombreMesa, 8);
    await crearGrupo(nombreGrupo, 3, true);

    await entrar(page);
    await page.goto(RUTA_MESAS);

    const pendientes = seccion(page, copy.panel.mesas.sinMesaTitulo);
    const suyo = pendientes.locator("li").filter({ hasText: nombreGrupo });
    await expect(suyo, "los confirmados sin mesa tienen que salir siempre").toHaveCount(1);

    await suyo
      .getByLabel(conValores(copy.panel.mesas.campoMesaGrupo, { grupo: nombreGrupo }), {
        exact: true,
      })
      .selectOption(mesaId);
    await enviar(
      page,
      suyo.getByRole("button", { name: copy.panel.mesas.sentarGrupo, exact: true }),
    );
    await esperarEstado(page, "grupo-sentado");

    /*
      PRIMERO LA BASE Y DESPUÉS LA PANTALLA, en ese orden a propósito: lo que el
      ticket promete es que los tres QUEDAN SENTADOS. Si eso falla, el test
      tiene que decir «no se guardó» y no «no lo veo», que manda a buscar el
      problema al sitio equivocado.
    */
    expect(await cuantosSentados(mesaId), "los tres del grupo se sientan juntos").toBe(3);

    // Ya no está pendiente…
    await expect(
      seccion(page, copy.panel.mesas.sinMesaTitulo)
        .locator("li")
        .filter({ hasText: nombreGrupo }),
    ).toHaveCount(0);

    // …y la mesa lo cuenta, en su pestaña.
    await irALaPestana(page, copy.panel.pestanas.mesaAMesa, RUTA_MESAS_REPARTO);
    await expect(seccion(page, nombreMesa)).toContainText(
      conValores(copy.panel.mesas.ocupacion, { sentados: 3, capacidad: 8 }),
    );
  });

  /**
   * SENTARLOS POR SEPARADO SIGUE AHÍ, plegado, y buscar deja sólo a la familia
   * que se busca, aunque se escriba el nombre de una persona y sin acentos.
   */
  test("se busca a una familia y se sienta a uno de los suyos aparte", async ({ page }) => {
    const sello = Date.now();
    const mesaId = await crearMesa(`${MARCA} Aparte ${sello}`, 8);
    const nombreGrupo = `${MARCA} Únicos ${sello}`;
    const grupoId = await crearGrupo(nombreGrupo, 2, true);
    await crearGrupo(`${MARCA} Otros ${sello}`, 2, true);
    const [persona] = await conBase(
      (sql) => sql<{ id: string; nombre_completo: string }[]>`
        select id, nombre_completo from public.invitados where grupo_id = ${grupoId} limit 1
      `,
    );

    await entrar(page);
    await page.goto(RUTA_MESAS);
    await page.getByLabel(copy.panel.mesas.buscar).fill(`unicos ${sello}`);
    await page.getByRole("button", { name: copy.panel.invitados.buscar }).click();
    const bolsa = seccion(page, copy.panel.mesas.sinMesaTitulo);
    await expect(bolsa).toContainText(nombreGrupo);
    await expect(bolsa).not.toContainText(`Otros ${sello}`);

    await bolsa.getByText(copy.panel.mesas.sentarPorSeparado).click();
    await bolsa
      .getByLabel(
        conValores(copy.panel.mesas.campoMesaDe, { quien: persona.nombre_completo }),
        { exact: true },
      )
      .selectOption(mesaId);
    await enviar(
      page,
      bolsa
        .locator("li li")
        .filter({ hasText: persona.nombre_completo })
        .getByRole("button", { name: copy.panel.mesas.sentar, exact: true }),
    );
    await esperarEstado(page, "sentado");
    expect(await cuantosSentados(mesaId)).toBe(1);

    // CASO DE ERROR · quien no existe no deja la pantalla en blanco: se dice.
    await page.goto(`${RUTA_MESAS}?buscar=nadie-se-llama-asi`);
    await expect(page.getByText(copy.panel.mesas.nadieAsi).first()).toBeVisible();
  });

  /**
   * CASO DE ERROR · Pasarse de la capacidad se impide, y se explica con cifras.
   *
   * Es el test que justifica el módulo. La base no lo impide —a propósito— así
   * que si esta comprobación se cae, nada más la sujeta.
   */
  test("pasarse de la capacidad no sienta a nadie, y dice cuántos caben", async ({ page }) => {
    const sello = Date.now();
    const nombreMesa = `${MARCA} Pequena ${sello}`;
    const nombreGrupo = `${MARCA} Numerosa ${sello}`;

    const mesaId = await crearMesa(nombreMesa, 2);
    await crearGrupo(nombreGrupo, 3, true);

    await entrar(page);
    await page.goto(RUTA_MESAS);

    const suyo = seccion(page, copy.panel.mesas.sinMesaTitulo)
      .locator("li")
      .filter({ hasText: nombreGrupo });

    await suyo
      .getByLabel(conValores(copy.panel.mesas.campoMesaGrupo, { grupo: nombreGrupo }), {
        exact: true,
      })
      .selectOption(mesaId);
    await enviar(
      page,
      suyo.getByRole("button", { name: copy.panel.mesas.sentarGrupo, exact: true }),
    );
    await esperarEstado(page, "sin-sitio");

    // No ha sentado a nadie: ni al que sí cabía.
    expect(await cuantosSentados(mesaId), "si no caben todos no se sienta a ninguno").toBe(0);

    // Y lo explica con las dos cifras: cuántos caben y cuántos saldrían.
    await expect(
      page.getByText(
        conValores(copy.panel.mesas.errorSinSitio, {
          mesa: nombreMesa,
          caben: 2,
          habria: 3,
        }),
      ),
    ).toBeVisible();

    // El grupo sigue donde estaba, esperando una mesa donde quepa.
    await expect(
      seccion(page, copy.panel.mesas.sinMesaTitulo)
        .locator("li")
        .filter({ hasText: nombreGrupo }),
    ).toHaveCount(1);
  });

  /**
   * Sentar a quien todavía no ha contestado se permite, y avisa.
   *
   * Se permite porque el reparto se empieza antes de que conteste todo el mundo
   * o no se empieza nunca. Se avisa porque lo que no puede pasar es que se
   * olvide que ese sitio está reservado a alguien que quizá no venga.
   */
  test("sentar a alguien que no ha confirmado se guarda, y avisa", async ({ page }) => {
    const sello = Date.now();
    const nombreMesa = `${MARCA} Reserva ${sello}`;
    const nombreGrupo = `${MARCA} Sin contestar ${sello}`;

    const mesaId = await crearMesa(nombreMesa, 8);
    const grupoId = await crearGrupo(nombreGrupo, 1, false);

    const [persona] = await conBase(
      (sql) => sql<{ id: string; nombre_completo: string }[]>`
        select id, nombre_completo from public.invitados where grupo_id = ${grupoId}
      `,
    );

    await entrar(page);
    await page.goto(RUTA_MESAS);

    // Sale en su propia bolsa, separada de los confirmados: son dos problemas
    // distintos y mezclarlos infla la lista que dice cuánto falta.
    const suyo = seccion(page, copy.panel.mesas.sinRespuestaTitulo)
      .locator("li")
      .filter({ hasText: nombreGrupo });
    await expect(suyo).toHaveCount(1);

    await suyo
      .getByLabel(
        conValores(copy.panel.mesas.campoMesaDe, { quien: persona.nombre_completo }),
        { exact: true },
      )
      .selectOption(mesaId);
    await enviar(
      page,
      suyo.getByRole("button", { name: copy.panel.mesas.sentar, exact: true }),
    );
    await esperarEstado(page, "sentado-sin-confirmar");

    // Se ha guardado de verdad…
    const [sentada] = await conBase(
      (sql) => sql<{ mesa_id: string | null }[]>`
        select mesa_id from public.invitados where id = ${persona.id}
      `,
    );
    expect(sentada.mesa_id, "se sienta igual: el sitio queda reservado").toBe(mesaId);

    // …y lo dice, que es la mitad que importa.
    await expect(page.getByText(copy.panel.mesas.avisoSentadoSinConfirmar)).toBeVisible();
  });

  /**
   * QUIEN DICE QUE NO DESPUÉS DE SENTADO DEJA SU SILLA LIBRE, Y SE VE.
   *
   * Contestar que no por el RSVP no le quita la mesa: el reparto es de los
   * novios y no se deshace solo. Pero esa silla no puede seguir contando. Antes
   * contaba —la mesa salía llena y no se podía sentar a nadie más— y además se
   * pintaba «Sin contestar», la misma etiqueta que la de quien aún no ha dicho
   * nada, mientras la hoja exportada decía «No viene».
   */
  test("la silla de quien dice que no queda libre, y sólo esa", async ({ page }) => {
    const sello = Date.now();
    const nombreMesa = `${MARCA} Hueco ${sello}`;
    const nombrePareja = `${MARCA} Pareja ${sello}`;
    const nombreSuelto = `${MARCA} Suelto ${sello}`;
    const nombreTarde = `${MARCA} Tarde ${sello}`;

    const mesaId = await crearMesa(nombreMesa, 2);
    const parejaId = await crearGrupo(nombrePareja, 2, true);
    await crearGrupo(nombreSuelto, 1, true);
    await crearGrupo(nombreTarde, 1, true);

    // La pareja ya estaba sentada, y uno de los dos contesta después que no.
    const quienNoViene = await conBase(async (sql) => {
      await sql`update public.invitados set mesa_id = ${mesaId} where grupo_id = ${parejaId}`;
      const [persona] = await sql<{ id: string; nombre_completo: string }[]>`
        select id, nombre_completo from public.invitados
         where grupo_id = ${parejaId}
         order by nombre limit 1
      `;
      await sql`
        insert into public.confirmaciones
          (invitado_id, estado, origen, necesita_autobus)
        values (${persona.id}, 'rechazado', 'publico', null)
      `;
      return persona;
    });

    await entrar(page);
    await page.goto(RUTA_MESAS_REPARTO);

    const mesa = seccion(page, nombreMesa);
    await expect(mesa).toContainText(
      conValores(copy.panel.mesas.ocupacion, { sentados: 1, capacidad: 2 }),
    );
    await expect(
      mesa.locator("li").filter({ hasText: quienNoViene.nombre_completo }),
      "quien ha dicho que no se distingue de quien aún no ha contestado",
    ).toContainText(copy.panel.mesas.noViene);

    // CAMINO FELIZ · Su silla libre admite a otro.
    await irALaPestana(page, copy.panel.pestanas.porSentar, RUTA_MESAS);
    const suelto = seccion(page, copy.panel.mesas.sinMesaTitulo)
      .locator("li")
      .filter({ hasText: nombreSuelto });
    // Va solo: su fila sienta a la persona, sin rodeo por el grupo.
    await suelto.locator('select[name="mesa_id"]').selectOption(mesaId);
    await enviar(
      page,
      suelto.getByRole("button", { name: copy.panel.mesas.sentar, exact: true }),
    );
    await esperarEstado(page, "sentado");

    expect(await cuantosSentados(mesaId), "la pareja sigue apuntada y el suelto entra").toBe(3);
    // El desplegable de la bolsa ya la da por llena, sin ir a mirarla.
    await expect(page.locator(`option[value="${mesaId}"]`).first()).toHaveText(
      conValores(copy.panel.mesas.opcionMesa, { mesa: nombreMesa, sentados: 2, capacidad: 2 }),
    );

    // CASO DE ERROR · Sólo esa: con la mesa ya llena, el siguiente no cabe.
    const tarde = seccion(page, copy.panel.mesas.sinMesaTitulo)
      .locator("li")
      .filter({ hasText: nombreTarde });
    // Va solo: su fila sienta a la persona, sin rodeo por el grupo.
    await tarde.locator('select[name="mesa_id"]').selectOption(mesaId);
    await enviar(
      page,
      tarde.getByRole("button", { name: copy.panel.mesas.sentar, exact: true }),
    );
    await esperarEstado(page, "sin-sitio");

    expect(await cuantosSentados(mesaId), "con la mesa llena no entra nadie más").toBe(3);
    await expect(
      page.getByText(
        conValores(copy.panel.mesas.errorSinSitio, { mesa: nombreMesa, caben: 2, habria: 3 }),
      ),
    ).toBeVisible();
  });

  /**
   * COLOCAR NO AMONTONA, Y SE SIGUE MOVIENDO DESDE EL PLANO.
   *
   * Toda mesa colocada caía en el centro —que es la pista de baile— y la
   * segunda, encima de la primera. Y cada empujón volvía a la cabecera: para
   * mover una mesa diez pasos había que bajar diez veces hasta sus flechas.
   *
   * Ahora el plano es su propia pestaña: las mesas sin colocar se colocan desde
   * ahí, y tocar una mesa del plano la elige y saca sus flechas debajo.
   */
  test("colocar deja cada mesa en un hueco, y se sigue moviendo desde el plano", async ({
    page,
  }) => {
    const sello = Date.now();
    const primera = `${MARCA} Sitio A ${sello}`;
    const segunda = `${MARCA} Sitio B ${sello}`;
    const idPrimera = await crearMesa(primera, 6);
    const idSegunda = await crearMesa(segunda, 6);

    await entrar(page);
    await page.goto(RUTA_MESAS);
    await irALaPestana(page, copy.panel.pestanas.plano, RUTA_MESAS_PLANO);

    const plano = seccion(page, copy.panel.mesas.planoTitulo);
    const colocar = (nombre: string) =>
      plano.getByRole("button", {
        name: conValores(copy.panel.mesas.colocarDe, { mesa: nombre }),
        exact: true,
      });

    await enviar(page, colocar(primera));
    await esperarEstado(page, "colocada");
    await volvioA(page, ANCLA_PLANO);
    const colocada = await posicionDe(idPrimera);

    // Las flechas de esa mesa, bajo el plano y con su nombre.
    await expect(
      plano.getByText(conValores(copy.panel.mesas.seguirMoviendo, { mesa: primera })),
    ).toBeVisible();
    await enviar(
      page,
      plano.getByRole("button", {
        name: conValores(copy.panel.mesas.empujarDerecha, { mesa: primera }),
      }),
    );
    await esperarEstado(page, "movida");
    await volvioA(page, ANCLA_PLANO);
    const movida = await posicionDe(idPrimera);
    expect(movida).toEqual({ x: colocada.x + PASO_PLANO_MESAS, y: colocada.y });
    // Y siguen ahí para el empujón siguiente.
    await expect(
      seccion(page, copy.panel.mesas.planoTitulo).getByText(
        conValores(copy.panel.mesas.seguirMoviendo, { mesa: primera }),
      ),
    ).toBeVisible();

    // CASO DE ERROR · La segunda va a otro hueco: no encima de la primera.
    await enviar(page, colocar(segunda));
    await esperarEstado(page, "colocada");
    const otra = await posicionDe(idSegunda);
    const separadas =
      Math.abs(otra.x - movida.x) >= SEPARACION_COLOCAR_MESA ||
      Math.abs(otra.y - movida.y) >= SEPARACION_COLOCAR_MESA;
    expect(separadas, "dos mesas colocadas seguidas no se pisan").toBe(true);

    /*
      TOCAR UNA MESA DEL PLANO LA ELIGE. Con un `dispatchEvent` y no con un
      clic de ratón: los tests de este fichero colocan mesas en paralelo, y una
      que cae encima taparía el punto que se pulsa sin que eso sea lo probado.
    */
    const enElPlano = seccion(page, copy.panel.mesas.planoTitulo).getByRole("link", {
      name: primera,
    });
    await enElPlano.dispatchEvent("click");
    await expect(page).toHaveURL(new RegExp(`mesa=${idPrimera}`));
    await expect(
      seccion(page, copy.panel.mesas.planoTitulo).getByRole("link", { name: primera }),
    ).toHaveAttribute("aria-current", "true");
    await expect(
      page.getByText(conValores(copy.panel.mesas.moverMesa, { mesa: primera }), {
        exact: true,
      }),
    ).toBeVisible();
  });

  /**
   * SENTAR AL GRUPO ENTERO MUEVE A TODO EL GRUPO, y se dice antes. La fila
   * contaba «1 persona» y movía a dos: quien ya estaba en otra mesa se cambiaba
   * sin que nada lo nombrara.
   *
   * CASO DE ERROR · la mesa elegida se borra desde el otro móvil antes de
   * pulsar. Antes contestaba «elegid una mesa» a quien sí la había elegido;
   * ahora dice que ya no existe, en la bolsa de la que salió, y no mueve a
   * nadie.
   */
  test("sentar a un grupo nombra a quién más mueve, y en una mesa borrada no sienta a nadie", async ({
    page,
  }) => {
    const sello = Date.now();
    const nombreOrigen = `${MARCA} Origen ${sello}`;
    const nombreDestino = `${MARCA} Destino ${sello}`;
    const nombreGrupo = `${MARCA} Repartidos ${sello}`;

    const origenId = await crearMesa(nombreOrigen, 8);
    const destinoId = await crearMesa(nombreDestino, 8);
    const grupoId = await crearGrupo(nombreGrupo, 2, true);

    // Uno de los dos ya tiene mesa; el otro, no.
    const yaSentado = await conBase(async (sql) => {
      const [persona] = await sql<{ id: string; nombre_completo: string }[]>`
        select id, nombre_completo from public.invitados
         where grupo_id = ${grupoId}
         order by nombre limit 1
      `;
      await sql`update public.invitados set mesa_id = ${origenId} where id = ${persona.id}`;
      return persona;
    });

    await entrar(page);
    await page.goto(RUTA_MESAS);

    const suyo = seccion(page, copy.panel.mesas.sinMesaTitulo)
      .locator("li")
      .filter({ hasText: nombreGrupo });
    await expect(suyo).toContainText(
      conValores(copy.panel.mesas.tambienSeMueven, {
        quienes: conValores(copy.panel.mesas.seMueveDe, {
          quien: yaSentado.nombre_completo,
          mesa: nombreOrigen,
        }),
      }),
    );

    await suyo
      .getByLabel(conValores(copy.panel.mesas.campoMesaGrupo, { grupo: nombreGrupo }), {
        exact: true,
      })
      .selectOption(destinoId);
    await conBase((sql) => sql`delete from public.mesas where id = ${destinoId}`);
    await enviar(
      page,
      suyo.getByRole("button", { name: copy.panel.mesas.sentarGrupo, exact: true }),
    );
    await esperarEstado(page, "no-existe");
    await volvioA(page, ANCLA_SIN_MESA);

    await expect(
      seccion(page, copy.panel.mesas.sinMesaTitulo).getByText(copy.panel.mesas.errorNoExiste),
    ).toBeVisible();
    const sitios = await conBase(
      (sql) => sql<{ id: string; mesa_id: string | null }[]>`
        select id, mesa_id from public.invitados where grupo_id = ${grupoId}
      `,
    );
    for (const sitio of sitios) {
      expect(sitio.mesa_id, "nadie se mueve hacia una mesa que no existe").toBe(
        sitio.id === yaSentado.id ? origenId : null,
      );
    }
  });

  /**
   * BAJAR LA CAPACIDAD POR DEBAJO DE LOS SENTADOS SE GUARDA, PERO SE DICE.
   * Salía «Mesa guardada» en verde y el «3 de 2» sólo se veía en su bloque.
   */
  test("bajar la capacidad por debajo de los sentados se guarda, y avisa con cifras", async ({
    page,
  }) => {
    const sello = Date.now();
    const nombreMesa = `${MARCA} Encoge ${sello}`;
    const mesaId = await crearMesa(nombreMesa, 4);
    const grupoId = await crearGrupo(`${MARCA} Encogidos ${sello}`, 3, true);
    await conBase(
      (sql) => sql`update public.invitados set mesa_id = ${mesaId} where grupo_id = ${grupoId}`,
    );

    await entrar(page);
    await page.goto(RUTA_MESAS_REPARTO);

    const datos = seccion(page, nombreMesa).locator("details");
    await datos.locator("summary").click();
    await datos.getByLabel(copy.panel.mesas.campoCapacidad, { exact: true }).fill("2");
    await enviar(page, datos.getByRole("button", { name: copy.panel.mesas.guardar }));
    await esperarEstado(page, "editada-pasada");
    await volvioA(page, anclaDeMesa(mesaId));

    const [guardada] = await conBase(
      (sql) => sql<{ capacidad: number }[]>`
        select capacidad from public.mesas where id = ${mesaId}
      `,
    );
    expect(guardada.capacidad, "se guarda: la decisión es suya").toBe(2);
    await expect(seccion(page, nombreMesa)).toContainText(
      conValores(copy.panel.mesas.avisoEditadaPasada, {
        mesa: nombreMesa,
        caben: 2,
        habria: 3,
      }),
    );
  });

  /**
   * LA PRESIDENCIA ES UNA SOLA. Nada impedía una segunda mesa imperial, y el
   * plano y el reparto pintaban dos «Presidencia». El error vuelve al alta, al
   * final de la pantalla, que es donde se pulsó.
   */
  test("no se crea una segunda mesa presidencial, y el error sale junto al alta", async ({
    page,
  }) => {
    const nombre = `${MARCA} Segunda presidencia ${Date.now()}`;

    // La semilla trae una; si una base no la tiene, se pone para la prueba.
    await conBase(async (sql) => {
      const [hay] = await sql<{ id: string }[]>`
        select id from public.mesas where forma = ${FORMA_PRESIDENCIA} limit 1
      `;
      if (hay) return;
      const [puesta] = await sql<{ id: string }[]>`
        insert into public.mesas (nombre, capacidad, forma)
        values (${`${MARCA} Presidencia ${Date.now()}`}, 8, ${FORMA_PRESIDENCIA})
        returning id
      `;
      mesasCreadas.push(puesta.id);
    });

    await entrar(page);
    await page.goto(RUTA_MESAS_REPARTO);

    const alta = seccion(page, copy.panel.mesas.nuevaTitulo);
    await alta.getByLabel(copy.panel.mesas.campoNombre, { exact: true }).fill(nombre);
    await alta.getByLabel(copy.panel.mesas.campoCapacidad, { exact: true }).fill("8");
    await alta
      .getByLabel(copy.panel.mesas.campoForma, { exact: true })
      .selectOption(FORMA_PRESIDENCIA);
    await enviar(page, alta.getByRole("button", { name: copy.panel.mesas.crear }));
    await esperarEstado(page, "presidencia-repetida");
    await volvioA(page, ANCLA_NUEVA);

    const [creada] = await conBase(
      (sql) => sql<{ id: string }[]>`select id from public.mesas where nombre = ${nombre}`,
    );
    if (creada) mesasCreadas.push(creada.id);
    expect(creada, "la segunda presidencia no llega a la base").toBeUndefined();

    // El aviso nombra la que ya existe, y es de verdad la presidencial.
    const laOtra = new URL(ultimoDestino(page), "http://localhost").searchParams.get("mesa");
    const [otra] = await conBase(
      (sql) => sql<{ nombre: string; forma: string }[]>`
        select nombre, forma from public.mesas where id = ${laOtra!}
      `,
    );
    expect(otra.forma).toBe(FORMA_PRESIDENCIA);
    await expect(seccion(page, copy.panel.mesas.nuevaTitulo)).toContainText(
      conValores(copy.panel.mesas.errorPresidenciaRepetida, { mesa: otra.nombre }),
    );
  });

  /**
   * QUIEN DIJO QUE NO VIENE NO OCUPA SILLA, TAMBIÉN AL CAMBIARLE DE MESA. Se le
   * contaba y una mesa llena lo rechazaba; y si cabía, se contestaba «todavía
   * no ha confirmado», cuando sí contestó: que no.
   */
  test("cambiar de mesa a quien no viene no ocupa silla, y lo dice", async ({ page }) => {
    const sello = Date.now();
    const nombreLlena = `${MARCA} Completa ${sello}`;
    const nombreVieja = `${MARCA} Vieja ${sello}`;

    const llenaId = await crearMesa(nombreLlena, 2);
    const viejaId = await crearMesa(nombreVieja, 4);
    const llenos = await crearGrupo(`${MARCA} Ocupan ${sello}`, 2, true);
    const conNo = await crearGrupo(`${MARCA} Rechaza ${sello}`, 1, true);

    const quien = await conBase(async (sql) => {
      await sql`update public.invitados set mesa_id = ${llenaId} where grupo_id = ${llenos}`;
      await sql`update public.invitados set mesa_id = ${viejaId} where grupo_id = ${conNo}`;
      const [persona] = await sql<{ id: string; nombre_completo: string }[]>`
        select id, nombre_completo from public.invitados where grupo_id = ${conNo}
      `;
      await sql`
        insert into public.confirmaciones
          (invitado_id, estado, origen, necesita_autobus)
        values (${persona.id}, 'rechazado', 'publico', null)
      `;
      return persona;
    });

    await entrar(page);
    await page.goto(RUTA_MESAS_REPARTO);

    const fila = seccion(page, nombreVieja)
      .locator("li")
      .filter({ hasText: quien.nombre_completo });
    await fila
      .getByLabel(conValores(copy.panel.mesas.campoMesaDe, { quien: quien.nombre_completo }), {
        exact: true,
      })
      .selectOption(llenaId);
    await enviar(page, fila.getByRole("button", { name: copy.panel.mesas.mover, exact: true }));
    await esperarEstado(page, "sentado-no-viene");
    await volvioA(page, anclaDeMesa(viejaId));

    const [movido] = await conBase(
      (sql) => sql<{ mesa_id: string | null }[]>`
        select mesa_id from public.invitados where id = ${quien.id}
      `,
    );
    expect(movido.mesa_id, "se cambia aunque la mesa esté llena").toBe(llenaId);
    await expect(page.getByText(copy.panel.mesas.avisoSentadoNoViene)).toBeVisible();
    await expect(seccion(page, nombreLlena)).toContainText(
      conValores(copy.panel.mesas.ocupacion, { sentados: 2, capacidad: 2 }),
    );
  });
});
