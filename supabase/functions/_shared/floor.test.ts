// Vitest (o Deno não é usado nesta máquina). E1.04: RN-07, DT-07; INS.02: DT-EE-19.
import { describe, expect, it, vi } from 'vitest'
import { waitForFloor } from './floor.ts'
import { isWellFormedText } from './text.ts'

describe('waitForFloor', () => {
  it('espera só o que falta', async () => {
    const sleep = vi.fn(async () => undefined)
    await waitForFloor(1000, () => 1200, sleep)
    expect(sleep).toHaveBeenCalledWith(500)
    await waitForFloor(1000, () => 1700, sleep)
    expect(sleep).toHaveBeenCalledTimes(1)
  })
})

describe('isWellFormedText', () => {
  it('recusa o que o banco não guarda', () => {
    expect(['Ana', 'João 🎉', ''].map(isWellFormedText)).toEqual([true, true, true])
    expect(['a\u0000b', '\ud83d', '\udc00x'].map(isWellFormedText)).toEqual([false, false, false])
  })
})
