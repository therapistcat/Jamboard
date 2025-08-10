# Realtime Whiteboard MVP

A simple Jamboard-style whiteboard: realtime drawing, chat, rooms, and PNG export.

## Stack
- Frontend: React + Vite + JS
- Backend: FastAPI + WebSockets (in-memory store)

## Dev setup

### Frontend
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

### Backend
```
cd backend
python -m venv .venv
.venv\\Scripts\\python -m pip install -r requirements.txt
.venv\\Scripts\\python -m uvicorn main:app --reload --port 8000
```
Backend runs on http://127.0.0.1:8000

## Usage
1. Open http://localhost:5173
2. Create a room or enter a room ID
3. Share the /r/<roomId> URL and open it in another tab/window
4. Draw with Pen or Eraser; use chat to talk; Export PNG to download the canvas

## Notes
- Storage is in-memory per server process. Restarting backend clears rooms.
- WebSocket path: ws://127.0.0.1:8000/ws/{roomId}
- Username auto-generated and stored in localStorage.

## Next
- Persistence (MongoDB)
- Undo/redo
- Better shapes and colors palette

