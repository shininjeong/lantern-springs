-- 0002: 떠다니는 등불(1개당 -1초)과 신령 손님 별점
-- 실제 걸린 시간(duration_ms)은 그대로 두고 서버가 검사합니다.
-- 랭킹 기록(score_ms) = 실제 시간 - 등불 수 × 1초  (DB 가 직접 계산)

ALTER TABLE runs
  ADD COLUMN lanterns smallint NOT NULL DEFAULT 0 CHECK (lanterns BETWEEN 0 AND 15),
  ADD COLUMN stars    smallint CHECK (stars IS NULL OR stars BETWEEN 5 AND 15),
  ADD COLUMN score_ms integer GENERATED ALWAYS AS (duration_ms - lanterns * 1000) STORED;

CREATE INDEX runs_finished_score_idx ON runs (score_ms, finished_at) WHERE status = 'finished';

-- 랭킹: 이름마다 가장 좋은 기록(score_ms) 하나
DROP VIEW leaderboard;
CREATE VIEW leaderboard AS
SELECT DISTINCT ON (player_name)
  player_name, score_ms, duration_ms, lanterns, stars, renderer, finished_at
FROM runs
WHERE status = 'finished'
ORDER BY player_name, score_ms, finished_at;
