const binSeconds = 5
const windowBins = 24

export const editorObservationSeconds = binSeconds * windowBins

export interface EditorCounts {
  edits: number
  corrections: number
  pastes: number
}

export function observeEditor(startedAt: number) {
  const bins = Array.from({ length: windowBins }, (): EditorCounts => ({
    edits: 0,
    corrections: 0,
    pastes: 0,
  }))

  return {
    secondsRemaining(now: number) {
      return Math.max(0, Math.ceil(editorObservationSeconds - (now - startedAt) / 1000))
    },
    record(now: number, counts: EditorCounts) {
      const bin = bins[Math.floor((now - startedAt) / (binSeconds * 1000))]
      if (!bin) return
      bin.edits += counts.edits
      bin.corrections += counts.corrections
      bin.pastes += counts.pastes
    },
    completedWindow(now: number) {
      return now - startedAt >= editorObservationSeconds * 1000 ? bins : null
    },
  }
}

export function editorFeatures(bins: readonly EditorCounts[]) {
  if (bins.length !== windowBins) throw new Error('A complete editor observation is required.')
  let edits = 0
  let corrections = 0
  let pastes = 0
  let activeBins = 0
  let quietBins = 0
  let longestPause = 0
  for (const bin of bins) {
    edits += bin.edits
    corrections += bin.corrections
    pastes += bin.pastes
    if (bin.edits > 0) {
      activeBins += 1
      quietBins = 0
    }
    else {
      quietBins += 1
      longestPause = Math.max(longestPause, quietBins * binSeconds)
    }
  }
  return [edits, activeBins, longestPause, corrections / Math.max(edits, 1), pastes] as const
}
