// CON.01 (GER-07, DT-EE-13): a falha em cada passo, a repetição e a conta que nunca sobra.
import { describe, expect, it, vi } from 'vitest'
import { concludeConsolidation, type ConcludePorts } from './flow.ts'

const failure = new Error('passo')

/** Portas em que tudo dá certo; cada teste troca o que precisa. */
function ports(overrides: Partial<ConcludePorts> = {}) {
  return {
    check: vi.fn<ConcludePorts['check']>().mockResolvedValue({ status: 'ready', name: 'Ana Lima' }),
    ensureAccount: vi.fn<ConcludePorts['ensureAccount']>().mockResolvedValue(true),
    setInitialPassword: vi.fn<ConcludePorts['setInitialPassword']>().mockResolvedValue(),
    conclude: vi.fn<ConcludePorts['conclude']>().mockResolvedValue(false),
    discardAccount: vi.fn<ConcludePorts['discardAccount']>().mockResolvedValue(),
    ...overrides,
  }
}

describe('concludeConsolidation', () => {
  it('conclui na ordem: conferência, conta com o nome, senha e gravação', async () => {
    const p = ports()
    await expect(concludeConsolidation(p)).resolves.toEqual({ replayed: false })
    expect(p.ensureAccount).toHaveBeenCalledWith('Ana Lima')
    const order = [p.check, p.ensureAccount, p.setInitialPassword, p.conclude].map((f) => vi.mocked(f).mock.invocationCallOrder[0])
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(p.discardAccount).not.toHaveBeenCalled()
  })

  it('já concluída: repetição, sem tocar na conta', async () => {
    const p = ports({ check: vi.fn().mockResolvedValue({ status: 'concluded', name: 'Ana Lima' }) })
    await expect(concludeConsolidation(p)).resolves.toEqual({ replayed: true })
    expect(p.ensureAccount).not.toHaveBeenCalled()
  })

  it('a conferência recusa: nenhuma conta é criada nem desfeita', async () => {
    const p = ports({ check: vi.fn().mockRejectedValue(failure) })
    await expect(concludeConsolidation(p)).rejects.toBe(failure)
    expect(p.ensureAccount).not.toHaveBeenCalled()
    expect(p.discardAccount).not.toHaveBeenCalled()
  })

  it('a conta falha: nada a desfazer', async () => {
    const p = ports({ ensureAccount: vi.fn().mockRejectedValue(failure) })
    await expect(concludeConsolidation(p)).rejects.toBe(failure)
    expect(p.discardAccount).not.toHaveBeenCalled()
    expect(p.conclude).not.toHaveBeenCalled()
  })

  it.each(['setInitialPassword', 'conclude'] as const)('%s falha: a conta criada agora é desfeita e o erro original sai', async (step) => {
    const p = ports({ [step]: vi.fn().mockRejectedValue(failure) })
    await expect(concludeConsolidation(p)).rejects.toBe(failure)
    expect(p.discardAccount).toHaveBeenCalledTimes(1)
  })

  it.each(['setInitialPassword', 'conclude'] as const)('%s falha com a conta reaproveitada: ela fica', async (step) => {
    const p = ports({ ensureAccount: vi.fn().mockResolvedValue(false), [step]: vi.fn().mockRejectedValue(failure) })
    await expect(concludeConsolidation(p)).rejects.toBe(failure)
    expect(p.discardAccount).not.toHaveBeenCalled()
  })

  it('a resposta se perdeu depois de gravar: a nova conferência vê a conclusão e a chamada termina bem', async () => {
    const check = vi.fn<ConcludePorts['check']>()
      .mockResolvedValueOnce({ status: 'ready', name: 'Ana Lima' })
      .mockResolvedValueOnce({ status: 'concluded', name: 'Ana Lima' })
    await expect(concludeConsolidation(ports({ check, conclude: vi.fn().mockRejectedValue(failure) }))).resolves.toEqual({ replayed: true })
  })

  it('outra chamada concluiu antes, com o mesmo líder: repetição', async () => {
    await expect(concludeConsolidation(ports({ conclude: vi.fn().mockResolvedValue(true) }))).resolves.toEqual({ replayed: true })
  })

  it('a nova conferência também falha: sai o erro original', async () => {
    const check = vi.fn<ConcludePorts['check']>()
      .mockResolvedValueOnce({ status: 'ready', name: 'Ana Lima' })
      .mockRejectedValueOnce(new Error('segunda'))
    await expect(concludeConsolidation(ports({ check, conclude: vi.fn().mockRejectedValue(failure) }))).rejects.toBe(failure)
  })
})
