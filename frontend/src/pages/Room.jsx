import { useEffect, useMemo, useRef, useState } from 'react'
import Presence from '../components/Presence'

const WS_URL = (roomId) => {
  const host = window.location.hostname
  const port = 8000 // backend default
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${host}:${port}/ws/${roomId}`
}

function username() {
  const key = 'wb_user'
  const existing = localStorage.getItem(key)
  if (existing) return existing
  const val = `User${Math.floor(Math.random() * 900) + 100}`
  localStorage.setItem(key, val)
  return val
}

export default function Room() {
  const roomId = window.location.pathname.split('/').pop()
  const user = useMemo(() => username(), [])

  const baseCanvasRef = useRef(null)
  const previewCanvasRef = useRef(null)
  const baseCtxRef = useRef(null)
  const previewCtxRef = useRef(null)

  const wsRef = useRef(null)
  const drawing = useRef(false)
  const [color, setColor] = useState('#222')
  const [width, setWidth] = useState(3)
  const [tool, setTool] = useState('pen') // 'pen' | 'eraser'
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState([])
  const [strokes, setStrokes] = useState([])
  const [users, setUsers] = useState([])
  const [undoStack, setUndoStack] = useState([])
  const [redoStack, setRedoStack] = useState([])
  const [connected, setConnected] = useState(false)
  const [copied, setCopied] = useState(false)

  // Setup canvas contexts and handle resize (with DPR)
  useEffect(() => {
    const setup = () => {
      const dpr = window.devicePixelRatio || 1
      const base = baseCanvasRef.current
      const prev = previewCanvasRef.current
      if (!base || !prev) return
      const parent = base.parentElement
      const w = parent.clientWidth
      const h = parent.clientHeight

      for (const c of [base, prev]) {
        c.style.width = w + 'px'
        c.style.height = h + 'px'
        c.width = Math.floor(w * dpr)
        c.height = Math.floor(h * dpr)
      }

      baseCtxRef.current = base.getContext('2d')
      previewCtxRef.current = prev.getContext('2d')

      // scale for DPR
      baseCtxRef.current.setTransform(dpr, 0, 0, dpr, 0, 0)
      previewCtxRef.current.setTransform(dpr, 0, 0, dpr, 0, 0)

      redraw()
    }

    setup()
    window.addEventListener('resize', setup)
    return () => window.removeEventListener('resize', setup)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // WebSocket connect
  useEffect(() => {
    let ws = new WebSocket(WS_URL(roomId))
    wsRef.current = ws

    ws.onopen = () => {
      setConnected(true)
      ws.send(JSON.stringify({ type: 'join', roomId, user }))
    }
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'init') {
          setStrokes(msg.drawings || [])
          setMessages(msg.chat || [])
          setUsers(msg.users || [])
          requestAnimationFrame(redraw)
        } else if (msg.type === 'presence') {
          setUsers(msg.users || [])
        } else if (msg.type === 'stroke') {
          setStrokes((s) => [...s, msg.stroke])
          drawStroke(baseCtxRef.current, msg.stroke)
        } else if (msg.type === 'remove') {
          setStrokes((s) => s.filter((t) => t.id !== msg.strokeId))
          requestAnimationFrame(redraw)
        } else if (msg.type === 'clear') {
          setStrokes([])
          requestAnimationFrame(redraw)
        } else if (msg.type === 'chat') {
          setMessages((m) => [...m, msg.message])
        }
      } catch (e) {
        console.error('bad ws message', e)
      }
    }
    ws.onclose = () => setConnected(false)
    ws.onerror = () => setConnected(false)

    return () => ws.close()
  }, [roomId, user])

  // Redraw all committed strokes
  const redraw = () => {
    const ctx = baseCtxRef.current
    if (!ctx) return
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    for (const s of strokes) drawStroke(ctx, s)
  }

  useEffect(() => {
    redraw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes])

  const drawStroke = (ctx, stroke) => {
    if (!ctx || !stroke?.points?.length) return
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.lineWidth = stroke.width || 3
    if (stroke.mode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.strokeStyle = 'rgba(0,0,0,1)'
    } else {
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = stroke.color || '#222'
    }

    ctx.beginPath()
    const [x0, y0] = stroke.points[0]
    ctx.moveTo(x0, y0)
    for (let i = 1; i < stroke.points.length; i++) {
      const [x, y] = stroke.points[i]
      ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.restore()
  }

  const sendStroke = (pts, mode) => {
    const stroke = { id: crypto.randomUUID(), points: pts, color, width, mode, user }
    setStrokes((s) => [...s, stroke])
    setUndoStack((u) => [...u, stroke.id])
    setRedoStack([])
    wsRef.current?.send(JSON.stringify({ type: 'stroke', roomId, user, stroke }))
    drawStroke(baseCtxRef.current, stroke)
  }

  // Pointer handlers use preview canvas for live path
  const onPointerDown = (e) => {
    drawing.current = true
    const rect = e.currentTarget.getBoundingClientRect()
    const pt = [e.clientX - rect.left, e.clientY - rect.top]
    e.currentTarget._pts = [pt]
  }
  const onPointerMove = (e) => {
    if (!drawing.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const pt = [e.clientX - rect.left, e.clientY - rect.top]
    e.currentTarget._pts.push(pt)
    const pctx = previewCtxRef.current
    if (!pctx) return
    pctx.clearRect(0, 0, pctx.canvas.width, pctx.canvas.height)
    drawStroke(pctx, { points: e.currentTarget._pts, color, width, mode: tool })
  }
  const onPointerUp = (e) => {
    if (!drawing.current) return
    drawing.current = false
    const pts = e.currentTarget._pts || []
    e.currentTarget._pts = []
    const pctx = previewCtxRef.current
    pctx && pctx.clearRect(0, 0, pctx.canvas.width, pctx.canvas.height)
    if (pts.length > 1) sendStroke(pts, tool)
  }

  const sendChat = () => {
    const text = chatInput.trim()
    if (!text) return
    const message = { id: crypto.randomUUID(), text, user, ts: Date.now() }
    wsRef.current?.send(JSON.stringify({ type: 'chat', roomId, user, message }))
    setChatInput('')
  }

  const exportPng = () => {
    const base = baseCanvasRef.current
    if (!base) return
    const url = base.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `whiteboard-${roomId}.png`
    a.click()
  }

  const handleUndo = () => {
    setStrokes((s) => {
      if (!s.length) return s
      const last = s[s.length - 1]
      setUndoStack((u) => (u.includes(last.id) ? u : [...u, last.id]))
      setRedoStack((r) => [last.id, ...r])
      wsRef.current?.send(JSON.stringify({ type: 'remove', roomId, user, strokeId: last.id }))
      return s.slice(0, -1)
    })
  }

  const handleRedo = () => {
    setRedoStack((r) => {
      if (!r.length) return r
      const [id, ...rest] = r
      const found = undoStack.find((x) => x === id)
      if (found) {
        const stroke = strokes.find((s) => s.id === id)
        if (stroke) {
          wsRef.current?.send(JSON.stringify({ type: 'stroke', roomId, user, stroke }))
          setStrokes((s) => [...s, stroke])
        }
        setUndoStack((u) => u.filter((x) => x !== id))
      }
      return rest
    })
  }

  const clearBoard = () => {
    wsRef.current?.send(JSON.stringify({ type: 'clear', roomId, user }))
    setStrokes([])
    setUndoStack([])
    setRedoStack([])
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {}
  }

  const reconnect = () => {
    try {
      wsRef.current?.close()
    } catch {}
    // new WS will be created by the effect on next render
    // Force re-run by changing roomId hash (no-op):
    window.location.hash = `r=${Date.now()}`
    setTimeout(() => {
      // actually recreate
      const ws = new WebSocket(WS_URL(roomId))
      wsRef.current = ws
      ws.onopen = () => {
        setConnected(true)
        ws.send(JSON.stringify({ type: 'join', roomId, user }))
      }
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data)
          if (msg.type === 'init') {
            setStrokes(msg.drawings || [])
            setMessages(msg.chat || [])
            requestAnimationFrame(redraw)
          } else if (msg.type === 'stroke') {
            setStrokes((s) => [...s, msg.stroke])
            drawStroke(baseCtxRef.current, msg.stroke)
          } else if (msg.type === 'chat') {
            setMessages((m) => [...m, msg.message])
          }
        } catch {}
      }
      ws.onclose = () => setConnected(false)
      ws.onerror = () => setConnected(false)
    }, 10)
  }

  return (
    <div style={{ display: 'flex', height: '100vh' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 8, borderBottom: '1px solid #eee', display: 'flex', gap: 8, alignItems: 'center' }}>
          <strong>Room: {roomId}</strong>
          <button onClick={() => setTool('pen')} style={{ background: tool==='pen' ? '#ddd' : undefined }}>Pen</button>
          <button onClick={() => setTool('eraser')} style={{ background: tool==='eraser' ? '#ddd' : undefined }}>Eraser</button>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          <input type="range" min={1} max={40} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
          <button onClick={() => handleUndo()} disabled={!undoStack.length}>Undo</button>
          <button onClick={() => handleRedo()} disabled={!redoStack.length}>Redo</button>
          <button onClick={() => clearBoard()}>Clear</button>
          <button onClick={exportPng}>Export PNG</button>
          <button onClick={copyLink}>{copied ? 'Copied!' : 'Share link'}</button>
          <div style={{ marginLeft: 'auto' }}>
            <Presence users={users} />
          </div>
          <span style={{ color: connected ? 'green' : 'crimson', marginLeft: 8 }}>
            {connected ? 'Connected' : <span>Disconnected <button onClick={reconnect}>Reconnect</button></span>}
          </span>
          <span style={{ marginLeft: 8, color: '#666' }}>You are {user}</span>
        </div>
        <div style={{ flex: 1, position: 'relative', background: '#fff' }}>
          <canvas
            ref={baseCanvasRef}
            style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
          />
          <canvas
            ref={previewCanvasRef}
            style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          />
        </div>
      </div>

      <div style={{ width: 320, borderLeft: '1px solid #eee', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 8, borderBottom: '1px solid #eee' }}>
          <strong>Chat</strong>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
          {messages.map((m) => (
            <div key={m.id} style={{ marginBottom: 8 }}>
              <span style={{ color: '#555' }}>{m.user || 'Anon'}: </span>
              <span>{m.text}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, padding: 8 }}>
          <input
            placeholder="Type a message"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendChat()}
            style={{ flex: 1 }}
          />
          <button onClick={sendChat}>Send</button>
        </div>
      </div>
    </div>
  )
}

