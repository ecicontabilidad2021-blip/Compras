// Plantilla HTML simple y compatible con clientes de correo (tablas y estilos en línea).
import { getParametro } from "./parametros";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type Seccion = { titulo: string; items: { texto: string; detalle?: string; url?: string | null }[] };

export async function plantillaEmail(d: {
  titulo: string;
  saludo?: string | null;
  parrafos?: string[];
  secciones?: Seccion[];
  boton?: { texto: string; url: string } | null;
  pie?: string;
}): Promise<{ html: string; text: string }> {
  const empresa = await getParametro("EMPRESA_NOMBRE").catch(() => "Compras");
  const pie = d.pie ?? "Este es un aviso automático del sistema de compras. Podés elegir qué emails recibir en Notificaciones → Preferencias.";
  const nombre = d.saludo ? d.saludo.split(" ").find((p) => !/\.$/.test(p)) ?? d.saludo : null;
  const parr = (d.parrafos ?? []).map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join("");
  const secs = (d.secciones ?? [])
    .map((s) => `
      <h3 style="margin:20px 0 8px;font-size:15px;color:#0f172a">${esc(s.titulo)} <span style="color:#64748b;font-weight:normal">(${s.items.length})</span></h3>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
        ${s.items.map((i) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-size:14px">
          ${i.url ? `<a href="${esc(i.url)}" style="color:#008c32;text-decoration:none">${esc(i.texto)}</a>` : esc(i.texto)}
          ${i.detalle ? `<div style="color:#64748b;font-size:12px">${esc(i.detalle)}</div>` : ""}
        </td></tr>`).join("")}
      </table>`)
    .join("");
  const boton = d.boton
    ? `<p style="margin:20px 0"><a href="${esc(d.boton.url)}" style="display:inline-block;background:#008c32;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold">${esc(d.boton.texto)}</a></p>`
    : "";
  const html = `<!DOCTYPE html><html lang="es"><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0"><tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden">
      <tr><td style="background:#005f22;border-bottom:4px solid #ff7832;color:#ffffff;padding:14px 24px;font-size:14px">${esc(empresa)} · Compras</td></tr>
      <tr><td style="padding:24px;font-size:14px;line-height:1.5">
        <h2 style="margin:0 0 16px;font-size:18px">${esc(d.titulo)}</h2>
        ${nombre ? `<p style="margin:0 0 12px">Hola, ${esc(nombre)}:</p>` : ""}
        ${parr}${secs}${boton}
      </td></tr>
      <tr><td style="padding:14px 24px;background:#f8fafc;color:#64748b;font-size:12px">${esc(pie)}</td></tr>
    </table>
  </td></tr></table></body></html>`;
  const text = [
    d.titulo, "", nombre ? `Hola, ${nombre}:` : null, ...(d.parrafos ?? []),
    ...(d.secciones ?? []).flatMap((s) => ["", `${s.titulo} (${s.items.length})`, ...s.items.map((i) => `- ${i.texto}${i.detalle ? ` (${i.detalle})` : ""}${i.url ? ` ${i.url}` : ""}`)]),
    d.boton ? `\n${d.boton.texto}: ${d.boton.url}` : null, "", pie,
  ].filter((x) => x !== null).join("\n");
  return { html, text };
}
