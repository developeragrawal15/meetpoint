import type { NominatimResult } from '../types'

export async function geocode(query: string): Promise<NominatimResult[]> {
  if (!query.trim()) return []
  const params = new URLSearchParams({ q: query, format: 'json', limit: '5', addressdetails: '0' })
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { 'User-Agent': 'MeetPoint-App/1.0' },
    })
    if (!res.ok) return []
    return res.json() as Promise<NominatimResult[]>
  } catch {
    return []
  }
}
