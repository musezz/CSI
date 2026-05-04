const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'foodchain.db');

let db;

function emptyState() {
  return {
    logs: [],
    batches: [],
    handlers: [],
    activity: [],
    notifications: [],
    inventory: []
  };
}

async function initDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inventory_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      materials_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const existing = await db.get('SELECT id FROM app_state WHERE id = 1');
  if (!existing) {
    await db.run(
      'INSERT INTO app_state (id, state_json) VALUES (1, ?)',
      JSON.stringify(emptyState())
    );
  }

  const inventoryExisting = await db.get('SELECT id FROM inventory_state WHERE id = 1');
  if (!inventoryExisting) {
    await db.run(
      'INSERT INTO inventory_state (id, materials_json) VALUES (1, ?)',
      JSON.stringify([])
    );
  }
}

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(__dirname));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, db: 'connected' });
});

app.get('/api/state', async (_req, res) => {
  try {
    const row = await db.get('SELECT state_json FROM app_state WHERE id = 1');
    if (!row) {
      return res.json(emptyState());
    }
    const parsed = JSON.parse(row.state_json || '{}');
    return res.json({ ...emptyState(), ...parsed });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to read state.' });
  }
});

app.put('/api/state', async (req, res) => {
  try {
    const payload = req.body || {};
    const state = {
      logs: Array.isArray(payload.logs) ? payload.logs : [],
      batches: Array.isArray(payload.batches) ? payload.batches : [],
      handlers: Array.isArray(payload.handlers) ? payload.handlers : [],
      activity: Array.isArray(payload.activity) ? payload.activity : [],
      notifications: Array.isArray(payload.notifications) ? payload.notifications : []
    };

    await db.run(
      'UPDATE app_state SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
      JSON.stringify(state)
    );

    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save state.' });
  }
});

app.get('/api/inventory', async (_req, res) => {
  try {
    const row = await db.get('SELECT materials_json FROM inventory_state WHERE id = 1');
    if (!row) {
      return res.json([]);
    }
    return res.json(JSON.parse(row.materials_json || '[]'));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to read inventory.' });
  }
});

app.put('/api/inventory', async (req, res) => {
  try {
    const payload = Array.isArray(req.body) ? req.body : [];
    await db.run(
      'UPDATE inventory_state SET materials_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
      JSON.stringify(payload)
    );
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save inventory.' });
  }
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`FoodChain server running on http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  });


