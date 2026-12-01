"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { Resultado } from "@/lib/actions";

export function Submit({ children, className = "btn-primary", confirmar }: { children: React.ReactNode; className?: string; confirmar?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirmar && !window.confirm(confirmar)) e.preventDefault();
      }}
    >
      {pending ? "Procesando…" : children}
    </button>
  );
}

type Accion = (prev: Resultado, f: FormData) => Promise<Resultado>;

/** Formulario con server action que muestra el error o el mensaje de éxito. */
export function ActionForm({
  action, children, className, resetOnOk, mostrarOk,
}: { action: Accion; children: React.ReactNode; className?: string; resetOnOk?: boolean; mostrarOk?: boolean }) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnOk) ref.current?.reset();
  }, [state, resetOnOk]);
  return (
    <form
      ref={ref}
      className={className}
      // Se envía a mano para que React no limpie los campos cuando la acción devuelve un error.
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const data = new FormData(e.currentTarget, submitter);
        startTransition(() => formAction(data));
      }}
    >
      {state?.error && <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</div>}
      {mostrarOk && state?.ok && <div className="mb-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.ok}</div>}
      {children}
    </form>
  );
}
