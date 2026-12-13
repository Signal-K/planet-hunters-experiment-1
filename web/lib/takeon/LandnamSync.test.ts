import { describe, expect, it, vi } from 'vitest'
import { LandnamSync, type LandnamPersistenceClient } from './LandnamSync'
import { getOutbox } from '@/lib/offline/pbOutbox'
import type { MissionState, SyncAdapter } from '@takeon/engine'
import { writeSolarFieldIdentity } from './solarFieldIdentity'
import { ClientResponseError } from 'pocketbase'
import { encodeCoreSnapshot } from './snapshot'

describe('field sync', () => {
  it('unlocks an outpost only from a saved habitat record owned by the authenticated user', async () => {
    const getFullList = vi.fn().mockResolvedValue([{ structure_id: 'habitat-1', blueprint_slug: 'habitat' }])
    const client = { authStore: { record: { id: 'outpost-user' } }, collection: () => ({ getFullList }) } as unknown as LandnamPersistenceClient
    const sync = new LandnamSync({ client })
    await expect(sync.hasPersistedHabitat('player-outpost-moon')).resolves.toBe(true)
    expect(getFullList).toHaveBeenCalledWith({ filter: 'user = "outpost-user" && target_id = "player-outpost-moon" && blueprint_slug = "habitat"', requestKey: null })
  })

  it('does not unlock for an unfinished habitat frame or when signed out', async () => {
    const getFullList = vi.fn().mockResolvedValue([])
    const client = { authStore: { record: { id: 'outpost-user' } }, collection: () => ({ getFullList }) } as unknown as LandnamPersistenceClient
    await expect(new LandnamSync({ client }).hasPersistedHabitat('player-outpost-moon')).resolves.toBe(false)
    const signedOut = { authStore: { record: null }, collection: vi.fn() } as unknown as LandnamPersistenceClient
    await expect(new LandnamSync({ client: signedOut }).hasPersistedHabitat('player-outpost-moon')).resolves.toBe(false)
    expect(signedOut.collection).not.toHaveBeenCalled()
  })

  it('does not load a stale server field while that field has an offline edit queued', async () => {
    const collection = vi.fn()
    const client = { authStore: { record: { id: 'site-user' } }, collection } as unknown as LandnamPersistenceClient
    const outbox = getOutbox()
    const filter = 'user = "site-user" && target_id = "site-mars"'
    await outbox.enqueue({ type: 'upsert', collection: 'voxel_worlds', id: 'test-id', filter, data: {} })
    try {
      await expect(new LandnamSync({ client }).loadMission('site-mars')).rejects.toThrow('waiting to sync')
      expect(collection).not.toHaveBeenCalled()
    } finally {
      await outbox.discard(op => op.type === 'upsert' && op.filter === filter)
    }
  })

  it('does not restore an unscoped local field when the server cannot be reached', async () => {
    const fallback = { loadMission: vi.fn() } as unknown as SyncAdapter
    const client = {
      authStore: { record: { id: 'site-user' } },
      collection: () => ({ getFirstListItem: vi.fn().mockRejectedValue(new Error('offline')) }),
    } as unknown as LandnamPersistenceClient
    await expect(new LandnamSync({ client, fallback }).loadMission('site-mars')).rejects.toThrow('Could not load')
    expect(fallback.loadMission).not.toHaveBeenCalled()
  })

  it('only treats an actual missing world as a new field', async () => {
    const client = {
      authStore: { record: { id: 'site-user' } },
      collection: () => ({ getFirstListItem: vi.fn().mockRejectedValue({ status: 404 }) }),
    } as unknown as LandnamPersistenceClient
    await expect(new LandnamSync({ client }).loadMission('site-mars')).resolves.toBeNull()
  })

  it('refreshes an expired auth token and retries the protected field read once', async () => {
    const getFirstListItem = vi.fn()
      .mockRejectedValueOnce(new ClientResponseError({ status: 401 }))
      .mockResolvedValueOnce({ body_id: 'moon--moon', rover: {}, snapshot: '' })
    const getFullList = vi.fn().mockResolvedValue([])
    const refreshAuth = vi.fn().mockResolvedValue(true)
    const client = {
      authStore: { record: { id: 'saved-player' } },
      collection: (name: string) => name === 'voxel_worlds'
        ? { getFirstListItem }
        : { getFullList },
    } as unknown as LandnamPersistenceClient

    const restored = await new LandnamSync({ client, refreshAuth }).loadMission('player-outpost-moon')

    expect(refreshAuth).toHaveBeenCalledTimes(1)
    expect(getFirstListItem).toHaveBeenCalledTimes(2)
    expect(getFirstListItem.mock.calls.every(([, options]) => options?.requestKey === null)).toBe(true)
    expect(restored?.bodyId).toBe('moon--moon')
  })

  it('does not let concurrent views auto-cancel the same saved field read', async () => {
    const filter = 'user = "saved-player" && target_id = "player-outpost-moon"'
    const getFirstListItem = vi.fn().mockResolvedValue({ body_id: 'moon--moon', rover: {}, snapshot: '' })
    const getFullList = vi.fn().mockResolvedValue([])
    const client = {
      authStore: { record: { id: 'saved-player' } },
      collection: (name: string) => name === 'voxel_worlds'
        ? { getFirstListItem }
        : { getFullList },
    } as unknown as LandnamPersistenceClient
    const sync = new LandnamSync({ client })

    const restored = await Promise.all([
      sync.loadMission('player-outpost-moon'),
      sync.loadMission('player-outpost-moon'),
    ])

    expect(restored.every(state => state?.bodyId === 'moon--moon')).toBe(true)
    expect(getFirstListItem.mock.calls).toEqual([
      [filter, { requestKey: null }],
      [filter, { requestKey: null }],
    ])
    expect(getFullList.mock.calls.every(([options]) => options?.requestKey === null)).toBe(true)
  })

  it('refuses a damaged core snapshot instead of regenerating a field', async () => {
    const client = {
      authStore: { record: { id: 'site-user' } },
      collection: (name: string) => name === 'voxel_worlds'
        ? { getFirstListItem: vi.fn().mockResolvedValue({ rover: {}, snapshot: 'broken' }) }
        : { getFullList: vi.fn().mockResolvedValue([]) },
    } as unknown as LandnamPersistenceClient
    await expect(new LandnamSync({ client }).loadMission('site-mars')).rejects.toThrow('Could not restore')
  })

  it('loads an older saved Moon outpost with current resource seams and keeps its player state', async () => {
    const oldSnapshot = encodeCoreSnapshot(JSON.stringify({ v: 1, bodyId: 'moon--moon', seed: 1969,
      rover: { cargo: { glass: 2, silica: 6, stone: 2 }, cargoUsed: 10 }, edits: { '1,2,3': 0 },
      config: { body: { coreBiomes: [
        { id: 'crater-highlands', surface: [2, 1] }, { id: 'metallic-regolith', surface: [1, 2] },
      ] }, materials: { '1': { hardness: 2 }, '2': { hardness: 4 } } } }))
    const client = {
      authStore: { record: { id: 'saved-player' } },
      collection: (name: string) => name === 'voxel_worlds'
        ? { getFirstListItem: vi.fn().mockResolvedValue({ body_id: 'moon', rover: { cargo: { glass: 2, silica: 6, stone: 2 } }, edits: { '1,2,3': 0 }, snapshot: oldSnapshot }) }
        : { getFullList: vi.fn().mockResolvedValue([]) },
    } as unknown as LandnamPersistenceClient
    const restored = await new LandnamSync({ client }).loadMission('player-outpost-moon')
    const migrated = JSON.parse(restored!.coreSnapshot!)
    expect(restored?.rover.cargo).toEqual({ glass: 2, silica: 6, stone: 2 })
    expect(restored?.edits).toEqual({ '1,2,3': 0 })
    expect(migrated.config.body.coreBiomes.map((biome: { surface: number[] }) => biome.surface)).toEqual([[128], [129]])
  })

  it('finishes an older field save before starting the next', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    const update = vi.fn().mockImplementationOnce(async () => gate).mockResolvedValue({})
    const client = {
      authStore: { record: { id: 'serial-user' } },
      collection: (name: string) => name === 'voxel_worlds'
        ? { getFirstListItem: vi.fn().mockResolvedValue({ id: 'world' }), update }
        : { getFullList: vi.fn().mockResolvedValue([]) },
    } as unknown as LandnamPersistenceClient
    const state = { id: 'serial-mars', bodyId: 'mars', seed: 1, time: 1, status: 'active',
      edits: { '1,2,3': 0 }, rover: {}, anomalies: [], photos: [], structures: [] } as unknown as MissionState
    const sync = new LandnamSync({ client })
    const first = sync.saveMission(state, 'Rover')
    const second = sync.saveMission({ ...state, time: 2, edits: { ...state.edits, '2,2,3': 0 } }, 'Rover')
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    release()
    await Promise.all([first, second])
    expect(update.mock.calls.map(call => call[1].time)).toEqual([1, 2])
    expect(update.mock.calls[1][1].edits).toEqual({ '1,2,3': 0, '2,2,3': 0 })
  })

  it('saves and reloads mined voxel edits with the solar field snapshot', async () => {
    let world: Record<string, unknown> | null = null
    const worlds = {
      getFirstListItem: vi.fn(async () => {
        if (!world) throw { status: 404 }
        return world
      }),
      create: vi.fn(async (data: Record<string, unknown>) => { world = { id: 'world', ...data }; return world }),
      update: vi.fn(),
    }
    const structures = { getFullList: vi.fn().mockResolvedValue([]) }
    const client = { authStore: { record: { id: 'restore-user' } },
      collection: (name: string) => name === 'voxel_worlds' ? worlds : structures } as unknown as LandnamPersistenceClient
    const coreSnapshot = writeSolarFieldIdentity(JSON.stringify({ v: 1, bodyId: 'mars', rover: {},
      edits: { '1,2,3': 0 }, config: { body: { coreDEM: { size: 2, heights: [1, 2, 3, 4], surfaceMaterials: [1, 1, 1, 1] } } } }),
    { kind: 'solar', version: 1, bodyId: 'mars', zone: 'east', seed: 42 })
    const state = { id: 'solar-mars-east', bodyId: 'mars', seed: 42, time: 1, status: 'active',
      edits: { '1,2,3': 0 }, coreSnapshot, rover: {}, anomalies: [], photos: [], structures: [] } as unknown as MissionState
    const sync = new LandnamSync({ client })
    await sync.saveMission(state, 'Rover')
    const restored = await sync.loadMission(state.id)
    expect(restored?.edits).toEqual(state.edits)
    expect(restored?.coreSnapshot).toBe(coreSnapshot)
  })

  it('stores failed saves in the outbox and replaces them with the latest save', async () => {
    const filter = 'user = "site-user" && target_id = "site-mars"'
    const create = vi.fn()
    const client = {
      authStore: { record: { id: 'site-user' } },
      collection: () => ({ getFirstListItem: vi.fn().mockRejectedValue(new Error('offline')), create }),
    } as unknown as LandnamPersistenceClient
    const state = { id: 'site-mars', bodyId: 'mars', seed: 1, time: 1, status: 'active',
      edits: {}, rover: {}, anomalies: [], photos: [], structures: [] } as unknown as MissionState
    const outbox = getOutbox()
    try {
      const sync = new LandnamSync({ client })
      await sync.saveMission(state, 'Rover')
      expect(await outbox.has(op => op.type === 'field-save' && op.filter === filter)).toBe(true)
      await sync.saveMission({ ...state, time: 2 }, 'Rover')
      const saves = outbox.pending().filter(item => item.op.type === 'field-save' && item.op.filter === filter)
      expect(saves).toHaveLength(1)
      expect(saves[0].op.type === 'field-save' && saves[0].op.data.time).toBe(2)
      expect(create).not.toHaveBeenCalled()
    } finally {
      await outbox.discard(op => op.type === 'field-save' && op.filter === filter)
    }
  })

})
