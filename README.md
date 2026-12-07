# M&S Creative Studio — Powered by Google Flow Enterprise

A zero-dependency Node.js + React enterprise creative content studio concept demonstrating **Google Flow Enterprise**, **Gemini Omni 1.2 Flash** (Global Interactions API), **Gemini Image Generation**, **Gemini Vision (`box_2d`) Shoppable Room Staging**, **Sparks CRM Cohort Targeting**, and **Enterprise Brand Governance**.

> **Demo Disclaimer:** All customer figures, Sparks cohort metrics, campaign IDs, audit entries, and user personas included in `public/data.js` and `server.mjs` are synthetic demo data created for concept demonstration purposes only.

---

## Key Capabilities

1. **Flow Studio (`gemini-omni-1.2-flash` + `gemini-3.1-flash-image`)**
   - Sub-brand creative DNA switching (*M&S Food*, *Autograph*, *Per Una*, *Goodmove*, *M&S Home*).
   - **M&S Brand Director (`POST /api/enhance-prompt`)**: Rewrites creative briefs with brand tone, cinematography, active governance policies, and Sparks CRM cohort context.
   - **Sequenced Reel Builder & Server-Side MP4 Stitcher (`POST /api/stitch-reel`)**: Reorder scenes, preview sequences, and stitch mixed MP4 clips + stills into a single downloadable H.264 `.mp4` via `ffmpeg`.
2. **Image Product Studio (Shoppable Room Staging & Hotspots)**
   - Upload any room photo, inspect 10 isolated white-background room accessories in a full-size zoom lightbox, and choose **Auto-Stage** or **Pin-to-Place** (direct drag-and-drop color-coded markers).
   - **Visual Placement Guide Grounding**: Backend renders color-coded target boxes onto a temporary guide image via `ffmpeg` to prevent spatial drift and furniture hallucination.
   - **Two-Stage Governance & Anti-Hallucination QA**:
     - `POST /api/preflight-stage`: Privacy/PII check, brand safety, policy keywords, pin overlap, and physical surface feasibility.
     - `POST /api/stage-room`: Stages accessories while locking existing furniture, detects `box_2d` coordinates, computes target-vs-detected drift, and scores Room Preservation, Product Fidelity, and Spatial Accuracy.
   - Live **Spatial Telemetry & Hotspots** panel with real-time cursor `X/Y (%)` & pixel readout, drag-to-move pins, and M&S.com / Adobe AEM JSON export.
3. **Sparks CRM & Cohort Targeting**
   - Pre-built loyalty segments that auto-load cohort-specific aspect ratios, guardrails, and multi-scene storyboards directly into Flow Studio.
4. **Editable Governance & Gemini Governance Architect (`POST /api/draft-governance-rule`)**
   - Create/edit enterprise rules (UK ASA/HFSS, CMA Green Claims, Likeness, SynthID, C2PA, Tenant Isolation) and use Gemini to flesh out regulatory references, operational definitions, pre-flight trigger keywords, and negative prompt injections with immediate closed-loop enforcement.
5. **Enterprise Approvals, Cloud IAM & Spend Caps**
   - Multi-stage sign-off queue (`Creative Director` → `Legal/ASA` → `Bynder DAM`), departmental Vertex AI spend caps, time-boxed external agency seats, and live Cloud Logging audit trail.

---

## Quick Start (Local)

### Prerequisites
- **Node.js 20+** (zero `npm install` dependencies required)
- **ffmpeg / ffprobe** (for reel stitching, MP4 thumbnail extraction, and visual placement guides)
- **Google Cloud Vertex AI project** (e.g. Argolis) with Vertex AI API enabled, **or** a Gemini API key

### Run Locally
```bash
cp .env.example .env
npm start
# Opens on http://localhost:3084
```

### Connecting Live Vertex AI / Gemini Models
Click **Demo Mode • Connect API Key** in the top-right header:
- **Option A (Vertex AI / Argolis — Recommended):** Enter your GCP Project ID, select region (default `europe-west2`; Gemini Omni & Gemini Image use `global`), and paste an OAuth token from `gcloud auth print-access-token` (or leave blank if `gcloud` is authenticated locally).
- **Option B (Gemini API Key):** Paste an AI Studio key and click **Verify & Discover**.

---

## Deploy to Google Cloud Run

```bash
gcloud run deploy ms-flow-creative-studio \
  --source . \
  --region europe-west2 \
  --allow-unauthenticated
```

*(Ensure the Cloud Run service account has `roles/aiplatform.user` if using ADC without manual OAuth tokens.)*

---

## Project Structure

```text
├── server.mjs           # Zero-dependency Node.js HTTP server, Vertex/Gemini proxy, ffmpeg stitcher & visual guide builder
├── package.json         # Scripts & Node engine metadata
├── Dockerfile           # Cloud Run container (Node 22 + ffmpeg)
├── .env.example         # Environment variable template
├── .gitignore           # Excludes runtime generated media, audit logs & secrets
└── public/
    ├── index.html       # Entry shell (Tailwind CDN, React 18, Lucide, Google Fonts)
    ├── styles.css       # M&S editorial typography & micro-interaction styles
    ├── data.js          # Synthetic demo dataset, Sparks cohorts, accessory catalog & policies
    ├── app.jsx          # Full React SPA (6 workspace tabs + modals)
    └── assets/          # Editorial campaign photography & 10 white-background accessory packshots
```
