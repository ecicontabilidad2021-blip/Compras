import { ActionForm, Submit } from "@/components/forms";
import { login } from "../actions/auth";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-sky-800 to-slate-900 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-2xl font-bold text-white">+</div>
          <h1 className="text-xl font-bold">Compras</h1>
          <p className="text-sm text-slate-500">ECI Emergencias Médicas</p>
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
