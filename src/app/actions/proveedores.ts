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
    const data = {
      razonSocial: str(f, "razonSocial"), nombreFantasia: str(f, "nombreFantasia") || null, cuit,
      condicionIva: str(f, "condicionIva") as CondicionIva, domicilio: str(f, "domicilio") || null, localidad: str(f, "localidad") || null,
      emailOC: str(f, "emailOC") || null, telefono: str(f, "telefono") || null, condicionPago: str(f, "condicionPago") || null,
      esFarmacia: f.get("esFarmacia") === "on", observaciones: str(f, "observaciones") || null,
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
    const [pl, ca, pr] = ["plazos", "calidad", "precio"].map((k) => num(f, k) ?? 0);
    if ([pl, ca, pr].some((x) => x < 1 || x > 5)) throw new ErrorNegocio("Los puntajes van de 1 a 5.");
    const resultado = str(f, "resultado") as EstadoProveedor;
    const antes = await prisma.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
    await prisma.$transaction([
      prisma.evaluacionProveedor.create({
        data: { proveedorId, periodo: str(f, "periodo"), plazos: pl, calidad: ca, precio: pr, puntaje: Math.round(((pl + ca + pr) / 3) * 100) / 100, resultado, comite: str(f, "comite") || null, observaciones: str(f, "observaciones") || null },
      }),
      prisma.proveedor.update({ where: { id: proveedorId }, data: { estado: resultado } }),
    ]);
    await auditar(prisma, { entidad: "Proveedor", entidadId: proveedorId, usuarioId: u.id, accion: `Evaluación ${str(f, "periodo")} del comité (RI-12)`, estadoAnterior: antes.estado, estadoNuevo: resultado });
  }, "Evaluación registrada.");
  revalidatePath(`/proveedores/${proveedorId}`);
  return r;
}
