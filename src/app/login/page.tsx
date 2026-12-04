import Image from "next/image";
import { ActionForm, Submit } from "@/components/forms";
import { login } from "../actions/auth";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-600 to-brand-900 p-4">
      <div className="w-full max-w-sm rounded-2xl border-t-8 border-accent-500 bg-white p-6 shadow-xl">
        <div className="mb-6 text-center">
          <Image src="/logo-emergencias.png" alt="ECI Emergencias" width={600} height={338} priority className="mx-auto mb-4 h-20 w-auto" />
          <h1 className="text-xl font-bold text-brand-800">Sistema de Compras</h1>
        </div>
        <ActionForm action={login} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Contraseña</label>
            <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <Submit className="btn-primary w-full">Ingresar</Submit>
        </ActionForm>
        <p className="mt-4 text-center text-xs text-slate-400">Datos de prueba: compras@eci.test / compras123</p>
      </div>
    </main>
  );
}
