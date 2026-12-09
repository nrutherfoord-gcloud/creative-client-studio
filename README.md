# M&S Creative Studio — Powered by Google Cloud Vertex AI

A zero-dependency Node.js + React enterprise creative content studio concept built directly on **Google Cloud Vertex AI** using the **same underlying model stack that powers Google Flow Enterprise**: **Gemini Omni 1.2 Flash** (Global Interactions API), **Gemini Nano Banana 3** (Global binary mask editing, object removal, HEX recolor, RGBA cutouts & 2K/4K upsampling), and **Gemini 3.5 Flash** (Brand Director, Governance Architect & `box_2d` QA).

> **Architecture Note (Buy vs. Build):** Google Flow Enterprise (`flow.cloud.google.com`) is a turnkey Google-managed creative application rather than a public developer API. This portal demonstrates the **"Build" pattern**: an M&S-branded custom creative studio built directly on Google Cloud Vertex AI using the exact same foundation models—adding bespoke Sparks CRM cohort targeting, UK ASA/Plan A governance pre-checks, and shoppable M&S.com hotspot publishing.

> **Demo Disclaimer:** All customer figures, Sparks cohort metrics, campaign IDs, audit entries, and user personas included in `public/data.js` and `server.mjs` are synthetic demo data created for concept demonstration purposes only.

---

## Run on Cloudtop Using Jetski (Copy-Paste Prompt)

Any Googler with access to this repository can spin up the app on their Cloudtop by pasting this prompt directly into **Jetski**:

```text
Clone https://github.com/nrutherfoord-gcloud/creative-client-studio.git into ~/Dev/creative-client-studio (outside CitC), verify Node 20+ and ffmpeg are installed, start the server in the background on port 3084 (node server.mjs), verify http://127.0.0.1:3084/api/health returns 200 OK, and bookmark the live Cloudtop URL http://<my-cloudtop-hostname>:3084 for me to open in my browser.
```

Once running, open the Cloudtop proxy URL (`http://<your-hostname>:3084`) from your laptop browser and connect your **Argolis GCP Project** in the top-right header.

---

## Key Capabilities

1. **Flow Studio (`gemini-omni-1.2-flash` + `gemini-nano-banana-3`)**
   - Sub-brand creative DNA switching (*M&S Food*, *Autograph*, *Per Una*, *Goodmove*, *M&S Home*).
   - **M&S Brand Director (`POST /api/enhance-prompt`)**: Rewrites creative briefs with brand tone, cinematography, active governance policies, and Sparks CRM cohort context.
   - **Sequenced Reel Builder & Server-Side MP4 Stitcher (`POST /api/stitch-reel`)**: Reorder scenes, preview sequences, and stitch mixed MP4 clips + stills into a single downloadable H.264 `.mp4` via `ffmpeg`.
2. **Image Product Studio — Powered by Gemini Nano Banana 3 (`gemini-nano-banana-3`)**
   - Upload any room photo, inspect 10 isolated white-background room accessories in a full-size zoom lightbox, and choose **Auto-Stage** or **Pin-to-Place** (direct drag-and-drop color-coded markers).
   - **NB3 Binary Mask Pixel-Lock (`BASE_IMAGE` + `MASK`):** Generates an exact `W × H` binary PNG mask around your dragged pins (or switches to colored Visual Placement Guide boxes with `HIGH` thinking) so untouched room furniture, walls, and lighting stay mathematically locked.
   - **Interactive Binary Mask Object Removal (`POST /api/nb3-edit`, `operation: "remove"`):** Paint directly over clutter, cables, or unwanted items on an HTML5 canvas to erase and seamlessly reconstruct the hidden surface underneath.
   - **Brand HEX Recolor (`operation: "recolor"`):** Recolor masked or named regions to exact M&S Brand HEX swatches (`#004C3F` Hero Green, `#C9B39B` Autograph Camel, `#7A3B2E` Per Una Burgundy, etc.) while preserving texture and shadows.
   - **Built-In RGBA Transparent Cutouts & Direct 2K/4K Upsampling (`operation: "cutout"` / `"upscale"`):** Extract alpha-transparent PNGs (`background: "TRANSPARENT"`) and run non-generative direct upsampling (`task: "UPSCALE"`), with multi-turn **Undo Edit** history.
   - **Two-Stage Governance & Anti-Hallucination QA:**
     - `POST /api/preflight-stage`: Privacy/PII check, brand safety, policy keywords, pin overlap, and physical surface feasibility.
     - `POST /api/stage-room`: Stages accessories while preserving existing furniture, detects `box_2d` coordinates, computes target-vs-detected drift, and scores Room Preservation, Product Fidelity, and Spatial Accuracy.
   - Unified **Spatial Telemetry & Hotspots** side panel with live cursor `X/Y (%)` & pixel readout, drag-to-move/remove pins, and M&S.com / Adobe AEM JSON export.
3. **Sparks CRM & Cohort Targeting**
   - Pre-built loyalty segments that auto-load cohort-specific aspect ratios, guardrails, and multi-scene storyboards directly into Flow Studio.
4. **Editable Governance & Gemini Governance Architect (`POST /api/draft-governance-rule`)**
   - Create/edit enterprise rules (UK ASA/HFSS, CMA Green Claims, Likeness, SynthID, C2PA, Tenant Isolation) and use Gemini to flesh out regulatory references, operational definitions, pre-flight trigger keywords, and negative prompt injections with immediate closed-loop enforcement.
5. **Enterprise Approvals, Cloud IAM & Spend Caps**
   - Multi-stage sign-off queue (`Creative Director` → `Legal/ASA` → `Bynder DAM`), departmental Vertex AI spend caps, time-boxed external agency seats, and live Cloud Logging audit trail.

---

## Manual Setup (Cloudtop / Local)

### Prerequisites
- **Node.js 20+** (zero `npm install` packages required)
- **ffmpeg & ffprobe** (for reel stitching, MP4 thumbnail extraction, and visual placement guides)
- A **Google Cloud project** (e.g. Argolis) with the **Vertex AI API** (`aiplatform.googleapis.com`) enabled

### Clone & Start
```bash
git clone https://github.com/nrutherfoord-gcloud/creative-client-studio.git ~/Dev/creative-client-studio
cd ~/Dev/creative-client-studio
cp .env.example .env
npm start
```

* **Local machine:** `http://localhost:3084`
* **Cloudtop (accessed from laptop):** `http://$(hostname):3084`

### Connecting Live Vertex AI / Gemini Models
Click **Demo Mode • Connect API Key** in the top-right header:
* **Option A — Vertex AI / Argolis (Recommended):**
  1. Enter your **GCP Project ID** (e.g. your Argolis demo project).
  2. Choose a region (default `europe-west2`; note that `gemini-omni-1.2-flash` and `gemini-3.1-flash-image` automatically target Vertex AI’s `global` endpoint).
  3. Paste an OAuth 2 access token from `gcloud auth print-access-token` (valid ~60 mins), **or** leave the token blank if `gcloud auth login` is active on your Cloudtop for that Argolis project.
* **Option B — Gemini API Key:** Paste a billing-enabled Google AI Studio key and click **Verify & Discover**.

---

## Deploy to Google Cloud Run

The included `Dockerfile` packages Node 22 + `ffmpeg` and automatically uses the **Cloud Run Metadata Server (ADC)** for Vertex AI authentication—no manual OAuth tokens or `gcloud` CLI required inside the container.

### 1. Enable Required APIs
```bash
export PROJECT_ID="your-argolis-project-id"
gcloud config set project "$PROJECT_ID"
gcloud services enable aiplatform.googleapis.com run.googleapis.com cloudbuild.googleapis.com
```

### 2. Deploy from Source
```bash
gcloud run deploy creative-client-studio \
  --source . \
  --region europe-west2 \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},GOOGLE_CLOUD_REGION=europe-west2" \
  --allow-unauthenticated
```

### 3. Grant Vertex AI Access to the Cloud Run Service Account
Ensure the Cloud Run runtime service account (by default `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`) has `roles/aiplatform.user`:
```bash
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role="roles/aiplatform.user"
```

---

## Project Structure

```text
├── server.mjs           # Zero-dependency Node.js HTTP server, Vertex/Gemini proxy, Cloud Run ADC fallback, ffmpeg stitcher & visual guide builder
├── package.json         # Scripts & Node engine metadata
├── Dockerfile           # Cloud Run container (Node 22 + ffmpeg)
├── .env.example         # Environment variable template
├── .gitignore           # Excludes runtime generated media, audit logs & secrets
└── public/
    ├── index.html       # Entry shell (Tailwind CDN, React 18, Lucide, Google Fonts)
    ├── styles.css       # M&S editorial typography & micro-interaction styles
    ├── data.js          # Synthetic demo dataset, Sparks cohorts, 10 room accessories & policies
    ├── app.jsx          # Full React SPA (6 workspace tabs + modals)
    └── assets/          # 6 editorial campaign photos & 10 isolated white-background accessory packshots
```
