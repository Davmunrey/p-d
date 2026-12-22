/**
 * CONSTANTES CON NOMBRE
 *
 * Ningún número mágico suelto por el código. Si un valor necesita explicación,
 * su nombre es la explicación.
 *
 * Ojo: aquí NO van datos de la boda (fecha, lugar, nombres). Eso vive en la
 * tabla `configuracion_boda` y se lee en runtime.
 */

/**
 * `id` del elemento al que salta el enlace de «ir al contenido». Vive aquí
 * porque lo escriben dos sitios —el enlace y el `<main>`— y si dejan de
 * coincidir, el salto deja de funcionar sin que nada avise.
 */
export const ID_CONTENIDO = "contenido";

/** Peso máximo por imagen subida al gestor de fotos. */
export const PESO_MAXIMO_IMAGEN_MB = 10;

/**
 * Peso máximo por vídeo, y es el tope del bucket entero.
 *
 * CINCUENTA Y NO MÁS, aunque un vídeo pueda pesar mucho más: el fondo de la
 * portada se descarga desde datos móviles, muchas veces en el pueblo de la boda.
 * Un fichero que no cabe aquí no es un vídeo mal subido, es un vídeo que hay que
 * comprimir antes.
 *
 * Storage sólo admite UN límite por bucket, así que éste —el mayor de los dos—
 * es el que lleva la migración, y el de las imágenes lo impone la aplicación.
 */
export const PESO_MAXIMO_VIDEO_MB = 50;

/**
 * Lo que se espera a que Storage acepte un fichero antes de darlo por perdido.
 *
 * `upload()` no trae plazo propio —por dentro es un `fetch`, y un `fetch` sin
 * `signal` espera indefinidamente—, así que sin esto una subida que no contesta
 * deja la acción de servidor colgada: ni redirige, ni registra nada, ni suelta
 * la función. Treinta segundos son de sobra para los cincuenta megas de tope
 * por una línea decente, y poco para que a nadie se le haga eterno.
 */
export const PLAZO_SUBIDA_MS = 30_000;

/**
 * Lo que se espera a que el NAVEGADOR termine de subir un fichero a Storage.
 *
 * Es otro plazo porque es otro viaje: las fotos y los vídeos de la web ya no
 * pasan por el servidor —Vercel corta cualquier petición de más de 4,5 MB—,
 * sino del móvil a Storage directamente. Y ese viaje lo hace una línea de
 * datos, a veces en el pueblo de la boda: cincuenta megas a un megabit son
 * siete minutos. Diez dejan margen sin dejar una subida muerta para siempre.
 */
export const PLAZO_SUBIDA_NAVEGADOR_MS = 10 * 60_000;

/**
 * Cuánto pueden guardar los navegadores un fichero de medios, en segundos. Es
 * el valor por defecto de Storage, el mismo que llevan las subidas que hace el
 * servidor; la subida desde el navegador tiene que mandarlo explícito.
 */
export const CACHE_MEDIOS_SEGUNDOS = 3600;

/**
 * Lo que se deja subir. El mismo array que la migración pone en el bucket, y
 * un test unitario comprueba que no se separan.
 *
 * SON DOS SITIOS A PROPÓSITO, no por descuido: el navegador tiene que poder
 * decir «eso no» antes de subir cincuenta megas por una línea móvil, y el bucket
 * tiene que volver a decirlo por su cuenta. Una comprobación que sólo vive en el
 * cliente no es una comprobación.
 */
export const TIPOS_MEDIO_ADMITIDOS = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "video/mp4",
] as const;

/**
 * EL RETRATO DE ESTRELLAS sólo admite formatos con transparencia: lo que se
 * sube es una foto recortada, y lo que se traza es el borde de lo que no es
 * transparente. Un JPG no tiene canal alfa y no habría nada que trazar.
 */
export const TIPOS_RETRATO = ["image/png", "image/webp"] as const;

/**
 * DE LA FOTO RECORTADA A SU CONTORNO HECHO ESTRELLAS (`src/lib/retrato/`).
 *
 *  - `umbralAlfa`: desde qué opacidad (0–255) un píxel es figura y no fondo.
 *  - `ladoDeAnalisis`: el lado mayor, en píxeles, al que se reduce la foto
 *    para trazarla. El contorno no gana nada con más: las estrellas van
 *    separadas bastante más que un píxel.
 *  - `paso`: la separación entre estrellas a lo largo del contorno, en
 *    fracción del alto de la figura. Más junto y deja de leerse como estrellas.
 *  - `suavizado`: el radio, en píxeles de análisis, de la media que quita los
 *    dientes de sierra del borde.
 *  - `migaja`: los trozos sueltos más pequeños que esta fracción del mayor
 *    —una brizna de nieve que se coló en el recorte— no se dibujan.
 *  - `transparenteMinimo`: si menos de esta fracción de la foto es
 *    transparente, la foto no está recortada.
 *  - `maximoEstrellas`: el tope; si el contorno da para más, se separan más.
 *  - `vertice`: cuánto se puede alejar el contorno, en fracción del alto, de
 *    la línea quebrada que lo resume. Los vértices de esa línea —la cabeza,
 *    los hombros, las manos, los pies, la punta del rabo— son las estrellas
 *    principales, como las de una constelación, y brillan más.
 *  - `brilloBase` y `variacion`: el brillo de las demás, con un poco de
 *    diferencia entre unas y otras para que no parezca una línea de puntos.
 *  - `decimales`: con cuántos decimales se guarda cada coordenada.
 */
export const RETRATO_DE_ESTRELLAS = {
  umbralAlfa: 128,
  ladoDeAnalisis: 640,
  paso: 0.013,
  suavizado: 1,
  migaja: 0.02,
  transparenteMinimo: 0.05,
  maximoEstrellas: 900,
  vertice: 0.022,
  brilloBase: 0.45,
  variacion: 0.2,
  decimales: 4,
} as const;

/**
 * Bucket de Supabase Storage donde viven las fotos de la landing. La base
 * guarda sólo la ruta relativa —lo impone `es_ruta_almacenamiento_valida`—,
 * así que el bucket se nombra una vez, aquí.
 */
export const BUCKET_MEDIOS = "medios";

/**
 * LA FOTO DE LA VISTA PREVIA DE WHATSAPP. El renderizador de la imagen sólo
 * entiende PNG y JPEG; con otro formato, o si la foto no llega a tiempo, se
 * pinta la tarjeta de siempre. Un rastreador que espera demasiado se va sin
 * imagen, y eso es peor que la tarjeta sin foto.
 */
export const TIPOS_FOTO_OG = ["image/png", "image/jpeg"] as const;
export const ESPERA_FOTO_OG_MS = 4000;

/** Idioma de la aplicación. La boda es en España: solo castellano. */
export const IDIOMA = "es-ES";

/**
 * El mismo idioma como lo escribe Open Graph: `language_TERRITORY`, con guion
 * bajo. `og:locale` salía como `es-ES` —BCP 47, correcto para `<html lang>` y
 * para `Intl`— y Facebook lo descarta como no válido y trata la tarjeta como
 * `en_US`. Son dos formatos para la misma idea, y sólo éste va al Open Graph.
 */
export const IDIOMA_OG = IDIOMA.replace("-", "_");

/** Zona horaria de referencia para fechas y cuentas atrás. */
export const ZONA_HORARIA = "Europe/Madrid";

/** Nombre con el que se descarga el evento de la boda para el calendario. */
export const NOMBRE_FICHERO_CALENDARIO = "nuestra-boda.ics";

/**
 * Cuánto dura el evento que se apunta en el calendario, contando desde el
 * último hito con hora conocida. La base guarda cuándo *empieza* la ceremonia
 * y cuándo *empieza* el banquete, pero no cuándo acaba la fiesta — y nadie lo
 * sabe de antemano. Marcar un rato largo es mejor que dejar un evento que
 * parece terminar cuando en realidad empieza lo bueno.
 */
export const HORAS_DURACION_EVENTO = 6;

/** El Save the Date. En su subdominio, se sirve en la raíz (`lib/subdominio.ts`). */
export const RUTA_RESERVA_LA_FECHA = "/reserva-la-fecha";

/** Descarga del evento para el calendario. La escriben la página y su test. */
export const RUTA_CALENDARIO = `${RUTA_RESERVA_LA_FECHA}/evento.ics`;

/**
 * Las estrellas del retrato, en JSON. Las pide la pantalla de error, que se
 * pinta en el navegador y no puede preguntar a la base; las demás pantallas
 * las leen en el servidor.
 */
export const RUTA_RETRATO_DE_ESTRELLAS = "/retrato-de-estrellas.json";

/** Cuánto puede guardarse esa respuesta, en segundos: el retrato cambia poco. */
export const SEGUNDOS_CACHE_RETRATO = 300;

/**
 * LOS TIEMPOS DEL SOBRE, en milisegundos desde que se toca el sello: cuándo
 * asoma la foto, cuándo asoma la tarjeta y cuándo el sobre se va y los dos
 * naipes se colocan con el pie debajo. Son los de la entrega. Un test
 * comprueba que van en orden y que todo está a la vista antes de dos
 * segundos: más es hacer esperar a quien ya ha tocado.
 */
export const FASES_APERTURA_SOBRE_MS = { foto: 720, tarjeta: 1180, fuera: 1900 } as const;

/**
 * El parámetro con el que el sobre llega abierto desde el servidor.
 *
 * Es lo que manda el sello cuando no hay JavaScript —o todavía no ha
 * llegado—: el sello es el botón de un formulario GET, y la página se vuelve a
 * pintar con la tarjeta a la vista. Con JavaScript el envío se intercepta y el
 * sobre se abre sin recargar; sin él, se abre igual.
 */
export const PARAMETRO_SOBRE_ABIERTO = "abierto";

/**
 * LA BARAJA DE CROMOS DEL SAVE THE DATE, en el móvil: la ilustración y la
 * tarjeta, una encima de otra, que se pasan deslizando o tocando. Esto es lo
 * que decide el gesto —cuándo un arrastre es un pase y cuándo se arrepiente—;
 * cómo se ven los cromos y cuánto tardan son tokens de `sobre.css`.
 */
export const BARAJA_CROMOS = {
  /** Fracción del ancho del cromo que hay que arrastrar para pasarlo. */
  umbralArrastre: 0.25,
  /** Velocidad (px/ms) a la que un golpe de dedo basta, aunque sea corto. */
  umbralVelocidad: 0.11,
  /** Lo que se puede mover el dedo y que siga contando como un toque (px). */
  toleranciaToque: 6,
  /** Grados que gira el cromo por cada píxel que se arrastra. */
  giroPorPixel: 0.07,
  /** Lo que sigue el cromo al dedo en vertical: poco, para que no baile. */
  arrastreVertical: 0.2,
  /** Lo que se levanta (escala) el cromo al cogerlo. */
  escalaAlCoger: 1.03,
  /** Fracción del ancho que hay que arrastrar para que el brillo cruce entero. */
  recorridoBrillo: 0.6,
  /** El toque en la mano al pasar de cromo, donde el móvil vibra (ms). */
  vibracionMs: 8,
} as const;

/** El sistema de marca vivo. El pie de la landing enlaza a él, como la entrega. */
export const RUTA_COCINA = "/cocina";

/**
 * Los avisos al pie del programa («Etiqueta elegante · ceremonia al aire
 * libre»). Son etiquetas, no párrafos: pocas y cortas, o dejan de leerse como
 * avisos. La base impone lo mismo con un `check`.
 */
export const TOPE_AVISOS_PROGRAMA = 6;
export const LONGITUD_MAXIMA_AVISO_PROGRAMA = 120;

/**
 * LAS TESELAS DEL MAPA DEL FINAL, las de OpenStreetMap. El mapa no es un
 * `<iframe>`: es el fondo del final de la página, y un mapa embebido se queda
 * con el dedo —en un móvil, al bajar por encima, movía el mapa y no la
 * página—. Son imágenes de 256 px colocadas alrededor del sitio, como un plano
 * impreso; para moverse por él está «Abrir en el mapa». Con nombre y en un
 * solo sitio: desde aquí lo lee también la Content-Security-Policy, que sólo
 * deja cargar imágenes de este origen.
 */
export const URL_TESELAS_MAPA = "https://tile.openstreetmap.org";

/**
 * Adónde lleva el «© OpenStreetMap» que acompaña al mapa: su página de
 * derechos. Usar sus teselas obliga a decir de quién son, con enlace.
 */
export const URL_ATRIBUCION_MAPA = "https://www.openstreetmap.org/copyright";

/** El lado de una tesela, en píxeles: el que sirve OpenStreetMap. */
export const TAMANO_TESELA = 256;

/**
 * El zoom del mapa del final. A 15 se ven las calles del pueblo y los caminos
 * que llevan a la finca, que es lo que sitúa el sitio; a 13 la finca se pierde
 * en una mancha verde y a 17 no se ve por dónde se llega.
 */
export const ZOOM_MAPA_FINAL = 15;

/**
 * CUÁNTAS TESELAS SE PINTAN A CADA LADO DE LA DEL SITIO. En escritorio el sitio
 * va al 68 % del ancho —a su izquierda está la tarjeta—, así que por ese lado
 * hace falta más del doble de mapa. Con tres a cada lado, a 1440 px el plano se
 * cortaba en seco a sesenta píxeles del borde, y en un monitor grande dejaba
 * fuera un tercio de la pantalla. Éstas llegan de borde a borde hasta 2560 px.
 * Son perezosas: las que no se ven no se piden.
 */
export const TESELAS_ALREDEDOR = { izquierda: 7, derecha: 4, filas: 2 } as const;

/**
 * El enlace universal de Google Maps que abre «cómo llegar» fuera de la
 * página: la aplicación del móvil si está instalada, el navegador si no. Con
 * nombre y aquí, junto a las teselas, en vez de escrito dentro de la función
 * que lo compone.
 */
export const URL_MAPA_EXTERNO = "https://www.google.com/maps/search/";

/**
 * Adonde se manda una invitación o un recordatorio: `wa.me` sin número abre el
 * selector de contactos con el mensaje escrito. Va aquí y no repetido en cada
 * acción porque también lo necesita la CSP —sin él en `form-action`, el salto
 * se bloqueaba sin JavaScript después de anotar el envío—.
 */
export const URL_WHATSAPP = "https://wa.me/";

/**
 * Raíz del enlace personal de cada invitación: `${RUTA_INVITACION}/token`.
 * Abrirlo recuerda la invitación y lleva a la portada (lo hace el middleware).
 */
export const RUTA_INVITACION = "/invitacion";

/**
 * La forma de un token de invitación: base64 «url-safe» —letras, cifras, `-` y
 * `_`—. Los que emite la base miden 32; los de desarrollo y de los tests, algo
 * más. Lo que no encaja ni se anota ni se pregunta a la base: un enlace
 * destrozado al copiarlo no gasta un intento del cortafuegos.
 */
export const PATRON_TOKEN_INVITACION = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Donde se olvida la invitación recordada. La portada la pide como una imagen
 * cuando el enlace de la cookie ya no vale: así se olvida también sin
 * JavaScript, y la contesta el middleware, sin arrancar ninguna función.
 */
export const RUTA_OLVIDAR_INVITACION = "/invitacion-olvidada";

/**
 * Donde vivía el formulario del RSVP. Los enlaces que ya se repartieron con
 * esta forma siguen funcionando: `next.config.ts` los manda a `RUTA_INVITACION`.
 */
export const RUTA_RSVP_ANTIGUA = "/rsvp";

/**
 * Cuánto vive lo escrito en Ajustes cuando el servidor lo rechaza.
 *
 * Sólo tiene que aguantar la vuelta del error y el rato de corregir el campo
 * que falla. Más tiempo y volver a la pantalla al día siguiente con el mismo
 * aviso en la URL enseñaría lo que se escribió ayer en vez de lo que hay.
 */
export const MINUTOS_BORRADOR_AJUSTES = 30;

/**
 * Lo que mide un IBAN español, ni un carácter más ni uno menos. El módulo 97
 * caza casi todas las cifras de menos; ésta, todas las de una cuenta de aquí.
 */
export const LARGO_IBAN_ESPANOL = 24;

/**
 * Cuánto cabe en cada trozo de la cookie de un borrador: el de Ajustes y el
 * de la confirmación.
 *
 * Los navegadores tiran una cookie de más de 4096 bytes SIN DECIR NADA, y un
 * borrador realista —todos los datos de la boda, con textos largos y tildes—
 * pasa de ahí una vez codificado.
 * El borrador se reparte en varias cookies de este tamaño y se vuelve a unir
 * al leer. Tres mil deja margen para el nombre y los atributos.
 */
export const TROZO_COOKIE_BYTES = 3_000;

/**
 * Los menús que se pueden apuntar a un invitado: el enumerado `tipo_menu` de
 * la base. Lo que llegue con otro valor no se guarda —un `pizza` a mano acababa
 * en un 22P02 que se contaba como avería—.
 */
export const MENUS_INVITADO = [
  "estandar",
  "vegetariano",
  "vegano",
  "infantil",
  "sin_gluten",
  "otro",
] as const;
export type MenuInvitado = (typeof MENUS_INVITADO)[number];

/**
 * LA CONFIRMACIÓN, AL FINAL DE LA LANDING. Se toca la estrella y se despliega
 * el formulario del grupo, sin salir de la página. Funciona sin JavaScript:
 * cada paso es un `POST` a una acción de servidor que vuelve a la landing con
 * el paso en la URL y el desplegable abierto.
 *
 * La marca de «la respuesta acaba de llegar» (`?enviado=1`): la pone la acción
 * al guardar y la lee la landing para dar las gracias.
 */
export const MARCA_RSVP_ENVIADO = { parametro: "enviado", valor: "1" } as const;

/**
 * Cuánto vive el borrador de la confirmación a medio rellenar.
 *
 * Generoso a propósito. El caso que hay que aguantar no es el de alguien que
 * responde de un tirón, sino el de quien deja el móvil, pregunta a su hermana
 * si va a ir, y vuelve. Media hora se queda corta; un día entero convierte un
 * borrador en un estado que nadie recuerda haber dejado ahí.
 */
export const MINUTOS_BORRADOR_RSVP = 180;

/**
 * Los pasos de la confirmación, en orden: quién viene y, si viene alguien, el
 * menú, las alergias y el autobús de cada uno. La canción va por la playlist,
 * que tiene su propio sitio en la página.
 */
export const PASOS_RSVP = ["asistencia", "detalles"] as const;
export type PasoRsvp = (typeof PASOS_RSVP)[number];

/**
 * Los menús que se ofrecen: el enumerado `tipo_menu` de la base. Lo que llegue
 * con otro valor no se guarda en el borrador —un `menu-<id>=pizza` a mano
 * acababa en un 22P02 que se contaba como avería—.
 */
export const MENUS_RSVP = [
  "estandar",
  "vegetariano",
  "vegano",
  "infantil",
  "sin_gluten",
  "otro",
] as const;
export type MenuRsvp = (typeof MENUS_RSVP)[number];

/**
 * El menú que sólo se ofrece a quien está marcado como niño. La base lo
 * descarta en silencio para un adulto —deja `estandar`—, así que ofrecerlo
 * era prometer algo que no se iba a servir.
 */
export const MENU_SOLO_NINOS: MenuRsvp = "infantil";

/**
 * QUÉ AUTOBÚS NECESITA CADA UNO, en el orden del desplegable. Son los valores
 * del enumerado `trayecto_autobus`, y por lo mismo que los menús: un valor que
 * no esté aquí no llega al borrador ni a la base.
 *
 * Cuatro y no un sí/no porque las plazas que se contratan son de ida y de
 * vuelta, y no son las mismas: quien duerme en la finca no vuelve.
 */
export const TRAYECTOS_AUTOBUS = ["ninguno", "ida", "vuelta", "ida_y_vuelta"] as const;

export type TrayectoAutobus = (typeof TRAYECTOS_AUTOBUS)[number];

/**
 * Cuánto recuerda el navegador de qué invitación es.
 *
 * Se guarda al abrir el enlace de invitación y sirve para que la playlist de
 * la portada sepa quién escribe: apuntar una canción exige token, porque la
 * lista es de los invitados y no de internet entera.
 *
 * UN AÑO, Y NO UNA SESIÓN. La invitación se manda meses antes de la boda y la
 * canción se apunta cuando a uno le viene a la cabeza —en el coche, oyendo la
 * radio—, que no es el mismo día en que confirmó. Una cookie de sesión
 * obligaría a volver a WhatsApp a buscar el enlace justo en ese momento, y lo
 * que pasa entonces es que no se apunta la canción.
 */
export const DIAS_RECUERDO_INVITACION = 365;

/**
 * Lo más largo que puede ser una canción apuntada en la playlist.
 *
 * ES EL MISMO NÚMERO QUE LA RESTRICCIÓN DE LA TABLA, a propósito: el navegador
 * corta antes de mandar y la base vuelve a comprobarlo. Si aquí fuera mayor, el
 * campo dejaría escribir un texto que la base rechaza después, y el invitado se
 * llevaría un error por algo que la pantalla le había dejado hacer.
 */
export const LIMITE_TEXTO_CANCION = 160;

/**
 * Cuántas canciones enseña la playlist de la portada: las últimas apuntadas.
 * Es un tope de PANTALLA —la lista entera sigue en la base y en el panel—, y
 * tiene nombre para que subirlo sea cambiar un número y no buscar un `30`.
 */
export const LIMITE_CANCIONES_PORTADA = 30;

/** Rutas del panel privado. Se escriben en varios sitios: viven aquí. */
export const RUTA_ACCESO = "/acceso";
export const RUTA_CONFIRMAR_ACCESO = "/acceso/confirmar";
export const RUTA_PANEL = "/panel";
export const RUTA_RECUPERAR = "/acceso/recuperar";
export const RUTA_NUEVA_CONTRASENA = "/acceso/nueva-contrasena";
export const RUTA_CUENTA = "/panel/cuenta";
export const RUTA_AJUSTES = "/panel/ajustes";
/** El bloque de Ajustes donde se abre y se cierra la web. */
export const ANCLA_WEB_EN_AJUSTES = "la-web";
export const RUTA_INVITADOS = "/panel/invitados";

/** Las canciones que piden los invitados desde la portada. */
export const RUTA_PLAYLIST = "/panel/playlist";

/** La lista de canciones para el DJ, en texto: una por línea. */
export const RUTA_PLAYLIST_EXPORTAR = "/panel/playlist/exportar";

/**
 * Cuántas canciones puede pedir cada grupo. LO IMPONE LA BASE —`sugerir_cancion()`
 * contesta `CAN03` al llegar aquí— y este número sólo lo enseña el panel junto a
 * lo que lleva pedido cada grupo. Un test comprueba que los dos dicen lo mismo:
 * si alguien sube el tope en una migración, el panel no puede seguir diciendo
 * «10 de 10» a quien todavía puede pedir más.
 */
export const TOPE_CANCIONES_POR_GRUPO = 10;
export const RUTA_MEDIOS = "/panel/medios";
export const RUTA_PROVEEDORES = "/panel/proveedores";

/**
 * LOS LARGOS DE LOS CAMPOS DE CONTENIDO
 *
 * Las seis tablas de contenido no traen límite de longitud: sus `CHECK` sólo
 * exigen que el campo no esté vacío, porque la base no tiene por qué saber
 * cuánto cabe en una tarjeta. Quien lo sabe es el diseño, así que el tope vive
 * aquí y el descriptor de cada lista elige cuál le toca a cada campo.
 *
 * SON TRES Y NO UNO POR CAMPO, a propósito. Un número por campo serían
 * dieciocho cifras inventadas y sin criterio; tres tamaños —un dato suelto, una
 * línea, un párrafo— se corresponden con las tres formas que de verdad tiene un
 * campo en estas pantallas, y se pueden defender.
 */
export const LARGO_MAXIMO_DATO = 40;
export const LARGO_MAXIMO_LINEA = 120;
export const LARGO_MAXIMO_PARRAFO = 600;

/**
 * Y UN CUARTO PARA LAS DIRECCIONES, que no son una línea de texto. El enlace
 * de reserva de un hotel con su código de grupo pasa de 120 caracteres sin
 * esfuerzo, y el navegador NO avisa al pegar algo más largo que `maxlength`:
 * lo recorta en silencio. El servidor recibía la dirección cortada, que seguía
 * empezando por `https://` y se guardaba, y el invitado aterrizaba en una
 * página de error del hotel. Dos mil es lo que admite cualquier navegador.
 */
export const LARGO_MAXIMO_ENLACE = 2000;

/**
 * EL TECHO DE `orden`, que es un `smallint`.
 *
 * Una ficha nueva nace con el orden siguiente al último. Sumando sin techo, a
 * las 32 768 la base rechaza el alta con un desbordamiento — un error de
 * Postgres donde debería haber una frase. Nunca va a pasar con los hoteles de
 * una boda, y el día que un `orden` se descuadre por otro motivo conviene que
 * el límite tenga nombre en vez de ser una sorpresa.
 */
export const TOPE_ORDEN_CONTENIDO = 32767;

/**
 * EL CONTENIDO DE LA LANDING, desde el panel.
 *
 * Va al lado de Fotos y vídeos porque son las dos mitades de lo mismo: aquí se
 * escribe lo que dice la web, allí lo que se ve. Hasta BODA-128 esta mitad sólo
 * existía en el editor SQL de Supabase, y por eso en producción había secciones
 * encendidas y vacías — que la landing oculta, así que parecía que faltaba web
 * cuando lo que faltaba era por dónde llenarla.
 */
export const RUTA_CONTENIDO = "/panel/contenido";
export const RUTA_PRESUPUESTO = "/panel/presupuesto";

/**
 * Tope de acompañantes que se puede fijar por invitación desde el panel.
 *
 * No es una regla de la boda, es un pararrayos: el campo es un número que se
 * teclea, y un cero de más convertiría «pueden traer a dos» en «pueden traer a
 * veinte». El aforo de verdad lo impone `invitados_aforo_grupo` en la base.
 */
export const MAXIMO_ACOMPANANTES = 20;

/**
 * Dónde se anota la ruta que alguien pidió antes de que le mandaran a la
 * puerta. Lo escribe el middleware y lo lee el formulario de acceso.
 */
export const PARAMETRO_VOLVER = "volver";

/**
 * Longitud mínima de contraseña. El formulario la comprueba para avisar antes
 * de enviar, pero quien la impone de verdad es Supabase (`config.toml`): una
 * validación que solo vive en el navegador no es una validación.
 */
export const LONGITUD_MINIMA_CONTRASENA = 12;

/**
 * Longitud mínima de un nombre en el panel. Dos caracteres: hay nombres
 * cortos de verdad, y lo que se quiere evitar es el campo vacío o con un
 * espacio, no obligar a nadie a escribir más de lo que se llama.
 */
export const LONGITUD_MINIMA_NOMBRE = 2;

/**
 * Cuánto se queda el «Copiado» en un botón de copiar, en milisegundos.
 *
 * Suficiente para leerlo sin prisa y poco para que no se quede fijo: un aviso
 * permanente deja de significar nada en cuanto se pulsa una segunda vez y ya
 * ponía lo mismo.
 */
export const DURACION_AVISO_COPIADO = 2000;

/**
 * Cuántas filas se admiten en una importación de invitados.
 *
 * No es un límite técnico —la función de la base importa en una transacción y
 * aguantaría muchas más— sino un cortafuegos: doscientas es de largo la boda
 * más grande imaginable, así que un fichero con miles de filas no es la lista
 * de invitados, es el CSV equivocado. Mejor decirlo antes de dar de alta a
 * cinco mil desconocidos.
 */
export const MAXIMO_FILAS_IMPORTACION = 500;

/** La lista de quien no ha contestado. La escriben el panel y su test. */
export const RUTA_PENDIENTES = "/panel/invitados/pendientes";

/**
 * LA COLA DE ENVÍO: las invitaciones que faltan por mandar, de una en una.
 * `RUTA_MANDAR_ENVIAR` es la que emite el enlace y lleva a WhatsApp.
 */
export const RUTA_MANDAR = "/panel/invitados/mandar";
export const RUTA_MANDAR_ENVIAR = "/panel/invitados/mandar/enviar";

/**
 * El mensaje que acompaña al enlace se retoca una vez y vale para todas: se
 * recuerda en una cookie del panel, en este navegador. El tope es del campo y
 * de la cookie, que no puede pasar de cuatro mil bytes.
 */
export const COOKIE_MENSAJE_INVITACION = "mensaje-invitacion";
export const LIMITE_MENSAJE_INVITACION = 600;
export const DIAS_RECUERDO_MENSAJE = 180;

/** El alta de invitados desde una hoja de cálculo (BODA-53). */
export const RUTA_IMPORTAR = "/panel/invitados/importar";

/**
 * Los gastos, uno a uno, dentro del presupuesto.
 *
 * Cuelga del presupuesto y no es una sección propia del panel a propósito: un
 * gasto sin su categoría delante no se entiende, y la pregunta que trae aquí a
 * alguien nunca es «enséñame los gastos», es «¿en qué se me está yendo esto?».
 */
/**
 * A partir de qué parte de lo previsto se avisa de que una categoría se está
 * acercando a su tope.
 *
 * NOVENTA POR CIENTO, y el número importa. Más alto —un 98%— avisa cuando ya no
 * queda margen para hacer nada: los contratos de boda se firman con semanas de
 * antelación y enterarse al 98% es enterarse después. Más bajo —un 70%— avisa
 * de todo siempre, y un aviso que sale constantemente deja de leerse, que es
 * peor que no tenerlo.
 */
export const UMBRAL_AVISO_PRESUPUESTO = 0.9;

/**
 * El presupuesto de peso de la landing, comprobado en CI.
 *
 * La invitación se abre desde WhatsApp con datos móviles, muchas veces en el
 * pueblo donde es la boda. El número no es un deseo: lo vigila un test E2E
 * que suma lo que de verdad viaja al abrir la portada, y una dependencia o
 * una foto sin optimizar lo ponen en rojo antes de llegar a producción.
 */
export const PESO_MAXIMO_PAGINA_KB = 1024;

/**
 * El tope de saltos de maquetación (Cumulative Layout Shift) de la landing.
 * 0,1 es la frontera de «bueno» de las Core Web Vitals: por debajo, nada
 * pega brincos mientras cargan las fotos.
 */
export const CLS_MAXIMO = 0.1;

/**
 * Cuántas imágenes pueden cargarse con prioridad al entrar. La portada la
 * necesita; todo lo demás espera a que se llegue a su sección. Más que esto
 * es precargar lo que quizá nadie mire, pagándolo en datos móviles.
 */
export const IMAGENES_PRIORITARIAS_MAXIMO = 3;

export const RUTA_GASTOS = "/panel/presupuesto/gastos";

/**
 * El calendario de pagos.
 *
 * Cuelga del presupuesto igual que los gastos, y por el mismo motivo: un
 * vencimiento sin saber de qué gasto es no se puede decidir. Lo que se pregunta
 * aquí no es «cuánto cuesta» sino «qué hay que pagar y cuándo», que es la única
 * pregunta del módulo que no se contesta mirando importes.
 */
export const RUTA_PAGOS = "/panel/presupuesto/pagos";

/**
 * Las gráficas del presupuesto (BODA-63).
 *
 * Cuelgan del presupuesto porque no son un módulo: son la misma información de
 * `/panel/presupuesto` mirada de lejos. Nadie entra aquí a hacer nada, se entra
 * a ver si esto va bien o va mal.
 */
export const RUTA_GRAFICAS = "/panel/presupuesto/graficas";

/**
 * De dónde saca la landing el número de cuenta, y por qué no viene ya puesto:
 * un IBAN escrito en el HTML lo indexan los buscadores y lo recogen los
 * rastreadores sin que nadie haya abierto la página. Ver BODA-28.
 */
export const RUTA_CUENTA_REGALOS = "/regalos/cuenta";

/**
 * Los módulos que llegan con la entrega grande: tareas, mesas, documentos de
 * la boda y las pantallas del día. Las rutas viven aquí y no en literales por
 * la regla de siempre: un enlace escrito dos veces acaba escrito de dos
 * maneras.
 */
export const RUTA_TAREAS = "/panel/tareas";

export const RUTA_MESAS = "/panel/mesas";

/**
 * Las otras dos vistas de las mesas. La raíz es «Por sentar»: mientras quede
 * alguien sin sitio, el reparto no está hecho, y es lo primero que se ve.
 */
export const RUTA_MESAS_PLANO = "/panel/mesas/plano";
export const RUTA_MESAS_REPARTO = "/panel/mesas/reparto";

/**
 * Los papeles de la boda civil.
 *
 * Es un módulo del panel y no una pestaña del presupuesto ni una lista de
 * tareas: lo que se pregunta aquí —«¿sigue valiendo el empadronamiento el día
 * de la boda?»— no se contesta con una casilla de hecho/sin hacer, porque un
 * documento conseguido puede dejar de servir sin que nadie lo toque. Ver
 * BODA-105.
 */
export const RUTA_DOCUMENTOS = "/panel/documentos";

/**
 * Las pantallas del día de la boda. Todo lo que se mira desde el móvil, de
 * pie y con prisa, cuelga de aquí: el guion, la agenda de contactos, el
 * buscador de invitados, el recuento del catering y el plan B en papel.
 */
export const RUTA_DIA = "/panel/dia";

export const RUTA_AGENDA_DIA = "/panel/dia/agenda";

export const RUTA_BUSCAR_DIA = "/panel/dia/buscar";

export const RUTA_RECUENTO = "/panel/dia/recuento";

export const RUTA_EXPORTAR_DIA = "/panel/dia/exportar";

/**
 * Donde se escribe el guion, sentado y antes de la boda. Va aparte de
 * `RUTA_DIA` porque esa pantalla se usa de pie, y un formulario de cinco campos
 * por cada punto es justo lo que no tiene que estorbar al marcar.
 */
export const RUTA_GUION_DIA = "/panel/dia/guion";

/**
 * La comparativa de presupuestos dentro de una categoría. Cuelga de
 * proveedores porque compara proveedores; la categoría llega por query.
 */
export const RUTA_COMPARADOR = "/panel/proveedores/comparar";

/**
 * El IVA general, para poner los presupuestos en la misma base antes de
 * compararlos. Es configuración de la aplicación y no un dato por proveedor:
 * lo que se guarda de cada uno es su cifra y si la dio con o sin IVA.
 */
export const PORCENTAJE_IVA = 21;

/**
 * El bucket PRIVADO de contratos y facturas. El nombre está duplicado a
 * conciencia en `20260811140800_bucket_documentos.sql`; un test unitario
 * comprueba que no discrepan, igual que con el de medios.
 */
export const BUCKET_DOCUMENTOS = "documentos";

/**
 * Tope de peso de un documento. Un contrato escaneado a doble cara cabe de
 * sobra; lo que no cabe es que alguien suba un vídeo al bucket de contratos.
 */
export const PESO_MAXIMO_DOCUMENTO_MB = 20;

/**
 * Lo que se admite en el bucket de documentos: contratos y facturas llegan
 * como PDF o como foto. La lista está duplicada a conciencia en la migración
 * del bucket, que es la última línea de defensa; ésta es la primera.
 */
export const TIPOS_DOCUMENTO_ADMITIDOS = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

/**
 * Cuánto vive una URL firmada de descarga de un documento. Corta a propósito:
 * lo que se firma es «este clic», no «este fichero para siempre» — un enlace
 * copiado a un chat caduca antes de que nadie lo abra.
 */
export const SEGUNDOS_URL_FIRMADA = 300;

/**
 * Dónde guarda el navegador lo marcado en el guion del día mientras no hay
 * cobertura. En una finca sin señal, lo marcado no puede perderse: se apunta
 * aquí y se reenvía al volver la conexión.
 */
export const CLAVE_ALMACEN_DIA = "boda-guion-dia";

/**
 * Cada cuánto se reintenta mandar lo que el guion tiene sin mandar. El evento
 * `online` sólo salta al pasar de «sin red» a «con red»; con una raya de
 * cobertura el navegador cree que hay red, y si la señal mejora no avisa de
 * nada. Sin este reintento, lo marcado en el aparcamiento se quedaba «sin
 * mandar» hasta que alguien pulsara algo.
 */
export const INTERVALO_REINTENTO_GUION_MS = 15_000;

/**
 * Cuánto se espera a que el servidor conteste una marca antes de darla por
 * fallida y dejarla en la cola. Las acciones de servidor salen de una en una:
 * una colgada sin plazo dejaba en espera todas las demás.
 */
export const PLAZO_MARCA_GUION_MS = 10_000;

/**
 * A partir de cuántos días una tarea deja de estar «en su fecha» y pasa a
 * «vence pronto».
 *
 * UNA SEMANA, y el número importa: con tres días, media lista aparece tranquila
 * el lunes y en rojo el jueves, sin margen para hacer nada; con un mes, la
 * mitad del tablero está siempre avisando y el aviso deja de significar algo.
 *
 * Los días los cuenta la base —`v_tareas.dias_para_vencer`, con su fecha— y
 * este umbral sólo decide dónde se pone la raya. Que estén separados es lo que
 * permite cambiar el criterio sin tocar una migración.
 */
export const DIAS_VENCE_PRONTO = 7;

/**
 * Cuántos pagos y cuántas tareas enseña la portada del panel en «lo que se os
 * echa encima». Cuatro: es una lista para mirar de un vistazo, no el calendario
 * entero —para eso está su pantalla, a un enlace—. Lo que sobra se cuenta.
 */
export const LIMITE_PROXIMOS_PORTADA = 4;

/** Descarga del reparto por mesa, para el catering y para la finca. */
export const RUTA_MESAS_EXPORTAR = "/panel/mesas/exportar";

/**
 * El lado del lienzo del plano, en unidades del plano.
 *
 * ES EL MISMO NÚMERO QUE `mesas_posicion_dentro_del_lienzo`, y eso no es una
 * duplicación por descuido: la base tiene que negarse a guardar una coordenada
 * fuera del lienzo pase la escritura por donde pase, y la pantalla tiene que
 * saber entre qué y qué escala para pintar. Si algún día crece, crece en los
 * dos sitios — y la migración es la que manda.
 *
 * Las unidades NO son píxeles: el lienzo se pinta en porcentaje sobre el ancho
 * que haya, así que el mismo plano vale en un móvil y en un proyector.
 */
export const LADO_PLANO_MESAS = 10000;

/**
 * Cuánto se mueve una mesa con cada pulsación de una flecha.
 *
 * DOSCIENTAS CINCUENTA UNIDADES SON UN 2,5 % DEL LIENZO: cuarenta pulsaciones
 * cruzan la sala de lado a lado. Un paso más fino convertiría colocar una mesa
 * en una sesión de clics, y uno más grueso haría imposible separar dos mesas
 * que casi se tocan — que es justo el ajuste para el que existen las flechas.
 *
 * Las flechas existen porque el plano se coloca SIN ratón y SIN JavaScript: son
 * botones de un formulario, así que funcionan con el teclado, con un lector de
 * pantalla y con la conexión de la finca.
 */
export const PASO_PLANO_MESAS = 250;

/**
 * La distancia entre los huecos donde «Colocar en el plano» deja una mesa.
 *
 * Antes todas iban al centro: la segunda tapaba a la primera, las dos tapaban
 * la pista de baile y separarlas eran once flechas por mesa. Ahora se busca el
 * primer hueco libre de una rejilla con este paso, lejos de la pista: mil
 * quinientas unidades —un 15 % del lienzo— separan dos mesas lo bastante para
 * que no se pisen sus rótulos en un móvil.
 */
export const SEPARACION_COLOCAR_MESA = 1500;

/**
 * Cuánta gente cabe en una mesa, como mínimo y como máximo.
 *
 * Los mismos números que `mesas_capacidad_rango`. No son una regla de la boda
 * —hay mesas de seis y mesas imperiales de treinta— sino una red contra el
 * dedazo: un 200 en vez de un 20 descuadraría el reparto entero.
 */
export const CAPACIDAD_MINIMA_MESA = 1;
export const CAPACIDAD_MAXIMA_MESA = 30;

/**
 * LA FORMA DE UN TELÉFONO, SEGÚN LA BASE.
 *
 * Es la misma expresión que el CHECK `proveedores_telefono_formato` —y el de
 * `contactos_proveedor` y el de `invitados`—, y `tests/unidad/telefono.test.ts`
 * comprueba que siga siendo la misma letra por letra. Un «+» opcional y entre
 * seis y veinticinco caracteres de cifras, espacios, puntos, paréntesis y
 * guiones: lo que escribe una persona copiando un número de una tarjeta.
 *
 * NO admite dos números en el mismo campo («600 11 22 33 / 91 555 12 12»),
 * ni «ext. 4», ni letras. Antes de comprobarlo aquí, eso llegaba a la base,
 * saltaba el CHECK, y la pantalla decía «no se ha podido guardar» sin señalar
 * el campo. Para dos números hay dos contactos; para eso existe la tabla.
 */
export const FORMA_TELEFONO = /^\+?[0-9 ().-]{6,25}$/;

/**
 * LA FORMA DE UN CORREO QUE ACEPTA LA BASE: la de `es_correo_valido()`, que
 * usan los CHECK de todas las tablas con correo. Algo, arroba, algo, punto y
 * al menos dos caracteres.
 *
 * El `type="email"` del navegador no basta: según la norma, «info@finca» es
 * un correo válido, y la base lo rechaza. Sin comprobarlo aquí, el aviso era
 * «no se ha podido guardar» sin decir qué campo, y el alta volvía vacía.
 * `[:space:]` de Postgres es `\s` aquí; el unitario compara las dos.
 */
export const FORMA_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/**
 * Lo mínimo que tiene que tener el motivo de un descarte, según el CHECK
 * `proveedores_motivo_descarte_longitud` (entre 3 y 1000). «No» no es un
 * motivo, y la base lo devolvía como avería.
 */
export const LONGITUD_MINIMA_MOTIVO_DESCARTE = 3;

/**
 * El mayor importe que cabe en la base. Todas las columnas de dinero son
 * `numeric(12, 2)`: diez cifras enteras y dos decimales. Una cifra de más es un
 * dedo que se ha ido, y la base la devolvía como 22003 —«no hemos podido
 * guardar»— en lugar de como lo que es: un importe que no se entiende.
 */
export const IMPORTE_MAXIMO = 9_999_999_999.99;

/**
 * Lo más alto que cabe en un `integer` de Postgres. `servicios.cantidad` lo es,
 * y una cantidad con un cero de más que se saliera devolvía 22003 —«no hemos
 * podido guardar»— en vez de «esa cantidad no vale».
 */
export const ENTERO_MAXIMO_BASE = 2_147_483_647;

/**
 * El orden de una categoría es `smallint`: más allá de esto la base no lo
 * guarda. Y 99 es «al final», lo que se pone cuando nadie dice dónde.
 */
export const ORDEN_MAXIMO = 32_767;
export const ORDEN_AL_FINAL = 99;

/**
 * La nota de un proveedor, de una a cinco, como dice `proveedores_valoracion_rango`.
 */
export const VALORACION_MINIMA = 1;
export const VALORACION_MAXIMA = 5;

/**
 * Lo que se puede corregir a mano el recuento de un menú, en los dos sentidos,
 * según `correcciones_recuento_ajuste_rango` (entre -500 y 500).
 */
export const AJUSTE_MAXIMO_RECUENTO = 500;

/**
 * LO LARGO QUE PUEDE SER CADA CAMPO DE TEXTO, SEGÚN LA BASE
 *
 * Todos estos números ya existían: los escribe la base en un `check` de la
 * columna, y los formularios los repetían como literales sueltos en cuarenta y
 * un `maxLength={160}`. Dos afirmaciones de la misma verdad en dos sitios que
 * nadie compara — y la que se queda corta no da error, sólo deja escribir de
 * más para que lo rechace el servidor al enviar, con el texto ya escrito.
 *
 * LA CLAVE ES `tabla.columna` A PROPÓSITO. Un nombre bonito —`LARGO_TITULO`— no
 * dice cuál de los cinco títulos de la base es, y el día que dos se separen
 * habría que adivinarlo. Así, cada uso dice exactamente a qué columna está
 * mirando, y `tests/unidad/largos-de-campo.test.ts` lee las migraciones y
 * comprueba una por una que digan lo mismo. La base manda; esto la cita.
 */
export const LARGOS_DE_CAMPO = {
  "categorias_presupuesto.nombre": 80,
  "categorias_proveedor.descripcion": 500,
  "categorias_proveedor.nombre": 80,
  "configuracion_boda.ciudad_ceremonia": 80,
  "configuracion_boda.direccion_banquete": 300,
  "configuracion_boda.direccion_ceremonia": 300,
  "configuracion_boda.firma_regalos": 120,
  "configuracion_boda.lugar_banquete": 160,
  "configuracion_boda.lugar_ceremonia": 160,
  "configuracion_boda.lugar_preboda": 120,
  "configuracion_boda.nombre_novia": 80,
  "configuracion_boda.nombre_novio": 80,
  "contactos_proveedor.nombre": 120,
  "contactos_proveedor.notas": 1000,
  "contactos_proveedor.papel": 80,
  "correcciones_recuento.nota": 500,
  "documentos_boda.donde_se_pide": 200,
  "documentos_boda.notas": 2000,
  "documentos_boda.titulo": 160,
  "documentos_proveedor.nombre": 200,
  "grupos_invitacion.nombre": 120,
  "guion_dia.hora": 40,
  "guion_dia.notas": 1000,
  "guion_dia.responsable": 120,
  "guion_dia.titulo": 160,
  /*
    LAS ALERGIAS LAS ESCRIBE TAMBIÉN EL INVITADO, desde su enlace. Sin tope en
    la pantalla, un texto de más no daba un aviso: hacía saltar el CHECK de la
    base, y la confirmación entera volvía como «avería».
  */
  "invitados.alergias": 500,
  "invitados.apellidos": 120,
  "invitados.nombre": 80,
  "medios.texto_alternativo": 300,
  "mesas.nombre": 60,
  "mesas.notas": 1000,
  "pagos.notas": 2000,
  "pagos.paga_detalle": 120,
  "perfiles.nombre_completo": 120,
  "partidas_presupuesto.concepto": 160,
  "partidas_presupuesto.descripcion": 2000,
  "proveedores.motivo_descarte": 1000,
  "proveedores.nombre": 160,
  "proveedores.notas": 4000,
  "proveedores.persona_contacto": 120,
  "servicios.nombre": 160,
  "tareas.categoria": 60,
  "tareas.descripcion": 4000,
  "tareas.titulo": 160,
} as const;
