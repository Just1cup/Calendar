const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
const fs = require('fs');

// Set UTF-8 as default encoding for special characters in paths
process.env.LANG = 'pt_BR.UTF-8';
process.env.NODE_ENV = process.env.NODE_ENV || 'development';

const app = express();
app.use(cors());
app.use(express.json());
app.use(compression());

// Load .env from project root
const dotenvResult = require('dotenv').config({
  path: path.join(__dirname, '..', '.env')
});
if (dotenvResult.error) {
  console.warn('.env not loaded:', dotenvResult.error);
}

// Helper to safely read and trim environment variables (avoid accidental spaces)
const getEnv = (k) => (typeof process.env[k] === 'string' ? process.env[k].trim() : undefined);

const MISSING = [];
const DB_CONFIG = {
  host: getEnv('DB_HOST'),
  user: getEnv('DB_USER'),
  password: getEnv('DB_PASSWORD'),
  database: getEnv('DB_NAME')
};

if (!DB_CONFIG.host) MISSING.push('DB_HOST');
if (!DB_CONFIG.user) MISSING.push('DB_USER');
if (!DB_CONFIG.password) MISSING.push('DB_PASSWORD');
if (!DB_CONFIG.database) MISSING.push('DB_NAME');

const useMysql = MISSING.length === 0;

if (!useMysql) {
  console.warn('Missing DB configuration. Falling back to local file storage for notes.');
} else {
  // print diagnostic info (mask the password)
  const masked = { ...DB_CONFIG, password: DB_CONFIG.password ? '*****' : undefined };
  console.log('Using MySQL with config (password masked):', masked);
}

let pool = null;
const SUMMARY_TTL = 5 * 1000;
let summaryCache = { ts: 0, data: null };

const fallbackFile = path.join(__dirname, 'notes-fallback.json');
let memoryStore = new Map();

function invalidateSummaryCache() {
  summaryCache = { ts: 0, data: null };
}

function loadFallbackStore() {
  try {
    if (!fs.existsSync(fallbackFile)) return;
    const raw = fs.readFileSync(fallbackFile, 'utf-8');
    const parsed = JSON.parse(raw);
    memoryStore = new Map(parsed.map(({ date, note }) => [date, note || '']));
  } catch (err) {
    console.warn('Failed to load fallback note store:', err.message);
    memoryStore = new Map();
  }
}

function persistFallbackStore() {
  try {
    const payload = JSON.stringify(
      Array.from(memoryStore.entries()).map(([date, note]) => ({ date, note }))
    );
    fs.writeFileSync(fallbackFile, payload, 'utf-8');
  } catch (err) {
    console.warn('Failed to persist fallback note store:', err.message);
  }
}

if (!useMysql) {
  loadFallbackStore();
}

function createPool() {
  pool = mysql.createPool({
    ...DB_CONFIG,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
}

function ensureDatabaseAndTable(cb) {
  const cfg = { ...DB_CONFIG };
  delete cfg.database;
  const conn = mysql.createConnection(cfg);
  conn.connect((err) => {
    if (err) {
      console.error('MySQL connect error (no DB):', err.message);
      return cb(err);
    }

    conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_CONFIG.database}\``, (err2) => {
      if (err2) {
        console.error('Error creating database:', err2.message);
        conn.end();
        return cb(err2);
      }

      const conn2 = mysql.createConnection(DB_CONFIG);
      conn2.connect((err3) => {
        if (err3) {
          console.error('Error connecting to database after creation:', err3.message);
          conn2.end();
          conn.end();
          return cb(err3);
        }

        const createTableSql = `
          CREATE TABLE IF NOT EXISTS notes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            date DATE UNIQUE,
            note TEXT
          )`;

        conn2.query(createTableSql, (err4) => {
          conn2.end();
          conn.end();
          if (err4) {
            console.error('Error creating table:', err4.message);
            return cb(err4);
          }
          console.log('Database and table are ready.');
          return cb(null);
        });
      });
    });
  });
}

function query(sql, params) {
  return new Promise((resolve, reject) => {
    if (!pool) return reject(new Error('DB pool not initialized'));
    pool.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

async function fetchNoteByDate(date) {
  if (!useMysql) {
    return memoryStore.get(date) || '';
  }
  try {
    console.log('Fetching note for date:', date);
    const result = await query('SELECT note FROM notes WHERE DATE(date) = DATE(?)', [date]);
    console.log('Note found:', result.length > 0);
    if (result.length > 0) return result[0].note || '';
    return '';
  } catch (err) {
    console.error('Error fetching note:', err);
    return '';
  }
}

async function fetchAllNotesFromStore() {
  if (!useMysql) {
    return Array.from(memoryStore.entries())
      .map(([date, note]) => ({ date, note: note || '' }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  try {
    console.log('Fetching notes from MySQL...');
    const rows = await query('SELECT DATE_FORMAT(date, "%Y-%m-%d") as date, note FROM notes ORDER BY date ASC');
    console.log('Notes fetched:', rows.length);
    return rows.map((row) => ({ 
      date: row.date || '', 
      note: row.note || '' 
    }));
  } catch (err) {
    console.error('Error fetching notes:', err);
    return [];
  }
}

async function upsertNote(date, note) {
  if (!useMysql) {
    if (note && note.trim()) {
      memoryStore.set(date, note);
    } else {
      memoryStore.delete(date);
    }
    persistFallbackStore();
    invalidateSummaryCache();
    return;
  }
  try {
    console.log('Upserting note for date:', date);
    await query(
      'INSERT INTO notes (date, note) VALUES (DATE(?), ?) ON DUPLICATE KEY UPDATE note = ?',
      [date, note, note]
    );
    console.log('Note upserted successfully');
    invalidateSummaryCache();
  } catch (err) {
    console.error('Error upserting note:', err);
    throw err;
  }
}

async function removeNote(date) {
  if (!useMysql) {
    const existed = memoryStore.delete(date);
    if (existed) {
      persistFallbackStore();
      invalidateSummaryCache();
    }
    return existed ? 1 : 0;
  }
  const result = await query('DELETE FROM notes WHERE date = ?', [date]);
  invalidateSummaryCache();
  return result.affectedRows || 0;
}

app.use((err, req, res, next) => {
  console.error('API Error:', {
    url: req.url,
    method: req.method,
    error: err.message,
    stack: err.stack,
    query: req.query,
    body: req.body
  });
  res.status(500).json({ error: err.message });
});

// Add error logging middleware
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Important: Put more specific routes first
app.get('/notes/summary', async (req, res, next) => {
  const now = Date.now();
  if (summaryCache.data && now - summaryCache.ts < SUMMARY_TTL) {
    return res.json(summaryCache.data);
  }
  try {
    const rows = await fetchAllNotesFromStore();
    const out = rows.map((row) => ({
      date: row.date,
      snippet: (row.note || '').slice(0, 120)
    }));
    summaryCache = { ts: now, data: out };
    return res.json(out);
  } catch (err) {
    next(err);
  }
});

app.get('/notes', async (req, res, next) => {
  try {
    const rows = await fetchAllNotesFromStore();
    return res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Put the :date parameter route last since it's a catch-all
app.get('/notes/:date', async (req, res, next) => {
  const { date } = req.params;
  try {
    const note = await fetchNoteByDate(date);
    return res.json({ note });
  } catch (err) {
    next(err);
  }
});

app.delete('/notes/:date', async (req, res, next) => {
  const { date } = req.params;
  try {
    const affected = await removeNote(date);
    return res.json({ affected });
  } catch (err) {
    next(err);
  }
});

app.post('/notes', async (req, res, next) => {
  const { date, note } = req.body;
  if (!date) return res.status(400).json({ error: 'date is required' });
  try {
    await upsertNote(date, note);
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

const PORT = process.env.PORT || 3000;

function startServer() {
  app.listen(PORT, () => {
    const mode = useMysql ? 'MySQL storage' : 'fallback storage';
    console.log(`Servidor rodando na porta ${PORT} (${mode})`);
  });
}

if (useMysql) {
  ensureDatabaseAndTable((err) => {
    if (err) {
      console.error('Failed to prepare database. Server will not start.');
      process.exit(1);
    }
    createPool();
    startServer();
  });
} else {
  startServer();
}
