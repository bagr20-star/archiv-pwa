export const uid = () => crypto.randomUUID()
export const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
export const pad = (n) => String(n).padStart(2, '0')
export const date = (d = new Date()) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const profile = (fields) => ({
  id: uid(),
  docs: [],
  meds: [],
  contacts: [],
  tasks: [],
  visits: [],
  history: [],
  reports: [],
  ...fields,
})
const num = (s) => Number(s.replace(',', '.'))
function iso(m) {
  if (!m) return ''
  const stamp = m[3] + '-' + pad(m[2]) + '-' + pad(m[1])
  return date(new Date(stamp + 'T12:00')) === stamp ? stamp : ''
}
export function analyze(text, source, previous = [], overrideDate = '') {
  const lines = text
    .split(/\n/)
    .map((x) => x.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
  const body = lines.join('\n')
  const title = lines.find((x) => !/^(fiktivní test|strana \d|testovací dokument)/i.test(x)) || source
  const category = /laboratorní výsledky/i.test(body)
    ? 'Laboratoř'
    : /propouštěcí/i.test(body)
      ? 'Propouštěcí zpráva'
      : /objednání na/i.test(body)
        ? 'Objednání'
        : /kardiolog/i.test(body)
          ? 'Kardiologie'
          : /pohotovost/i.test(body)
            ? 'Pohotovost'
            : 'Lékařská zpráva'
  const when =
    overrideDate ||
    iso(body.match(/(?:datum(?: vyšetření| odběru)?|odběr)[: ]+\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i)) ||
    date()
  const doc = {
    id: uid(),
    source,
    title,
    category,
    when,
    created: Date.now(),
    text,
    items: [],
    labs: [],
    allergies: [],
    drugs: [],
    contacts: [],
    files: [],
  }
  function add(kind, name, detail = '', extra = {}) {
    if (!doc.items.some((i) => i.kind === kind && i.name === name && i.detail === detail))
      doc.items.push({ id: uid(), kind, name, detail, ...extra })
  }
  const doctor = lines.find((x) => /^(?:MUDr|MDDr|prof\.|doc\.)/i.test(x))
  const phone = body.match(/(?:tel(?:efon)?\.?|mobil)[: ]+((?:\+420 )?[\d ]{9,14})/i)?.[1]?.trim() || ''
  const email = body.match(/[\w.+-]+@[\w.-]+\.[a-z]+/i)?.[0] || ''
  if (doctor || phone || email)
    add('contact', doctor || title, [title, phone, email].filter(Boolean).join(' · '), {
      phone,
      email,
      facility: title,
    })
  for (const line of lines) {
    const lab = line.match(
      /^([\p{L}\d +/()-]{2,45}?)\s*:?\s+(\d+(?:[.,]\d+)?)\s+(\S+)\s+\(?(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)/u,
    )
    if (lab && !doc.labs.some((l) => l.name === lab[1])) {
      const [, name, value, unit, low, high] = lab
      const l = {
        kind: 'laboratory',
        name,
        value,
        unit,
        numericValue: num(value),
        referenceMin: num(low),
        referenceMax: num(high),
        observedAt: when,
      }
      doc.labs.push(l)
      if (l.numericValue < l.referenceMin || l.numericValue > l.referenceMax)
        add('alert', name + ' mimo uvedené rozmezí', line)
      if (l.referenceMax > 0 && l.numericValue > 100 * l.referenceMax)
        add('alert', 'Možná chyba rozpoznání hodnoty', line)
      const old = previous
        .filter((d) => d.when <= when)
        .sort((a, b) => b.when.localeCompare(a.when))
        .flatMap((d) => d.labs)
        .find((x) => fold(x.name) === fold(name))
      if (old && old.unit !== unit) add('alert', 'Odlišné jednotky · ' + name, old.unit + ' / ' + unit)
      else if (old && old.numericValue > 0 && Math.abs(l.numericValue / old.numericValue - 1) >= 0.5)
        add('alert', 'Výrazná změna · ' + name, old.value + ' → ' + value + ' ' + unit)
      continue
    }
    const allergy = line.match(/^alergie\s*:\s*(.+)/i)
    if (allergy && !/^(neg|neuv|žád|bez |neud|nezn)/i.test(allergy[1]))
      doc.allergies.push(
        ...allergy[1]
          .split(/[,;]/)
          .map((a) => a.trim())
          .filter(Boolean),
      )
    const med = line.match(
      /^(?:medikace:?\s*|léky?:?\s*|[-•]\s*)?([\p{L}][\p{L}\d-]*(?: [\p{L}-]+){0,2})\s+(\d+(?:[.,]\d+)?\s*(?:mg|µg|μg|mcg|g|ml))\b(.*)/iu,
    )
    if (med) {
      const [, name, strength, tail] = med
      const notes = tail.replace(/^[:, ]+/, '')
      doc.drugs.push({ name, strength })
      add('med', name, line, { strength, notes })
      const old = previous
        .flatMap((d) => d.drugs)
        .find(
          (x) =>
            fold(x.name) === fold(name) &&
            fold(x.strength).replace(/\s/g, '') !== fold(strength).replace(/\s/g, ''),
        )
      if (old) add('alert', 'Odlišná síla léku · ' + name, old.strength + ' / ' + strength)
    }
    const ap = line.match(
      /(?:termín|kontrola|objednán|návštěva).*?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*(?:v\s*)?(\d{1,2})[:.](\d\d)/i,
    )
    if (ap && iso(ap) && +ap[4] < 24 && +ap[5] < 60)
      add('visit', 'Kontrola · ' + title, line, { when: iso(ap) + 'T' + pad(ap[4]) + ':' + ap[5] })
    else if (
      /(?:kontrola .*(?:do |za |u )|objednejte|doporučena kontrola|dostavte|přineste|odběr nalačno|opakovat odběr)/i.test(
        line,
      )
    )
      add('task', line)
  }
  for (const drug of [...doc.drugs, ...previous.flatMap((d) => d.drugs)]) {
    const allergens = doc.drugs.includes(drug)
      ? [...doc.allergies, ...previous.flatMap((d) => d.allergies)]
      : doc.allergies
    if (allergens.some((a) => fold(a).split(/\s+/).includes(fold(drug.name))))
      add('alert', 'Možný rozpor s evidovanou alergií', drug.name + ' ' + drug.strength)
  }
  doc.summary =
    [
      ...doc.allergies.map((a) => 'Alergie: ' + a),
      ...doc.drugs.map((m) => m.name + ' ' + m.strength),
      ...doc.labs.map((l) => l.name + ' ' + l.value + ' ' + l.unit),
    ].join(' · ') || lines.slice(1, 4).join(' · ')
  return doc
}
export function schedule(m, day = date()) {
  if (day < m.start || (m.end && day > m.end) || m.mode === 'Podle potřeby') return []
  if (m.mode === 'Vybrané dny' && !m.days.includes(String(new Date(day + 'T12:00').getDay()))) return []
  if (m.mode !== 'Interval')
    return m.times
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
  const step = Number(m.interval) * 3600000
  if (!(step >= 3600000)) return []
  const start = +new Date(m.start + 'T' + m.times.slice(0, 5)),
    midnight = +new Date(day + 'T00:00')
  const result = []
  for (
    let t = start + Math.max(0, Math.ceil((midnight - start) / step)) * step;
    date(new Date(t)) === day;
    t += step
  ) {
    const d = new Date(t)
    result.push(pad(d.getHours()) + ':' + pad(d.getMinutes()))
  }
  return [...new Set(result)]
}
