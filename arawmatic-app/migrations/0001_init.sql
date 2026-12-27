-- Arawmatic Mobile PWA — D1 SQLite Schema (0001_init.sql)
-- Mirrors firmware contract in arawmatic_proto.h and cloud_sync.h

CREATE TABLE IF NOT EXISTS device_state (
  unit_id TEXT PRIMARY KEY,
  mode INTEGER NOT NULL DEFAULT 0,
  actuator_bits INTEGER NOT NULL DEFAULT 0,
  fault_flags INTEGER NOT NULL DEFAULT 0,
  batch_id INTEGER NOT NULL DEFAULT 5,
  resting_cycles INTEGER NOT NULL DEFAULT 0,
  elapsed_sec INTEGER NOT NULL DEFAULT 0,
  remaining_sec INTEGER NOT NULL DEFAULT 0,
  temp_c REAL NOT NULL DEFAULT 29.4,
  humidity_rh REAL NOT NULL DEFAULT 62.0,
  gas_res_ohm INTEGER NOT NULL DEFAULT 42000,
  moisture_pct REAL NOT NULL DEFAULT 62.0,
  thermal_min_c REAL NOT NULL DEFAULT 27.1,
  thermal_avg_c REAL NOT NULL DEFAULT 28.8,
  thermal_max_c REAL NOT NULL DEFAULT 30.2,
  thermal_grid_json TEXT,
  preflight_mask INTEGER NOT NULL DEFAULT 15,
  is_demo INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS batches (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  duration_sec INTEGER NOT NULL,
  start_moisture_pct REAL NOT NULL,
  final_moisture_pct REAL NOT NULL,
  peak_temp_c REAL NOT NULL,
  avg_temp_c REAL NOT NULL,
  cloud_rest_count INTEGER NOT NULL DEFAULT 0,
  acidity_label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL,
  elapsed_sec INTEGER NOT NULL,
  mode INTEGER NOT NULL,
  temp_c REAL NOT NULL,
  humidity_rh REAL NOT NULL,
  moisture_pct REAL NOT NULL,
  gas_res_ohm INTEGER NOT NULL,
  thermal_max_c REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_telemetry_batch_elapsed
  ON telemetry_history (batch_id, elapsed_sec);

CREATE TABLE IF NOT EXISTS command_queue (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  cmd_type INTEGER NOT NULL,
  cmd_name TEXT NOT NULL,
  payload_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  acked_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_command_queue_unit_status
  ON command_queue (unit_id, status, created_at);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_settings (
  unit_id TEXT PRIMARY KEY,
  push_enabled INTEGER NOT NULL DEFAULT 1,
  email_enabled INTEGER NOT NULL DEFAULT 0,
  backup_email TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts_log (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  alert_type INTEGER NOT NULL,
  severity TEXT NOT NULL,
  title_en TEXT NOT NULL,
  body_en TEXT NOT NULL,
  title_tl TEXT NOT NULL,
  body_tl TEXT NOT NULL,
  value_c REAL,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alerts_log_created
  ON alerts_log (unit_id, created_at DESC);

-- Initial settings for Arawmatic #01
INSERT OR IGNORE INTO alert_settings (unit_id, push_enabled, email_enabled, backup_email, language, updated_at)
VALUES ('arawmatic-01', 1, 0, '', 'en', unixepoch());

-- Initial idle standby state for Batch #05
INSERT OR IGNORE INTO device_state (
  unit_id, mode, actuator_bits, fault_flags, batch_id, resting_cycles,
  elapsed_sec, remaining_sec, temp_c, humidity_rh, gas_res_ohm, moisture_pct,
  thermal_min_c, thermal_avg_c, thermal_max_c, thermal_grid_json,
  preflight_mask, is_demo, updated_at
)
VALUES (
  'arawmatic-01', 0, 0, 0, 5, 0,
  0, 0, 29.4, 62.0, 42000, 62.0,
  27.2, 28.9, 30.4, NULL,
  15, 0, unixepoch()
);

-- Seeded completed batches for Dariano Cacao Farm so History charts work immediately
INSERT OR IGNORE INTO batches (id, label, status, started_at, ended_at, duration_sec, start_moisture_pct, final_moisture_pct, peak_temp_c, avg_temp_c, cloud_rest_count, acidity_label)
VALUES
  (4, 'Batch #04', 'complete', unixepoch() - 259200, unixepoch() - 237000, 22200, 58.0, 6.8, 39.2, 35.8, 2, 'Optimal'),
  (3, 'Batch #03', 'complete', unixepoch() - 432000, unixepoch() - 408600, 23400, 60.5, 6.9, 40.8, 36.1, 3, 'Normal'),
  (2, 'Batch #02', 'complete', unixepoch() - 604800, unixepoch() - 583200, 21600, 56.2, 7.0, 38.7, 35.2, 1, 'Optimal');

-- Seeded history samples for Batch #04 (12 points over 6h10m)
INSERT INTO telemetry_history (batch_id, recorded_at, elapsed_sec, mode, temp_c, humidity_rh, moisture_pct, gas_res_ohm, thermal_max_c)
VALUES
  (4, unixepoch() - 259200, 0, 2, 29.8, 64.0, 58.0, 24000, 30.8),
  (4, unixepoch() - 257200, 2000, 2, 34.2, 56.0, 51.4, 26500, 35.4),
  (4, unixepoch() - 255200, 4000, 2, 37.1, 48.0, 44.2, 29800, 38.1),
  (4, unixepoch() - 253200, 6000, 3, 38.6, 44.0, 38.5, 31200, 39.2),
  (4, unixepoch() - 251200, 8000, 2, 35.4, 42.0, 33.0, 33600, 36.7),
  (4, unixepoch() - 249200, 10000, 2, 37.8, 37.0, 26.8, 36900, 38.9),
  (4, unixepoch() - 247200, 12000, 3, 38.1, 34.0, 21.4, 37500, 39.0),
  (4, unixepoch() - 245200, 14000, 2, 36.0, 31.0, 16.5, 39800, 37.2),
  (4, unixepoch() - 243200, 16000, 2, 37.4, 27.0, 12.1, 41900, 38.5),
  (4, unixepoch() - 241200, 18000, 2, 36.8, 24.0, 9.2, 43400, 37.8),
  (4, unixepoch() - 239200, 20000, 4, 34.5, 22.0, 7.5, 45200, 35.6),
  (4, unixepoch() - 237000, 22200, 5, 32.1, 20.5, 6.8, 46800, 33.0);

-- Seeded history samples for Batch #03 (12 points over 6h30m, includes hotspot event)
INSERT INTO telemetry_history (batch_id, recorded_at, elapsed_sec, mode, temp_c, humidity_rh, moisture_pct, gas_res_ohm, thermal_max_c)
VALUES
  (3, unixepoch() - 432000, 0, 2, 29.2, 66.0, 60.5, 22100, 30.2),
  (3, unixepoch() - 429900, 2100, 2, 34.8, 58.0, 54.0, 23800, 36.0),
  (3, unixepoch() - 427800, 4200, 2, 37.9, 51.0, 46.8, 25400, 39.2),
  (3, unixepoch() - 425700, 6300, 3, 39.6, 47.0, 40.5, 26000, 40.8),
  (3, unixepoch() - 423600, 8400, 2, 35.8, 45.0, 35.1, 27900, 37.1),
  (3, unixepoch() - 421500, 10500, 2, 38.2, 40.0, 29.0, 29500, 39.4),
  (3, unixepoch() - 419400, 12600, 3, 39.1, 36.0, 23.6, 30800, 40.3),
  (3, unixepoch() - 417300, 14700, 2, 36.4, 33.0, 18.2, 32600, 37.6),
  (3, unixepoch() - 415200, 16800, 2, 37.3, 29.0, 13.7, 34100, 38.2),
  (3, unixepoch() - 413100, 18900, 3, 38.0, 26.0, 10.1, 35200, 39.5),
  (3, unixepoch() - 411000, 21000, 4, 34.9, 23.0, 7.9, 36900, 36.0),
  (3, unixepoch() - 408600, 23400, 5, 32.4, 21.0, 6.9, 38200, 33.4);

-- Seeded history samples for Batch #02 (12 points over 6h00m)
INSERT INTO telemetry_history (batch_id, recorded_at, elapsed_sec, mode, temp_c, humidity_rh, moisture_pct, gas_res_ohm, thermal_max_c)
VALUES
  (2, unixepoch() - 604800, 0, 2, 29.5, 61.0, 56.2, 25500, 30.4),
  (2, unixepoch() - 602800, 2000, 2, 33.6, 54.0, 49.8, 28100, 34.7),
  (2, unixepoch() - 600800, 4000, 2, 36.2, 47.0, 42.6, 31400, 37.3),
  (2, unixepoch() - 598800, 6000, 2, 37.1, 42.0, 35.9, 33900, 38.2),
  (2, unixepoch() - 596800, 8000, 3, 37.9, 39.0, 30.2, 35200, 38.7),
  (2, unixepoch() - 594800, 10000, 2, 35.2, 35.0, 24.8, 37600, 36.1),
  (2, unixepoch() - 592800, 12000, 2, 36.6, 32.0, 19.3, 40100, 37.5),
  (2, unixepoch() - 590800, 14000, 2, 36.9, 28.0, 14.9, 41800, 37.9),
  (2, unixepoch() - 588800, 16000, 2, 36.1, 25.0, 11.4, 43900, 37.0),
  (2, unixepoch() - 586800, 18000, 4, 34.4, 23.0, 8.6, 45600, 35.3),
  (2, unixepoch() - 585000, 19800, 4, 33.2, 22.0, 7.6, 46900, 34.0),
  (2, unixepoch() - 583200, 21600, 5, 31.8, 20.8, 7.0, 48100, 32.5);

-- Seed one resolved historical alert so the Alerts drawer looks real
INSERT OR IGNORE INTO alerts_log (
  id, unit_id, alert_type, severity,
  title_en, body_en, title_tl, body_tl,
  value_c, acknowledged, created_at
)
VALUES (
  'seed-alert-batch-04',
  'arawmatic-01',
  3,
  'ok',
  'Batch #04 Drying Complete',
  'Final moisture reached 6.8% with Optimal acidity. Ready to unload.',
  'Tapos na ang Batch #04',
  'Umabot na sa 6.8% ang moisture at Sakto ang asim. Puwede nang hanguin.',
  33.0,
  1,
  unixepoch() - 237000
);
