// Moving around a Staff review: the pinned row of section links and which of
// its sections the lecturer is reading.

export interface ReviewSection {
  /** The id of the section's heading, which the link jumps to. */
  readonly id: string
  readonly label: string
}

// The Staff review's sections in page order. Course progress is only there when
// the student has mastery to show.
export function reviewSections(review: { readonly mastery: boolean }): ReviewSection[] {
  return [
    { id: 'signals-heading', label: 'Worth a look' },
    ...(review.mastery ? [{ id: 'course-progress-heading', label: 'Course progress' }] : []),
    { id: 'plan-heading', label: 'Daily plans' },
    { id: 'pattern-heading', label: 'Learning pattern' },
    { id: 'mistakes-heading', label: 'Mistake records' },
    { id: 'co-learner-runs-heading', label: 'Co-learner agent runs' },
    { id: 'submissions-heading', label: 'Submissions' },
    { id: 'conversation-heading', label: 'Conversations' },
    { id: 'interviews-heading', label: 'Interviews' },
    { id: 'activity-heading', label: 'Latest activity' },
  ]
}

interface HeadingTop { readonly id: string, readonly top: number }

// The section being read: the last one whose heading has scrolled up to `line`
// (the bottom of the pinned row), or the first while none has. The last sections
// can be too short to reach the row, so at the end of the page the heading on
// screen decides: the one the lecturer jumped to while it is on screen, otherwise
// the lowest one showing. `top` is each heading's top in the viewport, in page order.
export function sectionInView(
  headings: readonly HeadingTop[],
  line: number,
  options: { end?: { viewportHeight: number, chosen: string | null } } = {},
): string | null {
  let current = headings[0]?.id ?? null
  for (const heading of headings) {
    if (heading.top <= line) current = heading.id
  }
  const end = options.end
  if (!end) return current
  const from = headings.findIndex(heading => heading.id === current)
  const showing = headings.slice(from).filter(heading => heading.top < end.viewportHeight)
  if (showing.some(heading => heading.id === end.chosen && heading.top >= 0)) return end.chosen
  return showing.at(-1)?.id ?? current
}
