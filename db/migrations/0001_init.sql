-- 0001: 플레이 기록 · 랭킹(뷰) · 방명록
-- 위치·속도 같은 순간 상태는 저장하지 않습니다. 판 시작/끝과 방명록만.

CREATE TABLE runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_hash   text        NOT NULL CHECK (char_length(person_hash) = 64), -- SHA-256(소금 + IP), 원래 IP 는 저장 안 함
  status        text        NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'finished')),
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  player_name   text        CHECK (player_name IS NULL OR char_length(player_name) BETWEEN 2 AND 12),
  duration_ms   integer     CHECK (duration_ms IS NULL OR duration_ms BETWEEN 30000 AND 1800000),
  guests_served smallint    NOT NULL DEFAULT 0 CHECK (guests_served BETWEEN 0 AND 5),
  renderer      text        NOT NULL CHECK (renderer IN ('webgpu', 'webgl')),
  quality       text        NOT NULL CHECK (quality IN ('low', 'medium', 'high')),
  CHECK (
    (status = 'started'  AND finished_at IS NULL AND duration_ms IS NULL AND player_name IS NULL) OR
    (status = 'finished' AND finished_at IS NOT NULL AND duration_ms IS NOT NULL AND player_name IS NOT NULL AND guests_served = 5)
  )
);

CREATE INDEX runs_person_recent_idx ON runs (person_hash, started_at DESC);
CREATE INDEX runs_finished_fast_idx ON runs (duration_ms, finished_at) WHERE status = 'finished';

-- 랭킹: 이름마다 가장 빠른 기록 하나
CREATE VIEW leaderboard AS
SELECT DISTINCT ON (player_name)
  player_name, duration_ms, renderer, finished_at
FROM runs
WHERE status = 'finished'
ORDER BY player_name, duration_ms, finished_at;

CREATE TABLE guestbook (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 12),
  message     text        NOT NULL CHECK (char_length(message) BETWEEN 1 AND 100),
  created_at  timestamptz NOT NULL DEFAULT now(),
  person_hash text        NOT NULL CHECK (char_length(person_hash) = 64),
  hidden      boolean     NOT NULL DEFAULT false -- 문제 글 숨김
);

CREATE INDEX guestbook_recent_idx ON guestbook (created_at DESC) WHERE NOT hidden;
CREATE INDEX guestbook_person_idx ON guestbook (person_hash, created_at DESC);
