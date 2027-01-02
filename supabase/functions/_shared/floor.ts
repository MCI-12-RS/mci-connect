// Piso de tempo das respostas que não podem dizer, pela demora, o que aconteceu:
// as falhas da `sign-in` (E1.04, RN-07 e DT-07) e a identificação e o envio da
// `registration-public` (INS.02, DT-EE-19).
//
// Módulo puro (sem Deno nem import remoto), testado pelo Vitest.

/** Piso das respostas, contado da chegada do pedido. */
export const FAILURE_FLOOR_MS = 700

/** Quanto falta para o piso. */
export function remainingFloorMs(startedAt: number, now: number, floorMs: number = FAILURE_FLOOR_MS): number {
  return Math.max(0, startedAt + floorMs - now)
}

/** Espera até o piso, contado de `startedAt` (relógio de `performance.now()`). */
export async function waitForFloor(
  startedAt: number,
  now: () => number = () => performance.now(),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  const remaining = remainingFloorMs(startedAt, now())
  if (remaining > 0) await sleep(remaining)
}
