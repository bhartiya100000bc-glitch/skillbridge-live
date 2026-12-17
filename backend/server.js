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

// In-memory application log (swap with Postgres/Supabase/MongoDB in production)
const applications = [];

// Public Greenhouse boards to aggregate live company roles from
const GREENHOUSE_BOARDS = [
  { token: 'stripe', company: 'Stripe', defaultGeo: 'global' },
  { token: 'cloudflare', company: 'Cloudflare', defaultGeo: 'global' },
  { token: 'databricks', company: 'Databricks', defaultGeo: 'global' },
  { token: 'razorpaysoftwareprivatelimited', company: 'Razorpay', defaultGeo: 'india' }
];

function classifyGeo(locationStr = '', fallback = 'global') {
  const loc = locationStr.toLowerCase();
  if (/(india|bengaluru|bangalore|mumbai|delhi|noida|gurugram|gurgaon|hyderabad|pune|chennai|kolkata)/.test(loc)) {
    return 'india';
  }
  return fallback;
}

function extractSkills(text = '') {
  const catalog = [
    'React', 'Next.js', 'TypeScript', 'JavaScript', 'Node.js', 'Python', 'Go', 'Java',
    'SQL', 'PostgreSQL', 'MongoDB', 'AWS', 'GCP', 'Azure', 'Kubernetes', 'Docker',
    'Terraform', 'GraphQL', 'Machine Learning', 'PyTorch', 'LLMs', 'Figma', 'Product Strategy'
  ];
  const lower = text.toLowerCase();
  const found = catalog.filter(sk => lower.includes(sk.toLowerCase()));
  return found.length ? found.slice(0, 6) : ['Software Engineering', 'APIs', 'Problem Solving'];
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'skillbridge-api', timestamp: new Date().toISOString() });
});

// Live job aggregation across Greenhouse company boards, Remotive, and optional Adzuna India
app.get('/api/jobs', async (req, res) => {
  const { geo = 'all' } = req.query;
  const results = [];

  // 1. Fetch public Greenhouse company boards
  await Promise.allSettled(
    GREENHOUSE_BOARDS.map(async board => {
      try {
        const resp = await fetch(`https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs?content=true`);
        if (!resp.ok) return;
        const data = await resp.json();
        (data.jobs || []).slice(0, 6).forEach(j => {
          const loc = j.location?.name || 'Remote';
          const jobGeo = classifyGeo(loc, board.defaultGeo);
          results.push({
            id: `gh-${board.token}-${j.id}`,
            ats: 'greenhouse',
            boardToken: board.token,
            externalJobId: String(j.id),
            applyUrl: j.absolute_url,
            title: j.title,
            company: board.company,
            geo: jobGeo,
            location: loc,
            workMode: /remote/i.test(loc) ? 'Remote' : 'Hybrid',
            salaryDisplay: 'See Company Portal',
            source: 'Greenhouse (Live)',
            postedDays: 1,
            skills: extractSkills(`${j.title} ${j.content || ''}`),
            description: `Direct opening at ${board.company} (${loc}).`
          });
        });
      } catch (_) {}
    })
  );

  // 2. Fetch live remote jobs from Remotive
  try {
    const resp = await fetch('https://remotive.com/api/remote-jobs?limit=12');
    if (resp.ok) {
      const data = await resp.json();
      (data.jobs || []).slice(0, 8).forEach(item => {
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

  // 3. Optional: Adzuna India API (when keys are set in .env)
  if (process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    try {
      const url = `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${process.env.ADZUNA_APP_ID}&app_key=${process.env.ADZUNA_APP_KEY}&results_per_page=10&what=software`;
      const resp = await fetch(url);
      if (resp.ok) {
        const data = await resp.json();
        (data.results || []).forEach(item => {
          results.push({
            id: `adz-${item.id}`,
            ats: 'external',
            applyUrl: item.redirect_url,
            title: item.title,
            company: item.company?.display_name || 'India Employer',
            geo: 'india',
            location: item.location?.display_name || 'India',
            workMode: /remote/i.test(item.title + ' ' + item.description) ? 'Remote' : 'On-site',
            salaryDisplay: item.salary_min ? `₹${Math.round(item.salary_min / 100000)}L+` : 'Competitive (INR)',
            source: 'Adzuna India (Live)',
            postedDays: 1,
            skills: extractSkills(`${item.title} ${item.description || ''}`),
            description: (item.description || '').slice(0, 180)
          });
        });
      }
    } catch (_) {}
  }

  const filtered = geo === 'all' ? results : results.filter(j => j.geo === geo);
  res.json({ count: filtered.length, jobs: filtered });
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
    return res.json({ ats: 'workday', supportsServerSubmit: false, recommendedMethod: 'chrome-extension' });
  }
  if (/naukri\.com/i.test(url)) {
    return res.json({ ats: 'naukri', supportsServerSubmit: false, recommendedMethod: 'chrome-extension' });
  }
  if (/linkedin\.com/i.test(url)) {
    return res.json({ ats: 'linkedin', supportsServerSubmit: false, recommendedMethod: 'chrome-extension' });
  }
  return res.json({ ats: 'custom', supportsServerSubmit: false, recommendedMethod: 'chrome-extension' });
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
        error: 'Greenhouse rejected direct API submission (some boards require partner API keys or browser CAPTCHA). Use the Chrome Extension to autofill this page.',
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
    if (!company || !postingId || !name || !email) {
      return res.status(400).json({ error: 'Missing required fields: company, postingId, name, email.' });
    }
    if (!process.env.LEVER_API_KEY) {
      return res.status(400).json({
        error: 'LEVER_API_KEY is not configured on the server. Add it in .env or use the Chrome Extension for browser autofill.'
      });
    }

    const endpoint = `https://api.lever.co/v0/postings/${encodeURIComponent(company)}/${encodeURIComponent(postingId)}?key=${encodeURIComponent(process.env.LEVER_API_KEY)}`;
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
      company,
      jobId: postingId,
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
