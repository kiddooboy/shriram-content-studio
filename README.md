# Shriram Credit Content Studio CMS — clickable prototype

A working prototype of the content management system described in **CMS_MVP_Scope_10.12.2026.pdf** (CMS-001 to CMS-057).

It runs entirely in the browser and has no backend. Content is seeded from the current www.shriramcredit.in structure: 14 pages, 8 live articles and a handful of drafts in different workflow states. Use it to agree screens, workflow and rules before the real build starts.

The layout follows the classic WordPress admin:
- a top admin bar;
- a left menu with sub-items;
- an editor with the content on the left and the **Publish** box, checks and settings boxes on the right.

The look is built on the website's own brand:
- the official Shriram Credit logo, with the product name **Content Studio CMS** beside it (top bar, sign-in page, website preview and loading screen). The browser-tab icon is the logo's mascot;
- Outfit for headings and article text, so the editor reads like the live site;
- Shriram gold, warm off-white and near-black;
- Inter for the interface itself.

The media library is seeded with the site's real photography and illustrations. The sign-in page shows a still mosaic of the same imagery and simple pattern tiles; swap the files in `assets/media/` to change it. The CMS has light and dark modes and works on desktop, tablet and phone.

---

## Open it

**Online:** https://kiddooboy.github.io/shriram-content-studio/ (GitHub Pages). It's the same prototype: sign in with **Continue with Microsoft**, or one of the demo mobile numbers below. Everything stays in your own browser, nothing is sent anywhere, and no SMS goes out. Hosted there, there's no website hand-off server, so **Settings → Website hand-off** offers the export as a download.

**Option 1: just open the file.** Double-click `index.html` and it opens in Chrome or Edge.

**Option 2: local server (recommended).** This gives the page a real address, so clipboard copy works and security headers are sent.

```
node server.js
```

Then open **http://localhost:5173/**. The server needs Node 18 or later, has no dependencies, and listens on this computer only.

Data is saved in this browser's storage, so it persists between visits. To start again, sign in as the administrator and use **Settings → Reset Demo Data**.

---

## Try it

There are three ways in:

- **Sign in with a one-time code.** Enter a work email or mobile number from the table below. A 6-digit code goes to that person's registered mobile, and entering it opens the dashboard.
- **Create an account.** Enter your name, work email, mobile number and team, check the details, then verify the mobile number with a code. The new account starts with view-only access in UAT. Your team decides which role is requested, and an administrator confirms it under **Users & Roles → Access requests**.
- **Continue with Microsoft or Google.** These stand in for company single sign-on. Pick any demo user from the list; it is the quickest way to try each role. The real build keeps only the work-account provider company IT uses.

No SMS is sent in the prototype: the code appears on screen in a yellow note. A code lasts 5 minutes; you can ask for a new one after 30 seconds, and five wrong attempts lock that code. You can switch user at any time from the avatar menu.

| User | Mobile | Roles | Good for trying |
|---|---|---|---|
| Aarav Mehta | 90000 00101 | Writer | Writing articles, submitting for review, bulk upload |
| Sneha Kapoor | 90000 00102 | SEO Manager | Canonical / index settings, redirects, variables |
| Rahul Nair | 90000 00103 | Reviewer | Comments, change requests, rejecting |
| Divya Menon | 90000 00104 | Approver | Approving content, author profiles, variable changes, batches |
| Karthik Rao | 90000 00105 | Publisher | Publishing, scheduling, unpublishing, batch publishing |
| Neha Joshi | 90000 00106 | Writer + Reviewer (UAT only) | Multiple roles; no Production access |
| CMS Administrator | 90000 00107 | Administrator | Users & roles, access requests, settings, backup, everything |
| Internal Audit | 90000 00108 | View only | Read-only access; activity log export |

Each team asks for one role: Content & Marketing → Writer, SEO & Digital → SEO Manager, Compliance & Legal → Reviewer, Product & Business → Approver, Web & IT → Publisher, Internal Audit → View only. An administrator can turn off account creation in **Settings → Sign-in & accounts**.

**A five-minute tour:**

1. **Aarav**, *Articles*: open **“5 Questions to Ask Before You Pledge Shares”**. The **Checks** box flags the problems:
   - a test-site canonical;
   - a `uatlamf` link;
   - an image without alt text;
   - a skipped heading level.

   Fix them, then **Submit for Review**.
2. **Divya** → **Reviews** → approve it. You cannot approve your own work; that is company policy and can be changed in Settings.
3. **Karthik** → open it → **Publish**. You see the website confirm the page is live, and only then the success message.
4. **Aarav** → edit the live article:
   - An SEO-only change keeps the approval.
   - A title change withdraws it. The live version stays until the update is approved and published.
5. **Bulk Upload** → **Try the sample file**. Five of seven rows fail with clear reasons. Send the two good rows as a batch, approve them as Divya and publish them as Karthik. Upload the same file again: the rows already imported are skipped, not duplicated.
6. **Administrator** → **Settings** → **Make the next publish fail**, then publish something to see the failure alert and retry.

---

## Where each requirement lives

To see these IDs on the screens themselves, open the avatar menu and choose **Show requirement IDs**. They are hidden by default so the screens look as they would in use.

| ID | Feature | In the prototype |
|---|---|---|
| **Phase 1 – Foundations & Access** | | |
| CMS-001 | Secure login | Sign-in with a one-time code to the registered mobile; account creation with mobile verification and admin-confirmed roles; simulated Microsoft or Google work-account sign-in |
| CMS-002 | Role-based permissions | Users & Roles: multiple roles per person, permission matrix; every button checks the role |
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
3. The website's build runs `npm run cms:pull`, which fetches the export with a read-only token, checks it, and writes `src/data/content-studio.json`. The site then builds as usual.
4. On UAT, GitHub builds the site and the server picks it up within 5 minutes. Once connected, Content Studio asks GitHub to rebuild after each publish.

**What an editor sees**
- An **On the website** box on each article: feature it on the homepage (three are shown), and its position on the Blogs page.
- **Breadcrumb label** in the SEO box.
- **Key points** in the text toolbar: the title-and-text lists the website uses.
- **Website checks** in the Checks box. They stop publishing anything the article page can't show: H4 headings, numbered lists, tables, quotes, inline images, an image that isn't one of the website's blog images, or a fourth featured article. Bold, italic and links are allowed but show as plain text, with a warning.
- **Settings → Website hand-off**: what is live, whether the website would accept it, the last hand-off, **Download Export** and **Send to Website Again**.

**Proved on 18 December 2026** (headless test, 22 steps): the website built from Content Studio's export is identical to today's site, page for page. An article edited, approved and published in Content Studio changed exactly that one page. An unpublished article dropped out. The server refuses requests without the token, from other sites, and for its `.data` folder.

**To switch it on for UAT** (decisions for IT and the website owner):
- Host Content Studio's server where GitHub's build can reach it, behind company sign-in. The prototype's server trusts the browser; the real build must check the user on the server.
- Add the repository secrets `CMS_URL` and `CMS_READ_TOKEN` to Shriram-Credit-Website. The token is in `.data/read-token` on the CMS server, or set your own with `CMS_READ_TOKEN`.
- For a rebuild after every publish, start the server with `GITHUB_DISPATCH_REPO=Shriram-Credit-Company-Limited/Shriram-Credit-Website` and a `GITHUB_DISPATCH_TOKEN` allowed to send repository dispatches to that repository only.
- Review and merge the website branch.

**Not driven by Content Studio yet**: product and company pages, author bylines, article disclaimers, redirects and new blog art. Each needs a design decision on the website first.

## What is simulated

| In the prototype | In the real build |
|---|---|
| Sign-in picks a demo user, or checks a one-time code in the browser | Company SSO (for example OIDC/SAML through the identity provider IT chooses) plus MFA. If mobile codes stay, the server creates, stores (hashed) and checks them, and limits attempts per number and per network address |
| One-time codes are shown on screen; no SMS is sent | An SMS provider with a registered sender ID and message template (DLT registration, as Indian telecom rules require) |
| Anyone can create an account, which starts view-only | Account creation limited to company email domains or to people HR lists, with the email address confirmed too |
| Data is kept in browser storage; media in IndexedDB | A CMS database and API; media in object storage |
| Publishing an **article** hands the export to this prototype's server, which the website build reads (see above). Pages and authors still only wait about 2 seconds and record success | The same hand-off from the CMS backend, then the CMS watches the website's `/version.json` (its `content` field) to confirm the export is live |
| Preview links are generated but don't open | Signed, expiring preview URLs served by the website in preview mode |
| Activity log entries are frozen in memory | Write-once log storage with the agreed retention period |
| Backup is a JSON download | Scheduled database and media backups with tested restores against the agreed RPO/RTO |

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
├─ server.js                  optional local server (no dependencies); also the website hand-off API
├─ .data/                     made by server.js: the last site export and the read token (never served)
└─ assets/
   ├─ css/cms.css             design system: light/dark, layout, components
   ├─ brand/                  official Shriram Credit logo, and the tab icon made from its mascot
   ├─ fonts/                  Outfit and Inter (both SIL Open Font License; licences included)
   ├─ media/                  seed images taken from the website
   └─ js/
      ├─ core/                util, sanitize (HTML allow-list), store (data + seed), rules (business logic),
      │                       website (export, website checks, hand-off, one-time import)
      ├─ data/                website-blog.js: the website's blog as it stood, imported once
      ├─ ui/                  components (icons, modals, menus, toasts), preview (website-style renderer)
      ├─ views/               auth (sign-in, account creation, one-time codes), dashboard, content lists,
      │                       editor, media, authors, reviews, bulk, seo, admin
      └─ app.js               shell, router, search (Ctrl K), notifications
```

## Decisions still open in the scope document

- Login method and extra verification (CMS-001). The prototype offers mobile one-time codes and Microsoft or Google work-account sign-in; the real build may need only one. Also open: who may create their own account, and whether the team they pick should decide the role they request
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
