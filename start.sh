#!/bin/bash
# Start backend in the background, then start frontend (the exposed port).
# Backend: http://localhost:3001  Frontend (proxy /api -> 3001): http://localhost:5173

cd "$(dirname "$0")/backend"
npm run dev &
BACKEND_PID=$!

cd ../frontend
npm run dev

trap "kill $BACKEND_PID 2>/dev/null" EXIT
