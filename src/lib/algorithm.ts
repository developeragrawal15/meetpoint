export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

/**
 * Centroid of member locations biased slightly toward the destination.
 * This gives a point that's "on the way" rather than purely in the middle of the group.
 */
export function idealMeetPoint(
  members: { lat: number; lng: number }[],
  destination: { lat: number; lng: number },
  destinationBias = 0.15,
): { lat: number; lng: number } | null {
  if (members.length === 0) return null
  const cLat = members.reduce((s, m) => s + m.lat, 0) / members.length
  const cLng = members.reduce((s, m) => s + m.lng, 0) / members.length
  return {
    lat: cLat + (destination.lat - cLat) * destinationBias,
    lng: cLng + (destination.lng - cLng) * destinationBias,
  }
}

/**
 * Fairness score: max distance any member has to travel to the POI.
 * Lower is better. We blend max + avg to balance fairness and efficiency.
 */
export function scorePOI(
  poi: { lat: number; lng: number },
  members: { lat: number; lng: number }[],
): number {
  if (members.length === 0) return 0
  const dists = members.map((m) => haversineKm(m, poi))
  const max = Math.max(...dists)
  const avg = dists.reduce((s, d) => s + d, 0) / dists.length
  return max + 0.5 * avg
}
