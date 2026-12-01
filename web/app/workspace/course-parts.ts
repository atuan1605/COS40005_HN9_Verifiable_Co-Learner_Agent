import type { RoadmapModule } from '#shared/turn'

// A course spec usually names its parts "Part 1: First programs" already. Prefix the
// number only when the name does not carry one, so the label never reads "Part 1: Part 1:".
export function partLabel(part: string, number: number): string {
  return /^part\s+\d+/i.test(part.trim()) ? part.trim() : `Part ${number}: ${part}`
}

export interface PartGroup {
  part: string
  label: string
  modules: RoadmapModule[]
}

// The modules in roadmap order, grouped by the part each one names.
export function groupByPart(modules: readonly RoadmapModule[]): PartGroup[] {
  const grouped: PartGroup[] = []
  for (const module of modules) {
    const last = grouped.at(-1)
    if (!last || last.part !== module.part) {
      grouped.push({ part: module.part, label: partLabel(module.part, grouped.length + 1), modules: [module] })
    }
    else {
      last.modules.push(module)
    }
  }
  return grouped
}
