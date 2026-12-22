import postgres from "postgres";

import { expect, test, type Page } from "./utiles/origen-propio";

import copy from "../../content/copy.es.json";
import {
  RUTA_ACCESO,
  RUTA_INVITACION,
  RUTA_MANDAR,
  RUTA_MANDAR_ENVIAR,
  RUTA_PANEL,
  URL_WHATSAPP,
} from "../../src/config/constants";

/**
 * LA COLA DE ENVÍO
 *
 * Mandar una invitación emite un enlace nuevo, y emitir uno anula el anterior:
 * lo que hay que probar no es sólo que se abre WhatsApp, sino que el enlace que
 * sale es el que vale, que un segundo toque no lo rompe y que a quien ya
 * contestó no se le ofrece mandarle otro.
 */

const CORREO_CON_ACCESO = process.env.CORREO_CON_ACCESO;
const CONTRASENA = process.env.CONTRASENA_PRUEBAS;
const cadena = process.env.DATABASE_URL;

// «0» delante: la cola va por nombre y otros tests dejan sus grupos sin mandar.
const MARCA = "(DES) 0 E2E Mandar";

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

async function crearGrupo(
  sufijo: string,
  personas = 1,
): Promise<{ id: string; nombre: string }> {
  const nombre = `${MARCA} ${sufijo}`;
  return conBase(async (sql) => {
    const [grupo] = await sql<{ id: string }[]>`
      insert into public.grupos_invitacion (nombre, huella_token)
      values (${nombre}, public.huella_token(${`tok-mandar-${sufijo}-${Date.now()}`}))
      returning id
    `;
    for (let i = 1; i <= personas; i += 1) {
      await sql`
        insert into public.invitados (grupo_id, nombre, apellidos)
        values (${grupo.id}, ${`Persona ${i} ${sufijo}`}, '(DES)')
      `;
    }
    return { id: grupo.id, nombre };
  });
}

const enviadaEn = (id: string) =>
  conBase(async (sql) => {
    const [fila] = await sql<{ cuando: Date | null }[]>`
      select invitacion_enviada_en as cuando from public.grupos_invitacion where id = ${id}
    `;
    return fila.cuando;
  });

/** ¿De quién es el enlace que ha salido en el mensaje? */
const grupoDelEnlace = (mensaje: string) =>
  conBase(async (sql) => {
    const token = mensaje.match(new RegExp(`${RUTA_INVITACION}/([\\w-]+)`))?.[1] ?? "";
    const [fila] = await sql<{ id: string }[]>`
      select id from public.grupos_invitacion where huella_token = public.huella_token(${token})
    `;
    return fila?.id;
  });

/** WhatsApp no se visita: se contesta aquí con una página en blanco. */
async function sinSalirAWhatsApp(pagina: Page) {
  await pagina
    .context()
    .route(`${URL_WHATSAPP}**`, (ruta) =>
      ruta.fulfill({ contentType: "text/html", body: "<title>WhatsApp</title>" }),
    );
}

test.describe.configure({ mode: "serial" });

test.describe("La cola para mandar invitaciones", () => {
  test.skip(
    !CORREO_CON_ACCESO || !CONTRASENA || !cadena,
    "Necesita el Supabase local: solo corre en el trabajo de CI que lo levanta.",
  );

  const limpiar = () =>
    conBase(
      (sql) => sql`delete from public.grupos_invitacion where nombre like ${`${MARCA}%`}`,
    );
  test.beforeEach(async ({ page }) => {
    await limpiar();
    await sinSalirAWhatsApp(page);
    await entrar(page);
  });
  test.afterAll(async () => {
    if (cadena) await limpiar();
  });

  test("un toque abre WhatsApp con su enlace, la anota y enseña la siguiente", async ({
    page,
    context,
  }) => {
    const una = await crearGrupo("A", 2);
    const otra = await crearGrupo("B");
    await page.goto(`${RUTA_MANDAR}?desde=${una.id}`);

    await expect(page.getByRole("heading", { level: 2, name: una.nombre })).toBeVisible();
    await expect(page.locator("main")).toContainText("Persona 1 A (DES)");

    // El texto se retoca una vez…
    const texto = "Venid, que os esperamos. Aquí está todo:";
    await page.getByLabel(copy.panel.mandar.mensaje).fill(texto);
    const [whatsapp] = await Promise.all([
      context.waitForEvent("page"),
      page.getByRole("button", { name: copy.panel.mandar.enviar }).click(),
    ]);
    await whatsapp.waitForURL(`${URL_WHATSAPP}**`);
    const mensaje = new URL(whatsapp.url()).searchParams.get("text") ?? "";

    expect(mensaje.startsWith(texto)).toBe(true);
    expect(await grupoDelEnlace(mensaje)).toBe(una.id);
    expect(await enviadaEn(una.id)).not.toBeNull();

    // Al volver, la siguiente ya está puesta…
    await whatsapp.close();
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByRole("heading", { level: 2, name: otra.nombre })).toBeVisible();
    await expect(page.getByRole("status")).toContainText(una.nombre);
    // … con el texto que se dejó.
    await expect(page.getByLabel(copy.panel.mandar.mensaje)).toHaveValue(texto);
  });

  test("«no la he mandado» la devuelve a la cola", async ({ page }) => {
    const { id, nombre } = await crearGrupo("C");
    await conBase(
      (sql) =>
        sql`update public.grupos_invitacion set invitacion_enviada_en = now() where id = ${id}`,
    );
    await page.goto(`${RUTA_MANDAR}?mandada=${id}`);
    await page.getByRole("button", { name: copy.panel.mandar.deshacer }).click();

    await expect(page.getByRole("status")).toContainText(
      copy.panel.mandar.devuelta.replace("{grupo}", nombre),
    );
    expect(await enviadaEn(id)).toBeNull();
  });

  test("«dejarla para luego» pasa a la siguiente sin tocar nada", async ({ page }) => {
    const una = await crearGrupo("D");
    const otra = await crearGrupo("E");
    await page.goto(`${RUTA_MANDAR}?desde=${una.id}`);
    await page.getByRole("link", { name: copy.panel.mandar.saltar }).click();

    await expect(page.getByRole("heading", { level: 2, name: otra.nombre })).toBeVisible();
    expect(await enviadaEn(una.id)).toBeNull();
  });

  /** CASO DE ERROR · El segundo toque no puede anular el enlace que ya se fue. */
  test("dos envíos seguidos de la misma sólo emiten un enlace", async ({ page }) => {
    const { id } = await crearGrupo("F");
    const enviar = () =>
      page.request.post(RUTA_MANDAR_ENVIAR, {
        form: { grupo_id: id, mensaje: "Hola" },
        headers: { accept: "application/json", origin: new URL(page.url()).origin },
      });
    const destinos = await Promise.all(
      [await Promise.all([enviar(), enviar()])]
        .flat()
        .map(async (respuesta) => ((await respuesta.json()) as { destino: string }).destino),
    );

    const conEnlace = destinos.filter((destino) => destino.startsWith(URL_WHATSAPP));
    expect(conEnlace).toHaveLength(1);
    expect(destinos.some((destino) => destino.includes("estado=ya-mandada"))).toBe(true);
    const mensaje = new URL(conEnlace[0]).searchParams.get("text") ?? "";
    expect(await grupoDelEnlace(mensaje)).toBe(id);
  });

  /** CASO DE ERROR · Quien ya contestó tiene su enlace: mandarle otro se lo rompe. */
  test("quien ya ha contestado, o no tiene a nadie dentro, no entra en la cola", async ({
    page,
  }) => {
    const contestada = await crearGrupo("G");
    const vacia = await crearGrupo("H", 0);
    await conBase(
      (sql) => sql`
        insert into public.confirmaciones (invitado_id, estado, origen, necesita_autobus)
        select id, 'confirmado', 'publico', false from public.invitados
         where grupo_id = ${contestada.id}
      `,
    );
    for (const { id, nombre } of [contestada, vacia]) {
      await page.goto(`${RUTA_MANDAR}?desde=${id}`);
      await expect(page.getByRole("heading", { level: 2, name: nombre })).toHaveCount(0);
    }
  });

  /** CASO DE ERROR · Otra web no puede anular enlaces con la sesión de los novios. */
  test("un envío que no sale de nuestra página se rechaza y no toca nada", async ({ page }) => {
    const { id } = await crearGrupo("I");
    const respuesta = await page.request.post(RUTA_MANDAR_ENVIAR, {
      form: { grupo_id: id, mensaje: "Hola" },
      headers: { origin: "https://otra.example" },
    });
    expect(respuesta.status()).toBe(403);
    expect(await enviadaEn(id)).toBeNull();
  });

  /**
   * EL FORMULARIO A PELO TAMBIÉN VALE. Si el JavaScript no llega a arrancar, el
   * envío es un `POST` corriente: la ruta contesta con una redirección en vez de
   * con JSON, y el enlace que lleva es igual de bueno.
   */
  test("un envío sin JavaScript contesta con la redirección a WhatsApp", async ({ page }) => {
    const { id } = await crearGrupo("J");
    const respuesta = await page.request.post(RUTA_MANDAR_ENVIAR, {
      form: { grupo_id: id, mensaje: "Hola" },
      headers: { accept: "text/html", origin: new URL(page.url()).origin },
      maxRedirects: 0,
    });
    expect(respuesta.status()).toBe(303);
    const destino = respuesta.headers().location;
    expect(destino.startsWith(URL_WHATSAPP)).toBe(true);
    expect(await grupoDelEnlace(new URL(destino).searchParams.get("text") ?? "")).toBe(id);
  });
});
