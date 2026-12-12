import type { DuckDBConnection } from '@duckdb/node-api'
import { INCIDENT_SCHEMA } from './incident-schema'
import { INVENTORY_SCHEMA } from './inventory'

// Append-only list; each migration runs once, in order, inside a transaction
const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE metrics_meta (
        key VARCHAR PRIMARY KEY,
        value VARCHAR
      );

      -- Raw cumulative counters; rates are derived at query time with lag()
      CREATE TABLE interface_metrics (
        ts TIMESTAMPTZ NOT NULL,
        interface VARCHAR NOT NULL,
        rx_bytes BIGINT,
        tx_bytes BIGINT,
        rx_packets BIGINT,
        tx_packets BIGINT,
        rx_errors BIGINT,
        tx_errors BIGINT,
        link_up BOOLEAN,
        speed DOUBLE
      );

      CREATE TABLE sdwan_metrics (
        ts TIMESTAMPTZ NOT NULL,
        health_check VARCHAR,
        interface VARCHAR NOT NULL,
        latency DOUBLE,
        jitter DOUBLE,
        packet_loss DOUBLE,
        status VARCHAR
      );

      CREATE TABLE system_metrics (
        ts TIMESTAMPTZ NOT NULL,
        cpu DOUBLE,
        memory DOUBLE,
        disk DOUBLE,
        sessions BIGINT,
        uptime BIGINT
      );

      CREATE TABLE client_counts (
        ts TIMESTAMPTZ NOT NULL,
        wifi_clients INTEGER,
        switch_clients INTEGER
      );

      CREATE TABLE client_snapshots (
        ts TIMESTAMPTZ NOT NULL,
        kind VARCHAR NOT NULL,
        mac VARCHAR,
        ip VARCHAR,
        hostname VARCHAR,
        ssid VARCHAR,
        signal DOUBLE,
        snr DOUBLE,
        channel INTEGER,
        switch_name VARCHAR,
        port VARCHAR,
        vlan VARCHAR
      );

      -- device_key is the lowercase MAC, or "switch:<switch>:<port>" for switch
      -- ports whose MAC is unknown. baseline marks devices present when the
      -- inventory started, so they are not reported as new.
      CREATE TABLE devices (
        device_key VARCHAR PRIMARY KEY,
        mac VARCHAR,
        source VARCHAR,
        ip VARCHAR,
        hostname VARCHAR,
        ssid VARCHAR,
        switch_name VARCHAR,
        port VARCHAR,
        first_seen TIMESTAMPTZ NOT NULL,
        last_seen TIMESTAMPTZ NOT NULL,
        baseline BOOLEAN NOT NULL DEFAULT false
      );

      -- FortiView realtime values: bytes of the sessions active at poll time
      CREATE TABLE device_traffic (
        ts TIMESTAMPTZ NOT NULL,
        ip VARCHAR NOT NULL,
        mac VARCHAR,
        hostname VARCHAR,
        sent_bytes BIGINT,
        rcvd_bytes BIGINT,
        sessions INTEGER,
        tx_bandwidth DOUBLE,
        rx_bandwidth DOUBLE
      );

      CREATE TABLE app_traffic (
        ts TIMESTAMPTZ NOT NULL,
        app_id INTEGER NOT NULL,
        app_name VARCHAR,
        category VARCHAR,
        sent_bytes BIGINT,
        rcvd_bytes BIGINT,
        sessions INTEGER
      );

      -- The FortiGate memory log returns the same rows on every poll, so events
      -- are keyed by a content hash
      CREATE TABLE security_events (
        event_hash VARCHAR PRIMARY KEY,
        ts TIMESTAMPTZ NOT NULL,
        collected_at TIMESTAMPTZ NOT NULL,
        type VARCHAR,
        severity VARCHAR,
        src_ip VARCHAR,
        dst_ip VARCHAR,
        src_port INTEGER,
        dst_port INTEGER,
        action VARCHAR,
        message VARCHAR,
        url VARCHAR,
        category VARCHAR,
        hostname VARCHAR,
        username VARCHAR
      );

      CREATE TABLE vpn_status (
        ts TIMESTAMPTZ NOT NULL,
        kind VARCHAR NOT NULL,
        name VARCHAR,
        status VARCHAR,
        remote VARCHAR,
        in_bytes BIGINT,
        out_bytes BIGINT
      );

      CREATE TABLE hardware_metrics (
        ts TIMESTAMPTZ NOT NULL,
        kind VARCHAR NOT NULL,
        sensor VARCHAR,
        value DOUBLE,
        unit VARCHAR,
        status VARCHAR
      );

      -- Hourly rollups, kept after raw rows age out
      CREATE TABLE interface_metrics_1h (
        bucket TIMESTAMPTZ NOT NULL,
        interface VARCHAR NOT NULL,
        avg_rx_rate DOUBLE,
        avg_tx_rate DOUBLE,
        max_rx_rate DOUBLE,
        max_tx_rate DOUBLE,
        rx_bytes BIGINT,
        tx_bytes BIGINT,
        samples INTEGER,
        PRIMARY KEY (bucket, interface)
      );

      CREATE TABLE sdwan_metrics_1h (
        bucket TIMESTAMPTZ NOT NULL,
        health_check VARCHAR NOT NULL,
        interface VARCHAR NOT NULL,
        avg_latency DOUBLE,
        p95_latency DOUBLE,
        max_latency DOUBLE,
        avg_jitter DOUBLE,
        avg_packet_loss DOUBLE,
        max_packet_loss DOUBLE,
        samples INTEGER,
        up_samples INTEGER,
        PRIMARY KEY (bucket, health_check, interface)
      );

      CREATE TABLE system_metrics_1h (
        bucket TIMESTAMPTZ PRIMARY KEY,
        avg_cpu DOUBLE,
        max_cpu DOUBLE,
        avg_memory DOUBLE,
        max_memory DOUBLE,
        avg_disk DOUBLE,
        avg_sessions DOUBLE,
        max_sessions BIGINT,
        samples INTEGER
      );

      CREATE TABLE client_counts_1h (
        bucket TIMESTAMPTZ PRIMARY KEY,
        avg_wifi_clients DOUBLE,
        avg_switch_clients DOUBLE,
        max_wifi_clients INTEGER,
        max_switch_clients INTEGER,
        samples INTEGER
      );
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE collection_attempts (
        ts TIMESTAMPTZ PRIMARY KEY,
        reachable BOOLEAN NOT NULL,
        sources JSON NOT NULL
      );
      ${INVENTORY_SCHEMA};
      ${INCIDENT_SCHEMA};
    `,
  },
]

export async function applyMigrations(connection: DuckDBConnection): Promise<void> {
  await connection.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)
  const reader = await connection.runAndReadAll('SELECT max(version) AS version FROM schema_migrations')
  const current = Number(reader.getRowObjectsJS()[0]?.version ?? 0)

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue
    await connection.run('BEGIN TRANSACTION')
    try {
      await connection.run(migration.sql)
      await connection.run('INSERT INTO schema_migrations (version) VALUES ($1)', [migration.version])
      await connection.run('COMMIT')
    } catch (error) {
      await connection.run('ROLLBACK')
      throw error
    }
  }
}
