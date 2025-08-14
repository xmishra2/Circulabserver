# CircuLab Backend

## Setup
```
npm install
npm start
```

## Admin Login
- Username: Dr. Mishra
- Password: 2ai34nID####

## Routes
- POST /login -> get admin token
- POST /gm-pin -> generate GM PIN (valid 48h)
- POST /player-pin -> generate Player PIN (valid 24h)
- POST /scenario -> set scenario (admin only)
- POST /submit -> submit player move (requires valid player pin if set)
- GET /scenario, /submissions, /leaderboard
- CSV: /export/submissions.csv, /export/leaderboard.csv
