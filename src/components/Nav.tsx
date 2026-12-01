"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export type NavItem = { href: string; label: string; badge?: number };

export function Nav({ items, usuario, cargo, noLeidas, logout }: { items: NavItem[]; usuario: string; cargo: string | null; noLeidas: number; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const activo = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const links = (
    <nav className="flex flex-col gap-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          onClick={() => setOpen(false)}
          className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium ${activo(i.href) ? "bg-sky-700 text-white" : "text-slate-200 hover:bg-slate-800"}`}
        >
          {i.label}
          {!!i.badge && <span className="rounded-full bg-red-500 px-2 text-xs text-white">{i.badge}</span>}
        </Link>
      ))}
    </nav>
  );
  const pie = (
    <div className="border-t border-slate-700 pt-3 text-xs text-slate-300">
      <div className="font-semibold text-white">{usuario}</div>
      <div>{cargo}</div>
      <Link href="/cuenta" onClick={() => setOpen(false)} className="mt-2 block text-sky-300 hover:underline">Mi contraseña</Link>
      <form action={logout}><button className="mt-1 text-sky-300 hover:underline">Cerrar sesión</button></form>
    </div>
  );
  const titulo = (
    <Link href="/" className="flex items-center gap-2 font-bold text-white">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-red-600">+</span> Compras
    </Link>
  );
  return (
    <>
      {/* Barra superior en celular */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-slate-900 px-4 py-3 lg:hidden">
        {titulo}
        <div className="flex items-center gap-3">
          <Link href="/notificaciones" className="relative text-white" aria-label="Notificaciones">
            🔔{noLeidas > 0 && <span className="absolute -right-2 -top-1 rounded-full bg-red-500 px-1 text-[10px]">{noLeidas}</span>}
          </Link>
          <button onClick={() => setOpen(!open)} className="rounded border border-slate-600 px-2 py-1 text-white" aria-label="Menú">☰</button>
        </div>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col gap-4 bg-slate-900 p-4" onClick={(e) => e.stopPropagation()}>
            {titulo}
            {links}
            <div className="mt-auto">{pie}</div>
          </aside>
        </div>
      )}
      {/* Lateral en escritorio */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-4 bg-slate-900 p-4 lg:flex">
        <div className="flex items-center justify-between">
          {titulo}
          <Link href="/notificaciones" className="relative text-white" aria-label="Notificaciones">
            🔔{noLeidas > 0 && <span className="absolute -right-2 -top-1 rounded-full bg-red-500 px-1 text-[10px]">{noLeidas}</span>}
          </Link>
        </div>
        {links}
        <div className="mt-auto">{pie}</div>
      </aside>
    </>
  );
}
