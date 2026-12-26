import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const hook = registerHooks({
  resolve(id, context, next) {
    if (id !== '@mobile-core/session-snapshot') return next(id, context)
    return { shortCircuit: true, url: new URL('../src/_mobile-core/session-snapshot.ts', import.meta.url).href }
  }
})
const { useReportingData } = await import('../src/stores/reporting-data.ts')
hook.deregister()

test('reporting readers wait for the same load and retry after a transient failure', async () => {
  let calls = 0
  const model = useReportingData(async () => {
    if (++calls === 1) throw new Error('offline')
    return { employee: 'A' }
  })
  await assert.rejects(model.load('one'), /offline/)
  assert.equal(model.loading.value, false)
  const [first, second] = await Promise.all([model.load('one'), model.load('one')])
  assert.equal(first, second)
  assert.equal(calls, 2)
  assert.equal(await model.load('one'), first)
  assert.equal(calls, 2)
})

test('logout and verified sign-in supersede reads, failures and loading flags of the previous employee', async () => {
  const old = Promise.withResolvers()
  const next = Promise.withResolvers()
  const model = useReportingData(token => token === 'one' ? old.promise : next.promise)
  const stale = model.load('one')
  model.clear()
  const current = model.load('two')
  old.resolve({ employee: 'A' })
  assert.equal(await stale, null)
  assert.equal(model.data.value, null)
  assert.equal(model.loading.value, true)
  model.replace({ employee: 'B' })
  next.reject(new Error('stale'))
  assert.equal(await current, null)
  assert.equal(model.loading.value, false)
  assert.deepEqual(model.data.value, { employee: 'B' })
})
