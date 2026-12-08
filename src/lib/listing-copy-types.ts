export type GeneratedAmenities = {
  mrt: string[]
  schools: string[]
  shopping: string[]
  conveniences: string[]
}

export type GeneratedListingCopy = {
  headline: string
  description: string
  summary: string
  amenities: GeneratedAmenities
  verified: boolean
  verificationNote: string | null
  sources: string[]
  savedDraft?: boolean
}
