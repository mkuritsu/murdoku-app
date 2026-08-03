export type BoardTheme = 'green' | 'blue' | 'gold'

export type BoardPersonDefinition = {
  id: string
  name: string
  image: string
  avatar?: string
}

export type BoardSolution = Readonly<Record<string, number>>

export type BoardDefinition = {
  slug: string
  title: string
  subtitle: string
  image: string
  boardImage: string
  occupiableObjectsImage?: string
  nonOccupiableObjectsImage?: string
  previewPosition: string
  size: number
  rows?: number
  columns?: number
  dimensions: string
  suspects: number
  difficulty: string
  note?: string
  status: string
  theme: BoardTheme
  people: readonly BoardPersonDefinition[]
  solution?: BoardSolution
  storageKey: string
  solved?: boolean
}
