// Leitura e limpeza da imagem enviada (INS.02; PAD-EE-B, ESC-40, EVT-04 e
// DT-EE-29 do spec docs/specs/escolas-e-eventos.md, no repositório apps-mci).
//
// Módulo puro (sem Deno nem import remoto), testado pelo Vitest.
//
// O formato vem da assinatura do arquivo, e as medidas, dos bytes: o nome, o tipo
// e as medidas que a tela informar não são lidos. A limpeza não recomprime: copia
// só os blocos que desenham a imagem (lista fechada por formato), e ficam de fora
// EXIF, XMP, IPTC, comentários, miniaturas, quadros de animação e tudo o que
// vier depois do fim da imagem. Esses blocos podem trazer a localização, o
// aparelho ou outra foto.
//
// Foto JPEG girada: a rotação mora no EXIF. As medidas são as da imagem como
// aparece, e um EXIF novo, só com a marca de rotação, entra no lugar do antigo.

export const MAX_IMAGE_BYTES = 2_097_152
export const MIN_WIDTH = 1280
export const MIN_HEIGHT = 720
/** Lado máximo: um arquivo pequeno pode abrir uma imagem que esgota a memória do celular. */
export const MAX_SIDE = 8192
const RATIO = 16 / 9
const RATIO_TOLERANCE = 0.01

export type ImageFormat = 'jpeg' | 'png' | 'webp'

export const CONTENT_TYPES: Readonly<Record<ImageFormat, string>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export interface CleanImage {
  format: ImageFormat
  /** Medidas da imagem como aparece (com a rotação). */
  width: number
  height: number
  /** O arquivo sem metadados. */
  bytes: Uint8Array
}

const ascii = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0))

function startsWith(bytes: Uint8Array, at: number, text: string): boolean {
  if (at + text.length > bytes.length) return false
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false
  return true
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

// --- JPEG -------------------------------------------------------------------

const SOI = 0xd8
const EOI = 0xd9
const SOS = 0xda
const isRestart = (marker: number): boolean => marker >= 0xd0 && marker <= 0xd7
const isFrame = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
/** Tabelas e cabeçalhos de quadro: tudo de 0xC0 a 0xDF. Os APPn têm regra própria; o resto sai. */
const isDrawing = (marker: number): boolean => marker >= 0xc0 && marker <= 0xdf

/** A rotação do EXIF (1 a 8) num bloco APP1; 1 se não houver ou não der para ler. */
function exifOrientation(segment: Uint8Array): number {
  const TIFF = 10 // marcador (2), tamanho (2) e "Exif\0\0" (6)
  if (!startsWith(segment, 4, 'Exif\0\0') || segment.length < TIFF + 14) return 1
  const view = viewOf(segment)
  const little = startsWith(segment, TIFF, 'II')
  if (!little && !startsWith(segment, TIFF, 'MM')) return 1
  const directory = TIFF + view.getUint32(TIFF + 4, little)
  if (directory + 2 > segment.length) return 1
  const count = view.getUint16(directory, little)
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12
    if (entry + 12 > segment.length) return 1
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

/** Um APP1 só com a marca de rotação. */
const orientationSegment = (orientation: number): Uint8Array =>
  Uint8Array.from([
    0xff, 0xe1, 0x00, 0x22, ...ascii('Exif\0\0'), ...ascii('MM'), 0x00, 0x2a, 0, 0, 0, 8,
    0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0,
  ])

/** O APP0 padrão, sem a miniatura. */
function plainJfif(segment: Uint8Array): Uint8Array {
  const out = segment.slice(0, 18)
  out[2] = 0
  out[3] = 16
  out[16] = 0
  out[17] = 0
  return out
}

/** O fim dos dados comprimidos que começam em `from`: a posição do próximo marcador, ou -1. */
function scanEnd(bytes: Uint8Array, from: number): number {
  for (let i = from; i + 1 < bytes.length; i++) {
    if (bytes[i] !== 0xff) continue
    const next = bytes[i + 1]
    if (next !== 0x00 && next !== 0xff && !isRestart(next)) return i
  }
  return -1
}

function cleanJpeg(bytes: Uint8Array): CleanImage | null {
  const view = viewOf(bytes)
  const kept: Uint8Array[] = []
  let jfif: Uint8Array | null = null
  let orientation = 1
  let frame: { width: number; height: number } | null = null
  let scans = 0
  let at = 2

  for (;;) {
    while (at + 1 < bytes.length && bytes[at] === 0xff && bytes[at + 1] === 0xff) at++ // preenchimento
    if (at + 1 >= bytes.length || bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    if (marker === EOI) break
    if (at + 4 > bytes.length) return null
    const end = at + 2 + view.getUint16(at + 2)
    if (end < at + 4 || end > bytes.length) return null
    const segment = bytes.subarray(at, end)

    if (marker === 0xe0) {
      if (!jfif && segment.length >= 18 && startsWith(segment, 4, 'JFIF\0')) jfif = plainJfif(segment)
    } else if (marker === 0xe1) {
      if (orientation === 1) orientation = exifOrientation(segment)
    } else if (marker === 0xe2) {
      if (startsWith(segment, 4, 'ICC_PROFILE\0')) kept.push(segment) // as cores
    } else if (marker === 0xee) {
      if (segment.length === 16 && startsWith(segment, 4, 'Adobe')) kept.push(segment) // idem
    } else if (isDrawing(marker)) {
      if (marker === SOI || isRestart(marker)) return null
      if (isFrame(marker)) {
        if (frame || segment.length < 9) return null
        frame = { height: view.getUint16(at + 5), width: view.getUint16(at + 7) }
      }
      kept.push(segment)
    }

    at = end
    if (marker === SOS) {
      const stop = scanEnd(bytes, end)
      if (!frame || stop < 0) return null
      kept.push(bytes.subarray(end, stop))
      scans++
      at = stop
    }
  }
  if (!frame || scans === 0) return null

  const sideways = orientation >= 5
  return {
    format: 'jpeg',
    width: sideways ? frame.height : frame.width,
    height: sideways ? frame.width : frame.height,
    bytes: concat([
      Uint8Array.of(0xff, SOI),
      ...(jfif ? [jfif] : []),
      ...(orientation === 1 ? [] : [orientationSegment(orientation)]),
      ...kept,
      Uint8Array.of(0xff, EOI),
    ]),
  }
}

// --- PNG --------------------------------------------------------------------

const PNG_SIGNATURE = '\x89PNG\r\n\x1a\n'
/** Os blocos que desenham. Sem os da animação, fica a imagem principal, parada. */
const PNG_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'cICP', 'pHYs'])

function cleanPng(bytes: Uint8Array): CleanImage | null {
  const view = viewOf(bytes)
  const kept: Uint8Array[] = [bytes.subarray(0, 8)]
  let size: { width: number; height: number } | null = null
  let hasData = false
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at)
    const end = at + 12 + length
    if (end > bytes.length) return null
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    if (!size) {
      if (type !== 'IHDR' || length !== 13) return null
      size = { width: view.getUint32(at + 8), height: view.getUint32(at + 12) }
    } else if (type === 'IHDR') {
      return null
    }
    if (type === 'IDAT') hasData = true
    if (PNG_CHUNKS.has(type)) kept.push(bytes.subarray(at, end))
    if (type === 'IEND') return hasData ? { format: 'png', ...size, bytes: concat(kept) } : null
    at = end
  }
  return null
}

// --- WebP -------------------------------------------------------------------

const WEBP_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP'])
const WEBP_ANIMATED = 0x02
const WEBP_METADATA = 0x04 | 0x08 // XMP e EXIF

function cleanWebp(bytes: Uint8Array): CleanImage | null {
  const view = viewOf(bytes)
  const fileEnd = 8 + view.getUint32(4, true)
  if (fileEnd > bytes.length) return null
  const kept: Uint8Array[] = []
  let canvas: { width: number; height: number } | null = null
  let size: { width: number; height: number } | null = null

  for (let at = 12; at + 8 <= fileEnd;) {
    const type = String.fromCharCode(...bytes.subarray(at, at + 4))
    const length = view.getUint32(at + 4, true)
    const end = at + 8 + length
    if (end > fileEnd) return null
    const data = at + 8
    // Cópia com o preenchimento zerado: o tamanho ímpar ocupa um byte a mais.
    const chunk = new Uint8Array(8 + length + (length % 2))
    chunk.set(bytes.subarray(at, end))

    if (type === 'VP8X') {
      if (canvas || kept.length > 0 || length < 10 || (bytes[data] & WEBP_ANIMATED) !== 0) return null
      chunk[8] &= ~WEBP_METADATA
      canvas = {
        width: 1 + (view.getUint32(data + 4, true) & 0xffffff),
        height: 1 + (view.getUint16(data + 7, true) | (bytes[data + 9] << 16)),
      }
    } else if (type === 'VP8 ') {
      if (size || length < 10 || bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) return null
      size = { width: view.getUint16(data + 6, true) & 0x3fff, height: view.getUint16(data + 8, true) & 0x3fff }
    } else if (type === 'VP8L') {
      if (size || length < 5 || bytes[data] !== 0x2f) return null
      const packed = view.getUint32(data + 1, true)
      size = { width: 1 + (packed & 0x3fff), height: 1 + ((packed >>> 14) & 0x3fff) }
    }
    if (WEBP_CHUNKS.has(type)) kept.push(chunk)
    at = end + (length % 2)
  }
  if (!size || (canvas && (canvas.width !== size.width || canvas.height !== size.height))) return null

  const out = concat([ascii('RIFF\0\0\0\0WEBP'), ...kept])
  viewOf(out).setUint32(4, out.length - 8, true)
  return { format: 'webp', ...size, bytes: out }
}

// --- As regras --------------------------------------------------------------

/** A imagem limpa, ou null se o arquivo não é um JPEG, PNG ou WebP inteiro e parado. */
export function readImage(bytes: Uint8Array): CleanImage | null {
  let image: CleanImage | null = null
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === SOI && bytes[2] === 0xff) image = cleanJpeg(bytes)
  else if (startsWith(bytes, 0, PNG_SIGNATURE)) image = cleanPng(bytes)
  else if (bytes.length > 20 && startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) image = cleanWebp(bytes)
  return image && image.width > 0 && image.height > 0 ? image : null
}

export type SizeProblem = 'image_ratio' | 'image_too_small' | 'image_too_big'

/** 16:9 com 1% de tolerância, no mínimo 1280×720. */
export function sizeProblem({ width, height }: { width: number; height: number }): SizeProblem | null {
  if (Math.abs(width / height / RATIO - 1) > RATIO_TOLERANCE) return 'image_ratio'
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return 'image_too_small'
  return Math.max(width, height) > MAX_SIDE ? 'image_too_big' : null
}
