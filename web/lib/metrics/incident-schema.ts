// Kept free of db imports so the migration loader can initialize independently.
export const INCIDENT_SCHEMA = `
  CREATE TABLE IF NOT EXISTS wan_poll_state (
    interface VARCHAR NOT NULL,
    health_check VARCHAR NOT NULL,
    first_seen TIMESTAMPTZ NOT NULL,
    last_poll TIMESTAMPTZ NOT NULL,
    observed BOOLEAN NOT NULL,
    is_open BOOLEAN NOT NULL,
    streak INTEGER NOT NULL,
    PRIMARY KEY (interface, health_check)
  );

  CREATE TABLE IF NOT EXISTS wan_notices (
    id UUID NOT NULL DEFAULT uuid(),
    ts TIMESTAMPTZ NOT NULL,
    interface VARCHAR NOT NULL,
    health_check VARCHAR NOT NULL,
    kind VARCHAR NOT NULL,
    PRIMARY KEY (interface, health_check, ts)
  );

  -- Only the first omission after an observation is needed to end its interval.
  CREATE TABLE IF NOT EXISTS wan_missing (
    ts TIMESTAMPTZ NOT NULL,
    interface VARCHAR NOT NULL,
    health_check VARCHAR NOT NULL,
    PRIMARY KEY (interface, health_check, ts)
  );
`
