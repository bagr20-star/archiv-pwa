import { healthSamples } from './health.js'
import { hasPasskey, registerKey, enableKey, disableKey, unlockByKey } from './store.js'
import icons from './icons.js'
import { load, save, protectedStore, backup, restore } from './store.js'
import { date, uid, analyze, fold, profile, schedule, pad } from './engine.js'
import { read } from './read.js'
const $ = (q) => document.querySelector(q),
  root = $('#root'),
  nav = $('nav'),
  dlg = $('dialog')
const e = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const icon = (k) =>
  k
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]}</svg>`
    : ''
const fmt = (x, t = false) =>
  x
    ? new Date(typeof x === 'string' && x.length === 10 ? x + 'T12:00' : x).toLocaleString('cs-CZ', {
        dateStyle: 'medium',
        timeStyle: t ? 'short' : undefined,
      })
    : ''
const list = (arr, fn) => arr.map(fn).join('')
let data,
  p,
  page = 'home',
  param = '',
  stack = [],
  busy = false,
  section = 0,
  search = '',
  filter = '',
  toastTimer,
  token = '',
  lockedAt
let handlers = new Map(),
  seq = 0
function bind(fn) {
  handlers.set(++seq, fn)
  return seq
}
const btn = (title, fn, k = '', cls = '') =>
  `<button type="button" class="${cls}" data-id="${bind(fn)}">${icon(k)}${e(title)}</button>`
const row = (name, detail, fn, k = '') =>
  `<button type="button" class="row" data-id="${bind(fn)}">${icon(k)}<span><b>${e(name)}</b>${detail ? '<small>' + e(detail) + '</small>' : ''}</span>${icon('ChevronRight')}</button>`
const group = (html) => '<section class="group">' + html + '</section>'
const card = (title, k, html) => `<section class="card"><h3>${icon(k)}${e(title)}</h3>${html}</section>`
const hint = (s) => '<p class="hint">' + e(s) + '</p>'
const note = `<div class="note">${icon('Cross')}<span>Aplikace organizuje záznamy a vyhledává možné nesrovnalosti. Výstupy nejsou diagnóza a nenahrazují lékaře.</span></div>`
const empty = (title, detail, k = 'FileText', action = '') =>
  `<div class="empty">${icon(k)}<h2>${e(title)}</h2>${hint(detail)}${action}</div>`
const field = (key, label, value = '', type = 'text', extra = '') =>
  `<label>${e(label)}${type === 'area' ? `<textarea name="${key}" ${extra}>${e(value)}</textarea>` : `<input type="${type}" name="${key}" value="${e(value)}" ${extra}>`}</label>`
const select = (key, label, values, current) =>
  `<label>${e(label)}<select name="${key}">${values
    .map((v) => {
      const [id, label] = Array.isArray(v) ? v : [v, v]
      return `<option value="${e(id)}" ${current === id ? 'selected' : ''}>${e(label)}</option>`
    })
    .join('')}</select></label>`
const form = (html, fn, title = 'Uložit') =>
  `<form class="stack" data-save="${bind(fn)}">${html}<button class="primary">${e(title)}</button></form>`
function modal(title, html, tall = false, close = 'Zavřít') {
  dlg.className = tall ? 'tall' : ''
  dlg.innerHTML = `<header>${btn(close, () => dlg.close())}<b>${e(title)}</b><span></span></header>${html}`
  if (!dlg.open) dlg.showModal()
  dlg.scrollTop = 0
}
function toast(txt) {
  clearTimeout(toastTimer)
  $('#toast').textContent = txt
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3500)
}
async function run(fn) {
  if (!fn || busy) return
  busy = true
  try {
    await fn()
  } catch (err) {
    alert(
      err.name === 'OperationError'
        ? 'Nesprávné heslo nebo poškozená data.'
        : err.name === 'QuotaExceededError'
          ? 'Málo místa. Změny nebyly uloženy.'
          : err.message || 'Operace se nezdařila.',
    )
  } finally {
    busy = false
  }
}
document.onclick = (ev) => {
  const id = ev.target.closest('button')?.dataset.id
  if (id) run(handlers.get(+id))
}
document.onsubmit = (ev) => {
  ev.preventDefault()
  const f = ev.target,
    values = Object.fromEntries(new FormData(f))
  run(() => handlers.get(+f.dataset.save)(values, f))
}
dlg.oncancel = (ev) => {
  if (busy) ev.preventDefault()
}
async function commit(change, password) {
  const old = structuredClone(data)
  try {
    change()
    await save(data, password)
  } catch (err) {
    data = old
    dlg.close()
    render()
    throw err
  }
  dlg.close()
  render()
}
function go(next, id = '', reset = false) {
  if (reset) stack = []
  else stack.push([page, param, scrollY])
  page = next
  param = id
  dlg.close()
  render()
  scrollTo(0, 0)
}
function back() {
  let y
  ;[page, param, y] = stack.pop() || ['home', '', 0]
  dlg.close()
  render()
  scrollTo(0, y)
}
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
function fileURL(file) {
  return new Promise((ok, no) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result)
    reader.onerror = () => no(Error('Soubor nelze otevřít.'))
    reader.readAsDataURL(file)
  })
}
const tabs = [
  ['home', 'Dnes', 'CalendarDays'],
  ['docs', 'Dokumenty', 'Files'],
  ['results', 'Výsledky', 'Activity'],
  ['meds', 'Léky', 'Pill'],
  ['care', 'Péče', 'BriefcaseMedical'],
]
function render() {
  handlers.clear()
  nav.innerHTML = ''
  document.body.className = ''
  if (!data) {
    p = null
    root.innerHTML = empty(
      'Zdravotní archiv',
      'Vaše dokumenty jsou uzamčené.',
      'LockKeyhole',
      form(
        field('pass', 'Heslo', '', 'password', 'required'),
        async (v) => {
          data = await load(v.pass)
          render()
        },
        'Odemknout',
      ) +
        (hasPasskey()
          ? btn(
              'Odemknout přístupovým klíčem',
              async () => {
                data = await unlockByKey()
                render()
              },
              'LockKeyhole',
              'soft',
            )
          : ''),
    )
    return
  }
  p = data.profiles.find((a) => a.id === data.active) || data.profiles[0]
  if (!p) {
    welcome()
    return
  }
  const [title, content, action] = views[page]()
  const primary = stack[0]?.[0] || page
  const left = stack.length
    ? btn('Zpět', back, 'ChevronLeft')
    : page === 'home'
      ? `<button aria-label="Nastavení" data-id="${bind(() => go('settings'))}">${icon('Settings')}</button>`
      : ''
  const menu = btn(p.name, profiles, 'CircleUserRound')
  root.innerHTML = `<header>${left || menu}${action || (!left ? '' : menu)}</header><h1>${e(title)}</h1>${content}`
  nav.innerHTML = list(
    tabs,
    ([key, title, k]) =>
      `<button ${primary === key ? 'aria-current="page"' : ''} data-id="${bind(() => go(key, '', true))}">${icon(k)}${title}</button>`,
  )
  if (page === 'sources') $('#term').oninput = sourceSearch
  if (page === 'docs')
    $('#query').oninput = (ev) => {
      search = ev.target.value
      $('#matches').innerHTML = matches()
    }
}
const profileFields = (a = {}) =>
  field('name', 'Jméno nebo přezdívka', a.name) +
  select('relationship', 'Vztah', ['Já', 'Partner/ka', 'Dítě', 'Jiný člen rodiny'], a.relationship) +
  field('birth', 'Datum narození (volitelné)', a.birth, 'date', 'max="' + date() + '"')
function firstFields() {
  return (
    '<div class="group first">' +
    field('name', 'Jméno nebo přezdívka', '', 'text', 'placeholder="Jméno nebo přezdívka"') +
    select('relationship', 'Vztah', ['Já', 'Partner/ka', 'Dítě', 'Jiný člen rodiny']) +
    '<label>Přidat datum narození<input type="checkbox" id="birthToggle" role="switch"></label><div id="birthDate" hidden>' +
    field('birth', 'Datum narození', '', 'date', 'max="' + date() + '"') +
    '</div></div>'
  )
}
function welcome() {
  document.body.className = 'welcome'
  root.innerHTML = `<h1>Začínáme</h1>${group('<div class="blue" style="font-size:38px">' + icon('HeartPulse') + '</div><strong style="font-size:22px">Váš soukromý zdravotní archiv</strong>' + hint('Začněte vytvořením prvního profilu. Další členy rodiny můžete přidat později.'))}${form(firstFields() + note, addProfile, 'Pokračovat jako Můj profil')}${btn('Obnovit ze zálohy', () => transfer(true), 'Download', 'soft')}`
  $('#birthToggle').onchange = (ev) => {
    $('#birthDate').hidden = !ev.target.checked
    if (!ev.target.checked) $('#birthDate input').value = ''
  }
  root.querySelector('[name=name]').oninput = (ev) =>
    (root.querySelector('form button').textContent = ev.target.value.trim()
      ? 'Vytvořit zdravotní archiv'
      : 'Pokračovat jako Můj profil')
}
async function addProfile(v) {
  const a = profile({ ...v, name: v.name.trim() || 'Můj profil' })
  await commit(() => {
    data.profiles.push(a)
    data.active = a.id
  })
  reset()
  navigator.storage?.persist?.().catch(() => {})
}
function reset() {
  search = filter = token = ''
  section = 0
  go('home', '', true)
}
function profiles() {
  modal(
    'Profily',
    group(
      list(data.profiles, (a) =>
        row(
          a.name,
          a.relationship,
          async () => {
            await commit(() => (data.active = a.id))
            reset()
          },
          a === p ? 'CircleCheck' : 'CircleUserRound',
        ),
      ),
    ) +
      btn(
        'Přidat člena rodiny',
        () => modal('Nový profil', form(profileFields(), addProfile)),
        'Plus',
        'primary',
      ),
  )
}
const pending = (id = '', kind = '') =>
  p.docs
    .filter((d) => !id || d.id === id)
    .flatMap((d) => d.items.filter((i) => !i.done && (!kind || kind === i.kind)).map((i) => ({ i, d })))
const openTasks = () =>
  p.tasks.filter((t) => !t.done).sort((a, b) => (a.when || '9999').localeCompare(b.when || '9999'))
const visits = () =>
  p.visits.filter((t) => new Date(t.when) > new Date()).sort((a, b) => a.when.localeCompare(b.when))
const docRow = (d, recent = false) =>
  row(
    d.title,
    recent
      ? fmt(d.created, true)
      : d.category + ' · ' + fmt(d.when) + (d.summary ? ' · ' + d.summary.slice(0, 95) : ''),
    () => go('doc', d.id),
  )
function home() {
  const doses = todayDoses(),
    tasks = openTasks(),
    upcoming = visits(),
    alerts = pending('', 'alert')
  const stat = (name, value, k, route) =>
    `<button class="stat" data-id="${bind(() => go(route))}">${icon(k)}<strong>${value}</strong><small>${name}</small></button>`
  return [
    'Dnes',
    `<div class="group bar" style="display:flex"><div><b>${new Date().toLocaleDateString('cs-CZ', { dateStyle: 'full' })}</b>${doses.length ? '<small>Dnes potvrzeno ' + doses.filter((x) => x.log?.state === 'Užil(a) jsem').length + ' z ' + doses.length + ' dávek</small>' : ''}</div>${icon('Heart')}</div>
 ${btn(p.docs.length ? 'Přidat zprávu' : 'Přidat první zprávu', importSheet, 'FilePlus2', 'primary')}
 ${p.docs.length ? '' : '<div class="center">' + hint('Naskenujte zprávu nebo vyberte PDF či fotku. Rozpoznané údaje pak můžete zkontrolovat.') + '</div>'}
 <div class="pair">${stat('Ke kontrole', pending().length, 'Inbox', 'review')}${stat('Otevřené úkoly', tasks.length, 'ListChecks', 'tasks')}</div>
 ${doses.length ? card('Dnešní léky', 'Pill', list(doses.slice(0, 5), doseRow) + (doses.length > 5 ? btn('Všechny dávky', () => go('meds')) : '')) : ''}
 ${
   tasks.length
     ? card(
         'Co je potřeba udělat',
         'ListChecks',
         list(tasks.slice(0, 5), (t) => row(t.name, fmt(t.when), () => go('tasks'))),
       )
     : ''
 }
 ${
   upcoming.length
     ? card(
         'Nadcházející termíny',
         'CalendarDays',
         list(upcoming.slice(0, 3), (v) => row(v.name, fmt(v.when, true), () => visitView(v))),
       )
     : ''
 }
 ${p.box ? row('Léková krabička', p.box.events[0] || 'Zatím bez záznamů', () => go('box'), 'Package') : ''}
 ${
   p.docs.length
     ? card(
         'Naposledy přidané',
         'Clock',
         list(p.docs.slice(0, 3), (d) => docRow(d, true)),
       )
     : ''
 }
 <section class="card quick"><h3>${icon('Bolt')}Rychlé akce</h3>${btn('Připravit souhrn k lékaři', () => go('prep'), 'Stethoscope')}${btn(p.box ? 'Otevřít lékovou krabičku' : 'Přidat lékovou krabičku', () => go('box'), 'Package')}</section>
 ${
   alerts.length
     ? card(
         'Možné nesrovnalosti',
         'ShieldAlert',
         list(alerts.slice(0, 3), ({ i, d }) => row(i.name, i.detail, () => go('review', d.id))),
       )
     : ''
 }${note}`,
  ]
}

function documents() {
  const cats = [...new Set(p.docs.map((d) => d.category))]
  if (!cats.includes(filter)) filter = ''
  return [
    filter || 'Dokumenty',
    `<input type="search" id="query" placeholder="Název nebo text zprávy" value="${e(search)}"><div id="matches">${matches()}</div>`,
    '<div class="actions">' +
      (cats.length
        ? btn(
            'Kategorie',
            () =>
              modal(
                'Kategorie',
                group(
                  list(['', ...cats], (c) =>
                    btn(
                      c || 'Všechny kategorie',
                      () => {
                        filter = c
                        dlg.close()
                        render()
                      },
                      c === filter ? 'Check' : '',
                    ),
                  ),
                ),
              ),
            'SlidersHorizontal',
          )
        : '') +
      `<button aria-label="Přidat zprávu" data-id="${bind(importSheet)}">${icon('Plus')}</button></div>`,
  ]
}
function matches() {
  if (!p.docs.length)
    return empty(
      'Zatím žádné zprávy',
      'Přidejte PDF, fotografii nebo sken.',
      'Files',
      btn('Přidat zprávu', importSheet, 'Plus', 'primary'),
    )
  const terms = fold(search).trim().split(/\s+/)
  const arr = p.docs.filter(
    (d) =>
      (!filter || d.category === filter) &&
      terms.every((t) => fold([d.source, d.title, d.text, d.summary, d.category].join(' ')).includes(t)),
  )
  return arr.length
    ? list(arr, (d) => docRow(d))
    : empty(
        'Nic nenalezeno',
        'Zkuste jiný výraz nebo kategorii.',
        'Search',
        btn('Zrušit filtry', () => {
          search = filter = ''
          render()
        }),
      )
}
function importSheet(scans = []) {
  const choice = (k, title, detail, accept, camera = false) =>
    `<label class="choice" style="font-size:17px;cursor:pointer">${icon(k)}<span><b>${title}</b><small>${detail}</small></span>${icon('ChevronRight')}<input hidden type="file" accept="${accept}" ${camera ? 'capture="environment"' : 'multiple'}></label>`
  modal(
    'Přidat zprávu',
    `<div class="center hint">${icon('CircleUserRound')} ${e(p.name)}</div>` +
      choice(
        'ScanLine',
        scans.length ? 'Vyfotit další stranu' : 'Naskenovat dokument',
        'Více stránek pomocí fotoaparátu',
        'image/*',
        true,
      ) +
      (scans.length
        ? btn('Uložit sken (' + scans.length + ')', () => processFiles(scans), 'Check', 'primary') +
          btn('Odebrat poslední stranu', () => importSheet(scans.slice(0, -1)), 'Trash2')
        : choice('Image', 'Vybrat fotografii', 'Snímek z knihovny Fotek', 'image/*') +
          choice('Folder', 'Importovat PDF nebo obrázek', 'Ze Souborů, e-mailu nebo cloudu', '.pdf,image/*') +
          hint('Více vybraných souborů se uloží jako stránky jedné zprávy.')) +
      note,
    true,
  )
  dlg.querySelectorAll('input').forEach(
    (input) =>
      (input.onchange = () =>
        run(async () => {
          const files = [...input.files]
          if (!files.length) return
          if (input.hasAttribute('capture')) importSheet([...scans, ...files])
          else await processFiles(files)
        })),
  )
}
async function processFiles(files) {
  modal(
    'Přidat zprávu',
    '<div class="empty"><progress></progress><p id="status">Rozpoznávám text…</p>' +
      hint('OCR a kontrola probíhají přímo v aplikaci.') +
      '</div>',
    true,
  )
  dlg.querySelector('button').disabled = true
  try {
    if (files.reduce((n, f) => n + f.size, 0) > 32 * 1024 * 1024)
      throw Error('Zpráva přesahuje 32 MB. Rozdělte ji na menší části.')
    const contents = [],
      originals = []
    for (const file of files) {
      const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
      if (!pdf && !/^image\/(jpg|jpeg|png|webp|heic|heif|avif|gif|bmp|tiff)$/i.test(file.type))
        throw Error('Vyberte PDF nebo fotografii.')
      contents.push(await read(file, $('#status')))
      originals.push({ name: file.name, url: await fileURL(file) })
    }
    await addDoc(contents.join('\n\n'), files.map((f) => f.name).join(', '), originals)
  } catch (err) {
    importSheet()
    throw err
  }
}
async function addDoc(text, source, files = []) {
  if (
    text.trim() &&
    p.docs.some((x) => x.text === text) &&
    !confirm('Stejný text je už v archivu. Přidat další kopii?')
  ) {
    dlg.close()
    return
  }
  const d = analyze(text, source, p.docs)
  d.files = files
  await commit(() => p.docs.unshift(d))
  modal(
    'Import dokončen',
    `<div class="center stack"><div class="hint">${icon('CircleUserRound')} ${e(p.name)}</div><div class="green" style="font-size:44px">${icon('CircleCheck')}</div><h2>Zpráva uložena</h2><b>${e(d.title)}</b>
 ${text.trim() ? btn('Zkontrolovat návrhy', () => go('review', d.id), 'Inbox', 'primary') : hint('Text se nepodařilo rozpoznat. Zkontrolujte originál.')}
 ${btn('Otevřít zprávu', () => go('doc', d.id), 'FileText', 'soft')}${btn('Přidat další zprávu', importSheet)}</div>`,
    true,
    'Hotovo',
  )
}
function detail() {
  const d = p.docs.find((x) => x.id === param)
  if (!d) return ['Dokument', hint('Zpráva byla smazána.')]
  const n = pending(d.id).length
  return [
    d.title,
    card(
      'Souhrn',
      'FileText',
      e(d.summary) +
        hint(d.category + ' · ' + fmt(d.when) + ' · ' + d.source) +
        btn('Upravit zprávu', () => editDoc(d), 'Pencil'),
    ) +
      (n ? btn('Ke kontrole (' + n + ')', () => go('review', d.id), 'Inbox', 'primary') : '') +
      (d.labs.length ? card('Rozpoznané údaje', 'Activity', list(d.labs, labLine)) : '') +
      card(
        'Lékaři a zařízení',
        'Stethoscope',
        list(
          p.contacts.filter((a) => d.contacts.includes(a.id)),
          (a) => row(a.name, a.facility, () => go('contact', a.id)),
        ) + btn('Přiřadit nebo odpojit kontakt', () => link(d), 'Contact'),
      ) +
      list(
        p.meds.filter((m) => m.doc === d.id),
        (m) => row(m.name, m.strength, () => editMed(m), 'Pill'),
      ) +
      list(
        p.visits.filter((v) => v.doc === d.id),
        (v) => row(v.name, fmt(v.when, true), () => visitView(v), 'CalendarDays'),
      ) +
      group(
        list(d.files, (f) => btn('Otevřít originál · ' + f.name, () => original(f), 'FileText')) +
          '<details><summary>Rozpoznaný text</summary><pre>' +
          e(d.text) +
          '</pre></details>' +
          btn('Znovu analyzovat zprávu', () => rescan(d), 'Search'),
      ) +
      btn(
        'Smazat zprávu',
        async () => {
          if (confirm('Smazat zprávu, originál a její návrhy? Přijaté záznamy zůstanou uložené.')) {
            await commit(() => {
              p.docs = p.docs.filter((x) => x !== d)
              p.docs.slice().reverse().forEach(refresh)
            })
            back()
          }
        },
        'Trash2',
        'red',
      ),
  ]
}
function original(f) {
  const raw = atob(f.url.split(',')[1]),
    type = /\.pdf$/i.test(f.name) ? 'application/pdf' : f.url.slice(5, f.url.indexOf(';'))
  const blob = new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type })
  const url = URL.createObjectURL(blob)
  if (type.startsWith('image/'))
    modal(
      'Původní dokument',
      '<img alt="Originál" src="' + url + '">' + btn('Stáhnout', () => download(blob, f.name), 'Download'),
    )
  else if (type === 'application/pdf') window.open(url, '_blank', 'noopener')
  else download(blob, f.name)
  setTimeout(() => URL.revokeObjectURL(url), 120000)
}
function editDoc(d) {
  modal(
    'Upravit zprávu',
    form(
      field('title', 'Název', d.title, 'text', 'required') +
        field('category', 'Kategorie', d.category, 'text', 'required') +
        field('when', 'Datum', d.when, 'date', 'required') +
        field('text', 'Rozpoznaný text', d.text, 'area') +
        hint('Změna textu obnoví rozpoznané údaje a návrhy. Přijaté záznamy se nemění.'),
      (v) =>
        commit(() => {
          const changed = v.text !== d.text || v.when !== d.when
          Object.assign(d, v)
          if (changed) p.docs.slice().reverse().forEach(refresh)
        }),
    ),
    true,
  )
}
function refresh(d) {
  const result = analyze(d.text, d.source, p.docs.slice(p.docs.indexOf(d) + 1), d.when)
  for (const i of result.items)
    i.done = d.items.some((o) => o.done && o.name === i.name && o.kind === i.kind && o.detail === i.detail)
  for (const key of ['items', 'labs', 'drugs', 'allergies', 'summary']) d[key] = result[key]
}
async function rescan(d) {
  await commit(() => (d ? refresh(d) : p.docs.forEach(refresh)))
  toast('Návrhy byly aktualizovány.')
}
function link(d) {
  modal(
    'Propojit zprávu',
    group(
      list(p.contacts, (a) =>
        btn(
          a.name,
          () =>
            commit(() => {
              d.contacts = d.contacts.includes(a.id)
                ? d.contacts.filter((id) => id !== a.id)
                : [...d.contacts, a.id]
            }),
          d.contacts.includes(a.id) ? 'CircleCheck' : 'CircleUserRound',
        ),
      ),
    ) + btn('Nový kontakt', () => editContact({}, null, d), 'Plus', 'primary'),
  )
}
const kinds = {
  task: 'Úkoly',
  contact: 'Kontakty',
  med: 'Léky',
  visit: 'Termíny',
  alert: 'Možné nesrovnalosti',
}
function review() {
  const items = pending(param, page === 'alerts' ? 'alert' : '')
  return [
    page === 'alerts' ? 'Kontroly a nesrovnalosti' : param ? 'Návrhy ze zprávy' : 'Ke kontrole',
    hint('Zkontrolujte každý údaj podle originálu. Přijetí návrhu vyžaduje vaše potvrzení.') +
      (items.length
        ? list(Object.keys(kinds), (kind) => {
            const rows = items.filter((x) => x.i.kind === kind)
            return rows.length
              ? '<h2>' +
                  kinds[kind] +
                  '</h2>' +
                  list(rows, ({ i, d }) =>
                    group(
                      '<b>' +
                        e(i.name) +
                        '</b>' +
                        e(i.detail) +
                        btn(d.title, () => go('doc', d.id), 'FileText') +
                        '<div class="actions">' +
                        (kind === 'alert'
                          ? btn('Označit za vyřešené', () => commit(() => (i.done = true)), 'Check')
                          : btn(
                              'Zkontrolovat',
                              () =>
                                ({ task: editTask, med: editMed, contact: editContact, visit: editVisit })[
                                  kind
                                ]({ ...i, id: undefined, doc: d.id }, i, d),
                              'Pencil',
                            ) + btn('Ignorovat', () => commit(() => (i.done = true)), 'X', 'red')) +
                        '</div>',
                    ),
                  )
              : ''
          })
        : empty('Nic nečeká na kontrolu', 'Všechny nalezené návrhy jsou zpracované.', 'CircleCheck')) +
      (!param ? btn('Prohledat uložené zprávy', () => rescan(), 'Search', 'soft') : ''),
  ]
}
function upsert(collection, original, values, suggestion) {
  const item = { ...original, ...values, id: original.id || uid() }
  if (original.id) Object.assign(original, item)
  else collection.unshift(item)
  if (suggestion) suggestion.done = true
  return item
}
function editTask(t = {}, i) {
  modal(
    t.id ? 'Upravit úkol' : 'Nový úkol',
    form(
      field('name', 'Úkol', t.name, 'text', 'required') +
        field('when', 'Termín', t.when, 'date') +
        field('notes', 'Poznámky', t.notes, 'area'),
      (v) => commit(() => upsert(p.tasks, t, v, i)),
    ),
  )
}
function tasks() {
  return [
    'Zdravotní úkoly',
    btn('Přidat úkol', () => editTask(), 'Plus', 'primary') +
      list([...openTasks(), ...p.tasks.filter((t) => t.done)], (t) =>
        group(
          row(t.name, fmt(t.when), () => editTask(t), t.done ? 'CircleCheck' : 'Clock') +
            e(t.notes) +
            '<div class="actions">' +
            btn(t.done ? 'Znovu otevřít' : 'Hotovo', () => commit(() => (t.done = !t.done)), 'Check') +
            remove(p.tasks, t) +
            '</div>',
        ),
      ) +
      btn(
        'Vyhledat úkoly ve zprávách',
        async () => {
          await rescan()
          go('review')
        },
        'Search',
      ),
  ]
}
const remove = (arr, item, exit = false) =>
  btn(
    'Smazat',
    async () => {
      if (confirm('Opravdu smazat záznam?')) {
        await commit(() => arr.splice(arr.indexOf(item), 1))
        if (exit) back()
      }
    },
    'Trash2',
    'red',
  )

const ref = (key, label, arr, current) =>
  select(key, label, [['', 'Bez propojení'], ...arr.map((a) => [a.id, a.name || a.title])], current)
const fields = (a, labels) =>
  Object.entries(labels)
    .map(([k, v]) => field(k, v, a[k]))
    .join('')
const days = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So']
function editMed(m = {}, suggestion) {
  const modes = ['Pevné časy', 'Interval', 'Vybrané dny', 'Podle potřeby']
  const interval = m.notes?.match(/(?:po|každých)\s+(\d+)\s*hod/i)?.[1]
  const mode =
    m.mode || (/podle potřeby|dle potřeby/i.test(m.notes) ? modes[3] : interval ? modes[1] : modes[0])
  const times =
    m.times ||
    (/(?:1-1-1|3[×x] denně)/i.test(m.notes)
      ? '08:00, 14:00, 20:00'
      : /(?:1-0-1|2[×x] denně)/i.test(m.notes)
        ? '08:00, 20:00'
        : /večer/i.test(m.notes)
          ? '20:00'
          : '08:00')
  modal(
    m.id ? 'Upravit lék' : 'Přidat lék',
    form(
      (suggestion ? group(e(m.detail) + hint('Zkontrolujte údaje, množství a časy podle originálu.')) : '') +
        field('name', 'Název léku', m.name, 'text', 'required') +
        fields(m, { ingredient: 'Účinná látka', strength: 'Síla', form: 'Forma', reason: 'Důvod užívání' }) +
        field('notes', 'Pokyny', m.notes, 'area') +
        '<div class="flex">' +
        field('amount', 'Množství na dávku', m.amount ?? 1, 'number', 'min="0.001" step="any" required') +
        field('unit', 'Jednotka', m.unit || 'tbl.', 'text', 'required') +
        '</div>' +
        select('mode', 'Režim', modes, mode) +
        '<div id="times">' +
        field('times', 'Časy oddělené čárkou', times) +
        '<div class="actions">' +
        ['08:00', '08:00, 20:00', '08:00, 14:00, 20:00']
          .map((t, j) => btn(j + 1 + '× denně', () => (dlg.querySelector('[name=times]').value = t)))
          .join('') +
        '</div></div>' +
        '<div id="interval">' +
        field('interval', 'Interval v hodinách', m.interval || interval || 8, 'number', 'min=1 max=168') +
        '</div>' +
        '<div id="days" class="actions">' +
        days
          .map(
            (day, j) =>
              '<label><input type="checkbox" name="weekday" value="' +
              j +
              '" ' +
              (m.days?.includes(String(j)) ? 'checked' : '') +
              '>' +
              day +
              '</label>',
          )
          .join('') +
        '</div>' +
        '<div id="prn">' +
        field('gap', 'Minimální odstup (hodiny)', m.gap, 'number', 'min=0 step=any') +
        field('max', 'Maximum dávek za 24 hodin', m.max, 'number', 'min=1') +
        '</div>' +
        field('start', 'Začátek', m.start || date(), 'date', 'required') +
        field('end', 'Konec (včetně)', m.end, 'date') +
        '<label><input type="checkbox" name="remind" ' +
        (m.remind ? 'checked' : '') +
        '> Připomínat při otevřené aplikaci</label>' +
        select(
          'repeat',
          'Opakovat nepotvrzenou připomínku',
          [
            ['0', 'Ne'],
            ['10', 'Po 10 minutách'],
            ['30', 'Po 30 minutách'],
          ],
          m.repeat,
        ) +
        ref('doctor', 'Předepisující lékař', p.contacts, m.doctor) +
        ref('doc', 'Zdrojová zpráva', p.docs, m.doc) +
        field('stock', 'Zásoba v jednotkách dávky (volitelné)', m.stock, 'number', 'min=0 step=any') +
        field('threshold', 'Upozornit pod', m.threshold, 'number', 'min=0 step=any') +
        field('expiry', 'Expirace', m.expiry, 'date') +
        field('storage', 'Místo uložení', m.storage),
      async (v, f) => {
        v.days = new FormData(f).getAll('weekday')
        v.remind = !!v.remind
        const t = v.times.split(',').map((a) => a.trim())
        if (v.end && v.end < v.start) throw Error('Konec předchází začátku.')
        if (
          v.mode !== modes[3] &&
          (t.some((a) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(a)) || new Set(t).size !== t.length)
        )
          throw Error('Zadejte různé časy ve formátu 08:00, 20:00.')
        if (v.mode === modes[1] && (t.length !== 1 || !v.interval))
          throw Error('Pro interval zadejte jeden počáteční čas a počet hodin.')
        if (v.mode === modes[2] && !v.days.length) throw Error('Vyberte alespoň jeden den.')
        v.times = t.sort().join(', ')
        await commit(() => upsert(p.meds, m, v, suggestion))
      },
    ) +
      (m.id
        ? group(
            (p.docs.some((d) => d.id === m.doc)
              ? btn('Zdrojová zpráva', () => go('doc', m.doc), 'FileText')
              : '') +
              btn('Ukončit léčbu dnes', () => commit(() => (m.end = date())), 'Check') +
              remove(p.meds, m),
          )
        : ''),
    true,
  )
  const picker = dlg.querySelector('[name=mode]')
  picker.onchange = () => {
    const j = picker.selectedIndex
    $('#times').hidden = j === 3
    $('#interval').hidden = j !== 1
    $('#days').hidden = j !== 2
    $('#prn').hidden = j !== 3
  }
  picker.onchange()
}
const active = (m) => m.start <= date() && (!m.end || m.end >= date())
function todayDoses() {
  return p.meds
    .flatMap((m) =>
      schedule(m).map((time) => {
        const key = m.id + '@' + date() + 'T' + time
        return { m, key, time, log: p.history.find((h) => h.key === key) }
      }),
    )
    .sort((a, b) => a.time.localeCompare(b.time))
}
function doseRow(x) {
  const { m, time, log } = x
  return row(
    (time ? time + ' · ' : '') + m.name + ' ' + m.strength,
    m.amount +
      ' ' +
      m.unit +
      ' · ' +
      (log?.state || 'Čeká na potvrzení') +
      (log?.until ? ' do ' + new Date(log.until).toLocaleTimeString('cs-CZ', { timeStyle: 'short' }) : ''),
    () => doseDialog(x),
    log?.state === 'Užil(a) jsem' ? 'CircleCheck' : 'Pill',
  )
}
function doseDialog(x) {
  const { m, key, log, time } = x
  const prn = !key
  const prev = p.history.filter((h) => h.med === m.id && h.state === 'Užil(a) jsem')
  const warnings = []
  if (prn && +m.gap && prev.some((h) => Date.now() - h.at < +m.gap * 3600000))
    warnings.push('Zadaný minimální odstup ještě neuplynul.')
  if (prn && +m.max && prev.filter((h) => Date.now() - h.at < 86400000).length >= +m.max)
    warnings.push('Zadané maximum dávek za posledních 24 hodin je dosaženo.')
  const taken = 'Užil(a) jsem'
  const record = (state) =>
    commit(() => {
      const entry = {
        med: m.id,
        name: m.name,
        amount: m.amount,
        unit: m.unit,
        key: key || uid(),
        at: Date.now(),
        state,
        time,
        until: state === 'Odložit' ? Date.now() + 600000 : null,
      }
      if (m.stock !== '' && m.stock != null) {
        const amount = Number(m.stock) + (log?.state === taken ? +(log.debit ?? log.amount) : 0)
        entry.debit = state === taken ? Math.min(amount, +m.amount) : 0
        m.stock = String(+(amount - entry.debit).toFixed(5))
      }
      if (log) p.history.splice(p.history.indexOf(log), 1)
      p.history.unshift(entry)
    })
  modal(
    m.name,
    group(
      '<b>' +
        e([time, m.strength, m.amount, m.unit].join(' ')) +
        '</b>' +
        e(m.notes) +
        (log ? hint('Dosavadní stav · ' + log.state) : ''),
    ) +
      list(warnings, (w) => '<p class="red">' + w + '</p>') +
      '<div class="stack">' +
      list(prn ? [taken] : [taken, 'Odložit', 'Vynechat', 'Nejsem si jistý'], (s) =>
        btn(
          s === 'Odložit' ? 'Odložit o 10 minut' : s,
          () => {
            if (!warnings.length || confirm('Přesto zaznamenat již proběhlé užití?')) return record(s)
          },
          s === taken ? 'CircleCheck' : '',
          s === taken ? 'primary' : 'soft',
        ),
      ) +
      '</div>',
  )
}
function meds() {
  const doses = todayDoses(),
    prn = p.meds.filter((m) => active(m) && m.mode === 'Podle potřeby')
  const stock = p.meds.filter((m) => (m.stock !== '' && m.stock != null) || m.expiry)
  const entries = p.history.filter((h) => Date.now() - h.at < 30 * 86400000)
  const header =
    '<div class="segments">' +
    ['Dnes', 'Lékárnička', 'Zásoby', 'Historie']
      .map((s, j) =>
        btn(
          s,
          () => {
            section = j
            render()
          },
          '',
          section === j ? 'active' : '',
        ),
      )
      .join('') +
    '</div>'
  const add = btn('Přidat lék', () => editMed(), 'Plus', 'primary')
  let html = ''
  if (section === 0)
    html =
      (doses.length
        ? '<h2>Naplánované dávky</h2>' + list(doses, doseRow)
        : empty('Žádné naplánované dávky', 'Na dnešek není naplánovaná žádná dávka.', 'Pill')) +
      (prn.length
        ? '<h2>Léky podle potřeby</h2>' +
          list(prn, (m) => row(m.name, 'Zaznamenat užití', () => doseDialog({ m })))
        : '') +
      add +
      hint(
        'Připomínky v aplikaci vyžadují otevřenou aktivní stránku. Pro upozornění na pozadí můžete exportovat plán do Kalendáře a ověřit v něm upozornění.',
      ) +
      btn('Připomínky do Kalendáře', medCalendar, 'CalendarDays')
  if (section === 1)
    html =
      (pending('', 'med').length
        ? row(
            'Nalezeno ve zprávách',
            'Ke kontrole · ' + pending('', 'med').length,
            () => go('review'),
            'Inbox',
          )
        : '') +
      [true, false]
        .map((flag) => {
          const arr = p.meds.filter((m) => active(m) === flag)
          return arr.length
            ? '<h2>' +
                (flag ? 'Aktivní léky' : 'Ukončené a budoucí') +
                '</h2>' +
                list(arr, (m) =>
                  row(
                    m.name + ' ' + m.strength,
                    m.mode + ' · ' + (m.mode === 'Podle potřeby' ? m.notes : m.times),
                    () => editMed(m),
                    'Pill',
                  ),
                )
            : ''
        })
        .join('') +
      add +
      btn(
        'Prohledat uložené zprávy',
        async () => {
          await rescan()
          go('review')
        },
        'Search',
      )
  if (section === 2)
    html = stock.length
      ? list(stock, (m) => {
          const per = schedule(m).length * Number(m.amount)
          return group(
            row(
              m.name,
              (m.stock !== '' ? m.stock + ' ' + m.unit : '') +
                (per && m.mode === 'Pevné časy' && m.stock !== ''
                  ? ' · asi ' + Math.floor(m.stock / per) + ' dní'
                  : '') +
                ' · ' +
                (m.storage || ''),
              () => editMed(m),
              'PillBottle',
            ) +
              (m.stock !== '' && +m.stock <= +m.threshold ? '<b class="red">Nízká zásoba</b>' : '') +
              (m.expiry
                ? '<span class="' +
                  (m.expiry < date() ? 'red' : '') +
                  '">Expirace ' +
                  fmt(m.expiry) +
                  '</span>'
                : ''),
          )
        })
      : empty('Bez sledovaných zásob', 'Doplňte zásobu v detailu léku.', 'Package')
  if (section === 3)
    html =
      group(
        '<b>Posledních 30 dní</b>' +
          ['Užil(a) jsem', 'Vynechat', 'Nejsem si jistý', 'Odložit']
            .map((s) => e(s) + ' · ' + entries.filter((h) => h.state === s).length)
            .join('<br>'),
      ) +
      list(
        p.history,
        (h) =>
          '<p><b>' +
          e(h.name + ' · ' + h.state) +
          '</b><small>' +
          e(fmt(h.at, true) + ' · ' + h.amount + ' ' + h.unit) +
          '</small></p><br>',
      )
  return ['Léky', header + html, btn('Přidat lék', () => editMed(), 'Plus')]
}
let lastTick = date(),
  reminded = new Set()
setInterval(() => {
  if (
    !p ||
    !data ||
    document.hidden ||
    busy ||
    dlg.open ||
    document.activeElement?.matches('input,textarea,select')
  )
    return
  if (date() !== lastTick) {
    lastTick = date()
    render()
  }
  for (const x of todayDoses()) {
    const due = x.log?.until || +new Date(date() + 'T' + x.time)
    if (!x.m.remind || (x.log && !x.log.until) || Date.now() < due || Date.now() - due > 3600000) continue
    const key = x.key + due
    if (reminded.has(key)) {
      if (!+x.m.repeat || reminded.has(key + 'repeat') || Date.now() - due < +x.m.repeat * 60000) continue
      reminded.add(key + 'repeat')
    }
    reminded.add(key)
    doseDialog(x)
    break
  }
}, 15000)

function care() {
  const link = (name, detail, key, k) => row(name, detail, () => go(key), k)
  return [
    'Péče',
    '<h2>Kontakty a pojištění</h2>' +
      group(
        link('Zdravotní pojišťovna', p.insurance?.name || 'Zatím není vyplněna', 'insurance', 'BookHeart') +
          link(
            'Lékaři a zdravotnická zařízení',
            'Uložené kontakty · ' + p.contacts.length,
            'contacts',
            'Contact',
          ),
      ) +
      '<h2>Organizace péče</h2>' +
      group(
        link('Ke kontrole', pending().length + ' položek', 'review', 'Inbox') +
          link('Zdravotní úkoly', 'Otevřené úkoly · ' + openTasks().length, 'tasks', 'ListChecks') +
          link('Příprava k lékaři', 'Souhrn léků, výsledků, otázek a zpráv', 'prep', 'Stethoscope') +
          link('Zdravotní časová osa', 'Dokumenty a události chronologicky', 'timeline', 'Clock') +
          link('Kontroly a nesrovnalosti', 'Otevřené body k ověření', 'alerts', 'ShieldAlert'),
      ) +
      '<h2>Léky a zařízení</h2>' +
      group(
        link('Elektronická léková krabička', 'Přihrádky a testovací režim', 'box', 'Package') +
          link('Apple Zdraví', 'Import léků a měření', 'health', 'HeartPulse'),
      ) +
      group(
        link('Ověřené online zdroje', 'SÚKL, NZIP, EMA a WHO', 'sources', 'Globe') +
          link('Nastavení a profily', '', 'settings', 'Settings'),
      ) +
      note,
  ]
}
const contactFields = {
  specialty: 'Odbornost',
  facility: 'Zařízení',
  phone: 'Telefon',
  email: 'E-mail',
  address: 'Adresa',
  website: 'Web',
  booking: 'Online objednání',
  hours: 'Ordinační hodiny',
}
const insuranceFields = {
  code: 'Kód pojišťovny',
  number: 'Číslo pojištěnce',
  ehic: 'Číslo EHIC',
  phone: 'Telefon',
  assistance: 'Asistence v zahraničí',
  email: 'E-mail',
  website: 'Web',
  portal: 'Klientský portál',
}
function details(a, labels) {
  return (
    list(
      Object.entries(labels).filter(([k]) => a[k]),
      ([k, label]) => {
        let url = ''
        if (['phone', 'assistance'].includes(k)) url = 'tel:' + a[k].replace(/[^\d+]/g, '')
        if (k === 'email') url = 'mailto:' + encodeURIComponent(a[k])
        if (k === 'address') url = 'https://maps.apple.com/?q=' + encodeURIComponent(a[k])
        if (['website', 'portal', 'booking'].includes(k) && /^https?:\/\//i.test(a[k])) url = a[k]
        return (
          '<div><small>' +
          label +
          '</small>' +
          (url
            ? '<a target="_blank" rel="noopener noreferrer" href="' + e(url) + '">' + e(a[k]) + '</a>'
            : e(a[k])) +
          '</div>'
        )
      },
    ) +
    '<pre>' +
    e(a.notes) +
    '</pre>'
  )
}
function insurance() {
  const a = p.insurance || {}
  function edit() {
    modal(
      'Pojišťovna',
      form(
        field('name', 'Název', a.name, 'text', 'required') +
          fields(a, insuranceFields) +
          field('expiry', 'Platnost EHIC', a.expiry, 'date') +
          ['Přední', 'Zadní']
            .map(
              (side, j) =>
                field('photo' + j, side + ' strana kartičky', '', 'file', 'accept="image/*"') +
                (a['photo' + j]
                  ? '<label><input type="checkbox" name="clear' + j + '"> Odstranit fotografii</label>'
                  : ''),
            )
            .join('') +
          field('notes', 'Poznámky', a.notes, 'area'),
        async (v) => {
          for (let j = 0; j < 2; j++) {
            const k = 'photo' + j
            if (v[k].size && !/^image\//.test(v[k].type)) throw Error('Kartička musí být obrázek.')
            v[k] = v[k].size ? await fileURL(v[k]) : v['clear' + j] ? '' : a[k]
          }
          await commit(() => (p.insurance = v))
        },
      ),
      true,
    )
  }
  return [
    'Zdravotní pojišťovna',
    a.name
      ? group(
          '<b>' +
            e(a.name) +
            '</b>' +
            details(a, insuranceFields) +
            hint(a.expiry ? 'Platnost do ' + fmt(a.expiry) : '') +
            [a.photo0, a.photo1]
              .filter(Boolean)
              .map((url) => '<img alt="Kartička" src="' + e(url) + '">')
              .join(''),
        ) +
        btn('Upravit údaje', edit, 'Pencil', 'primary') +
        btn(
          'Smazat pojišťovnu',
          () => confirm('Smazat údaje pojišťovny?') && commit(() => delete p.insurance),
          'Trash2',
          'red',
        )
      : empty(
          'Zatím bez pojišťovny',
          'Uložte údaje a obě strany kartičky.',
          'BookHeart',
          btn('Přidat pojišťovnu', edit, 'Plus', 'primary'),
        ),
  ]
}
function contacts() {
  return [
    'Lékaři a zařízení',
    btn('Přidat ručně', () => editContact(), 'Plus', 'primary') +
      (pending('', 'contact').length
        ? row('Nalezeno v lékařských zprávách', 'Ke kontrole', () => go('review'), 'Inbox')
        : '') +
      list(p.contacts, (a) => row(a.name, a.specialty || a.facility, () => go('contact', a.id), 'Contact')) +
      btn(
        'Prohledat uložené zprávy',
        async () => {
          await rescan()
          go('review')
        },
        'Search',
      ),
  ]
}
function editContact(a = {}, i, d) {
  modal(
    'Lékař nebo zařízení',
    form(
      field('name', 'Jméno nebo název', a.name, 'text', 'required') +
        fields(a, contactFields) +
        field('notes', 'Poznámky', a.notes, 'area'),
      (v) =>
        commit(() => {
          const old = p.contacts.find((c) => fold(c.name) === fold(v.name))
          const item =
            !a.id && old && confirm('Propojit existující kontakt místo vytvoření kopie?')
              ? old
              : upsert(p.contacts, a, v, i)
          if (i) i.done = true
          if (d && !d.contacts.includes(item.id)) d.contacts.push(item.id)
        }),
    ),
    true,
  )
}
function contact() {
  const a = p.contacts.find((a) => a.id === param)
  if (!a) return ['Kontakt', '']
  const docs = p.docs.filter((d) => d.contacts.includes(a.id))
  return [
    a.name,
    group(details(a, contactFields) + btn('Upravit kontakt', () => editContact(a), 'Pencil')) +
      card(
        'Související zprávy',
        'FileText',
        list(docs, (d) => docRow(d)) +
          btn(
            'Vyhledat další zprávy',
            () =>
              modal(
                'Přiřadit zprávy',
                list(p.docs, (d) =>
                  row(d.title, fmt(d.when), () => link(d), docs.includes(d) ? 'CircleCheck' : 'FileText'),
                ) || hint('Žádné zprávy.'),
              ),
            'Search',
          ),
      ) +
      card(
        'Předepsané léky',
        'Pill',
        list(
          p.meds.filter((m) => m.doctor === a.id),
          (m) => row(m.name, m.strength, () => editMed(m)),
        ) + btn('Přidat lék', () => editMed({ doctor: a.id }), 'Plus'),
      ) +
      card(
        'Návštěvy',
        'CalendarDays',
        list(
          p.visits.filter((v) => v.doctor === a.id),
          (v) => row(v.name, fmt(v.when, true), () => visitView(v)),
        ) +
          btn(
            'Naplánovat návštěvu',
            () => editVisit({ name: a.name, doctor: a.id, location: a.address }),
            'Plus',
          ),
      ) +
      remove(p.contacts, a, true),
  ]
}
function editVisit(v = {}, i) {
  modal(
    'Termín návštěvy',
    form(
      field('name', 'Název', v.name, 'text', 'required') +
        field('when', 'Datum a čas', v.when, 'datetime-local', 'required') +
        field('location', 'Místo', v.location) +
        ref('doctor', 'Lékař', p.contacts, v.doctor) +
        field('notes', 'Poznámky', v.notes, 'area') +
        hint('Po potvrzení se návštěva uloží do Archivu. Do Kalendáře ji přidáte otevřením souboru .ics.'),
      async (values) => {
        let item
        await commit(() => (item = upsert(p.visits, v, values, i)))
        visitView(item)
      },
      'Potvrdit termín',
    ),
  )
}
const safe = (s) =>
  String(s || '')
    .replace(/([\\;,])/g, '\\$1')
    .replace(/\r?\n/g, '\\n')
const stamp = (t) => new Date(t).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
function exportCalendar(events, filename) {
  const rows = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZdraviArchiv//CS']
  for (const v of events) {
    rows.push(
      'BEGIN:VEVENT',
      'UID:' + v.id + '@archiv',
      'DTSTAMP:' + stamp(Date.now()),
      'DTSTART:' + stamp(v.time),
      'DTEND:' + stamp(v.time + (v.alarm ? 5 : 30) * 60000),
      'SUMMARY:' + safe(v.name),
      'LOCATION:' + safe(v.location),
      'DESCRIPTION:' + safe(v.notes),
    )
    if (v.alarm)
      rows.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:PT0S',
        'DESCRIPTION:Kontrola plánované dávky',
        'END:VALARM',
      )
    rows.push('END:VEVENT')
  }
  rows.push('END:VCALENDAR', '')
  download(new Blob([rows.join('\r\n')], { type: 'text/calendar' }), filename)
}
function medCalendar() {
  const upcoming = []
  for (let n = 0; n < 7; n++) {
    const day = new Date()
    day.setDate(day.getDate() + n)
    for (const m of p.meds)
      for (const t of schedule(m, date(day))) {
        const when = date(day) + 'T' + t,
          key = m.id + '@' + when,
          time = +new Date(when)
        if (
          time > Date.now() &&
          !p.history.some((h) => h.key === key) &&
          !upcoming.some((x) => x.time === time)
        )
          upcoming.push({
            id: 'dose-' + p.id + '-' + time,
            time,
            alarm: true,
            name: 'Kontrola plánované dávky',
          })
      }
  }
  modal(
    'Kalendář',
    hint(
      'Následujících 7 dní včetně dneška. Soubor neobsahuje názvy léků. Připomínky v Kalendáři se při změně léčby neaktualizují. Zkontrolujte je po importu a staré události odstraňte ručně.',
    ) +
      (upcoming.length
        ? btn(
            'Stáhnout .ics (' + upcoming.length + ')',
            () => exportCalendar(upcoming, 'pripominky.ics'),
            'Download',
            'primary',
          ) +
          list(
            upcoming.sort((a, b) => a.time - b.time),
            (x) => hint(fmt(x.time, true)),
          )
        : hint('Žádné budoucí dávky.')),
  )
}
function visitView(v) {
  modal(
    'Návštěva',
    group('<b>' + e(v.name) + '</b>' + fmt(v.when, true) + e(v.location) + '<pre>' + e(v.notes) + '</pre>') +
      btn(
        'Přidat do Kalendáře (.ics)',
        () => {
          exportCalendar([{ ...v, time: +new Date(v.when) }], 'navsteva.ics')
        },
        'CalendarDays',
        'primary',
      ) +
      btn('Upravit', () => editVisit(v), 'Pencil') +
      ' ' +
      remove(p.visits, v),
  )
}
function timeline() {
  const rows = [
    ...p.docs.map((d) => [d.when, () => docRow(d)]),
    ...p.visits.map((v) => [
      v.when,
      () => row(v.name, fmt(v.when, true), () => visitView(v), 'CalendarDays'),
    ]),
    ...p.tasks
      .filter((t) => t.when)
      .map((t) => [t.when, () => row(t.name, fmt(t.when), () => go('tasks'), 'ListChecks')]),
    ...p.meds.map((m) => [m.start, () => row(m.name, fmt(m.start), () => editMed(m), 'Pill')]),
  ]
  return [
    'Časová osa',
    btn('Naplánovat návštěvu', () => editVisit(), 'Plus', 'primary') +
      list(
        rows.sort((a, b) => b[0].localeCompare(a[0])),
        (r) => r[1](),
      ),
  ]
}
function prep() {
  return [
    'Příprava k lékaři',
    form(
      group(
        select('doctor', 'Komu je souhrn určen', [
          ['', 'Obecný zdravotní souhrn'],
          ...p.contacts.map((a) => [a.id, a.name]),
        ]) + field('questions', 'Otázky pro lékaře', '', 'area'),
      ),
      (v) => {
        const a = p.contacts.find((c) => c.id === v.doctor)
        const docs = p.docs
          .slice()
          .sort((x, y) => Number(y.contacts.includes(a?.id)) - Number(x.contacts.includes(a?.id)))
        const part = (title, lines) => (lines.length ? '\n\n' + title + '\n' + lines.join('\n') : '')
        const text =
          'Zdravotní souhrn · ' +
          fmt(date()) +
          '\n' +
          p.name +
          (p.birth ? ' · ' + fmt(p.birth) : '') +
          (a ? '\nPro ' + a.name : '') +
          part('Otázky', [v.questions].filter(Boolean)) +
          part('Alergie uvedené ve zprávách', [...new Set(docs.flatMap((d) => d.allergies))]) +
          part(
            'Aktivní léky',
            p.meds
              .filter(active)
              .map((m) =>
                [
                  m.name,
                  m.strength,
                  m.amount,
                  m.unit,
                  m.mode,
                  m.mode === 'Podle potřeby' ? '' : m.times,
                  m.notes,
                ].join(' '),
              ),
          ) +
          part('Výsledky a body k ověření', [summary()]) +
          part(
            'Úkoly',
            openTasks().map((t) => t.name),
          ) +
          part(
            'Zprávy',
            docs.slice(0, 10).map((d) => fmt(d.when) + ' · ' + d.title),
          ) +
          '\n\nAutomaticky sestavený souhrn. Ověřte údaje podle originálů.'
        modal(
          'Souhrn',
          btn('Tisk / uložit PDF', () => window.print(), 'Share', 'primary') + '<pre>' + e(text) + '</pre>',
          true,
        )
      },
      'Vytvořit souhrn',
    ) + note,
  ]
}
function box() {
  const b = p.box
  const name = (j) => days[(Math.floor(j / 3) + 1) % 7] + ' · ' + ['ráno', 'poledne', 'večer'][j % 3]
  function slot(j) {
    modal(
      name(j),
      form(
        list(
          p.meds,
          (m) =>
            '<label><input type="checkbox" name="med" value="' +
            e(m.id) +
            '" ' +
            (b.slots[j]?.includes(m.id) ? 'checked' : '') +
            '> ' +
            e(m.name) +
            '</label>',
        ) || hint('Nejdřív přidejte lék.'),
        (_, f) => commit(() => (b.slots[j] = new FormData(f).getAll('med'))),
        'Uložit přihrádku',
      ) +
        btn(
          'Simulovat otevření',
          () =>
            commit(() =>
              b.events.unshift(fmt(Date.now(), true) + ' · ' + name(j) + (b.fill ? ' · plnění' : '')),
            ),
          'Package',
        ),
    )
  }
  return [
    'Léková krabička',
    hint('Testovací režim. Otevření víčka nepotvrzuje užití léku.') +
      (b
        ? btn(
            b.fill ? 'Dokončit plnění' : 'Režim plnění',
            () => commit(() => (b.fill = !b.fill)),
            'Package',
            'primary',
          ) +
          group(
            '<div class="grid">' +
              Array.from({ length: 21 }, (_, j) =>
                btn(
                  name(j) + ' (' + (b.slots[j]?.length || 0) + ')',
                  () => slot(j),
                  '',
                  b.slots[j]?.length ? 'primary' : 'soft',
                ),
              ).join('') +
              '</div>',
          ) +
          card('Historie otevření', 'Clock', list(b.events, (s) => hint(s)) || hint('Zatím bez událostí.'))
        : btn(
            'Vytvořit testovací krabičku 7 × 3',
            () => commit(() => (p.box = { slots: {}, events: [] })),
            'Plus',
            'primary',
          )),
  ]
}

function labs() {
  return p.docs
    .flatMap((d) => d.labs.map((l) => ({ ...l, doc: d.id })))
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
}
const latest = () => labs().filter((l, j, arr) => arr.findIndex((x) => fold(x.name) === fold(l.name)) === j)
const outside = (l) => l.numericValue < l.referenceMin || l.numericValue > l.referenceMax
const labLine = (l) =>
  `<div><b class="${outside(l) ? 'red' : ''}">${e(l.name + ' · ' + l.value + ' ' + l.unit)}</b><small>${e(fmt(l.observedAt) + ' · rozmezí ' + l.referenceMin + '–' + l.referenceMax)}</small></div>`
const summary = () =>
  [
    ...latest().map(
      (l) =>
        fmt(l.observedAt) +
        ' · ' +
        l.name +
        ' ' +
        l.value +
        ' ' +
        l.unit +
        ' (' +
        l.referenceMin +
        '–' +
        l.referenceMax +
        ')',
    ),
    ...pending('', 'alert').map(({ i }) => i.name + ' · ' + i.detail),
  ].join('\n') || 'Žádné rozpoznané výsledky ani otevřené kontroly.'
function results() {
  const arr = latest()
  return [
    'Výsledky',
    group(
      row(
        'Inteligentní kontrola výsledků',
        'Lokální souhrn nebo volitelná online AI analýza',
        () => go('analysis'),
        'BrainCircuit',
      ) + row('Ověřit v aktuálních zdrojích', 'SÚKL, NZIP, EMA a WHO', () => go('sources'), 'Globe'),
    ) +
      (p.measurements?.length
        ? row('Apple Zdraví', 'Uložená měření · ' + p.measurements.length, () => go('health'), 'HeartPulse')
        : '') +
      '<h2>Poslední laboratorní hodnoty</h2>' +
      (arr.length
        ? list(arr, (l) =>
            group(
              labLine(l) +
                '<details><summary>Vývoj a zdrojové zprávy</summary>' +
                list(
                  labs().filter((x) => fold(x.name) === fold(l.name)),
                  (x) => row(x.value + ' ' + x.unit, fmt(x.observedAt), () => go('doc', x.doc)),
                ) +
                '</details>',
            ),
          )
        : empty(
            'Zatím bez výsledků',
            'Přidejte laboratorní zprávu s referenčními mezemi.',
            'Activity',
            btn('Přidat zprávu', importSheet, 'FilePlus2'),
          )) +
      row('Otevřené kontroly', pending('', 'alert').length + ' položek', () => go('alerts'), 'ShieldAlert') +
      (p.reports.length
        ? '<h2>Historie analýz</h2>' + list(p.reports, (r) => row(r.name, fmt(r.at, true), () => report(r)))
        : '') +
      note,
  ]
}
function report(r) {
  modal(r.name, '<pre>' + e(r.body) + '</pre>' + note + remove(p.reports, r))
}
async function recordReport(name, body) {
  const r = { name, body, at: Date.now() }
  await commit(() => p.reports.unshift(r))
  report(r)
}
function analysis() {
  return [
    'Inteligentní kontrola',
    card(
      'Kontrola v telefonu',
      'Activity',
      btn('Vytvořit lokální souhrn', () => recordReport('Lokální souhrn', summary()), 'FileText'),
    ) +
      card(
        'Online AI kontrola',
        'BrainCircuit',
        field('question', 'Dotaz', '', 'area') +
          (data.gateway
            ? btn('Zobrazit data a požádat AI', aiPreview, 'Globe')
            : btn('Nastavit online AI', gateway, 'Settings')),
      ) +
      note,
  ]
}
function gateway() {
  modal(
    'Online AI',
    form(
      hint(
        'Použijte vlastní důvěryhodnou HTTPS bránu. Přístupový token zůstane pouze v paměti do uzamčení nebo zavření. Prázdná adresa službu vypne.',
      ) +
        field('url', 'Adresa HTTPS', data.gateway, 'url') +
        field('token', 'Token brány', token, 'password', 'autocomplete="off"'),
      async (v) => {
        if (v.url && new URL(v.url).protocol !== 'https:') throw Error('Je nutná adresa HTTPS.')
        await commit(() => (data.gateway = v.url))
        token = v.token
      },
    ),
  )
}
function aiPreview() {
  const question = $('[name=question]').value
  const payload = JSON.stringify(
    {
      schemaVersion: 1,
      locale: 'cs-CZ',
      task: 'Shrň hodnoty podle dodaných mezí.',
      question,
      observations: latest().map(({ doc, ...l }) => l),
      alerts: pending('', 'alert').map(({ i }) => i.name),
      safetyInstructions: ['Neurčuj diagnózu ani nenavrhuj změny léčby.'],
    },
    null,
    2,
  )
  modal(
    'Souhlas s odesláním',
    hint('Příjemce · ' + data.gateway) +
      hint('Zkontrolujte citlivé údaje. Odešle se následující obsah a případný token brány.') +
      '<pre>' +
      e(payload) +
      '</pre>' +
      btn(
        'Odeslat',
        async () => {
          const headers = { 'Content-Type': 'application/json' }
          if (token) headers.Authorization = 'Bearer ' + token
          const r = await fetch(data.gateway, {
            method: 'POST',
            headers,
            body: payload,
            redirect: 'error',
            credentials: 'omit',
            cache: 'no-store',
          })
          if (!r.ok) throw Error('Brána vrátila chybu ' + r.status)
          const x = await r.json(),
            answer = x.answer || x.output_text || x.result || x.response || x.text || x.content
          if (typeof answer !== 'string') throw Error('V odpovědi chybí text.')
          await recordReport(
            'Online AI',
            question +
              '\n\n' +
              answer +
              (Array.isArray(x.sources)
                ? '\n\n' + x.sources.map((a) => a.title + ' ' + a.url).join('\n')
                : ''),
          )
        },
        'Globe',
        'primary',
      ),
    true,
    'Zrušit',
  )
}
function sourceSearch() {
  const input = $('#term')
  const q = encodeURIComponent(input.value.trim())
  const paths = ['?s=', 'vyhledavani?query=', 'en/search?search_api_fulltext=', 'search?query=']
  root.querySelectorAll('a.row').forEach((a, j) => {
    a.href = a.origin + '/' + (q ? paths[j] + q : '')
  })
}
function sources() {
  return [
    'Ověřené online zdroje',
    '<input id="term" type="search" placeholder="Hledaný výraz">' +
      hint('Po otevření vybraného zdroje se mu předá zadaný výraz. Nezadávejte osobní údaje.') +
      group(
        list(
          [
            ['SÚKL', 'sukl.gov.cz'],
            ['Národní zdravotnický informační portál', 'www.nzip.cz'],
            ['Evropská agentura pro léčivé přípravky', 'www.ema.europa.eu'],
            ['WHO', 'www.who.int'],
          ],
          ([name, domain]) =>
            `<a class="row" href="https://${domain}/" target="_blank" rel="noopener noreferrer">${icon('Globe')}<span>${name}<small>${domain}</small></span>${icon('ChevronRight')}</a>`,
        ),
      ) +
      note,
  ]
}
const passField = (label = 'Heslo (alespoň 10 znaků)') =>
  field('pass', label, '', 'password', 'minlength=10 required')
function transfer(importing) {
  modal(
    importing ? 'Obnovit zálohu' : 'Šifrovaná záloha',
    form(
      hint(
        importing
          ? 'Obnova nahradí všechny místní profily a záznamy. Použijte zálohu vytvořenou v této PWA.'
          : 'Záloha zahrnuje všechny profily i originály. Heslo si uložte samostatně.',
      ) +
        (importing ? field('file', 'Soubor .za', '', 'file', 'required accept=".za"') : '') +
        passField() +
        (importing ? '' : field('again', 'Zopakujte heslo', '', 'password', 'required')),
      async (v) => {
        if (importing) {
          const restored = await restore(v.file, v.pass)
          if (!confirm('Nahradit celý archiv obsahem zálohy?')) return
          delete restored.gateway
          await commit(() => (data = restored))
          reset()
        } else {
          if (v.pass !== v.again) throw Error('Hesla se neshodují.')
          download(await backup(data, v.pass), 'Archiv-' + date() + '.za')
          dlg.close()
        }
      },
      importing ? 'Obnovit' : 'Stáhnout zálohu',
    ),
  )
}
function protect() {
  modal(
    'Zašifrovat archiv',
    form(
      hint(
        'Heslo bude potřeba při novém spuštění nebo po návratu z pozadí. Bez hesla nelze data odemknout. Vytvořte si i zálohu.',
      ) +
        passField() +
        field('again', 'Zopakujte heslo', '', 'password', 'required'),
      async (v) => {
        if (v.pass !== v.again) throw Error('Hesla se neshodují.')
        await commit(() => {}, v.pass)
      },
      'Zašifrovat',
    ),
  )
}
function settings() {
  return [
    'Nastavení',
    card(
      'Profily',
      'CircleUserRound',
      list(data.profiles, (a) =>
        row(
          a.name,
          a.relationship,
          async () => {
            await commit(() => (data.active = a.id))
            reset()
          },
          a === p ? 'CircleCheck' : 'CircleUserRound',
        ),
      ) +
        btn('Přidat člena rodiny', () => modal('Nový profil', form(profileFields(), addProfile)), 'Plus') +
        btn(
          'Upravit aktuální profil',
          () =>
            modal(
              'Profil',
              form(profileFields(p), (v) =>
                commit(() => Object.assign(p, { ...v, name: v.name.trim() || 'Můj profil' })),
              ),
            ),
          'Pencil',
        ),
    ) +
      card(
        'Soukromí a zabezpečení',
        'LockKeyhole',
        hint(
          protectedStore()
            ? 'Místní archiv je uzamčený heslem při spuštění.'
            : 'Data jsou v tomto prohlížeči bez hesla. Pro citlivé dokumenty zapněte šifrování.',
        ) +
          (protectedStore()
            ? keySettings() + btn('Zamknout nyní', () => location.reload(), 'LockKeyhole')
            : btn('Zašifrovat archiv', protect, 'LockKeyhole')) +
          btn('Stáhnout šifrovanou zálohu', () => transfer(false), 'Download') +
          btn('Obnovit ze zálohy', () => transfer(true), 'ArrowUpFromLine') +
          hint('Vymazáním dat webu můžete o archiv přijít. Zálohujte pravidelně.'),
      ) +
      card(
        'AI a internet',
        'Globe',
        btn('Online AI', gateway, 'BrainCircuit') +
          btn('Důvěryhodné online zdroje', () => go('sources'), 'Globe'),
      ) +
      card(
        'Data',
        'Files',
        hint(
          'Dokumenty · ' +
            p.docs.length +
            '  /  Kontakty · ' +
            p.contacts.length +
            '  /  Léky · ' +
            p.meds.length,
        ) +
          btn(
            'Vložit ukázkový dokument',
            () =>
              addDoc(
                'Ukázková ordinace\nMUDr. Jana Testovací\nLABORATORNÍ VÝSLEDKY\nHemoglobin 132 g/l (135-175)\nGlukóza 5,1 mmol/l (3,9-5,6)\nMedikace: Atorvastatin 20 mg 1× denně\nKontrola u praktického lékaře do 7 dnů.',
                'Ukázkový dokument',
              ),
            'FilePlus2',
          ) +
          btn(
            'Smazat všechna data',
            async () => {
              if (
                confirm('Smazat všechny profily, dokumenty a záznamy?') &&
                prompt('Pro potvrzení napište SMAZAT') === 'SMAZAT'
              ) {
                await commit(() => (data = { schema: 1, profiles: [] }), null)
                reset()
              }
            },
            'Trash2',
            'red',
          ),
      ) +
      hint('Zdravotní archiv · PWA 0.7.1') +
      '<small id="offline">' +
      offlineState +
      '</small>' +
      hint('Na iPhonu otevřete stránku v Safari a zvolte Sdílet → Přidat na plochu.') +
      note,
  ]
}
const views = {
  health,
  home,
  docs: documents,
  doc: detail,
  review,
  alerts: review,
  results,
  analysis,
  sources,
  meds,
  care,
  settings,
  insurance,
  contacts,
  contact,
  prep,
  tasks,
  timeline,
  box,
}
window.addEventListener('pageshow', (ev) => {
  if (ev.persisted && protectedStore()) location.reload()
})
document.addEventListener('visibilitychange', () => {
  if (!protectedStore()) return
  if (document.hidden) {
    lockedAt = Date.now()
    document.body.style.visibility = 'hidden'
    dlg.style.visibility = 'hidden'
  } else if (Date.now() - lockedAt >= 60000) location.reload()
  else {
    document.body.style.visibility = ''
    dlg.style.visibility = ''
  }
})
let offlineState = 'Offline režim není dostupný.'
function setOffline(message) {
  offlineState = message
  if ($('#offline')) $('#offline').textContent = message
}
if ('serviceWorker' in navigator) {
  setOffline('Připravuji soubory pro práci offline…')
  navigator.serviceWorker
    .register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => setOffline('Připraveno pro práci offline.'))
    .catch(() => setOffline('Offline režim není dostupný.'))
}
load()
  .then((result) => {
    data = result
    render()
  })
  .catch((err) => {
    root.textContent = 'Archiv nelze načíst. ' + err.message
  })

function keySettings() {
  if (hasPasskey())
    return btn(
      'Odpojit přístupový klíč',
      async () => {
        if (!confirm('Archiv půjde dále odemykat heslem. Klíč ve správci hesel zůstane uložený. Odpojit?'))
          return
        await disableKey(data)
        render()
      },
      'LockKeyhole',
    )
  return btn(
    'Face ID a přístupový klíč',
    () =>
      modal(
        'Přístupový klíč',
        hint(
          'iPhone může ověřit vaši totožnost pomocí Face ID, Touch ID nebo kódu. Je nutná podpora WebAuthn PRF. Heslo archivu si ponechte pro případ ztráty klíče.',
        ) +
          btn(
            'Vytvořit přístupový klíč',
            async () => {
              const info = await registerKey()
              modal(
                'Propojit klíč',
                form(
                  hint(
                    'Potvrďte heslo k tomuto archivu a ověřte nový klíč. Pokud jste heslo zapomněli, nejprve si vytvořte šifrovanou zálohu.',
                  ) + field('pass', 'Heslo archivu', '', 'password', 'required'),
                  async (v) => {
                    await enableKey(data, info, v.pass)
                    dlg.close()
                    render()
                    toast('Přístupový klíč propojen.')
                  },
                  'Propojit klíč',
                ),
              )
            },
            'LockKeyhole',
            'primary',
          ),
      ),
    'LockKeyhole',
  )
}
function health() {
  const measurements = p.measurements || []
  return [
    'Apple Zdraví',
    hint('Profil · ' + p.name) +
      card(
        'Seznam léků',
        'Pill',
        hint(
          'Ve Zdraví otevřete Léky, exportujte seznam do PDF a vyberte jej zde. Archiv uloží dokument a nabídne rozpoznané léky k potvrzení. Ověřte je podle originálu.',
        ) +
          form(
            field('file', 'PDF ze Zdraví', '', 'file', 'accept=".pdf,application/pdf" required'),
            (v) => processFiles([v.file]),
            'Importovat seznam léků',
          ) +
          btn('Přidat lék ručně', () => editMed(), 'Plus'),
      ) +
      card(
        'Měření',
        'HeartPulse',
        hint(
          'Ve Zdraví otevřete Souhrn → profil → Exportovat všechna zdravotní data. Vyberte ZIP nebo rozbalené XML. Nabídnu poslední měření každého podporovaného typu. Soubor se zpracuje místně a neuloží se do archivu.',
        ) +
          form(
            field('file', 'Export ze Zdraví', '', 'file', 'accept=".zip,.xml" required'),
            async (v) => {
              modal('Apple Zdraví', '<progress></progress><p id="healthStatus">Načítám měření…</p>')
              dlg.querySelector('button').disabled = true
              let samples
              try {
                samples = await healthSamples(
                  v.file,
                  (n) => ($('#healthStatus').textContent = 'Přečteno přibližně ' + n + ' MB'),
                )
              } catch (err) {
                dlg.close()
                throw err
              }
              const fresh = samples.filter(
                (x) =>
                  !measurements.some(
                    (y) => y.key === x.key && y.at === x.at && y.value === x.value && y.unit === x.unit,
                  ),
              )
              if (!fresh.length) {
                modal('Apple Zdraví', hint('Tato měření už jsou v profilu.'))
                return
              }
              modal(
                'Vybrat měření',
                hint('Uložit do profilu · ' + p.name) +
                  form(
                    list(
                      fresh,
                      (x, j) =>
                        '<label><input type="checkbox" name="sample" value="' +
                        j +
                        '"> ' +
                        e(x.name + ' · ' + x.value + ' ' + x.unit) +
                        '<small>' +
                        fmt(x.at, true) +
                        '</small></label>',
                    ),
                    async (_, f) => {
                      const chosen = new FormData(f).getAll('sample').map((j) => fresh[j])
                      if (!chosen.length) throw Error('Vyberte alespoň jednu hodnotu.')
                      await commit(
                        () => (p.measurements = [...measurements, ...chosen].sort((a, b) => b.at - a.at)),
                      )
                    },
                    'Uložit vybrané',
                  ),
                true,
              )
            },
            'Načíst měření',
          ),
      ) +
      (measurements.length
        ? '<h2>Uložená měření</h2>' +
          list(measurements, (x) =>
            group(
              '<b>' +
                e(x.name + ' · ' + x.value + ' ' + x.unit) +
                '</b>' +
                fmt(x.at, true) +
                remove(measurements, x),
            ),
          )
        : '') +
      note,
  ]
}
