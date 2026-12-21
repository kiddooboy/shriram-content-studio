/* =============================================================================
   Shriram Credit · Content Studio CMS · database schema, version 1
   SQLite 3.37 or later (STRICT tables). Built by db/build.js; see db/README.md.

   Conventions, the same ones WordPress, Drupal, Strapi and Directus follow:
   - Tables are plural, columns snake_case.
   - Entity tables have a surrogate key `id INTEGER PRIMARY KEY` and a public
     reference `ref` (ART-0001, PG-0005, USR-09 …). Screens, links, the
     activity log and the website export use `ref`; joins use `id`. A ref is
     never reused, not even after the row is deleted.
   - Lookup tables (roles, permissions, workflow states, templates …) use a
     natural key: `code TEXT PRIMARY KEY`.
   - Every table is STRICT, so SQLite refuses a value of the wrong type.
   - Times are UTC ISO-8601 text with milliseconds (2026-12-19T08:47:35.469Z).
     The studio shows them in the timezone from settings (Asia/Kolkata).
   - Booleans are INTEGER 0/1 named is_…; JSON is TEXT checked by json_valid().
   - Audit columns: created_at/created_by and updated_at/updated_by. The
     application sets updated_* on every change (db/db.js), as ORMs do.
   - Soft delete: deleted_at/deleted_by. Deleted rows stay for history, and
     uniqueness applies only to rows that are not deleted.
   - Content and author profiles are versioned: every save is a new version
     row. The item points at its current (working), approved and live versions.
   - Foreign keys are enforced (PRAGMA foreign_keys = ON on every connection).
     History is protected by RESTRICT; rows that mean nothing without their
     parent use CASCADE.
   - Rules the database enforces itself are marked with their requirement ID
     from CMS_MVP_Scope_10.12.2026.pdf.
   ============================================================================= */


/* ---------------------------------------------------------------------------
   1. Schema bookkeeping
   --------------------------------------------------------------------------- */

-- One row per applied migration.
CREATE TABLE schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  checksum    TEXT NOT NULL CHECK (length(checksum) = 64),          -- sha256 of the migration file
  applied_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Counters for public references. '{YYYY}' in a prefix becomes the current year.
CREATE TABLE ref_sequences (
  name        TEXT PRIMARY KEY,                                     -- article, page, user, job …
  prefix      TEXT NOT NULL,                                        -- ART-, PUB-{YYYY}-
  width       INTEGER NOT NULL CHECK (width BETWEEN 1 AND 10),     -- zero padding
  last_value  INTEGER NOT NULL DEFAULT 0 CHECK (last_value >= 0)
) STRICT;


/* ---------------------------------------------------------------------------
   2. Environments and settings (CMS-003)
   --------------------------------------------------------------------------- */

CREATE TABLE environments (
  code           TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z0-9]*'),
  name           TEXT NOT NULL UNIQUE,
  base_url       TEXT NOT NULL CHECK (base_url LIKE 'https://%' AND base_url NOT LIKE '%/'),
  is_production  INTEGER NOT NULL DEFAULT 0 CHECK (is_production IN (0, 1)),
  sort_order     INTEGER NOT NULL DEFAULT 0
) STRICT;

-- Key/value settings, as WordPress's wp_options. The value is JSON of the declared type.
CREATE TABLE settings (
  key          TEXT PRIMARY KEY CHECK (key GLOB '[a-z]*.[a-z]*' AND key NOT GLOB '*[^a-z0-9_.]*'),
  value        TEXT NOT NULL CHECK (json_valid(value)),
  value_type   TEXT NOT NULL CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
  label        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by   INTEGER REFERENCES users(id),
  CHECK (CASE value_type
           WHEN 'string'  THEN json_type(value) = 'text'
           WHEN 'number'  THEN json_type(value) IN ('integer', 'real')
           WHEN 'boolean' THEN json_type(value) IN ('true', 'false')
           ELSE json_type(value) IN ('array', 'object') END)
) STRICT;


/* ---------------------------------------------------------------------------
   3. People and access (CMS-001, CMS-002, CMS-003)
   --------------------------------------------------------------------------- */

CREATE TABLE roles (
  code         TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z_]*'),
  name         TEXT NOT NULL UNIQUE,
  description  TEXT NOT NULL,
  is_system    INTEGER NOT NULL DEFAULT 1 CHECK (is_system IN (0, 1)),   -- built in; cannot be removed
  sort_order   INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE permissions (
  code                      TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*.[a-z]*'),
  module                    TEXT GENERATED ALWAYS AS (substr(code, 1, instr(code, '.') - 1)) VIRTUAL,
  name                      TEXT NOT NULL,
  description               TEXT NOT NULL DEFAULT '',
  is_production_admin_only  INTEGER NOT NULL DEFAULT 0 CHECK (is_production_admin_only IN (0, 1))  -- CMS-003
) STRICT;

CREATE TABLE role_permissions (
  role_code        TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code  TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
) STRICT, WITHOUT ROWID;

-- The team a person picks when they ask to join; it decides the role they request.
CREATE TABLE teams (
  code               TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*'),
  name               TEXT NOT NULL UNIQUE,
  default_role_code  TEXT NOT NULL REFERENCES roles(code),
  sort_order         INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE users (
  id                  INTEGER PRIMARY KEY,
  ref                 TEXT NOT NULL UNIQUE,                         -- USR-09; never reused
  account_type        TEXT NOT NULL DEFAULT 'person' CHECK (account_type IN ('person', 'service')),
  full_name           TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  email               TEXT COLLATE NOCASE CHECK (email IS NULL OR (email LIKE '_%@_%._%' AND instr(email, ' ') = 0)),
  mobile              TEXT CHECK (mobile IS NULL OR (length(mobile) = 10 AND mobile NOT GLOB '*[^0-9]*' AND substr(mobile, 1, 1) BETWEEN '6' AND '9')),
  email_verified_at   TEXT,
  mobile_verified_at  TEXT,
  team_code           TEXT REFERENCES teams(code),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled')),
  is_primary_admin    INTEGER NOT NULL DEFAULT 0 CHECK (is_primary_admin IN (0, 1)),
  source              TEXT NOT NULL CHECK (source IN ('setup', 'admin', 'self_signup', 'sso', 'seed', 'system')),
  approved_at         TEXT,                                         -- when an administrator let them in
  approved_by         INTEGER REFERENCES users(id),
  last_sign_in_at     TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by          INTEGER REFERENCES users(id),                 -- NULL when the person signed up themselves
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by          INTEGER REFERENCES users(id),
  deleted_at          TEXT,                                         -- removed: can never sign in again,
  deleted_by          INTEGER REFERENCES users(id),                 -- but history still shows their name
  deletion_reason     TEXT,
  -- a removed person's email and mobile may be erased (DPDP Act, 2023); the name stays for history
  CHECK (account_type = 'service' OR email IS NOT NULL OR deleted_at IS NOT NULL),
  CHECK (is_primary_admin = 0 OR (status = 'active' AND deleted_at IS NULL)),
  CHECK ((deleted_at IS NULL) = (deletion_reason IS NULL))
) STRICT;

CREATE TABLE user_roles (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code   TEXT NOT NULL REFERENCES roles(code),
  granted_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  granted_by  INTEGER REFERENCES users(id),
  PRIMARY KEY (user_id, role_code)
) STRICT, WITHOUT ROWID;

-- Test (UAT) and live (Production) access are granted separately (CMS-003).
CREATE TABLE user_environment_access (
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  environment_code  TEXT NOT NULL REFERENCES environments(code),
  granted_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  granted_by        INTEGER REFERENCES users(id),
  PRIMARY KEY (user_id, environment_code)
) STRICT, WITHOUT ROWID;

-- Requests to join, or for a role, decided by an administrator.
CREATE TABLE access_requests (
  id                   INTEGER PRIMARY KEY,
  user_id              INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_role_code  TEXT REFERENCES roles(code),
  team_code            TEXT REFERENCES teams(code),
  status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'withdrawn')),
  note                 TEXT NOT NULL DEFAULT '',
  requested_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at           TEXT,
  decided_by           INTEGER REFERENCES users(id),
  decision_note        TEXT NOT NULL DEFAULT '',
  CHECK ((status = 'pending') = (decided_at IS NULL))
) STRICT;

-- Company sign-in accounts linked to a user (Microsoft, Google or another OIDC/SAML provider).
CREATE TABLE user_identities (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      TEXT NOT NULL CHECK (provider IN ('microsoft', 'google', 'oidc', 'saml')),
  subject       TEXT NOT NULL,                                       -- the provider's stable user id
  email         TEXT COLLATE NOCASE,
  linked_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at  TEXT,
  UNIQUE (provider, subject)
) STRICT;

-- One-time sign-in codes. Only a hash of the code is stored.
CREATE TABLE otp_challenges (
  id             INTEGER PRIMARY KEY,
  purpose        TEXT NOT NULL CHECK (purpose IN ('signin', 'signup', 'verify_mobile')),
  user_id        INTEGER REFERENCES users(id) ON DELETE CASCADE,
  mobile         TEXT NOT NULL CHECK (length(mobile) = 10 AND mobile NOT GLOB '*[^0-9]*'),
  code_hash      TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at     TEXT NOT NULL,
  resend_after   TEXT NOT NULL,
  attempt_count  INTEGER NOT NULL DEFAULT 0,
  max_attempts   INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  consumed_at    TEXT,
  ip_address     TEXT,
  CHECK (expires_at > created_at),
  CHECK (attempt_count BETWEEN 0 AND max_attempts)
) STRICT;

-- Signed-in sessions. Only a hash of the session token is stored.
CREATE TABLE sessions (
  id                INTEGER PRIMARY KEY,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash        TEXT NOT NULL UNIQUE,
  environment_code  TEXT NOT NULL REFERENCES environments(code),
  auth_method       TEXT NOT NULL CHECK (auth_method IN ('mobile_otp', 'microsoft', 'google', 'oidc', 'saml')),
  mfa_verified_at   TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at      TEXT,
  expires_at        TEXT NOT NULL,
  revoked_at        TEXT,
  revoke_reason     TEXT,
  ip_address        TEXT,
  user_agent        TEXT,
  CHECK (expires_at > created_at)
) STRICT;


/* ---------------------------------------------------------------------------
   4. Content types and categories
   --------------------------------------------------------------------------- */

CREATE TABLE content_types (
  code         TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z_]*'),
  name         TEXT NOT NULL UNIQUE,
  plural_name  TEXT NOT NULL,
  ref_prefix   TEXT NOT NULL UNIQUE,                                 -- ART-, PG-
  url_prefix   TEXT NOT NULL CHECK (url_prefix LIKE '/%' AND url_prefix LIKE '%/'),  -- /blogs/, /
  sort_order   INTEGER NOT NULL DEFAULT 0
) STRICT;

-- Article categories and page sections.
CREATE TABLE categories (
  id            INTEGER PRIMARY KEY,
  ref           TEXT NOT NULL UNIQUE,                                -- CAT-01
  content_type  TEXT NOT NULL REFERENCES content_types(code),
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  slug          TEXT NOT NULL CHECK (slug <> '' AND slug NOT GLOB '*[^a-z0-9-]*' AND slug NOT LIKE '-%' AND slug NOT LIKE '%-' AND instr(slug, '--') = 0),
  description   TEXT NOT NULL DEFAULT '',
  parent_id     INTEGER REFERENCES categories(id),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by    INTEGER NOT NULL REFERENCES users(id),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by    INTEGER REFERENCES users(id),
  deleted_at    TEXT,
  deleted_by    INTEGER REFERENCES users(id),
  CHECK (parent_id IS NULL OR parent_id <> id)
) STRICT;


/* ---------------------------------------------------------------------------
   5. Media library (CMS-038, CMS-039)
   --------------------------------------------------------------------------- */

CREATE TABLE media_assets (
  id               INTEGER PRIMARY KEY,
  ref              TEXT NOT NULL UNIQUE,                             -- MED-001
  file_name        TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  title            TEXT NOT NULL DEFAULT '',
  mime_type        TEXT NOT NULL CHECK (mime_type GLOB '[a-z]*/[a-z0-9]*' AND mime_type NOT GLOB '*[^a-z0-9/.+-]*'),
  media_kind       TEXT GENERATED ALWAYS AS (CASE WHEN mime_type LIKE 'image/%' THEN 'image' WHEN mime_type = 'application/pdf' THEN 'document' ELSE 'other' END) VIRTUAL,
  file_size_bytes  INTEGER CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  width            INTEGER CHECK (width IS NULL OR width > 0),
  height           INTEGER CHECK (height IS NULL OR height > 0),
  storage_path     TEXT,                                             -- object-storage key or file path; NULL if the file is not held here
  site_path        TEXT UNIQUE CHECK (site_path IS NULL OR site_path LIKE '/%'),  -- where the website serves it, for its own blog art
  checksum_sha256  TEXT CHECK (checksum_sha256 IS NULL OR (length(checksum_sha256) = 64 AND checksum_sha256 NOT GLOB '*[^0-9a-f]*')),
  alt_text         TEXT,                                             -- NULL = not written yet (a check flags it)
  is_decorative    INTEGER NOT NULL DEFAULT 0 CHECK (is_decorative IN (0, 1)),
  caption          TEXT NOT NULL DEFAULT '',
  credit           TEXT NOT NULL DEFAULT '',
  uploaded_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  uploaded_by      INTEGER NOT NULL REFERENCES users(id),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by       INTEGER REFERENCES users(id),
  deleted_at       TEXT,
  deleted_by       INTEGER REFERENCES users(id),
  CHECK (is_decorative = 0 OR coalesce(alt_text, '') = ''),          -- decorative images have empty alt text
  CHECK ((width IS NULL) = (height IS NULL))
) STRICT;

-- Where each content version uses a file. Kept by the application on every save.
-- RESTRICT: a file that any version uses can never be hard-deleted (CMS-039).
CREATE TABLE media_references (
  id                  INTEGER PRIMARY KEY,
  media_id            INTEGER NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  content_version_id  INTEGER NOT NULL REFERENCES content_versions(id) ON DELETE CASCADE,
  location            TEXT NOT NULL CHECK (location IN ('featured_image', 'body', 'block')),
  block_key           TEXT,                                          -- which block, when location = 'block'
  CHECK ((location = 'block') = (block_key IS NOT NULL))
) STRICT;


/* ---------------------------------------------------------------------------
   6. Templates, blocks, structured data and disclaimers
      (CMS-008, CMS-009, CMS-010, CMS-033, CMS-044)
   --------------------------------------------------------------------------- */

-- schema.org types the website emits as JSON-LD, and where each field comes from.
CREATE TABLE structured_data_types (
  code           TEXT PRIMARY KEY,                                    -- BlogPosting, FinancialProduct …
  name           TEXT NOT NULL,
  field_mapping  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(field_mapping) AND json_type(field_mapping) = 'array')
) STRICT;

-- Approved layouts. Articles have one template, 'article'.
CREATE TABLE templates (
  code          TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z_]*'),
  content_type  TEXT NOT NULL REFERENCES content_types(code),
  name          TEXT NOT NULL UNIQUE,
  description   TEXT NOT NULL DEFAULT '',
  schema_type   TEXT REFERENCES structured_data_types(code),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0
) STRICT;

-- The approved building blocks. field_schema describes the editing form; there is no free code.
CREATE TABLE block_types (
  code          TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z_]*'),
  name          TEXT NOT NULL UNIQUE,
  description   TEXT NOT NULL DEFAULT '',
  icon          TEXT NOT NULL DEFAULT '',
  is_locked     INTEGER NOT NULL DEFAULT 0 CHECK (is_locked IN (0, 1)),   -- content not editable in the page (disclaimer)
  field_schema  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(field_schema) AND json_type(field_schema) = 'array'),
  sort_order    INTEGER NOT NULL DEFAULT 0
) STRICT;

-- The blocks a new page of each template starts with, in order.
CREATE TABLE template_blocks (
  template_code    TEXT NOT NULL REFERENCES templates(code) ON DELETE CASCADE,
  position         INTEGER NOT NULL CHECK (position >= 1),
  block_type_code  TEXT NOT NULL REFERENCES block_types(code),
  is_required      INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
  PRIMARY KEY (template_code, position)
) STRICT, WITHOUT ROWID;

-- Compliance-approved disclaimer text (CMS-044).
CREATE TABLE disclaimers (
  code        TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z0-9_-]*'),
  name        TEXT NOT NULL UNIQUE,
  body_text   TEXT NOT NULL CHECK (length(trim(body_text)) > 0),
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by  INTEGER REFERENCES users(id),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by  INTEGER REFERENCES users(id)
) STRICT;

-- Which templates must carry which disclaimer. Only administrators may remove one.
CREATE TABLE disclaimer_requirements (
  disclaimer_code  TEXT NOT NULL REFERENCES disclaimers(code) ON DELETE CASCADE,
  template_code    TEXT NOT NULL REFERENCES templates(code) ON DELETE CASCADE,
  PRIMARY KEY (disclaimer_code, template_code)
) STRICT, WITHOUT ROWID;


/* ---------------------------------------------------------------------------
   7. Workflow definition (CMS-013)
   --------------------------------------------------------------------------- */

CREATE TABLE workflow_states (
  code         TEXT PRIMARY KEY CHECK (code GLOB '[a-z]*'),
  name         TEXT NOT NULL UNIQUE,
  tone         TEXT NOT NULL DEFAULT 'gray',                         -- badge colour in the studio
  description  TEXT NOT NULL DEFAULT '',
  is_initial   INTEGER NOT NULL DEFAULT 0 CHECK (is_initial IN (0, 1)),
  sort_order   INTEGER NOT NULL DEFAULT 0
) STRICT;

-- Every move between stages that is allowed. Moves people make need a permission;
-- moves the studio makes itself (is_automatic) follow from an edit, a publish result or an unpublish.
CREATE TABLE workflow_transitions (
  from_state       TEXT NOT NULL REFERENCES workflow_states(code),
  to_state         TEXT NOT NULL REFERENCES workflow_states(code),
  action           TEXT NOT NULL,
  permission_code  TEXT REFERENCES permissions(code),
  is_automatic     INTEGER NOT NULL DEFAULT 0 CHECK (is_automatic IN (0, 1)),
  PRIMARY KEY (from_state, to_state, action),
  CHECK (from_state <> to_state)
) STRICT, WITHOUT ROWID;


/* ---------------------------------------------------------------------------
   8. Author profiles (CMS-052 to CMS-057)
   --------------------------------------------------------------------------- */

CREATE TABLE authors (
  id                   INTEGER PRIMARY KEY,
  ref                  TEXT NOT NULL UNIQUE,                         -- AUT-001
  status               TEXT NOT NULL DEFAULT 'draft' REFERENCES workflow_states(code),
  current_version_id   INTEGER,
  approved_version_id  INTEGER,
  approved_by          INTEGER REFERENCES users(id),
  approved_at          TEXT,
  live_version_id      INTEGER,                                      -- the bio articles show (CMS-055)
  live_at              TEXT,
  live_by              INTEGER REFERENCES users(id),
  submitted_by         INTEGER REFERENCES users(id),
  owner_id             INTEGER NOT NULL REFERENCES users(id),
  last_error           TEXT,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by           INTEGER NOT NULL REFERENCES users(id),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by           INTEGER REFERENCES users(id),
  deleted_at           TEXT,
  deleted_by           INTEGER REFERENCES users(id),
  -- each pointer must be one of this author's own versions
  FOREIGN KEY (id, current_version_id)  REFERENCES author_versions(author_id, id),
  FOREIGN KEY (id, approved_version_id) REFERENCES author_versions(author_id, id),
  FOREIGN KEY (id, live_version_id)     REFERENCES author_versions(author_id, id),
  CHECK ((approved_version_id IS NULL) = (approved_at IS NULL)),
  CHECK ((live_version_id IS NULL) = (live_at IS NULL)),
  CHECK (status <> 'published' OR live_version_id IS NOT NULL)
) STRICT;

CREATE TABLE author_versions (
  id           INTEGER PRIMARY KEY,
  author_id    INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
  version_no   INTEGER NOT NULL CHECK (version_no >= 1),
  full_name    TEXT NOT NULL DEFAULT '',                             -- required before review (CMS-052)
  job_title    TEXT NOT NULL DEFAULT '',
  bio          TEXT NOT NULL DEFAULT '',                             -- required before review (CMS-052)
  credentials  TEXT NOT NULL DEFAULT '',
  change_note  TEXT NOT NULL DEFAULT '',
  is_autosave  INTEGER NOT NULL DEFAULT 0 CHECK (is_autosave IN (0, 1)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   INTEGER NOT NULL REFERENCES users(id),
  UNIQUE (author_id, version_no),
  UNIQUE (author_id, id)
) STRICT;

-- Social and portfolio links. Only http and https are accepted (CMS-057).
CREATE TABLE author_links (
  id                 INTEGER PRIMARY KEY,
  author_version_id  INTEGER NOT NULL REFERENCES author_versions(id) ON DELETE CASCADE,
  position           INTEGER NOT NULL CHECK (position >= 1),
  label              TEXT NOT NULL DEFAULT '',
  url                TEXT NOT NULL CHECK ((url LIKE 'https://_%' OR url LIKE 'http://_%') AND instr(url, ' ') = 0),
  UNIQUE (author_version_id, position)
) STRICT;


/* ---------------------------------------------------------------------------
   9. Articles and pages (CMS-004 to CMS-016, CMS-029 to CMS-035, CMS-040)
   --------------------------------------------------------------------------- */

-- One row per article or page: its identity, stage and pointers to its versions.
CREATE TABLE content_items (
  id                    INTEGER PRIMARY KEY,
  ref                   TEXT NOT NULL UNIQUE,                        -- ART-0001, PG-0005
  content_type          TEXT NOT NULL REFERENCES content_types(code),
  status                TEXT NOT NULL DEFAULT 'draft' REFERENCES workflow_states(code),
  current_version_id    INTEGER,                                     -- the working copy
  approved_version_id   INTEGER,                                     -- the approval that is still valid
  approved_by           INTEGER REFERENCES users(id),
  approved_at           TEXT,
  live_version_id       INTEGER,                                     -- what the website shows
  live_path             TEXT UNIQUE,                                 -- kept by trigger; two live items can't share an address
  live_url              TEXT,
  live_at               TEXT,
  live_by               INTEGER REFERENCES users(id),
  first_published_at    TEXT,
  last_live_version_id  INTEGER,                                     -- after unpublishing: the version that was live
  unpublished_at        TEXT,
  retire_rule           TEXT CHECK (retire_rule IN ('gone', 'redirect')),   -- 410 page or 301 redirect (CMS-037)
  retire_redirect_id    INTEGER REFERENCES redirects(id),
  owner_id              INTEGER NOT NULL REFERENCES users(id),
  submitted_by          INTEGER REFERENCES users(id),
  last_error            TEXT,                                        -- last publish failure (CMS-042)
  external_key          TEXT UNIQUE,                                 -- bulk upload key: never imported twice (CMS-027)
  bulk_batch_id         INTEGER REFERENCES bulk_batches(id),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by            INTEGER NOT NULL REFERENCES users(id),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by            INTEGER REFERENCES users(id),
  deleted_at            TEXT,
  deleted_by            INTEGER REFERENCES users(id),
  -- each pointer must be one of this item's own versions
  FOREIGN KEY (id, current_version_id)   REFERENCES content_versions(content_id, id),
  FOREIGN KEY (id, approved_version_id)  REFERENCES content_versions(content_id, id),
  FOREIGN KEY (id, live_version_id)      REFERENCES content_versions(content_id, id),
  FOREIGN KEY (id, last_live_version_id) REFERENCES content_versions(content_id, id),
  CHECK ((approved_version_id IS NULL) = (approved_at IS NULL) AND (approved_version_id IS NULL) = (approved_by IS NULL)),
  CHECK ((live_version_id IS NULL) = (live_at IS NULL)),
  CHECK (status <> 'published' OR live_version_id IS NOT NULL),
  CHECK (status <> 'unpublished' OR live_version_id IS NULL),
  CHECK (status NOT IN ('approved', 'scheduled') OR approved_version_id IS NOT NULL),
  CHECK (retire_rule IS NULL OR last_live_version_id IS NOT NULL)
) STRICT;

-- Every saved version of an article or page (CMS-040). Saved versions are read-only.
CREATE TABLE content_versions (
  id                            INTEGER PRIMARY KEY,
  content_id                    INTEGER NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  version_no                    INTEGER NOT NULL CHECK (version_no >= 1),
  template_code                 TEXT NOT NULL REFERENCES templates(code),
  title                         TEXT NOT NULL DEFAULT '',
  slug                          TEXT NOT NULL DEFAULT '' CHECK (slug NOT GLOB '*[^a-z0-9/-]*' AND slug NOT LIKE '/%' AND slug NOT LIKE '%/' AND instr(slug, '//') = 0),
  category_id                   INTEGER REFERENCES categories(id),
  summary                       TEXT NOT NULL DEFAULT '',
  body_html                     TEXT NOT NULL DEFAULT '',             -- cleaned by the HTML allow-list (CMS-006)
  body_text                     TEXT NOT NULL DEFAULT '',             -- plain text of body_html, for search
  author_id                     INTEGER REFERENCES authors(id),
  featured_image_id             INTEGER REFERENCES media_assets(id),
  featured_image_alt            TEXT,                                 -- NULL = use the library's alt text
  featured_image_is_decorative  INTEGER NOT NULL DEFAULT 0 CHECK (featured_image_is_decorative IN (0, 1)),
  seo_title                     TEXT NOT NULL DEFAULT '',             -- CMS-029
  seo_description               TEXT NOT NULL DEFAULT '',
  seo_h1                        TEXT NOT NULL DEFAULT '',             -- CMS-030; empty = the title
  canonical_url                 TEXT NOT NULL DEFAULT '' CHECK (canonical_url = '' OR canonical_url LIKE 'https://_%' OR canonical_url LIKE 'http://_%'),  -- CMS-031
  robots_index                  INTEGER NOT NULL DEFAULT 1 CHECK (robots_index IN (0, 1)),    -- CMS-032
  robots_follow                 INTEGER NOT NULL DEFAULT 1 CHECK (robots_follow IN (0, 1)),
  schema_type                   TEXT REFERENCES structured_data_types(code),                 -- CMS-033
  breadcrumb_label              TEXT NOT NULL DEFAULT '',
  is_featured                   INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),     -- on the website's homepage
  listing_position              INTEGER CHECK (listing_position IS NULL OR listing_position >= 1),  -- order on the Blogs page
  change_note                   TEXT NOT NULL DEFAULT '',
  is_autosave                   INTEGER NOT NULL DEFAULT 0 CHECK (is_autosave IN (0, 1)),     -- CMS-012
  created_at                    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by                    INTEGER NOT NULL REFERENCES users(id),
  UNIQUE (content_id, version_no),
  UNIQUE (content_id, id)
) STRICT;

-- Page blocks of a version, in order (CMS-009, CMS-010). data follows the block type's field_schema.
CREATE TABLE content_blocks (
  id                  INTEGER PRIMARY KEY,
  content_version_id  INTEGER NOT NULL REFERENCES content_versions(id) ON DELETE CASCADE,
  position            INTEGER NOT NULL CHECK (position >= 1),
  block_key           TEXT NOT NULL,                                  -- stays the same across versions (BLK-…)
  block_type          TEXT NOT NULL REFERENCES block_types(code),
  data                TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data) AND json_type(data) = 'object'),
  UNIQUE (content_version_id, position),
  UNIQUE (content_version_id, block_key)
) STRICT;

-- "Related content" links under an article.
CREATE TABLE content_related_links (
  id                  INTEGER PRIMARY KEY,
  content_version_id  INTEGER NOT NULL REFERENCES content_versions(id) ON DELETE CASCADE,
  position            INTEGER NOT NULL CHECK (position >= 1),
  label               TEXT NOT NULL DEFAULT '',
  url                 TEXT NOT NULL CHECK (url LIKE '/%' OR url LIKE 'https://_%' OR url LIKE 'http://_%'),
  UNIQUE (content_version_id, position)
) STRICT;

-- Disclaimers attached to a version (articles; pages carry theirs as a disclaimer block).
CREATE TABLE content_version_disclaimers (
  content_version_id  INTEGER NOT NULL REFERENCES content_versions(id) ON DELETE CASCADE,
  disclaimer_code     TEXT NOT NULL REFERENCES disclaimers(code),
  PRIMARY KEY (content_version_id, disclaimer_code)
) STRICT, WITHOUT ROWID;


/* ---------------------------------------------------------------------------
   10. Review: comments, workflow history, preview links (CMS-011, 014, 048)
   --------------------------------------------------------------------------- */

-- Review comments and change requests, on an article/page or on an author profile.
CREATE TABLE comments (
  id           INTEGER PRIMARY KEY,
  ref          TEXT NOT NULL UNIQUE,
  content_id   INTEGER REFERENCES content_items(id) ON DELETE CASCADE,
  author_id    INTEGER REFERENCES authors(id) ON DELETE CASCADE,
  version_no   INTEGER CHECK (version_no IS NULL OR version_no >= 1),
  parent_id    INTEGER REFERENCES comments(id) ON DELETE CASCADE,    -- replies
  kind         TEXT NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'change_request', 'rejection', 'approval')),
  body         TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   INTEGER NOT NULL REFERENCES users(id),
  edited_at    TEXT,
  resolved_at  TEXT,
  resolved_by  INTEGER REFERENCES users(id),
  deleted_at   TEXT,
  deleted_by   INTEGER REFERENCES users(id),
  CHECK ((content_id IS NULL) <> (author_id IS NULL)),
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
) STRICT;

-- Every stage change, with who made it and why: the moderation history.
CREATE TABLE workflow_events (
  id           INTEGER PRIMARY KEY,
  content_id   INTEGER REFERENCES content_items(id) ON DELETE CASCADE,
  author_id    INTEGER REFERENCES authors(id) ON DELETE CASCADE,
  version_no   INTEGER CHECK (version_no IS NULL OR version_no >= 1),
  from_state   TEXT REFERENCES workflow_states(code),               -- NULL when the item was created or imported
  to_state     TEXT NOT NULL REFERENCES workflow_states(code),
  action       TEXT NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  actor_id     INTEGER NOT NULL REFERENCES users(id),
  occurred_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((content_id IS NULL) <> (author_id IS NULL))
) STRICT;

-- Signed, expiring preview links for signed-in reviewers. Only a hash of the token is stored.
CREATE TABLE preview_links (
  id                  INTEGER PRIMARY KEY,
  content_version_id  INTEGER NOT NULL REFERENCES content_versions(id) ON DELETE CASCADE,
  token_hash          TEXT NOT NULL UNIQUE,
  device              TEXT NOT NULL DEFAULT 'desktop' CHECK (device IN ('desktop', 'tablet', 'mobile')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by          INTEGER NOT NULL REFERENCES users(id),
  expires_at          TEXT NOT NULL,
  revoked_at          TEXT,
  CHECK (expires_at > created_at)
) STRICT;


/* ---------------------------------------------------------------------------
   11. Publishing (CMS-017, CMS-018, CMS-019, CMS-042, CMS-043)
   --------------------------------------------------------------------------- */

-- Every hand-off of the site export to the website, and the one-time import of its blog.
CREATE TABLE website_handoffs (
  id                 INTEGER PRIMARY KEY,
  export_ref         TEXT NOT NULL UNIQUE,                           -- the export's own id
  direction          TEXT NOT NULL CHECK (direction IN ('export', 'import')),
  format             TEXT NOT NULL DEFAULT 'content-studio/site-export',
  format_version     INTEGER NOT NULL DEFAULT 1,
  reason             TEXT NOT NULL DEFAULT '',
  article_count      INTEGER NOT NULL DEFAULT 0 CHECK (article_count >= 0),
  payload            TEXT CHECK (payload IS NULL OR json_valid(payload)),
  validation_errors  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(validation_errors) AND json_type(validation_errors) = 'array'),
  status             TEXT NOT NULL CHECK (status IN ('saved', 'committed', 'unchanged', 'rejected', 'failed', 'imported')),
  repository         TEXT,
  branch             TEXT,
  file_path          TEXT,
  commit_sha         TEXT CHECK (commit_sha IS NULL OR (length(commit_sha) = 40 AND commit_sha NOT GLOB '*[^0-9a-f]*')),
  commit_url         TEXT,
  error_message      TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by         INTEGER NOT NULL REFERENCES users(id),
  CHECK (status <> 'committed' OR commit_sha IS NOT NULL),
  CHECK (status NOT IN ('failed', 'rejected') OR error_message IS NOT NULL)
) STRICT;

-- One publish or unpublish attempt: the publishing record (CMS-019).
CREATE TABLE publish_jobs (
  id                INTEGER PRIMARY KEY,
  ref               TEXT NOT NULL UNIQUE,                            -- PUB-2026-0213
  job_type          TEXT NOT NULL CHECK (job_type IN ('publish', 'unpublish')),
  content_id        INTEGER REFERENCES content_items(id),
  author_id         INTEGER REFERENCES authors(id),
  version_no        INTEGER CHECK (version_no IS NULL OR version_no >= 1),
  environment_code  TEXT NOT NULL REFERENCES environments(code),
  trigger_source    TEXT NOT NULL DEFAULT 'user' CHECK (trigger_source IN ('user', 'scheduler', 'bulk', 'system')),
  status            TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  requested_by      INTEGER NOT NULL REFERENCES users(id),
  bulk_batch_id     INTEGER REFERENCES bulk_batches(id),
  export_ref        TEXT,                                            -- the site export it sent, if any
  live_url          TEXT,
  message           TEXT NOT NULL DEFAULT '',
  error_message     TEXT,
  requested_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  started_at        TEXT,
  finished_at       TEXT,
  CHECK ((content_id IS NULL) <> (author_id IS NULL)),
  CHECK (status NOT IN ('succeeded', 'failed', 'cancelled') OR finished_at IS NOT NULL),
  CHECK (status <> 'failed' OR error_message IS NOT NULL),
  CHECK (finished_at IS NULL OR finished_at >= requested_at)
) STRICT;

-- Publishing or unpublishing at a set time (CMS-018). Times are UTC; timezone is how it was entered.
CREATE TABLE scheduled_actions (
  id              INTEGER PRIMARY KEY,
  content_id      INTEGER NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  action          TEXT NOT NULL CHECK (action IN ('publish', 'unpublish')),
  run_at          TEXT NOT NULL,
  timezone        TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed', 'cancelled')),
  publish_job_id  INTEGER REFERENCES publish_jobs(id),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by      INTEGER NOT NULL REFERENCES users(id),
  completed_at    TEXT,
  cancelled_by    INTEGER REFERENCES users(id),
  CHECK ((status = 'pending') = (completed_at IS NULL))
) STRICT;


/* ---------------------------------------------------------------------------
   12. Redirects and address changes (CMS-036, CMS-037)
   --------------------------------------------------------------------------- */

CREATE TABLE redirects (
  id           INTEGER PRIMARY KEY,
  ref          TEXT NOT NULL UNIQUE,                                 -- RED-001
  source_path  TEXT NOT NULL CHECK (source_path LIKE '/%' AND instr(source_path, ' ') = 0),
  target_url   TEXT NOT NULL CHECK ((target_url LIKE '/%' OR target_url LIKE 'https://_%' OR target_url LIKE 'http://_%') AND instr(target_url, ' ') = 0),
  status_code  INTEGER NOT NULL DEFAULT 301 CHECK (status_code IN (301, 302, 307, 308)),
  note         TEXT NOT NULL DEFAULT '',
  content_id   INTEGER REFERENCES content_items(id) ON DELETE SET NULL,  -- set when made by unpublishing
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   INTEGER NOT NULL REFERENCES users(id),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by   INTEGER REFERENCES users(id),
  deleted_at   TEXT,
  deleted_by   INTEGER REFERENCES users(id),
  CHECK (source_path <> target_url)
) STRICT;

-- A live address changed without a redirect, with an approved reason (CMS-036).
CREATE TABLE url_change_exceptions (
  id           INTEGER PRIMARY KEY,
  content_id   INTEGER NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  from_path    TEXT NOT NULL CHECK (from_path LIKE '/%'),
  to_path      TEXT NOT NULL CHECK (to_path LIKE '/%'),
  reason       TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  approved_by  INTEGER NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (content_id, from_path)
) STRICT;


/* ---------------------------------------------------------------------------
   13. Variables (CMS-051): {{key}} values used in text, changed only with approval
   --------------------------------------------------------------------------- */

CREATE TABLE variables (
  id           INTEGER PRIMARY KEY,
  key          TEXT NOT NULL UNIQUE CHECK (key GLOB '[a-z]*' AND key NOT GLOB '*[^a-z0-9_]*'),
  name         TEXT NOT NULL,
  data_type    TEXT NOT NULL CHECK (data_type IN ('text', 'number', 'date')),
  value        TEXT NOT NULL,
  scope        TEXT NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'article', 'page')),
  description  TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   INTEGER NOT NULL REFERENCES users(id),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by   INTEGER REFERENCES users(id),
  deleted_at   TEXT,
  deleted_by   INTEGER REFERENCES users(id),
  CHECK (data_type <> 'number' OR (value <> '' AND value NOT GLOB '*[^0-9.-]*')),
  CHECK (data_type <> 'date' OR date(value) IS value)
) STRICT;

CREATE TABLE variable_change_requests (
  id              INTEGER PRIMARY KEY,
  variable_id     INTEGER NOT NULL REFERENCES variables(id) ON DELETE CASCADE,
  previous_value  TEXT NOT NULL,
  proposed_value  TEXT NOT NULL,
  note            TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  requested_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  requested_by    INTEGER NOT NULL REFERENCES users(id),
  decided_at      TEXT,
  decided_by      INTEGER REFERENCES users(id),
  decision_note   TEXT NOT NULL DEFAULT '',
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK (proposed_value <> previous_value)
) STRICT;


/* ---------------------------------------------------------------------------
   14. Bulk upload (CMS-020 to CMS-028, CMS-049)
   --------------------------------------------------------------------------- */

-- Versioned upload templates; files made from an older version are refused (CMS-021).
CREATE TABLE bulk_templates (
  code          TEXT NOT NULL CHECK (code GLOB '[a-z]*'),
  version       TEXT NOT NULL CHECK (version GLOB '[0-9]*.[0-9]*'),
  name          TEXT NOT NULL,
  content_type  TEXT REFERENCES content_types(code),                 -- NULL: updates existing items of any type
  operation     TEXT NOT NULL CHECK (operation IN ('create', 'update')),
  description   TEXT NOT NULL DEFAULT '',
  columns       TEXT NOT NULL CHECK (json_valid(columns) AND json_type(columns) = 'array'),
  is_current    INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  released_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (code, version)
) STRICT, WITHOUT ROWID;

CREATE TABLE bulk_batches (
  id                INTEGER PRIMARY KEY,
  ref               TEXT NOT NULL UNIQUE,                            -- BUL-2026-0007
  template_code     TEXT NOT NULL,
  template_version  TEXT,                                            -- NULL for batches made before versions were recorded
  file_name         TEXT NOT NULL,
  file_sha256       TEXT CHECK (file_sha256 IS NULL OR length(file_sha256) = 64),
  status            TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'approved', 'publishing', 'partial', 'completed', 'cancelled')),
  total_rows        INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  valid_rows        INTEGER NOT NULL DEFAULT 0 CHECK (valid_rows >= 0),
  invalid_rows      INTEGER NOT NULL DEFAULT 0 CHECK (invalid_rows >= 0),
  warning_rows      INTEGER NOT NULL DEFAULT 0 CHECK (warning_rows >= 0),
  duplicate_rows    INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  approved_count    INTEGER NOT NULL DEFAULT 0 CHECK (approved_count >= 0),
  published_count   INTEGER NOT NULL DEFAULT 0 CHECK (published_count >= 0),
  failed_count      INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  skipped_count     INTEGER NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  uploaded_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  uploaded_by       INTEGER NOT NULL REFERENCES users(id),
  completed_at      TEXT,
  FOREIGN KEY (template_code, template_version) REFERENCES bulk_templates(code, version),
  CHECK (valid_rows + invalid_rows <= total_rows),
  CHECK (warning_rows <= valid_rows)
) STRICT;

-- The row-by-row report of a batch (CMS-022, CMS-023, CMS-028).
CREATE TABLE bulk_batch_rows (
  id              INTEGER PRIMARY KEY,
  batch_id        INTEGER NOT NULL REFERENCES bulk_batches(id) ON DELETE CASCADE,
  row_number      INTEGER NOT NULL CHECK (row_number >= 1),
  external_key    TEXT,
  title           TEXT NOT NULL DEFAULT '',
  outcome         TEXT NOT NULL CHECK (outcome IN ('in_review', 'imported_as_draft', 'updated', 'not_imported', 'skipped_duplicate', 'skipped_no_change')),
  details         TEXT NOT NULL DEFAULT '',
  content_id      INTEGER REFERENCES content_items(id) ON DELETE SET NULL,
  publish_status  TEXT CHECK (publish_status IN ('succeeded', 'failed', 'skipped')),
  publish_job_id  INTEGER REFERENCES publish_jobs(id),
  published_at    TEXT,
  live_url        TEXT,
  publish_error   TEXT,
  UNIQUE (batch_id, row_number)
) STRICT;


/* ---------------------------------------------------------------------------
   15. Activity log (CMS-041): append-only and tamper-evident
       Each entry carries the sha256 of the previous one, so a changed or
       removed entry breaks the chain (db.js verifyAuditChain). Updates are
       refused; entries can only be deleted once older than the retention period.
   --------------------------------------------------------------------------- */

CREATE TABLE audit_log (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,              -- AUTOINCREMENT: ids are never reused
  ref               TEXT NOT NULL UNIQUE,                            -- LOG-…
  occurred_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor_id          INTEGER NOT NULL REFERENCES users(id),
  action            TEXT NOT NULL,
  entity_type       TEXT NOT NULL DEFAULT '' CHECK (entity_type = '' OR (entity_type GLOB '[a-z]*' AND entity_type NOT GLOB '*[^a-z_]*')),
  entity_ref        TEXT NOT NULL DEFAULT '',
  entity_label      TEXT NOT NULL DEFAULT '',
  details           TEXT NOT NULL DEFAULT '',
  environment_code  TEXT NOT NULL REFERENCES environments(code),
  ip_address        TEXT,
  user_agent        TEXT,
  prev_hash         TEXT NOT NULL CHECK (length(prev_hash) = 64),
  entry_hash        TEXT NOT NULL UNIQUE CHECK (length(entry_hash) = 64)
) STRICT;


/* ---------------------------------------------------------------------------
   16. Notifications
   --------------------------------------------------------------------------- */

CREATE TABLE notifications (
  id           INTEGER PRIMARY KEY,
  ref          TEXT NOT NULL UNIQUE,
  severity     TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'ok', 'warn', 'err')),
  message      TEXT NOT NULL,
  link_path    TEXT NOT NULL DEFAULT '',                             -- studio route, e.g. #/edit/article/ART-0013
  entity_type  TEXT NOT NULL DEFAULT '',
  entity_ref   TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Who a notification is for: a person or everyone with a role.
CREATE TABLE notification_recipients (
  id               INTEGER PRIMARY KEY,
  notification_id  INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id          INTEGER REFERENCES users(id) ON DELETE CASCADE,
  role_code        TEXT REFERENCES roles(code) ON DELETE CASCADE,
  CHECK ((user_id IS NULL) <> (role_code IS NULL))
) STRICT;

CREATE TABLE notification_reads (
  notification_id  INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (notification_id, user_id)
) STRICT, WITHOUT ROWID;


/* ---------------------------------------------------------------------------
   17. Backups (CMS-046)
   --------------------------------------------------------------------------- */

CREATE TABLE backups (
  id           INTEGER PRIMARY KEY,
  ref          TEXT NOT NULL UNIQUE,
  kind         TEXT NOT NULL CHECK (kind IN ('scheduled', 'manual', 'pre_restore')),
  file_name    TEXT NOT NULL,
  size_bytes   INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256       TEXT CHECK (sha256 IS NULL OR length(sha256) = 64),
  status       TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('running', 'completed', 'failed')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   INTEGER NOT NULL REFERENCES users(id),
  restored_at  TEXT,
  restored_by  INTEGER REFERENCES users(id),
  note         TEXT NOT NULL DEFAULT ''
) STRICT;


/* ---------------------------------------------------------------------------
   18. Search (CMS-004): full-text index of each item's working copy.
       rowid = content_items.id. Kept up to date by the triggers below.
   --------------------------------------------------------------------------- */

CREATE VIRTUAL TABLE content_search USING fts5(
  ref, title, summary, body, seo,
  tokenize = 'porter unicode61 remove_diacritics 2'
);


/* ---------------------------------------------------------------------------
   19. Indexes. SQLite does not index foreign keys by itself.
   --------------------------------------------------------------------------- */

CREATE UNIQUE INDEX ux_environments_one_production ON environments(is_production) WHERE is_production = 1;

CREATE UNIQUE INDEX ux_users_email       ON users(email)  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_users_mobile      ON users(mobile) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_users_one_primary ON users(is_primary_admin) WHERE is_primary_admin = 1;
CREATE INDEX ix_users_status             ON users(status) WHERE deleted_at IS NULL;
CREATE INDEX ix_user_roles_role          ON user_roles(role_code);
CREATE UNIQUE INDEX ux_access_requests_one_pending ON access_requests(user_id) WHERE status = 'pending';
CREATE INDEX ix_user_identities_user     ON user_identities(user_id);
CREATE INDEX ix_otp_challenges_mobile    ON otp_challenges(mobile, created_at);
CREATE INDEX ix_sessions_user            ON sessions(user_id) WHERE revoked_at IS NULL;

CREATE UNIQUE INDEX ux_categories_slug   ON categories(content_type, slug) WHERE deleted_at IS NULL;
CREATE INDEX ix_categories_parent        ON categories(parent_id);

CREATE INDEX ix_media_assets_uploaded    ON media_assets(uploaded_at) WHERE deleted_at IS NULL;
CREATE INDEX ix_media_assets_checksum    ON media_assets(checksum_sha256);
CREATE UNIQUE INDEX ux_media_references  ON media_references(content_version_id, media_id, location, ifnull(block_key, ''));
CREATE INDEX ix_media_references_media   ON media_references(media_id);

CREATE INDEX ix_template_blocks_type     ON template_blocks(block_type_code);
CREATE INDEX ix_templates_content_type   ON templates(content_type);

CREATE INDEX ix_authors_status           ON authors(status) WHERE deleted_at IS NULL;
CREATE INDEX ix_authors_current_version  ON authors(current_version_id);
CREATE INDEX ix_author_versions_author   ON author_versions(author_id, version_no);

CREATE INDEX ix_content_items_list       ON content_items(content_type, status, updated_at) WHERE deleted_at IS NULL;
CREATE INDEX ix_content_items_owner      ON content_items(owner_id);
CREATE INDEX ix_content_items_current    ON content_items(current_version_id);
CREATE INDEX ix_content_items_approved   ON content_items(approved_version_id);
CREATE INDEX ix_content_items_live       ON content_items(live_version_id);
CREATE INDEX ix_content_items_batch      ON content_items(bulk_batch_id);
CREATE INDEX ix_content_versions_slug    ON content_versions(slug);
CREATE INDEX ix_content_versions_category ON content_versions(category_id);
CREATE INDEX ix_content_versions_author  ON content_versions(author_id);
CREATE INDEX ix_content_versions_image   ON content_versions(featured_image_id);
CREATE INDEX ix_content_blocks_type      ON content_blocks(block_type);

CREATE INDEX ix_comments_content         ON comments(content_id, created_at);
CREATE INDEX ix_comments_author          ON comments(author_id, created_at);
CREATE INDEX ix_workflow_events_content  ON workflow_events(content_id, occurred_at);
CREATE INDEX ix_workflow_events_author   ON workflow_events(author_id, occurred_at);
CREATE INDEX ix_preview_links_version    ON preview_links(content_version_id);

CREATE INDEX ix_publish_jobs_content     ON publish_jobs(content_id, requested_at);
CREATE INDEX ix_publish_jobs_author      ON publish_jobs(author_id, requested_at);
CREATE INDEX ix_publish_jobs_failed      ON publish_jobs(requested_at) WHERE status = 'failed';
CREATE INDEX ix_publish_jobs_batch       ON publish_jobs(bulk_batch_id);
CREATE UNIQUE INDEX ux_scheduled_actions_one_pending ON scheduled_actions(content_id) WHERE status = 'pending';
CREATE INDEX ix_scheduled_actions_due    ON scheduled_actions(run_at) WHERE status = 'pending';

CREATE UNIQUE INDEX ux_redirects_source  ON redirects(source_path) WHERE deleted_at IS NULL;
CREATE INDEX ix_redirects_target         ON redirects(target_url) WHERE deleted_at IS NULL;
CREATE INDEX ix_url_change_exceptions_content ON url_change_exceptions(content_id);

CREATE UNIQUE INDEX ux_variable_change_one_pending ON variable_change_requests(variable_id) WHERE status = 'pending';

CREATE UNIQUE INDEX ux_bulk_templates_one_current ON bulk_templates(code) WHERE is_current = 1;
CREATE INDEX ix_bulk_batches_uploaded    ON bulk_batches(uploaded_at);
CREATE INDEX ix_bulk_batch_rows_key      ON bulk_batch_rows(external_key);
CREATE INDEX ix_bulk_batch_rows_content  ON bulk_batch_rows(content_id);

CREATE INDEX ix_audit_log_occurred       ON audit_log(occurred_at);
CREATE INDEX ix_audit_log_entity         ON audit_log(entity_type, entity_ref);
CREATE INDEX ix_audit_log_actor          ON audit_log(actor_id, occurred_at);

CREATE INDEX ix_notifications_created    ON notifications(created_at);
CREATE UNIQUE INDEX ux_notification_recipients ON notification_recipients(notification_id, ifnull(user_id, 0), ifnull(role_code, ''));
CREATE INDEX ix_notification_recipients_user ON notification_recipients(user_id);
CREATE INDEX ix_notification_recipients_role ON notification_recipients(role_code);


/* ---------------------------------------------------------------------------
   20. Triggers: rules the database enforces whoever writes to it
   --------------------------------------------------------------------------- */

-- CMS-041: the activity log can't be changed …
CREATE TRIGGER trg_audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'CMS-041: the activity log is append-only; entries cannot be changed');
END;

-- … and entries can only be removed after the retention period in settings.
CREATE TRIGGER trg_audit_log_retention
BEFORE DELETE ON audit_log
WHEN OLD.occurred_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now',
       '-' || coalesce((SELECT json_extract(value, '$') FROM settings WHERE key = 'audit.retention_years'), 8) || ' years')
BEGIN
  SELECT RAISE(ABORT, 'CMS-041: activity log entries can only be removed after the retention period');
END;

-- CMS-013: articles and pages only move between stages along an allowed path.
CREATE TRIGGER trg_content_items_workflow
BEFORE UPDATE OF status ON content_items
WHEN NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'CMS-013: this move between workflow stages is not allowed')
  WHERE NOT EXISTS (SELECT 1 FROM workflow_transitions WHERE from_state = OLD.status AND to_state = NEW.status);
  SELECT RAISE(ABORT, 'CMS-037: only live content can be unpublished')
  WHERE NEW.status = 'unpublished' AND OLD.live_version_id IS NULL;
END;

CREATE TRIGGER trg_authors_workflow
BEFORE UPDATE OF status ON authors
WHEN NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'CMS-053: this move between workflow stages is not allowed')
  WHERE NOT EXISTS (SELECT 1 FROM workflow_transitions WHERE from_state = OLD.status AND to_state = NEW.status);
END;

-- CMS-015: nothing goes live without an approval.
CREATE TRIGGER trg_content_items_publish_gate
BEFORE UPDATE OF live_version_id ON content_items
WHEN NEW.live_version_id IS NOT NULL AND NEW.live_version_id IS NOT OLD.live_version_id
BEGIN
  SELECT RAISE(ABORT, 'CMS-015: content must be approved before it goes live')
  WHERE NEW.approved_version_id IS NULL;
END;

CREATE TRIGGER trg_authors_publish_gate
BEFORE UPDATE OF live_version_id ON authors
WHEN NEW.live_version_id IS NOT NULL AND NEW.live_version_id IS NOT OLD.live_version_id
BEGIN
  SELECT RAISE(ABORT, 'CMS-053: an author profile must be approved before it goes live')
  WHERE NEW.approved_version_id IS NULL;
END;

-- The live address follows the live version; the UNIQUE index on live_path then
-- refuses a publish that would put two items at the same address.
CREATE TRIGGER trg_content_items_live_path_insert
AFTER INSERT ON content_items
WHEN NEW.live_version_id IS NOT NULL
BEGIN
  UPDATE content_items
     SET live_path = (SELECT ct.url_prefix || v.slug FROM content_versions v JOIN content_types ct ON ct.code = NEW.content_type WHERE v.id = NEW.live_version_id)
   WHERE id = NEW.id;
END;

CREATE TRIGGER trg_content_items_live_path_update
AFTER UPDATE OF live_version_id ON content_items
BEGIN
  UPDATE content_items
     SET live_path = CASE WHEN NEW.live_version_id IS NULL THEN NULL
                          ELSE (SELECT ct.url_prefix || v.slug FROM content_versions v JOIN content_types ct ON ct.code = NEW.content_type WHERE v.id = NEW.live_version_id) END
   WHERE id = NEW.id;
END;

-- CMS-040: a saved version never changes. Only an autosave that is not approved
-- or live may be overwritten by the next autosave (CMS-012).
CREATE TRIGGER trg_content_versions_read_only
BEFORE UPDATE ON content_versions
WHEN OLD.is_autosave = 0
  OR NEW.content_id IS NOT OLD.content_id
  OR NEW.version_no IS NOT OLD.version_no
  OR EXISTS (SELECT 1 FROM content_items ci WHERE ci.id = OLD.content_id
              AND OLD.id IN (ci.approved_version_id, ci.live_version_id, ci.last_live_version_id))
BEGIN
  SELECT RAISE(ABORT, 'CMS-040: saved versions are read-only; save a new version instead');
END;

CREATE TRIGGER trg_content_blocks_read_only
BEFORE UPDATE ON content_blocks
WHEN NOT EXISTS (SELECT 1 FROM content_versions v WHERE v.id = OLD.content_version_id AND v.is_autosave = 1)
BEGIN
  SELECT RAISE(ABORT, 'CMS-040: blocks of a saved version are read-only');
END;

CREATE TRIGGER trg_author_versions_read_only
BEFORE UPDATE ON author_versions
WHEN OLD.is_autosave = 0
  OR NEW.author_id IS NOT OLD.author_id
  OR NEW.version_no IS NOT OLD.version_no
  OR EXISTS (SELECT 1 FROM authors a WHERE a.id = OLD.author_id AND OLD.id IN (a.approved_version_id, a.live_version_id))
BEGIN
  SELECT RAISE(ABORT, 'CMS-040: saved author versions are read-only; save a new version instead');
END;

-- CMS-039: a file used by a live page or a working copy can't be deleted.
CREATE TRIGGER trg_media_assets_in_use
BEFORE UPDATE OF deleted_at ON media_assets
WHEN NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'CMS-039: this file is in use and cannot be deleted')
  WHERE EXISTS (
    SELECT 1 FROM media_references mr
      JOIN content_versions v ON v.id = mr.content_version_id
      JOIN content_items ci ON ci.id = v.content_id
     WHERE mr.media_id = OLD.id AND ci.deleted_at IS NULL
       AND mr.content_version_id IN (ci.current_version_id, ci.live_version_id));
END;

-- The primary administrator can't be disabled, demoted or removed.
CREATE TRIGGER trg_users_protect_primary_admin
BEFORE UPDATE ON users
WHEN OLD.is_primary_admin = 1
 AND (NEW.is_primary_admin = 0 OR NEW.status <> 'active' OR NEW.deleted_at IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'The primary administrator cannot be disabled, demoted or removed');
END;

CREATE TRIGGER trg_users_no_hard_delete_primary_admin
BEFORE DELETE ON users
WHEN OLD.is_primary_admin = 1
BEGIN
  SELECT RAISE(ABORT, 'The primary administrator cannot be disabled, demoted or removed');
END;

CREATE TRIGGER trg_user_roles_protect_primary_admin
BEFORE DELETE ON user_roles
WHEN OLD.role_code = 'admin' AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND is_primary_admin = 1)
BEGIN
  SELECT RAISE(ABORT, 'The primary administrator cannot be disabled, demoted or removed');
END;

CREATE TRIGGER trg_user_access_protect_primary_admin
BEFORE DELETE ON user_environment_access
WHEN EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND is_primary_admin = 1)
BEGIN
  SELECT RAISE(ABORT, 'The primary administrator keeps UAT and Production access');
END;

-- Full-text index of the working copy.
CREATE TRIGGER trg_content_search_insert
AFTER INSERT ON content_items
WHEN NEW.current_version_id IS NOT NULL AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO content_search(rowid, ref, title, summary, body, seo)
  SELECT NEW.id, NEW.ref, v.title, v.summary, v.body_text, v.seo_title || ' ' || v.seo_description || ' ' || v.slug
    FROM content_versions v WHERE v.id = NEW.current_version_id;
END;

CREATE TRIGGER trg_content_search_update
AFTER UPDATE OF current_version_id, deleted_at ON content_items
BEGIN
  DELETE FROM content_search WHERE rowid = OLD.id;
  INSERT INTO content_search(rowid, ref, title, summary, body, seo)
  SELECT NEW.id, NEW.ref, v.title, v.summary, v.body_text, v.seo_title || ' ' || v.seo_description || ' ' || v.slug
    FROM content_versions v WHERE v.id = NEW.current_version_id AND NEW.deleted_at IS NULL;
END;

CREATE TRIGGER trg_content_search_autosave
AFTER UPDATE ON content_versions
BEGIN
  DELETE FROM content_search WHERE rowid IN (SELECT id FROM content_items WHERE current_version_id = NEW.id);
  INSERT INTO content_search(rowid, ref, title, summary, body, seo)
  SELECT ci.id, ci.ref, NEW.title, NEW.summary, NEW.body_text, NEW.seo_title || ' ' || NEW.seo_description || ' ' || NEW.slug
    FROM content_items ci WHERE ci.current_version_id = NEW.id AND ci.deleted_at IS NULL;
END;

CREATE TRIGGER trg_content_search_delete
AFTER DELETE ON content_items
BEGIN
  DELETE FROM content_search WHERE rowid = OLD.id;
END;


/* ---------------------------------------------------------------------------
   21. Views: the questions the studio and the website ask most
   --------------------------------------------------------------------------- */

-- The articles and pages list (CMS-004): each item's working copy.
CREATE VIEW v_content AS
SELECT ci.id, ci.ref, ci.content_type, ci.status, ws.name AS status_label,
       cv.version_no AS version, cv.title, cv.slug, ct.url_prefix || cv.slug AS path,
       cv.template_code AS template, cat.ref AS category_ref, cat.name AS category,
       a.ref AS author_ref, av.full_name AS author, m.ref AS image_ref,
       cv.summary, cv.seo_title, cv.seo_description, cv.robots_index, cv.robots_follow,
       ci.live_version_id IS NOT NULL AS is_live, lv.version_no AS live_version, ci.live_path, ci.live_url, ci.live_at,
       apv.version_no AS approved_version, ci.approved_at,
       o.ref AS owner_ref, o.full_name AS owner,
       ci.external_key, b.ref AS batch_ref, ci.last_error,
       ci.created_at, ci.updated_at, cv.created_at AS saved_at
  FROM content_items ci
  JOIN content_types ct  ON ct.code = ci.content_type
  JOIN workflow_states ws ON ws.code = ci.status
  JOIN users o           ON o.id = ci.owner_id
  LEFT JOIN content_versions cv  ON cv.id = ci.current_version_id
  LEFT JOIN content_versions lv  ON lv.id = ci.live_version_id
  LEFT JOIN content_versions apv ON apv.id = ci.approved_version_id
  LEFT JOIN categories cat       ON cat.id = cv.category_id
  LEFT JOIN authors a            ON a.id = cv.author_id
  LEFT JOIN author_versions av   ON av.id = a.current_version_id
  LEFT JOIN media_assets m       ON m.id = cv.featured_image_id
  LEFT JOIN bulk_batches b       ON b.id = ci.bulk_batch_id
 WHERE ci.deleted_at IS NULL;

-- What the website shows: live versions only, never drafts, with the author's
-- approved, live bio (CMS-053, CMS-055).
CREATE VIEW v_live_content AS
SELECT ci.id, ci.ref, ci.content_type, ci.live_path AS path, ci.live_url, ci.live_at, ci.first_published_at,
       lv.version_no AS version, lv.title, lv.summary, lv.body_html, lv.template_code AS template,
       cat.name AS category, a.ref AS author_ref, alv.full_name AS author, alv.job_title AS author_title,
       alv.bio AS author_bio, alv.credentials AS author_credentials,
       m.ref AS image_ref, m.site_path AS image_site_path, m.storage_path AS image_storage_path,
       coalesce(lv.featured_image_alt, m.alt_text) AS image_alt,
       lv.seo_title, lv.seo_description, lv.seo_h1, lv.canonical_url, lv.robots_index, lv.robots_follow,
       lv.schema_type, lv.breadcrumb_label, lv.is_featured, lv.listing_position
  FROM content_items ci
  JOIN content_versions lv     ON lv.id = ci.live_version_id
  LEFT JOIN categories cat     ON cat.id = lv.category_id
  LEFT JOIN authors a          ON a.id = lv.author_id
  LEFT JOIN author_versions alv ON alv.id = a.live_version_id
  LEFT JOIN media_assets m     ON m.id = lv.featured_image_id
 WHERE ci.deleted_at IS NULL;

-- The XML sitemap (CMS-034): live pages that are set to index, on the Production address.
CREATE VIEW v_sitemap AS
SELECT e.base_url || ci.live_path AS loc, substr(ci.live_at, 1, 10) AS lastmod, ci.ref, ci.content_type
  FROM content_items ci
  JOIN content_versions lv ON lv.id = ci.live_version_id
  JOIN environments e      ON e.is_production = 1
 WHERE ci.deleted_at IS NULL AND lv.robots_index = 1;

-- Where each file is used, by working copies and live versions (CMS-039).
CREATE VIEW v_media_usage AS
SELECT DISTINCT m.id AS media_id, m.ref AS media_ref, m.file_name, ci.id AS content_id, ci.ref AS content_ref,
       mr.location, mr.block_key,
       CASE WHEN mr.content_version_id = ci.live_version_id THEN 'live' ELSE 'working copy' END AS used_by
  FROM media_references mr
  JOIN media_assets m      ON m.id = mr.media_id
  JOIN content_versions v  ON v.id = mr.content_version_id
  JOIN content_items ci    ON ci.id = v.content_id
 WHERE ci.deleted_at IS NULL
   AND mr.content_version_id IN (ci.current_version_id, ci.live_version_id);

-- Redirect chains and loops (CMS-036): where each redirect really ends, after how many hops.
CREATE VIEW v_redirect_chains AS
WITH RECURSIVE
  active AS (
    SELECT id, ref, source_path, target_url, status_code FROM redirects WHERE deleted_at IS NULL AND is_active = 1
  ),
  walk(start_id, hops, at_path, trail, is_loop) AS (
    SELECT id, 1, target_url, '|' || source_path || '|' || target_url || '|', source_path = target_url FROM active
    UNION ALL
    SELECT w.start_id, w.hops + 1, r.target_url, w.trail || r.target_url || '|',
           instr(w.trail, '|' || r.target_url || '|') > 0
      FROM walk w JOIN active r ON r.source_path = w.at_path
     WHERE w.is_loop = 0 AND w.hops < 20
  )
SELECT r.ref, r.source_path, r.status_code, w.at_path AS final_target, w.hops, w.is_loop,
       replace(trim(w.trail, '|'), '|', ' → ') AS trail
  FROM active r
  JOIN walk w ON w.start_id = r.id
 WHERE w.hops = (SELECT max(x.hops) FROM walk x WHERE x.start_id = r.id);

-- What each active person may do in each environment (CMS-002, CMS-003).
-- Administrators may do everything. Elsewhere, some permissions are for administrators only in Production.
CREATE VIEW v_user_permissions AS
SELECT u.id AS user_id, u.ref AS user_ref, u.full_name, uea.environment_code AS environment, p.code AS permission
  FROM users u
  JOIN user_environment_access uea ON uea.user_id = u.id
  JOIN environments e ON e.code = uea.environment_code
  JOIN permissions p
 WHERE u.status = 'active' AND u.deleted_at IS NULL AND u.account_type = 'person'
   AND (EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_code = 'admin')
        OR (NOT (e.is_production = 1 AND p.is_production_admin_only = 1)
            AND EXISTS (SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_code = ur.role_code
                         WHERE ur.user_id = u.id AND rp.permission_code = p.code)));

-- Dashboard counts (CMS-047).
CREATE VIEW v_status_counts AS
SELECT ci.content_type, ci.status, ws.name AS status_label, count(*) AS items
  FROM content_items ci JOIN workflow_states ws ON ws.code = ci.status
 WHERE ci.deleted_at IS NULL
 GROUP BY ci.content_type, ci.status
UNION ALL
SELECT 'author', a.status, ws.name, count(*)
  FROM authors a JOIN workflow_states ws ON ws.code = a.status
 WHERE a.deleted_at IS NULL
 GROUP BY a.status;

-- Everything waiting for someone: reviews, approvals, failed publishes, variable changes, batches, joiners.
CREATE VIEW v_work_queue AS
SELECT 'content' AS queue, ci.ref, cv.title AS label, ci.status AS state, ci.updated_at AS since
  FROM content_items ci JOIN content_versions cv ON cv.id = ci.current_version_id
 WHERE ci.deleted_at IS NULL AND ci.status IN ('review', 'changes', 'approved', 'scheduled', 'failed')
UNION ALL
SELECT 'author', a.ref, av.full_name, a.status, a.updated_at
  FROM authors a JOIN author_versions av ON av.id = a.current_version_id
 WHERE a.deleted_at IS NULL AND a.status IN ('review', 'changes', 'approved', 'failed')
UNION ALL
SELECT 'variable', v.key, v.name || ': ' || r.previous_value || ' → ' || r.proposed_value, 'pending', r.requested_at
  FROM variable_change_requests r JOIN variables v ON v.id = r.variable_id
 WHERE r.status = 'pending'
UNION ALL
SELECT 'bulk', b.ref, b.file_name, b.status, b.uploaded_at
  FROM bulk_batches b WHERE b.status IN ('review', 'approved', 'publishing', 'partial')
UNION ALL
SELECT 'access', u.ref, u.full_name, 'pending', r.requested_at
  FROM access_requests r JOIN users u ON u.id = r.user_id
 WHERE r.status = 'pending';

-- The activity log with names (CMS-041). Removed people are marked as removed.
CREATE VIEW v_activity_log AS
SELECT l.id, l.ref, l.occurred_at,
       u.ref AS actor_ref,
       u.full_name || CASE WHEN u.deleted_at IS NOT NULL THEN ' (removed)' ELSE '' END AS actor,
       l.action, l.entity_type, l.entity_ref, l.entity_label, l.details, l.environment_code AS environment
  FROM audit_log l JOIN users u ON u.id = l.actor_id;

-- Notifications for each active person: addressed to them, to one of their roles,
-- or, for administrators, to any role.
CREATE VIEW v_user_notifications AS
SELECT DISTINCT u.id AS user_id, u.ref AS user_ref, n.id AS notification_id, n.ref, n.severity, n.message, n.link_path,
       n.created_at, nr2.read_at
  FROM users u
  JOIN notification_recipients nr ON nr.user_id = u.id
       OR nr.role_code IN (SELECT role_code FROM user_roles WHERE user_id = u.id)
       OR (nr.role_code IS NOT NULL AND EXISTS (SELECT 1 FROM user_roles WHERE user_id = u.id AND role_code = 'admin'))
  JOIN notifications n ON n.id = nr.notification_id
  LEFT JOIN notification_reads nr2 ON nr2.notification_id = n.id AND nr2.user_id = u.id
 WHERE u.status = 'active' AND u.deleted_at IS NULL;
