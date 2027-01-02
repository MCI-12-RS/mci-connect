// Envio da imagem de uma escola ou de um evento (INS.02; ESC-40, EVT-04 e
// DT-EE-29 do spec docs/specs/escolas-e-eventos.md, no repositório apps-mci). É a
// única que grava no bucket public-images. O contrato está em lib/contract.ts.
//
// Fluxo:
// 1. JWT (`auth.getUser`) e `entity_image_authorize`, com a sessão de quem envia:
//    o portão e a permissão de gerenciar escolas ou eventos.
// 2. O arquivo, com teto de 2 MB: formato pela assinatura, medidas lidas dos
//    bytes e metadados removidos (lib/image.ts).
// 3. `entity_image_register` (chave secreta) grava o envio e sorteia o caminho, e
//    só então o arquivo vai para o bucket. Se o envio falhar, ninguém conhece o
//    caminho, e a limpeza apaga o registro e o que houver dele.
// 4. Depois de responder, a limpeza das órfãs de mais de 24 horas: o banco marca
//    e devolve os caminhos, a função apaga os arquivos e confirma. Se parar no
//    meio, a próxima continua.
//
// Salvar a escola ou o evento com o caminho devolvido é outra chamada, da tela.
//
// Logs: só o resultado, o tempo e um código interno. Nunca o token, o caminho, o
// conteúdo nem a mensagem de erro do banco ou do Storage.
//
// `verify_jwt = false` no config.toml, como a `create-user-admin`: o JWT é
// conferido aqui dentro, com as chaves antigas e as novas.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2"
import { HttpError } from '../_shared/app-error.ts'
import { isHostedSupabaseUrl, resolveServiceKey } from '../_shared/env.ts'
import { bearerToken, jsonReply, preflight, readBodyBytes } from '../_shared/http.ts'
import { clientOptions } from '../_shared/upstream.ts'
import {
  authorizeErrorToHttp,
  imageSize,
  imageTooLarge,
  imageType,
  invalidRequest,
  readKind,
  serverError,
  unauthenticated,
} from './lib/contract.ts'
import { CONTENT_TYPES, MAX_IMAGE_BYTES, readImage, sizeProblem } from './lib/image.ts'

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined

const BUCKET = 'public-images'
/** O nome é aleatório e o arquivo nunca muda: pode ficar guardado no navegador. */
const CACHE_SECONDS = '31536000'

function log(result: string, startedAt: number, code?: string): void {
  console.log(JSON.stringify({
    fn: 'entity-image', result, ms: Math.round(performance.now() - startedAt), ...(code ? { code } : {}),
  }))
}

/** Falha de um passo: só o passo vai para o log, e a resposta é a genérica. */
function stepFailure(step: string): HttpError {
  console.error('entity-image: falha no passo', step)
  return serverError()
}

/** Apaga as órfãs. Nunca lança: a resposta já foi dada, e a próxima limpeza continua. */
async function sweep(admin: SupabaseClient): Promise<void> {
  try {
    const { data: paths, error } = await admin.rpc('entity_image_orphans_claim')
    if (error) throw new Error('claim')
    if (!Array.isArray(paths) || paths.length === 0) return
    const { error: removeError } = await admin.storage.from(BUCKET).remove(paths)
    if (removeError) throw new Error('remove')
    const { error: doneError } = await admin.rpc('entity_image_orphans_done', { _paths: paths })
    if (doneError) throw new Error('done')
  } catch {
    console.error('entity-image: falha na limpeza')
  }
}

async function handle(req: Request): Promise<{ image: { path: string; width: number; height: number } }> {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = resolveServiceKey({
    secretKeysJson: Deno.env.get('SUPABASE_SECRET_KEYS'),
    serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    hosted: isHostedSupabaseUrl(url),
  })
  if (!url || !serviceKey) throw stepFailure('config')
  const kind = readKind(req.url)
  if (!kind) throw invalidRequest()

  const token = bearerToken(req.headers)
  if (!token) throw unauthenticated()
  const admin = createClient(url, serviceKey, clientOptions())
  const { data: user, error: userError } = await admin.auth.getUser(token)
  if (userError || !user.user) throw unauthenticated()
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', clientOptions(token))
  const { data: memberId, error: authorizeError } = await asCaller.rpc('entity_image_authorize', { _kind: kind })
  if (authorizeError) throw authorizeErrorToHttp(authorizeError)

  const body = await readBodyBytes(req, MAX_IMAGE_BYTES)
  if (body.kind === 'too_large') throw imageTooLarge()
  const image = readImage(body.bytes)
  if (!image) throw imageType()
  const problem = sizeProblem(image)
  if (problem) throw imageSize(problem, image)

  const { data: path, error: registerError } = await admin.rpc('entity_image_register', {
    _kind: kind, _format: image.format, _member_id: memberId,
  })
  if (registerError || typeof path !== 'string') throw stepFailure('register')
  const { error: uploadError } = await admin.storage.from(BUCKET).upload(path, image.bytes, {
    contentType: CONTENT_TYPES[image.format],
    cacheControl: CACHE_SECONDS,
    upsert: false,
  })
  if (uploadError) throw stepFailure('upload')

  const cleaning = sweep(admin)
  if (typeof EdgeRuntime === 'undefined') await cleaning
  else EdgeRuntime.waitUntil(cleaning)
  return { image: { path, width: image.width, height: image.height } }
}

serve(async (req) => {
  const startedAt = performance.now()
  if (req.method === 'OPTIONS') return preflight()
  try {
    if (req.method !== 'POST') throw invalidRequest(405)
    const reply = await handle(req)
    log('ok', startedAt)
    return jsonReply(200, reply)
  } catch (error) {
    const http = error instanceof HttpError ? error : serverError()
    log('refused', startedAt, error instanceof HttpError ? http.code : 'unexpected')
    return jsonReply(http.status, http.body())
  }
})
