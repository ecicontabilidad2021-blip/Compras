"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import type { Controlado, EstadoUnidad, Rol, TipoSede, TipoUnidad } from "@prisma/client";
import { GERENCIA_AREA } from "@/lib/labels";
import { ROLES_GLOBALES, requireUsuario, tieneRol, type UsuarioSesion } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { auditar } from "@/lib/auditoria";
import { fusionarCategoria } from "@/lib/categorias";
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
    const desdeItem = str(f, "desdeItem");
    if (id) await prisma.producto.update({ where: { id }, data });
    else if (desdeItem) {
      // Alta desde un ítem genérico de una solicitud: se crea y se vincula en la misma transacción.
      await prisma.$transaction(async (tx) => {
        const precio = num(f, "ultimoPrecio");
        id = (await tx.producto.create({ data: { ...data, ultimoPrecio: precio, ultimaMoneda: precio ? "ARS" : null } })).id;
        await auditar(tx, { entidad: "Producto", entidadId: id, usuarioId: u.id, accion: "Creó el producto desde un ítem genérico de solicitud" });
        const { vincularItemCatalogo } = await import("@/lib/compras");
        await vincularItemCatalogo(u, desdeItem, id, tx);
      });
      return;
    } else id = (await prisma.producto.create({ data: { ...data, ultimoPrecio: num(f, "ultimoPrecio") } })).id;
    await auditar(prisma, { entidad: "Producto", entidadId: id, usuarioId: u.id, accion: str(f, "id") ? "Editó el producto" : "Creó el producto" });
  }, "Producto guardado.");
  if (r?.error) return r;
  revalidatePath("/catalogo");
  const volver = str(f, "volverA");
  if (str(f, "desdeItem") && volver.startsWith("/solicitudes/")) redirect(volver);
  if (!str(f, "id")) redirect(`/catalogo/${id}`);
  return r;
}

export async function usuarioAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    const id = str(f, "id");
    const vistos = new Set<string>();
    const roles = f.getAll("rol").map(String).map((x) => {
      const [rol, sede] = x.split("|");
      // Los roles de gerencia, Compras, Tesorería y Administrador valen para todas las sedes.
      return { rol: rol as Rol, sedeId: ROLES_GLOBALES.includes(rol as Rol) ? null : sede || null };
    }).filter((x) => !vistos.has(`${x.rol}|${x.sedeId}`) && !!vistos.add(`${x.rol}|${x.sedeId}`));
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
  revalidatePath("/", "layout"); // el interruptor de facturación cambia el menú de toda la app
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

// ---------------------------------------------------------------------------
// Estructura: sedes, unidades, áreas, centros de costo y categorías
// ---------------------------------------------------------------------------

const si = (f: FormData, k: string) => f.get(k) === "on";

async function guardarEstructura(f: FormData, entidad: string, fn: (u: UsuarioSesion, id: string) => Promise<string>, ok: string): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    const id = str(f, "id");
    const nuevoId = await fn(u, id);
    await auditar(prisma, { entidad, entidadId: nuevoId, usuarioId: u.id, accion: id ? `Editó ${entidad.toLowerCase()}` : `Creó ${entidad.toLowerCase()}` });
  }, ok);
  revalidatePath("/admin/estructura");
  return r;
}

export async function sedeAction(_: Resultado, f: FormData): Promise<Resultado> {
  return guardarEstructura(f, "Sede", async (_u, id) => {
    const data = { nombre: str(f, "nombre"), tipo: (str(f, "tipo") || "BASE") as TipoSede, direccion: str(f, "direccion") || null, activa: si(f, "activa") };
    if (!data.nombre) throw new ErrorNegocio("El nombre es obligatorio.");
    return (id ? await prisma.sede.update({ where: { id }, data }) : await prisma.sede.create({ data })).id;
  }, "Sede guardada.");
}

export async function unidadAction(_: Resultado, f: FormData): Promise<Resultado> {
  return guardarEstructura(f, "UnidadMovil", async (_u, id) => {
    const data = {
      codigo: str(f, "codigo").toUpperCase(), dominio: str(f, "dominio").toUpperCase().replace(/[\s-]/g, ""), tipo: str(f, "tipo") as TipoUnidad,
      sedeId: str(f, "sedeId"), estado: (str(f, "estado") || "OPERATIVA") as EstadoUnidad,
      marca: str(f, "marca") || null, modelo: str(f, "modelo") || null, anio: num(f, "anio"),
    };
    if (data.anio !== null && (!Number.isInteger(data.anio) || data.anio < 1950 || data.anio > new Date().getFullYear() + 1)) throw new ErrorNegocio("El año no es válido.");
    if (!data.codigo || !data.dominio || !data.tipo || !data.sedeId) throw new ErrorNegocio("Código, patente, tipo y sede son obligatorios.");
    return (id ? await prisma.unidadMovil.update({ where: { id }, data }) : await prisma.unidadMovil.create({ data })).id;
  }, "Unidad guardada.");
}

export async function areaAction(_: Resultado, f: FormData): Promise<Resultado> {
  return guardarEstructura(f, "Area", async (_u, id) => {
    let gerencia = (str(f, "gerencia") || "GERENTE_OPERACIONES") as Rol;
    if (!(gerencia in GERENCIA_AREA)) throw new ErrorNegocio("Gerencia no válida.");
    const padreId = str(f, "padreId") || null;
    if (padreId) {
      // Un sector forma parte de un área (no de otro sector) y depende de la misma gerencia que su área.
      const padre = await prisma.area.findUnique({ where: { id: padreId } });
      if (!padre || padre.padreId) throw new ErrorNegocio("Elegí un área (no un sector) para el sector.");
      if (padre.id === id) throw new ErrorNegocio("Un área no puede ser sector de sí misma.");
      if (id && (await prisma.area.count({ where: { padreId: id } }))) throw new ErrorNegocio("Esta área tiene sectores: no puede pasar a ser sector de otra.");
      gerencia = padre.gerencia;
    }
    const data = { nombre: str(f, "nombre"), padreId, jefeId: str(f, "jefeId") || null, gerencia, activa: si(f, "activa") };
    if (!data.nombre) throw new ErrorNegocio("El nombre es obligatorio.");
    const guardada = id ? await prisma.area.update({ where: { id }, data }) : await prisma.area.create({ data });
    if (!padreId) await prisma.area.updateMany({ where: { padreId: guardada.id }, data: { gerencia } }); // los sectores siguen a su área
    return guardada.id;
  }, "Guardado. El jefe y la gerencia rigen para las solicitudes que se envíen desde ahora.");
}

export async function centroCostoAction(_: Resultado, f: FormData): Promise<Resultado> {
  return guardarEstructura(f, "CentroCosto", async (_u, id) => {
    const data = {
      codigo: str(f, "codigo").toUpperCase(), nombre: str(f, "nombre"), areaId: str(f, "areaId"), sedeId: str(f, "sedeId") || null,
      responsableId: str(f, "responsableId") || null, activo: si(f, "activo"),
    };
    if (!data.codigo || !data.nombre || !data.areaId) throw new ErrorNegocio("Código, nombre y área son obligatorios.");
    return (id ? await prisma.centroCosto.update({ where: { id }, data }) : await prisma.centroCosto.create({ data })).id;
  }, "Centro de costo guardado.");
}

export async function categoriaAction(_: Resultado, f: FormData): Promise<Resultado> {
  return guardarEstructura(f, "Categoria", async (_u, id) => {
    const data = { nombre: str(f, "nombre"), padreId: str(f, "padreId") || null, esCritica: si(f, "esCritica"), exigeLote: si(f, "exigeLote"), esServicio: si(f, "esServicio") };
    if (!data.nombre) throw new ErrorNegocio("El nombre es obligatorio.");
    if (id && data.padreId === id) throw new ErrorNegocio("Una categoría no puede ser padre de sí misma.");
    if (data.padreId && (await prisma.categoria.findUnique({ where: { id: data.padreId } }))?.padreId)
      throw new ErrorNegocio("El grupo tiene que ser una categoría principal: las subcategorías no pueden tener subcategorías.");
    return (id ? await prisma.categoria.update({ where: { id }, data }) : await prisma.categoria.create({ data })).id;
  }, "Categoría guardada.");
}

export async function fusionarCategoriaAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    exigeAdmin(u);
    const origenId = str(f, "origenId"), destinoId = str(f, "destinoId");
    if (!origenId || !destinoId) throw new ErrorNegocio("Elegí la categoría a fusionar y en cuál.");
    await prisma.$transaction((tx) => fusionarCategoria(tx, origenId, destinoId, u.id));
  }, "Categorías fusionadas: todo lo de la primera pasó a la segunda.");
  revalidatePath("/admin/estructura");
  return r;
}
