// Matches the "critical" thresholds the voice agent and README use
export const SDWAN_SLA = {
  latencyMs: 150,
  packetLossPct: 3,
  jitterMs: 50,
}

// Gaps longer than this (collector stopped) do not produce a rate
const MAX_SAMPLE_GAP_SECONDS = 300

// CTE "interface_rates" with per-sample byte deltas and rates derived from the
// cumulative counters. Counter resets and long gaps yield NULL instead of a spike.
// startExpr and endExpr are SQL expressions evaluating to TIMESTAMPTZ.
export function interfaceRatesCte(startExpr: string, endExpr = 'now()'): string {
  return `
    interface_samples AS (
      SELECT
        ts,
        interface,
        speed,
        rx_bytes - lag(rx_bytes) OVER w AS rx_diff,
        tx_bytes - lag(tx_bytes) OVER w AS tx_diff,
        epoch(ts) - epoch(lag(ts) OVER w) AS secs
      FROM interface_metrics
      WHERE ts >= (${startExpr}) - INTERVAL 5 MINUTE AND ts < ${endExpr}
      WINDOW w AS (PARTITION BY interface ORDER BY ts)
    ),
    interface_rates AS (
      SELECT
        ts,
        interface,
        speed,
        secs,
        CASE WHEN secs > 1 AND secs < ${MAX_SAMPLE_GAP_SECONDS} AND rx_diff >= 0 THEN rx_diff END AS rx_delta,
        CASE WHEN secs > 1 AND secs < ${MAX_SAMPLE_GAP_SECONDS} AND tx_diff >= 0 THEN tx_diff END AS tx_delta,
        CASE WHEN secs > 1 AND secs < ${MAX_SAMPLE_GAP_SECONDS} AND rx_diff >= 0 THEN rx_diff / secs END AS rx_rate,
        CASE WHEN secs > 1 AND secs < ${MAX_SAMPLE_GAP_SECONDS} AND tx_diff >= 0 THEN tx_diff / secs END AS tx_rate
      FROM interface_samples
      WHERE ts >= ${startExpr}
    )
  `
}
