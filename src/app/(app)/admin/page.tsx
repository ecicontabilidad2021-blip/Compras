import { requireRol } from "@/lib/auth";
import { OpcionesCategoria } from "@/components/OpcionesCategoria";
import { prisma } from "@/lib/db";
import { PARAMETROS_DEFAULT } from "@/lib/parametros";
import { ROL, TIPO_UNIDAD } from "@/lib/labels";
import { fecha, money } from "@/lib/format";
import { PageHeader, Badge } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { usuarioAction, reglaAction, parametrosAction, tipoCambioAction, responsablesCCAction } from "@/app/actions/admin";
import { emailPruebaAction, procesarEmailsAction } from "@/app/actions/notificaciones";
import { smtpConfigurado } from "@/lib/notificaciones";
import { fechaHora } from "@/lib/format";
import type { Rol } from "@prisma/client";
import Link from "next/link";

const ROLES = (Object.keys(ROL) as Rol[]).filter((r) => r !== "RESPONSABLE_CC"); // se asigna por centro de costo, no como rol
const APROBADORES: Rol[] = ["JEFE_AREA", "RESPONSABLE_CC", "GERENTE_OPERACIONES", "DIRECCION", "GERENTE_AF"];

export default async function Admin() {
  await requireRol("ADMIN");
  const centros = await prisma.centroCosto.findMany({ where: { activo: true }, include: { area: true }, orderBy: { codigo: "asc" } });
  const [usuarios, sedes, reglas, categorias, params, tcs, unidades, porEstado, conError] = await Promise.all([
    prisma.usuario.findMany({ include: { roles: true }, orderBy: { nombre: "asc" } }),
    prisma.sede.findMany({ orderBy: [{ tipo: "asc" }, { nombre: "asc" }] }),
    prisma.reglaAprobacion.findMany({ include: { categoria: true }, orderBy: [{ activa: "desc" }, { nivel: "asc" }] }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
    prisma.parametro.findMany(),
    prisma.tipoCambio.findMany({ orderBy: { fecha: "desc" }, take: 5 }),
    prisma.unidadMovil.findMany({ include: { sede: true }, orderBy: { codigo: "asc" } }),
    prisma.notificacion.groupBy({ by: ["emailEstado"], _count: true, where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
    prisma.notificacion.findMany({ where: { emailEstado: { in: ["ERROR", "PENDIENTE"] }, emailIntentos: { gt: 0 } }, include: { usuario: { select: { email: true } } }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const smtp = smtpConfigurado();
  const ESTADOS_EMAIL: Record<string, string> = { PENDIENTE: "Pendientes", ENVIANDO: "Enviando", ENVIADO: "Enviados", SIMULADO: "Simulados (sin SMTP)", ERROR: "Con error", NO_APLICA: "Sin email" };
  const valor = (k: string) => params.find((p) => p.clave === k)?.valor ?? PARAMETROS_DEFAULT[k].valor;
  const sedeNombre = (id: string | null) => (id ? sedes.find((s) => s.id === id)?.nombre : "Todas las sedes");

  const FormUsuario = ({ u }: { u?: (typeof usuarios)[number] }) => {
    const tiene = new Set((u?.roles ?? []).map((r) => `${r.rol}|${r.sedeId ?? ""}`));
    return (
      <ActionForm action={usuarioAction} className="space-y-3" resetOnOk={!u}>
        {u && <input type="hidden" name="id" value={u.id} />}
        <div className="grid gap-2 sm:grid-cols-4">
          <input name="nombre" defaultValue={u?.nombre} className="input" placeholder="Nombre" required />
          <input name="email" type="email" defaultValue={u?.email} className="input" placeholder="Email" required />
          <input name="cargo" defaultValue={u?.cargo ?? ""} className="input" placeholder="Cargo" />
          <input name="password" type="password" className="input" placeholder={u ? "Nueva contraseña (opcional)" : "Contraseña inicial"} />
        </div>
        <div className="overflow-x-auto">
          <table className="text-xs">
            <thead><tr><th className="pr-2 text-left">Rol</th><th className="px-1">Todas</th>{sedes.map((s) => <th key={s.id} className="px-1">{s.nombre.replace("Base ", "")}</th>)}</tr></thead>
            <tbody>
              {ROLES.map((r) => (
                <tr key={r}>
                  <td className="pr-2">{ROL[r]}</td>
                  <td className="text-center"><input type="checkbox" name="rol" value={`${r}|`} defaultChecked={tiene.has(`${r}|`)} /></td>
                  {sedes.map((s) => <td key={s.id} className="text-center"><input type="checkbox" name="rol" value={`${r}|${s.id}`} defaultChecked={tiene.has(`${r}|${s.id}`)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={u?.activo ?? true} /> Activo</label>
          <Submit className="btn-secondary">{u ? "Guardar cambios" : "Crear usuario"}</Submit>
        </div>
      </ActionForm>
    );
  };

  const FormRegla = ({ r }: { r?: (typeof reglas)[number] }) => (
    <ActionForm action={reglaAction} className="grid items-end gap-2 sm:grid-cols-8">
      {r && <input type="hidden" name="id" value={r.id} />}
      <div><label className="label">Nivel</label><input name="nivel" type="number" min="1" defaultValue={r?.nivel ?? 1} className="input" /></div>
      <div className="sm:col-span-2"><label className="label">Nombre</label><input name="nombre" defaultValue={r?.nombre} className="input" required /></div>
      <div><label className="label">Más de ($)</label><input name="montoDesde" type="number" step="any" defaultValue={r ? Number(r.montoDesde) : 0} className="input" /></div>
      <div><label className="label">Hasta ($)</label><input name="montoHasta" type="number" step="any" defaultValue={r?.montoHasta ? Number(r.montoHasta) : ""} placeholder="Sin tope" className="input" /></div>
      <div><label className="label">Categoría</label><select name="categoriaId" defaultValue={r?.categoriaId ?? ""} className="input"><option value="">Todas</option><OpcionesCategoria categorias={categorias} /></select></div>
      <div className="text-xs">{APROBADORES.map((a) => <label key={a} className="flex items-center gap-1"><input type="checkbox" name="roles" value={a} defaultChecked={r?.roles.includes(a)} /> {ROL[a]}</label>)}</div>
      <div className="flex flex-col gap-1"><label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activa" defaultChecked={r?.activa ?? true} /> Activa</label><Submit className="btn-secondary text-xs">{r ? "Guardar" : "Agregar"}</Submit></div>
    </ActionForm>
  );

  return (
    <>
      <PageHeader title="Administración" />
      <div className="space-y-4">
        <div className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="h2">Datos de la empresa</h2>
            <p className="text-sm text-slate-600">Editá en pantalla la estructura de la empresa, o cargá todo junto desde una planilla Excel (también sirve para borrar los datos de ejemplo).</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/estructura" className="btn-secondary">Editar sedes, unidades, áreas, centros y categorías</Link>
            <Link href="/admin/importar" className="btn-primary">Cargar datos</Link>
          </div>
        </div>
        <div className="card space-y-4">
          <h2 className="h2">Niveles de aprobación</h2>
          <p className="text-sm text-slate-600">Una regla aplica cuando el monto estimado sin IVA es mayor a “Más de” y menor o igual a “Hasta”. Con “Más de” en 0 aplica siempre. El jefe de área se toma del área de la solicitud; si el jefe es el propio solicitante, aprueba la gerencia de la que depende el área. En las reglas, «Gerente de operaciones» significa la gerencia del área: se reemplaza por la GAF o Dirección según de quién dependa el área (Datos de la empresa). El Responsable de compras puede aprobar o rechazar cualquier nivel, también sus propias solicitudes y la ratificación de compras críticas (queda en la auditoría).</p>
          {reglas.map((r) => <div key={r.id} className={r.activa ? "" : "opacity-50"}><FormRegla r={r} /></div>)}
          <div className="border-t pt-3"><FormRegla /></div>
          <p className="text-xs text-slate-500">Vista rápida: {reglas.filter((r) => r.activa).map((r) => `N${r.nivel} ${r.nombre} (${Number(r.montoDesde) ? `> ${money(r.montoDesde)}` : "siempre"}${r.montoHasta ? ` hasta ${money(r.montoHasta)}` : ""})`).join(" · ")}</p>
        </div>

        <ActionForm action={responsablesCCAction} className="card space-y-3">
          <h2 className="h2">Responsables de los centros de costo</h2>
          <p className="text-sm text-slate-600">El responsable (gestor del costo) aprueba todas las solicitudes de su centro, después del jefe de área. Si es el mismo jefe de área, aprueba una sola vez; si no hay responsable o es quien pide, aprueba la GAF o Dirección.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {centros.map((c) => (
              <label key={c.id} className="text-sm"><span className="label">{c.codigo} · {c.nombre}</span>
                <select name={`resp_${c.id}`} defaultValue={c.responsableId ?? ""} className="input">
                  <option value="">Sin responsable (aprueba GAF o Dirección)</option>
                  {usuarios.filter((x) => x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.cargo ? ` · ${x.cargo}` : ""}</option>)}
                </select>
              </label>
            ))}
          </div>
          <Submit className="btn-secondary">Guardar responsables</Submit>
        </ActionForm>

        <div className="grid gap-4 lg:grid-cols-2">
          <ActionForm action={parametrosAction} className="card space-y-2">
            <h2 className="h2">Parámetros</h2>
            {Object.entries(PARAMETROS_DEFAULT).map(([k, p]) => (
              <div key={k}><label className="label">{p.descripcion}</label>{p.opciones ? (
                <select name={`p_${k}`} defaultValue={valor(k)} className="input">{Object.entries(p.opciones).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              ) : <input name={`p_${k}`} defaultValue={valor(k)} className="input" />}</div>
            ))}
            <Submit>Guardar parámetros</Submit>
          </ActionForm>
          <div className="space-y-4">
            <ActionForm action={tipoCambioAction} className="card space-y-2">
              <h2 className="h2">Tipo de cambio USD</h2>
              <ul className="text-sm">{tcs.map((t) => <li key={t.id}>{fecha(t.fecha)}: <b>{money(t.valor)}</b> <span className="text-xs text-slate-500">{t.fuente}</span></li>)}</ul>
              <div className="grid grid-cols-3 gap-2">
                <input name="fecha" type="date" className="input" required />
                <input name="valor" type="number" step="any" className="input" placeholder="Valor" required />
                <Submit className="btn-secondary">Cargar</Submit>
              </div>
            </ActionForm>
            <div className="card">
              <h2 className="h2">Sedes y flota</h2>
              <ul className="space-y-1 text-sm">
                {sedes.map((s) => (
                  <li key={s.id}><b>{s.nombre}</b> <span className="text-xs text-slate-500">{s.direccion}</span>
                    <div className="flex flex-wrap gap-1">{unidades.filter((x) => x.sedeId === s.id).map((x) => <Badge key={x.id} color={x.estado === "OPERATIVA" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}>{x.codigo} · {x.dominio}</Badge>)}</div>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-slate-500">{Object.values(TIPO_UNIDAD).join(" · ")}</p>
            </div>
          </div>
        </div>

        <div className="card space-y-3">
          <h2 className="h2">Emails</h2>
          <p className="text-sm">
            Servidor de correo: {smtp ? <Badge color="bg-emerald-100 text-emerald-800">Configurado ({process.env.SMTP_HOST})</Badge> : <Badge color="bg-amber-100 text-amber-800">Sin configurar: los emails se escriben en el log del servidor</Badge>}
          </p>
          <p className="text-sm text-slate-600">Últimos 7 días: {porEstado.length ? porEstado.map((e) => `${ESTADOS_EMAIL[e.emailEstado]}: ${e._count}`).join(" · ") : "sin notificaciones"}. El resumen diario sale de lunes a sábado a las 7 h; los emails que fallan se reintentan hasta 5 veces.</p>
          {conError.length > 0 && (
            <ul className="text-xs text-red-700">{conError.map((n) => <li key={n.id}>{fechaHora(n.createdAt)} · {n.usuario.email} · {n.titulo}: {n.emailError} ({n.emailIntentos} intentos)</li>)}</ul>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <ActionForm action={emailPruebaAction} className="flex items-end gap-2">
              <div><label className="label">Mandar un email de prueba a</label><input name="to" type="email" className="input" placeholder="vacío = a mí" /></div>
              <Submit className="btn-secondary">Probar</Submit>
            </ActionForm>
            <ActionForm action={procesarEmailsAction}><Submit className="btn-secondary">Enviar pendientes ahora</Submit></ActionForm>
          </div>
        </div>

        <div className="card space-y-4">
          <h2 className="h2">Usuarios</h2>
          {usuarios.map((u) => (
            <details key={u.id} className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm">
                <b>{u.nombre}</b> · {u.email} {!u.activo && <Badge color="bg-slate-200">Inactivo</Badge>}
                <span className="ml-2 text-xs text-slate-500">{u.roles.map((r) => `${ROL[r.rol]} (${sedeNombre(r.sedeId)})`).join(", ")}</span>
              </summary>
              <div className="mt-3"><FormUsuario u={u} /></div>
            </details>
          ))}
          <div className="border-t pt-3"><h3 className="mb-2 text-sm font-semibold">Nuevo usuario</h3><FormUsuario /></div>
        </div>
      </div>
    </>
  );
}
