import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { idealMeetPoint, scorePOI } from '../lib/algorithm'
import { findMeetingPlaces } from '../lib/overpass'
import { MEMBER_COLORS } from '../lib/colors'
import MapView from '../components/MapView'
import type { Room as RoomType, Member, POI, MemberStatus } from '../types'

const STATUS_OPTIONS: { value: MemberStatus; label: string }[] = [
  { value: 'located',  label: '📍 Located'    },
  { value: 'heading',  label: '🚶 On my way'  },
  { value: 'arrived',  label: '✅ Arrived'    },
]

function StatusBadge({ status }: { status: MemberStatus }) {
  const map: Record<MemberStatus, string> = {
    waiting:  'text-slate-400',
    located:  'text-blue-500',
    heading:  'text-amber-500',
    arrived:  'text-green-500',
  }
  const label: Record<MemberStatus, string> = {
    waiting: 'Waiting…',
    located: '📍 Located',
    heading: '🚶 On my way',
    arrived: '✅ Arrived',
  }
  return <span className={`text-xs font-medium ${map[status]}`}>{label[status]}</span>
}

export default function Room() {
  const { code } = useParams<{ code: string }>()
  const navigate = useNavigate()

  const [room, setRoom] = useState<RoomType | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [myMemberId, setMyMemberId] = useState<string | null>(null)
  const [loadingRoom, setLoadingRoom] = useState(true)

  // Join modal (shown when user arrives via shared link)
  const [showJoin, setShowJoin] = useState(false)
  const [joinName, setJoinName] = useState('')
  const [joining, setJoining] = useState(false)

  // Meeting point POI search
  const [suggestedPlaces, setSuggestedPlaces] = useState<POI[]>([])
  const [loadingPlaces, setLoadingPlaces] = useState(false)

  // Sidebar on mobile
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const poiTimer = useRef<ReturnType<typeof setTimeout>>()

  // ── Bootstrap ──────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!code) { navigate('/'); return }

    const storedId = localStorage.getItem(`meetpoint-${code}`)
    setMyMemberId(storedId)
    if (!storedId) setShowJoin(true)

    let channel: ReturnType<typeof supabase.channel> | null = null

    async function init() {
      const { data: roomData } = await supabase
        .from('rooms').select().eq('code', code!).single()

      if (!roomData) { navigate('/'); return }
      setRoom(roomData)

      const { data: membersData } = await supabase
        .from('members').select().eq('room_id', roomData.id).order('joined_at')
      setMembers(membersData ?? [])
      setLoadingRoom(false)

      channel = supabase
        .channel(`room-${roomData.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'members', filter: `room_id=eq.${roomData.id}` },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              setMembers((prev) => [...prev, payload.new as Member])
            } else if (payload.eventType === 'UPDATE') {
              setMembers((prev) =>
                prev.map((m) => (m.id === (payload.new as Member).id ? (payload.new as Member) : m))
              )
            } else if (payload.eventType === 'DELETE') {
              setMembers((prev) => prev.filter((m) => m.id !== (payload.old as { id: string }).id))
            }
          },
        )
        .subscribe()
    }

    init()
    return () => { if (channel) supabase.removeChannel(channel) }
  }, [code, navigate])

  // ── Derived values ─────────────────────────────────────────────────────────

  const locatedMembers = members.filter(
    (m): m is Member & { lat: number; lng: number } => m.lat !== null && m.lng !== null,
  )

  const destination = room
    ? { lat: room.destination_lat, lng: room.destination_lng, name: room.destination_name }
    : null

  const meetingPoint =
    destination && locatedMembers.length >= 1
      ? idealMeetPoint(locatedMembers, destination)
      : null

  // ── POI search when meeting point moves ────────────────────────────────────

  useEffect(() => {
    if (!meetingPoint) { setSuggestedPlaces([]); return }

    clearTimeout(poiTimer.current)
    poiTimer.current = setTimeout(async () => {
      setLoadingPlaces(true)
      const places = await findMeetingPlaces(meetingPoint.lat, meetingPoint.lng)
      if (places.length > 0 && locatedMembers.length > 0) {
        const scored = places
          .map((p) => ({ ...p, score: scorePOI(p, locatedMembers) }))
          .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
          .slice(0, 5)
        setSuggestedPlaces(scored)
      } else {
        setSuggestedPlaces([])
      }
      setLoadingPlaces(false)
    }, 900)

    return () => clearTimeout(poiTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingPoint?.lat, meetingPoint?.lng, locatedMembers.length])

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleLocationSet = useCallback(
    async (lat: number, lng: number) => {
      if (!myMemberId) return
      setMembers((prev) =>
        prev.map((m) =>
          m.id === myMemberId ? { ...m, lat, lng, status: 'located' as MemberStatus } : m,
        ),
      )
      await supabase.from('members').update({ lat, lng, status: 'located' }).eq('id', myMemberId)
    },
    [myMemberId],
  )

  async function handleJoin() {
    if (!joinName.trim() || !room) return
    setJoining(true)
    const colorIdx = members.length % MEMBER_COLORS.length
    const { data: member } = await supabase
      .from('members')
      .insert({ room_id: room.id, name: joinName.trim(), color: MEMBER_COLORS[colorIdx] })
      .select()
      .single()
    if (member) {
      localStorage.setItem(`meetpoint-${code}`, member.id)
      setMyMemberId(member.id)
      setShowJoin(false)
    }
    setJoining(false)
  }

  async function handleStatusChange(status: MemberStatus) {
    if (!myMemberId) return
    setMembers((prev) => prev.map((m) => (m.id === myMemberId ? { ...m, status } : m)))
    await supabase.from('members').update({ status }).eq('id', myMemberId)
  }

  function useMyLocation() {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => handleLocationSet(pos.coords.latitude, pos.coords.longitude),
      () => {/* silently ignore */ },
    )
  }

  function copyLink() {
    navigator.clipboard.writeText(`${window.location.origin}/room/${code}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const myMember = members.find((m) => m.id === myMemberId)

  // ── Loading ────────────────────────────────────────────────────────────────

  if (loadingRoom) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="text-5xl mb-3 animate-bounce">📍</div>
          <p className="text-slate-500">Loading room…</p>
        </div>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">

      {/* ── Join modal (shared-link visitors) ───────────────────────────────── */}
      {showJoin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="text-center mb-5">
              <div className="text-4xl mb-2">👋</div>
              <h2 className="font-bold text-xl text-slate-900">{room?.destination_name}</h2>
              <p className="text-slate-500 text-sm mt-1">Enter your name to join the group</p>
            </div>
            <input
              autoFocus
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
              placeholder="Your name"
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 mb-4 text-sm"
            />
            <button
              onClick={handleJoin}
              disabled={joining || !joinName.trim()}
              className="w-full bg-indigo-600 text-white py-2.5 rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {joining ? 'Joining…' : 'Join Group →'}
            </button>
          </div>
        </div>
      )}

      {/* ── Map (takes remaining width) ─────────────────────────────────────── */}
      <div className="relative flex-1 min-w-0">
        {destination && (
          <MapView
            members={members}
            myMemberId={myMemberId}
            destination={destination}
            meetingPoint={meetingPoint}
            suggestedPlaces={suggestedPlaces}
            onLocationSet={handleLocationSet}
          />
        )}

        {/* Map overlays */}
        {!showJoin && (
          <>
            {/* Instruction banner */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] pointer-events-none">
              <div className="bg-white/90 backdrop-blur-sm px-4 py-2 rounded-full shadow-md text-sm text-slate-600 whitespace-nowrap">
                {myMember?.lat
                  ? '✓ Location set · Click map to update'
                  : '📍 Click on the map to set your location'}
              </div>
            </div>

            {/* Use my location button */}
            <button
              onClick={useMyLocation}
              className="absolute bottom-6 left-4 z-[1000] bg-white shadow-lg px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 border border-slate-200"
            >
              🎯 Use my location
            </button>

            {/* Mobile sidebar toggle */}
            <button
              onClick={() => setSidebarOpen((o) => !o)}
              className="md:hidden absolute top-3 right-3 z-[1000] bg-indigo-600 text-white px-3 py-2 rounded-xl text-sm font-medium shadow-lg"
            >
              {sidebarOpen ? '✕ Close' : '☰ Info'}
            </button>
          </>
        )}
      </div>

      {/* ── Sidebar ─────────────────────────────────────────────────────────── */}
      <aside
        className={`
          w-80 bg-white border-l border-slate-200 flex flex-col overflow-hidden
          md:relative md:translate-x-0 md:flex
          fixed inset-y-0 right-0 z-40 transition-transform duration-300
          ${sidebarOpen ? 'translate-x-0' : 'translate-x-full md:translate-x-0'}
        `}
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <Link to="/" className="font-bold text-slate-900 text-sm hover:text-indigo-600">
              📍 MeetPoint
            </Link>
            <button
              onClick={copyLink}
              className="text-xs bg-indigo-50 text-indigo-600 px-3 py-1.5 rounded-full hover:bg-indigo-100 font-medium transition-colors"
            >
              {copied ? '✓ Copied!' : '🔗 Share link'}
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-xs text-slate-400">Room code:</span>
            <span className="font-mono font-bold text-slate-700 tracking-widest text-sm">{code}</span>
          </div>
        </div>

        {/* Destination */}
        <div className="px-4 py-3 bg-red-50 border-b border-slate-100">
          <p className="text-xs font-semibold text-red-400 uppercase tracking-wide mb-0.5">Destination</p>
          <p className="font-semibold text-slate-900 text-sm">🎯 {room?.destination_name}</p>
        </div>

        {/* Members */}
        <div className="px-4 py-3 border-b border-slate-100">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">
            Members ({members.length})
          </p>
          <ul className="space-y-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <div
                  className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-white text-xs font-bold"
                  style={{ backgroundColor: m.color }}
                >
                  {(m.name[0] ?? '?').toUpperCase()}
                </div>
                <span className="text-sm text-slate-800 flex-1 truncate">
                  {m.name}{m.id === myMemberId ? ' (you)' : ''}
                </span>
                <StatusBadge status={m.status} />
              </li>
            ))}
          </ul>
        </div>

        {/* Meeting Point Suggestions */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">
            Meeting Point{locatedMembers.length > 0 ? ` (${locatedMembers.length}/${members.length} located)` : ''}
          </p>

          {locatedMembers.length === 0 ? (
            <div className="text-center py-6 text-slate-400">
              <div className="text-3xl mb-2">🗺️</div>
              <p className="text-sm">Waiting for members to drop their pins…</p>
            </div>
          ) : loadingPlaces ? (
            <div className="text-center py-6 text-slate-400">
              <div className="text-3xl mb-2 animate-spin">🔍</div>
              <p className="text-sm">Finding nearby places…</p>
            </div>
          ) : suggestedPlaces.length === 0 ? (
            <div className="text-center py-6 text-slate-400">
              <p className="text-sm">No places found nearby.<br />The meeting zone is shown on the map (⭐).</p>
            </div>
          ) : (
            <ol className="space-y-2">
              {suggestedPlaces.map((poi, i) => (
                <li
                  key={poi.id}
                  className={`rounded-xl border p-3 ${
                    i === 0
                      ? 'border-indigo-200 bg-indigo-50'
                      : 'border-slate-100 bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 ${
                        i === 0 ? 'bg-indigo-600 text-white' : 'bg-slate-300 text-slate-700'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900 text-sm truncate">{poi.name}</p>
                      <p className="text-xs text-slate-500 capitalize">{poi.type.replace(/_/g, ' ')}</p>
                      {poi.score !== undefined && (
                        <p className="text-xs text-slate-400 mt-0.5">
                          Max {poi.score.toFixed(1)} km from anyone
                        </p>
                      )}
                    </div>
                    {i === 0 && (
                      <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-medium flex-shrink-0">
                        Best
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* My status controls (visible once location is set) */}
        {myMember?.lat && (
          <div className="px-4 py-3 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">My Status</p>
            <div className="flex gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => handleStatusChange(opt.value)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    myMember.status === opt.value
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}
