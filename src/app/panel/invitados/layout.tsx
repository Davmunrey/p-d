import type { ReactNode } from "react";

import { PestanasModulo } from "@/components/panel/pestanas-modulo";
import { accesoActual } from "@/lib/sesion";

/**
 * Las pestañas de Invitados encima de cada una de sus pantallas. Un lector no
 * manda ni importa —la base no le deja—, así que esas pestañas no se le enseñan.
 */
export default async function LayoutInvitados({ children }: { children: ReactNode }) {
  const acceso = await accesoActual();
  return (
    <>
      <PestanasModulo
        modulo="invitados"
        ocultas={acceso?.rol === "lector" ? ["mandar", "importar"] : []}
      />
      {children}
    </>
  );
}
