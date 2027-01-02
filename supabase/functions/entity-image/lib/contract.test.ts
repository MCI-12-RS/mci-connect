// Vitest (o Deno não é usado nesta máquina). INS.02: PAD-EE-B, DT-EE-29.
import { describe, expect, it } from 'vitest'
import { authorizeErrorToHttp, imageSize, readKind } from './contract.ts'

it('readKind', () => {
  const at = (query: string) => readKind(`http://kong:8000/entity-image${query}`)
  expect([at('?kind=school'), at('?kind=event'), at(''), at('?kind='), at('?kind=class')]).toEqual(['school', 'event', null, null, null])
})

it('a recusa diz a regra e as medidas da imagem', () => {
  const error = imageSize('image_ratio', { width: 1000, height: 1000 })
  expect(error.status).toBe(422)
  expect(error.body()).toEqual({
    error: 'A imagem precisa ter proporção 16:9. A sua tem 1000×1000.', code: 'image_ratio', width: 1000, height: 1000,
  })
  expect(imageSize('image_too_small', { width: 640, height: 360 }).message).toBe('A imagem precisa ter no mínimo 1280×720. A sua tem 640×360.')
})

describe('authorizeErrorToHttp', () => {
  it('sem permissão, portão e erro inesperado', () => {
    expect(authorizeErrorToHttp({ code: '42501', message: 'x' })).toMatchObject({ status: 403, code: 'forbidden' })
    expect(authorizeErrorToHttp({ code: '42501', hint: 'app_error', details: '{"code":"session_ended"}', message: 'm' }))
      .toMatchObject({ status: 403, code: 'session_ended' })
    expect(authorizeErrorToHttp({ code: '57014', message: 'segredo' }).body())
      .toEqual({ error: 'Não foi possível enviar a imagem. Tente de novo.', code: 'server_error' })
  })
})
