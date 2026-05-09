import type { POI } from '../types'

const OVERPASS = 'https://overpass-api.de/api/interpreter'

export async function findMeetingPlaces(lat: number, lng: number, radiusM = 1200): Promise<POI[]> {
  const q = `
[out:json][timeout:20];
(
  node["amenity"~"^(cafe|restaurant|fast_food|pub|bar)$"]["name"](around:${radiusM},${lat},${lng});
  node["railway"~"^(station|halt|tram_stop)$"]["name"](around:${radiusM},${lat},${lng});
  node["public_transport"="station"]["name"](around:${radiusM},${lat},${lng});
  node["amenity"="bus_station"]["name"](around:${radiusM},${lat},${lng});
  node["place"~"^(square|city_block)$"]["name"](around:${radiusM},${lat},${lng});
  node["leisure"="park"]["name"](around:${radiusM},${lat},${lng});
  node["tourism"="attraction"]["name"](around:${radiusM},${lat},${lng});
);
out body;
  `.trim()

  try {
    const res = await fetch(OVERPASS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(q)}`,
    })
    if (!res.ok) return []
    const json = await res.json() as { elements: Record<string, unknown>[] }
    return json.elements
      .filter((el) => el['tags'] && (el['tags'] as Record<string, string>)['name'])
      .map((el) => {
        const tags = el['tags'] as Record<string, string>
        return {
          id: String(el['id']),
          name: tags['name'],
          lat: el['lat'] as number,
          lng: el['lon'] as number,
          type: tags['amenity'] ?? tags['railway'] ?? tags['public_transport'] ?? tags['place'] ?? tags['leisure'] ?? tags['tourism'] ?? 'place',
        }
      })
  } catch {
    return []
  }
}
