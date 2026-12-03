// Where the computer's Ask button sits: just below the selection (above it when
// there is no room), kept inside the viewport using the button's measured size.

export interface Box { width: number, height: number }
export interface SelectionEdges { top: number, bottom: number, left: number }

/** The space between the selection and the button. */
export const askButtonGap = 8
/** The least space between the button and the viewport's edge. */
export const viewportMargin = 8

export function askButtonPlace(selection: SelectionEdges, button: Box, viewport: Box): { x: number, y: number } {
  const below = selection.bottom + askButtonGap
  const y = below + button.height > viewport.height ? selection.top - askButtonGap - button.height : below
  return {
    x: Math.min(Math.max(viewportMargin, selection.left), viewport.width - viewportMargin - button.width),
    y: Math.min(Math.max(viewportMargin, y), viewport.height - viewportMargin - button.height),
  }
}
