#!/usr/bin/env node
// INS.02: provedor simulado do Cloudflare Turnstile, para a stack local (DT-EE-20).
//
// A registration-public local, sem nada configurado, confere o token em
// http://host.docker.internal:57399/siteverify. Os testes de Edge sobem este servidor sozinhos; para usar a
// página à mão, ou no E2E:
//   node supabase/tests/edge/turnstile-stub.mjs [porta]
//
// O token diz o que responder: stubToken({ action: 'identify' }) é aceito uma vez, em localhost. Campos:
// success, hostname, action, codes (error-codes), status (HTTP), body (corpo cru).
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

export const STUB_PORT = 57399

export const stubToken = (answer) => Buffer.from(JSON.stringify({ nonce: randomUUID(), ...answer })).toString('base64url')

export function startStub(port = STUB_PORT) {
  const used = new Set()
  const calls = []
  const server = createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) text += chunk
    const sent = JSON.parse(text)
    calls.push(sent)
    let want = null
    try { want = JSON.parse(Buffer.from(sent.response, 'base64url').toString()) } catch { /* token que não é daqui */ }
    const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body) }
    if (!want) return reply(200, JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }))
    if (want.status || want.body) return reply(want.status ?? 200, want.body ?? '{}')
    if (want.success === false) return reply(200, JSON.stringify({ success: false, 'error-codes': want.codes ?? ['invalid-input-response'] }))
    if (used.has(sent.response)) return reply(200, JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }))
    used.add(sent.response)
    reply(200, JSON.stringify({ success: true, 'error-codes': [], hostname: want.hostname ?? 'localhost', action: want.action }))
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '0.0.0.0', () => resolve({ calls, stop: () => new Promise((done) => { server.close(done); server.closeAllConnections() }) }))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || STUB_PORT
  await startStub(port)
  console.log(`Turnstile simulado em http://localhost:${port}/siteverify`)
}
