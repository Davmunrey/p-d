import "server-only";

import { obtenerGrupos } from "@/lib/bbdd/invitados";
import { clienteServidor } from "@/lib/supabase/servidor";

/**
 * LO QUE QUEDA POR HACER CON LOS INVITADOS, CONTADO
 *
 * Las tres cuentas son las mismas que hacen las pantallas a las que llevan:
 * «sin mandar» es la cola de envío, «sin contestar» la lista de pendientes ya
 * mandados, y «sin mesa» quien ha confirmado y no tiene sitio. Si la portada
 * contara de otra manera, diría «quedan 3» y al entrar habría cinco.
 */
export interface PorHacerDeLaBoda {
  /** Invitaciones con alguien dentro, sin mandar y sin respuesta. */
  sinMandar: number;
  /** Invitaciones mandadas de las que no ha contestado nadie. */
  sinContestar: number;
  /** Personas que vienen y todavía no tienen mesa. */
  sinMesa: number;
}

export async function obtenerPorHacer(): Promise<PorHacerDeLaBoda> {
  const supabase = await clienteServidor();
  const [grupos, sinMesa] = await Promise.all([
    obtenerGrupos(),
    supabase
      .from("invitados")
      .select("id, confirmaciones!inner ( estado, es_vigente )", { count: "exact", head: true })
      .is("mesa_id", null)
      .eq("confirmaciones.es_vigente", true)
      .eq("confirmaciones.estado", "confirmado"),
  ]);

  if (sinMesa.error) {
    throw new Error(`No se pudo contar a quien no tiene mesa: ${sinMesa.error.message}`);
  }

  const calladas = grupos.filter(
    (grupo) => grupo.personas > 0 && grupo.confirmados + grupo.rechazados === 0,
  );
  return {
    sinMandar: calladas.filter((grupo) => !grupo.invitacionEnviadaEn).length,
    sinContestar: calladas.filter((grupo) => grupo.invitacionEnviadaEn).length,
    sinMesa: sinMesa.count ?? 0,
  };
}
