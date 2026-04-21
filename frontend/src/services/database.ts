import * as SQLite from 'expo-sqlite';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export type Recording = {
  id: string;
  category: string;
  title: string;
  transcript: string;
  extracted_action: string | null;
  reminder_datetime: string | null;
  calendar_event_id: string | null;
  links: string; // JSON string of LinkItem[]
  duration_seconds: number;
  created_at: string;
};

export type CategoryDef = {
  name: string;
  color: string;
  triggers: string; // JSON string of string[]
  sort_order: number;
};

export type LinkItem = { label: string; url: string };

const DEFAULT_CATEGORIES: Omit<CategoryDef, 'sort_order'>[] = [
  { name: 'Hopper', color: '#8E8E93', triggers: JSON.stringify(["prebiotic soda","flavors","packaging","carbonation","marketing","distribution","hopper","ingredients","gut health","probiotics","retail","shelf life","recipe","formulation","brand","launch"]) },
  { name: 'Vinayak Screens', color: '#5E5CE6', triggers: JSON.stringify(["printing","clients","workshops","production","vinayak","nickel","cobalt","copper","scrap","mesh","screen printing","plating","filtration","metal","alloy","orders","shipment","factory"]) },
  { name: 'To-Dos', color: '#30D158', triggers: JSON.stringify(["action items","tasks","I need to","buy","send","fix","call","schedule","complete","finish","submit","prepare"]) },
  { name: 'Reminders', color: '#FF9F0A', triggers: JSON.stringify(["specific times","dates","remind","remember","tomorrow","next week","deadline","appointment","meeting","alarm","due date","follow up"]) },
  { name: 'Ideas / Brainstorm', color: '#64D2FF', triggers: JSON.stringify(["general thoughts","what if","brainstorm","concept","idea","experiment","explore","pitch","strategy","vision"]) },
];

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = (async () => {
    const database = await SQLite.openDatabaseAsync('secondbrain.db');
    try {
      await initTables(database);
    } catch (e) {
      console.warn('[DB] initTables error (may already exist):', e);
    }
    return database;
  })();
  return dbPromise;
}

async function initTables(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      transcript TEXT NOT NULL,
      extracted_action TEXT,
      reminder_datetime TEXT,
      calendar_event_id TEXT,
      links TEXT DEFAULT '[]',
      duration_seconds REAL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      name TEXT PRIMARY KEY,
      color TEXT NOT NULL,
      triggers TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER DEFAULT 0
    );
  `);

  // Seed default categories if empty
  const count = await database.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) as cnt FROM categories');
  if (count && count.cnt === 0) {
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const c = DEFAULT_CATEGORIES[i];
      await database.runAsync(
        'INSERT INTO categories (name, color, triggers, sort_order) VALUES (?, ?, ?, ?)',
        [c.name, c.color, c.triggers, i]
      );
    }
  }
}

// ─── Recording CRUD ───

export async function getAllRecordings(category?: string): Promise<Recording[]> {
  const database = await getDatabase();
  if (category) {
    return database.getAllAsync<Recording>(
      'SELECT * FROM recordings WHERE category = ? ORDER BY created_at DESC', [category]
    );
  }
  return database.getAllAsync<Recording>('SELECT * FROM recordings ORDER BY created_at DESC');
}

export async function getRecording(id: string): Promise<Recording | null> {
  const database = await getDatabase();
  return database.getFirstAsync<Recording>('SELECT * FROM recordings WHERE id = ?', [id]);
}

export async function insertRecording(rec: Recording): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO recordings (id, category, title, transcript, extracted_action, reminder_datetime, calendar_event_id, links, duration_seconds, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [rec.id, rec.category, rec.title, rec.transcript, rec.extracted_action, rec.reminder_datetime, rec.calendar_event_id, rec.links, rec.duration_seconds, rec.created_at]
  );
}

export async function updateRecording(id: string, fields: Partial<Recording>): Promise<Recording | null> {
  const database = await getDatabase();
  const sets: string[] = [];
  const vals: any[] = [];
  for (const [k, v] of Object.entries(fields)) {
    if (k !== 'id' && v !== undefined) {
      sets.push(`${k} = ?`);
      vals.push(v);
    }
  }
  if (sets.length > 0) {
    vals.push(id);
    await database.runAsync(`UPDATE recordings SET ${sets.join(', ')} WHERE id = ?`, vals);
  }
  return getRecording(id);
}

export async function deleteRecording(id: string): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM recordings WHERE id = ?', [id]);
}

// ─── Category CRUD ───

export async function getAllCategories(): Promise<CategoryDef[]> {
  const database = await getDatabase();
  return database.getAllAsync<CategoryDef>('SELECT * FROM categories ORDER BY sort_order ASC');
}

export async function createCategory(name: string, color: string, triggers: string[]): Promise<void> {
  const database = await getDatabase();
  const maxOrder = await database.getFirstAsync<{ m: number }>('SELECT COALESCE(MAX(sort_order), -1) as m FROM categories');
  await database.runAsync(
    'INSERT INTO categories (name, color, triggers, sort_order) VALUES (?, ?, ?, ?)',
    [name, color, JSON.stringify(triggers), (maxOrder?.m ?? -1) + 1]
  );
}

export async function updateCategory(oldName: string, fields: { name?: string; color?: string; triggers?: string[]; sort_order?: number }): Promise<void> {
  const database = await getDatabase();
  const sets: string[] = [];
  const vals: any[] = [];
  if (fields.name !== undefined) { sets.push('name = ?'); vals.push(fields.name); }
  if (fields.color !== undefined) { sets.push('color = ?'); vals.push(fields.color); }
  if (fields.triggers !== undefined) { sets.push('triggers = ?'); vals.push(JSON.stringify(fields.triggers)); }
  if (fields.sort_order !== undefined) { sets.push('sort_order = ?'); vals.push(fields.sort_order); }
  if (sets.length > 0) {
    vals.push(oldName);
    await database.runAsync(`UPDATE categories SET ${sets.join(', ')} WHERE name = ?`, vals);
  }
  // Cascade rename to recordings
  if (fields.name && fields.name !== oldName) {
    await database.runAsync('UPDATE recordings SET category = ? WHERE category = ?', [fields.name, oldName]);
  }
}

export async function deleteCategory(name: string): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM categories WHERE name = ?', [name]);
}

// ─── Helpers ───

export function parseLinks(linksJson: string): LinkItem[] {
  try { return JSON.parse(linksJson); } catch { return []; }
}

export function stringifyLinks(links: LinkItem[]): string {
  return JSON.stringify(links);
}

export function parseTriggers(triggersJson: string): string[] {
  try { return JSON.parse(triggersJson); } catch { return []; }
}
