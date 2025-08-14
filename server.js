
// ✅ CircuLab Backend with Admin & PIN Logic
const express = require('express');
const cors = require('cors');
const app = express();
const port = process.env.PORT || 3000;

app.use(cors({
  origin: ['https://circulab.netlify.app', 'http://localhost:5500', 'http://127.0.0.1:5500', 'http://localhost:5173'],
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'x-player-pin', 'x-admin-token']
}));
app.use(express.json());

const sectorConfig = {
  Bioenergy: { unitCost: 100, esgPenalty: 5, externalityPerUnit: 2 },
  Biopharma: { unitCost: 120, esgBonus: 10, externalityPerUnit: 0 },
  Forestry: { unitCost: 80, esgBonus: 5, externalityPerUnit: -1 },
  Agrobiotech: { unitCost: 90, esgPenalty: 3, externalityPerUnit: 1 },
  Others: { unitCost: 100, esgPenalty: 0, externalityPerUnit: 0 }
};

const randomEvents = [
  { name: "Tech Disruption", description: "Unexpected tech failure affects high-TRL projects.", impact: (data, esg) => data.trl >= 3 ? esg - 10 : esg },
  { name: "Green Funding", description: "Extra ESG points for ESG leaders.", impact: (data, esg) => esg > 60 ? esg + 5 : esg },
  { name: "Policy U-Turn", description: "Global strategies are penalized due to trade uncertainty.", impact: (data, esg) => data.target === "Global" ? esg - 5 : esg }
];

let gameState = {
  scenario: null,
  policyNote: "",
  randomEvent: null,
  submissions: {},
  submissionCount: {},
  playerPIN: null,
  playerPinExpiry: null,
  gmPIN: null,
  gmPinExpiry: null,
  playerBudget: {},
  playerScores: {}
};

const ADMIN_USER = 'Dr. Mishra';
const ADMIN_PASS = '2ai34nID####';
let ADMIN_TOKEN = null;

// Auth middleware
function requireAdmin(req, res, next) {
  if (req.headers['x-admin-token'] === ADMIN_TOKEN) return next();
  return res.status(403).json({ success: false, message: 'Admin access denied' });
}

function requirePlayerPin(req, res, next) {
  if (!gameState.playerPIN) return next();
  if (req.headers['x-player-pin'] === gameState.playerPIN && new Date() < new Date(gameState.playerPinExpiry)) return next();
  return res.status(403).json({ success: false, message: 'Invalid or expired player PIN' });
}

// Admin login
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    ADMIN_TOKEN = Math.random().toString(36).substring(2);
    return res.json({ success: true, token: ADMIN_TOKEN });
  }
  res.json({ success: false });
});

// Generate GM PIN (48h)
app.post('/gm-pin', requireAdmin, (req, res) => {
  const pin = 'GM' + Math.floor(100000 + Math.random() * 900000);
  const expires = new Date(Date.now() + 48 * 60 * 60 * 1000);
  gameState.gmPIN = pin;
  gameState.gmPinExpiry = expires.toISOString();
  res.json({ pin, expires: gameState.gmPinExpiry });
});

// Generate Player PIN (24h)
app.post('/player-pin', requireAdmin, (req, res) => {
  const pin = 'P' + Math.floor(100000 + Math.random() * 900000);
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  gameState.playerPIN = pin;
  gameState.playerPinExpiry = expires.toISOString();
  res.json({ pin, expires: gameState.playerPinExpiry });
});

// Set scenario
app.post('/scenario', requireAdmin, (req, res) => {
  const { scenario, policyNote } = req.body;
  gameState.scenario = scenario;
  gameState.policyNote = policyNote || "";
  gameState.randomEvent = randomEvents[Math.floor(Math.random() * randomEvents.length)];
  gameState.submissions = {};
  gameState.submissionCount = {};
  gameState.playerBudget = {};
  res.json({ success: true, event: gameState.randomEvent });
});

// Get scenario
app.get('/scenario', (req, res) => {
  res.json({ scenario: gameState.scenario, policyNote: gameState.policyNote, randomEvent: gameState.randomEvent });
});

// Submit
app.post('/submit', requirePlayerPin, (req, res) => {
  const { playerId, data } = req.body;
  const config = sectorConfig[data.sector] || sectorConfig["Others"];
  const unitCost = config.unitCost;
  const totalCost = unitCost * data.units;

  if (!gameState.playerBudget[playerId]) gameState.playerBudget[playerId] = 30000;
  if (gameState.playerBudget[playerId] < totalCost) {
    return res.status(400).json({ success: false, message: '💸 Budget exceeded.' });
  }
  gameState.playerBudget[playerId] -= totalCost;

  let baseESG = 50 + (Math.abs(data.trl - data.mrl) === 0 ? 10 : Math.abs(data.trl - data.mrl) === 1 ? -5 : -15);
  const esgDelta = config.esgBonus || -config.esgPenalty || 0;
  baseESG += esgDelta;

  if (gameState.randomEvent && typeof gameState.randomEvent.impact === 'function') {
    baseESG = gameState.randomEvent.impact(data, baseESG);
  }
  const esg = Math.max(0, Math.min(100, baseESG));

  const feedback = data.sector === "Bioenergy" && data.units > 40
    ? "⚠️ Potential land-use pressure."
    : data.sector === "Agrobiotech" && data.trl <= 1
    ? "⚠️ Possible biosafety concerns."
    : data.sector === "Forestry" && data.trl >= 3
    ? "✅ Promotes carbon sequestration."
    : data.sector === "Biopharma"
    ? "✅ May improve public health resilience."
    : "ℹ️ External impacts under observation.";

  const record = { ...data, esg, feedback };

  if (!gameState.submissions[playerId]) gameState.submissions[playerId] = [];
  if (!gameState.submissionCount[playerId]) gameState.submissionCount[playerId] = 0;
  if (gameState.submissionCount[playerId] >= 5) {
    return res.status(400).json({ success: false, message: 'Maximum 5 submissions reached for this scenario.' });
  }

  gameState.submissions[playerId].push(record);
  gameState.submissionCount[playerId] += 1;
  gameState.playerScores[playerId] = (gameState.playerScores[playerId] || 0) + esg;

  res.json({ success: true, esg: record.esg, feedback: record.feedback });
});

// Submissions
app.get('/submissions', (req, res) => {
  res.json(gameState.submissions);
});

// Leaderboard
app.get('/leaderboard', (req, res) => {
  const scores = gameState.playerScores || {};
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  res.json(sorted.map(([name, score]) => ({ name, score })));
});

// Reset
app.post('/reset', requireAdmin, (req, res) => {
  gameState.submissions = {};
  gameState.submissionCount = {};
  gameState.playerBudget = {};
  gameState.playerScores = {};
  gameState.randomEvent = null;
  res.json({ success: true });
});

// CSV exports
app.get('/export/submissions.csv', (req, res) => {
  const map = gameState.submissions || {};
  const rows = [['playerId','scenario','role','sector','strategy','trl','mrl','units','esg']];
  Object.entries(map).forEach(([pid, arr]) => {
    (arr||[]).forEach(r => {
      rows.push([pid, gameState.scenario || '', r.role || '', r.sector || '', r.strategy || '', r.trl ?? '', r.mrl ?? '', r.units ?? '', r.esg ?? '']);
    });
  });
  const csv = rows.map(r => r.map(x => (''+x).replaceAll('"','""')).map(x=>`"${x}"`).join(',')).join('\n');
  res.setHeader('Content-Type','text/csv');
  res.send(csv);
});

app.get('/export/leaderboard.csv', (req, res) => {
  const scores = gameState.playerScores || {};
  const rows = [['name','score']].concat(Object.entries(scores).map(([name, score]) => [name, score]));
  const csv = rows.map(r => r.map(x => (''+x).replaceAll('"','""')).map(x=>`"${x}"`).join(',')).join('\n');
  res.setHeader('Content-Type','text/csv');
  res.send(csv);
});

app.listen(port, () => {
  console.log('✅ CircuLab backend running on port', port);
});
