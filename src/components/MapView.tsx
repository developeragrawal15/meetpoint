import { useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, ScaleControl, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Member, POI } from '../types'

interface Props {
  members: Member[]
  myMemberId: string | null
  destination: { lat: number; lng: number; name: string }
  meetingPoint: { lat: number; lng: number } | null
  suggestedPlaces: POI[]
  onLocationSet: (lat: number, lng: number) => void
}

// ── Custom icons ─────────────────────────────────────────────────────────────

function memberIcon(color: string, initial: string, isMe: boolean) {
  const size = isMe ? 36 : 30
  const pulse = isMe
    ? `<div style="position:absolute;inset:-6px;border-radius:50%;border:2px solid ${color};animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;opacity:0"></div>`
    : ''
  return L.divIcon({
    html: `<div style="position:relative;width:${size}px;height:${size}px">
      ${pulse}
      <div style="background:${color};width:${size}px;height:${size}px;border-radius:50%;border:${isMe ? '3px' : '2px'} solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:${isMe ? 15 : 12}px;box-shadow:0 2px 8px rgba(0,0,0,.3)">${initial}</div>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    className: '',
  })
}

function destinationIcon() {
  return L.divIcon({
    html: `<div style="background:#dc2626;width:40px;height:40px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center">
      <span style="transform:rotate(45deg);font-size:18px;line-height:1;display:block;margin:4px 0 0 4px">🎯</span>
    </div>`,
    iconSize: [40, 48],
    iconAnchor: [20, 48],
    className: '',
  })
}

function meetingPointIcon() {
  return L.divIcon({
    html: `<div class="mp-icon" style="width:44px;height:44px;background:#4f46e5;border-radius:50%;border:3px solid #fff;box-shadow:0 4px 12px rgba(79,70,229,.5);display:flex;align-items:center;justify-content:center;font-size:22px">⭐</div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    className: '',
  })
}

function poiIcon(index: number) {
  const bg = ['#4f46e5', '#7c3aed', '#059669', '#d97706', '#db2777'][index % 5]
  return L.divIcon({
    html: `<div style="background:${bg};width:28px;height:28px;border-radius:50%;border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;box-shadow:0 2px 4px rgba(0,0,0,.3)">${index + 1}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    className: '',
  })
}

// ── Map helpers ───────────────────────────────────────────────────────────────

function ClickHandler({ onLocationSet }: { onLocationSet: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onLocationSet(e.latlng.lat, e.latlng.lng) })
  return null
}

function FitBounds({ members, destination }: { members: Member[]; destination: { lat: number; lng: number } }) {
  const map = useMap()
  const locKey = members
    .filter((m) => m.lat !== null)
    .map((m) => `${m.lat},${m.lng}`)
    .join('|')

  useEffect(() => {
    const pts: [number, number][] = [[destination.lat, destination.lng]]
    members.forEach((m) => {
      if (m.lat !== null && m.lng !== null) pts.push([m.lat, m.lng])
    })
    if (pts.length === 1) {
      map.setView([destination.lat, destination.lng], 13)
    } else {
      map.fitBounds(L.latLngBounds(pts.map((p) => L.latLng(p[0], p[1]))), { padding: [60, 60], maxZoom: 15 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locKey, destination.lat, destination.lng])

  return null
}

// ── Main component ────────────────────────────────────────────────────────────

export default function MapView({ members, myMemberId, destination, meetingPoint, suggestedPlaces, onLocationSet }: Props) {
  const locatedMembers = members.filter(
    (m): m is Member & { lat: number; lng: number } => m.lat !== null && m.lng !== null,
  )
  const bestPoi = suggestedPlaces[0] ?? null

  return (
    <MapContainer
      center={[destination.lat, destination.lng]}
      zoom={13}
      style={{ height: '100%', width: '100%' }}
      className="z-0"
      zoomControl={false}
    >
      {/* CartoDB Voyager — cleaner look than default OSM */}
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        subdomains="abcd"
        maxZoom={19}
      />

      <ScaleControl position="bottomright" />
      <ClickHandler onLocationSet={onLocationSet} />
      <FitBounds members={members} destination={destination} />

      {/* Dashed rays from each member to the best meeting point */}
      {bestPoi && locatedMembers.map((m) => (
        <Polyline
          key={`ray-${m.id}`}
          positions={[[m.lat, m.lng], [bestPoi.lat, bestPoi.lng]]}
          color={m.color}
          weight={2}
          opacity={0.45}
          dashArray="5 9"
        />
      ))}

      {/* Destination */}
      <Marker position={[destination.lat, destination.lng]} icon={destinationIcon()}>
        <Popup>
          <strong>🎯 Destination</strong><br />{destination.name}
        </Popup>
      </Marker>

      {/* Members */}
      {locatedMembers.map((m) => (
        <Marker
          key={m.id}
          position={[m.lat, m.lng]}
          icon={memberIcon(m.color, (m.name[0] ?? '?').toUpperCase(), m.id === myMemberId)}
        >
          <Popup>
            <strong>{m.name}</strong>{m.id === myMemberId ? ' (you)' : ''}<br />
            <span style={{ textTransform: 'capitalize', color: '#6b7280' }}>{m.status}</span>
          </Popup>
        </Marker>
      ))}

      {/* Ideal meeting zone marker */}
      {meetingPoint && (
        <Marker position={[meetingPoint.lat, meetingPoint.lng]} icon={meetingPointIcon()}>
          <Popup>
            <strong>⭐ Ideal meeting zone</strong><br />
            Calculated from all member locations
          </Popup>
        </Marker>
      )}

      {/* Suggested POIs */}
      {suggestedPlaces.map((poi, i) => (
        <Marker key={poi.id} position={[poi.lat, poi.lng]} icon={poiIcon(i)}>
          <Popup>
            <strong>#{i + 1} {poi.name}</strong><br />
            <span style={{ textTransform: 'capitalize', color: '#6b7280' }}>{poi.type}</span>
            {poi.score !== undefined && <><br />Max {poi.score.toFixed(1)} km from anyone</>}
            <br />
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${poi.lat},${poi.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#4f46e5', fontWeight: 600, fontSize: 12 }}
            >
              Open in Google Maps →
            </a>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  )
}
