import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { nivelEnCurso, puedeDecidir } from "./solicitudes";
import { sedesVisibles, tieneRol, type UsuarioSesion } from "./permisos";

/** Filtro de solicitudes según las sedes del usuario (los solicitantes ven además las propias). */
export function whereSolicitudesVisibles(u: UsuarioSesion): Prisma.SolicitudWhereInput {
  const sedes = sedesVisibles(u);
  if (!sedes) return {};
  const esAprobador = tieneRol(u, "JEFE_AREA");
  return {
    OR: [
      { sedeId: { in: sedes } },
      { solicitanteId: u.id },
      ...(esAprobador ? [{ area: { OR: [{ jefeId: u.id }, { padre: { jefeId: u.id } }] } }] : []),
    ],
  };
}

export async function puedeVerSolicitud(u: UsuarioSesion, id: string) {
  const n = await prisma.solicitud.count({ where: { id, ...whereSolicitudesVisibles(u) } });
  if (n) return true;
  // Un aprobador asignado siempre la ve.
  return (await prisma.aprobacion.count({ where: { solicitudId: id, aprobadorId: u.id } })) > 0;
}

/** Aprobaciones (previas o posteriores) que el usuario puede decidir ahora. */
export async function aprobacionesPendientesDe(u: UsuarioSesion) {
  const solicitudes = await prisma.solicitud.findMany({
    where: {
      OR: [{ estado: "EN_APROBACION" }, { estadoPosterior: "PENDIENTE" }],
      ...(u.roles.some((r) => r.rol === "COMPRAS") ? {} : { solicitanteId: { not: u.id } }),
    },
    include: { aprobaciones: true, sede: true, solicitante: { select: { nombre: true } }, area: { include: { padre: true } } },
    orderBy: { enviadaEl: "asc" },
  });
  const res = [];
  for (const s of solicitudes) {
    const enCurso = [
      ...(s.estado === "EN_APROBACION" ? nivelEnCurso(s.aprobaciones, false) : []),
      ...(s.estadoPosterior === "PENDIENTE" ? nivelEnCurso(s.aprobaciones, true) : []),
    ];
    for (const a of enCurso) if (puedeDecidir(u, a, s.solicitanteId)) res.push({ aprobacion: a, solicitud: s });
  }
  return res;
}
