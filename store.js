const encoder = new TextEncoder()
let db, key, revision
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n))
async function derive(password, salt, extractable = false) {
  const raw = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    raw,
    { name: 'AES-GCM', length: 256 },
    extractable,
    ['encrypt', 'decrypt'],
  )
}
async function seal(data, k, salt) {
  const iv = bytes(12)
  const content = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    k,
    encoder.encode(JSON.stringify(data)),
  )
  return { salt, iv, content }
}
async function unseal({ salt, iv, content }, password) {
  const k = await derive(password, salt)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, k, content)
  return [JSON.parse(new TextDecoder().decode(plain)), k]
}
export async function backup(data, password) {
  const salt = bytes(16),
    k = await derive(password, salt),
    { iv, content } = await seal(data, k, salt)
  return new Blob(['ZA01', salt, iv, content], { type: 'application/octet-stream' })
}
export async function restore(file, password) {
  const buf = await file.arrayBuffer()
  if (new TextDecoder().decode(buf.slice(0, 4)) !== 'ZA01') throw Error('Neplatná záloha.')
  const [data] = await unseal(
    { salt: buf.slice(4, 20), iv: buf.slice(20, 32), content: buf.slice(32) },
    password,
  )
  if (data.schema !== 1 || !data.profiles?.length) throw Error('Neznámá verze zálohy.')
  return data
}
let salt
export const protectedStore = () => Boolean(key)
export async function load(password, unlocked) {
  if (!db)
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('zdravi-archiv:' + new URL('.', location.href).pathname, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('vault')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    })
  const record = await new Promise((ok, no) => {
    const r = db.transaction('vault').objectStore('vault').get(1)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
  revision = record?.revision
  binding = record?.binding
  if (!record) return { schema: 1, profiles: [] }
  if (record.salt) {
    if (!password && !unlocked) return null
    salt = record.salt
    if (unlocked) {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, unlocked, record.content)
      key = unlocked
      return JSON.parse(new TextDecoder().decode(plain))
    }
    const [data, k] = await unseal(record, password)
    key = k
    return data
  }
  return record.data
}
export async function save(data, password, newBinding = binding) {
  const s = password ? bytes(16) : salt,
    k = password === null ? null : password ? await derive(password, s) : key
  const record = k ? await seal(data, k, s) : { data }
  record.binding = k && password === undefined ? newBinding : null
  record.revision = crypto.randomUUID()
  await new Promise((ok, no) => {
    const tx = db.transaction('vault', 'readwrite'),
      store = tx.objectStore('vault')
    const r = store.get(1)
    r.onsuccess = () => {
      if (r.result?.revision !== revision) {
        tx.abort()
        return
      }
      store.put(record, 1)
    }
    tx.oncomplete = ok
    tx.onabort = () => no(tx.error || Error('Archiv se změnil v jiném okně. Obnovte stránku.'))
  })
  binding = record.binding
  revision = record.revision
  key = k
  salt = s
}

// WebAuthn PRF protects a second, local copy of the archive key. Backups never contain it.
let binding
export const hasPasskey = () => !!binding
const unavailable =
  'Tato kombinace zařízení a správce přístupových klíčů nepodporuje PRF. Použijte heslo archivu.'
export async function registerKey() {
  if (!key || !window.PublicKeyCredential || !navigator.credentials) throw Error(unavailable)
  const user = bytes(32)
  const label = 'Archiv ' + Array.from(user.slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('')
  const result = await navigator.credentials.create({
    publicKey: {
      challenge: bytes(32),
      rp: { name: 'Zdravotní archiv' },
      user: { id: user, name: label, displayName: label },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
      extensions: { prf: {} },
      timeout: 60000,
    },
  })
  if (!result?.getClientExtensionResults().prf?.enabled) throw Error(unavailable)
  return { id: result.rawId, seed: bytes(32) }
}
async function wrappingKey(info) {
  const auth = await navigator.credentials.get({
    publicKey: {
      challenge: bytes(32),
      userVerification: 'required',
      timeout: 60000,
      allowCredentials: [{ type: 'public-key', id: info.id }],
      extensions: { prf: { eval: { first: info.seed } } },
    },
  })
  const prf = auth?.getClientExtensionResults().prf?.results?.first
  if (!prf) throw Error(unavailable)
  return crypto.subtle.importKey('raw', prf, 'AES-GCM', false, ['wrapKey', 'unwrapKey'])
}
export async function enableKey(data, info, password) {
  const wrapping = await wrappingKey(info)
  const candidate = await derive(password, salt, true)
  const probe = await seal({}, candidate, salt)
  await crypto.subtle.decrypt({ name: 'AES-GCM', iv: probe.iv }, key, probe.content)
  const iv = bytes(12)
  const wrapped = await crypto.subtle.wrapKey('raw', candidate, wrapping, { name: 'AES-GCM', iv })
  await save(data, undefined, { ...info, iv, wrapped })
}
export async function unlockByKey() {
  const info = binding
  const wrapping = await wrappingKey(info)
  const k = await crypto.subtle.unwrapKey(
    'raw',
    info.wrapped,
    wrapping,
    { name: 'AES-GCM', iv: info.iv },
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
  return load(null, k)
}
export async function disableKey(data) {
  await save(data, undefined, null)
}
