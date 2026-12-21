import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSync } from 'esbuild'

const bundle = buildSync({
  stdin: { contents: "export * from './src/shared/linkLogin'; export * from './src/shared/api'", resolveDir: process.cwd() },
  bundle: true, write: false, format: 'cjs', define: { 'import.meta.env': '{}' },
}).outputFiles[0].text

function open(query, ok = true) {
  const location = new URL('https://game.test/app/play?' + query)
  const window = { location, history: { replaceState(_, __, url) { location.href = new URL(url, location).href } } }
  const saved = new Map([['xingshu.authToken', 'old']])
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) }
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, ...init })
    return Response.json(calls.length === 1 ? { url: 'https://router.test' } : { ok })
  }
  const mod = {}
  new Function('module', 'window', 'localStorage', 'fetch', 'location', 'process', bundle)(
    mod, window, storage, fetch, location, process)
  return { ...mod.exports, calls, location, saved }
}

test('link uses the same route, exchanges once and never saves xswtoken', async () => {
  const page = open('authtoken=web&xswtoken=one%2Btwo%26three&key=old&scene=7')
  assert.equal(page.location.search, '?scene=7')
  const done = page.startLinkLogin()
  assert.equal(page.startLinkLogin(), undefined)
  await done
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[0].headers['x-auth-token'], 'web')
  assert.equal(page.calls[1].url, 'https://router.test/api/login')
  assert.equal(page.calls[1].headers['X-Auth-Token'], 'web')
  assert.deepEqual(JSON.parse(page.calls[1].body), { xswtoken: 'one+two&three' })
  assert.deepEqual([...page.saved], [['xingshu.authToken', 'web']])
})

test('ordinary page waits for password and sends no ticket', async () => {
  const page = open('authToken=web')
  assert.equal(page.startLinkLogin(), undefined)
  assert.equal(page.calls.length, 0)
  await page.api.login('', { phone: 'demo', password: 'pass' }, 'web')
  assert.deepEqual(JSON.parse(page.calls[1].body), { phone: 'demo', password: 'pass' })
})

test('incomplete or rejected links cannot borrow or overwrite a cached account', async () => {
  for (const query of ['xswtoken=orphan', 'authToken=web&xswtoken=', 'authToken=a&authtoken=b&xswtoken=one']) {
    const page = open(query)
    await assert.rejects(page.startLinkLogin())
    assert.equal(page.calls.length, 0)
    assert.equal(page.location.search, '')
  }
  const page = open('authToken=web&xswToken=invalid', false)
  await assert.rejects(page.startLinkLogin())
  assert.equal(page.saved.get('xingshu.authToken'), 'old')
})
