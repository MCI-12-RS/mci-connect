// A ordem da conclusão (DT-EE-13), sem saber de banco nem de Auth: cada passo é
// uma porta, e a falha em qualquer um é testada no Vitest.
import type { CheckResult } from './contract.ts'

export interface ConcludePorts {
  /** Confere tudo no banco, sem gravar. Lança a recusa. */
  check(): Promise<CheckResult>
  /** Cria a conta da pessoa, ou reaproveita a que tem o mesmo id. Devolve se criou agora. */
  ensureAccount(name: string): Promise<boolean>
  /** Grava a senha inicial e a marca de troca. A senha que já existe não é erro. */
  setInitialPassword(): Promise<void>
  /** Liga a conta e desliga a marca. Devolve se outra chamada já tinha concluído. */
  conclude(): Promise<boolean>
  /** Apaga a conta, só se a pessoa continua em consolidação. */
  discardAccount(): Promise<void>
}

/** A pessoa já está concluída com este líder? Na dúvida, não: vale a falha original. */
async function alreadyConcluded(ports: ConcludePorts): Promise<boolean> {
  try {
    return (await ports.check()).status === 'concluded'
  } catch {
    return false
  }
}

/**
 * Conclui e devolve se era repetição. Nunca sobra conta de quem continua em
 * consolidação: a criada nesta chamada é desfeita, e a reaproveitada fica para
 * a chamada que a criou. A falha sem resposta (o banco concluiu e a resposta se
 * perdeu) termina como sucesso, pela nova conferência.
 */
export async function concludeConsolidation(ports: ConcludePorts): Promise<{ replayed: boolean }> {
  const { status, name } = await ports.check()
  if (status === 'concluded') return { replayed: true }

  let created = false
  try {
    created = await ports.ensureAccount(name)
    await ports.setInitialPassword()
    return { replayed: await ports.conclude() }
  } catch (error) {
    if (created) await ports.discardAccount()
    if (await alreadyConcluded(ports)) return { replayed: true }
    throw error
  }
}
