import { useEffect, useState } from "react";

/** O bloqueio por muitas tentativas: os minutos à vista, até o tempo passar. */
export function useLockout() {
  const [until, setUntil] = useState<{ minutes: number } | null>(null);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => setUntil(null), until.minutes * 60_000);
    return () => clearTimeout(timer);
  }, [until]);
  return { lockedMinutes: until?.minutes ?? null, lock: (minutes: number) => setUntil({ minutes }) };
}
