// Vitest (o Deno não é usado nesta máquina). INS.02: PAD-EE-B, ESC-40, EVT-04, DT-EE-29.
// As imagens de supabase/tests/fixtures/images são desenhos gerados, com EXIF, GPS, XMP e comentários
// inventados, todos com a palavra "Secret" para a busca.
import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { type CleanImage, readImage, sizeProblem } from './image.ts'

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(`supabase/tests/fixtures/images/${name}`))
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1')
const join = (...parts: (Uint8Array | number[] | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => Buffer.from(typeof part === 'string' ? Buffer.from(part, 'latin1') : part))))
function read(bytes: Uint8Array): CleanImage {
  const image = readImage(bytes)
  if (!image) throw new Error('imagem recusada')
  return image
}
const size = (bytes: Uint8Array) => {
  const { format, width, height } = read(bytes)
  return [format, width, height]
}

describe('readImage', () => {
  it.each([
    ['gps.jpg', ['jpeg', 1280, 720]],
    ['gps.png', ['png', 1280, 720]],
    ['gps.webp', ['webp', 1280, 720]],
    ['square.jpg', ['jpeg', 1000, 1000]],
  ])('%s: o formato e as medidas vêm dos bytes', (name, expected) => {
    expect(size(fixture(name))).toEqual(expected)
  })

  it.each(['gps.jpg', 'gps.png', 'gps.webp', 'rotated.jpg'])('%s: sai sem metadados', (name) => {
    const original = fixture(name)
    expect(text(original)).toContain('Secret')
    const { bytes } = read(original)
    expect(text(bytes)).not.toMatch(/Secret|GPS|eXIf|EXIF|XMP|xmp|tEXt|iTXt/)
    expect(bytes.length).toBeLessThan(original.length)
    // Limpar de novo não muda nada
    expect(text(read(bytes).bytes)).toBe(text(bytes))
  })

  it('o perfil de cores fica', () => {
    expect(text(read(fixture('gps.jpg')).bytes)).toContain('ICC_PROFILE')
    expect(text(read(fixture('gps.webp')).bytes)).toContain('ICCP')
  })

  it('o WebP sai sem as marcas de EXIF e XMP e com o tamanho certo', () => {
    const { bytes } = read(fixture('gps.webp'))
    expect(text(bytes.subarray(12, 16))).toBe('VP8X')
    expect(bytes[20] & 0x0c).toBe(0)
    expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(bytes.length - 8)
  })

  describe('foto girada', () => {
    it('mede como aparece e guarda só a marca de rotação', () => {
      const image = read(fixture('rotated.jpg'))
      expect([image.width, image.height]).toEqual([1280, 720])
      const at = text(image.bytes).indexOf('Exif')
      expect(image.bytes[at - 1]).toBe(0x22) // um bloco de 34 bytes: cabe só a marca
      expect(text(image.bytes).lastIndexOf('Exif')).toBe(at)
    })
    it('sem rotação, não sobra EXIF nenhum', () => {
      expect(text(read(fixture('gps.jpg')).bytes)).not.toContain('Exif')
    })
    it('EXIF ilegível conta como sem rotação', () => {
      const broken = fixture('rotated.jpg')
      const at = text(broken).indexOf('Exif')
      broken.fill(0xee, at + 10, at + 14) // o endereço do diretório, fora do bloco
      expect(size(broken)).toEqual(['jpeg', 720, 1280])
    })
  })

  it('o que vem depois do fim da imagem sai', () => {
    for (const name of ['gps.jpg', 'gps.png', 'gps.webp']) {
      expect(text(read(join(fixture(name), 'OutraFotoSecreta')).bytes)).toBe(text(read(fixture(name)).bytes))
    }
  })

  it('a miniatura do JFIF sai', () => {
    const plain = fixture('square.jpg')
    const jfif = [0xff, 0xe0, 0x00, 0x13, ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 1, 1, 9, 9, 9]
    const clean = read(join([0xff, 0xd8], jfif, plain.subarray(20))).bytes
    expect(text(clean)).toBe(text(read(plain).bytes))
  })

  it('PNG animado fica parado', () => {
    const png = fixture('gps.png')
    const at = text(png).indexOf('IDAT') - 4
    const control = [0, 0, 0, 8, ...Buffer.from('acTL'), 0, 0, 0, 2, 0, 0, 0, 0, 1, 2, 3, 4]
    expect(text(read(join(png.subarray(0, at), control, png.subarray(at))).bytes)).toBe(text(read(png).bytes))
  })

  it.each<[string, () => Uint8Array]>([
    ['vazio', () => new Uint8Array(0)],
    ['GIF', () => join('GIF89a', new Uint8Array(64))],
    ['página HTML', () => join('<!doctype html><script>alert(1)</script>')],
    ['SVG', () => join('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>')],
    ['só a assinatura JPEG', () => join([0xff, 0xd8, 0xff])],
    ['JPEG cortado', () => fixture('gps.jpg').slice(0, 3000)],
    ['PNG cortado', () => fixture('gps.png').slice(0, -20)],
    ['WebP cortado', () => fixture('gps.webp').slice(0, -20)],
    ['só a assinatura WebP', () => join('RIFF', [4, 0, 0, 0], 'WEBP', new Uint8Array(20))],
    ['PNG sem imagem', () => { const png = fixture('gps.png'); return join(png.subarray(0, 33), png.subarray(-12)) }],
    ['WebP animado', () => { const webp = fixture('gps.webp'); webp[20] |= 0x02; return webp }],
    ['WebP com medidas que não batem', () => { const webp = fixture('gps.webp'); webp[24] = 1; return webp }],
  ])('recusa: %s', (_, make) => {
    expect(readImage(make())).toBeNull()
  })

  it('nunca lança, com qualquer corte ou byte trocado', () => {
    let seed = 7
    const next = (max: number) => (seed = (seed * 16807) % 2147483647) % max
    for (const name of ['gps.jpg', 'rotated.jpg', 'gps.png', 'gps.webp']) {
      const original = fixture(name)
      for (let i = 0; i < 1500; i++) {
        const bytes = original.slice(0, i % 3 === 0 ? next(original.length) : original.length)
        for (let k = 0; k < 4; k++) if (bytes.length > 0) bytes[next(Math.min(bytes.length, 900))] = next(256)
        expect(() => readImage(bytes)).not.toThrow()
      }
    }
  })

  it('WebP sem perda', () => {
    // VP8L: 1 byte de assinatura e 14 bits para cada lado, menos 1
    const packed = (1920 - 1) | ((1080 - 1) << 14)
    const data = [0x2f, packed & 255, (packed >>> 8) & 255, (packed >>> 16) & 255, (packed >>> 24) & 255, 0]
    const chunk = [...Buffer.from('VP8L'), data.length, 0, 0, 0, ...data]
    expect(size(join('RIFF', [4 + chunk.length, 0, 0, 0], 'WEBP', chunk))).toEqual(['webp', 1920, 1080])
  })

  it('lê as medidas de um PNG qualquer', () => {
    const block = (type: string, data: Uint8Array) => {
      const head = Buffer.alloc(8)
      head.writeUInt32BE(data.length)
      head.write(type, 4, 'latin1')
      return join(head, data, [0, 0, 0, 0])
    }
    const header = Buffer.alloc(13)
    header.writeUInt32BE(3840)
    header.writeUInt32BE(2160, 4)
    const png = join('\x89PNG\r\n\x1a\n', block('IHDR', header), block('IDAT', deflateSync(Buffer.alloc(8))), block('IEND', new Uint8Array(0)))
    expect(size(png)).toEqual(['png', 3840, 2160])
  })
})

describe('sizeProblem', () => {
  it.each([
    [1280, 720, null],
    [1920, 1080, null],
    [1290, 720, null], // +0,8%
    [1293, 720, 'image_ratio'], // +1,02%
    [1280, 727, null], // -0,97%
    [1280, 728, 'image_ratio'], // -1,1%
    [1500, 1400, 'image_ratio'],
    [1350, 810, 'image_ratio'], // 15:9
    [1000, 1000, 'image_ratio'],
    [720, 1280, 'image_ratio'],
    [1279, 720, 'image_too_small'],
    [1280, 719, 'image_too_small'],
    [1264, 711, 'image_too_small'],
    [8192, 4608, null],
    [9600, 5400, 'image_too_big'],
  ])('%i×%i: %s', (width, height, expected) => {
    expect(sizeProblem({ width, height })).toBe(expected)
  })
})
