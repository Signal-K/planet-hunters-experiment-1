// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import type { ClerkBridge } from './clerk-auth'
const mock = vi.hoisted(() => {
  const store = { token: 'old', record: { id: 'pilot' } as { id: string } | null, save: vi.fn() }
  return { store, send: vi.fn() }
})
vi.mock('@/lib/pb', () => ({ pbShared: { authStore: mock.store, send: mock.send } }))
let auth: typeof import('./clerk-auth')
const session = { getToken: vi.fn(async () => 'clerk-valid'), signOut: vi.fn() }
beforeEach(async () => {
  vi.resetModules(); vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'pk_test_local')
  mock.store.token = 'old'; mock.store.record = {id:'pilot'}; mock.send.mockReset(); mock.store.save.mockReset()
  session.getToken.mockClear()
  mock.store.save.mockImplementation((token, record) => { mock.store.token = token; mock.store.record = record })
  auth = await import('./clerk-auth')
  auth.setClerkBridge({clerk:{session,signOut:vi.fn(async () => {})}} as unknown as ClerkBridge)
})
it('recovers a downstream token expired after a day away from the surviving Clerk session', async () => {
  mock.send.mockRejectedValueOnce({status:401}).mockResolvedValueOnce({token:'renewed',record:{id:'pilot'}})
  expect(await auth.refreshSharedSession()).toBe(true)
  expect(session.getToken).toHaveBeenCalledWith({skipCache:true})
  expect(mock.store.token).toBe('renewed')
})
it('shares overlapping reload/focus refreshes', async () => {
  mock.send.mockResolvedValue({token:'new',record:{id:'pilot'}})
  const first = auth.refreshSharedSession(), second = auth.refreshSharedSession()
  expect(first).toBe(second); await first
  expect(mock.send).toHaveBeenCalledTimes(1)
})
it('never replaces a newer login with an older refresh response', async () => {
  let resolve!: (value: unknown) => void
  mock.send.mockImplementationOnce(() => new Promise(r => {resolve=r}))
  const pending = auth.refreshSharedSession()
  mock.store.token='other-login'; mock.store.record={id:'other'}
  resolve({token:'stale',record:{id:'pilot'}})
  expect(await pending).toBe(false)
  expect(mock.store.save).not.toHaveBeenCalled()
})
it('does not treat an offline refresh as a sign-out', async () => {
  mock.send.mockRejectedValue({status:503})
  await expect(auth.refreshSharedSession()).rejects.toEqual({status:503})
  expect(mock.store.token).toBe('old'); expect(session.getToken).not.toHaveBeenCalled()
})
it('rejects recovery into a different account', async () => {
  mock.send.mockRejectedValueOnce({status:401}).mockResolvedValueOnce({token:'wrong',record:{id:'other'}})
  await expect(auth.refreshSharedSession()).rejects.toThrow('different account')
  expect(mock.store.save).not.toHaveBeenCalled()
})
it('cannot resurrect a session after explicit sign-out', async () => {
  await auth.signOutOfClerk()
  expect(await auth.refreshSharedSession()).toBe(false)
  expect(mock.send).not.toHaveBeenCalled()
})

it('restores a reload with no downstream token using the existing upstream session', async () => {
  mock.store.token=''; mock.store.record=null
  mock.send.mockResolvedValue({token:'restored',record:{id:'pilot'}})
  expect(await auth.refreshSharedSession()).toBe(true)
  expect(mock.send).toHaveBeenCalledWith('/auth/clerk-exchange',expect.objectContaining({body:{token:'clerk-valid'}}))
  expect(mock.store.record).toEqual({id:'pilot'})
})
it('ignores a stale rejected token after a newer login', async () => {
  let reject!: (value: unknown) => void
  mock.send.mockImplementationOnce(() => new Promise((_, r) => {reject=r}))
  const pending=auth.refreshSharedSession()
  mock.store.token='new-login'
  reject({status:401})
  expect(await pending).toBe(false)
  expect(session.getToken).not.toHaveBeenCalled()
  expect(mock.store.token).toBe('new-login')
})
