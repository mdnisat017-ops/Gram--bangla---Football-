# Gram Bangla Football

## Run
Install Node.js 18+, then: `npm install` and `npm start`. Open http://localhost:3000.
Each player needs their own account. To test alone, use two different browsers.

## Put it online (example: Render.com)
1. Push this folder to a GitHub repository.
2. New > Web Service. Build: `npm install`. Start: `npm start`.
3. To keep accounts after restarts, attach a persistent disk and set `DATA_DIR` to its mount path.
Any host that runs Node with WebSockets works. Use one instance only (rooms live in memory).

## Controls
Move: WASD/arrows. Shoot: Space. Pass: J. Tackle: K. Sprint: Shift. Phones: joystick and buttons.

## Rules
3-minute matches. Online modes contain only real players, up to 5 v 5; empty places stay empty.
Public matches start 20 s after a second player arrives (at once with 10). Disconnected players have 30 s to return.
The first player placed on each team is the keeper, with a longer reach near goal.

## Not included yet
Friends list, settings screen, corners/throw-ins/fouls, sound. Data is a JSON file (use PostgreSQL to grow). Login tokens do not expire.
