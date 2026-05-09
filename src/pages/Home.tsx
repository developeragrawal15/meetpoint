import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { geocode, reverseGeocode } from '../lib/nominatim'
import { MEMBER_COLORS } from '../lib/colors'
import type { NominatimResult } from '../types'

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase()
}

const TYPE_LABEL: Record<string, string> = {
  city: '🏙 City', town: '🏘 Town', village: '🏡 Village', suburb: '📍 Suburb',
  neighbourhood: '📍 Area', administrative: '🗺 Region', country: '🌍 Country',
  station: '🚉 Station', restaurant: '🍽 Restaurant', cafe: '☕ Café',
  park: '🌳 Park', museum: '🏛 Museum', university: '🎓 University',
  hotel: '🏨 Hotel', hospital: '🏥 Hospital', airport: '✈️ Airport',
}

function typeLabel(type: string) {
  return TYPE_LABEL[type] ?? `📌 ${type.charAt(0).toUpperCase() + type.slice(1)}`
}

// Mini map click handler (inside MapContainer context)
function MapClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

function markerIcon() {
  return L.divIcon({
    html: `<div style="background:#4f46e5;width:22px;height:22px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(79,70,229,.5)"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    className: '',
  })
}

export default function Home() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'create' | 'join'>('create')

  // create form
  const [createName, setCreateName] = useState('')
  const [destQuery, setDestQuery] = useState('')
  const [destResults, setDestResults] = useState<NominatimResult[]>([])
  const [selectedDest, setSelectedDest] = useState<NominatimResult | null>(null)
  const [searching, setSearching] = useState(false)

  // map picker
  const [showMapPicker, setShowMapPicker] = useState(false)
  const [mapMarker, setMapMarker] = useState<[number, number] | null>(null)
  const [reverseLoading, setReverseLoading] = useState(false)

  // join form
  const [joinCode, setJoinCode] = useState('')
  const [joinName, setJoinName] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const searchTimer = useRef<ReturnType<typeof setTimeout>>()

  // Search as user types
  useEffect(() => {
    if (!destQuery.trim() || selectedDest) { setDestResults([]); return }
    setSearching(true)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(async () => {
      const results = await geocode(destQuery)
      setDestResults(results)
      setSearching(false)
    }, 300)
    return () => clearTimeout(searchTimer.current)
  }, [destQuery, selectedDest])

  function pickDest(r: NominatimResult) {
    setSelectedDest(r)
    setDestQuery(r.display_name.split(',')[0])
    setDestResults([])
    setShowMapPicker(false)
    setMapMarker(null)
  }

  async function handleMapPick(lat: number, lng: number) {
    setMapMarker([lat, lng])
    setReverseLoading(true)
    const result = await reverseGeocode(lat, lng)
    const synthetic: NominatimResult = {
      place_id: Date.now(),
      display_name: result.display_name,
      lat: String(lat),
      lon: String(lng),
      type: result.type,
      class: 'place',
    }
    setSelectedDest(synthetic)
    setDestQuery(result.name)
    setDestResults([])
    setReverseLoading(false)
  }

  async function handleCreate() {
    setError('')
    if (!createName.trim()) return setError('Enter your name')
    if (!selectedDest) return setError('Select a destination from the dropdown or pick on map')

    setLoading(true)
    const code = generateCode()

    const { data: room, error: re } = await supabase
      .from('rooms')
      .insert({
        code,
        destination_name: selectedDest.display_name.split(',').slice(0, 2).join(',').trim(),
        destination_lat: parseFloat(selectedDest.lat),
        destination_lng: parseFloat(selectedDest.lon),
      })
      .select()
      .single()

    if (re || !room) { setError('Could not create room — check Supabase config'); setLoading(false); return }

    const { data: member, error: me } = await supabase
      .from('members')
      .insert({ room_id: room.id, name: createName.trim(), color: MEMBER_COLORS[0] })
      .select()
      .single()

    if (me || !member) { setError('Could not add you as a member'); setLoading(false); return }

    localStorage.setItem(`meetpoint-${code}`, member.id)
    navigate(`/room/${code}`)
  }

  async function handleJoin() {
    setError('')
    if (!joinCode.trim()) return setError('Enter the room code')
    if (!joinName.trim()) return setError('Enter your name')

    setLoading(true)
    const code = joinCode.trim().toUpperCase()

    const { data: room } = await supabase.from('rooms').select().eq('code', code).single()
    if (!room) { setError('Room not found — double-check the code'); setLoading(false); return }

    const { data: existing } = await supabase.from('members').select('id').eq('room_id', room.id)
    const colorIdx = (existing?.length ?? 0) % MEMBER_COLORS.length

    const { data: member, error: me } = await supabase
      .from('members')
      .insert({ room_id: room.id, name: joinName.trim(), color: MEMBER_COLORS[colorIdx] })
      .select()
      .single()

    if (me || !member) { setError('Could not join room'); setLoading(false); return }

    localStorage.setItem(`meetpoint-${code}`, member.id)
    navigate(`/room/${code}`)
  }

  const steps = [
    { icon: '🎯', title: 'Set destination', desc: 'Creator picks where the group is heading' },
    { icon: '🔗', title: 'Share the link', desc: 'Friends join via room code or shared URL' },
    { icon: '📍', title: 'Drop your pin', desc: 'Everyone marks their current location' },
    { icon: '🤝', title: 'Find the meetpoint', desc: 'App suggests the fairest place to meet first' },
  ]

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-blue-50 flex flex-col items-center justify-center p-4 gap-8">
      {/* Hero */}
      <div className="text-center">
        <div className="text-6xl mb-3">📍</div>
        <h1 className="text-4xl font-bold text-slate-900 tracking-tight">MeetPoint</h1>
        <p className="text-slate-500 mt-2 text-lg">Find the perfect spot where everyone meets before heading out</p>
      </div>

      {/* Card */}
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-visible">
        {/* Tabs */}
        <div className="flex bg-slate-100 p-1 m-4 rounded-xl">
          {(['create', 'join'] as const).map((m) => (
            <button
              key={m}
              onClick={() => { setMode(m); setError('') }}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${
                mode === m ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {m === 'create' ? 'Create Room' : 'Join Room'}
            </button>
          ))}
        </div>

        <div className="px-4 pb-5">
          {mode === 'create' ? (
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Your name</span>
                <input
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Alice"
                  className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                />
              </label>

              {/* Destination */}
              <div>
                <span className="text-sm font-medium text-slate-700">Destination</span>

                {/* Search + map toggle */}
                <div className="flex gap-2 mt-1">
                  <div className="relative flex-1">
                    <input
                      value={destQuery}
                      onChange={(e) => { setDestQuery(e.target.value); setSelectedDest(null) }}
                      placeholder="Search a place or landmark…"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm pr-8"
                    />
                    {searching && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowMapPicker((v) => !v); setDestResults([]) }}
                    title="Pick on map"
                    className={`px-3 py-2 rounded-lg border text-lg transition-colors ${
                      showMapPicker
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-200 text-slate-500 hover:border-indigo-400'
                    }`}
                  >
                    🗺
                  </button>
                </div>

                {/* Search results dropdown */}
                {destResults.length > 0 && !selectedDest && (
                  <div className="relative z-20">
                    <div className="absolute w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                      {destResults.map((r) => (
                        <button
                          key={r.place_id}
                          onClick={() => pickDest(r)}
                          className="w-full text-left px-3 py-2.5 hover:bg-indigo-50 border-b border-slate-100 last:border-0 flex items-start gap-2"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="text-sm text-slate-800 truncate font-medium">
                              {r.display_name.split(',')[0]}
                            </div>
                            <div className="text-xs text-slate-400 truncate mt-0.5">
                              {r.display_name.split(',').slice(1, 3).join(',').trim()}
                            </div>
                          </div>
                          <span className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded flex-shrink-0 mt-0.5">
                            {typeLabel(r.type)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Confirmation of selected destination */}
                {selectedDest && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-green-600 font-medium">
                    <span>✓</span>
                    <span className="truncate">{selectedDest.display_name.split(',').slice(0, 3).join(', ')}</span>
                    <button
                      onClick={() => { setSelectedDest(null); setDestQuery(''); setMapMarker(null) }}
                      className="text-slate-400 hover:text-slate-600 ml-auto flex-shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {/* Mini map picker */}
                {showMapPicker && (
                  <div className="mt-2 rounded-xl overflow-hidden border border-slate-200" style={{ height: 230 }}>
                    <MapContainer
                      center={mapMarker ?? [20, 0]}
                      zoom={mapMarker ? 14 : 2}
                      style={{ height: '100%', width: '100%' }}
                      zoomControl={true}
                    >
                      <TileLayer
                        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                        subdomains="abcd"
                        attribution="© OpenStreetMap © CARTO"
                      />
                      <MapClickHandler onPick={handleMapPick} />
                      {mapMarker && (
                        <Marker position={mapMarker} icon={markerIcon()} />
                      )}
                    </MapContainer>
                    <div className="bg-indigo-50 text-indigo-700 text-xs text-center py-1.5 font-medium">
                      {reverseLoading
                        ? 'Getting location name…'
                        : mapMarker
                        ? '✓ Location selected — tap again to change'
                        : 'Tap anywhere on the map to set destination'}
                    </div>
                  </div>
                )}
              </div>

              {error && <p className="text-red-500 text-sm">{error}</p>}

              <button
                onClick={handleCreate}
                disabled={loading}
                className="w-full bg-indigo-600 text-white py-2.5 rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors text-sm"
              >
                {loading ? 'Creating room…' : 'Create Room →'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Room code</span>
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                  placeholder="ABC123"
                  maxLength={6}
                  className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono uppercase tracking-widest text-center text-xl"
                />
              </label>

              <label className="block">
                <span className="text-sm font-medium text-slate-700">Your name</span>
                <input
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                  placeholder="Bob"
                  className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                />
              </label>

              {error && <p className="text-red-500 text-sm">{error}</p>}

              <button
                onClick={handleJoin}
                disabled={loading}
                className="w-full bg-indigo-600 text-white py-2.5 rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors text-sm"
              >
                {loading ? 'Joining…' : 'Join Room →'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* How it works */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 w-full max-w-2xl">
        {steps.map((s) => (
          <div key={s.title} className="bg-white rounded-xl p-4 shadow-sm text-center">
            <div className="text-2xl mb-2">{s.icon}</div>
            <div className="font-semibold text-slate-800 text-xs mb-1">{s.title}</div>
            <div className="text-xs text-slate-400">{s.desc}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
