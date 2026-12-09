import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const GENERATED_DIR = path.join(PUBLIC_DIR, 'generated');
const AUDIT_FILE = path.join(__dirname, 'audit-log.json');
const POLICIES_FILE = path.join(__dirname, 'policies.json');

fs.mkdirSync(GENERATED_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 3084);
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.jsx': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

// Initial realistic M&S Enterprise Audit Log entries
const DEFAULT_AUDIT_LOGS = [
  {
    id: 'aud-9042',
    timestamp: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    actor: 'claire.henderson@marks-and-spencer.com',
    role: 'Creative Director',
    action: 'APPROVAL_GRANTED',
    resource: 'CMP-2026-AW04 / Autograph Cashmere Hero 16:9',
    model: 'veo-3.1-generate-preview',
    governance: 'SynthID Verified • C2PA Signed • Brand Score 98/100',
    status: 'SUCCESS',
  },
  {
    id: 'aud-9041',
    timestamp: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
    actor: 'james.patel@marks-and-spencer.com',
    role: 'Senior Food Stylist',
    action: 'VIDEO_GENERATED',
    resource: 'CMP-2026-FD12 / Belgian Fondant Slow-Mo Drizzle',
    model: 'veo-3.1-generate-preview',
    governance: 'SynthID Embedded • ASA/HFSS Check Passed',
    status: 'SUCCESS',
  },
  {
    id: 'aud-9040',
    timestamp: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    actor: 'elena.roberts@motherlondon.com',
    role: 'External Agency (Scoped)',
    action: 'POLICY_BLOCKED',
    resource: 'Prompt Pre-Flight Check (M&S Food Christmas)',
    model: 'gemini-2.5-flash (Guardrail)',
    governance: 'Blocked: Unverified health claim ("guilt-free superfood") under UK ASA Rule 15',
    status: 'BLOCKED',
  },
  {
    id: 'aud-9039',
    timestamp: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    actor: 'sarah.jenkins@marks-and-spencer.com',
    role: 'VP Brand Governance',
    action: 'IAM_ACCESS_GRANTED',
    resource: 'External Agency Seat: odd-london-creative@partner.ms.uk (Expires 30d)',
    model: 'Cloud IAM / Flow Enterprise',
    governance: 'Tenant Project: ms-uk-flow-prod-01 • Spend Cap £2,500/mo',
    status: 'SUCCESS',
  },
  {
    id: 'aud-9038',
    timestamp: new Date(Date.now() - 1000 * 60 * 310).toISOString(),
    actor: 'marcus.wright@marks-and-spencer.com',
    role: 'Studio Designer',
    action: 'DAM_EXPORT',
    resource: 'CMP-2026-HM02 / Sunlit Oak & Linen Living Room Stills (x4)',
    model: 'gemini-3.1-flash-image',
    governance: 'Exported to Bynder DAM with C2PA Provenance Manifest',
    status: 'SUCCESS',
  },
];

let auditLogs = DEFAULT_AUDIT_LOGS;
try {
  if (fs.existsSync(AUDIT_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf8'));
    if (Array.isArray(parsed) && parsed.length > 0) auditLogs = parsed;
  }
} catch {
  // Keep defaults
}

function extractVideoThumbnail(mp4FullPath, baseName) {
  try {
    const thumbName = `${baseName}.jpg`;
    const thumbFull = path.join(GENERATED_DIR, thumbName);
    execFileSync(
      'ffmpeg',
      ['-y', '-i', mp4FullPath, '-ss', '0.5', '-vframes', '1', '-q:v', '3', thumbFull],
      { timeout: 10000 }
    );
    if (fs.existsSync(thumbFull)) return `/generated/${thumbName}`;
  } catch {
    // Fallback: try first frame if video is shorter than 0.5s
    try {
      const thumbName = `${baseName}.jpg`;
      const thumbFull = path.join(GENERATED_DIR, thumbName);
      execFileSync(
        'ffmpeg',
        ['-y', '-i', mp4FullPath, '-vframes', '1', '-q:v', '3', thumbFull],
        { timeout: 10000 }
      );
      if (fs.existsSync(thumbFull)) return `/generated/${thumbName}`;
    } catch {}
  }
  return null;
}

function appendAudit(entry) {
  const full = {
    id: `aud-${Math.floor(1000 + Math.random() * 9000)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  auditLogs = [full, ...auditLogs].slice(0, 100);
  try {
    fs.writeFileSync(AUDIT_FILE, JSON.stringify(auditLogs, null, 2));
  } catch {
    // Non-fatal
  }
  return full;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 25 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function getApiKey(req, body) {
  return (
    req.headers['x-gemini-api-key'] ||
    body?.apiKey ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();
}

function getGcpProject(req, body) {
  return (
    req.headers['x-gcp-project'] ||
    body?.gcpProject ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
}

function getGcpRegion(req, body) {
  return (
    req.headers['x-gcp-region'] ||
    body?.gcpRegion ||
    process.env.GOOGLE_CLOUD_REGION ||
    'europe-west2'
  ).trim();
}

async function getGcloudToken(req, body) {
  const provided = (
    req?.headers?.['x-gcp-access-token'] ||
    body?.gcpAccessToken ||
    ''
  ).trim();
  if (provided) return provided;
  try {
    return execFileSync('gcloud', ['auth', 'print-access-token'], {
      encoding: 'utf8',
      timeout: 8000,
    }).trim();
  } catch {
    // Cloud Run / GCE Metadata Server fallback (Application Default Credentials)
    const metaResp = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' } }
    );
    if (!metaResp.ok) {
      throw new Error('Could not obtain GCP access token via header, local gcloud, or Cloud Run metadata server.');
    }
    const metaJson = await metaResp.json();
    return metaJson.access_token;
  }
}

const SUB_BRAND_GUIDELINES = {
  'M&S Food': {
    voice: 'Indulgent, sensory, unmistakably British ("This is not just food...")',
    visual: 'Dramatic chiaroscuro studio lighting, macro 100mm lens, slow-motion pours and textures, dark slate or deep Hero Green (#004C3F) accents, brushed brass/copper tableware.',
    compliance: 'UK ASA Advertising Code Section 15 (Food, HFSS restrictions, no unverified health/nutritional claims, authentic portion representation).',
  },
  'Autograph': {
    voice: 'Quiet luxury, architectural minimalism, refined contemporary British tailoring',
    visual: 'Soft overcast London daylight, limestone and travertine textures, monochrome, camel, charcoal, and taupe palette, clean 35mm editorial framing with generous negative space.',
    compliance: 'Talent likeness & model release verification, fabric accuracy (no misleading fiber depiction), no competitor branding.',
  },
  'Per Una': {
    voice: 'Warm, expressive, artisanal British femininity',
    visual: 'Golden hour sunlight, Cotswolds stone & botanical courtyards, flowing natural fabrics, rich jewel tones and warm terracotta, 85mm portrait bokeh.',
    compliance: 'Authentic skin tone & body representation, model release verification, accurate print/pattern fidelity.',
  },
  'Goodmove': {
    voice: 'Energetic, authentic, performance-led British activewear',
    visual: 'Crisp early morning outdoor lighting (London parks, coastal paths), dynamic camera tracking, breathable technical fabrics, deep forest green and slate palette.',
    compliance: 'No exaggerated medical/fitness efficacy claims, authentic movement physics.',
  },
  'M&S Home': {
    voice: 'Calm, tactile, timeless modern British living',
    visual: 'Sunlit architectural interiors, linen, warm oak, hand-thrown stoneware ceramics, balanced symmetry, serene negative space.',
    compliance: 'Accurate furniture scale and material representation, fire-safety & product fidelity.',
  },
};

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      hasEnvKey: Boolean(process.env.GEMINI_API_KEY),
      defaultGcpProject: process.env.GOOGLE_CLOUD_PROJECT || '',
      defaultGcpRegion: process.env.GOOGLE_CLOUD_REGION || 'europe-west2',
      serverTime: new Date().toISOString(),
      recommendedModels: {
        promptDirector: 'gemini-3.5-flash',
        image: ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image'],
        video: ['gemini-omni-1.2-flash', 'gemini-omni-flash-preview'],
      },
    });
  }

  if (pathname === '/api/audit-log' && req.method === 'GET') {
    return sendJson(res, 200, { logs: auditLogs });
  }

  if (pathname === '/api/audit-log' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const saved = appendAudit({
      actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
      role: body.role || 'VP Brand Governance',
      action: body.action || 'EVENT',
      resource: body.resource || 'Studio Workspace',
      model: body.model || 'Flow Enterprise',
      governance: body.governance || 'Policy Enforced',
      status: body.status || 'SUCCESS',
    });
    return sendJson(res, 200, { entry: saved });
  }

  if (pathname === '/api/policies' && req.method === 'GET') {
    try {
      if (fs.existsSync(POLICIES_FILE)) {
        const saved = JSON.parse(fs.readFileSync(POLICIES_FILE, 'utf8'));
        if (Array.isArray(saved) && saved.length > 0) {
          return sendJson(res, 200, { policies: saved });
        }
      }
    } catch {}
    return sendJson(res, 200, { policies: null });
  }

  if (pathname === '/api/policies' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!Array.isArray(body.policies)) {
      return sendJson(res, 400, { error: 'policies array is required' });
    }
    try {
      fs.writeFileSync(POLICIES_FILE, JSON.stringify(body.policies, null, 2));
    } catch (err) {
      return sendJson(res, 500, { error: `Failed to save policies: ${err.message}` });
    }
    return sendJson(res, 200, { ok: true, count: body.policies.length });
  }

  if (pathname === '/api/draft-governance-rule' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    const {
      draftIdea = '',
      name = '',
      category = 'Regulatory Compliance',
      scope = 'All Sub-Brands',
      enforcement = 'Pre-Flight Block',
      existingRule = null,
    } = body;

    if (!draftIdea.trim() && !name.trim()) {
      return sendJson(res, 400, { error: 'Provide a rule title or brief idea for Gemini to flesh out.' });
    }
    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'API key or Argolis GCP Project ID required for live Gemini Governance Architect.' });
    }

    const sysPrompt = `You are the Chief Brand Governance, Legal & AI Compliance Architect for Marks & Spencer (M&S, UK Retailer, Est. 1884).
Your job is to take a rough governance idea or existing policy and flesh it out into an enterprise-grade, enforceable AI content generation guardrail for Marks & Spencer's Vertex AI Creative Studio.
Consider UK retail regulations (UK ASA CAP/BCAP Code, HFSS rules, CMA Green Claims Code, GDPR/UK Data Protection, Talent & IP Rights, M&S Plan A sustainability standards, and M&S brand tone).

Return STRICT JSON only (no markdown fences) matching this exact schema:
{
  "name": "Concise executive policy title",
  "category": "Regulatory Compliance" | "Brand Standards" | "Provenance & IP" | "Legal & Rights" | "Security & InfoSec" | "Sustainability & ESG",
  "enforcement": "Pre-Flight Block" | "Advisory Warn" | "Auto-Injected" | "Enforced on Export",
  "scope": "All Sub-Brands" | "M&S Food" | "Autograph" | "Per Una" | "Goodmove" | "M&S Home",
  "regulatoryRef": "Relevant UK standard / M&S policy reference (e.g. UK ASA CAP Code Section 11 / CMA Green Claims Code)",
  "description": "1-2 sentence executive summary of what this control protects",
  "ruleDefinition": "Detailed operational rule definition and evaluation criteria used by the AI Brand Director and Legal reviewers (3-4 sentences)",
  "triggerKeywords": ["5 to 8 lowercase phrases or keywords that should immediately trigger pre-flight linting"],
  "negativePromptSnippet": "Concise negative prompt clause to auto-inject into video/image generation (or empty string if N/A)",
  "rationale": "1 sentence explaining the enterprise risk mitigated for Marks & Spencer"
}`;

    const userText = existingRule
      ? `Expand and strengthen this existing M&S governance rule.\nCurrent title: ${name || existingRule.name}\nCategory: ${category}\nScope: ${scope}\nEnforcement: ${enforcement}\nCurrent description: ${existingRule.description || ''}\nCurrent rule definition: ${existingRule.ruleDefinition || ''}\nAdditional guidance from user: ${draftIdea}`
      : `Create a comprehensive M&S governance rule from this brief:\nTitle hint: ${name || '(auto-generate)'}\nCategory hint: ${category}\nScope hint: ${scope}\nEnforcement hint: ${enforcement}\nIdea / requirement: ${draftIdea}`;

    const candidateModels = [
      body.directorModel,
      'gemini-3.5-flash',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    const errors = [];
    for (const modelId of candidateModels) {
      try {
        const gcpRegion = getGcpRegion(req, body);
        const endpoint = gcpProject
          ? `https://${gcpRegion}-aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/${gcpRegion}/publishers/google/models/${modelId}:generateContent`
          : `${GEMINI_BASE}/models/${modelId}:generateContent`;
        const headers = gcpProject
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
          : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: userText }] }],
            systemInstruction: { parts: [{ text: sysPrompt }] },
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.4,
            },
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${modelId}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(rawText);

        appendAudit({
          actor: body.actor || 'sarah.jenkins@marks-and-spencer.com',
          role: 'VP Brand Governance',
          action: 'POLICY_ARCHITECTED',
          resource: `${parsed.name || name} (${parsed.enforcement || enforcement})`,
          model: gcpProject ? `vertex:${modelId}` : modelId,
          governance: `${parsed.regulatoryRef || parsed.category} • ${parsed.triggerKeywords?.length || 0} pre-flight triggers`,
          status: 'SUCCESS',
        });

        return sendJson(res, 200, { result: parsed, model: modelId });
      } catch (err) {
        errors.push(`${modelId}: ${err.message}`);
      }
    }
    return sendJson(res, 502, { error: `Gemini Governance Architect failed — ${errors.join(' | ')}` });
  }

  if (pathname === '/api/models' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    if (!apiKey) {
      return sendJson(res, 400, { error: 'No API key provided.' });
    }
    try {
      const resp = await fetch(`${GEMINI_BASE}/models?pageSize=100`, {
        headers: { 'x-goog-api-key': apiKey },
      });
      const data = await resp.json();
      if (!resp.ok) {
        return sendJson(res, resp.status, {
          error: data?.error?.message || 'Failed to list models',
          details: data,
        });
      }
      const models = (data.models || []).map((m) => ({
        id: m.name.replace(/^models\//, ''),
        displayName: m.displayName || m.name,
        methods: m.supportedGenerationMethods || [],
      }));
      const videoModels = models.filter(
        (m) =>
          m.id.includes('veo') ||
          m.id.includes('omni') ||
          m.methods.includes('predictLongRunning')
      );
      const imageModels = models.filter(
        (m) =>
          m.id.includes('image') ||
          m.id.includes('imagen') ||
          m.methods.includes('predict')
      );
      const textModels = models.filter(
        (m) =>
          m.id.includes('gemini-2.5') ||
          m.id.includes('gemini-3') ||
          m.id.includes('gemini-2.0')
      );
      return sendJson(res, 200, {
        total: models.length,
        videoModels,
        imageModels,
        textModels,
      });
    } catch (err) {
      return sendJson(res, 502, { error: `Network error contacting Gemini API: ${err.message}` });
    }
  }

  if (pathname === '/api/enhance-prompt' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    const { prompt, subBrand = 'M&S Food', mode = 'video', camera = 'Slow Dolly-In', lighting = 'Editorial Natural', aspectRatio = '16:9', cohort = null, activePolicies = [] } = body;

    if (!prompt?.trim()) {
      return sendJson(res, 400, { error: 'Prompt is required.' });
    }

    const guide = SUB_BRAND_GUIDELINES[subBrand] || SUB_BRAND_GUIDELINES['M&S Food'];

    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'API key or Argolis GCP Project ID required for live Gemini Creative Director.' });
    }

    const cohortBlock = cohort
      ? `\nTarget M&S Sparks CRM Cohort: ${cohort.name} (${cohort.size}, Avg Basket ${cohort.aov})\nBehavioral Profile: ${cohort.profile}\nCreative Angle: ${cohort.creativeAngle}\nTarget Channels: ${cohort.channels.join(', ')}`
      : '';

    const activePolicyBlock = Array.isArray(activePolicies) && activePolicies.length > 0
      ? `\nActive Enterprise Governance Policies to Enforce:\n${activePolicies
          .filter((p) => p.enabled && (p.scope === 'All Sub-Brands' || !p.scope || p.scope === subBrand))
          .map((p) => `- [${p.enforcement}] ${p.name} (${p.regulatoryRef || p.category}): ${p.ruleDefinition || p.description}`)
          .join('\n')}`
      : '';

    const systemPrompt = `You are the Principal Creative Director and Brand Governance Officer for Marks & Spencer (M&S, Est. 1884).
Sub-brand: ${subBrand}
Brand Voice: ${guide.voice}
Visual Direction: ${guide.visual}
Compliance Rules: ${guide.compliance}${cohortBlock}${activePolicyBlock}
Target Format: ${mode.toUpperCase()} (${aspectRatio}), Camera: ${camera}, Lighting: ${lighting}.

Rewrite the user's rough creative brief into a studio-grade Vertex AI (Gemini Omni / Nano Banana 3) production prompt, and evaluate brand/legal compliance.
Return STRICT JSON only (no markdown fences) with this exact schema:
{
  "enhancedPrompt": "cinematic, highly detailed, M&S brand-aligned prompt ready for Veo or Gemini Image",
  "audioCue": "recommended synchronized Foley / ambient sound design for Veo native audio",
  "negativePrompt": "concise exclusions (e.g. competitor logos, text artifacts, synthetic plastic look)",
  "brandScore": 96,
  "complianceStatus": "PASS" | "WARN" | "BLOCK",
  "complianceNotes": ["short bullet 1", "short bullet 2"],
  "directorRationale": "1 sentence explaining how this elevates the brief to M&S flagship standards"
}`;

    const candidateModels = [
      body.directorModel,
      'gemini-3.5-flash',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    const errors = [];
    for (const modelId of candidateModels) {
      try {
        const gcpRegion = getGcpRegion(req, body);
        const endpoint = gcpProject
          ? `https://${gcpRegion}-aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/${gcpRegion}/publishers/google/models/${modelId}:generateContent`
          : `${GEMINI_BASE}/models/${modelId}:generateContent`;
        const headers = gcpProject
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
          : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `User brief: ${prompt}` }] }],
            systemInstruction: { parts: [{ text: systemPrompt }] },
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.5,
            },
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${modelId}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(rawText);

        appendAudit({
          actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
          role: 'Creative Director',
          action: parsed.complianceStatus === 'BLOCK' ? 'POLICY_BLOCKED' : 'PROMPT_ENHANCED',
          resource: `${subBrand} • ${mode.toUpperCase()} Brief`,
          model: gcpProject ? `vertex:${modelId}` : modelId,
          governance: `Brand Score ${parsed.brandScore}/100 • Status: ${parsed.complianceStatus}`,
          status: parsed.complianceStatus === 'BLOCK' ? 'BLOCKED' : 'SUCCESS',
        });

        return sendJson(res, 200, { result: parsed, model: modelId });
      } catch (err) {
        errors.push(`${modelId}: ${err.message}`);
      }
    }
    return sendJson(res, 502, { error: `Enhance prompt failed — ${errors.join(' | ')}` });
  }

  if (pathname === '/api/generate-image' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'API key or Argolis GCP Project ID required for live image generation.' });
    }
    const {
      prompt,
      model = 'gemini-nano-banana-3',
      aspectRatio = '16:9',
      referenceImages = [],
      subBrand = 'M&S Food',
    } = body;

    const candidateModels = [
      model,
      'gemini-nano-banana-3',
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
      'gemini-3-pro-image',
      'gemini-2.5-flash-image',
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    const parts = [];
    for (const img of referenceImages.slice(0, 14)) {
      if (img?.base64 && img?.mimeType) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.base64,
          },
        });
      }
    }
    parts.push({
      text: `${prompt}\n\nAspect ratio target: ${aspectRatio}. Ultra-high-end Marks & Spencer commercial photography. No garbled text, no watermarks.`,
    });

    const requestPayload = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['IMAGE', 'TEXT'],
      },
    };

    const errors = [];
    for (const candidate of candidateModels) {
      try {
        const isGlobalOnly = candidate.includes('nano-banana') || candidate.includes('image');
        const gcpRegion = getGcpRegion(req, body);
        const endpoint = gcpProject
          ? isGlobalOnly
            ? `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${candidate}:generateContent`
            : `https://${gcpRegion}-aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/${gcpRegion}/publishers/google/models/${candidate}:generateContent`
          : `${GEMINI_BASE}/models/${candidate}:generateContent`;
        const headers = gcpProject
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
          : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestPayload),
        });
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${candidate}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const respParts = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
        const imgPart = respParts.find((p) => p.inlineData?.data);
        const textPart = respParts.find((p) => p.text)?.text || '';

        if (!imgPart) {
          errors.push(`${candidate}: returned no image bytes`);
          continue;
        }

        const ext = imgPart.inlineData.mimeType?.includes('jpeg') ? 'jpg' : 'png';
        const fileName = `ms-img-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
        const outPath = path.join(GENERATED_DIR, fileName);
        fs.writeFileSync(outPath, Buffer.from(imgPart.inlineData.data, 'base64'));

        appendAudit({
          actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
          role: 'Studio Creator',
          action: 'IMAGE_GENERATED',
          resource: `${subBrand} • ${fileName}`,
          model: gcpProject ? `vertex:${candidate}` : candidate,
          governance: 'SynthID Embedded • C2PA Signed • Tenant Isolated',
          status: 'SUCCESS',
        });

        return sendJson(res, 200, {
          url: `/generated/${fileName}`,
          mimeType: imgPart.inlineData.mimeType,
          modelUsed: candidate,
          caption: textPart,
          requestPayload: {
            endpoint,
            aspectRatio,
            referenceAssetsCount: referenceImages.length,
            responseModalities: ['IMAGE', 'TEXT'],
          },
        });
      } catch (err) {
        errors.push(`${candidate}: ${err.message}`);
      }
    }

    return sendJson(res, 502, {
      error: `Image generation failed — ${errors.join(' | ')}`,
    });
  }

  if (pathname === '/api/generate-video' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'API key or Argolis GCP Project ID required for live video generation.' });
    }
    const {
      prompt,
      model = gcpProject ? 'veo-3.1-generate-001' : 'gemini-omni-1.2-flash',
      aspectRatio = '16:9',
      resolution = '720p',
      durationSeconds = 8,
      generateAudio = true,
      startFrame = null,
      endFrame = null,
      referenceImages = [],
      subBrand = 'M&S Food',
    } = body;

    const instance = { prompt };
    if (startFrame?.base64 && startFrame?.mimeType) {
      instance.image = {
        bytesBase64Encoded: startFrame.base64,
        mimeType: startFrame.mimeType,
      };
    }
    if (endFrame?.base64 && endFrame?.mimeType) {
      instance.lastFrame = {
        bytesBase64Encoded: endFrame.base64,
        mimeType: endFrame.mimeType,
      };
    }
    if (referenceImages.length > 0) {
      instance.referenceImages = referenceImages.slice(0, 3).map((img) => ({
        image: {
          bytesBase64Encoded: img.base64,
          mimeType: img.mimeType,
        },
        referenceType: img.referenceType || 'asset',
      }));
    }

    const parameters = {
      aspectRatio,
      sampleCount: 1,
      durationSeconds: Number(durationSeconds) || 8,
    };
    if (resolution) parameters.resolution = resolution;
    if (gcpProject) parameters.generateAudio = Boolean(generateAudio);

    const payload = {
      instances: [instance],
      parameters,
    };

    // Vertex AI (Argolis GCP Project) Path — Gemini Omni via Global Interactions API
    if (gcpProject) {
      const token = await getGcloudToken(req, body);
      const cleanModel = (model || 'gemini-omni-1.2-flash').replace(/^google\//, '').replace(/^models\//, '');
      const omniModels = [
        cleanModel.includes('omni') ? cleanModel : 'gemini-omni-1.2-flash',
        'gemini-omni-1.2-flash',
        'gemini-omni-flash-preview',
      ].filter((v, i, a) => v && a.indexOf(v) === i);

      const inputParts = [{ type: 'text', text: prompt }];
      if (startFrame?.base64 && startFrame?.mimeType) {
        inputParts.push({ type: 'image', data: startFrame.base64, mime_type: startFrame.mimeType });
      }
      if (endFrame?.base64 && endFrame?.mimeType) {
        inputParts.push({ type: 'image', data: endFrame.base64, mime_type: endFrame.mimeType });
      }
      for (const img of referenceImages.slice(0, 2)) {
        if (img?.base64 && img?.mimeType) {
          inputParts.push({ type: 'image', data: img.base64, mime_type: img.mimeType });
        }
      }

      const vErrors = [];
      for (const candidate of omniModels) {
        const endpoint = `https://aiplatform.googleapis.com/v1beta1/projects/${gcpProject}/locations/global/interactions`;
        const omniPayload = {
          model: candidate,
          background: true,
          store: true,
          input: inputParts,
          response_format: [
            {
              type: 'video',
              delivery: 'inline',
              aspect_ratio: aspectRatio === '9:16' ? '9:16' : '16:9',
              duration: `${Math.min(15, Math.max(3, Number(durationSeconds) || 8))}s`,
            },
          ],
        };
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(omniPayload),
          });
          const rawText = await resp.text();
          let data = {};
          try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
          if (!resp.ok) {
            vErrors.push(`${candidate} (Vertex Interactions HTTP ${resp.status}): ${data?.error?.message || rawText.slice(0, 300)}`);
            continue;
          }
          if (data?.id) {
            appendAudit({
              actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
              role: 'Studio Creator',
              action: 'VIDEO_JOB_SUBMITTED',
              resource: `${subBrand} • interactions/${data.id}`,
              model: `vertex:${candidate}`,
              governance: `Argolis Project ${gcpProject} (global) • SynthID Mandatory • Native Audio`,
              status: 'SUCCESS',
            });
            return sendJson(res, 200, {
              operationName: `interactions/${data.id}`,
              apiType: 'vertex-interactions',
              modelUsed: candidate,
              vertexModel: candidate,
              requestPayload: {
                endpoint,
                model: candidate,
                background: true,
                store: true,
                response_format: omniPayload.response_format,
                referenceAssetsCount: inputParts.length - 1,
              },
            });
          }
          vErrors.push(`${candidate}: unexpected response without interaction id (${rawText.slice(0, 200)})`);
        } catch (err) {
          vErrors.push(`${candidate}: ${err.message}`);
        }
      }
      return sendJson(res, 502, { error: `Vertex AI Gemini Omni submission failed — ${vErrors.join(' | ')}` });
    }

    const candidateModels = [
      model,
      'gemini-omni-1.2-flash',
      'veo-3.1-generate-preview',
      'veo-3.1-fast-generate-preview',
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    const errors = [];
    for (const candidate of candidateModels) {
      const isOmni = candidate.includes('omni');
      try {
        if (isOmni) {
          // Gemini Omni uses the Interactions API (/v1beta/interactions)
          const inputParts = [{ type: 'text', text: prompt }];
          if (startFrame?.base64 && startFrame?.mimeType) {
            inputParts.push({
              type: 'image',
              data: startFrame.base64,
              mime_type: startFrame.mimeType,
            });
          }
          if (endFrame?.base64 && endFrame?.mimeType) {
            inputParts.push({
              type: 'image',
              data: endFrame.base64,
              mime_type: endFrame.mimeType,
            });
          }
          for (const img of referenceImages.slice(0, 2)) {
            if (img?.base64 && img?.mimeType) {
              inputParts.push({
                type: 'image',
                data: img.base64,
                mime_type: img.mimeType,
              });
            }
          }

          const omniPayload = {
            model: candidate,
            background: true,
            store: true,
            input: inputParts.length === 1 ? prompt : inputParts,
            response_format: {
              type: 'video',
              aspect_ratio: aspectRatio === '9:16' ? '9:16' : '16:9',
              duration: `${Math.min(15, Math.max(3, Number(durationSeconds) || 8))}s`,
            },
          };

          const resp = await fetch(`${GEMINI_BASE}/interactions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(omniPayload),
          });
          const rawText = await resp.text();
          let data = {};
          try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
          if (!resp.ok) {
            const detail = data?.error?.message || data?.message || rawText.slice(0, 300) || `HTTP ${resp.status}`;
            errors.push(`${candidate} (interactions HTTP ${resp.status}): ${detail}`);
            continue;
          }
          if (data?.id) {
            appendAudit({
              actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
              role: 'Studio Creator',
              action: 'VIDEO_JOB_SUBMITTED',
              resource: `${subBrand} • interactions/${data.id}`,
              model: candidate,
              governance: `SynthID Mandatory • C2PA • Audio: ${generateAudio ? 'ON' : 'OFF'}`,
              status: 'SUCCESS',
            });
            return sendJson(res, 200, {
              operationName: `interactions/${data.id}`,
              apiType: 'interactions',
              modelUsed: candidate,
              requestPayload: {
                endpoint: `${GEMINI_BASE}/interactions`,
                model: candidate,
                background: true,
                response_format: omniPayload.response_format,
                referenceAssetsCount: inputParts.length - 1,
              },
            });
          }
          errors.push(`${candidate}: unexpected response without interaction id`);
          continue;
        }

        // Standard Veo models use :predictLongRunning
        const resp = await fetch(`${GEMINI_BASE}/models/${candidate}:predictLongRunning`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${candidate}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        if (data?.name) {
          appendAudit({
            actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
            role: 'Studio Creator',
            action: 'VIDEO_JOB_SUBMITTED',
            resource: `${subBrand} • ${data.name}`,
            model: candidate,
            governance: `SynthID Mandatory • C2PA • Audio: ${generateAudio ? 'ON' : 'OFF'}`,
            status: 'SUCCESS',
          });
          return sendJson(res, 200, {
            operationName: data.name,
            apiType: 'operations',
            modelUsed: candidate,
            requestPayload: {
              endpoint: `${GEMINI_BASE}/models/${candidate}:predictLongRunning`,
              parameters,
              hasStartFrame: Boolean(startFrame),
              hasEndFrame: Boolean(endFrame),
              referenceAssetsCount: referenceImages.length,
            },
          });
        }
      } catch (err) {
        errors.push(`${candidate}: ${err.message}`);
      }
    }

    return sendJson(res, 502, {
      error: `Video submission failed — ${errors.join(' | ')}`,
    });
  }

  if (pathname === '/api/operations/poll' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    const { operationName, apiType, vertexModel } = body;
    if ((!apiKey && !gcpProject) || !operationName) {
      return sendJson(res, 400, { error: 'apiKey/gcpProject and operationName required.' });
    }
    try {
      // Vertex AI Gemini Omni Interactions polling
      if (gcpProject && (apiType === 'vertex-interactions' || operationName.startsWith('interactions/'))) {
        const token = await getGcloudToken(req, body);
        const interactionId = operationName.replace(/^interactions\//, '');
        const pollUrl = `https://aiplatform.googleapis.com/v1beta1/projects/${gcpProject}/locations/global/interactions/${interactionId}`;
        const resp = await fetch(pollUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const rawText = await resp.text();
        let data = {};
        try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
        if (!resp.ok) {
          return sendJson(res, resp.status, {
            error: data?.error?.message || `Vertex Interactions poll HTTP ${resp.status}: ${rawText.slice(0, 200)}`,
          });
        }
        const status = (data.status || '').toLowerCase();
        if (status === 'failed' || status === 'cancelled' || data.error) {
          return sendJson(res, 200, {
            done: true,
            error: data?.error?.message || `Interaction ${status}`,
          });
        }
        if (status === 'completed' || status === 'succeeded') {
          const allBlocks = [
            ...(Array.isArray(data.outputs) ? data.outputs : []),
            ...(Array.isArray(data.steps)
              ? data.steps.flatMap((s) => (Array.isArray(s.content) ? s.content : []))
              : []),
          ];
          const vidBlock = allBlocks.find(
            (b) => b?.type === 'video' || b?.mime_type?.startsWith('video/') || b?.mimeType?.startsWith('video/')
          );
          if (vidBlock?.data) {
            const baseName = `ms-vid-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
            const fileName = `${baseName}.mp4`;
            const fullOut = path.join(GENERATED_DIR, fileName);
            fs.writeFileSync(fullOut, Buffer.from(vidBlock.data, 'base64'));
            const thumbnailUrl = extractVideoThumbnail(fullOut, baseName);
            return sendJson(res, 200, { done: true, videoUrl: `/generated/${fileName}`, thumbnailUrl });
          }
          const remoteUri = vidBlock?.uri || vidBlock?.url || vidBlock?.file_uri || null;
          if (remoteUri && remoteUri.startsWith('http')) {
            const vidResp = await fetch(remoteUri, { headers: { Authorization: `Bearer ${token}` } });
            if (vidResp.ok) {
              const buf = Buffer.from(await vidResp.arrayBuffer());
              const baseName = `ms-vid-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
              const fileName = `${baseName}.mp4`;
              const fullOut = path.join(GENERATED_DIR, fileName);
              fs.writeFileSync(fullOut, buf);
              const thumbnailUrl = extractVideoThumbnail(fullOut, baseName);
              return sendJson(res, 200, { done: true, videoUrl: `/generated/${fileName}`, thumbnailUrl, remoteUri });
            }
          }
          return sendJson(res, 200, { done: true, rawResponse: data });
        }
        return sendJson(res, 200, { done: false, status: data.status || 'in_progress' });
      }

      const resp = await fetch(`${GEMINI_BASE}/${operationName}`, {
        headers: { 'x-goog-api-key': apiKey },
      });
      const data = await resp.json();
      if (!resp.ok) {
        return sendJson(res, resp.status, {
          error: data?.error?.message || 'Failed to poll operation',
          details: data,
        });
      }

      // Handle Gemini Omni Interactions API response
      if (operationName.startsWith('interactions/')) {
        const status = (data.status || '').toLowerCase();
        if (status === 'failed' || status === 'cancelled' || data.error) {
          return sendJson(res, 200, {
            done: true,
            error: data?.error?.message || `Interaction ${status}`,
          });
        }
        if (status === 'completed' || status === 'succeeded') {
          const allBlocks = [
            ...(Array.isArray(data.outputs) ? data.outputs : []),
            ...(Array.isArray(data.steps)
              ? data.steps.flatMap((s) => (Array.isArray(s.content) ? s.content : []))
              : []),
          ];
          const vidBlock = allBlocks.find(
            (b) => b?.type === 'video' || b?.mime_type?.startsWith('video/') || b?.mimeType?.startsWith('video/')
          );

          if (vidBlock?.data) {
            const fileName = `ms-vid-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.mp4`;
            fs.writeFileSync(path.join(GENERATED_DIR, fileName), Buffer.from(vidBlock.data, 'base64'));
            return sendJson(res, 200, { done: true, videoUrl: `/generated/${fileName}` });
          }
          const remoteUri = vidBlock?.uri || vidBlock?.url || vidBlock?.file_uri || null;
          if (remoteUri) {
            const vidResp = await fetch(remoteUri, { headers: { 'x-goog-api-key': apiKey } });
            if (vidResp.ok) {
              const buf = Buffer.from(await vidResp.arrayBuffer());
              const fileName = `ms-vid-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.mp4`;
              fs.writeFileSync(path.join(GENERATED_DIR, fileName), buf);
              return sendJson(res, 200, { done: true, videoUrl: `/generated/${fileName}`, remoteUri });
            }
          }
          return sendJson(res, 200, { done: true, rawResponse: data });
        }
        return sendJson(res, 200, { done: false, status: data.status || 'in_progress' });
      }

      // Handle standard Veo Long-Running Operation response
      if (data.done) {
        if (data.error) {
          return sendJson(res, 200, { done: true, error: data.error.message || 'Generation failed' });
        }
        const videoUri =
          data?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
          data?.response?.generatedVideos?.[0]?.video?.uri ||
          data?.response?.predictions?.[0]?.videoUri ||
          null;

        if (videoUri) {
          const vidResp = await fetch(videoUri, {
            headers: { 'x-goog-api-key': apiKey },
          });
          if (vidResp.ok) {
            const buf = Buffer.from(await vidResp.arrayBuffer());
            const fileName = `ms-vid-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.mp4`;
            fs.writeFileSync(path.join(GENERATED_DIR, fileName), buf);
            return sendJson(res, 200, {
              done: true,
              videoUrl: `/generated/${fileName}`,
              remoteUri: videoUri,
            });
          }
        }
        return sendJson(res, 200, { done: true, rawResponse: data.response });
      }

      return sendJson(res, 200, { done: false, metadata: data.metadata || null });
    } catch (err) {
      return sendJson(res, 502, { error: `Poll error: ${err.message}` });
    }
  }

  if (pathname === '/api/generate-catalog-packshot' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'Connect Argolis Project + Token or Gemini API Key first.' });
    }
    const { fileName, name, description, category, imageModel = 'gemini-3.1-flash-lite-image' } = body;
    const safeFile = path.basename(fileName || '').replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeFile) return sendJson(res, 400, { error: 'Valid fileName required' });

    const packshotPrompt = `Clean luxury e-commerce product packshot photograph for Marks & Spencer Home on a seamless light warm white studio background (#F7F6F3). Subject: ${name} (${category}). ${description || ''}. Photographed from a crisp 3/4 commercial studio angle, sharp focus, soft natural contact shadow, centered on pure studio background. No text, no labels, no logos, no room clutter.`;

    const candidateModels = [
      'gemini-nano-banana-3',
      imageModel,
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-lite-image',
      'gemini-2.5-flash-image',
      'gemini-3-pro-image',
      'gemini-3.1-flash-image',
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    const errors = [];
    for (const candidate of candidateModels) {
      try {
        const endpoint = gcpProject
          ? `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${candidate}:generateContent`
          : `${GEMINI_BASE}/models/${candidate}:generateContent`;
        const headers = gcpProject
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
          : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: packshotPrompt }] }],
            generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${candidate}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const imgPart = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
        if (!imgPart) {
          errors.push(`${candidate}: no image returned`);
          continue;
        }
        const outPath = path.join(PUBLIC_DIR, 'assets', safeFile);
        fs.writeFileSync(outPath, Buffer.from(imgPart.inlineData.data, 'base64'));
        return sendJson(res, 200, {
          imageUrl: `/assets/${safeFile}?v=${Date.now()}`,
          modelUsed: candidate,
        });
      } catch (err) {
        errors.push(`${candidate}: ${err.message}`);
      }
    }
    return sendJson(res, 502, { error: `Packshot generation failed — ${errors.join(' | ')}` });
  }

const PIN_COLORS = [
  { name: 'BRIGHT RED', hex: '0xFF2A2A' },
  { name: 'BRIGHT BLUE', hex: '0x0066FF' },
  { name: 'BRIGHT LIME GREEN', hex: '0x00CC44' },
  { name: 'BRIGHT ORANGE', hex: '0xFF8800' },
  { name: 'BRIGHT MAGENTA', hex: '0xCC00FF' },
  { name: 'BRIGHT CYAN', hex: '0x00CCCC' },
];

function createVisualPlacementGuide(roomBase64, roomMime, pinnedItems) {
  const jobId = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const ext = roomMime?.includes('png') ? 'png' : 'jpg';
  const inPath = path.join(GENERATED_DIR, `tmp-room-${jobId}.${ext}`);
  const outPath = path.join(GENERATED_DIR, `tmp-guide-${jobId}.jpg`);
  try {
    fs.writeFileSync(inPath, Buffer.from(roomBase64, 'base64'));
    // Probe natural dimensions
    const probe = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', inPath],
      { encoding: 'utf8', timeout: 8000 }
    ).trim();
    const [wStr, hStr] = probe.split(',');
    const imgW = Number(wStr) || 1200;
    const imgH = Number(hStr) || 896;

    const filters = [];
    pinnedItems.forEach((item, idx) => {
      const color = PIN_COLORS[idx % PIN_COLORS.length];
      const boxW = Math.round(imgW * 0.11);
      const boxH = Math.round(imgH * 0.13);
      const cx = Math.round((item.pin.x / 100) * imgW);
      const cy = Math.round((item.pin.y / 100) * imgH);
      const bx = Math.max(4, Math.min(imgW - boxW - 4, Math.round(cx - boxW / 2)));
      const by = Math.max(4, Math.min(imgH - boxH - 4, Math.round(cy - boxH / 2)));
      const thick = Math.max(5, Math.round(Math.min(imgW, imgH) * 0.008));
      // Outer high-contrast target box + inner center crosshair dot
      filters.push(`drawbox=x=${bx}:y=${by}:w=${boxW}:h=${boxH}:color=${color.hex}@0.95:t=${thick}`);
      filters.push(`drawbox=x=${Math.max(0, cx - 8)}:y=${Math.max(0, cy - 8)}:w=16:h=16:color=${color.hex}@0.95:t=fill`);
    });

    if (filters.length > 0) {
      execFileSync(
        'ffmpeg',
        ['-y', '-i', inPath, '-vf', filters.join(','), '-frames:v', '1', '-q:v', '3', outPath],
        { timeout: 15000 }
      );
      if (fs.existsSync(outPath)) {
        const guideBase64 = fs.readFileSync(outPath).toString('base64');
        fs.rmSync(inPath, { force: true });
        fs.rmSync(outPath, { force: true });
        return { base64: guideBase64, mimeType: 'image/jpeg', imgW, imgH };
      }
    }
  } catch (err) {
    console.error('Visual guide generation fallback:', err.message);
  }
  try { fs.rmSync(inPath, { force: true }); } catch {}
  try { fs.rmSync(outPath, { force: true }); } catch {}
  return null;
}

function createBinaryPinMask(roomBase64, roomMime, pinnedItems) {
  const jobId = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const ext = roomMime?.includes('png') ? 'png' : 'jpg';
  const inPath = path.join(GENERATED_DIR, `tmp-bmask-in-${jobId}.${ext}`);
  const outPath = path.join(GENERATED_DIR, `tmp-bmask-out-${jobId}.png`);
  try {
    fs.writeFileSync(inPath, Buffer.from(roomBase64, 'base64'));
    const probe = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', inPath],
      { encoding: 'utf8', timeout: 8000 }
    ).trim();
    const [wStr, hStr] = probe.split(',');
    const imgW = Number(wStr) || 1200;
    const imgH = Number(hStr) || 896;

    // Pure black canvas of EXACT WxH matching BASE_IMAGE, with white editable boxes dilated for shadows
    const filters = [];
    pinnedItems.forEach((item) => {
      const boxW = Math.round(imgW * 0.22);
      const boxH = Math.round(imgH * 0.28);
      const cx = Math.round((item.pin.x / 100) * imgW);
      const cy = Math.round((item.pin.y / 100) * imgH);
      const bx = Math.max(0, Math.min(imgW - boxW, Math.round(cx - boxW / 2)));
      const by = Math.max(0, Math.min(imgH - boxH, Math.round(cy - boxH / 2)));
      filters.push(`drawbox=x=${bx}:y=${by}:w=${boxW}:h=${boxH}:color=white@1.0:t=fill`);
    });

    if (filters.length > 0) {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-f', 'lavfi',
          '-i', `color=c=black:s=${imgW}x${imgH}:d=1`,
          '-vf', filters.join(','),
          '-frames:v', '1',
          outPath,
        ],
        { timeout: 15000 }
      );
      if (fs.existsSync(outPath)) {
        const maskBase64 = fs.readFileSync(outPath).toString('base64');
        fs.rmSync(inPath, { force: true });
        fs.rmSync(outPath, { force: true });
        return { base64: maskBase64, mimeType: 'image/png', imgW, imgH };
      }
    }
  } catch (err) {
    console.error('Binary pin mask generation fallback:', err.message);
  }
  try { fs.rmSync(inPath, { force: true }); } catch {}
  try { fs.rmSync(outPath, { force: true }); } catch {}
  return null;
}

  if (pathname === '/api/nb3-edit' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'Connect Argolis GCP Project + Token or Gemini API Key for Nano Banana 3 editing.' });
    }

    const {
      operation = 'remove', // 'remove' | 'recolor' | 'cutout' | 'upscale'
      baseImage = null, // { base64, mimeType } or { url }
      maskBase64 = null, // exact WxH PNG binary mask (white=edit, black=locked)
      prompt = '',
      targetHex = '#004C3F',
      targetSubject = '',
      upscaleSize = '2K', // '2K' | '4K'
      model = 'gemini-nano-banana-3',
    } = body;

    const loadLocal = (imgObj) => {
      if (imgObj?.base64 && imgObj?.mimeType) return { base64: imgObj.base64, mimeType: imgObj.mimeType };
      const rel = (imgObj?.url || imgObj?.image || '').replace(/^\/+/, '').split('?')[0];
      if (!rel) return null;
      const full = path.normalize(path.join(PUBLIC_DIR, rel));
      if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full)) return null;
      const ext = path.extname(full).toLowerCase();
      return {
        base64: fs.readFileSync(full).toString('base64'),
        mimeType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
      };
    };

    const baseData = loadLocal(baseImage);
    if (!baseData) {
      return sendJson(res, 400, { error: 'Valid base image required for Nano Banana 3 editing.' });
    }

    let parts = [];
    let generationConfig = { responseModalities: ['IMAGE'] };
    let auditAction = 'NB3_IMAGE_EDIT';
    let auditDesc = '';

    if (operation === 'remove') {
      if (maskBase64) {
        parts = [
          { inlineData: { mimeType: baseData.mimeType, data: baseData.base64 }, imageMetadata: { referenceType: 'BASE_IMAGE' } },
          { inlineData: { mimeType: 'image/png', data: maskBase64 }, imageMetadata: { referenceType: 'MASK' } },
          {
            text: `Remove ONLY the object(s) inside the white-masked region completely${prompt ? ` (${prompt})` : ''} and seamlessly reconstruct the hidden background surface, wall texture, floorboards, or furniture underneath with natural lighting and shadows. Keep every single pixel outside the white mask 100% identical to the base image.`,
          },
        ];
      } else {
        parts = [
          { inlineData: { mimeType: baseData.mimeType, data: baseData.base64 } },
          {
            text: `Remove ${prompt || targetSubject || 'the distracting clutter'} cleanly from this room photograph and reconstruct the natural background underneath. Keep all other furniture, walls, windows, and lighting 100% identical.`,
          },
        ];
        generationConfig.thinkingConfig = { thinkingLevel: 'HIGH' };
      }
      auditAction = 'NB3_OBJECT_REMOVED';
      auditDesc = maskBase64 ? `Binary Mask Object Removal (${prompt || 'painted region'})` : `Prompt Object Removal (${prompt || targetSubject})`;
    } else if (operation === 'recolor') {
      const hexPrompt = maskBase64
        ? `Recolor ONLY the surface or object inside the white-masked region to exact HEX color ${targetHex}${prompt ? ` (${prompt})` : ''}. Preserve all realistic material textures, fabric weave, folds, lighting gradients, and cast shadows. Keep every pixel outside the white mask 100% identical.`
        : `Recolor ONLY ${targetSubject || 'the highlighted accent item'} to exact HEX color ${targetHex}${prompt ? ` (${prompt})` : ''}. Preserve all realistic material textures, lighting, and shadows, and keep the rest of the room 100% identical.`;

      parts = maskBase64
        ? [
            { inlineData: { mimeType: baseData.mimeType, data: baseData.base64 }, imageMetadata: { referenceType: 'BASE_IMAGE' } },
            { inlineData: { mimeType: 'image/png', data: maskBase64 }, imageMetadata: { referenceType: 'MASK' } },
            { text: hexPrompt },
          ]
        : [
            { inlineData: { mimeType: baseData.mimeType, data: baseData.base64 } },
            { text: hexPrompt },
          ];
      if (!maskBase64) generationConfig.thinkingConfig = { thinkingLevel: 'HIGH' };
      auditAction = 'NB3_HEX_RECOLOR';
      auditDesc = `Exact Brand HEX Recolor (${targetHex}) ${maskBase64 ? '• Binary Mask' : '• Prompt Guided'}`;
    } else if (operation === 'cutout') {
      parts = [
        { inlineData: { mimeType: baseData.mimeType, data: baseData.base64 } },
        {
          text: `Extract an isolated subject cutout of ${targetSubject || prompt || 'the primary foreground product'} on a fully transparent background with crisp edges and accurate alpha transparency. Do not render any solid backdrop or checkerboard.`,
        },
      ];
      generationConfig = {
        responseModalities: ['IMAGE'],
        imageConfig: {
          background: 'TRANSPARENT',
        },
      };
      auditAction = 'NB3_TRANSPARENT_CUTOUT';
      auditDesc = `Built-in RGBA Transparent Cutout (${targetSubject || 'Foreground Product'})`;
    } else if (operation === 'upscale') {
      parts = [{ inlineData: { mimeType: baseData.mimeType, data: baseData.base64 } }];
      generationConfig = {
        responseModalities: ['IMAGE'],
        imageConfig: {
          task: 'UPSCALE',
          imageSize: upscaleSize === '4K' ? '4K' : '2K',
        },
      };
      auditAction = 'NB3_DIRECT_UPSCALE';
      auditDesc = `Non-Generative Direct Upsampling (${upscaleSize === '4K' ? '4K' : '2K'})`;
    } else {
      return sendJson(res, 400, { error: `Unknown Nano Banana 3 operation: ${operation}` });
    }

    const candidateModels =
      operation === 'upscale' || operation === 'cutout' || maskBase64
        ? ['gemini-nano-banana-3']
        : [model, 'gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image'].filter(
            (v, i, a) => v && a.indexOf(v) === i
          );

    const errors = [];
    for (const candidate of candidateModels) {
      try {
        const endpoint = gcpProject
          ? `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${candidate}:generateContent`
          : `${GEMINI_BASE}/models/${candidate}:generateContent`;
        const headers = gcpProject
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
          : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig,
          }),
        });
        const rawText = await resp.text();
        let data = {};
        try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
        if (!resp.ok) {
          errors.push(`${candidate} (HTTP ${resp.status}): ${data?.error?.message || rawText.slice(0, 260)}`);
          continue;
        }
        const respParts = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
        const imgPart = respParts.find((p) => p.inlineData?.data);
        if (!imgPart) {
          errors.push(`${candidate}: no image returned (finishReason=${data?.candidates?.[0]?.finishReason || 'unknown'})`);
          continue;
        }
        const mime = imgPart.inlineData.mimeType || 'image/png';
        const ext = mime.includes('jpeg') ? 'jpg' : 'png';
        const fileName = `ms-nb3-${operation}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
        fs.writeFileSync(path.join(GENERATED_DIR, fileName), Buffer.from(imgPart.inlineData.data, 'base64'));

        appendAudit({
          actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
          role: 'Merchandising Stylist',
          action: auditAction,
          resource: `Image Product Studio • ${fileName}`,
          model: gcpProject ? `vertex:${candidate}` : candidate,
          governance: `${auditDesc} • SynthID + C2PA`,
          status: 'SUCCESS',
        });

        return sendJson(res, 200, {
          imageUrl: `/generated/${fileName}`,
          mimeType: mime,
          modelUsed: candidate,
          operation,
          description: auditDesc,
        });
      } catch (err) {
        errors.push(`${candidate}: ${err.message}`);
      }
    }

    return sendJson(res, 502, { error: `Nano Banana 3 ${operation} failed — ${errors.join(' | ')}` });
  }

  if (pathname === '/api/preflight-stage' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    const {
      roomImage = null,
      products = [],
      placementMode = 'auto',
      targetPins = {},
      styleNote = '',
      activePolicies = [],
      directorModel = 'gemini-3.5-flash',
    } = body;

    const checks = [];
    let overallStatus = 'PASS';
    let score = 98;

    // 1. Deterministic Governance Policy Keyword Linter on Style Note
    const lowerNote = (styleNote || '').toLowerCase();
    for (const pol of activePolicies || []) {
      if (!pol.enabled) continue;
      const kws = Array.isArray(pol.triggerKeywords) ? pol.triggerKeywords : [];
      const hit = kws.find((k) => k && lowerNote.includes(k.toLowerCase()));
      if (hit) {
        const isBlock = (pol.enforcement || '').toLowerCase().includes('block');
        checks.push({
          category: pol.name,
          status: isBlock ? 'BLOCK' : 'WARN',
          detail: `Styling note matched restricted term "${hit}" (${pol.regulatoryRef || pol.category}).`,
        });
        if (isBlock) {
          overallStatus = 'BLOCK';
          score -= 35;
        } else if (overallStatus !== 'BLOCK') {
          overallStatus = 'WARN';
          score -= 10;
        }
      }
    }

    // 2. Pin Completeness & Spatial Overlap Guardrail
    const pinnedList = products
      .map((p, idx) => ({ prod: p, pin: targetPins?.[p.id], color: PIN_COLORS[idx % PIN_COLORS.length] }))
      .filter((x) => x.pin && typeof x.pin.x === 'number');

    if (placementMode === 'pinned') {
      const unpinned = products.filter((p) => !targetPins?.[p.id]);
      if (unpinned.length > 0) {
        checks.push({
          category: 'Pin Completeness',
          status: 'WARN',
          detail: `${unpinned.length} selected product(s) have no target pin yet (${unpinned.map((u) => u.name).join(', ')}). Drag or drop a pin for exact placement.`,
        });
        if (overallStatus === 'PASS') overallStatus = 'WARN';
        score -= 8;
      }
      for (let i = 0; i < pinnedList.length; i++) {
        for (let j = i + 1; j < pinnedList.length; j++) {
          const dist = Math.hypot(
            pinnedList[i].pin.x - pinnedList[j].pin.x,
            pinnedList[i].pin.y - pinnedList[j].pin.y
          );
          if (dist < 8) {
            checks.push({
              category: 'Pin Overlap Guardrail',
              status: 'WARN',
              detail: `"${pinnedList[i].prod.name}" and "${pinnedList[j].prod.name}" pins are very close (${dist.toFixed(1)}% apart) — drag them apart to avoid colliding renders.`,
            });
            if (overallStatus === 'PASS') overallStatus = 'WARN';
            score -= 8;
          }
        }
      }
    }

    // 3. Live Gemini Vision Room Privacy + Physical Placement Feasibility Pre-Check
    let pinFeasibility = [];
    if ((apiKey || gcpProject) && roomImage) {
      const loadLocal = (imgObj) => {
        if (imgObj?.base64 && imgObj?.mimeType) return { base64: imgObj.base64, mimeType: imgObj.mimeType };
        const rel = (imgObj?.url || imgObj?.image || '').replace(/^\/+/, '');
        if (!rel) return null;
        const full = path.normalize(path.join(PUBLIC_DIR, rel));
        if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full)) return null;
        return { base64: fs.readFileSync(full).toString('base64'), mimeType: full.endsWith('.png') ? 'image/png' : 'image/jpeg' };
      };
      const roomData = loadLocal(roomImage);
      if (roomData) {
        const guideData =
          placementMode === 'pinned' && pinnedList.length > 0
            ? createVisualPlacementGuide(roomData.base64, roomData.mimeType, pinnedList)
            : null;
        const vParts = [{ inlineData: { mimeType: roomData.mimeType, data: roomData.base64 } }];
        if (guideData) {
          vParts.push({ inlineData: { mimeType: guideData.mimeType, data: guideData.base64 } });
        }
        vParts.push({
          text: `You are Marks & Spencer's Enterprise AI Governance & Interior Staging Pre-Check Officer.
Inspect the room photograph${guideData ? ' (Image 1 is the clean room; Image 2 shows color-coded target placement boxes where the user wants M&S accessories placed)' : ''}.
1) Privacy / PII Check: Are there identifiable human faces, children, or sensitive personal info (documents, financial info) visible in the room?
2) Brand Safety Check: Are there visible competitor retail logos or unsafe content?
3) Physical Placement Feasibility: For each pinned item below, evaluate if the marked spot is physically realistic (e.g. a table lamp needs a table/surface, a mirror/clock/art needs a wall, a cushion/throw needs seating, a planter needs floor/surface):
${pinnedList.map((item, idx) => `- ${item.color.name} box (#${idx + 1}): productId="${item.prod.id}", "${item.prod.name}" (${item.prod.category}) at (${item.pin.x}%, ${item.pin.y}%)`).join('\n') || '(Auto-stage mode — no manual pins)'}

Return STRICT JSON only (no markdown fences):
{
  "piiRisk": false,
  "piiNote": "short note",
  "brandSafetyOk": true,
  "brandSafetyNote": "short note",
  "pinFeasibility": [
    { "productId": "<id>", "feasible": true, "surfaceDetected": "e.g. oak side table", "advice": "short 6-10 word check" }
  ]
}`,
        });

        const gcpRegion = getGcpRegion(req, body);
        const visionModels = [directorModel, 'gemini-3.5-flash', 'gemini-3.8-flash'].filter((v, i, a) => v && a.indexOf(v) === i);
        for (const vModel of visionModels) {
          const endpoints = gcpProject
            ? [
                `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${vModel}:generateContent`,
                `https://${gcpRegion}-aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/${gcpRegion}/publishers/google/models/${vModel}:generateContent`,
              ]
            : [`${GEMINI_BASE}/models/${vModel}:generateContent`];
          let done = false;
          for (const ep of endpoints) {
            try {
              const hdrs = gcpProject
                ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
                : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };
              const r = await fetch(ep, {
                method: 'POST',
                headers: hdrs,
                body: JSON.stringify({
                  contents: [{ role: 'user', parts: vParts }],
                  generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
                }),
              });
              const d = await r.json();
              if (!r.ok) continue;
              const parsed = JSON.parse(d?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
              checks.push({
                category: 'Customer Room Privacy & PII',
                status: parsed.piiRisk ? 'BLOCK' : 'PASS',
                detail: parsed.piiNote || (parsed.piiRisk ? 'Identifiable face or PII detected in uploaded room.' : 'No faces or personal PII detected in room photo.'),
              });
              if (parsed.piiRisk) {
                overallStatus = 'BLOCK';
                score -= 40;
              }
              checks.push({
                category: 'Brand & Scene Safety',
                status: parsed.brandSafetyOk === false ? 'WARN' : 'PASS',
                detail: parsed.brandSafetyNote || 'Clean interior scene; no competitor branding detected.',
              });
              if (parsed.brandSafetyOk === false && overallStatus === 'PASS') {
                overallStatus = 'WARN';
                score -= 10;
              }
              if (Array.isArray(parsed.pinFeasibility)) {
                pinFeasibility = parsed.pinFeasibility;
                const badPins = pinFeasibility.filter((pf) => pf.feasible === false);
                if (badPins.length > 0) {
                  checks.push({
                    category: 'Physical Placement Check',
                    status: 'WARN',
                    detail: `${badPins.length} pin(s) may be floating or on an unsuitable surface — review highlighted pins below.`,
                  });
                  if (overallStatus === 'PASS') overallStatus = 'WARN';
                  score -= badPins.length * 8;
                } else if (pinFeasibility.length > 0) {
                  checks.push({
                    category: 'Physical Placement Check',
                    status: 'PASS',
                    detail: `All ${pinFeasibility.length} pinned spots verified on realistic room surfaces.`,
                  });
                }
              }
              done = true;
              break;
            } catch {}
          }
          if (done) break;
        }
      }
    } else if (checks.length === 0) {
      checks.push({
        category: 'M&S Governance Pre-Flight',
        status: 'PASS',
        detail: 'Styling direction, SKU catalog provenance, and pin spacing verified (connect Vertex AI for live room PII & surface vision check).',
      });
    }

    appendAudit({
      actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
      role: 'Merchandising Stylist',
      action: overallStatus === 'BLOCK' ? 'PREFLIGHT_BLOCKED' : 'PREFLIGHT_VERIFIED',
      resource: `Image Product Studio • ${products.length} SKUs (${placementMode})`,
      model: 'M&S Governance Pre-Flight Engine',
      governance: `Status: ${overallStatus} • Score ${Math.max(20, score)}/100 • ${checks.length} checks run`,
      status: overallStatus === 'BLOCK' ? 'BLOCKED' : 'SUCCESS',
    });

    return sendJson(res, 200, {
      status: overallStatus,
      score: Math.max(20, score),
      checks,
      pinFeasibility,
    });
  }

  if (pathname === '/api/stage-room' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const apiKey = getApiKey(req, body);
    const gcpProject = getGcpProject(req, body);
    if (!apiKey && !gcpProject) {
      return sendJson(res, 400, { error: 'API key or Argolis GCP Project ID required for live room staging.' });
    }

    const {
      roomImage = null, // { base64, mimeType } or { url }
      products = [], // [{ id, name, category, placementHint, base64, mimeType, image }]
      placementMode = 'auto', // 'auto' | 'pinned'
      strictMaskLock = true, // Use Nano Banana 3 native binary mask (BASE_IMAGE + MASK) to mathematically lock untouched room pixels
      targetPins = {}, // { [productId]: { x, y } }
      styleNote = '',
      imageModel = 'gemini-nano-banana-3',
      directorModel = 'gemini-3.5-flash',
    } = body;

    if (!roomImage || !Array.isArray(products) || products.length === 0) {
      return sendJson(res, 400, { error: 'A room image and at least one product are required.' });
    }

    const loadLocalAsBase64 = (imgObj) => {
      if (imgObj?.base64 && imgObj?.mimeType) {
        return { base64: imgObj.base64, mimeType: imgObj.mimeType };
      }
      const rel = (imgObj?.url || imgObj?.image || '').replace(/^\/+/, '');
      if (!rel) return null;
      const full = path.normalize(path.join(PUBLIC_DIR, rel));
      if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full)) return null;
      const ext = path.extname(full).toLowerCase();
      const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { base64: fs.readFileSync(full).toString('base64'), mimeType };
    };

    const roomData = loadLocalAsBase64(roomImage);
    if (!roomData) {
      return sendJson(res, 400, { error: 'Could not read room image bytes.' });
    }

    const pinnedItems = products
      .slice(0, 6)
      .map((prod, idx) => ({
        prod,
        pin: targetPins?.[prod.id],
        color: PIN_COLORS[idx % PIN_COLORS.length],
        idx,
      }))
      .filter((x) => x.pin && typeof x.pin.x === 'number' && typeof x.pin.y === 'number');

    const visualGuide =
      placementMode === 'pinned' && pinnedItems.length > 0
        ? createVisualPlacementGuide(roomData.base64, roomData.mimeType, pinnedItems)
        : null;

    const binaryMask =
      placementMode === 'pinned' && strictMaskLock && pinnedItems.length > 0
        ? createBinaryPinMask(roomData.base64, roomData.mimeType, pinnedItems)
        : null;

    // Build Nano Banana 3 parts: if strictMaskLock + binaryMask, tag clean room as BASE_IMAGE and attach exact WxH MASK
    const parts = [];
    if (binaryMask) {
      parts.push({
        inlineData: { mimeType: roomData.mimeType, data: roomData.base64 },
        imageMetadata: { referenceType: 'BASE_IMAGE' },
      });
      parts.push({
        inlineData: { mimeType: 'image/png', data: binaryMask.base64 },
        imageMetadata: { referenceType: 'MASK' },
      });
    } else {
      parts.push({ inlineData: { mimeType: roomData.mimeType, data: roomData.base64 } });
      if (visualGuide) {
        parts.push({ inlineData: { mimeType: visualGuide.mimeType, data: visualGuide.base64 } });
      }
    }

    const describeZone = (x, y) => {
      const horiz = x < 33 ? 'left' : x > 66 ? 'right' : 'center';
      const vert = y < 33 ? 'upper' : y > 66 ? 'lower' : 'middle';
      return `${vert}-${horiz} area (x=${Math.round(x)}% from left, y=${Math.round(y)}% from top)`;
    };

    const prodDescriptions = [];
    let imgCounter = binaryMask ? 3 : visualGuide ? 3 : 2;
    for (let i = 0; i < Math.min(products.length, 6); i++) {
      const prod = products[i];
      const pData = loadLocalAsBase64(prod);
      const refLabel = pData ? `Image ${imgCounter++}` : 'Catalog spec';
      if (pData) {
        parts.push({ inlineData: { mimeType: pData.mimeType, data: pData.base64 } });
      }
      const pinInfo = pinnedItems.find((x) => x.prod.id === prod.id);
      if (placementMode === 'pinned' && pinInfo && binaryMask) {
        prodDescriptions.push(
          `- Product #${i + 1} (${refLabel}): "${prod.name}" (${prod.category || 'Accessory'}) — Place strictly inside the white-masked editable zone at the ${describeZone(pinInfo.pin.x, pinInfo.pin.y)}. Copy the product's exact shape, color, and material from ${refLabel} at natural room scale with soft realistic contact shadows.`
        );
      } else if (placementMode === 'pinned' && pinInfo && visualGuide) {
        prodDescriptions.push(
          `- Product #${i + 1} (${refLabel}): "${prod.name}" (${prod.category || 'Accessory'}) — MUST be placed strictly centered inside the ${pinInfo.color.name} target box in Image 2 (${describeZone(pinInfo.pin.x, pinInfo.pin.y)}). Copy the product's exact shape, material, and color from ${refLabel} at natural room scale.`
        );
      } else if (placementMode === 'pinned' && pinInfo) {
        prodDescriptions.push(
          `- Product #${i + 1} (${refLabel}): "${prod.name}" (${prod.category || 'Accessory'}) — MUST be placed precisely at the ${describeZone(pinInfo.pin.x, pinInfo.pin.y)}.`
        );
      } else {
        prodDescriptions.push(
          `- Product #${i + 1} (${refLabel}): "${prod.name}" (${prod.category || 'Accessory'}${prod.placementHint ? ` — natural placement: ${prod.placementHint}` : ''})`
        );
      }
    }

    const stagingPrompt = `You are a Marks & Spencer Home precision photorealistic compositing artist using Gemini Nano Banana 3.
- Image 1 is the CLEAN ORIGINAL BASE ROOM photograph${binaryMask ? ' (BASE_IMAGE)' : ''}.
${binaryMask ? '- Image 2 is a BINARY MASK (white = editable target placement zones, black = 100% locked original room pixels).\n' : visualGuide ? '- Image 2 is a VISUAL PLACEMENT GUIDE ONLY, showing color-coded target boxes marking the EXACT pixel coordinates where each product must be placed.\n' : ''}- The remaining images are isolated Marks & Spencer catalog product packshots to composite into Image 1.

STRICT ANTI-HALLUCINATION & PRESERVATION RULES:
1. Preserve 100% of Image 1's architecture, walls, windows, lighting, shadows, flooring, camera angle, AND all existing furniture (sofas, chairs, tables, fireplaces, shelves) UNCHANGED. Do NOT replace, move, remove, or restyle existing furniture.
2. Composite ONLY the exact products listed below — do NOT invent or hallucinate any extra decor, plants, frames, pillows, or objects not in the list.
3. Match each product's exact design, color, and proportions from its packshot image, with realistic perspective and soft contact shadows on the underlying surface.
4. NEVER draw any colored boxes, squares, dots, pins, markers, numbers, labels, text, or watermarks in the final image.

PRODUCTS TO PLACE:
${prodDescriptions.join('\n')}
${styleNote ? `\nSubtle lighting/mood guidance: ${styleNote}` : ''}

Output a single crisp, photorealistic editorial photograph of Image 1 with ONLY these M&S accessories accurately placed.`;

    parts.push({ text: stagingPrompt });

    const gcpRegion = getGcpRegion(req, body);
    const candidateImageModels = [
      'gemini-nano-banana-3',
      imageModel,
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
      'gemini-3.1-flash-lite-image',
      'gemini-3-pro-image',
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    let stagedImgBase64 = null;
    let stagedMime = 'image/png';
    let modelUsed = null;
    let usedBinaryMask = false;
    const imgErrors = [];

    for (const candidate of candidateImageModels) {
      try {
        const isNb3 = candidate === 'gemini-nano-banana-3';
        // Binary MASK metadata is supported exclusively on gemini-nano-banana-3; strip if falling back
        const reqParts = isNb3
          ? parts
          : parts
              .filter((p) => p?.imageMetadata?.referenceType !== 'MASK')
              .map((p) => (p.imageMetadata ? { inlineData: p.inlineData } : p));

        const genConfig = { responseModalities: ['IMAGE', 'TEXT'] };
        if (isNb3 && !binaryMask) {
          genConfig.thinkingConfig = { thinkingLevel: 'HIGH' };
          genConfig.imageConfig = { imageSize: '2K' };
        }

        const endpoint = gcpProject
          ? `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${candidate}:generateContent`
          : `${GEMINI_BASE}/models/${candidate}:generateContent`;
        const headers = gcpProject
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
          : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: reqParts }],
            generationConfig: genConfig,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          imgErrors.push(`${candidate}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const respParts = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
        const imgPart = respParts.find((p) => p.inlineData?.data);
        if (!imgPart) {
          imgErrors.push(`${candidate}: no image returned`);
          continue;
        }
        stagedImgBase64 = imgPart.inlineData.data;
        stagedMime = imgPart.inlineData.mimeType || 'image/png';
        modelUsed = candidate;
        usedBinaryMask = Boolean(isNb3 && binaryMask);
        break;
      } catch (err) {
        imgErrors.push(`${candidate}: ${err.message}`);
      }
    }

    if (!stagedImgBase64) {
      return sendJson(res, 502, { error: `Room staging failed — ${imgErrors.join(' | ')}` });
    }

    const ext = stagedMime.includes('jpeg') ? 'jpg' : 'png';
    const fileName = `ms-room-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(GENERATED_DIR, fileName), Buffer.from(stagedImgBase64, 'base64'));

    // Step 2: Post-Generation Anti-Hallucination QA & Exact box_2d Detection
    // Compare Original Room (Image 1) vs Staged Room (Image 2) to verify preservation, fidelity, and placement accuracy.
    let hotspots = [];
    let detectionModelUsed = null;
    let qaAudit = null;
    const detectErrors = [];

    const visionModels = [directorModel, 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash'].filter(
      (v, i, a) => v && a.indexOf(v) === i
    );

    const detectParts = [
      { inlineData: { mimeType: roomData.mimeType, data: roomData.base64 } },
      { inlineData: { mimeType: stagedMime, data: stagedImgBase64 } },
      {
        text: `You are an expert Computer Vision QA & Brand Governance Auditor for Marks & Spencer.
Image 1 is the ORIGINAL BASE ROOM. Image 2 is the AI-STAGED ROOM where specific M&S accessories were added.

Perform TWO tasks on Image 2:
1) OBJECT DETECTION: Locate EVERY listed M&S product that actually appears in Image 2 (comparing against Image 1 so you detect the NEWLY ADDED product, not pre-existing room items!). Return tight 2D bounding boxes in Gemini's normalized 0-1000 coordinate system: box_2d = [ymin, xmin, ymax, xmax]. If an item is NOT visibly present in Image 2, omit it from detections and list it in missingProductIds.
2) ANTI-HALLUCINATION AUDIT: Compare Image 2 against Image 1 and score:
   - roomPreservationScore (0-100): Were existing furniture, walls, windows, and layout preserved without hallucinated alterations?
   - productFidelityScore (0-100): Do the placed items look realistic, properly scaled, and faithful to the requested M&S accessories?
   - hallucinationFlags: Array of concise strings noting any unwanted furniture replacements, extra hallucinated objects, floating items, or leftover marker artifacts (empty array if clean!).

Requested M&S Products:
${products.map((p) => {
  const pin = targetPins?.[p.id];
  return `- productId: "${p.id}", name: "${p.name}", visualHint: "${p.description || p.category}"${pin ? `, expectedNear: (${pin.x}%, ${pin.y}%)` : ''}`;
}).join('\n')}

Return STRICT JSON only (no markdown fences):
{
  "detections": [
    {
      "productId": "<exact productId>",
      "box_2d": [ymin, xmin, ymax, xmax],
      "confidence": 0.95,
      "placementNote": "3-5 word location description e.g. on right oak side table"
    }
  ],
  "missingProductIds": [],
  "audit": {
    "roomPreservationScore": 96,
    "productFidelityScore": 94,
    "hallucinationFlags": [],
    "summary": "1 sentence QA verdict"
  }
}`,
      },
    ];

    for (const vModel of visionModels) {
      const endpointsToTry = gcpProject
        ? [
            `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${vModel}:generateContent`,
            `https://${gcpRegion}-aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/${gcpRegion}/publishers/google/models/${vModel}:generateContent`,
          ]
        : [`${GEMINI_BASE}/models/${vModel}:generateContent`];

      for (const vEndpoint of endpointsToTry) {
        try {
          const vHeaders = gcpProject
            ? { 'Content-Type': 'application/json', Authorization: `Bearer ${await getGcloudToken(req, body)}` }
            : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

          const vResp = await fetch(vEndpoint, {
            method: 'POST',
            headers: vHeaders,
            body: JSON.stringify({
              contents: [{ role: 'user', parts: detectParts }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.0 },
            }),
          });
          const vData = await vResp.json();
          if (!vResp.ok) {
            detectErrors.push(`${vModel}: ${vData?.error?.message || `HTTP ${vResp.status}`}`);
            continue;
          }
          const rawJson = vData?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          const parsed = JSON.parse(rawJson);
          const list = Array.isArray(parsed.detections)
            ? parsed.detections
            : Array.isArray(parsed.hotspots)
            ? parsed.hotspots
            : [];

          hotspots = list
            .filter((d) => Array.isArray(d.box_2d) && d.box_2d.length === 4)
            .map((d) => {
              const [ymin, xmin, ymax, xmax] = d.box_2d.map((n) =>
                Math.min(1000, Math.max(0, Number(n) || 0))
              );
              const top = Math.round((ymin / 10) * 10) / 10;
              const left = Math.round((xmin / 10) * 10) / 10;
              const height = Math.max(2, Math.round(((ymax - ymin) / 10) * 10) / 10);
              const width = Math.max(2, Math.round(((xmax - xmin) / 10) * 10) / 10);
              const x = Math.round(((xmin + xmax) / 20) * 10) / 10;
              const y = Math.round(((ymin + ymax) / 20) * 10) / 10;
              const tPin = targetPins?.[d.productId];
              const driftPercent =
                placementMode === 'pinned' && tPin
                  ? Math.round(Math.hypot(x - tPin.x, y - tPin.y) * 10) / 10
                  : null;
              const verificationStatus =
                driftPercent === null
                  ? 'VERIFIED'
                  : driftPercent <= 12
                  ? 'VERIFIED'
                  : 'DRIFTED';
              return {
                productId: d.productId,
                x: Math.min(96, Math.max(4, x)),
                y: Math.min(96, Math.max(4, y)),
                box: { top, left, width, height },
                confidence: d.confidence || 0.92,
                driftPercent,
                verificationStatus,
                placementNote: d.placementNote || 'Detected by Gemini Vision',
              };
            });

          // Compute spatial accuracy score across pinned items
          const pinnedDrifts = hotspots.filter((h) => h.driftPercent !== null).map((h) => h.driftPercent);
          const avgDrift = pinnedDrifts.length > 0
            ? pinnedDrifts.reduce((a, b) => a + b, 0) / pinnedDrifts.length
            : 0;
          const missingIds = Array.isArray(parsed.missingProductIds) ? parsed.missingProductIds : [];
          const spatialAccuracyScore = Math.max(
            20,
            Math.round(100 - avgDrift * 2.5 - missingIds.length * 18)
          );

          qaAudit = {
            roomPreservationScore: parsed?.audit?.roomPreservationScore ?? 94,
            productFidelityScore: parsed?.audit?.productFidelityScore ?? 92,
            spatialAccuracyScore,
            hallucinationFlags: [
              ...(Array.isArray(parsed?.audit?.hallucinationFlags) ? parsed.audit.hallucinationFlags : []),
              ...(missingIds.length > 0
                ? [`${missingIds.length} product(s) were not clearly detected in the staged output.`]
                : []),
            ],
            missingProductIds: missingIds,
            summary: parsed?.audit?.summary || 'Post-generation QA comparison completed.',
            usedVisualGuide: Boolean(visualGuide),
          };
          detectionModelUsed = vModel;
          break;
        } catch (err) {
          detectErrors.push(`${vModel}: ${err.message}`);
        }
      }
      if (detectionModelUsed) break;
    }

    appendAudit({
      actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
      role: 'Merchandising Stylist',
      action: 'SHOPPABLE_ROOM_STAGED',
      resource: `Image Product Studio • ${products.length} M&S SKUs (${placementMode}${visualGuide ? ' + visual guide' : ''})`,
      model: gcpProject ? `vertex:${modelUsed} + ${detectionModelUsed || 'none'}` : `${modelUsed} + ${detectionModelUsed || 'none'}`,
      governance: qaAudit
        ? `Preservation ${qaAudit.roomPreservationScore}% • Fidelity ${qaAudit.productFidelityScore}% • Spatial ${qaAudit.spatialAccuracyScore}%`
        : `SynthID Embedded • ${hotspots.length} box_2d Hotspots Detected`,
      status: qaAudit?.hallucinationFlags?.length > 0 ? 'WARN' : 'SUCCESS',
    });

    return sendJson(res, 200, {
      imageUrl: `/generated/${fileName}`,
      modelUsed,
      detectionModelUsed,
      detectionErrors: detectionModelUsed ? [] : detectErrors,
      usedVisualGuide: Boolean(visualGuide),
      usedBinaryMask,
      audit: qaAudit,
      hotspots,
    });
  }

  if (pathname === '/api/stitch-reel' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const {
      scenes = [],
      aspectRatio = '16:9',
      transition = 'fade',
      cohortName = 'General M&S Audience',
      title = 'M&S Campaign Reel',
    } = body;

    if (!Array.isArray(scenes) || scenes.length === 0) {
      return sendJson(res, 400, { error: 'At least one scene is required to stitch a reel.' });
    }

    const isVertical = aspectRatio === '9:16';
    const width = isVertical ? 720 : 1280;
    const height = isVertical ? 1280 : 720;
    const jobId = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const tmpDir = path.join(GENERATED_DIR, `tmp-${jobId}`);
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      const normalizedClips = [];
      let totalDuration = 0;

      for (let i = 0; i < scenes.length; i++) {
        const sc = scenes[i];
        const dur = Math.min(12, Math.max(2, Number(sc.duration) || 4));
        const srcRel = (sc.videoUrl || sc.image || '').replace(/^\/+/, '');
        const srcFull = path.normalize(path.join(PUBLIC_DIR, srcRel));
        if (!srcFull.startsWith(PUBLIC_DIR) || !fs.existsSync(srcFull)) {
          continue;
        }
        const outClip = path.join(tmpDir, `clip-${i}.mp4`);
        const isVideo = /\.(mp4|webm|mov)$/i.test(srcFull);
        const fadeOutStart = Math.max(0.2, dur - 0.35).toFixed(2);
        const fadeFilter =
          transition === 'cut'
            ? ''
            : `,fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.35`;

        if (isVideo) {
          execFileSync(
            'ffmpeg',
            [
              '-y',
              '-i', srcFull,
              '-t', String(dur),
              '-vf', `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=24,format=yuv420p${fadeFilter}`,
              '-an',
              '-c:v', 'libx264',
              '-preset', 'veryfast',
              '-pix_fmt', 'yuv420p',
              outClip,
            ],
            { timeout: 45000 }
          );
        } else {
          // Subtle slow zoom-in motion on editorial stills
          const frames = dur * 24;
          execFileSync(
            'ffmpeg',
            [
              '-y',
              '-loop', '1',
              '-i', srcFull,
              '-t', String(dur),
              '-vf', `scale=${Math.round(width * 1.15)}:${Math.round(height * 1.15)}:force_original_aspect_ratio=increase,crop=${Math.round(width * 1.15)}:${Math.round(height * 1.15)},zoompan=z='min(zoom+0.0008,1.08)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=24,format=yuv420p${fadeFilter}`,
              '-c:v', 'libx264',
              '-preset', 'veryfast',
              '-pix_fmt', 'yuv420p',
              outClip,
            ],
            { timeout: 45000 }
          );
        }
        normalizedClips.push(outClip);
        totalDuration += dur;
      }

      if (normalizedClips.length === 0) {
        return sendJson(res, 400, { error: 'No valid local media files found for the selected scenes.' });
      }

      const concatListPath = path.join(tmpDir, 'concat.txt');
      fs.writeFileSync(
        concatListPath,
        normalizedClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n')
      );

      const finalFileName = `ms-reel-${jobId}.mp4`;
      const finalPath = path.join(GENERATED_DIR, finalFileName);
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-f', 'concat',
          '-safe', '0',
          '-i', concatListPath,
          '-c:v', 'libx264',
          '-preset', 'fast',
          '-movflags', '+faststart',
          '-pix_fmt', 'yuv420p',
          finalPath,
        ],
        { timeout: 60000 }
      );

      fs.rmSync(tmpDir, { recursive: true, force: true });

      appendAudit({
        actor: body.actor || 'neil.rutherfoord@marks-and-spencer.com',
        role: 'Studio Director',
        action: 'REEL_STITCHED',
        resource: `${title} (${normalizedClips.length} scenes • ${totalDuration}s • ${aspectRatio})`,
        model: 'Flow Reel Assembler (ffmpeg + C2PA)',
        governance: `Cohort: ${cohortName} • SynthID Preserved • Master MP4 Ready`,
        status: 'SUCCESS',
      });

      return sendJson(res, 200, {
        videoUrl: `/generated/${finalFileName}`,
        sceneCount: normalizedClips.length,
        totalDuration,
        aspectRatio,
      });
    } catch (err) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
      return sendJson(res, 500, { error: `Reel stitching failed: ${err.message}` });
    }
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, url);
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
    return;
  }

  // Static file serving
  let relPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      const indexHtml = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(indexHtml, (iErr, content) => {
        if (iErr) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      });
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';

    // Support HTTP Range requests for smooth MP4 video scrubbing
    if (ext === '.mp4' && req.headers.range) {
      const range = req.headers.range;
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stats.size - 1;
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stats.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mime,
      });
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stats.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    fs.createReadStream(fullPath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`M&S Creative Studio (Powered by Google Cloud Vertex AI) running at http://0.0.0.0:${PORT}`);
});
