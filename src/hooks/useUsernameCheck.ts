"use client";

import { useEffect, useRef, useState } from "react";
import { checkUsername, type UsernameStatus } from "@/actions/auth";

export type UsernameCheck = { kind: "idle" } | { kind: "checking" } | ({ kind: "done" } & UsernameStatus);

/** Espera depois da última tecla antes de perguntar ao servidor. */
const DEBOUNCE_MS = 400;

/**
 * Checagem ao vivo de nome de usuário (cadastro e campo "mypfp.me/seu-nome" da página inicial).
 * Só informa: o servidor decide de novo na hora de criar a conta. `initial` (vindo da página inicial)
 * é checado uma vez ao montar. `normalize` limpa o texto antes de guardar e checar.
 */
export function useUsernameCheck(initial = "", normalize: (raw: string) => string = (v) => v) {
  const [value, setValue] = useState(initial);
  const [state, setState] = useState<UsernameCheck>(() =>
    initial.trim().length >= 3 ? { kind: "checking" } : { kind: "idle" },
  );
  const latest = useRef(initial.trim());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const schedule = (v: string, delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await checkUsername(v);
      // Respostas fora de ordem (digitação rápida) são ignoradas.
      if (latest.current === v) setState({ kind: "done", ...res });
    }, delay);
  };

  useEffect(() => {
    if (latest.current.length >= 3) schedule(latest.current, 0);
    return () => clearTimeout(timer.current);
    // Roda uma vez, ao montar (schedule só usa refs e setState estáveis).
  }, []);

  const onChange = (raw: string) => {
    const next = normalize(raw);
    setValue(next);
    const v = next.trim();
    latest.current = v;
    clearTimeout(timer.current);
    if (v.length < 3) {
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "checking" });
    schedule(v, DEBOUNCE_MS);
  };

  return { value, state, onChange };
}
