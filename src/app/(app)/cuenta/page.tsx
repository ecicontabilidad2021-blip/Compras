import Link from "next/link";
import { requireUsuario } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { cambiarPasswordAction } from "@/app/actions/auth";

export default async function Cuenta() {
  const u = await requireUsuario();
  return (
    <>
      <PageHeader title="Mi contraseña" />
      <ActionForm action={cambiarPasswordAction} className="card max-w-md space-y-3" resetOnOk mostrarOk>
        <p className="text-sm text-slate-600">Entrás como <b>{u.email}</b>. Si te dieron una contraseña inicial, cambiala por una que sólo sepas vos.</p>
        <div><label className="label">Contraseña actual</label><input name="actual" type="password" className="input" required autoComplete="current-password" /></div>
        <div><label className="label">Nueva contraseña (mínimo 8 caracteres)</label><input name="nueva" type="password" minLength={8} className="input" required autoComplete="new-password" /></div>
        <div><label className="label">Repetí la nueva contraseña</label><input name="repetir" type="password" minLength={8} className="input" required autoComplete="new-password" /></div>
        <Submit>Cambiar contraseña</Submit>
      </ActionForm>
      <p className="mt-4 text-sm text-slate-600">Los avisos por email se configuran en <Link href="/notificaciones" className="text-brand-700 underline">Notificaciones</Link>.</p>
    </>
  );
}
