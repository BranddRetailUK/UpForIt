CREATE TABLE IF NOT EXISTS meta_ad_visits (
 session_id uuid NOT NULL,
 campaign_id varchar(24) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 town varchar(160),
 distance_km double precision,
 PRIMARY KEY(session_id,campaign_id)
);
CREATE INDEX IF NOT EXISTS meta_ad_visits_time ON meta_ad_visits(created_at);
