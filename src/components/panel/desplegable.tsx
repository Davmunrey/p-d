import type { ReactNode } from "react";

import { SignoAbrir } from "@/components/ui/signo-abrir";

/**
 * LO QUE NO SE USA CADA VEZ, PLEGADO: una línea que se toca y se abre.
 *
 * Las pantallas del panel enseñaban abiertos a la vez la lista, el alta, los
 * filtros y la exportación, y en el móvil lo que se venía a mirar quedaba tres
 * pantallas más abajo. Plegado, sigue estando donde estaba y se ve que está.
 *
 * Es un `<details>`: se abre con teclado, sin JavaScript, y el navegador lo
 * despliega solo si se busca un texto de dentro.
 */
export function Desplegable({
  titulo,
  abierto = false,
  ancla,
  enmarcado = false,
  className = "",
  children,
}: {
  titulo: ReactNode;
  /** Abierto de entrada: cuando se vuelve de un error, o no hay nada más. */
  abierto?: boolean;
  ancla?: string;
  /** Con borde, para que un alta se distinga de la lista que la rodea. */
  enmarcado?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details
      id={ancla}
      open={abierto}
      className={`group/panel scroll-mt-bloque ${
        enmarcado ? "rounded-tarjeta border border-borde px-interno" : ""
      } ${className}`}
    >
      <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-interno text-cuerpo text-tinta-marca transicion-color hover:text-tinta">
        <span>{titulo}</span>
        <SignoAbrir grupo="panel" />
      </summary>
      <div className="pt-interno-compacto pb-interno">{children}</div>
    </details>
  );
}
