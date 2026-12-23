# Shriram Credit Content Studio CMS — clickable prototype

A working prototype of the content management system described in **CMS_MVP_Scope_10.12.2026.pdf** (CMS-001 to CMS-057).

Run by `server.js`, it is one shared studio: everyone signs in with a code emailed to their work email and works on the same content, kept in one database on the server. Opened as a plain file, it falls back to a single-browser copy for trying things out. Content is seeded from the current www.shriramcredit.in structure: 14 pages, 8 live articles and a handful of drafts in different workflow states. Use it to agree screens, workflow and rules before the real build starts.

The layout follows the classic WordPress admin:
- a top admin bar;
- a left menu with sub-items;
- an editor with the content on the left and the **Publish** box, checks and settings boxes on the right.

The look is built on the website's own brand:
- the official Shriram Credit logo, with the product name **Content Studio CMS** beside it (top bar, sign-in page, website preview and loading screen). The browser-tab icon is the logo's mascot;
- Outfit for headings and article text, so the editor reads like the live site;
- Shriram gold, warm off-white and near-black;
- Inter for the interface itself.

The media library is seeded with the site's real photography and illustrations. The sign-in page uses none of it. Its gold panel is drawn in HTML and CSS as an editor's proof sheet for the CMS itself: one page goes from **Draft** to **Review**, **Approve** and **Publish**, marked up by each role in turn (writer, reviewer, approver, publisher), with the block inserter below. It names roles, not people, so it stays true whoever is on the team. The mark-up animates in once per visit; after that only a caret blinks and the live dot glows, and with reduced motion turned on everything stays still. The CMS has light and dark modes and works on desktop, tablet and phone.

---

## Open it

**Online:** **https://52.66.153.252/**, the shared studio on its own server (AWS EC2, Mumbai). The old address, https://kiddooboy.github.io/shriram-content-studio/, says where it moved; the old single-browser copy stays at its `old/` page, so anything a browser kept from it can be downloaded as a backup and restored in the shared studio (**Settings → Restore from Backup**; uploaded images are not in a backup).

**On your computer:**

```
node server.js
node --test test/        the shared-studio tests (server, sign-in, requests, permissions, saving) and the workflow rules
```

Then open **http://localhost:5173/**. The server needs Node 22.13 or later and has no dependencies. Its data is in `.data/` (never committed). With no email set up and no `PUBLIC_URL`, it listens on this computer only and shows each sign-in code on screen.

Double-clicking `index.html` opens the single-browser copy instead: data stays in that browser, and **Settings → Reset Demo Data** starts it again.

### Running the shared studio

Everything for the server is in `deploy/`. Settings and secrets are only on the server, in `/etc/content-studio/env` (root only); none are in this repository.

| Step | Command |
|---|---|
| Once: Node, Caddy (HTTPS, renews its own certificate), the service and its folders | `sudo bash deploy/setup-server.sh <host name or IP address>` on the server |
| Put the code live: **push to `main`**. GitHub Actions (`.github/workflows/deploy-server.yml`) runs the syntax check and `node --test test/`, then sends the release to the server, which starts it and puts the previous release back if it doesn't start. Keeps the last five releases | `git push` to `main` (or **Run workflow** in the Actions tab) |
| The same by hand, for example while GitHub is down | `deploy/deploy.sh <ssh key> <server address>` from this repository |
| Set the Gmail account that emails sign-in codes (tests it before saving) | `sudo bash /opt/content-studio/current/deploy/set-mail.sh` on the server |

**The deploy key.** GitHub holds a key made only for deploying (repository secret `STUDIO_DEPLOY_KEY`, with the variables `STUDIO_HOST` and `STUDIO_KNOWN_HOSTS`). On the server, `~ubuntu/.ssh/authorized_keys` lets that key run `deploy/receive.sh` and nothing else: no shell, no forwarding. To take it away, delete its line there; to replace it, make a new key pair, put its line there and its private half in the secret.

The database is `/var/lib/content-studio/studio.sqlite`; a copy is made every day in `backups/` next to it and the last 14 are kept. Logs: `journalctl -u content-studio`. The office firewall blocks addresses under sslip.io and nip.io ("Dynamic DNS"), so use the IP address or a company subdomain.

---

## Try it

### Who can get in

Content Studio has one administrator: **Yogeshwaran N** (`yogeshwaran.n@shriramcredit.in`), the primary administrator. That account always exists, has every permission in UAT and Production, and nobody can disable, demote or remove it. There are no demo accounts: the eight sample people were removed on 2026-12-19. Their names stay in the activity log and version history, marked *(removed)*, but they cannot sign in.

Everyone else gets in only through the administrator:

- **Request access.** On the sign-in page, enter your name, work email (`@shriramcredit.in` only), mobile number and team, check the details, and verify the work email with the code emailed to it. That sends a request: every administrator sees it at once on **Team & Access** and in their notifications, and gets an email. It gives **no access** until an administrator approves it; the person is emailed when it is approved or declined.
- **Added by the administrator.** The administrator can also add someone directly with **Team & Access → Add Person**; they are emailed that they can sign in.

**Signing in.** Enter a work email or mobile number; a 6-digit code is emailed to the account's work email. A code lasts 5 minutes; you can ask for a new one after 30 seconds, and five wrong attempts lock that code. The server makes and checks the codes (stored hashed), and a sign-in lasts 12 hours. Disabling or removing someone signs them out everywhere at once.

The single-browser copy (opened as a file) still simulates sign-in: the code shows on screen, and *Continue with Microsoft or Google* stands in for company single sign-on.

### Team & Access (administrator only)

**Team & Access** (`#/access`) is the administrator's page. Other people don't see it in the menu, and opening its address shows that it's for the administrator. On it the administrator can:

- **Approve or decline requests to join.** Approving opens the person's details with their team's usual role ticked. The administrator chooses the roles, sees in plain words what those roles allow, and chooses UAT, Production or both. The person gets a welcome notification when they next sign in.
- **Change anyone's roles and environments**, **disable** an account (temporarily) or **remove** it (it can't sign in again, but its name stays in the history).
- **Turn requests to join on or off.** When off, the sign-in page doesn't offer Request access.
- **Make another administrator.** Only the primary administrator can give or take away the Administrator role.

The page also lists removed accounts and shows a table of what each role can do. Every change is recorded in the activity log.

Each team's usual role: Content & Marketing → Writer, SEO & Digital → SEO Manager, Compliance & Legal → Reviewer, Product & Business → Approver, Web & IT → Publisher, Internal Audit → View only. The administrator can give someone different roles.

**A five-minute tour.** The administrator can do everything, but company policy stops anyone approving their own work, so first add two people under **Team & Access → Add Person**: a **Writer** and an **Approver**, each with a made-up mobile number. To act as one of them, sign out and sign in with their number (the code shows on screen).

1. **Writer**, *Articles*: open **“5 Questions to Ask Before You Pledge Shares”**. The **Checks** box flags the problems:
   - a test-site canonical;
   - a `uatlamf` link;
   - an image without alt text;
   - a skipped heading level.

   Fix them, then **Submit for Review**.
2. **Approver** → **Reviews** → approve it.
3. **Administrator** → open it → **Publish**. You see the website confirm the page is live, and only then the success message.
4. **Writer** → edit the live article:
   - An SEO-only change keeps the approval.
   - A title change withdraws it. The live version stays until the update is approved and published.
5. **Writer** → **Bulk Upload** → **Try the sample file**. Five of seven rows fail with clear reasons. Send the two good rows as a batch, approve them as the **Approver** and publish them as the **Administrator**. Upload the same file again: the rows already imported are skipped, not duplicated.
6. **Administrator** → **Settings** → **Make the next publish fail**, then publish something to see the failure alert and retry.

**In this prototype, accounts live in each browser.** A request to join made on one computer only reaches an administrator who signs in on that same browser. A shared list of people needs the real build's server.

---

## Where each requirement lives

To see these IDs on the screens themselves, open the avatar menu and choose **Show requirement IDs**. They are hidden by default so the screens look as they would in use.

| ID | Feature | In the prototype |
|---|---|---|
| **Phase 1 – Foundations & Access** | | |
| CMS-001 | Secure login | Sign-in with a one-time code to the registered mobile (or work email); requests to join with mobile verification, with no access until the administrator approves; simulated Microsoft or Google work-account sign-in |
| CMS-002 | Role-based permissions | Team & Access (administrator only): approve joiners, multiple roles per person, permission matrix; every button checks the role |
| CMS-003 | Separate test and live access | UAT / Production switch in the top bar. Access is granted separately. In Production, settings, users and bulk publishing are admin-only |
| CMS-041 | Protected activity log | Activity Log: append-only, filters, CSV export |
| **Phase 2 – Core Content Creation** | | |
| CMS-005 | Create and edit articles | Articles → Add New / Edit |
| CMS-006 | Easy text editor | Visual/HTML editor. Pasted or typed code is cleaned and H1 becomes H2 |
| CMS-007 | Standard article details | Right-hand boxes: Category, Author profile, Main image + alt text; Summary and Related content below the editor |
| CMS-052 | Create and edit author profiles | Authors → Add New / Edit. Full name and bio are required |
| CMS-057 | Social / portfolio links | Author links. Only http/https is accepted; `javascript:` is blocked |
| CMS-054 | Link authors to articles | Articles store the author ID; only approved profiles can be picked, and unapproved ones are flagged |
| CMS-038 | Managed images and files | Media library: type and size rules, alt text, decorative flag |
| CMS-008 | Create a page from an approved layout | Pages → Add New → choose a template |
| CMS-009 | Reusable page building blocks | Block library (Templates & Blocks) and “Add an approved block” |
| CMS-010 | Safe editing of page blocks | Blocks can be reordered, duplicated and edited only through fields. No custom code |
| CMS-044 | Mandatory disclosures | Locked Disclaimer block, required per template. Only admins can remove it; the text is managed in Settings |
| CMS-035 | Web address (slug) rules | Checks for format, reserved words, duplicates and live-address clashes |
| CMS-029 | SEO title and meta description | SEO box with a Google preview and length meters. The limits are set in Settings |
| CMS-030 | Headings and image descriptions | H1 field, heading-level check, alt-text checks (decorative allowed) |
| CMS-040 | Version history and restore | Version history box: preview or restore; restores go back through approval |
| CMS-004 | Searchable content list | Articles / Pages lists with status tabs, filters, search and sorting |
| **Phase 3 – Preview, Review & Approval** | | |
| CMS-011 | Preview before publishing | Preview on desktop, tablet or mobile, marked noindex |
| CMS-048 | Protection of drafts | Previews are for signed-in users only; preview links expire |
| CMS-013 | Content stages | All nine stages, with only the allowed moves between them |
| CMS-014 | Review comments and change requests | Review & comments box; Request Changes |
| CMS-015 | Approval before going live | Approve → Publish gate. The self-approval policy is in Settings |
| CMS-016 | Re-approval after major edits | Major fields (set in Settings) withdraw the approval |
| CMS-053 | Author profile approval | Same workflow as content; drafts never show on articles |
| **Phase 4 – Publishing & Live-Site SEO** | | |
| CMS-043 | All-or-nothing publishing + cache refresh | Publish steps. On failure the previous version stays live |
| CMS-017 | Publish one item | Publish button. Success is shown only after confirmation, with the live link and time |
| CMS-019 | Publishing record | Publishing record box (version, job reference, who, when, result) |
| CMS-042 | Visibility of publishing failures | Failure banner, Reviews → Failed tab, notifications, Retry |
| CMS-031 | Canonical URL | Defaults to the page itself on the live domain. SEO managers only; test addresses blocked |
| CMS-032 | Index / follow controls | Switches in the SEO box. New pages default to index |
| CMS-055 / 056 | Author bio on articles, updated automatically | The article preview shows the approved bio; publishing a profile update logs the bio refresh |
| CMS-034 | Automatic XML sitemap | SEO → XML Sitemap, with the list of what is left out and why |
| CMS-036 | Address changes and redirects | Changing a live address requires a redirect or an approved exception. Redirect manager with loop and chain checks |
| CMS-037 | Safe unpublishing | Unpublish with a 410 message or a 301 redirect; removed from the sitemap |
| CMS-051 | Variables | SEO → Variables: `{{key}}` values, changes need approval, usage shown |
| **Phase 5 – Bulk Upload** | | |
| CMS-021 | Versioned templates | Bulk Upload → Templates (articles v1.2, pages v1.0, updates v1.1); older versions rejected |
| CMS-020 | Upload from Excel/CSV | .csv and .xlsx, up to 500 rows |
| CMS-022 / 023 | Checks + row-by-row report | Check report with row, column, severity and message; downloadable |
| CMS-024 | Partly-good uploads | Faulty rows are left out; good rows continue |
| CMS-025 | Preview and approval | Batch page: preview each item; approve all or selected |
| CMS-026 | Controlled batch publishing | Background publishing in groups (size set in Settings) with progress |
| CMS-027 | Safe retry without duplicates | `external_key` matching; items already live are skipped |
| CMS-028 | Final batch report | Batch page plus CSV with job references |
| **Phase 6 – Go-Live Readiness** | | |
| CMS-046 | Backup and recovery | Settings → Backup & recovery: RPO/RTO fields, download and restore |
| **Phase 7 – Good to Have** | | |
| CMS-045 | Link checking | Checks box: test sites, unsafe links, unknown internal pages |
| CMS-012 | Autosave + unsaved-change warning | Autosave every 20 s, “Leave without saving?” prompt, last-saved time |
| CMS-039 | Protect files in use | Media: “Used in” list; delete is blocked while the file is in use |
| CMS-018 | Scheduling | Schedule going live or taking down, in IST; runs automatically |
| CMS-033 | Structured-data templates | SEO → Structured Data: approved templates and generated JSON-LD |
| CMS-047 | Status dashboard | Dashboard counts |
| CMS-049 | Upload history | Bulk Upload → History |
| CMS-050 | Export the content list | Export CSV on the Articles / Pages lists (protected against spreadsheet-formula injection) |

---

## Connected to the website (blogs)

Since 18 December 2026 the blog on shriramcredit.in can be driven from Content Studio. The website's side is on the branch `feat/content-studio-cms` of Shriram-Credit-Website (cloned at `SCCL - Work\Shriram-Credit-Website-src`; its `docs/content-studio.md` explains it for the website team). Nothing has been committed or pushed.

**How it works**
1. Content Studio took over the website's 8 live articles word for word: text, order, the three featured on the homepage, breadcrumb labels and art (`assets/js/data/website-blog.js`, imported once by `core/website.js`).
2. When an article is published or unpublished, Content Studio builds the **site export** (live versions only, never drafts) and hands it to its server (`server.js`).
3. The server **commits** the export to the website repository's `main` branch as `src/data/content-studio.json`. If the articles haven't changed, it commits nothing.
4. That push starts the website's own UAT build, which checks the file (`npm run cms:check`), builds the site and publishes it. The UAT server picks it up within 5 minutes, so a publish is live in about 5 to 15 minutes.

Nothing calls into Content Studio from outside, and the website needs no new secrets. If the commit fails, the publish fails and the previous live version stays.

**What an editor sees**
- An **On the website** box on each article: feature it on the homepage (three are shown), and its position on the Blogs page.
- **Breadcrumb label** in the SEO box.
- **Key points** in the text toolbar: the title-and-text lists the website uses.
- **Website checks** in the Checks box. They stop publishing anything the article page can't show: H4 headings, numbered lists, tables, quotes, inline images, an image that isn't one of the website's blog images, or a fourth featured article. Bold, italic and links are allowed but show as plain text, with a warning.
- **Settings → Website hand-off**: what is live, whether the website would accept it, the last hand-off, **Download Export** and **Send to Website Again**.

**Proved on 19 December 2026** (headless test, 22 steps, against a local stand-in for GitHub's contents API): the first commit adds Content Studio's ids and SEO fields to the website's file, and the site built from it is identical to today's, page for page. An article edited, approved and published changed exactly that one page. Sending again with nothing changed commits nothing. With GitHub down, the publish fails and the previous version stays; a clash with another change is retried once; an unpublished article drops out. The token appears in no log line or commit, and the server takes no calls from outside the CMS page.

**To switch it on for UAT** (decisions for IT and the website owner):
- Host Content Studio's server behind company sign-in, with outgoing HTTPS to api.github.com. The prototype's server trusts the browser; the real build must check the user on the server.
- Give it a GitHub App or fine-grained token with **Contents: read and write on Shriram-Credit-Website only**, and start the server with:

  ```
  WEBSITE_REPO=Shriram-Credit-Company-Limited/Shriram-Credit-Website WEBSITE_TOKEN=… node server.js
  ```

  Optional: `WEBSITE_BRANCH` (default `main`) and `WEBSITE_FILE` (default `src/data/content-studio.json`). Without a token, exports stay in `.data/`, and **Settings → Website hand-off** offers them as a download.
- Review and merge the website branch.

**Not driven by Content Studio yet**: company pages, author bylines, article disclaimers, redirects and new blog art. Each needs a design decision on the website first.

## Connected to the website (product pages)

Since 21 December 2026 the website's five product pages come from Content Studio too, on the same website branch:

| Page | Address | Kind |
|---|---|---|
| Loan Against Securities | `/loan-against-securities` | Product hub |
| Loan Against Mutual Fund | `/loan-against-mutual-fund` | Product page |
| Loan Against Shares | `/loan-against-shares` | Product page |
| Loan Against Mutual Fund Calculator | `/loan-against-mutual-fund-calculator` | Calculator |
| Loan Against Shares Calculator | `/loan-against-shares-calculator` | Calculator |

**How it works**
1. Content Studio took over the five pages word for word (`assets/js/data/website-products.js`, imported once by `core/products.js` as PRD-0001 to PRD-0005, each published as v1). The website's own copies were deleted; the website now draws every product page from the export through one route, `src/pages/[product].astro`, with its existing product template.
2. The site export is now **version 2**: `blog` as before, plus `products.pages`, each with its address, its content and the Content Studio id and version. Publishing or unpublishing a product page hands it to the server exactly as an article does.
3. The website checks the file with the **same rules** as Content Studio (`src/lib/content-studio.ts` on the website, `core/products.js` here; a test proves the two are identical). A page the website can't draw can't be published.

**Proved on 21 December 2026**: the export Content Studio builds from the imported pages is byte for byte the website's file, and the site built from it is identical to before, page for page (156 of 156 files). A page that exists only in the export (`/loan-against-bonds`, as a test) builds, with its own address in the sitemap. In a real browser, an edit was made, previewed, compared with v1, sent for review, approved and published, and the server's export carried it as v2, with no console errors.

**What an editor sees** (Product Pages in the menu)
- The page laid out as the website shows it: **Page settings**, **Hero**, each **Section** in page order and the **Closing band**. Each is a card with plain-language fields.
- Sections and blocks can be added, duplicated, removed (with Undo) and moved up or down. **Add a block** offers the 43 kinds of block the template draws: text, notes, tables, term-and-detail rows, cards, steps, comparisons, FAQs, calculators, documents, buttons and more.
- **Live preview** beside the editor (desktop, tablet, mobile) updates as you type. Clicking a part of the preview opens it in the editor.
- **Find & replace** across the whole page.
- **Checks** name the exact place a problem sits (for example `“Got Questions?” › FAQs › Questions › Question 1 › Answer`), with a **Show me** button.
- In **Version history**, **Compare** shows what changed since an earlier version, field by field, and **Restore** rolls the page back to it.
- The five pages are in the website's menus, so their addresses are fixed and they can't be unpublished. New product pages get any free address.

**Not editable here**: the website's header, footer and menus, the calculators' arithmetic, the eligibility form's behaviour and the Horizon hero's photo. These are code on the website. Photos for product pages must be ones the website already has.

Tests: `node --test test/` (add `WEBSITE_DIR=../../Shriram-Credit-Website-src` to also check against the website clone).

The SQLite database in `db/` is not used by the studio. Its tests still expect the old sample data, and 14 of its 19 tests failed before this work too.

## What is simulated

| In the prototype | In the real build |
|---|---|
| Shared studio: the server makes, emails (from a Gmail account) and checks one-time codes, limits attempts, and keeps accounts in its database. Only `@shriramcredit.in` emails can ask to join | Company SSO (for example OIDC/SAML through the identity provider IT chooses) plus MFA, and a company mail service instead of Gmail |
| No SMS is sent; codes go by email | If mobile codes are wanted: an SMS provider with a registered sender ID and message template (DLT registration, as Indian telecom rules require) |
| One SQLite database and one server (`server/`), media files on its disk; the browser keeps a working copy and swaps changes every few seconds | A CMS database and API; media in object storage |
| Publishing an **article** or a **product page** hands the export to this prototype's server, which commits it to the website repository when one is connected (see above). Other pages and authors still only wait about 2 seconds and record success | The same hand-off from the CMS backend, then the CMS watches the website's `/version.json` (its `content` field) to confirm the export is live |
| Preview links are generated but don't open | Signed, expiring preview URLs served by the website in preview mode |
| The server never changes or deletes an activity log entry once written | Write-once log storage with the agreed retention period |
| A copy of the database every day on the same server (14 kept), plus the JSON download | Scheduled database and media backups kept elsewhere, with tested restores against the agreed RPO/RTO |

The business rules live in `assets/js/core/rules.js`:
- workflow stages and allowed moves;
- role checks;
- material-change detection;
- slug, link, canonical and disclaimer checks;
- redirect loop detection;
- sitemap building.

They are written so they can move to the backend and keep the same behaviour.

---

## Files

```
cms/
├─ index.html                 entry page
├─ server.js                  the web server (no dependencies); also commits each publish to the website repo
├─ server/                    the shared studio: live.js (SQLite database), studio.js (sign-in, requests,
│                             Team & Access, saving, media), mail.js (emails codes and decisions)
├─ deploy/                    server setup, deploy and email scripts; systemd service; Caddy (HTTPS)
├─ test/                      shared-studio, workflow-rule and product-page tests: node --test test/
├─ .data/                     made by server.js: the database, daily backups, the last site export (never served)
└─ assets/
   ├─ css/cms.css             design system: light/dark, layout, components
   ├─ brand/                  official Shriram Credit logo, and the tab icon made from its mascot
   ├─ fonts/                  Outfit and Inter (both SIL Open Font License; licences included)
   ├─ media/                  seed images taken from the website
   └─ js/
      ├─ core/                util, sanitize (HTML allow-list), store (data + seed), rules (business logic),
      │                       website (export, website checks, hand-off, one-time import),
      │                       products (product pages: the website's rules, block catalogue, checks, diff, import)
      ├─ data/                website-blog.js and website-products.js: the website's blog and product pages
      │                       as they stood, imported once; tabler-icons.js: the icon names the website has
      ├─ ui/                  components (icons, modals, menus, toasts), preview (website-style renderer),
      │                       product-preview (product pages as the website's template draws them)
      ├─ views/               auth (sign-in, account creation, one-time codes), dashboard, content lists,
      │                       editor, product-builder (the product page editor), media, authors, reviews,
      │                       bulk, seo, admin
      └─ app.js               shell, router, search (Ctrl K), notifications
```

## Decisions still open in the scope document

- Login method and extra verification (CMS-001). The prototype offers mobile one-time codes and Microsoft or Google work-account sign-in; the real build may need only one. Also open: who may ask to join, and who besides the primary administrator should approve requests
- Self-approval policy (CMS-015)
- What counts as a major change (CMS-016)
- Mandatory disclaimer sections (CMS-044)
- Variable types and scope (CMS-051)
- Page-block format for bulk templates (CMS-021)
- Batch size (CMS-026)
- Timezone (CMS-018)
- Retention period (CMS-041)
- RPO/RTO (CMS-046)

The prototype uses sensible defaults for each, and most can be changed in **Settings**.
