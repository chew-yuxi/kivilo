export type ArticleSource = {
  label: string
  url: string
}

export type ArticleFigure = {
  src: string
  alt: string
  caption: string
  width?: number
  height?: number
}

export type ResourceArticle = {
  slug: string
  category?: 'staging' | 'inspection' | 'cea'
  title: string
  description: string
  published: string
  updated: string
  summary: string
  summarySources?: ArticleSource[]
  heroFigure?: ArticleFigure
  cardThumb?: ArticleFigure
  introduction: string[]
  comparison?: {
    competitor: string
    rows: {
      topic: string
      kivilo: string
      competitor: string
      source: ArticleSource
    }[]
  }
  sections: {
    id: string
    title: string
    paragraphs: string[]
    bullets?: string[]
    figure?: ArticleFigure
    sources?: ArticleSource[]
  }[]
  questions: { question: string; answer: string; figure?: ArticleFigure }[]
  related: { label: string; href: string }[]
}
