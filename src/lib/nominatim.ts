import type { NominatimResult } from '../types'

const HEADERS = { 'User-Agent': 'MeetPoint-App/1.0' }

export async function geocode(query: string): Promise<NominatimResult[]> {
  if (!query.trim()) return []
  const params = new URLSearchParams({ q: query, format: 'json', limit: '6', addressdetails: '0' })
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: HEADERS })
    if (!res.ok) return []
    return res.json() as Promise<NominatimResult[]>
  } catch {
    return []
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<Pick<NominatimResult, 'display_name' | 'type'> & { name: string }> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'json' })
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: HEADERS })
    if (!res.ok) throw new Error()
    const data = await res.json() as {
      display_name?: string
      name?: string
      type?: string
      address?: Record<string, string>
    }
    const name =
      data.name ||
      data.address?.['amenity'] ||
      data.address?.['tourism'] ||
      data.address?.['road'] ||
      data.display_name?.split(',')[0] ||
      `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    return { name, display_name: data.display_name ?? name, type: data.type ?? 'place' }
  } catch {
    const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    return { name: fallback, display_name: fallback, type: 'place' }
  }
}
