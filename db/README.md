# Content Studio database (SQLite)

The relational database for Content Studio. It holds everything the studio keeps today in browser storage, in tables set out the way established CMSs (WordPress, Drupal, Strapi, Directus) set theirs out, and it enforces the scope document's key rules itself.

| File | What it is |
|---|---|
| `schema.sql` | The schema: 53 tables, a full-text search index, 20 triggers and 10 views. Every column is commented. |
| `db.js` | Helpers: open a connection with the right settings, transactions, next reference number, activity-log writes and checks. |
| `build.js` | Creates the database and fills it from the studio's data. |
| `test.js` | 19 tests: what the database holds, and attempts to break each rule it enforces. |

It needs Node 22.13 or later. SQLite is built into Node, so there is nothing to install.

## Build it

```
node db/build.js                        # the studio's starting data, as a fresh browser sees it
node db/build.js --from backup.json     # a backup from Settings → Backup & recovery → Download Backup
node --test db/                         # run the tests
```

The database is written to `.data/content-studio.sqlite`. That folder is git-ignored, and `server.js` never serves it. To write it somewhere else, add `--out <file>`. If the file already exists, the build stops, unless you add `--force`; the old file is then kept beside it as `.bak`.

The build runs the studio's own browser code in a sandbox, so the database gets the same seed data, roles, permissions, workflow, templates and blocks as the studio, and picks up changes to them automatically. A backup is loaded exactly as the studio loads saved data. The build then checks the result: SQLite's integrity check, every foreign key and the activity-log chain. It lists anything in the data it couldn't take over as it was.

To look inside, open the file with [DB Browser for SQLite](https://sqlitebrowser.org/) or the `sqlite3` command line. Start with the `v_…` views.

## Conventions

- **Keys:** each entity table has an `id INTEGER PRIMARY KEY` for joins and a public `ref` (ART-0001, PG-0005, USR-09) for screens, links, the activity log and the website export. A ref is never reused. Lookup tables (roles, permissions, workflow states, templates, block types) use a natural `code` key.
- **Types:** every table is `STRICT`, so SQLite refuses a value of the wrong type. Booleans are `INTEGER` 0/1 named `is_…`. JSON is `TEXT` checked with `json_valid()`.
- **Time:** all times are UTC ISO-8601 text with milliseconds, for example `2026-12-19T08:47:35.469Z`. The studio shows them in the timezone set in `settings` (Asia/Kolkata).
- **Audit columns:** `created_at`/`created_by` and `updated_at`/`updated_by`. The application sets `updated_*` on every change, as ORMs do.
- **Soft delete:** `deleted_at`/`deleted_by`. Rows stay for history, and uniqueness rules apply only to rows that are not deleted. A removed person keeps their name, so the history still shows who did what. Their email and mobile can be erased (DPDP Act, 2023).
- **Versions:** each save of an article, page or author profile is a new version row. The item points at its **current** (working copy), **approved** and **live** versions. The website reads only live versions.
- **Foreign keys** are on for every connection (`db.js` `open()`). History is protected with `RESTRICT`; rows that mean nothing without their parent use `CASCADE`.
- **System actors:** the studio's own actions are done by two service accounts, `SVC-SYSTEM` and `SVC-SCHEDULER`, so every "who" column points at a real row.

## Tables

| Area | Tables |
|---|---|
| Bookkeeping | `schema_migrations`, `ref_sequences` (counters behind ART-0015, PUB-2026-0214 …) |
| Environments and settings (CMS-003) | `environments` (UAT, Production), `settings` (typed key/value, like `wp_options`) |
| People and access (CMS-001/002/003) | `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_environment_access`, `teams`, `access_requests`, `user_identities` (Microsoft, Google, OIDC, SAML), `otp_challenges` (hashed codes), `sessions` (hashed tokens) |
| Taxonomy | `content_types` (article, page), `categories` |
| Media (CMS-038/039) | `media_assets`, `media_references` (which version uses which file, and where) |
| Page building (CMS-008/009/010/033/044) | `templates`, `block_types` (with a field schema; no free code), `template_blocks`, `structured_data_types`, `disclaimers`, `disclaimer_requirements` |
| Workflow (CMS-013) | `workflow_states`, `workflow_transitions` (every allowed move, with its permission) |
| Authors (CMS-052 to 057) | `authors`, `author_versions`, `author_links` |
| Articles and pages | `content_items`, `content_versions`, `content_blocks`, `content_related_links`, `content_version_disclaimers` |
| Review (CMS-011/014/048) | `comments`, `workflow_events` (moderation history), `preview_links` (hashed, expiring) |
| Publishing (CMS-017/018/019/042/043) | `publish_jobs` (the publishing record), `scheduled_actions`, `website_handoffs` (site exports sent to the website) |
| Addresses (CMS-036/037) | `redirects`, `url_change_exceptions` |
| Variables (CMS-051) | `variables`, `variable_change_requests` |
| Bulk upload (CMS-020 to 028, 049) | `bulk_templates` (versioned), `bulk_batches`, `bulk_batch_rows` (the row-by-row report) |
| Activity log (CMS-041) | `audit_log` |
| Notifications | `notifications`, `notification_recipients` (a person or a role), `notification_reads` |
| Backups (CMS-046) | `backups` |
| Search (CMS-004) | `content_search` (SQLite FTS5 full-text index of each item's working copy) |

How an article hangs together:

```mermaid
erDiagram
  content_items ||--|{ content_versions : "has versions"
  content_items }o--|| content_versions : "current / approved / live"
  content_versions ||--o{ content_blocks : "page blocks"
  content_versions ||--o{ content_related_links : ""
  content_versions ||--o{ content_version_disclaimers : ""
  content_versions ||--o{ media_references : "uses files"
  media_references }o--|| media_assets : ""
  content_versions }o--o| categories : ""
  content_versions }o--o| authors : "byline"
  authors ||--|{ author_versions : "has versions"
  author_versions ||--o{ author_links : ""
  content_items ||--o{ comments : ""
  content_items ||--o{ workflow_events : ""
  content_items ||--o{ publish_jobs : ""
  content_items ||--o{ scheduled_actions : ""
  content_items }o--|| users : "owner"
```

## Rules the database enforces

Whoever writes to it, whether the studio, a script or someone with a SQLite tool, the database refuses:

| Rule | How |
|---|---|
| CMS-041: change the activity log | Triggers refuse every update. An entry can be deleted only once it is older than `audit.retention_years`. Each entry also carries the hash of the one before, so even an edit made with the triggers removed shows up in `verifyAuditChain()`. |
| CMS-013: skip a workflow stage | A trigger allows only the moves in `workflow_transitions`. |
| CMS-015/053: go live without an approval | A trigger on `live_version_id`. |
| CMS-040: rewrite history | Saved versions and their blocks are read-only. Only an autosave that is neither approved nor live may be overwritten. |
| Two live items at one address | `live_path` is unique and follows the live version. |
| An item pointing at another item's version | Composite foreign keys. |
| CMS-057: a `javascript:` or other non-web link on an author | A CHECK on `author_links.url`. |
| CMS-039: delete a file in use | A trigger refuses the soft delete. Hard deletes are refused by the foreign key from any version that ever used the file. |
| CMS-027: import the same bulk row twice | `content_items.external_key` is unique. |
| CMS-051: a variable of the wrong type, or two pending changes | CHECKs on number and date values; one pending request per variable. |
| Disable, demote or remove the primary administrator | Triggers on `users`, `user_roles` and `user_environment_access`. |
| Wrong types, malformed addresses, emails, mobile numbers, slugs, JSON or settings | STRICT tables and CHECK constraints. |

Rules that depend on the person or the moment stay in the application, in `core/rules.js`: permissions per action, the self-approval policy, the major-change fields, SEO length guidance, link checks, and who may remove a mandatory disclaimer. The tables hold what those rules need (`role_permissions`, `settings`, `disclaimer_requirements`).

## Views

| View | Answers |
|---|---|
| `v_content` | The Articles and Pages lists (CMS-004): each item's working copy, stage, author, category, owner and live state |
| `v_live_content` | What the website shows: live versions only, with the author's approved bio (CMS-055) |
| `v_sitemap` | The XML sitemap: live, indexable, on the Production address (CMS-034) |
| `v_media_usage` | Where each file is used, live or in a working copy (CMS-039) |
| `v_redirect_chains` | Where each redirect really ends, after how many hops, and any loops (CMS-036) |
| `v_user_permissions` | What each person may do in UAT and in Production (CMS-002/003) |
| `v_status_counts` | Dashboard counts (CMS-047) |
| `v_work_queue` | Everything waiting for someone: reviews, approvals, failed publishes, variable changes, batches and people asking to join |
| `v_activity_log` | The activity log with names; removed people are marked "(removed)" |
| `v_user_notifications` | Each person's notifications, with read state |

Examples:

```sql
SELECT ref, title, status_label, author, path FROM v_content WHERE content_type = 'article' ORDER BY updated_at DESC;
SELECT c.ref, c.title FROM content_search s JOIN v_content c ON c.id = s.rowid WHERE content_search MATCH 'margin call' ORDER BY s.rank;
SELECT * FROM v_work_queue ORDER BY since;
```

## Where the studio's data goes

| In the studio (browser storage) | In the database |
|---|---|
| `users`, `formerUsers` | `users` (removed people soft-deleted), `user_roles`, `user_environment_access`, `access_requests` |
| `content[]` with `versions`, `approval`, `live`, `lastLive`, `schedule`, `comments`, `publishLog` | `content_items` + `content_versions` (+ blocks, links, disclaimers, media references), `scheduled_actions`, `comments`, `publish_jobs` |
| `authors[]` | `authors`, `author_versions`, `author_links` |
| `media[]`; uploaded files in IndexedDB | `media_assets`. Files themselves belong in object storage; `storage_path` holds the key |
| `redirects`, `exceptions`, `variables` (with `pending`) | `redirects`, `url_change_exceptions`, `variables`, `variable_change_requests` |
| `uploads[]` | `bulk_batches`, `bulk_batch_rows` |
| `activity[]` | `audit_log`, chained |
| `notifications[]` | `notifications`, `notification_recipients`, `notification_reads` |
| `settings` | `settings`, `environments`, `disclaimers`, `disclaimer_requirements` |
| `websiteImport`, last backup | `website_handoffs`, `backups` |
| Roles, permissions, workflow, templates, blocks, schema types (in `core/rules.js`) | Their lookup tables |
| Per-browser state: theme, signed-in user, "show requirement IDs" | Not stored; sessions go in `sessions` |
| `settings.simulateFailure` | Not stored: it is a prototype test switch |

Settings added to the studio later are kept as `studio.<name>` until they get a proper key.

## Not done yet

- **The studio doesn't use the database yet.** It still runs entirely in the browser, which is how GitHub Pages can host it. To use the database, `server.js` needs an API over these tables, and `core/store.js` needs to call that API instead of browser storage. Its comment says it was written to be swapped that way.
- **Uploaded files** stay in the browser that uploaded them; a backup does not include them. In the real build they go to object storage.
- **Schema changes** after version 1 go in as numbered migrations (`db.js` `migrate()`, recorded in `schema_migrations` and `PRAGMA user_version`), never by editing `schema.sql` in place once real data exists.
- **SQLite or a server database:** SQLite suits a single CMS server; WAL mode lets readers carry on while one writer saves. If IT prefers PostgreSQL or SQL Server, this schema translates almost one-to-one: the types, keys, constraints and views are standard SQL. Only the triggers and the FTS5 search index need rewriting.
