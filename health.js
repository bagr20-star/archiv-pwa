// Read only the main Apple Health XML stream, never extract ZIP entries to disk.
const types = new Map(
  Object.entries({
    BodyMass: 'Hmotnost',
    Height: 'Výška',
    BodyMassIndex: 'BMI',
    BodyFatPercentage: 'Tělesný tuk',
    BloodPressureSystolic: 'Systolický tlak',
    BloodPressureDiastolic: 'Diastolický tlak',
    HeartRate: 'Tepová frekvence',
    RestingHeartRate: 'Klidový tep',
    BloodGlucose: 'Glykémie',
    OxygenSaturation: 'Saturace kyslíkem',
    BodyTemperature: 'Tělesná teplota',
    RespiratoryRate: 'Dechová frekvence',
  }),
)
async function xmlStream(file) {
  if (!/\.zip$/i.test(file.name)) return file.stream()
  const fail = () => {
    throw Error('ZIP nelze načíst. Rozbalte ho v Souborech a vyberte hlavní XML export ze Zdraví.')
  }
  const part = async (pos, len) => new DataView(await file.slice(pos, pos + len).arrayBuffer())
  const tail = await part(Math.max(0, file.size - 65557), 65557)
  let pos = tail.byteLength - 22
  while (pos >= 0 && tail.getUint32(pos, true) !== 0x06054b50) pos--
  if (pos < 0) fail()
  const size = tail.getUint32(pos + 12, true),
    offset = tail.getUint32(pos + 16, true)
  if (size > 24 * 1024 * 1024 || offset + size > file.size) fail()
  const dir = await part(offset, size)
  const files = []
  for (let j = 0; j + 46 <= size; ) {
    if (dir.getUint32(j, true) !== 0x02014b50) fail()
    const nameLength = dir.getUint16(j + 28, true)
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, j + 46, nameLength))
    if (/\.xml$/i.test(name) && !/cda|__MACOSX/i.test(name))
      files.push({
        name,
        len: dir.getUint32(j + 20, true),
        original: dir.getUint32(j + 24, true),
        method: dir.getUint16(j + 10, true),
        start: dir.getUint32(j + 42, true),
      })
    j += 46 + nameLength + dir.getUint16(j + 30, true) + dir.getUint16(j + 32, true)
  }
  const entry =
    files.find((f) => /(^|\/)export\.xml$/i.test(f.name)) || files.sort((a, b) => b.original - a.original)[0]
  if (!entry) fail()
  const header = await part(entry.start, 30)
  if (header.getUint32(0, true) !== 0x04034b50) fail()
  const start = entry.start + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  if (start + entry.len > file.size || entry.original > 2147483648) fail()
  const source = file.slice(start, start + entry.len).stream()
  if (entry.method === 0) return source
  if (entry.method === 8)
    try {
      return source.pipeThrough(new DecompressionStream('deflate-raw'))
    } catch {
      fail()
    }
  fail()
}
export async function healthSamples(file, progress = () => {}) {
  const reader = (await xmlStream(file)).getReader()
  const decoder = new TextDecoder(),
    values = new Map()
  let tail = '',
    size = 0,
    header = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > 2147483648) throw Error('XML je větší než 2 GB.')
      progress(Math.ceil(size / 1048576))
      const chunk = tail + decoder.decode(value, { stream: true })
      if (chunk.includes('<HealthData')) header = true
      const end = chunk.lastIndexOf('>')
      tail = chunk.slice(end + 1).slice(-65536)
      for (const match of chunk.slice(0, end + 1).matchAll(/<Record\s+([^<>]+)>/g)) {
        const line = match[1]
        const key = line.match(/\btype="HKQuantityTypeIdentifier([A-Za-z]+)"/)?.[1]
        if (!types.has(key)) continue
        const val = line.match(/\bvalue="(-?[\d.]+)"/)?.[1]
        const when = line.match(/\bstartDate="([^"]+)"/)?.[1] || ''
        const unit = line.match(/\bunit="([^"]{1,32})"/)?.[1]
        const at = Date.parse(when.replace(' ', 'T').replace(/ ([+-]\d\d)(\d\d)$/, '$1:$2'))
        if (!Number.isFinite(at) || !Number.isFinite(Number(val)) || !unit || values.get(key)?.at >= at)
          continue
        values.set(key, { key, name: types.get(key), at, value: val, unit })
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!header || !values.size)
    throw Error('Nebyla nalezena podporovaná měření. Vyberte hlavní export ze Zdraví.')
  return [...values.values()].sort((a, b) => b.at - a.at)
}
