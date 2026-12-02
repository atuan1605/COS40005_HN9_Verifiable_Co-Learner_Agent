import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { observeEditor } from '../app/workspace/editor-observation'
import { checkEnglishDraft, scorePracticeWindow } from '../app/workspace/ml-models'

// Exercise the browser scorers against the actual assets, with expected scores
// from the Python scorers that trained and served the published models.
function serveModelAssets() {
  const fetchAsset = vi.fn(async (url: string) => {
    const asset = await readFile(new URL('../public' + url, import.meta.url))
    return new Response(new Uint8Array(asset))
  })
  vi.stubGlobal('fetch', fetchAsset)
  return fetchAsset
}

afterEach(() => vi.unstubAllGlobals())

describe('experimental workspace model scores', () => {
  it('matches the English draft model and fetches only same-origin model assets', async () => {
    const fetchAsset = serveModelAssets()
    for (const [draft, expected] of [
      ['Why does my loop skip an item?', 0.17232953758481792],
      [' Café\u0085  a 🚀!', 0.1038498434722164],
      ['The article explains recovery from self-harm.', 0.36100820736328293],
      ['a I by', 0.1918468402853627],
    ] as const) {
      const result = await checkEnglishDraft(draft)
      expect(result.score).toBeCloseTo(expected, 12)
      expect(result.positive).toBe(false)
    }
    expect(fetchAsset.mock.calls).toEqual([
      ['/ml/models.json'],
      ['/ml/prompt-content-v1.bin'],
    ])
  })

  it('matches both practice models after 120 seconds and skips forecasts after a submission', async () => {
    serveModelAssets()
    const start = 600
    const observation = observeEditor(start)
    for (let bin = 0; bin < 24; bin += 4) {
      observation.record(start + bin * 5000, { edits: 3, corrections: 1, pastes: bin === 0 ? 1 : 0 })
    }
    observation.record(start + 120_000, { edits: 1, corrections: 0, pastes: 0 })
    expect(observation.completedWindow(start + 119_999)).toBeNull()
    const bins = observation.completedWindow(start + 120_000)!
    const result = await scorePracticeWindow(bins, false)
    expect(result.activity.score).toBeCloseTo(0.4769185440215078, 12)
    expect(result.activity.positive).toBe(false)
    expect(result.forecast?.score).toBeCloseTo(0.24540797737593312, 12)
    expect(result.forecast?.positive).toBe(true)
    expect((await scorePracticeWindow(bins, true)).forecast).toBeNull()
    expect((await scorePracticeWindow(bins, undefined)).forecast).toBeNull()

    const quiet = observeEditor(start).completedWindow(start + 120_000)!
    const quietResult = await scorePracticeWindow(quiet, false)
    expect(quietResult.activity.score).toBeCloseTo(0.07414578564869742, 12)
    expect(quietResult.forecast).toBeNull()
  })
})
