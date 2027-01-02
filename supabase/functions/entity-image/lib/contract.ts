// Contrato HTTP da função `entity-image` (INS.02; ESC-40, EVT-04, PAD-EE-B e
// DT-EE-29 do spec docs/specs/escolas-e-eventos.md, no repositório apps-mci).
//
// Módulo puro (sem Deno nem import remoto), testado pelo Vitest.
//
// POST /entity-image?kind=school|event, com a sessão em `Authorization: Bearer`,
// a chave pública em `apikey` e, no corpo, os bytes do arquivo (sem formulário).
// Respostas (sempre com `Cache-Control: no-store`):
//   200 { image: { path, width, height } }   `path` vai em `_image_path` da save_school ou save_church_event;
//                                            a imagem abre em /storage/v1/object/public/public-images/<path>
//   400 { error, code: 'invalid_request' }   sem o tipo; 405 também
//   401 { error, code: 'unauthenticated' }
//   403 { error, code }                      forbidden e os códigos do portão
//   413 { error, code: 'image_too_large' }   mais de 2 MB
//   422 { error, code: 'image_type' }        não é JPEG, PNG ou WebP, está incompleta ou é WebP animado
//   422 { error, code, width, height }       image_ratio, image_too_small, image_too_big
//   500 { error, code: 'server_error' }
import { type DbError, gateErrorToHttp, HttpError } from '../../_shared/app-error.ts'
import { MAX_SIDE, MIN_HEIGHT, MIN_WIDTH, type SizeProblem } from './image.ts'

export type ImageKind = 'school' | 'event'

export const unauthenticated = (): HttpError => new HttpError(401, 'Não autenticado.', 'unauthenticated')
export const serverError = (): HttpError =>
  new HttpError(500, 'Não foi possível enviar a imagem. Tente de novo.', 'server_error')
export const invalidRequest = (status = 400): HttpError =>
  new HttpError(status, 'Não foi possível ler o pedido enviado. Recarregue a página e tente de novo.', 'invalid_request')
export const imageTooLarge = (): HttpError =>
  new HttpError(413, 'A imagem pode ter no máximo 2 MB.', 'image_too_large')
export const imageType = (): HttpError =>
  new HttpError(422, 'Não foi possível ler a imagem. Envie um arquivo JPEG, PNG ou WebP, sem animação.', 'image_type')

/** O tipo, do endereço do pedido. */
export function readKind(url: string): ImageKind | null {
  const kind = new URL(url).searchParams.get('kind')
  return kind === 'school' || kind === 'event' ? kind : null
}

const SIZE_RULES: Readonly<Record<SizeProblem, string>> = {
  image_ratio: 'A imagem precisa ter proporção 16:9.',
  image_too_small: `A imagem precisa ter no mínimo ${MIN_WIDTH}×${MIN_HEIGHT}.`,
  image_too_big: `A imagem pode ter no máximo ${MAX_SIDE} pontos de lado.`,
}

/** A recusa das medidas, com as da imagem enviada (PAD-EE-B). */
export const imageSize = (problem: SizeProblem, { width, height }: { width: number; height: number }): HttpError =>
  new HttpError(422, `${SIZE_RULES[problem]} A sua tem ${width}×${height}.`, problem, { width, height })

/** Erro da conferência de permissão → resposta. Erro inesperado: 500 genérico. */
export function authorizeErrorToHttp(error: DbError): HttpError {
  const gate = gateErrorToHttp(error)
  if (gate) return gate
  return error.code === '42501' ? new HttpError(403, 'Você não tem permissão para esta ação.', 'forbidden') : serverError()
}
