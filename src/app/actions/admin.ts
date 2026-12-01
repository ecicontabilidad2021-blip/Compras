"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import type { Controlado, Rol } from "@prisma/client";
import { requireUsuario, tieneRol, type UsuarioSesion } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { auditar } from "@/lib/auditoria";
import { ErrorNegocio } from "@/lib/solicitudes";
import { parseDate } from "@/lib/format";

function exigeAdmin(u: UsuarioSesion) {
  if (!tieneRol(u, "ADMIN")) throw new ErrorNegocio("Sólo el administrador.");
}

export async function productoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let id = str(f, "id");
  const r = await ejecutar(async () => {
    if (!tieneRol(u, "COMPRAS", "ADMIN")) throw new ErrorNegocio("Sin permiso.");
    const data = {
      codigo: str(f, "codigo").toUpperCase(), descripcion: str(f, "descripcion"), unidadMedida: str(f, "unidadMedida") || "unidad",
      categoriaId: str(f, "categoriaId"), controlado: (str(f, "controlado") || "NO") as Controlado, activo: f.get("activo") === "on",
    };
    if (!data.codigo || !data.descripcion || !data.categoriaId) throw new ErrorNegocio("Código, descripción y categoría son obligatorios.");
    if (id) await prisma.producto.update({ where: { id }, data });
    else id = (await prisma.producto.create({ data: { ...data, ultimoPrecio: num(f, "ultimoPrecio") } })).id;
    await auditar(prisma, { entidad: "Producto", entidadId: id, usuarioId: u.id, accion: str(f, "id") ? "Editó el producto" : "Creó el producto" });
  }, "Producto guardado.");
  if (r?.error) return r;
  revalidatePath("/catalogo");
  if (!str(f, "id")) redirect(`/catalogo/${id}`);
  return r;
}

export async function usuarioAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    const id = str(f, "id");
    const roles = f.getAll("rol").map(String).map((x) => {
      const [rol, sede] = x.split("|");
      return { rol: rol as Rol, sedeId: sede || null };
    });
    const data = { nombre: str(f, "nombre"), email: str(f, "email").toLowerCase(), cargo: str(f, "cargo") || null, activo: f.get("activo") === "on" };
    if (!data.nombre || !data.email) throw new ErrorNegocio("Nombre y email son obligatorios.");
    const pass = str(f, "password");
    if (id) {
      await prisma.$transaction([
        prisma.usuario.update({ where: { id }, data: { ...data, ...(pass ? { passwordHash: await bcrypt.hash(pass, 10) } : {}) } }),
        prisma.usuarioRol.deleteMany({ where: { usuarioId: id } }),
        prisma.usuarioRol.createMany({ data: roles.map((x) => ({ ...x, usuarioId: id })) }),
      ]);
      await auditar(prisma, { entidad: "Usuario", entidadId: id, usuarioId: u.id, accion: "Editó usuario y roles", detalle: { roles } });
    } else {
      if (pass.length < 8) throw new ErrorNegocio("La contraseña inicial necesita al menos 8 caracteres.");
      const nu = await prisma.usuario.create({ data: { ...data, passwordHash: await bcrypt.hash(pass, 10), roles: { create: roles } } });
      await auditar(prisma, { entidad: "Usuario", entidadId: nu.id, usuarioId: u.id, accion: "Creó el usuario", detalle: { roles } });
    }
  }, "Usuario guardado.");
  revalidatePath("/admin");
  return r;
}

export async function reglaAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    const id = str(f, "id");
    if (str(f, "borrar")) return void (await prisma.reglaAprobacion.update({ where: { id: str(f, "borrar") }, data: { activa: false } }));
    const roles = f.getAll("roles").map(String) as Rol[];
    if (!roles.length) throw new ErrorNegocio("Elegí al menos un rol aprobador.");
    const data = {
      nombre: str(f, "nombre"), nivel: num(f, "nivel") ?? 1, montoDesde: num(f, "montoDesde") ?? 0, montoHasta: num(f, "montoHasta"),
      categoriaId: str(f, "categoriaId") || null, roles, activa: f.get("activa") === "on",
    };
    const reg = id ? await prisma.reglaAprobacion.update({ where: { id }, data }) : await prisma.reglaAprobacion.create({ data });
    await auditar(prisma, { entidad: "ReglaAprobacion", entidadId: reg.id, usuarioId: u.id, accion: id ? "Editó regla de aprobación" : "Creó regla de aprobación", detalle: { ...data, montoDesde: Number(data.montoDesde) } });
  }, "Regla guardada. Aplica a las solicitudes que se envíen desde ahora.");
  revalidatePath("/admin");
  return r;
}

export async function parametrosAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("p_")) continue;
      const clave = k.slice(2);
      await prisma.parametro.upsert({ where: { clave }, update: { valor: String(v) }, create: { clave, valor: String(v) } });
    }
    await auditar(prisma, { entidad: "Parametro", entidadId: "global", usuarioId: u.id, accion: "Editó parámetros" });
  }, "Parámetros guardados.");
  revalidatePath("/admin");
  return r;
}

export async function tipoCambioAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    if (!tieneRol(u, "ADMIN", "COMPRAS", "TESORERIA")) throw new ErrorNegocio("Sin permiso.");
    const fecha = parseDate(str(f, "fecha")), valor = num(f, "valor");
    if (!fecha || !valor || valor <= 0) throw new ErrorNegocio("Fecha y valor son obligatorios.");
    await prisma.tipoCambio.upsert({ where: { fecha }, update: { valor }, create: { fecha, valor, fuente: str(f, "fuente") || "BNA vendedor" } });
  }, "Tipo de cambio guardado.");
  revalidatePath("/admin");
  return r;
}

export async function responsablesCCAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    const ccs = await prisma.centroCosto.findMany({ select: { id: true, codigo: true, responsableId: true } });
    for (const c of ccs) {
      const nuevo = str(f, `resp_${c.id}`) || null;
      if (nuevo === c.responsableId) continue;
      await prisma.centroCosto.update({ where: { id: c.id }, data: { responsableId: nuevo } });
      await auditar(prisma, { entidad: "CentroCosto", entidadId: c.id, usuarioId: u.id, accion: `Cambió el responsable del centro de costo ${c.codigo}`, detalle: { antes: c.responsableId, despues: nuevo } });
    }
  }, "Responsables guardados. Rigen para las solicitudes que se envíen desde ahora.");
  revalidatePath("/admin");
  return r;
}
