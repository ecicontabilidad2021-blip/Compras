import { Nav, type NavItem } from "@/components/Nav";
import { requireUsuario, tieneRol, sedesVisibles } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logout } from "../actions/auth";
import { aprobacionesPendientesDe } from "@/lib/consultas";
import { facturacionActiva } from "@/lib/parametros";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUsuario();
  const [noLeidas, pendientes] = await Promise.all([
    prisma.notificacion.count({ where: { usuarioId: u.id, leida: false } }),
    aprobacionesPendientesDe(u).then((x) => x.length),
  ]);
  const sedes = sedesVisibles(u);
  const porRecibir = tieneRol(u, "DEPOSITO", "ADMIN")
    ? await prisma.ordenCompra.count({ where: { estado: { in: ["EMITIDA", "ENVIADA", "RECIBIDA_PARCIAL"] }, ...(sedes ? { sedeEntregaId: { in: sedes } } : {}) } })
    : 0;
  const alertasStock = await prisma.stockLote.count({
    where: { cantidad: { gt: 0 }, lote: { vencimiento: { lte: new Date(Date.now() + 30 * 86_400_000) } }, ...(sedes ? { sedeId: { in: sedes } } : {}) },
  });
  const items: NavItem[] = [
    { href: "/", label: "Inicio" },
    { href: "/solicitudes", label: "Solicitudes" },
    { href: "/aprobaciones", label: "Aprobaciones", badge: pendientes },
  ];
  if (u.roles.some((r) => r.rol === "COMPRAS" || r.rol === "ADMIN")) {
    const aCotizar = await prisma.solicitud.count({ where: { estado: { in: ["APROBADA", "COMPRA_CRITICA", "EN_COTIZACION"] } } });
    items.push({ href: "/presupuestos", label: "Presupuestos", badge: aCotizar });
  }
  if (tieneRol(u, "COMPRAS", "ADMIN", "TESORERIA", "GERENTE_AF", "DIRECCION", "GERENTE_OPERACIONES", "DEPOSITO")) items.push({ href: "/ordenes", label: "Órdenes de compra" });
  if (tieneRol(u, "DEPOSITO", "ADMIN")) items.push({ href: "/recepciones", label: "Recepciones", badge: porRecibir });
  const conFacturas = await facturacionActiva();
  const facturasPend = conFacturas && tieneRol(u, "TESORERIA", "GERENTE_AF", "ADMIN")
    ? await prisma.factura.count({
        where: tieneRol(u, "GERENTE_AF", "ADMIN")
          ? { OR: [{ estadoControl: "CON_DIFERENCIAS" }, { estadoPago: { in: ["PENDIENTE", "PROGRAMADA"] }, fechaEstimadaPago: { lt: new Date() } }] }
          : { estadoPago: { in: ["PENDIENTE", "PROGRAMADA"] }, fechaEstimadaPago: { lt: new Date() } },
      })
    : 0;
  if (conFacturas && tieneRol(u, "TESORERIA", "GERENTE_AF", "COMPRAS", "ADMIN")) items.push({ href: "/facturas", label: "Facturas y pagos", badge: facturasPend });
  items.push({ href: "/stock", label: "Stock", badge: alertasStock });
  items.push({ href: "/proveedores", label: "Proveedores" }, { href: "/catalogo", label: "Catálogo" });
  if (tieneRol(u, "COMPRAS", "ADMIN", "TESORERIA", "GERENTE_AF", "DIRECCION", "GERENTE_OPERACIONES")) items.push({ href: "/dashboard", label: "Dashboard" }, { href: "/reportes", label: "Reportes" });
  if (tieneRol(u, "ADMIN")) items.push({ href: "/admin", label: "Administración" });
  return (
    <div className="min-h-screen">
      <Nav items={items} usuario={u.nombre} cargo={u.cargo} noLeidas={noLeidas} logout={logout} />
      <div className="lg:pl-60"><main className="mx-auto max-w-7xl p-4 lg:p-8">{children}</main></div>
    </div>
  );
}
