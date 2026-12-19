/* Shriram Credit CMS: data store
   Prototype storage: content lives in the browser (localStorage) and uploaded files in IndexedDB.
   Every read/write goes through this module so it can later be swapped for the real CMS API. */
(function (C) {
  'use strict';
  const U = C.util;
  const KEY = 'sccl-cms-state-v1';
  const S = (C.store = { state: null, blobUrls: {}, listeners: [] });

  /* ------------------------------------------------------------------ */
  /* IndexedDB for uploaded media files                                  */
  /* ------------------------------------------------------------------ */
  const IDB = {
    db: null,
    open() {
      return new Promise((res) => {
        try {
          const r = indexedDB.open('sccl-cms-media', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('blobs');
          r.onsuccess = () => { IDB.db = r.result; res(true); };
          r.onerror = () => res(false);
        } catch (e) { res(false); }
      });
    },
    put(id, blob) {
      if (!IDB.db) return Promise.resolve();
      return new Promise((res, rej) => { const tx = IDB.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put(blob, id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    },
    del(id) {
      if (!IDB.db) return Promise.resolve();
      return new Promise((res) => { const tx = IDB.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').delete(id); tx.oncomplete = res; tx.onerror = res; });
    },
    all() {
      if (!IDB.db) return Promise.resolve({});
      return new Promise((res) => {
        const out = {};
        const req = IDB.db.transaction('blobs').objectStore('blobs').openCursor();
        req.onsuccess = () => { const c = req.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
        req.onerror = () => res(out);
      });
    },
    clear() {
      if (!IDB.db) return Promise.resolve();
      return new Promise((res) => { const tx = IDB.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').clear(); tx.oncomplete = res; tx.onerror = res; });
    },
  };
  S.idb = IDB;

  /* ------------------------------------------------------------------ */
  /* Seed data: mirrors the current www.shriramcredit.in structure        */
  /* ------------------------------------------------------------------ */
  /* Seed images are the website's own photography and illustrations, kept in assets/media/. */
  const MEDIA_FILES = {
    'MED-001': 'hero-doorstep-1200.webp', 'MED-002': 'las-800.webp', 'MED-003': 'credit-score-800.webp', 'MED-004': 'debt-management-800.webp',
    'MED-005': 'lamf-hero-horizon-1260.webp', 'MED-006': 'footer-scene-sky-1440.webp', 'MED-007': 'market-timing-800.webp', 'MED-008': 'key-fact-statement-800.webp',
  };
  const ph = (id) => 'assets/media/' + MEDIA_FILES[id];

  /* Demo users' sign-in mobile numbers and teams (fictional numbers; the prototype never sends SMS). */
  const SEED_CONTACT = {
    'USR-01': ['9000000101', 'content'], 'USR-02': ['9000000102', 'seo'], 'USR-03': ['9000000103', 'compliance'], 'USR-04': ['9000000104', 'product'],
    'USR-05': ['9000000105', 'web'], 'USR-06': ['9000000106', 'content'], 'USR-07': ['9000000107', 'web'], 'USR-08': ['9000000108', 'audit'],
  };
  const authorPublishRecord = (live, i) => ({ at: live.at, by: live.by, v: live.v, result: 'success', jobRef: 'PUB-2026-' + U.pad(60 + i), message: 'Live and confirmed by the website' });
  const addContact = (u) => { const c = SEED_CONTACT[u.id]; if (c && !u.mobile) { u.mobile = c[0]; u.team = c[1]; } return u; };

  function seed() {
    const ago = (d, h = 0) => U.daysFromNow(-d, -h);
    const users = [
      { id: 'USR-01', name: 'Aarav Mehta', email: 'aarav.mehta@sccl.example', roles: ['writer'], access: { uat: true, prod: true }, active: true },
      { id: 'USR-02', name: 'Sneha Kapoor', email: 'sneha.kapoor@sccl.example', roles: ['seo'], access: { uat: true, prod: true }, active: true },
      { id: 'USR-03', name: 'Rahul Nair', email: 'rahul.nair@sccl.example', roles: ['reviewer'], access: { uat: true, prod: true }, active: true },
      { id: 'USR-04', name: 'Divya Menon', email: 'divya.menon@sccl.example', roles: ['approver'], access: { uat: true, prod: true }, active: true },
      { id: 'USR-05', name: 'Karthik Rao', email: 'karthik.rao@sccl.example', roles: ['publisher'], access: { uat: true, prod: true }, active: true },
      { id: 'USR-06', name: 'Neha Joshi', email: 'neha.joshi@sccl.example', roles: ['writer', 'reviewer'], access: { uat: true, prod: false }, active: true },
      { id: 'USR-07', name: 'CMS Administrator', email: 'cms.admin@sccl.example', roles: ['admin'], access: { uat: true, prod: true }, active: true },
      { id: 'USR-08', name: 'Internal Audit', email: 'audit@sccl.example', roles: ['viewer'], access: { uat: true, prod: true }, active: true },
    ].map(addContact);

    const categories = [
      { id: 'CAT-01', name: 'Loan Against Securities', slug: 'loan-against-securities', for: 'article' },
      { id: 'CAT-02', name: 'Loan Against Mutual Fund', slug: 'loan-against-mutual-fund', for: 'article' },
      { id: 'CAT-03', name: 'Loan Against Shares', slug: 'loan-against-shares', for: 'article' },
      { id: 'CAT-04', name: 'Personal Finance', slug: 'personal-finance', for: 'article' },
      { id: 'CAT-05', name: 'Credit & Borrowing', slug: 'credit-and-borrowing', for: 'article' },
      { id: 'CAT-06', name: 'Products', slug: 'products', for: 'page' },
      { id: 'CAT-07', name: 'Calculators', slug: 'calculators', for: 'page' },
      { id: 'CAT-08', name: 'Company', slug: 'company', for: 'page' },
      { id: 'CAT-09', name: 'Legal', slug: 'legal', for: 'page' },
      { id: 'CAT-10', name: 'Campaigns', slug: 'campaigns', for: 'page' },
    ];

    const media = [
      { id: 'MED-001', name: 'hero-doorstep.webp', type: 'image/webp', size: 248590, width: 2752, height: 1536, alt: 'A couple laughing as they open the front door of their new home, she carrying a potted plant', decorative: false, title: 'Home hero', src: ph('MED-001') },
      { id: 'MED-002', name: 'las-800.webp', type: 'image/webp', size: 41230, width: 800, height: 500, alt: 'A whole paper tree with a small gold paper key resting beside it', decorative: false, title: 'LAS blog', src: ph('MED-002') },
      { id: 'MED-003', name: 'credit-score-800.webp', type: 'image/webp', size: 38810, width: 800, height: 500, alt: 'A paper credit score gauge with its needle in the gold zone', decorative: false, title: 'Credit score blog', src: ph('MED-003') },
      { id: 'MED-004', name: 'debt-management-800.webp', type: 'image/webp', size: 40112, width: 800, height: 500, alt: 'A paper balance scale weighing loan slips against gold coins', decorative: false, title: 'Debt management blog', src: ph('MED-004') },
      { id: 'MED-005', name: 'lamf-hero-horizon.webp', type: 'image/webp', size: 186004, width: 2400, height: 1350, alt: null, decorative: false, title: 'LAMF hero', src: ph('MED-005') },
      { id: 'MED-006', name: 'footer-scene-sky.webp', type: 'image/webp', size: 92011, width: 2880, height: 1222, alt: '', decorative: true, title: 'Footer illustration', src: ph('MED-006') },
      { id: 'MED-007', name: 'market-timing.webp', type: 'image/webp', size: 52440, width: 1200, height: 750, alt: 'Paper waves rising and falling with a small boat steady on top', decorative: false, title: 'Market timing blog', src: ph('MED-007') },
      { id: 'MED-008', name: 'kfs-document.webp', type: 'image/webp', size: 47720, width: 1200, height: 750, alt: 'A one-page key fact statement with a magnifying glass over the interest rate', decorative: false, title: 'KFS blog', src: ph('MED-008') },
      { id: 'MED-009', name: 'grievance-redressal-policy.pdf', type: 'application/pdf', size: 312004, alt: '', decorative: true, title: 'Grievance Redressal Policy', src: null },
      { id: 'MED-010', name: 'sccl-46th-annual-report-fy2025-26.pdf', type: 'application/pdf', size: 4820113, alt: '', decorative: true, title: 'Annual Report FY 2025-26', src: null },
    ].map((m, i) => ({ ...m, uploadedBy: 'USR-07', uploadedAt: ago(40 - i) }));

    const authors = [
      { id: 'AUT-001', fullName: 'SCCL Editorial Team', title: 'Content & Research', bio: 'The editorial team at Shriram Credit writes clear, practical guides on borrowing against your investments.', credentials: '', links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/' }], status: 'published' },
      { id: 'AUT-002', fullName: 'Ananya Krishnan', title: 'Senior Credit Analyst', bio: 'Ananya has spent over a decade analysing secured lending products and helps investors understand loan-to-value, margin and risk.', credentials: 'MBA (Finance); CFA Level II candidate', links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/' }], status: 'published' },
      { id: 'AUT-003', fullName: 'Vikram Sethi', title: 'Personal Finance Writer', bio: 'Vikram writes about budgeting, credit scores and smarter borrowing for everyday households.', credentials: 'B.Com; NISM Series V-A certified', links: [{ label: 'Portfolio', url: 'https://example.com/vikram' }], status: 'published' },
      { id: 'AUT-004', fullName: 'Meera Pillai', title: 'Compliance Editor', bio: '', credentials: 'LLB', links: [{ label: 'Website', url: 'javascript:alert(1)' }], status: 'draft' },
    ].map((a, i) => {
      const base = { ...a, v: 1, owner: 'USR-01', createdAt: ago(60 - i), updatedAt: ago(20 - i), comments: [], publishLog: [] };
      base.versions = [{ v: 1, at: base.updatedAt, by: 'USR-01', note: a.status === 'draft' ? 'Draft created' : 'Imported from current website', snapshot: authorSnap(base) }];
      base.approval = a.status === 'published' ? { by: 'USR-04', at: ago(19 - i), v: 1 } : null;
      base.live = a.status === 'published' ? { v: 1, at: ago(18 - i), by: 'USR-05' } : null;
      if (base.live) base.publishLog = [authorPublishRecord(base.live, i)];
      return base;
    });

    const body = (intro, sections) => `<p>${intro}</p>` + sections.map(([h, p]) => `<h2>${h}</h2><p>${p}</p>`).join('');
    const SEO_BASE = 'https://www.shriramcredit.in';

    const art = (n, o) => ({
      id: 'ART-' + U.pad(n), type: 'article', template: 'article', blocks: [],
      category: o.category || 'CAT-01', summary: o.summary, body: o.body, authorId: o.authorId || 'AUT-001',
      imageId: o.imageId || null, imageAlt: o.imageAlt ?? null, imageDecorative: false,
      related: o.related || [{ label: 'Loan Against Mutual Fund', url: '/loan-against-mutual-fund' }],
      seo: { title: o.seoTitle ?? `${o.title} | Shriram Credit`, description: o.desc ?? o.summary, h1: '', canonical: o.canonical || '', index: true, follow: true, schema: 'BlogPosting' },
      title: o.title, slug: o.slug, status: o.status || 'published', owner: o.owner || 'USR-01',
      createdAt: ago(o.age || 30), updatedAt: ago(o.upd ?? (o.age || 30) - 1), disclaimers: ['standard'],
      comments: o.comments || [], publishLog: [], schedule: o.schedule || null, lastError: o.lastError || null,
      submittedBy: o.submittedBy || null, batchRef: null, externalKey: null,
    });

    const articles = [
      art(1, { title: 'How a Loan Against Securities Can Help - All You Need to Know', slug: 'how-a-loan-against-securities-can-help', summary: 'Investors often face situations where they need immediate access to funds but don’t want to sell off their long-term investments.', seoTitle: 'How a Loan Against Securities Can Help | Shriram Credit', imageId: 'MED-002', authorId: 'AUT-002', age: 120,
        body: body('Investors often face situations where they need immediate access to funds but don’t want to sell off their long-term investments.', [['What is a Loan Against Securities?', 'A Loan Against Securities lets you pledge eligible mutual fund units or shares as collateral and draw funds against them, while your investments stay in your name.'], ['Why borrowers choose it', 'Interest rates start from {{rate_from}}% p.a.*, you pay interest only on the amount you use, and your portfolio keeps working towards your long-term goals.']]) }),
      art(2, { title: 'Mastering Your Credit Score - A Guide to Smarter Financial Decisions', slug: 'mastering-your-credit-score-a-guide-to-smarter-financial-decisions', category: 'CAT-05', summary: 'In today’s financial landscape, a credit score plays a pivotal role in determining your creditworthiness.', seoTitle: 'Mastering Your Credit Score | Shriram Credit', imageId: 'MED-003', authorId: 'AUT-003', age: 110,
        body: body('In today’s financial landscape, a credit score plays a pivotal role in determining your creditworthiness.', [['What shapes your score', 'Repayment history, how much of your available credit you use, the length of your credit history and recent enquiries all influence your score.'], ['Simple habits that help', 'Pay every EMI and card bill on time, keep utilisation low and avoid applying for several loans at once.']]) }),
      art(3, { title: 'Debt Management Strategies - How to Stay on Top of Your Loans', slug: 'debt-management-strategies-how-to-stay-on-top-of-your-loans', category: 'CAT-04', summary: 'Effectively managing debt is the cornerstone of financial stability and a key to achieving your dreams.', seoTitle: 'Debt Management Strategies | Shriram Credit', imageId: 'MED-004', authorId: 'AUT-003', age: 100,
        body: body('Effectively managing debt is the cornerstone of financial stability and a key to achieving your dreams.', [['List every loan you have', 'Note the outstanding amount, interest rate and due date for each loan so you can see the full picture.'], ['Prioritise high-cost debt', 'Clear the most expensive borrowing first, and consider lower-cost secured options such as a loan against securities.']]) }),
      art(4, { title: 'Common Mistakes to Avoid When Borrowing Against Mutual Funds', slug: 'common-mistakes-to-avoid-when-borrowing-against-mutual-funds', category: 'CAT-02', summary: 'Unexpected expenses can throw anyone off track. Here are the mistakes to avoid when you borrow against your mutual funds.', imageId: 'MED-005', imageAlt: 'Mutual fund statement beside a calculator', authorId: 'AUT-002', age: 90,
        body: body('We all know how unexpected expenses can throw us off track. A Loan Against Mutual Fund can help, if you avoid a few common mistakes.', [['Borrowing the full limit', 'Your limit is a ceiling, not a target. Draw only what you need, because interest applies to the amount you use.'], ['Ignoring LTV differences', 'Equity funds typically qualify for up to {{ltv_equity}}% of their value and debt funds up to {{ltv_debt}}%, so your mix affects what you can borrow.']]) }),
      art(5, { title: 'Documents You Need to Unlock Funds with a Loan Against Securities', slug: 'documents-you-need-to-unlock-funds-with-a-loan-against-securities', summary: 'A simple checklist of the documents and details you need for a smooth digital loan against securities.', authorId: 'AUT-001', imageId: 'MED-002', age: 80,
        body: body('Rohan, a budding entrepreneur, needed funds quickly to grow his startup. Here is what he needed to get started.', [['The basics', 'Keep your PAN, Aadhaar-linked mobile number and bank account details ready for a smooth digital KYC.'], ['Your securities', 'Have the details of the mutual fund folios or demat holdings you plan to pledge.']]) }),
      art(6, { title: 'How Loan Against Securities Helps You Avoid Market Timing Risks', slug: 'how-loan-against-securities-helps-you-avoid-market-timing-risks', summary: 'Investing in the stock market comes with its own set of challenges, and one of the biggest concerns for investors is market timing.', imageId: 'MED-007', authorId: 'AUT-002', age: 70,
        body: body('Investing in the stock market comes with its own set of challenges, and one of the biggest concerns for investors is market timing.', [['Why timing is hard', 'Selling during a market dip can lock in losses and interrupt compounding.'], ['Borrow instead of selling', 'Pledging lets you meet short-term needs while your investments stay invested through the cycle.']]) }),
      art(7, { title: 'Why a Loan Against Mutual Fund Is a Smart Alternative to Redemption', slug: 'why-a-loan-against-mutual-funds-is-a-smart-alternative', category: 'CAT-02', summary: 'Have you ever found yourself in a financial pinch, wondering whether to redeem your mutual funds for cash?', authorId: 'AUT-001', imageId: 'MED-005', imageAlt: 'Mutual fund units growing like a plant', age: 60,
        body: body('Have you ever found yourself in a financial pinch, wondering whether to redeem your mutual funds for cash?', [['Redeeming has hidden costs', 'Exit loads, capital gains tax and lost future growth can make selling more expensive than it looks.'], ['Pledging keeps you invested', 'A loan against mutual funds gives you access to funds from {{min_loan}} up to {{max_limit}} while your units continue to grow.']]) }),
      art(8, { title: 'Why the Key Fact Statement Is Your Best Friend When Taking a Loan', slug: 'why-the-key-fact-statement-is-your-best-friend-when-taking-a-loan', category: 'CAT-05', summary: 'The Key Fact Statement shows the true cost of a loan in one standard format. Here is why you should read it every time.', imageId: 'MED-008', authorId: 'AUT-001', age: 50,
        body: body('Abhishek clicked Apply and his personal loan was approved. Five months later his EMIs had gone up. The Key Fact Statement would have warned him.', [['What a Key Fact Statement shows', 'The KFS sets out the interest rate, fees, total cost of the loan and the repayment schedule in one standard format.'], ['Read it before you sign', 'Comparing KFS documents helps you understand the true cost of borrowing and avoid surprises later.']]) }),
      art(9, { title: 'Equity vs Debt Funds: How LTV Changes What You Can Borrow', slug: 'equity-vs-debt-funds-how-ltv-changes-what-you-can-borrow', category: 'CAT-02', summary: 'Why the same portfolio value can unlock very different loan limits depending on whether you hold equity or debt funds.', imageId: 'MED-005', imageAlt: 'Two stacks of coins of different heights', authorId: 'AUT-002', status: 'review', owner: 'USR-01', submittedBy: 'USR-01', age: 4, upd: 1, desc: 'Equity funds qualify for up to 45% LTV and debt funds up to 75%. See how your fund mix changes your Loan Against Mutual Fund limit.',
        body: body('Two investors each hold ₹10 lakh in mutual funds. One can borrow ₹4.5 lakh, the other ₹7.5 lakh. The difference is loan-to-value (LTV).', [['What LTV means', 'LTV is the share of your portfolio value you can borrow. Equity funds qualify for up to {{ltv_equity}}% and debt funds for up to {{ltv_debt}}%.'], ['Mixing fund types', 'If you hold both, each part counts at its own LTV, so a balanced portfolio sits between the two limits.']]),
        comments: [{ id: 'CMT-1', by: 'USR-01', at: ago(1), kind: 'comment', text: 'Ready for review. Figures checked against the current calculator settings.' }] }),
      art(10, { title: 'Pledge or Redeem? A Simple Way to Compare', slug: 'pledge-or-redeem-a-simple-way-to-compare', category: 'CAT-02', summary: 'A worked example comparing pledging your mutual funds with selling them.', imageId: null, authorId: 'AUT-004', status: 'changes', owner: 'USR-06', submittedBy: 'USR-06', age: 6, upd: 2, seoTitle: 'Pledge or Redeem Mutual Funds? Compare the Real Cost | Shriram Credit',
        body: body('When you need ₹4.5 lakh and hold ₹10 lakh in equity funds, should you pledge or sell?', [['The worked example', 'If your funds grow at 12% a year, pledging keeps all ₹10 lakh invested while you pay interest at {{rate_from}}% on the amount you use.'], ['What you retain', 'Compare only the growth on the units you would have sold against the interest you pay.']]),
        comments: [{ id: 'CMT-2', by: 'USR-06', at: ago(3), kind: 'comment', text: 'Submitted for review.' }, { id: 'CMT-3', by: 'USR-03', at: ago(2), kind: 'change', text: 'The savings figure must compare only the growth on the units you would sell, not the whole portfolio, otherwise the benefit is overstated. Also, the author profile (Meera Pillai) is not approved yet, so please pick an approved author or get the profile approved first.' }] }),
      art(11, { title: '5 Questions to Ask Before You Pledge Shares', slug: '5-questions-to-ask-before-you-pledge-shares', category: 'CAT-03', summary: 'Five practical questions to ask before you pledge your demat shares for a loan.', imageId: null, authorId: 'AUT-003', status: 'draft', owner: 'USR-01', age: 2, upd: 0, desc: '', canonical: 'https://uat1.shriramcredit.in/blogs/5-questions-to-ask-before-you-pledge-shares',
        body: `<p>Loan Against Shares is coming soon. Before you pledge, ask these five questions.</p><h2>1. Which of my shares are approved?</h2><p>Only approved shares can be pledged, usually at up to {{ltv_shares}}% of their value.</p><h4>2. What happens if prices fall?</h4><p>Read our guide on <a href="https://uatlamf.shriramcredit.in/">margin calls</a> and check the <a href="/loan-against-share-calculator">calculator</a>.</p><img data-media="MED-007">` }),
      art(12, { title: 'Year-End Planning with a Loan Against Securities', slug: 'year-end-planning-with-a-loan-against-securities', category: 'CAT-04', summary: 'How a loan against securities can bridge year-end expenses without disturbing your long-term portfolio.', imageId: 'MED-002', authorId: 'AUT-001', status: 'scheduled', owner: 'USR-01', submittedBy: 'USR-01', age: 8, upd: 3,
        body: body('Year-end brings bonuses, bills and big plans. Here is how to handle the bills without selling your investments.', [['Bridge, don’t break', 'A short-term loan against your securities can cover expenses while your portfolio stays invested.'], ['Repay when cash arrives', 'Pay interest only on what you use and repay the principal when your bonus or maturity proceeds arrive.']]),
        schedule: { action: 'publish', at: U.daysFromNow(6, 0) } }),
      art(13, { title: 'Understanding Margin Calls on Pledged Securities', slug: 'understanding-margin-calls-on-pledged-securities', category: 'CAT-01', summary: 'What a margin call is, why it happens, and how to respond calmly if the value of your pledged securities falls.', imageId: 'MED-007', authorId: 'AUT-002', status: 'failed', owner: 'USR-01', submittedBy: 'USR-01', age: 5, upd: 1,
        body: body('If the value of your pledged securities falls, your loan-to-value ratio rises. A margin call asks you to restore it.', [['Why margin calls happen', 'Markets move. When your pledged value falls below the required level, the lender asks you to add securities or repay part of the loan.'], ['How to respond', 'You can pledge more units, repay part of the outstanding amount, or let the lender sell part of the pledged securities.']]),
        lastError: 'The website did not confirm the update within 30 seconds (HTTP 504 from the publish endpoint). The previous live version is still showing. Nothing was half-published.' }),
      art(14, { title: 'How Interest-Only Repayment Works', slug: 'how-interest-only-repayment-works', category: 'CAT-01', summary: 'With a loan against securities you pay monthly interest only on what you use, and repay the principal when it suits you.', imageId: 'MED-008', authorId: 'AUT-003', status: 'approved', owner: 'USR-06', submittedBy: 'USR-06', age: 3, upd: 1,
        body: body('Unlike an EMI loan, a loan against securities usually lets you pay interest only, every month, on the amount you have used.', [['A simple example', 'Borrow ₹4.5 lakh at {{rate_from}}% p.a. and your monthly interest is about ₹3,563. Repay principal whenever you like.'], ['Why it helps', 'Interest-only repayment keeps your monthly outgo low while your investments keep compounding.']]) }),
    ];

    const pg = (n, o) => ({
      id: 'PG-' + U.pad(n), type: 'page', template: o.template, blocks: o.blocks, body: '',
      category: o.category, summary: o.summary || '', authorId: null, imageId: null, imageAlt: null, imageDecorative: false, related: [],
      seo: { title: o.seoTitle, description: o.desc, h1: '', canonical: '', index: o.index ?? true, follow: true, schema: o.schema || 'WebPage' },
      title: o.title, slug: o.slug, status: o.status || 'published', owner: o.owner || 'USR-07',
      createdAt: ago(o.age || 150), updatedAt: ago((o.age || 150) - 5), disclaimers: [],
      comments: o.comments || [], publishLog: [], schedule: null, lastError: null, submittedBy: o.submittedBy || null, batchRef: null, externalKey: null,
    });
    const B = (type, data = {}) => ({ id: 'BLK-' + U.rand(6), type, data });
    const crumbs = B('breadcrumbs');
    const disc = (v = 'standard') => B('disclaimer', { variant: v });
    const faqs = [
      { q: 'Can I complete the application online?', a: 'Yes. You can complete the application online since it is a 100% digital journey.' },
      { q: 'What documents are required to apply?', a: 'Your PAN, an Aadhaar-linked mobile number, bank account details and the securities you want to pledge.' },
      { q: 'Is my personal and financial information secure?', a: 'Yes. Your information is encrypted and handled in line with our Privacy Policy.' },
    ];
    const pages = [
      pg(1, { title: 'Home', slug: '', template: 'landing', category: 'CAT-06', seoTitle: 'Get Loan Against Securities - Mutual Funds & Shares | Shriram Credit', desc: 'Get a Loan Against Securities from Shriram Credit. Pledge mutual funds or shares at a {{rate_from}}%* p.a. competitive interest rate and apply online.', schema: 'FinancialService', blocks: [
        B('hero', { heading: 'Get a Loan Against Your Mutual Funds, Without Selling Them', subheading: 'Withdraw only what you need. Interest applies to the amount you use, not the limit you hold.', ctaLabel: 'Check Eligibility', ctaUrl: '/loan-against-mutual-fund', imageId: 'MED-001', showForm: true }),
        B('stats', { items: [{ value: 'From {{rate_from}}%*', label: 'Interest p.a.' }, { value: 'Up to {{max_limit}}', label: 'Borrow limit' }, { value: 'Zero', label: 'Foreclosure charges' }] }),
        B('cards', { heading: 'Our Offerings', intro: '', items: [{ title: 'Loan Against Mutual Fund (LAMF)', text: 'Unlock funds against your mutual fund units without having to sell your investments.', linkLabel: 'Explore', url: '/loan-against-mutual-fund' }, { title: 'Loan Against Shares (LAS) · Coming Soon', text: 'Access funds by pledging listed shares while continuing to hold your investments.', linkLabel: 'Get in Touch', url: '/contact-us' }] }),
        B('compare', { heading: 'Redeem vs Pledge: What Selling Your Securities Really Costs You', leftTitle: 'If You Pledge', leftPoints: 'You keep ownership of pledged securities.\nYou can access funds against your pledged securities.\nYour investments keep growing while they are pledged.', rightTitle: 'If You Sell', rightPoints: 'Your investment is no longer yours to hold.\nYou give up the future growth on the units sold.\nYou may have to pay tax on the gains.' }),
        B('steps', { heading: 'How to Apply for Loan Against Securities?', items: [{ title: 'Check Eligibility', text: 'Check whether your securities are eligible and see the credit limit available.' }, { title: 'Select Your Securities', text: 'Choose the mutual fund units or listed shares you would like to pledge.' }, { title: 'Complete Verification', text: 'Complete KYC, verification and the digital mandate online.' }, { title: 'Access Your Funds', text: 'Once the pledge is approved, use your loan facility as per its terms.' }] }),
        B('embed', { component: 'Blog list (latest 3)' }),
        B('faq', { heading: 'Got Questions?', items: faqs }),
        disc(),
      ] }),
      pg(2, { title: 'About Us', slug: 'about-us', template: 'company', category: 'CAT-08', seoTitle: 'Discover Shriram Credit Company Limited - Our Story and Values', desc: 'Shriram Credit Company Limited (SCCL) is an RBI-registered NBFC offering Loan Against Securities. Learn more about our story and values.', blocks: [crumbs, B('hero', { heading: 'Making Credit Simpler with Trust, Expertise and Convenience', subheading: 'Part of the Shriram Group.' }), B('text', { heading: 'Our story', body: '<p>Shriram Credit Company Limited is a Non-Banking Financial Company registered with the Reserve Bank of India and part of the Shriram Group.</p>' }), disc()] }),
      pg(3, { title: 'Loan Against Securities', slug: 'loan-against-securities', template: 'product', category: 'CAT-06', seoTitle: 'Loan Against Securities at a Competitive Interest Rate | Shriram Credit', desc: 'Choose Shriram Credit’s Loan Against Securities, from {{rate_from}}%* p.a., to unlock funds from mutual funds or shares without selling. Apply now.', schema: 'FinancialProduct', blocks: [crumbs, B('hero', { heading: 'Loan Against Securities: Get Funds Without Selling Your Investments', subheading: 'Pledge mutual funds or shares and keep your portfolio invested.', showForm: true }), B('stats', { items: [{ value: '{{rate_from}}%*', label: 'Interest from' }, { value: '{{max_limit}}', label: 'Maximum limit' }] }), B('faq', { heading: 'Frequently asked questions', items: faqs.slice(0, 2) }), disc()] }),
      pg(4, { title: 'Loan Against Mutual Fund', slug: 'loan-against-mutual-fund', template: 'product', category: 'CAT-06', seoTitle: 'Apply for Loan Against Mutual Fund at {{rate_from}}%* p.a. | Shriram Credit', desc: 'Pledge your MF units and get a Loan Against Mutual Fund from Shriram Credit at a competitive interest rate, without redeeming. Apply now.', schema: 'FinancialProduct', blocks: [crumbs, B('hero', { heading: 'Loan Against Mutual Fund, Your Future Still in View', subheading: 'Borrow against your mutual funds for what you need today, while every unit stays invested for tomorrow.', imageId: 'MED-005', showForm: true }), B('stats', { items: [{ value: 'Up to {{ltv_debt}}%', label: 'LTV on debt funds' }, { value: 'Up to {{ltv_equity}}%', label: 'LTV on equity funds' }, { value: '{{min_loan}}', label: 'Minimum loan' }] }), B('embed', { component: 'LAMF calculator' }), B('faq', { heading: 'LAMF FAQs', items: faqs }), disc()] }),
      pg(5, { title: 'Loan Against Shares', slug: 'loan-against-shares', template: 'product', category: 'CAT-06', status: 'review', owner: 'USR-02', submittedBy: 'USR-02', seoTitle: 'Loan Against Shares (Coming Soon) | Shriram Credit', desc: 'Loan Against Shares from Shriram Credit is coming soon. Register your interest to hear when you can pledge your demat shares.', schema: 'FinancialProduct',
        blocks: [crumbs, B('hero', { heading: 'Loan Against Shares: Don’t Sell, Pledge Them Instead!', subheading: 'Loan Against Shares is coming soon.', showForm: false }), B('stats', { items: [{ value: 'Up to {{ltv_shares}}%', label: 'LTV on approved shares' }, { value: '18–70 years', label: 'Age' }] }), B('cta', { heading: 'Be the first to know', text: 'Leave your details and we will tell you when Loan Against Shares launches.', buttonLabel: 'Get in Touch', buttonUrl: '/contact-us' }), disc()],
        comments: [{ id: 'CMT-4', by: 'USR-02', at: ago(0, 5), kind: 'comment', text: 'The live SEO title and meta description said “Borrow… at 9.5%* p.a.” and “Apply for instant funds”, but the product is Coming Soon. Updated both to match the page.' }] }),
      pg(6, { title: 'Loan Against Mutual Fund Calculator', slug: 'loan-against-mutual-fund-calculator', template: 'calculator', category: 'CAT-07', seoTitle: 'Loan Against Mutual Fund Calculator to Estimate Your Loan', desc: 'Use Shriram Credit’s Loan Against Mutual Fund Calculator to estimate your eligible loan at rates from {{rate_from}}%* p.a. Calculate your funds now.', blocks: [crumbs, B('hero', { heading: 'Loan Against Mutual Fund Calculator', subheading: 'See in seconds how much you could borrow against your mutual funds.' }), B('embed', { component: 'LAMF calculator' }), disc('calculator')] }),
      pg(7, { title: 'Loan Against Shares Calculator', slug: 'loan-against-shares-calculator', template: 'calculator', category: 'CAT-07', seoTitle: 'Check Eligibility with Loan Against Shares Calculator | Shriram Credit', desc: 'Try Shriram Credit’s Loan Against Shares Calculator to estimate your loan amount at a competitive interest rate. Calculate it now.', blocks: [crumbs, B('hero', { heading: 'Loan Against Shares Calculator', subheading: 'Estimate your loan against approved shares.' }), B('embed', { component: 'LAS calculator' }), disc('calculator')] }),
      pg(8, { title: 'Contact Us', slug: 'contact-us', template: 'company', category: 'CAT-08', seoTitle: 'Contact Shriram Credit - Reach Our Team for Your Loan Queries', desc: 'Need help with a Loan Against Securities? Contact the Shriram Credit support team by phone or email. Get in touch with us today.', blocks: [crumbs, B('hero', { heading: 'Contact Us', subheading: 'Call {{toll_free}} or email lassupport@shriramcredit.in' }), disc()] }),
      pg(9, { title: 'FAQs', slug: 'faqs', template: 'company', category: 'CAT-08', seoTitle: 'Find Answers to Loan Against Securities FAQs | Shriram Credit', desc: 'Find answers in Shriram Credit’s Loan Against Securities FAQs on eligibility, the {{rate_from}}%* p.a. rate, repayment and process. Read now.', schema: 'FAQPage', blocks: [crumbs, B('hero', { heading: 'Frequently Asked Questions' }), B('faq', { heading: 'General', items: faqs }), disc()] }),
      pg(10, { title: 'Grievance Redressal', slug: 'grievance-redressal', template: 'legal', category: 'CAT-09', seoTitle: 'Raise a Complaint - Shriram Credit Grievance Redressal Process', desc: 'Shriram Credit Grievance Redressal explains how to raise, escalate and track a complaint with our team. Submit your grievance here today.', blocks: [crumbs, B('hero', { heading: 'Grievance Redressal' }), B('text', { heading: 'How to raise a complaint', body: '<p>Email grievanceredressal@shriramcredit.in or call {{toll_free}}. You can also use the RBI Sachet portal.</p>' }), B('links', { heading: 'Documents', items: [{ label: 'Grievance Redressal Policy (PDF)', url: '/documents/grievance-redressal-policy.pdf' }, { label: 'RBI Sachet portal', url: 'https://sachet.rbi.org.in' }] }), disc()] }),
      pg(11, { title: 'Investors', slug: 'investors', template: 'company', category: 'CAT-08', seoTitle: 'View Shriram Credit Investors Information, Results and Disclosures', desc: 'Visit the Shriram Credit Investors page to view financial results, regulatory disclosures and company updates. Get the latest details now.', blocks: [crumbs, B('hero', { heading: 'Investors' }), B('embed', { component: 'Investor documents list' }), disc()] }),
      pg(12, { title: 'Our Partners', slug: 'our-partners', template: 'company', category: 'CAT-08', seoTitle: 'Our Partners: LSPs and DLAs | Shriram Credit', desc: 'Lending Service Providers and Digital Lending Apps engaged by Shriram Credit Company Limited, with contact, grievance and privacy details.', blocks: [crumbs, B('hero', { heading: 'Our Partners' }), B('table', { heading: 'Lending Service Providers', csv: 'Partner | Type | Website\nDhanlap | DLA | https://dhanlap.com\nLiquify India | DLA | https://liquify.in' }), disc()] }),
      pg(13, { title: 'Privacy Policy', slug: 'privacy-policy', template: 'legal', category: 'CAT-09', seoTitle: 'Read the Shriram Credit Privacy Policy - How We Protect Your Data', desc: 'Understand how Shriram Credit collects, uses and safeguards your personal data in our Privacy Policy. Read the full policy before you apply.', blocks: [crumbs, B('hero', { heading: 'Privacy Policy' }), B('text', { heading: '', body: '<p>This policy explains how Shriram Credit Company Limited collects, uses and protects your personal data, in line with the Digital Personal Data Protection Act, 2023.</p>' }), disc()] }),
      pg(14, { title: 'Terms and Conditions', slug: 'terms-and-conditions', template: 'legal', category: 'CAT-09', seoTitle: 'Review the Shriram Credit Terms and Conditions Before You Apply', desc: 'Review the Shriram Credit Terms and Conditions for website use, loan services and borrower obligations, and read them before you apply.', blocks: [crumbs, B('hero', { heading: 'Terms and Conditions' }), B('text', { heading: '', body: '<p>Please read these terms carefully before using this website or applying for a loan.</p>' }), disc()] }),
      pg(15, { title: 'Festive Offer: Loan Against Mutual Fund', slug: 'offers/festive-lamf', template: 'landing', category: 'CAT-10', status: 'draft', owner: 'USR-01', age: 1, seoTitle: '', desc: '', index: false, blocks: [B('hero', { heading: 'This festive season, borrow without selling', subheading: 'Rates from {{rate_from}}%* p.a. on your mutual funds.', ctaLabel: 'Check eligibility', ctaUrl: '/loan-against-mutual-fund', showForm: true }), B('stats', { items: [{ value: '{{rate_from}}%*', label: 'Interest from' }, { value: '{{max_limit}}', label: 'Up to' }] }), disc()] }),
    ];

    const content = [...pages, ...articles];
    const pubBy = ['USR-05', 'USR-07'];
    content.forEach((it, i) => {
      it.v = 1;
      const snap = contentSnap(it);
      it.versions = [{ v: 1, at: it.updatedAt, by: it.owner, note: it.status === 'draft' ? 'Draft created' : 'Imported from current website', snapshot: snap }];
      it.approval = null;
      it.live = null;
      if (['published', 'approved', 'scheduled', 'failed'].includes(it.status)) it.approval = { by: 'USR-04', at: it.updatedAt, v: 1 };
      if (it.status === 'published') {
        it.live = { v: 1, at: it.updatedAt, by: pubBy[i % 2], url: null };
        it.publishLog = [{ at: it.updatedAt, by: pubBy[i % 2], v: 1, result: 'success', jobRef: 'PUB-2026-' + U.pad(100 + i), message: 'Live and confirmed by the website' }];
      }
    });
    /* LAS page: live version had the old SEO text; the working copy (v2) is in review */
    const las = content.find((c) => c.id === 'PG-0005');
    const lasLive = U.clone(las.versions[0].snapshot);
    lasLive.seo.title = 'Borrow with Loan Against Shares at {{rate_from}}%* p.a. | Shriram Credit';
    lasLive.seo.description = 'Apply for a Loan Against Shares with Shriram Credit, from {{rate_from}}%* p.a. Pledge demat shares for instant funds while retaining ownership.';
    las.versions = [{ v: 1, at: ago(140), by: 'USR-07', note: 'Imported from current website', snapshot: lasLive }, { v: 2, at: ago(0, 5), by: 'USR-02', note: 'SEO title and description aligned with Coming Soon status', snapshot: contentSnap(las) }];
    las.v = 2;
    las.live = { v: 1, at: ago(140), by: 'USR-07', url: null };
    las.approval = null;
    las.publishLog = [{ at: ago(140), by: 'USR-07', v: 1, result: 'success', jobRef: 'PUB-2026-0042', message: 'Live and confirmed by the website' }];
    const failed = content.find((c) => c.id === 'ART-0013');
    failed.publishLog = [{ at: ago(1), by: 'USR-05', v: 1, result: 'failed', jobRef: 'PUB-2026-0213', message: failed.lastError }];

    const redirects = [
      { id: 'RED-001', from: '/loan-against-securities.html', to: '/loan-against-securities', type: 301, by: 'USR-02', at: ago(45), note: 'Old site address' },
      { id: 'RED-002', from: '/blog', to: '/blogs', type: 301, by: 'USR-02', at: ago(44), note: 'Old blog listing' },
      { id: 'RED-003', from: '/las', to: '/loan-against-shares', type: 302, by: 'USR-02', at: ago(20), note: 'Campaign short link (temporary until launch)' },
      { id: 'RED-004', from: '/blogs/loan-against-securities-guide', to: '/blogs/how-a-loan-against-securities-can-help', type: 301, by: 'USR-02', at: ago(15), note: 'Article renamed' },
    ];
    const variables = [
      { key: 'rate_from', name: 'Starting interest rate (% p.a.)', type: 'number', value: '9.5', pending: null, scope: 'all' },
      { key: 'max_limit', name: 'Maximum loan limit', type: 'text', value: '₹2 Cr', pending: null, scope: 'all' },
      { key: 'min_loan', name: 'Minimum loan amount', type: 'text', value: '₹10,000', pending: null, scope: 'all' },
      { key: 'ltv_equity', name: 'LTV on equity mutual funds (%)', type: 'number', value: '45', pending: null, scope: 'all' },
      { key: 'ltv_debt', name: 'LTV on debt mutual funds (%)', type: 'number', value: '75', pending: { value: '80', by: 'USR-02', at: ago(0, 3), note: 'Proposed by Product; awaiting approval' }, scope: 'all' },
      { key: 'ltv_shares', name: 'LTV on approved shares (%)', type: 'number', value: '50', pending: null, scope: 'all' },
      { key: 'toll_free', name: 'Customer care toll-free number', type: 'text', value: '1800 410 5988', pending: null, scope: 'all' },
      { key: 'rate_effective_date', name: 'Interest rate effective from', type: 'date', value: '2026-04-01', pending: null, scope: 'all' },
    ].map((v) => ({ ...v, updatedBy: 'USR-02', updatedAt: ago(30) }));

    const L = (d, h, by, action, kind, id, title, details = '') => ({ id: 'LOG-' + U.rand(8), at: ago(d, h), by, action, kind, targetId: id, targetTitle: title, details, env: 'uat' });
    const activity = [
      L(0, 3, 'USR-02', 'Proposed variable change', 'variable', 'ltv_debt', 'LTV on debt mutual funds (%)', '75 → 80 (awaiting approval)'),
      L(0, 5, 'USR-02', 'Submitted for review', 'page', 'PG-0005', 'Loan Against Shares', 'v2'),
      L(1, 0, 'USR-01', 'Submitted for review', 'article', 'ART-0009', 'Equity vs Debt Funds: How LTV Changes What You Can Borrow', 'v1'),
      L(1, 2, 'system', 'Publication failed', 'article', 'ART-0013', 'Understanding Margin Calls on Pledged Securities', 'PUB-2026-0213 · HTTP 504'),
      L(1, 3, 'USR-04', 'Approved', 'article', 'ART-0014', 'How Interest-Only Repayment Works', 'v1'),
      L(2, 0, 'USR-03', 'Requested changes', 'article', 'ART-0010', 'Pledge or Redeem? A Simple Way to Compare', ''),
      L(3, 0, 'USR-05', 'Scheduled publish', 'article', 'ART-0012', 'Year-End Planning with a Loan Against Securities', ''),
      L(5, 0, 'USR-07', 'Changed roles', 'user', 'USR-06', 'Neha Joshi', 'writer → writer, reviewer'),
      L(15, 0, 'USR-02', 'Created redirect', 'redirect', 'RED-004', '/blogs/loan-against-securities-guide', '301 → /blogs/how-a-loan-against-securities-can-help'),
      L(30, 0, 'USR-07', 'Imported content from current website', 'system', '', '23 pages and articles', 'Migration batch'),
    ].map((e) => Object.freeze(e));

    const jobs = [
      { id: 'PUB-2026-0213', kind: 'publish', targetId: 'ART-0013', status: 'failed', at: ago(1), by: 'USR-05', error: failed.lastError },
    ];
    const uploads = [
      { id: 'BUL-2026-0007', file: 'november-blog-refresh.csv', kind: 'updates', at: ago(25), by: 'USR-02', total: 12, valid: 10, invalid: 2, warnings: 3, items: [], status: 'completed', results: { approved: 10, published: 10, failed: 0, skipped: 0 }, report: [] },
    ];
    const notifications = [
      { id: 'NTF-1', at: ago(1, 2), text: 'Publishing failed: “Understanding Margin Calls on Pledged Securities”', link: '#/edit/article/ART-0013', kind: 'err', roles: ['publisher', 'admin'], users: ['USR-01'], readBy: [] },
      { id: 'NTF-2', at: ago(1), text: 'New article waiting for review: “Equity vs Debt Funds…”', link: '#/edit/article/ART-0009', kind: 'info', roles: ['reviewer', 'approver'], users: [], readBy: [] },
      { id: 'NTF-3', at: ago(0, 3), text: 'Variable change waiting for approval: ltv_debt 75 → 80', link: '#/seo/variables', kind: 'warn', roles: ['approver', 'admin'], users: [], readBy: [] },
      { id: 'NTF-4', at: ago(2), text: 'Changes requested on “Pledge or Redeem? A Simple Way to Compare”', link: '#/edit/article/ART-0010', kind: 'warn', roles: [], users: ['USR-06'], readBy: [] },
    ];

    const st = {
      schema: 1,
      env: 'uat',
      currentUserId: null,
      mfaVerified: false,
      theme: 'light',
      counters: { article: 14, page: 15, author: 4, media: 10, redirect: 4, job: 213, bulk: 7, log: 0, comment: 4, category: 10 },
      settings: {
        prodBase: SEO_BASE,
        uatBase: 'https://uat1.shriramcredit.in',
        timezone: 'Asia/Kolkata',
        allowSelfApproval: false,
        allowSignup: true,
        materialFields: ['title', 'slug', 'summary', 'body', 'blocks', 'authorId', 'imageId', 'category', 'seo.canonical', 'seo.index'],
        seoTitleMin: 30, seoTitleMax: 60, metaMin: 70, metaMax: 160,
        uploadTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'],
        maxImageMB: 5, maxDocMB: 10,
        bulkBatchSize: 5,
        simulateFailure: false,
        previewHours: 24,
        retentionYears: 8,
        rpo: 'To be agreed with IT', rto: 'To be agreed with IT', lastBackupAt: null,
        disclaimers: [
          { id: 'standard', name: 'Standard lending disclaimer', text: 'Shriram Credit Company Limited is a Non-Banking Financial Company registered with the Reserve Bank of India. *Interest rates and loan limits are subject to credit assessment and approval at the sole discretion of SCCL. Terms and conditions apply.', mandatoryFor: ['article', 'product', 'landing', 'company', 'legal'] },
          { id: 'calculator', name: 'Calculator estimate disclaimer', text: 'Figures shown are estimates for illustration only and are not an offer of credit. Your final limit, rate and charges follow Shriram Credit’s assessment when you apply.', mandatoryFor: ['calculator'] },
          { id: 'market', name: 'Market risk disclaimer', text: 'Investments in securities are subject to market risks. The value of pledged securities can go down as well as up.', mandatoryFor: [] },
        ],
        knownPaths: ['/blogs', '/sitemap', '/documents/grievance-redressal-policy.pdf'],
      },
      users, categories, media, authors, content, redirects, variables, activity, jobs, uploads, notifications,
      exceptions: [],
    };
    /* The eight live articles take the website's own words, art and order (core/website.js) */
    if (C.website) C.website.importBlog(st, { fresh: true });
    return st;
  }

  /* Snapshot = the fields that make up a version (CMS-040) */
  function contentSnap(it) {
    return U.clone({
      title: it.title, slug: it.slug, category: it.category, summary: it.summary, body: it.body, blocks: it.blocks, template: it.template,
      authorId: it.authorId, imageId: it.imageId, imageAlt: it.imageAlt, imageDecorative: it.imageDecorative, related: it.related, seo: it.seo, disclaimers: it.disclaimers,
      listing: it.listing,
    });
  }
  function authorSnap(a) {
    return U.clone({ fullName: a.fullName, title: a.title, bio: a.bio, credentials: a.credentials, links: a.links });
  }
  S.contentSnap = contentSnap;
  S.authorSnap = authorSnap;

  /* ------------------------------------------------------------------ */
  /* Load / save                                                          */
  /* ------------------------------------------------------------------ */
  S.load = async () => {
    try {
      const raw = localStorage.getItem(KEY);
      S.state = raw ? JSON.parse(raw) : seed();
      if (!S.state || S.state.schema !== 1) S.state = seed();
    } catch (e) { S.state = seed(); }
    (S.state.users || []).forEach(addContact);
    // older saved data: give published demo authors their publishing record
    (S.state.authors || []).forEach((a, i) => { if (a.live && !(a.publishLog || []).length) a.publishLog = [authorPublishRecord(a.live, i)]; });
    if (S.state.settings && S.state.settings.allowSignup === undefined) S.state.settings.allowSignup = true;
    (S.state.media || []).forEach((m) => { if (MEDIA_FILES[m.id] && /^data:image\/svg/.test(m.src || '')) m.src = ph(m.id); });
    // older saved data: take over the website's blog word for word, once (core/website.js)
    if (!S.state.websiteImport && C.website) {
      const n = C.website.importBlog(S.state);
      if (n) S.log('Imported the website’s blog', { kind: 'article', id: '', title: `${n} live articles` }, `Word for word from ${S.state.websiteImport.exportId}; each is a new live version`, 'system');
    }
    S.state.activity.forEach((e) => Object.freeze(e));
    await IDB.open();
    const blobs = await IDB.all();
    Object.entries(blobs).forEach(([id, blob]) => { S.blobUrls[id] = URL.createObjectURL(blob); });
    S.save();
  };
  S.save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(S.state)); }
    catch (e) { if (C.ui) C.ui.toast('Browser storage is full. Export a backup in Settings, then remove old media.', 'err'); }
    S.listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  };
  S.onChange = (fn) => S.listeners.push(fn);
  S.reset = async () => {
    localStorage.removeItem(KEY);
    await IDB.clear();
    Object.values(S.blobUrls).forEach((u) => URL.revokeObjectURL(u));
    S.blobUrls = {};
    S.state = seed();
    S.save();
  };
  S.replace = (data) => {
    if (!data || data.schema !== 1 || !Array.isArray(data.content)) throw new Error('This is not a Shriram Credit CMS backup file.');
    S.state = data;
    S.state.activity.forEach((e) => Object.freeze(e));
    S.save();
  };

  /* ------------------------------------------------------------------ */
  /* Lookups                                                              */
  /* ------------------------------------------------------------------ */
  S.me = () => S.state.users.find((u) => u.id === S.state.currentUserId) || null;
  S.user = (id) => (id === 'system' ? { id: 'system', name: 'System', roles: [] } : id === 'scheduler' ? { id: 'scheduler', name: 'Scheduler', roles: [] } : S.state.users.find((u) => u.id === id) || { id, name: 'Unknown user', roles: [] });
  S.userName = (id) => S.user(id).name;
  S.content = (type) => S.state.content.filter((c) => !type || c.type === type);
  S.get = (id) => S.state.content.find((c) => c.id === id) || null;
  S.author = (id) => S.state.authors.find((a) => a.id === id) || null;
  S.media = (id) => S.state.media.find((m) => m.id === id) || null;
  S.category = (id) => S.state.categories.find((c) => c.id === id) || null;
  S.categoryName = (id) => (S.category(id) || {}).name || '—';
  S.variable = (key) => S.state.variables.find((v) => v.key === key) || null;
  S.mediaUrl = (id) => {
    const m = S.media(id);
    if (!m) return null;
    return m.src || S.blobUrls[id] || null;
  };
  S.next = (name, prefix, width = 4) => {
    S.state.counters[name] = (S.state.counters[name] || 0) + 1;
    return prefix + U.pad(S.state.counters[name], width);
  };

  /* ------------------------------------------------------------------ */
  /* Protected activity log (CMS-041): append-only, entries frozen        */
  /* ------------------------------------------------------------------ */
  S.log = (action, target = {}, details = '', by) => {
    const me = S.me();
    const entry = Object.freeze({
      id: 'LOG-' + U.rand(8), at: U.now(), by: by || (me ? me.id : 'system'), action,
      kind: target.kind || '', targetId: target.id || '', targetTitle: target.title || '', details: String(details || ''), env: S.state.env,
    });
    S.state.activity.unshift(entry);
    if (S.state.activity.length > 3000) S.state.activity.length = 3000;
    return entry;
  };

  S.notify = ({ text, link = '', kind = 'info', roles = [], users = [] }) => {
    S.state.notifications.unshift({ id: 'NTF-' + U.rand(6), at: U.now(), text, link, kind, roles, users, readBy: [] });
    if (S.state.notifications.length > 200) S.state.notifications.length = 200;
  };
  S.myNotifications = () => {
    const me = S.me();
    if (!me) return [];
    return S.state.notifications.filter((n) => n.users.includes(me.id) || n.roles.some((r) => me.roles.includes(r)) || (me.roles.includes('admin') && n.roles.length));
  };
})(window.CMS);
