import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { geocode } from '../lib/nominatim'
import { MEMBER_COLORS } from '../lib/colors'
import type { NominatimResult } from '../types'

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase()
}

export default function Home() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'create' | 'join'>('create')

  // create form
  const [createName, setCreateName] = useState('')
  const [destQuery, setDestQuery] = useState('')
  const [destResults, setDestResults] = useState<NominatimResult[]>([])
  const [selectedDest, setSelectedDest] = useState<NominatimResult | null>(null)

  // join form
  const [joinCode, setJoinCode] = useState('')
  const [joinName, setJoinName] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const searchTimer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    if (!destQuery.trim()) { setDestResults([]); return }
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(async () => {
      setDestResults(await geocode(destQuery))
    }, 350)
    return () => clearTimeout(searchTimer.current)
  }, [destQuery])

  function pickDest(r: NominatimResult) {
    setSelectedDest(r)
    setDestQuery(r.display_name.split(',')[0])
    setDestResults([])
  }

  async function handleCreate() {
    setError('')
    if (!createName.trim()) return setError('Enter your name')
    if (!selectedDest) return setError('Select a destination from the dropdown')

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
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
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

              <div>
                <span className="text-sm font-medium text-slate-700">Destination</span>
                <div className="relative mt-1">
                  <input
                    value={destQuery}
                    onChange={(e) => { setDestQuery(e.target.value); setSelectedDest(null) }}
                    placeholder="Search a place, landmark, or address…"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                  />
                  {selectedDest && (
                    <p className="mt-1 text-xs text-green-600 font-medium">
                      ✓ {selectedDest.display_name.split(',').slice(0, 3).join(', ')}
                    </p>
                  )}
                  {destResults.length > 0 && !selectedDest && (
                    <div className="absolute z-10 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                      {destResults.map((r) => (
                        <button
                          key={r.place_id}
                          onClick={() => pickDest(r)}
                          className="w-full text-left px-3 py-2.5 text-sm hover:bg-indigo-50 border-b border-slate-100 last:border-0 truncate"
                        >
                          {r.display_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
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
