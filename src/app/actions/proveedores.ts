"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuario, tieneRol, type UsuarioSesion } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { auditar } from "@/lib/auditoria";
import { ErrorNegocio } from "@/lib/solicitudes";
import { cuitValido, parseDate } from "@/lib/format";
import type { CondicionIva, EstadoProveedor } from "@prisma/client";
import { CALIFICACION, CRITERIOS_DESEMPENO, CRITERIOS_INICIAL, calificacionDesempeno, calificacionInicial, periodoValido, sumar } from "@/lib/evaluacion";

function exige(u: UsuarioSesion) {
  if (!tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF")) throw new ErrorNegocio("Sin permiso para editar proveedores.");
}

export async function guardarProveedorAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let id = str(f, "id");
  const r = await ejecutar(async () => {
    exige(u);
    const cuit = str(f, "cuit").replace(/\D/g, "");
    if (!cuitValido(cuit)) throw new ErrorNegocio("El CUIT no es válido (revisá el dígito verificador).");
    if (!str(f, "razonSocial")) throw new ErrorNegocio("La razón social es obligatoria.");
    const anio = num(f, "anioAlta");
    if (anio !== null && (!Number.isInteger(anio) || anio < 1900 || anio > new Date().getFullYear())) throw new ErrorNegocio("El año de alta no es válido.");
    const data = {
      razonSocial: str(f, "razonSocial"), nombreFantasia: str(f, "nombreFantasia") || null, cuit,
      condicionIva: str(f, "condicionIva") as CondicionIva, domicilio: str(f, "domicilio") || null, localidad: str(f, "localidad") || null,
      codigoPostal: str(f, "codigoPostal") || null, fax: str(f, "fax") || null,
      emailOC: str(f, "emailOC") || null, telefono: str(f, "telefono") || null, condicionPago: str(f, "condicionPago") || null,
      esFarmacia: f.get("esFarmacia") === "on", observaciones: str(f, "observaciones") || null,
      esCritico: f.get("esCritico") === "on", anioAlta: num(f, "anioAlta"),
      categorias: { set: f.getAll("categoriaId").map((c) => ({ id: String(c) })) },
    };
    const estado = str(f, "estado") as EstadoProveedor;
    if (id) {
      const antes = await prisma.proveedor.findUniqueOrThrow({ where: { id } });
      await prisma.proveedor.update({ where: { id }, data: { ...data, estado } });
      await auditar(prisma, { entidad: "Proveedor", entidadId: id, usuarioId: u.id, accion: "Editó el proveedor", estadoAnterior: antes.estado, estadoNuevo: estado });
    } else {
      const p = await prisma.proveedor.create({ data: { ...data, estado: estado || "POTENCIAL", categorias: { connect: data.categorias.set } } });
      id = p.id;
      await auditar(prisma, { entidad: "Proveedor", entidadId: id, usuarioId: u.id, accion: "Dio de alta el proveedor", estadoNuevo: p.estado });
    }
  }, "Proveedor guardado.");
  if (r?.error) return r;
  revalidatePath(`/proveedores/${id}`);
  if (!str(f, "id")) redirect(`/proveedores/${id}`);
  return r;
}

export async function contactoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const proveedorId = str(f, "proveedorId");
  const r = await ejecutar(async () => {
    exige(u);
    if (str(f, "borrar")) return void (await prisma.contactoProveedor.delete({ where: { id: str(f, "borrar") } }));
    if (!str(f, "nombre")) throw new ErrorNegocio("Indicá el nombre del contacto.");
    await prisma.contactoProveedor.create({ data: { proveedorId, nombre: str(f, "nombre"), cargo: str(f, "cargo") || null, telefono: str(f, "telefono") || null, email: str(f, "email") || null } });
  }, "Guardado.");
  revalidatePath(`/proveedores/${proveedorId}`);
  return r;
}

export async function documentoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const proveedorId = str(f, "proveedorId");
  const r = await ejecutar(async () => {
    exige(u);
    if (str(f, "borrar")) {
      await prisma.documentoProveedor.delete({ where: { id: str(f, "borrar") } });
      await auditar(prisma, { entidad: "Proveedor", entidadId: proveedorId, usuarioId: u.id, accion: "Quitó un documento" });
      return;
    }
    if (!str(f, "tipo")) throw new ErrorNegocio("Indicá el tipo de documento.");
    await prisma.documentoProveedor.create({ data: { proveedorId, tipo: str(f, "tipo"), numero: str(f, "numero") || null, venceEl: parseDate(str(f, "venceEl")) } });
    await auditar(prisma, { entidad: "Proveedor", entidadId: proveedorId, usuarioId: u.id, accion: `Cargó el documento ${str(f, "tipo")}` });
  }, "Guardado.");
  revalidatePath(`/proveedores/${proveedorId}`);
  return r;
}

export async function evaluacionAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const proveedorId = str(f, "proveedorId");
  const r = await ejecutar(async () => {
    exige(u);
    const tipo = str(f, "tipo") === "INICIAL" ? "INICIAL" : "DESEMPENO";
    const periodo = str(f, "periodo").toUpperCase();
    if (!periodoValido(periodo)) throw new ErrorNegocio("El período tiene que ser un semestre, por ejemplo 2026-S1.");
    const criterios = tipo === "INICIAL" ? CRITERIOS_INICIAL : CRITERIOS_DESEMPENO;
    const valores = Object.fromEntries(criterios.map((c) => [c.clave, num(f, `c_${c.clave}`)]));
    const { total, error } = sumar(criterios, valores);
    if (error) throw new ErrorNegocio(error);
    const calificacion = tipo === "INICIAL" ? calificacionInicial(total) : calificacionDesempeno(total);
    const resultado = (str(f, "resultado") || null) as EstadoProveedor | null;
    const antes = await prisma.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
    const data = {
      fecha: new Date(), criterios: valores, total, calificacion, resultado,
      requiereVisita: tipo === "INICIAL" ? f.get("requiereVisita") === "on" : null,
      comite: str(f, "comite") || null, observaciones: str(f, "observaciones") || null,
    };
    await prisma.$transaction([
      prisma.evaluacionProveedor.upsert({
        where: { proveedorId_tipo_periodo: { proveedorId, tipo, periodo } },
        update: data, create: { ...data, proveedorId, tipo, periodo },
      }),
      ...(resultado ? [prisma.proveedor.update({ where: { id: proveedorId }, data: { estado: resultado } })] : []),
    ]);
    await auditar(prisma, {
      entidad: "Proveedor", entidadId: proveedorId, usuarioId: u.id,
      accion: `Evaluación ${tipo === "INICIAL" ? "inicial" : "de desempeño"} ${periodo} (RI-12): ${total} puntos, ${CALIFICACION[calificacion]}`,
      estadoAnterior: antes.estado, estadoNuevo: resultado ?? antes.estado, detalle: valores,
    });
  }, "Evaluación registrada.");
  revalidatePath(`/proveedores/${proveedorId}`);
  revalidatePath("/proveedores/evaluaciones");
  return r;
}
