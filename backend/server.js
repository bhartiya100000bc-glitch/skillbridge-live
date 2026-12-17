import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

// In-memory application log
const applications = [];

// Excluded / restricted countries (filtered out across all live job feeds)
const EXCLUDED_COUNTRIES_REGEX = /\b(russia|russian|moscow|saint petersburg|iran|iranian|tehran|north korea|dprk|pyongyang|syria|syrian|damascus|belarus|belarusian|minsk|cuba|cuban|havana|crimea|donetsk|luhansk)\b/i;

function isAllowedLocation(job) {
  const hay = `${job.location || ''} ${job.title || ''} ${job.company || ''}`;
  return !EXCLUDED_COUNTRIES_REGEX.test(hay);
}

// Free public Greenhouse company boards (no API key required, $0 cost)
const GREENHOUSE_BOARDS = [
  { token: 'stripe', company: 'Stripe', defaultGeo: 'global' },
  { token: 'cloudflare', company: 'Cloudflare', defaultGeo: 'global' },
  { token: 'databricks', company: 'Databricks', defaultGeo: 'global' },
  { token: 'figma', company: 'Figma', defaultGeo: 'global' },
  { token: 'gitlab', company: 'GitLab', defaultGeo: 'global' },
  { token: 'discord', company: 'Discord', defaultGeo: 'global' },
  { token: 'coinbase', company: 'Coinbase', defaultGeo: 'global' },
  { token: 'airbnb', company: 'Airbnb', defaultGeo: 'global' },
  { token: 'dropbox', company: 'Dropbox', defaultGeo: 'global' },
  { token: 'elastic', company: 'Elastic', defaultGeo: 'global' },
  { token: 'mongodb', company: 'MongoDB', defaultGeo: 'global' },
  { token: 'razorpaysoftwareprivatelimited', company: 'Razorpay', defaultGeo: 'india' },
  { token: 'browserstack', company: 'BrowserStack', defaultGeo: 'india' },
  { token: 'postman', company: 'Postman', defaultGeo: 'india' },
  { token: 'groww', company: 'Groww', defaultGeo: 'india' },
  { token: 'phonepe', company: 'PhonePe', defaultGeo: 'india' }
];

// Free public Lever company boards (no API key required, $0 cost)
const LEVER_BOARDS = [
  { token: 'meesho', company: 'Meesho', defaultGeo: 'india' },
  { token: 'cred', company: 'CRED', defaultGeo: 'india' },
  { token: 'netflix', company: 'Netflix', defaultGeo: 'global' },
  { token: 'palantir', company: 'Palantir', defaultGeo: 'global' },
  { token: 'spotify', company: 'Spotify', defaultGeo: 'global' }
];

// Multi-industry skill catalog (HR, Finance, Sales, Marketing, Operations, Product, Tech)
const SKILL_CATALOG = [
  'HR Business Partnering', 'Talent Acquisition', 'Recruitment', 'Employee Relations',
  'Employee Engagement', 'Performance Management', 'Compensation & Benefits', 'Total Rewards',
  'HR Operations', 'Workforce Planning', 'Organizational Development', 'Succession Planning',
  'Change Management', 'Learning & Development', 'People Analytics', 'HRIS', 'Workday',
  'Statutory Compliance', 'Labor Law', 'POSH', 'Payroll', 'Onboarding', 'Employer Branding',
  'FP&A', 'Financial Modeling', 'Budgeting', 'Forecasting', 'Accounting', 'Taxation',
  'GST', 'Audit', 'Compliance', 'Variance Analysis', 'MIS Reporting', 'SAP', 'Excel',
  'B2B Sales', 'Enterprise Sales', 'Key Account Management', 'Account Management', 'CRM',
  'Salesforce', 'Negotiation', 'Pipeline Management', 'Revenue Growth', 'Business Development',
  'Client Retention', 'Partnerships', 'Sales Operations',
  'Digital Marketing', 'Performance Marketing', 'SEO', 'Content Strategy', 'Brand Management',
  'Google Analytics', 'Social Media', 'Campaign Management', 'Lead Generation', 'Market Research',
  'Operations Management', 'Supply Chain', 'Logistics', 'Inventory Management',
  'Process Improvement', 'Six Sigma', 'Vendor Management', 'Project Management',
  'Program Management', 'Stakeholder Management', 'KPI Tracking',
  'Product Management', 'Product Strategy', 'Roadmapping', 'A/B Testing', 'Analytics',
  'Figma', 'UX Design', 'User Research', 'Design Systems',
  'React', 'Next.js', 'TypeScript', 'JavaScript', 'Node.js', 'Python', 'Go', 'Java',
  'SQL', 'PostgreSQL', 'MongoDB', 'AWS', 'GCP', 'Azure', 'Kubernetes', 'Docker',
  'Terraform', 'GraphQL', 'Machine Learning', 'PyTorch', 'LLMs', 'FastAPI', 'REST APIs'
];

function classifyGeo(locationStr = '', fallback = 'global') {
  const loc = String(locationStr).toLowerCase();
  if (/(india|bengaluru|bangalore|mumbai|delhi|noida|ghaziabad|gurugram|gurgaon|hyderabad|pune|chennai|kolkata|ahmedabad|jaipur)/.test(loc)) {
    return 'india';
  }
  return fallback;
}

function extractSkills(text = '') {
  const lower = String(text).toLowerCase();
  const found = SKILL_CATALOG.filter(sk => lower.includes(sk.toLowerCase()));
  return found.length ? found.slice(0, 6) : ['Communication', 'Stakeholder Management', 'Execution'];
}

function matchesQuery(job, q) {
  if (!q) return true;
  const terms = q.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = `${job.title} ${job.company} ${job.location} ${(job.skills || []).join(' ')} ${job.description || ''}`.toLowerCase();
  return terms.some(t => hay.includes(t));
}

async function fetchWithTimeout(url, ms = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'skillbridge-api',
    countryFilterActive: true,
    excludedRegions: ['Russia', 'Iran', 'North Korea', 'Syria', 'Belarus', 'Cuba', 'Crimea/Donetsk/Luhansk'],
    sources: {
      greenhouseBoards: GREENHOUSE_BOARDS.length,
      leverBoards: LEVER_BOARDS.length,
      remotive: true,
      arbeitnow: true,
      jobicy: true,
      adzunaConfigured: Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY)
    },
    timestamp: new Date().toISOString()
  });
});

// Live job aggregation across free public ATS boards + Remotive + Arbeitnow + Jobicy + optional Adzuna
app.get('/api/jobs', async (req, res) => {
  const geo = String(req.query.geo || 'all').toLowerCase();
  const q = String(req.query.q || '').trim();
  const results = [];

  // 1. Free Public Greenhouse Company Boards
  await Promise.allSettled(
    GREENHOUSE_BOARDS.map(async board => {
      try {
        const resp = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs?content=true`);
        if (!resp.ok) return;
        const data = await resp.json();
        const jobs = data.jobs || [];
        const matched = q
          ? jobs.filter(j => matchesQuery({ title: j.title, company: board.company, location: j.location?.name || '', skills: [], description: j.content || '' }, q))
          : jobs;
        matched.slice(0, 6).forEach(j => {
          const loc = j.location?.name || 'Remote';
          results.push({
            id: `gh-${board.token}-${j.id}`,
            ats: 'greenhouse',
            boardToken: board.token,
            externalJobId: String(j.id),
            applyUrl: j.absolute_url,
            title: j.title,
            company: board.company,
            geo: classifyGeo(loc, board.defaultGeo),
            location: loc,
            workMode: /remote/i.test(loc) ? 'Remote' : 'Hybrid',
            salaryDisplay: 'See Company Portal',
            source: 'Greenhouse (Live)',
            postedDays: 1,
            skills: extractSkills(`${j.title} ${j.content || ''}`),
            description: `Live opening at ${board.company} (${loc}).`
          });
        });
      } catch (_) {}
    })
  );

  // 2. Free Public Lever Company Boards
  await Promise.allSettled(
    LEVER_BOARDS.map(async board => {
      try {
        const resp = await fetchWithTimeout(`https://api.lever.co/v0/postings/${board.token}?mode=json`);
        if (!resp.ok) return;
        const jobs = await resp.json();
        if (!Array.isArray(jobs)) return;
        const matched = q
          ? jobs.filter(j => matchesQuery({
              title: j.text || '',
              company: board.company,
              location: j.categories?.location || '',
              skills: [],
              description: `${j.descriptionPlain || ''} ${j.categories?.team || ''}`
            }, q))
          : jobs;
        matched.slice(0, 5).forEach(j => {
          const loc = j.categories?.location || 'Remote';
          results.push({
            id: `lv-${board.token}-${j.id}`,
            ats: 'lever',
            boardToken: board.token,
            externalJobId: String(j.id),
            applyUrl: j.hostedUrl || j.applyUrl || '',
            title: j.text || 'Open Role',
            company: board.company,
            geo: classifyGeo(loc, board.defaultGeo),
            location: loc,
            workMode: /remote/i.test(loc) ? 'Remote' : 'Hybrid',
            salaryDisplay: 'See Company Portal',
            source: 'Lever (Live)',
            postedDays: 1,
            skills: extractSkills(`${j.text || ''} ${j.descriptionPlain || ''}`),
            description: `Live opening at ${board.company} (${loc}).`
          });
        });
      } catch (_) {}
    })
  );

  // 3. Free Remotive Public API ($0, no key)
  try {
    const remUrl = `https://remotive.com/api/remote-jobs?limit=15${q ? '&search=' + encodeURIComponent(q) : ''}`;
    const resp = await fetchWithTimeout(remUrl);
    if (resp.ok) {
      const data = await resp.json();
      (data.jobs || []).slice(0, 10).forEach(item => {
        const loc = item.candidate_required_location || 'Remote Worldwide';
        results.push({
          id: `rem-${item.id}`,
          ats: 'external',
          applyUrl: item.url,
          title: item.title,
          company: item.company_name,
          geo: classifyGeo(loc, 'global'),
          location: loc,
          workMode: 'Remote',
          salaryDisplay: item.salary || 'Competitive',
          source: 'Remotive (Live)',
          postedDays: 0,
          skills: (item.tags || []).slice(0, 6).length ? item.tags.slice(0, 6) : extractSkills(item.title),
          description: `${item.category || 'Remote'} role at ${item.company_name}.`
        });
      });
    }
  } catch (_) {}

  // 4. Free Arbeitnow Public API ($0, no key — Europe & Global companies across all industries)
  try {
    const resp = await fetchWithTimeout('https://www.arbeitnow.com/api/job-board-api');
    if (resp.ok) {
      const data = await resp.json();
      const items = (data.data || []).filter(item =>
        matchesQuery({
          title: item.title || '',
          company: item.company_name || '',
          location: item.location || '',
          skills: item.tags || [],
          description: item.description || ''
        }, q)
      );
      items.slice(0, 10).forEach(item => {
        const loc = item.location || (item.remote ? 'Remote Europe/Global' : 'Global');
        results.push({
          id: `arb-${item.slug}`,
          ats: 'external',
          applyUrl: item.url,
          title: item.title,
          company: item.company_name,
          geo: classifyGeo(loc, 'global'),
          location: loc,
          workMode: item.remote ? 'Remote' : 'Hybrid',
          salaryDisplay: 'See Company Portal',
          source: 'Arbeitnow (Live)',
          postedDays: 1,
          skills: (item.tags || []).slice(0, 6).length ? item.tags.slice(0, 6) : extractSkills(`${item.title} ${item.description || ''}`),
          description: `Live opening at ${item.company_name} (${loc}).`
        });
      });
    }
  } catch (_) {}

  // 5. Free Jobicy Public API ($0, no key — Global remote roles across industries)
  try {
    const resp = await fetchWithTimeout('https://jobicy.com/api/v2/remote-jobs?count=20');
    if (resp.ok) {
      const data = await resp.json();
      const items = (data.jobs || []).filter(item =>
        matchesQuery({
          title: item.jobTitle || '',
          company: item.companyName || '',
          location: item.jobGeo || '',
          skills: item.jobIndustry || [],
          description: item.jobExcerpt || ''
        }, q)
      );
      items.slice(0, 10).forEach(item => {
        const loc = item.jobGeo || 'Remote Worldwide';
        results.push({
          id: `jcy-${item.id}`,
          ats: 'external',
          applyUrl: item.url,
          title: item.jobTitle,
          company: item.companyName,
          geo: classifyGeo(loc, 'global'),
          location: loc,
          workMode: 'Remote',
          salaryDisplay: item.annualSalaryMin ? `${item.salaryCurrency || '$'}${Math.round(item.annualSalaryMin).toLocaleString()}+` : 'Competitive',
          source: 'Jobicy (Live)',
          postedDays: 1,
          skills: extractSkills(`${item.jobTitle} ${item.jobExcerpt || ''}`),
          description: (item.jobExcerpt || `Live remote role at ${item.companyName}.`).slice(0, 180)
        });
      });
    }
  } catch (_) {}

  // 6. Optional Free Adzuna API (India + Global across ALL industries)
  if (process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    const countries = geo === 'india' ? ['in'] : geo === 'global' ? ['us', 'gb', 'sg', 'au'] : ['in', 'us', 'gb'];
    const whatParam = q ? `&what=${encodeURIComponent(q)}` : '';
    await Promise.allSettled(
      countries.map(async cc => {
        try {
          const url = `https://api.adzuna.com/v1/api/jobs/${cc}/search/1?app_id=${process.env.ADZUNA_APP_ID}&app_key=${process.env.ADZUNA_APP_KEY}&results_per_page=8${whatParam}`;
          const resp = await fetchWithTimeout(url);
          if (!resp.ok) return;
          const data = await resp.json();
          (data.results || []).forEach(item => {
            const isIndia = cc === 'in';
            const currency = isIndia && item.salary_min ? `₹${Math.round(item.salary_min / 100000)}L+` : (item.salary_min ? `${Math.round(item.salary_min).toLocaleString()}+` : (isIndia ? 'Competitive (INR)' : 'Competitive'));
            results.push({
              id: `adz-${cc}-${item.id}`,
              ats: 'external',
              applyUrl: item.redirect_url,
              title: item.title,
              company: item.company?.display_name || (isIndia ? 'India Employer' : 'Global Employer'),
              geo: isIndia ? 'india' : 'global',
              location: item.location?.display_name || (isIndia ? 'India' : cc.toUpperCase()),
              workMode: /remote/i.test(`${item.title} ${item.description || ''}`) ? 'Remote' : 'On-site',
              salaryDisplay: currency,
              source: isIndia ? 'Adzuna India (Live)' : 'Adzuna Global (Live)',
              postedDays: 1,
              skills: extractSkills(`${item.title} ${item.description || ''}`),
              description: (item.description || '').slice(0, 180)
            });
          });
        } catch (_) {}
      })
    );
  }

  // Apply restricted/flagged country exclusion filter + geo tab filter
  const safeResults = results.filter(isAllowedLocation);
  const filtered = geo === 'all' ? safeResults : safeResults.filter(j => j.geo === geo);
  res.json({
    count: filtered.length,
    blockedRestrictedCount: results.length - safeResults.length,
    query: q,
    adzunaEnabled: Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY),
    jobs: filtered
  });
});

// Detect ATS platform and extract board/job tokens from any company career URL
app.post('/api/apply/detect', (req, res) => {
  const { url = '' } = req.body || {};
  const ghMatch = url.match(/greenhouse\.io\/([^/]+)\/jobs\/(\d+)/i);
  if (ghMatch) {
    return res.json({ ats: 'greenhouse', boardToken: ghMatch[1], jobId: ghMatch[2], supportsServerSubmit: true });
  }
  const leverMatch = url.match(/jobs\.lever\.co\/([^/]+)\/([a-f0-9-]+)/i);
  if (leverMatch) {
    return res.json({ ats: 'lever', company: leverMatch[1], postingId: leverMatch[2], supportsServerSubmit: true });
  }
  if (/myworkdayjobs\.com|workday/i.test(url)) {
    return res.json({ ats: 'workday', supportsServerSubmit: false, recommendedMethod: 'direct-link-or-extension' });
  }
  if (/naukri\.com/i.test(url)) {
    return res.json({ ats: 'naukri', supportsServerSubmit: false, recommendedMethod: 'direct-link-or-extension' });
  }
  if (/linkedin\.com/i.test(url)) {
    return res.json({ ats: 'linkedin', supportsServerSubmit: false, recommendedMethod: 'direct-link-or-extension' });
  }
  return res.json({ ats: 'custom', supportsServerSubmit: false, recommendedMethod: 'direct-link-or-extension' });
});

// Direct submission to a company's Greenhouse Job Board API
app.post('/api/apply/greenhouse', upload.single('resume'), async (req, res) => {
  try {
    const { boardToken, jobId, firstName, lastName, email, phone, linkedin, coverLetter } = req.body;
    if (!boardToken || !jobId || !firstName || !lastName || !email) {
      return res.status(400).json({ error: 'Missing required fields: boardToken, jobId, firstName, lastName, email.' });
    }

    const endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs/${encodeURIComponent(jobId)}`;
    const form = new FormData();
    form.append('first_name', firstName);
    form.append('last_name', lastName);
    form.append('email', email);
    if (phone) form.append('phone', phone);
    if (linkedin) form.append('urls[LinkedIn]', linkedin);
    if (coverLetter) form.append('cover_letter_text', coverLetter);
    if (req.file) {
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
      form.append('resume', blob, req.file.originalname);
    }

    const headers = {};
    if (process.env.GREENHOUSE_API_KEY) {
      const encoded = Buffer.from(`${process.env.GREENHOUSE_API_KEY}:`).toString('base64');
      headers['Authorization'] = `Basic ${encoded}`;
    }

    const upstream = await fetch(endpoint, { method: 'POST', headers, body: form });
    const text = await upstream.text();

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: 'This company board requires a partner API key or browser CAPTCHA. Use the Open Company Page button to submit directly.',
        upstreamStatus: upstream.status,
        details: text.slice(0, 300)
      });
    }

    const record = {
      id: `SB-${Date.now().toString(36).toUpperCase()}`,
      ats: 'Greenhouse',
      company: boardToken,
      jobId,
      email,
      status: 'Submitted',
      submittedAt: new Date().toISOString()
    };
    applications.unshift(record);
    return res.json({ success: true, application: record });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Direct submission to a company's Lever Postings API
app.post('/api/apply/lever', upload.single('resume'), async (req, res) => {
  try {
    const { company, postingId, name, email, phone, linkedin, comments } = req.body;
    const leverCompany = company || req.body.boardToken;
    const leverPosting = postingId || req.body.jobId;
    if (!leverCompany || !leverPosting || !name || !email) {
      return res.status(400).json({ error: 'Missing required fields: company, postingId, name, email.' });
    }
    if (!process.env.LEVER_API_KEY) {
      return res.status(400).json({
        error: 'LEVER_API_KEY is not configured on Render. Add it in Environment Variables or use the Open Company Page button.'
      });
    }

    const endpoint = `https://api.lever.co/v0/postings/${encodeURIComponent(leverCompany)}/${encodeURIComponent(leverPosting)}?key=${encodeURIComponent(process.env.LEVER_API_KEY)}`;
    const form = new FormData();
    form.append('name', name);
    form.append('email', email);
    if (phone) form.append('phone', phone);
    if (linkedin) form.append('urls[LinkedIn]', linkedin);
    if (comments) form.append('comments', comments);
    if (req.file) {
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
      form.append('resume', blob, req.file.originalname);
    }

    const upstream = await fetch(endpoint, { method: 'POST', body: form });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: 'Lever submission failed', details: data });
    }

    const record = {
      id: `SB-${Date.now().toString(36).toUpperCase()}`,
      ats: 'Lever',
      company: leverCompany,
      jobId: leverPosting,
      email,
      status: 'Submitted',
      submittedAt: new Date().toISOString()
    };
    applications.unshift(record);
    return res.json({ success: true, application: record, upstream: data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/applications', (_req, res) => {
  res.json({ applications });
});

app.listen(PORT, () => {
  console.log(`SkillBridge API listening on http://localhost:${PORT}`);
});
