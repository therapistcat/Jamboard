from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Any, List, Set
import asyncio
import secrets


app = FastAPI()

# Allow dev origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory rooms store
rooms: Dict[str, Dict[str, Any]] = {}
lock = asyncio.Lock()

async def get_room(room_id: str) -> Dict[str, Any]:
    async with lock:
        room = rooms.get(room_id)
        if not room:
            room = {"drawings": [], "chat": [], "sockets": set(), "users": set()}
            rooms[room_id] = room
        return room

@app.post("/rooms")
def create_room():
    # short random id
    rid = secrets.token_hex(3)
    rooms[rid] = {"drawings": [], "chat": [], "sockets": set(), "users": set()}
    return {"id": rid}

@app.get("/")
def root():
    return {"status": "ok"}

@app.websocket("/ws/{room_id}")
async def ws_endpoint(websocket: WebSocket, room_id: str):
    await websocket.accept()
    room = await get_room(room_id)
    room["sockets"].add(websocket)

    try:
        while True:
            data = await websocket.receive_text()
            msg = None
            try:
                import json
                msg = json.loads(data)
            except Exception:
                continue

            mtype = msg.get("type")
            user = msg.get("user")

            if mtype == "join":
                # Track presence
                user = msg.get("user")
                if user:
                    setattr(websocket, "_user", user)
                    room.setdefault("users", set()).add(user)
                    await broadcast(room_id, {"type": "presence", "users": list(room["users"])})
                # Send initial state only to the joiner
                await websocket.send_json({
                    "type": "init",
                    "drawings": room.get("drawings", []),
                    "chat": room.get("chat", []),
                    "users": list(room.get("users", set()))
                })
                continue

            if mtype == "stroke":
                stroke = msg.get("stroke")
                if stroke:
                    room["drawings"].append(stroke)
                    await broadcast(room_id, {"type": "stroke", "stroke": stroke})
                continue

            if mtype == "remove":
                stroke_id = msg.get("strokeId")
                if stroke_id:
                    room["drawings"] = [s for s in room.get("drawings", []) if s.get("id") != stroke_id]
                    await broadcast(room_id, {"type": "remove", "strokeId": stroke_id})
                continue

            if mtype == "clear":
                room["drawings"] = []
                await broadcast(room_id, {"type": "clear"})
                continue

            if mtype == "chat":
                message = msg.get("message")
                if message:
                    room["chat"].append(message)
                    await broadcast(room_id, {"type": "chat", "message": message})
                continue

    except WebSocketDisconnect:
        pass
    finally:
        # Cleanup socket and presence
        room = await get_room(room_id)
        room["sockets"].discard(websocket)
        try:
            user = getattr(websocket, "_user", None)
            if user:
                room.setdefault("users", set()).discard(user)
                await broadcast(room_id, {"type": "presence", "users": list(room.get("users", set()))})
        except Exception:
            pass

async def broadcast(room_id: str, message: Dict[str, Any]):
    room = await get_room(room_id)
    dead: List[WebSocket] = []
    for ws in list(room["sockets"]):
        try:
            await ws.send_json(message)
        except Exception:
            dead.append(ws)
    for ws in dead:
        room["sockets"].discard(ws)

