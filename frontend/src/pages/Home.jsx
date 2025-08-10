import { useState, useEffect } from 'react'

function randomRoomId() {
  return Math.random().toString(36).slice(2, 8)
}

export default function Home() {
  const [roomId, setRoomId] = useState('')

  useEffect(() => {
    // If user came with ?room=xxxx support that too
    const params = new URLSearchParams(window.location.search)
    const q = params.get('room')
    if (q) setRoomId(q)
  }, [])

  const go = (id) => {
    if (!id) return
    window.location.pathname = `/r/${id}`
  }

  const createViaAPI = async () => {
    try {
      const host = window.location.hostname
      const url = `http://${host}:8000/rooms`
      const res = await fetch(url, { method: 'POST' })
      const data = await res.json()
      if (data?.id) go(data.id)
    } catch (e) {
      // fallback to client-side random id
      go(randomRoomId())
    }
  }

  return (
    <div style={{ maxWidth: 480, margin: '80px auto', textAlign: 'center' }}>
      <h1>Realtime Whiteboard</h1>
      <p>Join an existing room or create a new one.</p>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
        <input
          placeholder="Enter room ID"
          value={roomId}
          onChange={(e) => setRoomId(e.target.value.trim())}
          style={{ padding: '10px 12px', width: 220 }}
        />
        <button onClick={() => go(roomId)}>Join</button>
      </div>

      <div style={{ marginTop: 24 }}>
        <button onClick={createViaAPI}>Create new room</button>
      </div>

      <p style={{ marginTop: 40, color: '#888' }}>
        Share the room URL with others to collaborate in real time.
      </p>
    </div>
  )
}

