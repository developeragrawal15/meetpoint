export interface Room {
  id: string
  code: string
  destination_name: string
  destination_lat: number
  destination_lng: number
  created_at: string
}

export type MemberStatus = 'waiting' | 'located' | 'heading' | 'arrived'

export interface Member {
  id: string
  room_id: string
  name: string
  lat: number | null
  lng: number | null
  color: string
  status: MemberStatus
  joined_at: string
}

export interface POI {
  id: string
  name: string
  lat: number
  lng: number
  type: string
  score?: number
}

export interface NominatimResult {
  place_id: number
  display_name: string
  lat: string
  lon: string
  type: string        // e.g. "city", "suburb", "restaurant"
  class: string       // e.g. "place", "amenity"
}
