const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_PATH = path.join(DATA_DIR, 'foodchain.db');

let db;

const STATE_TABLES = {
  logs: { table: 'logs_state', column: 'logs_json' },
  batches: { table: 'batches_state', column: 'batches_json' },
  handlers: { table: 'handlers_state', column: 'handlers_json' },
  activity: { table: 'activity_state', column: 'activity_json' },
  notifications: { table: 'notifications_state', column: 'notifications_json' },
  inventory: { table: 'inventory_state', column: 'materials_json' },
  formulas: { table: 'formulas_state', column: 'formulas_json' }
};

function emptyState() {
  return {
    logs: [],
    batches: [],
    handlers: [],
    activity: [],
    notifications: [],
    inventory: [],
    formulas: []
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

    CREATE TABLE IF NOT EXISTS logs_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      logs_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS batches_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      batches_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS handlers_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      handlers_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS activity_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      activity_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      notifications_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inventory_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      materials_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS formulas_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      formulas_json TEXT NOT NULL,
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

  const legacyRow = await db.get('SELECT state_json FROM app_state WHERE id = 1');
  const legacyState = (() => {
    try {
      return JSON.parse(legacyRow?.state_json || '{}');
    } catch (_error) {
      return {};
    }
  })();

  for (const [key, meta] of Object.entries(STATE_TABLES)) {
    const row = await db.get(`SELECT id FROM ${meta.table} WHERE id = 1`);
    if (!row) {
      const seedValue = Array.isArray(legacyState[key]) ? legacyState[key] : [];
      await db.run(
        `INSERT INTO ${meta.table} (id, ${meta.column}) VALUES (1, ?)`,
        JSON.stringify(seedValue)
      );
    }
  }

  const inventoryExisting = await db.get('SELECT id FROM inventory_state WHERE id = 1');
  if (!inventoryExisting) {
    await db.run(
      'INSERT INTO inventory_state (id, materials_json) VALUES (1, ?)',
      JSON.stringify([])
    );
  }
}

function parseJsonArray(value) {
  if (!value) return [];
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  } catch (_error) {
    return [];
  }
}

async function readStateArray(table, column) {
  const row = await db.get(`SELECT ${column} AS value FROM ${table} WHERE id = 1`);
  return parseJsonArray(row?.value);
}

async function writeStateArray(table, column, value) {
  await db.run(
    `UPDATE ${table} SET ${column} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1`,
    JSON.stringify(Array.isArray(value) ? value : [])
  );
}

function makeBackupName(label) {
  return `${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
}

async function writeBackupSnapshot(label, payload) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const snapshot = {
    label,
    savedAt: new Date().toISOString(),
    payload
  };
  const content = JSON.stringify(snapshot, null, 2);
  await Promise.all([
    fs.promises.writeFile(path.join(BACKUP_DIR, 'latest.json'), content, 'utf8'),
    fs.promises.writeFile(path.join(BACKUP_DIR, makeBackupName(label)), content, 'utf8')
  ]);
}

async function readCombinedState() {
  const [logs, batches, handlers, activity, notifications, inventory, formulas] = await Promise.all([
    readStateArray(STATE_TABLES.logs.table, STATE_TABLES.logs.column),
    readStateArray(STATE_TABLES.batches.table, STATE_TABLES.batches.column),
    readStateArray(STATE_TABLES.handlers.table, STATE_TABLES.handlers.column),
    readStateArray(STATE_TABLES.activity.table, STATE_TABLES.activity.column),
    readStateArray(STATE_TABLES.notifications.table, STATE_TABLES.notifications.column),
    readStateArray(STATE_TABLES.inventory.table, STATE_TABLES.inventory.column),
    readStateArray(STATE_TABLES.formulas.table, STATE_TABLES.formulas.column)
  ]);

  return { logs, batches, handlers, activity, notifications, inventory, formulas };
}

async function writeCombinedState(state) {
  const currentState = await readCombinedState();
  const normalized = {
    logs: Array.isArray(state.logs) ? state.logs : currentState.logs,
    batches: Array.isArray(state.batches) ? state.batches : currentState.batches,
    handlers: Array.isArray(state.handlers) ? state.handlers : currentState.handlers,
    activity: Array.isArray(state.activity) ? state.activity : currentState.activity,
    notifications: Array.isArray(state.notifications) ? state.notifications : currentState.notifications,
    inventory: Array.isArray(state.inventory) ? state.inventory : currentState.inventory,
    formulas: Array.isArray(state.formulas) ? state.formulas : currentState.formulas
  };

  await Promise.all([
    writeStateArray(STATE_TABLES.logs.table, STATE_TABLES.logs.column, normalized.logs),
    writeStateArray(STATE_TABLES.batches.table, STATE_TABLES.batches.column, normalized.batches),
    writeStateArray(STATE_TABLES.handlers.table, STATE_TABLES.handlers.column, normalized.handlers),
    writeStateArray(STATE_TABLES.activity.table, STATE_TABLES.activity.column, normalized.activity),
    writeStateArray(STATE_TABLES.notifications.table, STATE_TABLES.notifications.column, normalized.notifications),
    writeStateArray(STATE_TABLES.inventory.table, STATE_TABLES.inventory.column, normalized.inventory),
    writeStateArray(STATE_TABLES.formulas.table, STATE_TABLES.formulas.column, normalized.formulas)
  ]);

  await db.run(
    'UPDATE app_state SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
    JSON.stringify(normalized)
  );

  await writeBackupSnapshot('state', normalized);

  return normalized;
}

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(__dirname));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, db: 'connected' });
});

app.get('/api/state', async (_req, res) => {
  try {
    const state = await readCombinedState();
    return res.json({ ...emptyState(), ...state });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to read state.' });
  }
});

app.put('/api/state', async (req, res) => {
  try {
    const state = await writeCombinedState(req.body || {});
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
    const payload = Array.isArray(req.body)
      ? req.body
      : Array.isArray(req.body?.inventory)
        ? req.body.inventory
        : [];
    await db.run(
      'UPDATE inventory_state SET materials_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
      JSON.stringify(payload)
    );
    await writeBackupSnapshot('inventory', { inventory: payload });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save inventory.' });
  }
});

app.get('/api/formulas', async (_req, res) => {
  try {
    const row = await db.get('SELECT formulas_json FROM formulas_state WHERE id = 1');
    if (!row) {
      return res.json([]);
    }
    return res.json(JSON.parse(row.formulas_json || '[]'));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to read formulas.' });
  }
});

app.put('/api/formulas', async (req, res) => {
  try {
    const payload = Array.isArray(req.body)
      ? req.body
      : Array.isArray(req.body?.formulas)
        ? req.body.formulas
        : [];
    await db.run(
      'UPDATE formulas_state SET formulas_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
      JSON.stringify(payload)
    );
    await writeBackupSnapshot('formulas', { formulas: payload });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save formulas.' });
  }
});

app.get('/api/backup/latest', async (_req, res) => {
  try {
    const latestPath = path.join(BACKUP_DIR, 'latest.json');
    if (!fs.existsSync(latestPath)) {
      return res.status(404).json({ error: 'No backup found.' });
    }
    const raw = await fs.promises.readFile(latestPath, 'utf8');
    return res.json(JSON.parse(raw));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to read backup.' });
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


