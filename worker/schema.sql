-- zzzblog-comments D1 表结构
-- 部署时手动执行：npx wrangler d1 execute zzzblog-comments --remote --file=./schema.sql
-- 可重复执行（IF NOT EXISTS），不会 DROP 数据。

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_slug TEXT NOT NULL,
  post_title TEXT NOT NULL DEFAULT '',
  post_url TEXT NOT NULL DEFAULT '',
  parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  email_hash TEXT,
  url TEXT,
  content TEXT NOT NULL,
  content_html TEXT NOT NULL,
  ip_hash TEXT NOT NULL DEFAULT '',
  ua TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'spam')),
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_post_status_created
  ON comments (post_slug, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comments_status_created
  ON comments (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comments_parent
  ON comments (parent_id);

CREATE INDEX IF NOT EXISTS idx_comments_ip
  ON comments (ip_hash, post_slug, created_at);

CREATE INDEX IF NOT EXISTS idx_comments_email_hash
  ON comments (email_hash);

CREATE TABLE IF NOT EXISTS comment_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment
  ON comment_likes (comment_id);

CREATE INDEX IF NOT EXISTS idx_comment_likes_user
  ON comment_likes (user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  post_slug TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup
  ON rate_limits (ip_hash, post_slug, created_at);

CREATE TABLE IF NOT EXISTS page_views (
  post_slug TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS page_view_visits (
  post_slug TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  visit_day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_slug, visitor_id, visit_day)
);

CREATE INDEX IF NOT EXISTS idx_page_view_visits_day
  ON page_view_visits (visit_day);

