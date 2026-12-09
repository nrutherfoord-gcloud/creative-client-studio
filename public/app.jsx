const { useState, useEffect, useRef, useMemo } = React;

const PIN_PALETTE = [
  { hex: '#FF2A2A', label: 'Red' },
  { hex: '#0066FF', label: 'Blue' },
  { hex: '#00AA3B', label: 'Green' },
  { hex: '#FF8800', label: 'Orange' },
  { hex: '#B000E8', label: 'Magenta' },
  { hex: '#0099AA', label: 'Cyan' },
];

function Icon({ name, className = 'w-4 h-4', strokeWidth = 1.6 }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && window.lucide) {
      ref.current.innerHTML = '';
      const i = document.createElement('i');
      i.setAttribute('data-lucide', name);
      ref.current.appendChild(i);
      window.lucide.createIcons({
        root: ref.current,
        attrs: { class: className, 'stroke-width': strokeWidth },
      });
    }
  }, [name, className, strokeWidth]);
  return <span ref={ref} className="inline-flex items-center justify-center shrink-0" />;
}

// Dynamic pre-flight compliance checker evaluating ALL active custom & built-in policies
function runLocalPreFlightLint(text, subBrand, policies) {
  const lower = (text || '').toLowerCase();
  if (!lower.trim()) {
    return { status: 'IDLE', score: 100, issues: [] };
  }

  const issues = [];
  let status = 'PASS';
  let score = 98;

  for (const pol of policies || []) {
    if (!pol.enabled) continue;
    if (pol.scope && pol.scope !== 'All Sub-Brands' && pol.scope !== subBrand) continue;

    const keywords = Array.isArray(pol.triggerKeywords) ? pol.triggerKeywords : [];
    const matched = keywords.find((kw) => kw && lower.includes(kw.toLowerCase()));
    if (matched) {
      const isBlock = (pol.enforcement || '').toLowerCase().includes('block') || pol.locked;
      issues.push(`${pol.name}: Matched "${matched}" (${pol.regulatoryRef || pol.category}).`);
      if (isBlock) {
        status = 'BLOCK';
        score -= 35;
      } else if (status !== 'BLOCK') {
        status = 'WARN';
        score -= 10;
      }
    }
  }

  // Built-in HFSS advisory for indulgent M&S Food scenes
  const asaPol = (policies || []).find((p) => p.id === 'asa-hfss' && p.enabled);
  if (asaPol && subBrand === 'M&S Food' && /(sugar|fried|indulgent|cake|pudding|chocolate)/.test(lower) && status === 'PASS') {
    issues.push('HFSS Advisory: Flagged as indulgent food creative — eligible for post-9pm broadcast & M&S owned channels.');
    status = 'WARN';
    score = 94;
  }

  return { status, score: Math.max(20, score), issues };
}

function StatusBadge({ status }) {
  const map = {
    APPROVED: { label: 'Approved', cls: 'bg-ms-greenSoft text-ms-green border-ms-green/20' },
    PUBLISHED: { label: 'Live in DAM', cls: 'bg-ms-black text-white border-ms-black' },
    PENDING_CD: { label: 'CD Review', cls: 'bg-ms-goldSoft text-ms-gold border-ms-gold/25' },
    PENDING_LEGAL: { label: 'Legal / ASA Review', cls: 'bg-ms-goldSoft text-ms-gold border-ms-gold/25' },
    REVISION: { label: 'Revisions Requested', cls: 'bg-ms-crimsonSoft text-ms-crimson border-ms-crimson/25' },
    PASS: { label: 'Compliant', cls: 'bg-ms-greenSoft text-ms-green border-ms-green/20' },
    WARN: { label: 'Advisory', cls: 'bg-ms-goldSoft text-ms-gold border-ms-gold/25' },
    BLOCK: { label: 'Policy Blocked', cls: 'bg-ms-crimsonSoft text-ms-crimson border-ms-crimson/25' },
    SUCCESS: { label: 'Verified', cls: 'bg-ms-greenSoft text-ms-green border-ms-green/20' },
    BLOCKED: { label: 'Blocked', cls: 'bg-ms-crimsonSoft text-ms-crimson border-ms-crimson/25' },
  };
  const cfg = map[status] || { label: status, cls: 'bg-ms-stone text-ms-charcoal border-ms-border' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase border ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

function App() {
  const [activeTab, setActiveTab] = useState('studio'); // studio | campaigns | workflows | governance | access
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem('ms_gemini_api_key') || '');
  const [gcpProject, setGcpProject] = useState(() => sessionStorage.getItem('ms_gcp_project') || '');
  const [gcpRegion, setGcpRegion] = useState(() => sessionStorage.getItem('ms_gcp_region') || 'europe-west2');
  const [gcpAccessToken, setGcpAccessToken] = useState(() => sessionStorage.getItem('ms_gcp_access_token') || '');
  const [serverHasEnvKey, setServerHasEnvKey] = useState(false);
  const [showApiModal, setShowApiModal] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState(null);
  const [discovering, setDiscovering] = useState(false);
  const [selectedImageModel, setSelectedImageModel] = useState('gemini-nano-banana-3');
  const [selectedVideoModel, setSelectedVideoModel] = useState('gemini-omni-1.2-flash');
  const [selectedDirectorModel, setSelectedDirectorModel] = useState('gemini-3.5-flash');

  // Studio State
  const [subBrand, setSubBrand] = useState('M&S Food');
  const [genMode, setGenMode] = useState('video'); // video | image | ingredients | frames
  const [prompt, setPrompt] = useState(window.MS_DATA.demoPresets[0].prompt);
  const [audioCue, setAudioCue] = useState(window.MS_DATA.demoPresets[0].audioCue);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [duration, setDuration] = useState(8);
  const [resolution, setResolution] = useState('1080p');
  const [camera, setCamera] = useState('Macro Slow-Mo Dolly-In');
  const [lighting, setLighting] = useState('Chiaroscuro Studio');
  const [nativeAudio, setNativeAudio] = useState(true);
  const [selectedIngredients, setSelectedIngredients] = useState([window.MS_DATA.ingredientsLibrary[1]]);
  const [uploadedAssets, setUploadedAssets] = useState([]);
  const [startFrame, setStartFrame] = useState(null);
  const [endFrame, setEndFrame] = useState(null);

  // Stage Preview & Generation State
  const [stageMedia, setStageMedia] = useState({
    type: 'demo-video',
    url: '/assets/ms-food-fondant.jpg',
    title: 'M&S Food — Belgian Fondant Reveal',
    model: 'veo-3.1-generate-preview',
    aspectRatio: '16:9',
    duration: 8,
    isPlaying: true,
    c2pa: 'sha256:9f2c...d81a',
    brandScore: 99,
  });
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [directorFeedback, setDirectorFeedback] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState('');
  const [genError, setGenError] = useState('');
  const [showApiInspector, setShowApiInspector] = useState(false);
  const [lastApiPayload, setLastApiPayload] = useState(null);

  // Storyboard Timeline & Sparks Cohort State
  const [activeCohort, setActiveCohort] = useState(window.MS_DATA.sparksCohorts[0]);
  const [storyboard, setStoryboard] = useState(window.MS_DATA.initialStoryboard);
  const [activeShotId, setActiveShotId] = useState(window.MS_DATA.initialStoryboard[2].id);
  const [reelTransition, setReelTransition] = useState('fade');
  const [isPlayingReel, setIsPlayingReel] = useState(false);
  const [reelPlayIndex, setReelPlayIndex] = useState(0);
  const [isStitching, setIsStitching] = useState(false);
  const [stitchedReel, setStitchedReel] = useState(null);

  // Image Product Studio (Shoppable Room Staging) State
  const [productCatalog, setProductCatalog] = useState(window.MS_DATA.productCatalog);
  const [roomImage, setRoomImage] = useState({
    name: window.MS_DATA.roomTemplates[0].name,
    url: window.MS_DATA.roomTemplates[0].image,
  });
  const [selectedProductIds, setSelectedProductIds] = useState(['sku-acc-throw', 'sku-acc-vase', 'sku-acc-table-lamp']);
  const [roomStyleNote, setRoomStyleNote] = useState('Warm autumn British daylight, keep all existing furniture intact and style accessories naturally');
  const [stagedRoomUrl, setStagedRoomUrl] = useState(window.MS_DATA.roomTemplates[0].image);
  const [roomHotspots, setRoomHotspots] = useState(
    window.MS_DATA.roomTemplates[0].defaultHotspots.filter((h) => ['sku-acc-throw', 'sku-acc-vase', 'sku-acc-table-lamp'].includes(h.productId))
  );
  const [hoveredHotspotId, setHoveredHotspotId] = useState(null);
  const [pinnedHotspotId, setPinnedHotspotId] = useState('sku-acc-throw');
  const [zoomedProduct, setZoomedProduct] = useState(null);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showDetectionBoxes, setShowDetectionBoxes] = useState(false);
  const [showOriginalRoom, setShowOriginalRoom] = useState(false);
  const [placementMode, setPlacementMode] = useState('auto'); // 'auto' | 'pinned'
  const [targetPins, setTargetPins] = useState({}); // { [productId]: { x, y } }
  const [placingProductId, setPlacingProductId] = useState(null);
  const [repositioningProductId, setRepositioningProductId] = useState(null);
  const [draggingProductId, setDraggingProductId] = useState(null);
  const stageCanvasRef = useRef(null);
  const [cursorCoords, setCursorCoords] = useState(null);
  const [roomImgDims, setRoomImgDims] = useState({ w: 1200, h: 896 });
  const [isStagingRoom, setIsStagingRoom] = useState(false);
  const [isRunningPreFlight, setIsRunningPreFlight] = useState(false);
  const [stagePreFlight, setStagePreFlight] = useState(null);
  const [stagingAudit, setStagingAudit] = useState(null);
  const [nb3Tool, setNb3Tool] = useState('stage'); // 'stage' | 'erase' | 'recolor' | 'finish'
  const [strictMaskLock, setStrictMaskLock] = useState(true);
  const [editHistory, setEditHistory] = useState([]);
  const [brushSize, setBrushSize] = useState(36);
  const [isPaintingMask, setIsPaintingMask] = useState(false);
  const [hasPaintedMask, setHasPaintedMask] = useState(false);
  const [nb3EditNote, setNb3EditNote] = useState('');
  const [nb3RecolorHex, setNb3RecolorHex] = useState('#004C3F');
  const [nb3CutoutUrl, setNb3CutoutUrl] = useState(null);
  const [isRunningNb3, setIsRunningNb3] = useState(false);
  const maskCanvasRef = useRef(null);
  const [isGeneratingPackshots, setIsGeneratingPackshots] = useState(false);
  const [packshotProgress, setPackshotProgress] = useState('');
  const [stagingError, setStagingError] = useState('');
  const [stagingModelUsed, setStagingModelUsed] = useState('gemini-nano-banana-3 (Demo Staged)');
  const [bagCount, setBagCount] = useState(0);
  const [showShoppableJson, setShowShoppableJson] = useState(false);

  // Enterprise State
  const [assets, setAssets] = useState(window.MS_DATA.initialAssets);
  const [campaignFilter, setCampaignFilter] = useState('All');
  const [policies, setPolicies] = useState(window.MS_DATA.governancePolicies);
  const [policyFilter, setPolicyFilter] = useState('All');
  const [editingPolicy, setEditingPolicy] = useState(null); // null | policy object (with _isNew flag if creating)
  const [policyDraftIdea, setPolicyDraftIdea] = useState('');
  const [isDraftingPolicy, setIsDraftingPolicy] = useState(false);
  const [policyArchitectNote, setPolicyArchitectNote] = useState('');
  const [auditLogs, setAuditLogs] = useState([]);
  const [members, setMembers] = useState(window.MS_DATA.initialMembers);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    name: '',
    email: '',
    role: 'External Agency (Scoped)',
    department: 'External Agencies (Mother / Odd)',
    expiry: 'Expires 30 Days',
  });
  const [toast, setToast] = useState(null);

  const isLiveMode = Boolean(apiKey.trim() || gcpProject.trim() || serverHasEnvKey);
  const authHeaders = () => ({
    'Content-Type': 'application/json',
    ...(apiKey.trim() ? { 'x-gemini-api-key': apiKey.trim() } : {}),
    ...(gcpProject.trim() ? { 'x-gcp-project': gcpProject.trim(), 'x-gcp-region': gcpRegion } : {}),
    ...(gcpAccessToken.trim() ? { 'x-gcp-access-token': gcpAccessToken.trim() } : {}),
  });

  const showToast = (msg, tone = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 3800);
  };

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        if (d.hasEnvKey) setServerHasEnvKey(true);
        if (d.defaultGcpProject && !sessionStorage.getItem('ms_gcp_project')) {
          setGcpProject(d.defaultGcpProject);
        }
        if (d.defaultGcpRegion && !sessionStorage.getItem('ms_gcp_region')) {
          setGcpRegion(d.defaultGcpRegion);
        }
      })
      .catch(() => {});
    fetch('/api/policies')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.policies) && d.policies.length > 0) setPolicies(d.policies);
      })
      .catch(() => {});
    refreshAuditLogs();
  }, []);

  const refreshAuditLogs = () => {
    fetch('/api/audit-log')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.logs)) setAuditLogs(d.logs);
      })
      .catch(() => {});
  };

  const logAudit = (entry) => {
    fetch('/api/audit-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    })
      .then(() => refreshAuditLogs())
      .catch(() => {});
  };

  const preFlight = useMemo(
    () => runLocalPreFlightLint(prompt, subBrand, policies),
    [prompt, subBrand, policies]
  );

  const applyPreset = (preset) => {
    setSubBrand(preset.subBrand);
    setGenMode(preset.mode);
    setPrompt(preset.prompt);
    setAudioCue(preset.audioCue || '');
    setAspectRatio(preset.aspectRatio);
    setDuration(preset.duration);
    setCamera(preset.camera);
    setLighting(preset.lighting);
    setNativeAudio(preset.audio);
    setDirectorFeedback(null);
    setGenError('');
    setStageMedia({
      type: 'demo-video',
      url: preset.previewImage,
      title: preset.label,
      model: selectedVideoModel,
      aspectRatio: preset.aspectRatio,
      duration: preset.duration,
      isPlaying: true,
      c2pa: 'sha256:4a91...e02c',
      brandScore: preset.id === 'preset-asa-trap' ? 35 : 98,
    });
  };

  const handleFileUpload = (e, target = 'ingredient') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const base64 = dataUrl.split(',')[1];
      const item = {
        id: `up-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        subBrand,
        type: 'Uploaded Reference',
        sku: 'CUSTOM',
        image: dataUrl,
        base64,
        mimeType: file.type || 'image/jpeg',
      };
      if (target === 'startFrame') {
        setStartFrame(item);
      } else if (target === 'endFrame') {
        setEndFrame(item);
      } else {
        setUploadedAssets((prev) => [item, ...prev]);
        setSelectedIngredients((prev) => [item, ...prev].slice(0, 3));
      }
      showToast(`Attached "${item.name}" as Flow reference asset`);
    };
    reader.readAsDataURL(file);
  };

  const toggleIngredient = (ing) => {
    setSelectedIngredients((prev) => {
      const exists = prev.some((i) => i.id === ing.id);
      if (exists) return prev.filter((i) => i.id !== ing.id);
      if (prev.length >= 3) {
        showToast('Veo Ingredients-to-Video supports up to 3 reference assets.', 'warn');
        return prev;
      }
      return [...prev, ing];
    });
  };

  // Convert local asset URL to base64 if needed for live Veo / Gemini API
  const imageUrlToBase64 = async (ing) => {
    if (ing.base64) return { base64: ing.base64, mimeType: ing.mimeType || 'image/jpeg' };
    try {
      const resp = await fetch(ing.image);
      const blob = await resp.blob();
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve({
            base64: reader.result.split(',')[1],
            mimeType: blob.type || 'image/jpeg',
          });
        };
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  };

  const handleEnhancePrompt = async () => {
    if (!prompt.trim()) return;
    setIsEnhancing(true);
    setGenError('');
    setDirectorFeedback(null);

    if (isLiveMode) {
      try {
        const resp = await fetch('/api/enhance-prompt', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            prompt,
            subBrand,
            mode: genMode === 'image' ? 'image' : 'video',
            camera,
            lighting,
            aspectRatio,
            directorModel: selectedDirectorModel,
            cohort: activeCohort,
            activePolicies: policies,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Director failed');
        const r = data.result;
        if (r.enhancedPrompt && r.complianceStatus !== 'BLOCK') {
          setPrompt(r.enhancedPrompt);
        }
        if (r.audioCue) setAudioCue(r.audioCue);
        setDirectorFeedback(r);
        refreshAuditLogs();
        showToast(`M&S Brand Director (${data.model}) evaluated brief — Score ${r.brandScore}/100`);
      } catch (err) {
        setGenError(err.message);
      } finally {
        setIsEnhancing(false);
      }
      return;
    }

    // Demo Mode smart enhancement
    await new Promise((r) => setTimeout(r, 700));
    const lint = runLocalPreFlightLint(prompt, subBrand, policies);
    if (lint.status === 'BLOCK') {
      setDirectorFeedback({
        complianceStatus: 'BLOCK',
        brandScore: lint.score,
        complianceNotes: lint.issues,
        directorRationale: 'Generation halted by M&S Pre-Flight Governance Engine before consuming Vertex AI quota.',
      });
      logAudit({
        action: 'POLICY_BLOCKED',
        resource: `${subBrand} • Prompt Pre-Flight`,
        model: 'gemini-2.5-flash (Guardrail)',
        governance: lint.issues[0],
        status: 'BLOCKED',
      });
    } else {
      const brandGuide = window.MS_DATA.subBrands.find((b) => b.id === subBrand);
      const upgraded = `${prompt.trim().replace(/\.$/, '')}. Shot with ${camera.toLowerCase()} in ${lighting.toLowerCase()}, reflecting Marks & Spencer ${subBrand} visual restraint, tactile material realism, clean negative space, and subtle British editorial warmth.`;
      setPrompt(upgraded);
      setDirectorFeedback({
        complianceStatus: lint.status,
        brandScore: 98,
        complianceNotes: [
          `${subBrand} visual DNA & lighting profile applied`,
          brandGuide?.guardrailNote || 'M&S Brand Guidelines verified',
          'Auto-injected negative prompt: no competitor logos, no garbled typography',
        ],
        directorRationale: `Elevated composition and lens language to align with M&S ${subBrand} flagship standards.`,
      });
      showToast('Prompt enhanced with M&S Brand Director guidelines');
    }
    setIsEnhancing(false);
  };

  const handleGenerate = async () => {
    setGenError('');
    if (!prompt.trim()) {
      setGenError('Enter a creative brief or select a preset first.');
      return;
    }
    if (preFlight.status === 'BLOCK') {
      setGenError(`Blocked by Enterprise Governance: ${preFlight.issues[0]}`);
      logAudit({
        action: 'POLICY_BLOCKED',
        resource: `${subBrand} • Blocked Generation Attempt`,
        model: 'Pre-Flight Policy Engine',
        governance: preFlight.issues[0],
        status: 'BLOCKED',
      });
      return;
    }

    setIsGenerating(true);

    // Prepare payload preview for API Inspector
    const previewPayload = {
      platform: isLiveMode ? 'Gemini API (Live)' : 'Flow Enterprise / Vertex AI (Simulated)',
      model: genMode === 'image' ? selectedImageModel : selectedVideoModel,
      subBrand,
      mode: genMode,
      parameters: {
        aspectRatio,
        ...(genMode !== 'image' ? { durationSeconds: duration, resolution, generateAudio: nativeAudio } : { outputMimeType: 'image/png' }),
        synthIdWatermark: true,
        c2paManifest: policies.find((p) => p.id === 'c2pa')?.enabled ?? true,
        tenantProject: 'ms-uk-flow-prod-01 (europe-west2)',
      },
      ingredients: selectedIngredients.map((i) => ({ name: i.name, sku: i.sku, referenceType: 'asset' })),
      prompt,
    };
    setLastApiPayload(previewPayload);

    if (!isLiveMode) {
      // Smooth realistic simulated generation in Demo Mode
      const steps =
        genMode === 'image'
          ? ['Running M&S Brand Guardrails...', 'Synthesizing 4K Editorial Still...', 'Embedding SynthID & C2PA Manifest...']
          : ['Running UK ASA & Likeness Pre-Flight...', 'Submitting Veo 3.1 Long-Running Operation...', 'Rendering Frames & Synchronized Audio...', 'Embedding SynthID & C2PA Provenance...'];
      for (const s of steps) {
        setGenProgress(s);
        await new Promise((r) => setTimeout(r, 650));
      }
      const matchAsset =
        selectedIngredients[0]?.image ||
        window.MS_DATA.ingredientsLibrary.find((i) => i.subBrand === subBrand)?.image ||
        '/assets/ms-food-fondant.jpg';

      const newMedia = {
        type: genMode === 'image' ? 'image' : 'demo-video',
        url: matchAsset,
        title: `${subBrand} — ${prompt.slice(0, 42)}...`,
        model: genMode === 'image' ? selectedImageModel : selectedVideoModel,
        aspectRatio,
        duration,
        isPlaying: true,
        c2pa: `sha256:${Math.random().toString(16).slice(2, 6)}...${Math.random().toString(16).slice(2, 6)}`,
        brandScore: preFlight.score,
      };
      setStageMedia(newMedia);
      logAudit({
        action: genMode === 'image' ? 'IMAGE_GENERATED' : 'VIDEO_GENERATED',
        resource: `${subBrand} • ${genMode.toUpperCase()} (${aspectRatio})`,
        model: newMedia.model,
        governance: `SynthID Embedded • C2PA ${newMedia.c2pa} • Demo Studio`,
        status: 'SUCCESS',
      });
      setIsGenerating(false);
      setGenProgress('');
      showToast('Asset generated in Demo Mode — Connect API Key in top bar for live Veo / Gemini rendering');
      return;
    }

    // LIVE API MODE
    try {
      const encodedIngredients = [];
      for (const ing of selectedIngredients.slice(0, 3)) {
        const b = await imageUrlToBase64(ing);
        if (b) encodedIngredients.push({ ...b, referenceType: 'asset' });
      }

      if (genMode === 'image') {
        setGenProgress(`Calling ${selectedImageModel} via Gemini API...`);
        const resp = await fetch('/api/generate-image', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            prompt: `${prompt}\nLighting: ${lighting}. Camera: ${camera}.`,
            model: selectedImageModel,
            aspectRatio,
            referenceImages: encodedIngredients,
            subBrand,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Image generation failed');
        setLastApiPayload(data.requestPayload || previewPayload);
        setStageMedia({
          type: 'image',
          url: data.url,
          title: `${subBrand} — Live Gemini Render`,
          model: data.modelUsed,
          aspectRatio,
          duration: 0,
          isPlaying: false,
          c2pa: `sha256:${Math.random().toString(16).slice(2, 6)}...live`,
          brandScore: preFlight.score,
        });
        refreshAuditLogs();
        showToast(`Live image generated with ${data.modelUsed}`);
      } else {
        setGenProgress(`Submitting Veo operation (${selectedVideoModel})...`);
        const encodedStart = startFrame ? await imageUrlToBase64(startFrame) : null;
        const encodedEnd = endFrame ? await imageUrlToBase64(endFrame) : null;

        const fullPrompt = nativeAudio && audioCue
          ? `${prompt} Camera: ${camera}. Lighting: ${lighting}. Audio: ${audioCue}.`
          : `${prompt} Camera: ${camera}. Lighting: ${lighting}.`;

        const resp = await fetch('/api/generate-video', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            prompt: fullPrompt,
            model: selectedVideoModel,
            aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
            resolution,
            durationSeconds: duration,
            generateAudio: nativeAudio,
            startFrame: genMode === 'frames' ? encodedStart : null,
            endFrame: genMode === 'frames' ? encodedEnd : null,
            referenceImages: genMode === 'ingredients' ? encodedIngredients : [],
            subBrand,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Video submission failed');
        setLastApiPayload(data.requestPayload || previewPayload);

        // Poll long-running Veo operation
        const opName = data.operationName;
        let attempts = 0;
        while (attempts < 45) {
          attempts += 1;
          setGenProgress(`Veo rendering on Google Cloud (${attempts * 6}s elapsed) — ${opName.split('/').pop().slice(0, 12)}...`);
          await new Promise((r) => setTimeout(r, 6000));
          const pollResp = await fetch('/api/operations/poll', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({
              operationName: opName,
              apiType: data.apiType,
              vertexModel: data.vertexModel,
            }),
          });
          const pollData = await pollResp.json();
          if (!pollResp.ok) throw new Error(pollData.error || 'Polling failed');
          if (pollData.done) {
            if (pollData.error) throw new Error(pollData.error);
            if (pollData.videoUrl) {
              setStageMedia({
                type: 'video',
                url: pollData.videoUrl,
                thumbnailUrl: pollData.thumbnailUrl || null,
                title: `${subBrand} — ${prompt.trim().slice(0, 34)}${prompt.trim().length > 34 ? '…' : ''}`,
                model: data.modelUsed,
                aspectRatio,
                duration,
                isPlaying: true,
                c2pa: `sha256:${Math.random().toString(16).slice(2, 6)}...omni`,
                brandScore: preFlight.score,
              });
              refreshAuditLogs();
              showToast(`Live Veo video ready (${data.modelUsed})!`);
              break;
            }
            throw new Error('Operation finished but no video URI was returned.');
          }
        }
      }
    } catch (err) {
      setGenError(err.message);
    } finally {
      setIsGenerating(false);
      setGenProgress('');
    }
  };

  const addCurrentToStoryboard = () => {
    const shortTitle =
      stageMedia.title && !stageMedia.title.startsWith('Reel Preview')
        ? stageMedia.title
        : `${subBrand} — Shot ${storyboard.length + 1}`;
    const newShot = {
      id: `shot-${Date.now()}`,
      title: shortTitle,
      subBrand,
      duration: genMode === 'image' ? 4 : duration,
      model: stageMedia.model,
      camera,
      aspectRatio,
      audio: nativeAudio,
      image:
        stageMedia.type === 'video'
          ? stageMedia.thumbnailUrl || null
          : stageMedia.url,
      videoUrl: stageMedia.type === 'video' ? stageMedia.url : null,
      prompt,
      brandScore: stageMedia.brandScore || 97,
      synthId: true,
    };
    setStoryboard((prev) => [...prev, newShot]);
    setActiveShotId(newShot.id);
    showToast('Added scene to Flow Sequence Timeline');
  };

  const extendShot = (shotId) => {
    setStoryboard((prev) =>
      prev.map((s) => (s.id === shotId ? { ...s, duration: s.duration + 8 } : s))
    );
    showToast('Clip Extension queued (+8s seamless continuation)');
  };

  const moveShot = (index, dir) => {
    setStoryboard((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeShot = (shotId) => {
    setStoryboard((prev) => prev.filter((s) => s.id !== shotId));
  };

  const launchCohortInStudio = (cohort) => {
    setActiveCohort(cohort);
    setSubBrand(cohort.subBrand);
    setAspectRatio(cohort.aspectRatio);
    setGenMode('video');
    setStoryboard(cohort.storyboard);
    setStitchedReel(null);
    setIsPlayingReel(false);
    const first = cohort.storyboard[0];
    if (first) {
      setActiveShotId(first.id);
      setPrompt(first.prompt);
      setCamera(first.camera);
      setStageMedia({
        type: 'demo-video',
        url: first.image,
        title: `${cohort.name} — ${first.title}`,
        model: first.model,
        aspectRatio: cohort.aspectRatio,
        duration: first.duration,
        isPlaying: true,
        c2pa: 'sha256:crm...flow',
        brandScore: first.brandScore,
      });
    }
    setActiveTab('studio');
    showToast(`Loaded "${cohort.name}" (${cohort.size}) & 3-scene storyboard into Flow Studio`);
  };

  // Sequential Reel Preview Playback
  useEffect(() => {
    if (!isPlayingReel || storyboard.length === 0) return;
    const current = storyboard[reelPlayIndex] || storyboard[0];
    setActiveShotId(current.id);
    setStageMedia({
      type: current.videoUrl ? 'video' : 'demo-video',
      url: current.videoUrl || current.image,
      title: `Reel Preview (${reelPlayIndex + 1}/${storyboard.length}) — ${current.title}`,
      model: current.model,
      aspectRatio: current.aspectRatio || aspectRatio,
      duration: current.duration,
      isPlaying: true,
      c2pa: 'sha256:reel...seq',
      brandScore: current.brandScore || 98,
    });
    const timer = setTimeout(() => {
      if (reelPlayIndex + 1 < storyboard.length) {
        setReelPlayIndex((i) => i + 1);
      } else {
        setIsPlayingReel(false);
        setReelPlayIndex(0);
        showToast('Finished sequenced reel preview — click "Stitch Master MP4" to export');
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, [isPlayingReel, reelPlayIndex]);

  const handleStitchReel = async () => {
    if (storyboard.length === 0) return;
    setIsStitching(true);
    setIsPlayingReel(false);
    setGenError('');
    try {
      const resp = await fetch('/api/stitch-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenes: storyboard,
          aspectRatio,
          transition: reelTransition,
          cohortName: activeCohort?.name || 'General M&S Audience',
          title: activeCohort ? `${activeCohort.name} Campaign Reel` : `${subBrand} Flow Campaign Reel`,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Stitching failed');
      setStitchedReel(data);
      setStageMedia({
        type: 'video',
        url: data.videoUrl,
        title: `Master Stitched Reel (${data.sceneCount} Scenes • ${data.totalDuration}s)`,
        model: 'Flow Reel Assembler (ffmpeg + C2PA)',
        aspectRatio: data.aspectRatio,
        duration: data.totalDuration,
        isPlaying: true,
        c2pa: 'sha256:mstr...mp4',
        brandScore: 99,
      });
      refreshAuditLogs();
      showToast(`Master MP4 stitched (${data.sceneCount} scenes, ${data.totalDuration}s) — ready to play & download!`);
    } catch (err) {
      setGenError(err.message);
    } finally {
      setIsStitching(false);
    }
  };

  const submitStoryboardForApproval = () => {
    const totalSec = storyboard.reduce((acc, s) => acc + s.duration, 0);
    const newItem = {
      id: `CMP-2026-FL${Math.floor(10 + Math.random() * 89)}`,
      title: `${subBrand} — Flow Sequence (${storyboard.length} Scenes)`,
      subBrand,
      type: 'VIDEO',
      format: `${aspectRatio} • ${totalSec}s • ${resolution} • Native Audio`,
      model: selectedVideoModel,
      creator: 'Neil Rutherfoord',
      department: subBrand,
      status: 'PENDING_CD',
      brandScore: 98,
      c2pa: `sha256:${Math.random().toString(16).slice(2, 6)}...flow`,
      costSaved: '£19,500',
      image: storyboard[0]?.image || '/assets/autograph-coat.jpg',
      prompt: storyboard.map((s, i) => `Shot ${i + 1}: ${s.title}`).join(' → '),
      notes: 'Submitted from M&S Flow Storyboard for Creative Director & Legal sign-off.',
    };
    setAssets((prev) => [newItem, ...prev]);
    logAudit({
      action: 'WORKFLOW_SUBMITTED',
      resource: `${newItem.id} / ${newItem.title}`,
      model: selectedVideoModel,
      governance: 'Routed to Creative Director → Legal/ASA Approval Queue',
      status: 'SUCCESS',
    });
    showToast(`Sequence ${newItem.id} submitted to Approval Workflow`);
    setActiveTab('workflows');
  };

  const handleDiscoverModels = async () => {
    if (!apiKey.trim()) return;
    setDiscovering(true);
    setDiscoveredModels(null);
    try {
      sessionStorage.setItem('ms_gemini_api_key', apiKey.trim());
      const resp = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-gemini-api-key': apiKey.trim() },
        body: JSON.stringify({}),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not validate API key');
      setDiscoveredModels(data);
      if (data.videoModels?.[0]?.id) setSelectedVideoModel(data.videoModels[0].id);
      if (data.imageModels?.[0]?.id) setSelectedImageModel(data.imageModels[0].id);
      showToast(`Connected! Discovered ${data.total} Gemini/Veo models on your key.`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setDiscovering(false);
    }
  };

  const updateAssetStatus = (id, nextStatus, note) => {
    setAssets((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: nextStatus, notes: note || a.notes } : a))
    );
    logAudit({
      action: nextStatus === 'PUBLISHED' ? 'DAM_EXPORT' : nextStatus === 'APPROVED' ? 'APPROVAL_GRANTED' : 'WORKFLOW_UPDATED',
      resource: `${id} → ${nextStatus}`,
      model: 'Flow Enterprise Workflow',
      governance: note || 'Signed with C2PA Content Credentials',
      status: 'SUCCESS',
    });
    showToast(`${id} updated to ${nextStatus.replace('_', ' ')}`);
  };

  const persistPolicies = (nextList) => {
    setPolicies(nextList);
    fetch('/api/policies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ policies: nextList }),
    }).catch(() => {});
  };

  const togglePolicy = (id) => {
    const target = policies.find((p) => p.id === id);
    if (!target || target.locked) return;
    const nextEnabled = !target.enabled;
    const nextList = policies.map((p) => (p.id === id ? { ...p, enabled: nextEnabled } : p));
    persistPolicies(nextList);
    logAudit({
      action: 'POLICY_UPDATED',
      resource: target.name,
      model: 'Enterprise Governance Engine',
      governance: nextEnabled ? 'Enforcement Enabled' : 'Enforcement Paused (Admin Override)',
      status: 'SUCCESS',
    });
    showToast(`${target.name} ${nextEnabled ? 'enabled' : 'paused'}`);
  };

  const openNewPolicyModal = () => {
    setPolicyDraftIdea('');
    setPolicyArchitectNote('');
    setEditingPolicy({
      _isNew: true,
      id: `pol-${Date.now()}`,
      name: '',
      category: 'Regulatory Compliance',
      scope: 'All Sub-Brands',
      enforcement: 'Pre-Flight Block',
      regulatoryRef: '',
      description: '',
      ruleDefinition: '',
      triggerKeywordsText: '',
      negativePromptSnippet: '',
      locked: false,
      enabled: true,
    });
  };

  const openEditPolicyModal = (pol) => {
    setPolicyDraftIdea('');
    setPolicyArchitectNote('');
    setEditingPolicy({
      ...pol,
      _isNew: false,
      triggerKeywordsText: Array.isArray(pol.triggerKeywords) ? pol.triggerKeywords.join(', ') : '',
    });
  };

  const handleFleshOutPolicy = async () => {
    if (!editingPolicy) return;
    const brief = policyDraftIdea.trim() || editingPolicy.name.trim() || editingPolicy.description.trim();
    if (!brief) {
      showToast('Enter a brief rule idea or title for Gemini to flesh out.', 'warn');
      return;
    }
    setIsDraftingPolicy(true);
    setPolicyArchitectNote('');

    if (isLiveMode) {
      try {
        const resp = await fetch('/api/draft-governance-rule', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            draftIdea: policyDraftIdea.trim() || editingPolicy.description,
            name: editingPolicy.name,
            category: editingPolicy.category,
            scope: editingPolicy.scope,
            enforcement: editingPolicy.enforcement,
            existingRule: editingPolicy._isNew ? null : editingPolicy,
            directorModel: selectedDirectorModel,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Governance Architect failed');
        const r = data.result;
        setEditingPolicy((prev) => ({
          ...prev,
          name: r.name || prev.name,
          category: r.category || prev.category,
          enforcement: prev.locked ? prev.enforcement : (r.enforcement || prev.enforcement),
          scope: r.scope || prev.scope,
          regulatoryRef: r.regulatoryRef || prev.regulatoryRef,
          description: r.description || prev.description,
          ruleDefinition: r.ruleDefinition || prev.ruleDefinition,
          triggerKeywordsText: Array.isArray(r.triggerKeywords)
            ? r.triggerKeywords.join(', ')
            : prev.triggerKeywordsText,
          negativePromptSnippet: r.negativePromptSnippet ?? prev.negativePromptSnippet,
        }));
        setPolicyArchitectNote(r.rationale || `Fleshed out using ${data.model}`);
        refreshAuditLogs();
        showToast(`Gemini Governance Architect (${data.model}) fleshed out policy definition`);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        setIsDraftingPolicy(false);
      }
      return;
    }

    // Demo Mode intelligent synthesis
    await new Promise((r) => setTimeout(r, 650));
    const lower = brief.toLowerCase();
    const isAlcohol = /alcohol|wine|beer|spirits|drink|prosecco/.test(lower);
    const isKids = /child|kid|under-18|minor|school/.test(lower);
    const title =
      editingPolicy.name.trim() ||
      (isAlcohol
        ? 'UK BCAP Alcohol & Responsible Drinking Guardrail'
        : isKids
        ? 'Under-18 & Child Safety Advertising Protection'
        : `M&S ${editingPolicy.category} Guardrail`);
    const regRef = isAlcohol
      ? 'UK ASA CAP Code Section 18 (Alcohol)'
      : isKids
      ? 'UK ASA CAP Code Section 5 (Children) & M&S Safeguarding'
      : 'UK ASA CAP Code & M&S Enterprise Brand Standards (2026)';
    const kws = isAlcohol
      ? 'binge, drunk, teenager drinking, reckless drinking, cheap booze'
      : isKids
      ? 'unsupervised child, toddler alone, unsafe toy, child model'
      : 'unverified claim, competitor logo, guaranteed cure, counterfeit';

    setEditingPolicy((prev) => ({
      ...prev,
      name: title,
      regulatoryRef: prev.regulatoryRef || regRef,
      description: `Enforces Marks & Spencer enterprise standards for ${brief.replace(/\.$/, '')} across ${prev.scope} creative workflows.`,
      ruleDefinition: `All Flow Studio prompts, storyboards, and generated media within ${prev.scope} must comply with ${regRef}. Pre-flight inspection automatically flags or blocks briefs violating "${brief}" and requires Legal / Brand Governance sign-off before DAM export.`,
      triggerKeywordsText: prev.triggerKeywordsText || kws,
      negativePromptSnippet: prev.negativePromptSnippet || 'no unapproved regulatory badges, no non-compliant visual claims',
    }));
    setPolicyArchitectNote('Fleshed out in Demo Mode (connect Vertex AI / Gemini API key for live Gemini 3.5 Flash legal synthesis).');
    setIsDraftingPolicy(false);
    showToast('Governance rule definition expanded');
  };

  const handleSavePolicy = (e) => {
    e.preventDefault();
    if (!editingPolicy || !editingPolicy.name.trim()) return;
    const keywords = (editingPolicy.triggerKeywordsText || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanPolicy = {
      id: editingPolicy.id,
      name: editingPolicy.name.trim(),
      category: editingPolicy.category,
      scope: editingPolicy.scope || 'All Sub-Brands',
      enforcement: editingPolicy.enforcement,
      regulatoryRef: editingPolicy.regulatoryRef.trim(),
      description: editingPolicy.description.trim(),
      ruleDefinition: editingPolicy.ruleDefinition.trim(),
      triggerKeywords: keywords,
      negativePromptSnippet: (editingPolicy.negativePromptSnippet || '').trim(),
      locked: Boolean(editingPolicy.locked),
      enabled: editingPolicy.enabled !== false,
    };

    const nextList = editingPolicy._isNew
      ? [cleanPolicy, ...policies]
      : policies.map((p) => (p.id === cleanPolicy.id ? cleanPolicy : p));
    persistPolicies(nextList);

    logAudit({
      action: editingPolicy._isNew ? 'POLICY_CREATED' : 'POLICY_UPDATED',
      resource: `${cleanPolicy.name} (${cleanPolicy.scope})`,
      model: 'Enterprise Governance Engine',
      governance: `${cleanPolicy.enforcement} • ${keywords.length} pre-flight triggers • ${cleanPolicy.regulatoryRef || cleanPolicy.category}`,
      status: 'SUCCESS',
    });
    setEditingPolicy(null);
    showToast(editingPolicy._isNew ? `Created governance rule "${cleanPolicy.name}" — now active in Flow Studio` : `Updated "${cleanPolicy.name}"`);
  };

  const handleDeletePolicy = (pol) => {
    if (pol.locked) return;
    const nextList = policies.filter((p) => p.id !== pol.id);
    persistPolicies(nextList);
    logAudit({
      action: 'POLICY_DELETED',
      resource: pol.name,
      model: 'Enterprise Governance Engine',
      governance: 'Removed custom governance control',
      status: 'SUCCESS',
    });
    setEditingPolicy(null);
    showToast(`Deleted governance rule "${pol.name}"`);
  };

  const handleGrantAccess = (e) => {
    e.preventDefault();
    if (!inviteForm.name.trim() || !inviteForm.email.trim()) return;
    const iamMap = {
      'VP Brand Governance': 'roles/flow.enterpriseAdmin',
      'Creative Director': 'roles/flow.approver',
      'Studio Designer': 'roles/flow.creator',
      'External Agency (Scoped)': 'roles/flow.agencyCreator',
      'Legal & ASA Reviewer': 'roles/flow.complianceReviewer',
    };
    const newMember = {
      id: `usr-${Date.now()}`,
      name: inviteForm.name.trim(),
      email: inviteForm.email.trim(),
      role: inviteForm.role,
      department: inviteForm.department,
      iamRole: iamMap[inviteForm.role] || 'roles/flow.creator',
      scope: inviteForm.role.includes('Agency') ? 'Campaign Scoped • Watermarked Only' : 'Department Workspace Access',
      expiry: inviteForm.expiry,
      status: 'Active',
    };
    setMembers((prev) => [newMember, ...prev]);
    logAudit({
      action: 'IAM_ACCESS_GRANTED',
      resource: `${newMember.email} (${newMember.iamRole})`,
      model: 'Cloud IAM / Flow Enterprise',
      governance: `${newMember.department} • ${newMember.expiry}`,
      status: 'SUCCESS',
    });
    setShowInviteModal(false);
    setInviteForm({
      name: '',
      email: '',
      role: 'External Agency (Scoped)',
      department: 'External Agencies (Mother / Odd)',
      expiry: 'Expires 30 Days',
    });
    showToast(`Granted ${newMember.iamRole} to ${newMember.name}`);
  };

  const handleRoomUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const base64 = dataUrl.split(',')[1];
      setRoomImage({
        name: file.name.replace(/\.[^.]+$/, ''),
        url: dataUrl,
        base64,
        mimeType: file.type || 'image/jpeg',
      });
      setStagedRoomUrl(dataUrl);
      setRoomHotspots([]);
      setPinnedHotspotId(null);
      setShowOriginalRoom(false);
      showToast(`Loaded room photo "${file.name}" — select M&S products and click Generate`);
    };
    reader.readAsDataURL(file);
  };

  const handleCustomProductUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const base64 = dataUrl.split(',')[1];
      const newProd = {
        id: `sku-custom-${Date.now()}`,
        sku: `MS-${Math.floor(10000 + Math.random() * 89999)}`,
        name: file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        category: 'Custom Upload',
        subBrand: 'M&S Home',
        price: '£49.00',
        wasPrice: null,
        dealBadge: 'New Arrival',
        rating: 4.9,
        reviews: 84,
        placementHint: 'placed naturally in a prominent, well-lit spot in the room',
        image: dataUrl,
        base64,
        mimeType: file.type || 'image/jpeg',
        description: 'Custom M&S catalog item uploaded for interactive room staging.',
      };
      setProductCatalog((prev) => [newProd, ...prev]);
      setSelectedProductIds((prev) => [...prev, newProd.id]);
      showToast(`Added "${newProd.name}" to product catalog`);
    };
    reader.readAsDataURL(file);
  };

  const removeMarkerPin = (prodId) => {
    setTargetPins((prev) => {
      const copy = { ...prev };
      delete copy[prodId];
      return copy;
    });
    setRoomHotspots((prev) => prev.filter((h) => h.productId !== prodId));
    if (pinnedHotspotId === prodId) setPinnedHotspotId(null);
    if (hoveredHotspotId === prodId) setHoveredHotspotId(null);
    if (placingProductId === prodId) setPlacingProductId(null);
    if (repositioningProductId === prodId) setRepositioningProductId(null);
  };

  const clearAllPins = () => {
    setTargetPins({});
    setRoomHotspots([]);
    setPinnedHotspotId(null);
    setHoveredHotspotId(null);
    setPlacingProductId(null);
    setRepositioningProductId(null);
    showToast('Cleared all pins from room & telemetry panel');
  };

  const toggleProductSelection = (id) => {
    const isRemoving = selectedProductIds.includes(id);
    if (isRemoving) {
      setSelectedProductIds((prev) => prev.filter((x) => x !== id));
      removeMarkerPin(id);
      setStagePreFlight(null);
    } else {
      const nextSelected = [...selectedProductIds, id].slice(0, 6);
      setSelectedProductIds(nextSelected);
      setStagePreFlight(null);
      if (placementMode === 'pinned') {
        // Drop an immediately draggable pin at a clean non-overlapping default coordinate
        const idx = nextSelected.length - 1;
        const defaultX = Math.min(82, 22 + (idx % 3) * 26);
        const defaultY = idx < 3 ? 46 : 68;
        setTargetPins((prev) => ({ ...prev, [id]: prev[id] || { x: defaultX, y: defaultY } }));
        setRoomHotspots((prev) =>
          prev.some((h) => h.productId === id)
            ? prev
            : [...prev, { productId: id, x: defaultX, y: defaultY, placementNote: 'Drag pin to exact spot' }]
        );
        setPlacingProductId(id);
        showToast('Pin dropped on room — drag it directly to your exact spot');
      }
    }
  };

  // Smooth 60fps drag-and-drop pin movement across the room image
  useEffect(() => {
    if (!draggingProductId) return;
    const handlePointerMove = (e) => {
      if (!stageCanvasRef.current) return;
      const rect = stageCanvasRef.current.getBoundingClientRect();
      const x = Math.min(97, Math.max(3, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
      const y = Math.min(97, Math.max(3, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));
      setTargetPins((prev) => ({ ...prev, [draggingProductId]: { x, y } }));
      setRoomHotspots((prev) => {
        const exists = prev.some((h) => h.productId === draggingProductId);
        if (exists) {
          return prev.map((h) =>
            h.productId === draggingProductId
              ? { ...h, x, y, placementNote: 'Positioned by drag' }
              : h
          );
        }
        return [...prev, { productId: draggingProductId, x, y, placementNote: 'Positioned by drag' }];
      });
      setCursorCoords({
        x,
        y,
        px: Math.round((x / 100) * roomImgDims.w),
        py: Math.round((y / 100) * roomImgDims.h),
      });
    };
    const handlePointerUp = () => {
      setDraggingProductId(null);
      setStagePreFlight(null);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [draggingProductId, roomImgDims]);

  const handleRunStagePreFlight = async () => {
    const chosen = productCatalog.filter((p) => selectedProductIds.includes(p.id));
    if (chosen.length === 0) {
      setStagingError('Select at least one M&S accessory first.');
      return null;
    }
    setStagingError('');
    setIsRunningPreFlight(true);
    try {
      const resp = await fetch('/api/preflight-stage', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          roomImage,
          products: chosen,
          placementMode,
          targetPins,
          styleNote: roomStyleNote,
          activePolicies: policies,
          directorModel: selectedDirectorModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Pre-flight check failed');
      setStagePreFlight(data);
      refreshAuditLogs();
      if (data.status === 'BLOCK') {
        showToast('Governance Pre-Flight BLOCKED — review policy/privacy flags', 'error');
      } else if (data.status === 'WARN') {
        showToast(`Governance Pre-Flight passed with advisories (Score ${data.score}/100)`, 'warn');
      } else {
        showToast(`Governance & Surface Pre-Flight PASSED (${data.score}/100)`);
      }
      return data;
    } catch (err) {
      setStagingError(err.message);
      return null;
    } finally {
      setIsRunningPreFlight(false);
    }
  };

  const handleGenerateAllPackshots = async () => {
    if (!isLiveMode) {
      setShowApiModal(true);
      showToast('Connect your Argolis Project + Token or Gemini API Key to generate studio packshots', 'warn');
      return;
    }
    setIsGeneratingPackshots(true);
    setStagingError('');
    let doneCount = 0;
    const targets = productCatalog.filter((p) => p.image?.startsWith('/assets/ms-acc-'));
    for (let i = 0; i < targets.length; i++) {
      const prod = targets[i];
      const fileName = prod.image.split('/').pop().split('?')[0];
      setPackshotProgress(`Generating ${i + 1}/${targets.length}: ${prod.name.slice(0, 26)}...`);
      try {
        const resp = await fetch('/api/generate-catalog-packshot', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            fileName,
            name: prod.name,
            description: prod.description,
            category: prod.category,
            imageModel: selectedImageModel,
          }),
        });
        const data = await resp.json();
        if (resp.ok && data.imageUrl) {
          doneCount++;
          setProductCatalog((prev) =>
            prev.map((p) => (p.id === prod.id ? { ...p, image: data.imageUrl } : p))
          );
        }
      } catch {}
    }
    setIsGeneratingPackshots(false);
    setPackshotProgress('');
    showToast(`Generated ${doneCount}/${targets.length} studio-white M&S Living Room packshots with Gemini!`);
  };

  const handleStageRoom = async () => {
    const chosen = productCatalog.filter((p) => selectedProductIds.includes(p.id));
    if (chosen.length === 0) {
      setStagingError('Select at least one M&S product from the catalog first.');
      return;
    }
    setStagingError('');
    setStagingAudit(null);

    // Mandatory Governance Pre-Flight Check before burning image generation quota
    let pre = stagePreFlight;
    if (!pre) {
      pre = await handleRunStagePreFlight();
    }
    if (pre?.status === 'BLOCK') {
      setStagingError('Blocked by Enterprise Governance Pre-Flight Check. Resolve the flagged privacy or policy issue before staging.');
      return;
    }

    setIsStagingRoom(true);
    setShowOriginalRoom(false);
    setRepositioningProductId(null);
    setPlacingProductId(null);

    if (!isLiveMode) {
      await new Promise((r) => setTimeout(r, 950));
      const tpl = window.MS_DATA.roomTemplates.find((t) => t.image === roomImage.url);
      const mapped = chosen.map((p, idx) => {
        const userPin = placementMode === 'pinned' ? targetPins[p.id] : null;
        if (userPin) {
          return {
            productId: p.id,
            x: userPin.x,
            y: userPin.y,
            placementNote: 'Placed at your exact target marker',
          };
        }
        const presetSpot = tpl?.defaultHotspots?.find((h) => h.productId === p.id);
        return (
          presetSpot || {
            productId: p.id,
            x: Math.min(82, Math.max(18, 22 + idx * 17)),
            y: Math.min(76, Math.max(28, 56 + (idx % 2 === 0 ? -12 : 10))),
            placementNote: p.placementHint || 'Staged in room',
          }
        );
      });
      setStagedRoomUrl(roomImage.url);
      setRoomHotspots(mapped);
      setPinnedHotspotId(mapped[0]?.productId || null);
      setStagingModelUsed('gemini-nano-banana-3 (Demo Preview)');
      logAudit({
        action: 'SHOPPABLE_ROOM_STAGED',
        resource: `Image Product Studio • ${chosen.length} SKUs staged in ${roomImage.name}`,
        model: 'gemini-nano-banana-3 (Demo)',
        governance: `${mapped.length} Shoppable Hotspots Mapped`,
        status: 'SUCCESS',
      });
      setIsStagingRoom(false);
      showToast('Shoppable hotspots mapped in Demo Mode — connect Vertex AI / API key for live Gemini image staging');
      return;
    }

    try {
      const resp = await fetch('/api/stage-room', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          roomImage: { url: stagedRoomUrl, ...(stagedRoomUrl === roomImage.url ? roomImage : {}) },
          products: chosen,
          placementMode,
          strictMaskLock,
          targetPins,
          styleNote: roomStyleNote,
          imageModel: selectedImageModel,
          directorModel: selectedDirectorModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Room staging failed');
      setEditHistory((prev) => [...prev, stagedRoomUrl]);
      setStagedRoomUrl(data.imageUrl);
      setRoomHotspots(data.hotspots || []);
      setStagingAudit(data.audit || null);
      setPinnedHotspotId(data.hotspots?.[0]?.productId || null);
      setStagingModelUsed(
        `${data.modelUsed}${data.usedBinaryMask ? ' (Binary Mask Lock)' : data.usedVisualGuide ? ' (Visual Guide)' : ''} → ${data.detectionModelUsed ? `${data.detectionModelUsed} QA` : 'Detection Pending'}`
      );
      if (data.detectionErrors?.length) {
        setStagingError(`Image staged, but object detection warning: ${data.detectionErrors[0]}`);
      }
      refreshAuditLogs();
      showToast(
        data.audit
          ? `Staged & Audited — Preservation ${data.audit.roomPreservationScore}% • Spatial ${data.audit.spatialAccuracyScore}%`
          : `Staged ${chosen.length} M&S accessories • ${data.hotspots?.length || 0} hotspots verified`
      );
    } catch (err) {
      setStagingError(err.message);
    } finally {
      setIsStagingRoom(false);
    }
  };

  const handleStageCanvasClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(98, Math.max(2, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
    const y = Math.min(98, Math.max(2, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));

    // Determine which product we are placing or moving
    let activeTargetId = repositioningProductId || placingProductId;
    if (!activeTargetId && placementMode === 'pinned') {
      // Auto-pick first selected product that doesn't have a pin yet
      activeTargetId = selectedProductIds.find(
        (id) => !targetPins[id] && !roomHotspots.some((h) => h.productId === id)
      );
    }
    if (!activeTargetId) return;

    const prod = productCatalog.find((p) => p.id === activeTargetId);
    if (!selectedProductIds.includes(activeTargetId)) {
      setSelectedProductIds((prev) => [...prev, activeTargetId].slice(0, 6));
    }

    // Update targetPins (when in Pin-to-Place or if targetPin already exists)
    if (placementMode === 'pinned' || targetPins[activeTargetId]) {
      setTargetPins((prev) => ({ ...prev, [activeTargetId]: { x, y } }));
    }

    // Always upsert into roomHotspots so the pin is immediately visible & synced across views
    setRoomHotspots((prev) => {
      const exists = prev.some((h) => h.productId === activeTargetId);
      if (exists) {
        return prev.map((h) =>
          h.productId === activeTargetId
            ? { ...h, x, y, placementNote: 'Manual pin placement' }
            : h
        );
      }
      return [
        ...prev,
        {
          productId: activeTargetId,
          x,
          y,
          placementNote: placementMode === 'pinned' ? 'Target pin' : 'Manual pin placement',
        },
      ];
    });

    setPinnedHotspotId(activeTargetId);
    setRepositioningProductId(null);

    if (placementMode === 'pinned') {
      const nextUnpinned = selectedProductIds.find(
        (id) => id !== activeTargetId && !targetPins[id] && !roomHotspots.some((h) => h.productId === id)
      );
      setPlacingProductId(nextUnpinned || null);
    } else {
      setPlacingProductId(null);
    }

    showToast(`Pin set for "${prod?.name || 'Product'}" at (${x}%, ${y}%)`);
  };

  // Nano Banana 3 Interactive Mask Brush Helpers
  const clearMaskCanvas = () => {
    const canvas = maskCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasPaintedMask(false);
  };

  const paintOnMask = (e) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = nb3Tool === 'erase' ? 'rgba(220, 38, 38, 0.55)' : 'rgba(0, 76, 63, 0.55)';
    ctx.beginPath();
    ctx.arc(x, y, (brushSize / 2) * scaleX, 0, Math.PI * 2);
    ctx.fill();
    setHasPaintedMask(true);
  };

  const exportBinaryMaskPngBase64 = () => {
    const src = maskCanvasRef.current;
    if (!src || !hasPaintedMask) return null;
    // Build pure black (#000000) + pure white (#FFFFFF) binary PNG matching exact roomImgDims WxH
    const out = document.createElement('canvas');
    out.width = roomImgDims.w;
    out.height = roomImgDims.h;
    const octx = out.getContext('2d');
    octx.fillStyle = '#000000';
    octx.fillRect(0, 0, out.width, out.height);

    const tmp = document.createElement('canvas');
    tmp.width = roomImgDims.w;
    tmp.height = roomImgDims.h;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(src, 0, 0, out.width, out.height);
    const imgData = tctx.getImageData(0, 0, out.width, out.height);
    const outData = octx.getImageData(0, 0, out.width, out.height);
    for (let i = 0; i < imgData.data.length; i += 4) {
      if (imgData.data[i + 3] > 20) {
        outData.data[i] = 255;
        outData.data[i + 1] = 255;
        outData.data[i + 2] = 255;
        outData.data[i + 3] = 255;
      }
    }
    octx.putImageData(outData, 0, 0);
    return out.toDataURL('image/png').split(',')[1];
  };

  const handleNb3Edit = async (operation, extra = {}) => {
    if (!isLiveMode) {
      setShowApiModal(true);
      showToast('Connect your Argolis Project + Token or Gemini API Key to run live Nano Banana 3 editing', 'warn');
      return;
    }
    const maskBase64 = operation === 'remove' || operation === 'recolor' ? exportBinaryMaskPngBase64() : null;
    if (operation === 'remove' && !maskBase64 && !nb3EditNote.trim()) {
      setStagingError('Paint over the object(s) to remove on the room image, or describe what to remove.');
      return;
    }

    setStagingError('');
    setIsRunningNb3(true);
    try {
      const currentUrl = showOriginalRoom ? roomImage.url : stagedRoomUrl;
      const basePayload =
        currentUrl === roomImage.url && roomImage.base64
          ? { base64: roomImage.base64, mimeType: roomImage.mimeType }
          : { url: currentUrl };

      const resp = await fetch('/api/nb3-edit', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          operation,
          baseImage: basePayload,
          maskBase64,
          prompt: nb3EditNote,
          targetHex: nb3RecolorHex,
          targetSubject: nb3EditNote,
          upscaleSize: extra.upscaleSize || '2K',
          model: selectedImageModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `Nano Banana 3 ${operation} failed`);

      if (operation === 'cutout') {
        setNb3CutoutUrl(data.imageUrl);
        showToast('Transparent RGBA PNG cutout extracted with Nano Banana 3!');
      } else {
        setEditHistory((prev) => [...prev, stagedRoomUrl]);
        setStagedRoomUrl(data.imageUrl);
        setShowOriginalRoom(false);
        clearMaskCanvas();
        setStagingModelUsed(`${data.modelUsed} • ${data.description}`);
        showToast(`${data.description} complete — ready for next step or staging!`);
      }
      refreshAuditLogs();
    } catch (err) {
      setStagingError(err.message);
    } finally {
      setIsRunningNb3(false);
    }
  };

  const handleUndoRoomEdit = () => {
    if (editHistory.length === 0) return;
    const prevUrl = editHistory[editHistory.length - 1];
    setEditHistory((prev) => prev.slice(0, -1));
    setStagedRoomUrl(prevUrl);
    setShowOriginalRoom(false);
    clearMaskCanvas();
    showToast('Stepped back to previous image edit');
  };

  const totalStoryboardSeconds = storyboard.reduce((acc, s) => acc + s.duration, 0);
  const pendingCount = assets.filter((a) => a.status === 'PENDING_CD' || a.status === 'PENDING_LEGAL').length;

  return (
    <div className="min-h-screen flex flex-col bg-white text-ms-black">
      {/* Top Enterprise Masthead — Authentic M&S Editorial Restraint */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-ms-border">
        <div className="max-w-[1600px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          {/* M&S Lockup */}
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-3.5">
              <div className="flex flex-col items-center leading-none select-none">
                <span className="ms-wordmark text-[22px] text-ms-black">M&amp;S</span>
                <span className="ms-est text-ms-slate mt-0.5">EST. 1884</span>
              </div>
              <div className="h-7 w-px bg-ms-border" />
              <div>
                <div className="text-[13px] font-medium tracking-[0.06em] uppercase text-ms-black leading-tight">
                  Creative Studio
                </div>
                <div className="text-[11px] text-ms-slate flex items-center gap-1.5">
                  <span>Powered by Google Cloud Vertex AI • Gemini Omni &amp; Nano Banana 3</span>
                  <span className="text-ms-border">•</span>
                  <span className="text-ms-green font-medium">europe-west2</span>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="hidden lg:flex items-center gap-1">
            {[
              { id: 'studio', label: 'Video Studio', icon: 'clapperboard' },
              { id: 'product-studio', label: 'Image Product Studio', icon: 'scan-search' },
              { id: 'audiences', label: 'Sparks CRM', icon: 'target' },
              { id: 'campaigns', label: 'Library', icon: 'layout-grid' },
              { id: 'workflows', label: 'Approvals', icon: 'check-circle-2', badge: pendingCount },
              { id: 'governance', label: 'Governance', icon: 'shield-check' },
              { id: 'access', label: 'Access & Spend', icon: 'users' },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 text-[12.5px] font-medium tracking-wide transition-colors flex items-center gap-2 border-b-2 ${
                    active
                      ? 'border-ms-green text-ms-black'
                      : 'border-transparent text-ms-slate hover:text-ms-black'
                  }`}
                >
                  <Icon name={tab.icon} className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 bg-ms-green text-white text-[10px] font-semibold rounded-full">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Enterprise Controls */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowApiModal(true)}
              className={`px-3 py-1.5 text-[12px] font-medium border transition-colors flex items-center gap-2 ${
                isLiveMode
                  ? 'bg-ms-greenSoft border-ms-green/30 text-ms-green hover:bg-ms-green hover:text-white'
                  : 'bg-ms-stone border-ms-border text-ms-charcoal hover:border-ms-black'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isLiveMode ? 'bg-ms-green' : 'bg-ms-gold'}`} />
              <span>
                {gcpProject.trim()
                  ? `Live Vertex AI (${gcpProject.trim()})`
                  : isLiveMode
                  ? 'Live Flow / Gemini API'
                  : 'Demo Mode • Connect API Key'}
              </span>
              <Icon name="key-round" className="w-3.5 h-3.5" />
            </button>

            <div className="hidden xl:flex items-center gap-2.5 pl-2 border-l border-ms-border">
              <div className="w-8 h-8 bg-ms-black text-white text-[11px] font-medium flex items-center justify-center tracking-wider">
                SJ
              </div>
              <div className="leading-tight">
                <div className="text-[12px] font-medium text-ms-black">Sarah Jenkins</div>
                <div className="text-[10.5px] text-ms-slate">VP Brand Governance</div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto">
        {/* ================= TAB 1: FLOW STUDIO ================= */}
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-4rem)]">
            {/* Left Creative Controls Rail */}
            <aside className="lg:col-span-4 xl:col-span-3 border-r border-ms-border bg-ms-stone/60 p-5 space-y-5 overflow-y-auto">
              {/* Sub-Brand Context Switcher */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate">
                    M&amp;S Sub-Brand DNA
                  </label>
                  <span className="text-[10.5px] text-ms-green font-medium">Auto-Guardrails</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {window.MS_DATA.subBrands.map((b) => {
                    const active = subBrand === b.id;
                    return (
                      <button
                        key={b.id}
                        onClick={() => {
                          setSubBrand(b.id);
                          setCamera(b.defaultCamera);
                          setLighting(b.defaultLighting);
                        }}
                        className={`text-left px-3 py-2 border transition-all ${
                          active
                            ? 'bg-ms-black text-white border-ms-black'
                            : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black/40'
                        }`}
                      >
                        <div className="text-[12px] font-medium">{b.id}</div>
                        <div className={`text-[10px] truncate ${active ? 'text-white/70' : 'text-ms-slate'}`}>
                          {b.tagline}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Flow Generation Mode */}
              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate mb-2">
                  Vertex AI Creation Mode
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'video', label: 'Text to Video', sub: 'Veo 3.1 + Audio' },
                    { id: 'image', label: 'Editorial Still', sub: 'Gemini Image 4K' },
                    { id: 'ingredients', label: 'Ingredients to Video', sub: 'Product Lock (x3)' },
                    { id: 'frames', label: 'First & Last Frame', sub: 'Exact Transition' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setGenMode(m.id)}
                      className={`text-left px-3 py-2 border transition-all ${
                        genMode === m.id
                          ? 'bg-ms-green text-white border-ms-green'
                          : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-green/50'
                      }`}
                    >
                      <div className="text-[12px] font-medium">{m.label}</div>
                      <div className={`text-[10px] ${genMode === m.id ? 'text-white/80' : 'text-ms-slate'}`}>
                        {m.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Ingredients / Reference Assets Tray */}
              <div className="bg-white border border-ms-border p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ms-black">
                      Flow Ingredients ({selectedIngredients.length}/3)
                    </div>
                    <div className="text-[10.5px] text-ms-slate">
                      Lock M&amp;S garments, food packshots &amp; sets
                    </div>
                  </div>
                  <label className="cursor-pointer px-2 py-1 text-[11px] font-medium border border-ms-border hover:border-ms-black bg-ms-stone transition-colors flex items-center gap-1">
                    <Icon name="upload" className="w-3 h-3" />
                    <span>Upload</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'ingredient')} />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-1.5 mt-2.5">
                  {[...uploadedAssets, ...window.MS_DATA.ingredientsLibrary].slice(0, 6).map((ing) => {
                    const selected = selectedIngredients.some((i) => i.id === ing.id);
                    return (
                      <button
                        key={ing.id}
                        onClick={() => toggleIngredient(ing)}
                        title={`${ing.name} (${ing.sku})`}
                        className={`group relative aspect-square overflow-hidden border-2 transition-all ${
                          selected ? 'border-ms-green ring-1 ring-ms-green' : 'border-transparent hover:border-ms-black/30'
                        }`}
                      >
                        <img src={ing.image} alt={ing.name} className="w-full h-full object-cover" />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-1.5 text-left">
                          <div className="text-[9.5px] text-white font-medium leading-tight truncate">{ing.name}</div>
                        </div>
                        {selected && (
                          <div className="absolute top-1 right-1 w-4 h-4 bg-ms-green text-white flex items-center justify-center text-[10px]">
                            ✓
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* First & Last Frame Picker (when frames mode active) */}
              {genMode === 'frames' && (
                <div className="bg-white border border-ms-border p-3.5 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ms-black">
                    Keyframe Interpolation
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="cursor-pointer border border-dashed border-ms-border hover:border-ms-green p-2.5 text-center bg-ms-stone/50">
                      {startFrame ? (
                        <img src={startFrame.image} alt="Start" className="w-full h-16 object-cover mb-1" />
                      ) : (
                        <Icon name="image-plus" className="w-4 h-4 mx-auto text-ms-slate mb-1" />
                      )}
                      <div className="text-[10.5px] font-medium">Start Frame</div>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'startFrame')} />
                    </label>
                    <label className="cursor-pointer border border-dashed border-ms-border hover:border-ms-green p-2.5 text-center bg-ms-stone/50">
                      {endFrame ? (
                        <img src={endFrame.image} alt="End" className="w-full h-16 object-cover mb-1" />
                      ) : (
                        <Icon name="image-plus" className="w-4 h-4 mx-auto text-ms-slate mb-1" />
                      )}
                      <div className="text-[10.5px] font-medium">End Frame</div>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'endFrame')} />
                    </label>
                  </div>
                </div>
              )}

              {/* Cinematography & Output Specs */}
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-ms-slate mb-1">
                      Aspect Ratio
                    </label>
                    <select
                      value={aspectRatio}
                      onChange={(e) => setAspectRatio(e.target.value)}
                      className="w-full bg-white border border-ms-border px-2.5 py-1.5 text-[12px] focus:outline-none focus:border-ms-black"
                    >
                      <option value="16:9">16:9 — TV / Web Hero</option>
                      <option value="9:16">9:16 — Reels / TikTok</option>
                      <option value="1:1">1:1 — M&amp;S.com PDP</option>
                      <option value="4:5">4:5 — Paid Social</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-ms-slate mb-1">
                      {genMode === 'image' ? 'Output Quality' : 'Duration / Res'}
                    </label>
                    {genMode === 'image' ? (
                      <select
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value)}
                        className="w-full bg-white border border-ms-border px-2.5 py-1.5 text-[12px] focus:outline-none focus:border-ms-black"
                      >
                        <option value="4K">4K Editorial</option>
                        <option value="2K">2K Fast Draft</option>
                      </select>
                    ) : (
                      <select
                        value={duration}
                        onChange={(e) => setDuration(Number(e.target.value))}
                        className="w-full bg-white border border-ms-border px-2.5 py-1.5 text-[12px] focus:outline-none focus:border-ms-black"
                      >
                        <option value={4}>4 sec • 1080p</option>
                        <option value={6}>6 sec • 1080p</option>
                        <option value={8}>8 sec • 1080p</option>
                      </select>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-ms-slate mb-1">
                    Camera Direction
                  </label>
                  <select
                    value={camera}
                    onChange={(e) => setCamera(e.target.value)}
                    className="w-full bg-white border border-ms-border px-2.5 py-1.5 text-[12px] focus:outline-none focus:border-ms-black"
                  >
                    <option>Macro Slow-Mo Dolly-In</option>
                    <option>35mm Editorial Tracking</option>
                    <option>85mm Gentle Orbit</option>
                    <option>Architectural Slow Pan</option>
                    <option>Dynamic Gimbal Follow</option>
                    <option>Static Tripod Packshot</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-ms-slate mb-1">
                    Lighting Profile
                  </label>
                  <select
                    value={lighting}
                    onChange={(e) => setLighting(e.target.value)}
                    className="w-full bg-white border border-ms-border px-2.5 py-1.5 text-[12px] focus:outline-none focus:border-ms-black"
                  >
                    <option>Chiaroscuro Studio</option>
                    <option>Overcast London Daylight</option>
                    <option>Cotswolds Golden Hour</option>
                    <option>Candlelit Chiaroscuro</option>
                    <option>Sunlit Linen Interior</option>
                    <option>Crisp Sunrise Mist</option>
                  </select>
                </div>

                {genMode !== 'image' && (
                  <div className="flex items-center justify-between bg-white border border-ms-border px-3 py-2.5">
                    <div>
                      <div className="text-[12px] font-medium text-ms-black">Native Synchronized Audio</div>
                      <div className="text-[10.5px] text-ms-slate">Veo Foley, ambience &amp; dialogue</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNativeAudio(!nativeAudio)}
                      data-checked={nativeAudio}
                      className="ms-toggle"
                      aria-label="Toggle Native Synchronized Audio"
                    />
                  </div>
                )}
              </div>

              {/* Quick Demo Presets */}
              <div className="pt-2 border-t border-ms-border">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate mb-2">
                  One-Click Demo Briefs
                </div>
                <div className="space-y-1.5">
                  {window.MS_DATA.demoPresets.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => applyPreset(p)}
                      className="w-full text-left px-2.5 py-2 bg-white border border-ms-border hover:border-ms-black transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="text-[11.5px] font-medium text-ms-charcoal truncate">{p.label}</span>
                      <Icon name="arrow-up-right" className="w-3.5 h-3.5 text-ms-slate shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            {/* Center/Right Studio Stage + Prompt + Flow Timeline */}
            <section className="lg:col-span-8 xl:col-span-9 flex flex-col bg-white">
              {/* Active Sparks CRM Cohort Context Strip */}
              {activeCohort && (
                <div className="px-6 py-2.5 bg-ms-greenSoft/75 border-b border-ms-green/20 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-2 py-0.5 bg-ms-green text-white text-[10px] font-semibold uppercase tracking-wider">
                      Sparks CRM Cohort
                    </span>
                    <span className="font-semibold text-ms-black">{activeCohort.name}</span>
                    <span className="text-ms-slate">• {activeCohort.size}</span>
                    <span className="text-ms-slate">• AOV {activeCohort.aov}</span>
                    <span className="text-ms-green font-medium">• {activeCohort.channels.join(' / ')}</span>
                  </div>
                  <button
                    onClick={() => setActiveTab('audiences')}
                    className="text-[11px] font-medium text-ms-green hover:underline flex items-center gap-1"
                  >
                    <span>Switch Cohort</span>
                    <Icon name="arrow-right" className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Stage Header Bar */}
              <div className="px-6 py-3.5 border-b border-ms-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 bg-ms-green text-white text-[10.5px] font-medium uppercase tracking-wider">
                    {subBrand}
                  </span>
                  <h1 className="editorial-heading text-2xl font-medium text-ms-black">
                    {stageMedia.title}
                  </h1>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-ms-slate bg-ms-stone px-2.5 py-1 border border-ms-border">
                    SynthID ✓ • C2PA {stageMedia.c2pa}
                  </span>
                  <button
                    onClick={() => setShowApiInspector(!showApiInspector)}
                    className={`px-2.5 py-1 text-[11.5px] font-medium border transition-colors flex items-center gap-1.5 ${
                      showApiInspector
                        ? 'bg-ms-black text-white border-ms-black'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                    }`}
                  >
                    <Icon name="code-2" className="w-3.5 h-3.5" />
                    <span>API Inspector</span>
                  </button>
                </div>
              </div>

              {/* Viewport Canvas */}
              <div className="p-6 bg-ms-stone/40 border-b border-ms-border flex-1 flex flex-col justify-center">
                <div className="relative mx-auto w-full max-w-4xl bg-ms-black overflow-hidden shadow-sm border border-ms-border">
                  <div className={aspectRatio === '9:16' ? 'aspect-[9/16] max-h-[430px] mx-auto relative overflow-hidden' : 'aspect-video max-h-[430px] w-full relative overflow-hidden'}>
                    {stageMedia.type === 'video' ? (
                      <video
                        src={stageMedia.url}
                        controls
                        autoPlay
                        loop
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={stageMedia.url}
                        alt={stageMedia.title}
                        className={`w-full h-full object-cover transition-transform ${
                          stageMedia.type === 'demo-video' && stageMedia.isPlaying ? 'animate-ken-burns' : ''
                        }`}
                      />
                    )}

                    {/* Subtle Editorial Overlay Telemetry */}
                    <div className="absolute top-3 left-3 flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-black/75 backdrop-blur-sm text-white text-[10.5px] font-mono tracking-wide">
                        {stageMedia.model}
                      </span>
                      <span className="px-2 py-0.5 bg-ms-green/90 text-white text-[10.5px] font-medium">
                        Brand Score {stageMedia.brandScore}/100
                      </span>
                    </div>

                    {stageMedia.type === 'demo-video' && (
                      <div className="absolute bottom-3 inset-x-3 flex items-center justify-between bg-black/70 backdrop-blur-sm px-3.5 py-2 text-white">
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => setStageMedia((s) => ({ ...s, isPlaying: !s.isPlaying }))}
                            className="w-7 h-7 bg-white text-ms-black flex items-center justify-center hover:bg-ms-stone transition-colors"
                          >
                            <Icon name={stageMedia.isPlaying ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                          </button>
                          <div className="text-[11px]">
                            <div className="font-medium">
                              Simulated Motion Preview ({stageMedia.duration}s • 24fps • {nativeAudio ? 'Audio ON' : 'Muted'})
                            </div>
                            <div className="text-[10px] text-white/70 truncate max-w-md">
                              {audioCue || 'Connect Gemini API Key to render live MP4 via Veo 3.1'}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10.5px] font-mono text-white/80">{stageMedia.aspectRatio}</span>
                      </div>
                    )}

                    {/* Generating Overlay */}
                    {isGenerating && (
                      <div className="absolute inset-0 bg-ms-black/80 backdrop-blur-sm flex flex-col items-center justify-center text-white p-6 text-center">
                        <div className="w-10 h-10 border-2 border-white/25 border-t-white rounded-full animate-spin mb-4" />
                        <div className="editorial-heading text-2xl mb-1">Rendering on Vertex AI</div>
                        <div className="text-[12.5px] font-mono text-white/80 max-w-md">{genProgress}</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* API Inspector Panel */}
                {showApiInspector && (
                  <div className="mt-4 mx-auto w-full max-w-4xl bg-ms-black text-white p-4 border border-ms-charcoal">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                        Vertex AI / Gemini Wire Payload Inspector
                      </span>
                      <span className="text-[10.5px] font-mono text-white/60">
                        Tenant: ms-uk-flow-prod-01 • Zero-Data-Retention
                      </span>
                    </div>
                    <pre className="text-[11px] font-mono text-stone-200 overflow-x-auto leading-relaxed">
                      {JSON.stringify(
                        lastApiPayload || {
                          endpoint: `https://generativelanguage.googleapis.com/v1beta/models/${genMode === 'image' ? selectedImageModel : selectedVideoModel}:${genMode === 'image' ? 'generateContent' : 'predictLongRunning'}`,
                          mode: genMode,
                          subBrand,
                          parameters: { aspectRatio, durationSeconds: duration, resolution, generateAudio: nativeAudio },
                          referenceIngredients: selectedIngredients.map((i) => i.name),
                          governance: { synthId: true, c2pa: true, ukAsaGuardrail: true },
                        },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                )}
              </div>

              {/* Prompt Composer & Pre-Flight Governance Bar */}
              <div className="px-6 py-4 border-b border-ms-border bg-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ms-slate">
                      Director&apos;s Brief
                    </span>
                    <StatusBadge status={preFlight.status} />
                    {preFlight.issues.length > 0 && (
                      <span className={`text-[11.5px] ${preFlight.status === 'BLOCK' ? 'text-ms-crimson font-medium' : 'text-ms-gold'}`}>
                        {preFlight.issues[0]}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-ms-slate">
                    Model: <span className="font-mono text-ms-black">{genMode === 'image' ? selectedImageModel : selectedVideoModel}</span>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row gap-3">
                  <div className="flex-1 space-y-2">
                    <textarea
                      rows={2}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Describe your Marks & Spencer scene, product reveal, or fashion sequence..."
                      className="w-full border border-ms-border focus:border-ms-black p-3 text-[13px] leading-relaxed focus:outline-none resize-none"
                    />
                    {genMode !== 'image' && nativeAudio && (
                      <div className="flex items-center gap-2 border border-ms-border bg-ms-stone/50 px-3 py-1.5">
                        <Icon name="volume-2" className="w-3.5 h-3.5 text-ms-green" />
                        <input
                          type="text"
                          value={audioCue}
                          onChange={(e) => setAudioCue(e.target.value)}
                          placeholder="Veo Native Audio cue (e.g. crisp footsteps, pouring caramel, soft London rain)..."
                          className="w-full bg-transparent text-[12px] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex md:flex-col gap-2 shrink-0 md:w-52">
                    <button
                      onClick={handleEnhancePrompt}
                      disabled={isEnhancing || isGenerating}
                      className="flex-1 px-4 py-2.5 border border-ms-black bg-white hover:bg-ms-stone text-ms-black text-[12px] font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Icon name="sparkles" className="w-3.5 h-3.5 text-ms-green" />
                      <span>{isEnhancing ? 'Directing...' : 'M&S Brand Director'}</span>
                    </button>
                    <button
                      onClick={handleGenerate}
                      disabled={isGenerating || preFlight.status === 'BLOCK'}
                      className="flex-1 px-4 py-2.5 bg-ms-green hover:bg-ms-greenDark text-white text-[12.5px] font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Icon name={genMode === 'image' ? 'image' : 'film'} className="w-4 h-4" />
                      <span>{isGenerating ? 'Rendering...' : genMode === 'image' ? 'Generate Still' : 'Generate Video'}</span>
                    </button>
                    <button
                      onClick={addCurrentToStoryboard}
                      disabled={isGenerating}
                      className="flex-1 px-4 py-2 bg-ms-stone border border-ms-border hover:border-ms-black text-ms-black text-[12px] font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40"
                    >
                      <Icon name="plus" className="w-3.5 h-3.5 text-ms-green" />
                      <span>Add to Timeline</span>
                    </button>
                  </div>
                </div>

                {genError && (
                  <div className="p-3 bg-ms-crimsonSoft border border-ms-crimson/25 text-ms-crimson text-[12px] flex items-center gap-2">
                    <Icon name="alert-triangle" className="w-4 h-4 shrink-0" />
                    <span>{genError}</span>
                  </div>
                )}

                {directorFeedback && (
                  <div className="p-3 bg-ms-stone border border-ms-border text-[12px] flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-ms-black flex items-center gap-2">
                        <span>M&amp;S Brand Director Assessment</span>
                        <StatusBadge status={directorFeedback.complianceStatus} />
                        <span className="font-mono text-[11px] text-ms-green">Score: {directorFeedback.brandScore}/100</span>
                      </div>
                      <p className="text-ms-charcoal mt-1">{directorFeedback.directorRationale}</p>
                      {directorFeedback.complianceNotes?.length > 0 && (
                        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ms-slate">
                          {directorFeedback.complianceNotes.map((n, idx) => (
                            <li key={idx}>• {n}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Google Flow Storyboard & Reel Stitcher Timeline Dock */}
              <div className="px-6 py-4 bg-ms-stone/60">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ms-black">
                      Flow Sequence &amp; Reel Stitcher
                    </span>
                    <span className="text-[11.5px] font-mono text-ms-slate">
                      {storyboard.length} Scenes • {totalStoryboardSeconds}s • {aspectRatio} • 24fps
                    </span>
                    <select
                      value={reelTransition}
                      onChange={(e) => setReelTransition(e.target.value)}
                      className="bg-white border border-ms-border px-2 py-1 text-[11px] font-medium text-ms-charcoal focus:outline-none"
                    >
                      <option value="fade">Transition: Editorial Crossfade</option>
                      <option value="cut">Transition: Crisp Hard Cut</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        if (isPlayingReel) {
                          setIsPlayingReel(false);
                        } else {
                          setReelPlayIndex(0);
                          setIsPlayingReel(true);
                        }
                      }}
                      disabled={storyboard.length === 0}
                      className="px-3 py-1.5 border border-ms-black bg-white hover:bg-ms-stone text-ms-black text-[12px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40"
                    >
                      <Icon name={isPlayingReel ? 'square' : 'play'} className="w-3.5 h-3.5 text-ms-green" />
                      <span>{isPlayingReel ? 'Stop Preview' : 'Play Full Reel'}</span>
                    </button>
                    <button
                      onClick={handleStitchReel}
                      disabled={isStitching || storyboard.length === 0}
                      className="px-3.5 py-1.5 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40"
                    >
                      <Icon name="scissors" className="w-3.5 h-3.5" />
                      <span>{isStitching ? 'Stitching MP4...' : 'Stitch Master MP4'}</span>
                    </button>
                    {stitchedReel && (
                      <a
                        href={stitchedReel.videoUrl}
                        download={`ms-campaign-reel-${Date.now()}.mp4`}
                        className="px-3 py-1.5 border border-ms-green bg-ms-greenSoft text-ms-green hover:bg-ms-green hover:text-white text-[12px] font-medium flex items-center gap-1.5 transition-colors"
                      >
                        <Icon name="download" className="w-3.5 h-3.5" />
                        <span>Download MP4</span>
                      </a>
                    )}
                    <button
                      onClick={submitStoryboardForApproval}
                      className="px-3.5 py-1.5 bg-ms-black hover:bg-ms-charcoal text-white text-[12px] font-medium flex items-center gap-1.5 transition-colors"
                    >
                      <Icon name="send" className="w-3.5 h-3.5" />
                      <span>Submit for Approval</span>
                    </button>
                  </div>
                </div>

                <div className="timeline-track flex items-stretch gap-3 overflow-x-auto pb-1">
                  {storyboard.map((shot, idx) => {
                    const active = shot.id === activeShotId;
                    return (
                      <div
                        key={shot.id}
                        onClick={() => {
                          setIsPlayingReel(false);
                          setActiveShotId(shot.id);
                          setSubBrand(shot.subBrand);
                          setPrompt(shot.prompt);
                          setStageMedia({
                            type: shot.videoUrl ? 'video' : 'demo-video',
                            url: shot.videoUrl || shot.image,
                            title: shot.title,
                            model: shot.model,
                            aspectRatio: shot.aspectRatio,
                            duration: shot.duration,
                            isPlaying: true,
                            c2pa: 'sha256:9f2c...shot',
                            brandScore: shot.brandScore,
                          });
                        }}
                        className={`min-w-[238px] max-w-[238px] bg-white border cursor-pointer transition-all shrink-0 ${
                          active ? 'border-ms-green ring-1 ring-ms-green' : 'border-ms-border hover:border-ms-black/40'
                        }`}
                      >
                        <div className="relative h-24 overflow-hidden bg-ms-black">
                          {shot.image ? (
                            <img src={shot.image} alt={shot.title} className="w-full h-full object-cover" />
                          ) : shot.videoUrl ? (
                            <video
                              src={shot.videoUrl}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : null}
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-black/75 text-white text-[10px] font-mono">
                            0{idx + 1} • {shot.duration}s {shot.videoUrl ? '• MP4' : ''}
                          </span>
                          <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                            {idx > 0 && (
                              <button
                                onClick={(e) => { e.stopPropagation(); moveShot(idx, -1); }}
                                title="Move left"
                                className="w-5 h-5 bg-black/75 text-white hover:bg-ms-green text-[10px] flex items-center justify-center"
                              >
                                ←
                              </button>
                            )}
                            {idx < storyboard.length - 1 && (
                              <button
                                onClick={(e) => { e.stopPropagation(); moveShot(idx, 1); }}
                                title="Move right"
                                className="w-5 h-5 bg-black/75 text-white hover:bg-ms-green text-[10px] flex items-center justify-center"
                              >
                                →
                              </button>
                            )}
                            <button
                              onClick={(e) => { e.stopPropagation(); removeShot(shot.id); }}
                              title="Remove scene"
                              className="w-5 h-5 bg-black/75 text-white hover:bg-ms-crimson text-[10px] flex items-center justify-center"
                            >
                              ×
                            </button>
                          </div>
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 bg-ms-green/90 text-white text-[9.5px] font-medium">
                            {shot.subBrand}
                          </span>
                        </div>
                        <div className="p-2.5">
                          <div className="text-[12px] font-medium text-ms-black truncate">{shot.title}</div>
                          <div className="text-[10.5px] text-ms-slate truncate mt-0.5">{shot.camera}</div>
                          <div className="flex items-center justify-between mt-2 pt-2 border-t border-ms-border/60">
                            <span className="text-[10px] font-mono text-ms-green">SynthID ✓</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                extendShot(shot.id);
                              }}
                              className="text-[10.5px] font-medium text-ms-charcoal hover:text-ms-green transition-colors"
                            >
                              + Extend 8s
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 1A: IMAGE PRODUCT STUDIO (SHOPPABLE ROOM) ================= */}
        {activeTab === 'product-studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-4rem)]">
            {/* Left Rail: Room Photo + Multi-Select M&S Product Catalog */}
            <aside className="lg:col-span-4 xl:col-span-3 border-r border-ms-border bg-ms-stone/60 p-5 space-y-5 overflow-y-auto">
              {/* Step 1: Room Photo */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate">
                    1. Base Room Photo
                  </label>
                  <label className="cursor-pointer px-2.5 py-1 text-[11px] font-medium bg-ms-black text-white hover:bg-ms-charcoal transition-colors flex items-center gap-1">
                    <Icon name="upload" className="w-3 h-3" />
                    <span>Upload Room</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleRoomUpload} />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {window.MS_DATA.roomTemplates.map((tpl) => {
                    const active = roomImage.url === tpl.image;
                    return (
                      <button
                        key={tpl.id}
                        onClick={() => {
                          setRoomImage({ name: tpl.name, url: tpl.image });
                          setStagedRoomUrl(tpl.image);
                          setRoomHotspots(
                            tpl.defaultHotspots.filter((h) => selectedProductIds.includes(h.productId))
                          );
                          setShowOriginalRoom(false);
                        }}
                        className={`text-left border overflow-hidden bg-white transition-all ${
                          active ? 'border-ms-green ring-1 ring-ms-green' : 'border-ms-border hover:border-ms-black/40'
                        }`}
                      >
                        <img src={tpl.image} alt={tpl.name} className="w-full h-16 object-cover" />
                        <div className="p-2">
                          <div className="text-[11px] font-medium text-ms-black truncate">{tpl.name}</div>
                          <div className="text-[9.5px] text-ms-slate truncate">{tpl.subtitle}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Placement Mode Switcher */}
              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate mb-1.5">
                  Placement Mode
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPlacementMode('auto');
                      setPlacingProductId(null);
                    }}
                    className={`text-left px-3 py-2 border transition-all ${
                      placementMode === 'auto'
                        ? 'bg-ms-black text-white border-ms-black'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black/40'
                    }`}
                  >
                    <div className="text-[11.5px] font-medium">Auto-Stage</div>
                    <div className={`text-[9.5px] ${placementMode === 'auto' ? 'text-white/75' : 'text-ms-slate'}`}>
                      AI chooses spots
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlacementMode('pinned');
                      setShowOriginalRoom(true);
                      // Auto-seed draggable pins for any selected accessories not yet pinned
                      const seeded = { ...targetPins };
                      const nextSpots = [...roomHotspots];
                      selectedProductIds.forEach((id, idx) => {
                        if (!seeded[id]) {
                          const existingSpot = nextSpots.find((h) => h.productId === id);
                          const x = existingSpot ? existingSpot.x : Math.min(82, 22 + (idx % 3) * 26);
                          const y = existingSpot ? existingSpot.y : (idx < 3 ? 46 : 68);
                          seeded[id] = { x, y };
                          if (!existingSpot) {
                            nextSpots.push({ productId: id, x, y, placementNote: 'Drag pin to exact spot' });
                          }
                        }
                      });
                      setTargetPins(seeded);
                      setRoomHotspots(nextSpots);
                      setPlacingProductId(null);
                      showToast('Pin-to-Place active — drag any numbered pin directly onto your target spot');
                    }}
                    className={`text-left px-3 py-2 border transition-all ${
                      placementMode === 'pinned'
                        ? 'bg-ms-green text-white border-ms-green'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-green/50'
                    }`}
                  >
                    <div className="text-[11.5px] font-medium">Pin-to-Place</div>
                    <div className={`text-[9.5px] ${placementMode === 'pinned' ? 'text-white/80' : 'text-ms-slate'}`}>
                      Drag exact spots
                    </div>
                  </button>
                </div>
                {/* Nano Banana 3 Binary Mask Pixel-Lock Toggle */}
                {placementMode === 'pinned' && (
                  <div className="mt-2 flex items-center justify-between bg-white border border-ms-border px-2.5 py-2">
                    <div>
                      <div className="text-[11px] font-medium text-ms-black">NB3 Binary Mask Pixel-Lock</div>
                      <div className="text-[9.5px] text-ms-slate">Locks untouched room pixels via BASE_IMAGE + MASK</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStrictMaskLock(!strictMaskLock)}
                      data-checked={strictMaskLock}
                      className="ms-toggle shrink-0"
                      aria-label="Toggle Nano Banana 3 Binary Mask Pixel-Lock"
                    />
                  </div>
                )}
              </div>

              {/* Step 2: M&S Product Catalog Multi-Select */}
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <label className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate block">
                    2. M&amp;S Room Accessories ({selectedProductIds.length}/{productCatalog.length})
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleGenerateAllPackshots}
                      disabled={isGeneratingPackshots}
                      title="Generate all 10 clean studio packshots with Gemini"
                      className="px-2 py-1 text-[10px] font-medium bg-ms-greenSoft border border-ms-green/30 text-ms-green hover:bg-ms-green hover:text-white transition-colors flex items-center gap-1 disabled:opacity-50"
                    >
                      <Icon name="sparkles" className="w-3 h-3" />
                      <span>{isGeneratingPackshots ? 'Generating...' : 'AI Packshots'}</span>
                    </button>
                    <label className="cursor-pointer px-2 py-1 text-[10px] font-medium border border-ms-border bg-white hover:border-ms-black transition-colors flex items-center gap-1">
                      <Icon name="plus" className="w-3 h-3" />
                      <span>Add</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleCustomProductUpload} />
                    </label>
                  </div>
                </div>
                {packshotProgress && (
                  <div className="mb-2 px-2.5 py-1.5 bg-ms-greenSoft text-ms-green text-[11px] font-mono border border-ms-green/25">
                    {packshotProgress}
                  </div>
                )}

                <div className="space-y-2">
                  {productCatalog.map((prod) => {
                    const checked = selectedProductIds.includes(prod.id);
                    return (
                      <div
                        key={prod.id}
                        onClick={() => toggleProductSelection(prod.id)}
                        className={`p-2.5 bg-white border cursor-pointer transition-all flex items-center gap-3 ${
                          checked
                            ? 'border-ms-green ring-1 ring-ms-green bg-ms-greenSoft/25'
                            : 'border-ms-border hover:border-ms-black/40'
                        }`}
                      >
                        <div
                          className="relative group/thumb w-14 h-14 shrink-0 border border-ms-border bg-ms-stone overflow-hidden"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomedProduct(prod);
                          }}
                          title="Click to inspect full-size product image"
                        >
                          <img
                            src={prod.image}
                            alt={prod.name}
                            className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform"
                          />
                          <button
                            type="button"
                            aria-label={`Zoom ${prod.name}`}
                            className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/45 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-all text-white"
                          >
                            <Icon name="zoom-in" className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] font-medium text-ms-black leading-snug truncate">
                            {prod.name}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-[10.5px]">
                            <span className="font-semibold text-ms-green">{prod.price}</span>
                            {prod.wasPrice && (
                              <span className="line-through text-ms-slate">{prod.wasPrice}</span>
                            )}
                            <span className="font-mono text-ms-slate text-[9.5px]">{prod.sku}</span>
                          </div>
                          {placementMode === 'pinned' && checked && (
                            <div className="mt-1 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPlacingProductId(prod.id);
                                  setShowOriginalRoom(true);
                                }}
                                className={`px-1.5 py-0.5 text-[9.5px] font-medium border ${
                                  placingProductId === prod.id
                                    ? 'bg-ms-green text-white border-ms-green'
                                    : targetPins[prod.id]
                                    ? 'bg-ms-greenSoft text-ms-green border-ms-green/30'
                                    : 'bg-ms-goldSoft text-ms-gold border-ms-gold/30'
                                }`}
                              >
                                {placingProductId === prod.id
                                  ? 'Click Room to Drop Pin...'
                                  : targetPins[prod.id]
                                  ? `Pinned (${Math.round(targetPins[prod.id].x)}%, ${Math.round(targetPins[prod.id].y)}%) • Move`
                                  : 'Place Pin on Room'}
                              </button>
                            </div>
                          )}
                        </div>
                        <div
                          className={`w-5 h-5 border flex items-center justify-center text-[11px] shrink-0 ${
                            checked ? 'bg-ms-green border-ms-green text-white' : 'border-ms-border bg-white'
                          }`}
                        >
                          {checked ? '✓' : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Styling Note & Generate */}
              <div className="space-y-2.5 pt-2 border-t border-ms-border">
                <label className="block text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-slate">
                  3. Interior Styling Direction
                </label>
                <textarea
                  rows={2}
                  value={roomStyleNote}
                  onChange={(e) => setRoomStyleNote(e.target.value)}
                  placeholder="Optional lighting, placement or seasonal styling note..."
                  className="w-full bg-white border border-ms-border p-2.5 text-[12px] focus:outline-none focus:border-ms-black resize-none"
                />
                <button
                  type="button"
                  onClick={handleRunStagePreFlight}
                  disabled={isRunningPreFlight || isStagingRoom || selectedProductIds.length === 0}
                  className="w-full py-2 px-4 border border-ms-black bg-white hover:bg-ms-stone text-ms-black text-[12px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                >
                  <Icon name="shield-check" className="w-4 h-4 text-ms-green" />
                  <span>
                    {isRunningPreFlight
                      ? 'Checking Privacy, Policy & Surfaces...'
                      : '1. Run Governance Pre-Check'}
                  </span>
                </button>
                <button
                  onClick={handleStageRoom}
                  disabled={isStagingRoom || isRunningPreFlight || selectedProductIds.length === 0}
                  className="w-full py-2.5 px-4 bg-ms-green hover:bg-ms-greenDark text-white text-[12.5px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                >
                  <Icon name="sparkles" className="w-4 h-4" />
                  <span>
                    {isStagingRoom
                      ? 'Staging with Visual Lock & QA...'
                      : placementMode === 'pinned'
                      ? `2. Stage ${selectedProductIds.length} Items at Exact Pins`
                      : `2. Stage ${selectedProductIds.length} Items in Room`}
                  </span>
                </button>
              </div>
            </aside>

            {/* Right / Center Interactive Shoppable Room Stage */}
            <section className="lg:col-span-8 xl:col-span-9 flex flex-col bg-white">
              {/* Top Bar */}
              <div className="px-6 py-3.5 border-b border-ms-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="px-2 py-0.5 bg-ms-green text-white text-[10px] font-semibold uppercase tracking-wider">
                      Image Product Studio
                    </span>
                    <span className="text-[11px] font-mono text-ms-slate">{stagingModelUsed}</span>
                  </div>
                  <h1 className="editorial-heading text-3xl font-medium text-ms-black mt-0.5">
                    Shoppable Room Staging — {roomImage.name}
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setShowHotspots(!showHotspots)}
                    className={`px-3 py-1.5 text-[11.5px] font-medium border transition-colors flex items-center gap-1.5 ${
                      showHotspots
                        ? 'bg-ms-black text-white border-ms-black'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                    }`}
                  >
                    <Icon name="map-pin" className="w-3.5 h-3.5" />
                    <span>Hotspots: {showHotspots ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    onClick={() => setShowDetectionBoxes(!showDetectionBoxes)}
                    className={`px-3 py-1.5 text-[11.5px] font-medium border transition-colors flex items-center gap-1.5 ${
                      showDetectionBoxes
                        ? 'bg-ms-green text-white border-ms-green'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                    }`}
                  >
                    <Icon name="scan" className="w-3.5 h-3.5" />
                    <span>AI Boxes: {showDetectionBoxes ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    onClick={() => setShowOriginalRoom(!showOriginalRoom)}
                    className={`px-3 py-1.5 text-[11.5px] font-medium border transition-colors ${
                      showOriginalRoom
                        ? 'bg-ms-goldSoft border-ms-gold text-ms-gold'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                    }`}
                  >
                    {showOriginalRoom ? 'Viewing: Original Room' : 'Compare Original'}
                  </button>
                  <button
                    onClick={() => setShowShoppableJson(!showShoppableJson)}
                    className="px-3 py-1.5 text-[11.5px] font-medium border border-ms-border hover:border-ms-black bg-white text-ms-charcoal flex items-center gap-1.5"
                  >
                    <Icon name="code-2" className="w-3.5 h-3.5" />
                    <span>Embed JSON</span>
                  </button>
                  <div className="px-3 py-1.5 bg-ms-stone border border-ms-border text-[11.5px] font-medium flex items-center gap-1.5">
                    <Icon name="shopping-bag" className="w-3.5 h-3.5 text-ms-green" />
                    <span>M&amp;S Bag ({bagCount})</span>
                  </div>
                </div>
              </div>

              {/* Nano Banana 3 Power Tools Strip */}
              <div className="px-6 py-2.5 bg-ms-stone/80 border-b border-ms-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ms-green mr-1">
                    Nano Banana 3 Tools:
                  </span>
                  {[
                    { id: 'stage', label: 'Stage Accessories', icon: 'layers' },
                    { id: 'erase', label: 'Erase Object (Mask)', icon: 'eraser' },
                    { id: 'recolor', label: 'Brand HEX Recolor', icon: 'palette' },
                    { id: 'finish', label: 'Cutout & 2K/4K Upscale', icon: 'maximize-2' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setNb3Tool(t.id);
                        clearMaskCanvas();
                        setStagingError('');
                      }}
                      className={`px-3 py-1.5 text-[11.5px] font-medium border flex items-center gap-1.5 transition-colors ${
                        nb3Tool === t.id
                          ? 'bg-ms-green text-white border-ms-green'
                          : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                      }`}
                    >
                      <Icon name={t.icon} className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {editHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={handleUndoRoomEdit}
                      className="px-2.5 py-1 text-[11px] font-medium border border-ms-border bg-white hover:border-ms-black text-ms-charcoal flex items-center gap-1"
                    >
                      <Icon name="undo-2" className="w-3.5 h-3.5" />
                      <span>Undo Edit ({editHistory.length})</span>
                    </button>
                  )}
                  <a
                    href={stagedRoomUrl}
                    download={`ms-nb3-room-${Date.now()}.png`}
                    className="px-2.5 py-1 text-[11px] font-medium border border-ms-border bg-white hover:border-ms-black text-ms-charcoal flex items-center gap-1"
                  >
                    <Icon name="download" className="w-3.5 h-3.5" />
                    <span>Save PNG</span>
                  </a>
                </div>
              </div>

              {/* Active Nano Banana 3 Tool Action Bar (Erase / Recolor / Finish) */}
              {nb3Tool === 'erase' && (
                <div className="mx-6 mt-4 p-3.5 bg-white border border-ms-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11.5px] font-semibold text-ms-crimson flex items-center gap-1.5">
                      <Icon name="eraser" className="w-4 h-4" />
                      <span>Paint over object &amp; shadow to erase:</span>
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-ms-slate font-mono">
                      <span>Brush {brushSize}px</span>
                      <input
                        type="range"
                        min="12"
                        max="90"
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                        className="w-24 accent-ms-green"
                      />
                    </label>
                    <input
                      type="text"
                      value={nb3EditNote}
                      onChange={(e) => setNb3EditNote(e.target.value)}
                      placeholder="Optional note (e.g. old floor lamp & cables)"
                      className="border border-ms-border px-2.5 py-1 text-[12px] w-60 focus:outline-none focus:border-ms-black"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={clearMaskCanvas}
                      className="px-2.5 py-1.5 text-[11.5px] border border-ms-border hover:border-ms-black text-ms-charcoal"
                    >
                      Clear Mask
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNb3Edit('remove')}
                      disabled={isRunningNb3}
                      className="px-4 py-1.5 bg-ms-crimson hover:opacity-90 text-white text-[12px] font-medium disabled:opacity-40"
                    >
                      {isRunningNb3 ? 'Erasing with NB3...' : 'Remove Object (NB3 Mask)'}
                    </button>
                  </div>
                </div>
              )}

              {nb3Tool === 'recolor' && (
                <div className="mx-6 mt-4 p-3.5 bg-white border border-ms-border space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11.5px] font-semibold text-ms-black">M&amp;S Brand HEX Swatches:</span>
                      {[
                        { hex: '#004C3F', name: 'M&S Hero Green' },
                        { hex: '#C9B39B', name: 'Autograph Camel' },
                        { hex: '#7A3B2E', name: 'Per Una Burgundy' },
                        { hex: '#EFECE6', name: 'Warm Linen' },
                        { hex: '#1C4B42', name: 'Goodmove Forest' },
                        { hex: '#2E2D2B', name: 'Charcoal' },
                      ].map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => setNb3RecolorHex(sw.hex)}
                          title={`${sw.name} (${sw.hex})`}
                          className={`px-2 py-1 border text-[10.5px] font-mono flex items-center gap-1.5 ${
                            nb3RecolorHex === sw.hex ? 'border-ms-black bg-ms-stone font-semibold' : 'border-ms-border'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: sw.hex }} />
                          <span>{sw.name}</span>
                        </button>
                      ))}
                      <input
                        type="color"
                        value={nb3RecolorHex}
                        onChange={(e) => setNb3RecolorHex(e.target.value)}
                        className="w-7 h-7 border border-ms-border cursor-pointer"
                        title="Custom HEX color"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-ms-border/60">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[11px] text-ms-slate">Paint mask over item OR name target:</span>
                      <input
                        type="text"
                        value={nb3EditNote}
                        onChange={(e) => setNb3EditNote(e.target.value)}
                        placeholder="e.g. armchair cushions, back wall"
                        className="border border-ms-border px-2.5 py-1 text-[12px] w-56 focus:outline-none focus:border-ms-black"
                      />
                      <label className="flex items-center gap-1.5 text-[11px] text-ms-slate font-mono">
                        <span>Brush {brushSize}px</span>
                        <input
                          type="range"
                          min="12"
                          max="90"
                          value={brushSize}
                          onChange={(e) => setBrushSize(Number(e.target.value))}
                          className="w-20 accent-ms-green"
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={clearMaskCanvas}
                        className="px-2.5 py-1.5 text-[11.5px] border border-ms-border hover:border-ms-black text-ms-charcoal"
                      >
                        Clear Mask
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNb3Edit('recolor')}
                        disabled={isRunningNb3}
                        className="px-4 py-1.5 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium disabled:opacity-40"
                      >
                        {isRunningNb3 ? 'Recoloring...' : `Apply ${nb3RecolorHex} (NB3)`}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {nb3Tool === 'finish' && (
                <div className="mx-6 mt-4 p-3.5 bg-white border border-ms-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[11.5px] font-semibold text-ms-black">Nano Banana 3 Production Finishing:</span>
                    <input
                      type="text"
                      value={nb3EditNote}
                      onChange={(e) => setNb3EditNote(e.target.value)}
                      placeholder="Subject for transparent cutout (e.g. ceramic lamp)"
                      className="border border-ms-border px-2.5 py-1 text-[12px] w-64 focus:outline-none focus:border-ms-black"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleNb3Edit('cutout')}
                      disabled={isRunningNb3}
                      className="px-3.5 py-1.5 border border-ms-black bg-white hover:bg-ms-stone text-ms-black text-[11.5px] font-medium disabled:opacity-40"
                    >
                      {isRunningNb3 ? 'Working...' : 'Extract RGBA PNG Cutout'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNb3Edit('upscale', { upscaleSize: '2K' })}
                      disabled={isRunningNb3}
                      className="px-3.5 py-1.5 bg-ms-green hover:bg-ms-greenDark text-white text-[11.5px] font-medium disabled:opacity-40"
                    >
                      Direct Upscale 2K
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNb3Edit('upscale', { upscaleSize: '4K' })}
                      disabled={isRunningNb3}
                      className="px-3.5 py-1.5 bg-ms-black hover:bg-ms-charcoal text-white text-[11.5px] font-medium disabled:opacity-40"
                    >
                      Direct Upscale 4K
                    </button>
                  </div>
                  {nb3CutoutUrl && (
                    <div className="w-full pt-3 mt-1 border-t border-ms-border flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-20 h-20 border border-ms-border p-1 flex items-center justify-center"
                          style={{
                            backgroundImage:
                              'linear-gradient(45deg, #e5e5e5 25%, transparent 25%), linear-gradient(-45deg, #e5e5e5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e5e5 75%), linear-gradient(-45deg, transparent 75%, #e5e5e5 75%)',
                            backgroundSize: '12px 12px',
                            backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                          }}
                        >
                          <img src={nb3CutoutUrl} alt="RGBA Cutout" className="max-w-full max-h-full object-contain" />
                        </div>
                        <div className="text-[12px]">
                          <div className="font-semibold text-ms-black">Transparent RGBA Cutout Ready</div>
                          <div className="text-[11px] text-ms-slate">Native Nano Banana 3 alpha PNG — ready for Figma / Bynder DAM</div>
                        </div>
                      </div>
                      <a
                        href={nb3CutoutUrl}
                        download={`ms-nb3-cutout-${Date.now()}.png`}
                        className="px-3 py-1.5 bg-ms-green text-white text-[11.5px] font-medium"
                      >
                        Download Transparent PNG
                      </a>
                    </div>
                  )}
                </div>
              )}

              {!isLiveMode && (
                <div className="mx-6 mt-4 p-3 bg-ms-goldSoft border border-ms-gold/30 text-ms-charcoal text-[12px] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Currently in Demo Preview Mode:</strong> Connect your <strong>Argolis Project ID + OAuth Token</strong> (or Gemini API Key) to run live <strong>Gemini Image Staging</strong> + <strong>Gemini Vision <code>box_2d</code> Object Detection</strong>.
                  </span>
                  <button
                    onClick={() => setShowApiModal(true)}
                    className="px-3 py-1 bg-ms-black text-white text-[11.5px] font-medium hover:bg-ms-green transition-colors"
                  >
                    Connect Live Vertex AI / API Key
                  </button>
                </div>
              )}

              {stagingError && (
                <div className="mx-6 mt-4 p-3 bg-ms-crimsonSoft border border-ms-crimson/25 text-ms-crimson text-[12px] flex items-center gap-2">
                  <Icon name="alert-triangle" className="w-4 h-4 shrink-0" />
                  <span>{stagingError}</span>
                </div>
              )}

              {placementMode === 'pinned' && placingProductId && (
                <div className="mx-6 mt-4 p-3 bg-ms-greenSoft border border-ms-green/35 text-ms-green text-[12.5px] flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Icon name="crosshair" className="w-4 h-4" />
                    <span>
                      <strong>Pin-to-Place Active:</strong> Click anywhere on your room photo to mark the exact spot for{' '}
                      <strong>{productCatalog.find((p) => p.id === placingProductId)?.name}</strong>.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPlacingProductId(null)}
                    className="text-[11.5px] underline font-medium"
                  >
                    Done Pinning
                  </button>
                </div>
              )}

              {repositioningProductId && (
                <div className="mx-6 mt-4 p-2.5 bg-ms-greenSoft border border-ms-green/30 text-ms-green text-[12px] flex items-center justify-between">
                  <span>
                    <strong>Fine-Tune Mode:</strong> Click anywhere on the room image to move the hotspot for{' '}
                    <strong>{productCatalog.find((p) => p.id === repositioningProductId)?.name}</strong>.
                  </span>
                  <button
                    onClick={() => setRepositioningProductId(null)}
                    className="text-[11px] underline font-medium"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {stagePreFlight && (
                <div
                  className={`mx-6 mt-4 p-3.5 border text-[12px] space-y-2 ${
                    stagePreFlight.status === 'BLOCK'
                      ? 'bg-ms-crimsonSoft border-ms-crimson/30'
                      : stagePreFlight.status === 'WARN'
                      ? 'bg-ms-goldSoft border-ms-gold/30'
                      : 'bg-ms-greenSoft/70 border-ms-green/25'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-ms-black">
                      <Icon name="shield-check" className="w-4 h-4 text-ms-green" />
                      <span>Governance &amp; Placement Pre-Flight Check</span>
                      <StatusBadge status={stagePreFlight.status} />
                      <span className="font-mono text-[11px] text-ms-green">Score {stagePreFlight.score}/100</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStagePreFlight(null)}
                      className="text-[11px] text-ms-slate hover:text-ms-black"
                    >
                      Dismiss
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                    {(stagePreFlight.checks || []).map((chk, idx) => (
                      <div key={idx} className="bg-white/85 border border-ms-border/80 px-2.5 py-1.5 flex items-start gap-2">
                        <StatusBadge status={chk.status} />
                        <div className="text-[11.5px] text-ms-charcoal">
                          <span className="font-semibold text-ms-black">{chk.category}: </span>
                          {chk.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Room Canvas + Right Technical Coordinates Telemetry Panel */}
              <div className="p-6 bg-ms-stone/40 flex-1 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-8 flex flex-col items-center justify-center space-y-4">
                  <div
                    ref={stageCanvasRef}
                    onClick={handleStageCanvasClick}
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
                      const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
                      setCursorCoords({
                        x: Math.min(100, Math.max(0, x)),
                        y: Math.min(100, Math.max(0, y)),
                        px: Math.round((Math.min(100, Math.max(0, x)) / 100) * roomImgDims.w),
                        py: Math.round((Math.min(100, Math.max(0, y)) / 100) * roomImgDims.h),
                      });
                    }}
                    onMouseLeave={() => setCursorCoords(null)}
                    className={`relative inline-block max-w-full bg-ms-black border border-ms-border shadow-sm overflow-visible ${
                      draggingProductId
                        ? 'cursor-grabbing'
                        : repositioningProductId || (placementMode === 'pinned' && placingProductId)
                        ? 'cursor-crosshair'
                        : ''
                    }`}
                  >
                    <img
                      src={showOriginalRoom ? roomImage.url : stagedRoomUrl}
                      alt="Shoppable Staged Room"
                      onLoad={(e) => {
                        if (e.currentTarget.naturalWidth && e.currentTarget.naturalHeight) {
                          setRoomImgDims({
                            w: e.currentTarget.naturalWidth,
                            h: e.currentTarget.naturalHeight,
                          });
                        }
                      }}
                      className="block max-h-[540px] max-w-full w-auto h-auto select-none"
                    />

                    {/* Interactive Nano Banana 3 Binary Mask Painting Canvas */}
                    {(nb3Tool === 'erase' || nb3Tool === 'recolor') && !isRunningNb3 && (
                      <canvas
                        ref={maskCanvasRef}
                        width={roomImgDims.w}
                        height={roomImgDims.h}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setIsPaintingMask(true);
                          paintOnMask(e);
                        }}
                        onPointerMove={(e) => {
                          if (!isPaintingMask) return;
                          e.stopPropagation();
                          paintOnMask(e);
                        }}
                        onPointerUp={() => setIsPaintingMask(false)}
                        onPointerLeave={() => setIsPaintingMask(false)}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute inset-0 w-full h-full z-30 cursor-crosshair touch-none"
                      />
                    )}

                    {/* Nano Banana 3 Edit Loading Overlay */}
                    {isRunningNb3 && (
                      <div className="absolute inset-0 bg-ms-black/80 backdrop-blur-sm flex flex-col items-center justify-center text-white p-6 text-center z-40">
                        <div className="w-10 h-10 border-2 border-white/25 border-t-white rounded-full animate-spin mb-4" />
                        <div className="editorial-heading text-2xl mb-1">Running Gemini Nano Banana 3</div>
                        <div className="text-[12px] font-mono text-white/80">
                          Applying binary mask / precision edit on locations/global...
                        </div>
                      </div>
                    )}

                  {/* User-Placed Draggable Color-Coded Target Markers (Pin-to-Place Mode) */}
                  {placementMode === 'pinned' &&
                    showOriginalRoom &&
                    !isStagingRoom &&
                    selectedProductIds.map((prodId, idx) => {
                      const pin = targetPins[prodId];
                      const prod = productCatalog.find((p) => p.id === prodId);
                      if (!pin || !prod) return null;
                      const pal = PIN_PALETTE[idx % PIN_PALETTE.length];
                      const feas = stagePreFlight?.pinFeasibility?.find((f) => f.productId === prodId);
                      return (
                        <div
                          key={`target-${prodId}`}
                          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 z-25 select-none touch-none ${
                            draggingProductId === prodId ? 'cursor-grabbing scale-110 z-30' : 'cursor-grab'
                          }`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setDraggingProductId(prodId);
                            setPinnedHotspotId(prodId);
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative flex flex-col items-center">
                            <div
                              style={{ backgroundColor: pal.hex }}
                              className="w-8 h-8 rounded-full border-[3px] border-white text-white text-[11px] font-mono font-bold flex items-center justify-center shadow-lg ring-2 ring-black/30"
                            >
                              {idx + 1}
                            </div>
                            <div className="mt-1 px-2 py-0.5 bg-ms-black/90 text-white text-[10px] font-medium whitespace-nowrap shadow flex items-center gap-1.5">
                              <span>{prod.name.slice(0, 22)}</span>
                              {feas && (
                                <span className={feas.feasible ? 'text-emerald-300' : 'text-amber-300'}>
                                  {feas.feasible ? '✓' : '⚠'}
                                </span>
                              )}
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeMarkerPin(prodId);
                                  showToast(`Removed pin for "${prod.name}"`);
                                }}
                                className="text-white/70 hover:text-white font-bold"
                                title="Remove pin"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                  {/* Optional Gemini Vision box_2d Bounding Box Overlay */}
                  {showDetectionBoxes &&
                    !showOriginalRoom &&
                    !isStagingRoom &&
                    roomHotspots.map((spot) => {
                      if (!spot.box) return null;
                      const prod = productCatalog.find((p) => p.id === spot.productId);
                      return (
                        <div
                          key={`box-${spot.productId}`}
                          style={{
                            top: `${spot.box.top}%`,
                            left: `${spot.box.left}%`,
                            width: `${spot.box.width}%`,
                            height: `${spot.box.height}%`,
                          }}
                          className="absolute border-2 border-dashed border-emerald-400 bg-emerald-400/10 pointer-events-none z-10"
                        >
                          <span className="absolute -top-5 left-0 px-1.5 py-0.5 bg-ms-green text-white text-[9.5px] font-mono whitespace-nowrap">
                            {prod?.sku || spot.productId} ({Math.round((spot.confidence || 0.94) * 100)}%)
                          </span>
                        </div>
                      );
                    })}

                  {/* Loading Overlay */}
                  {isStagingRoom && (
                    <div className="absolute inset-0 bg-ms-black/80 backdrop-blur-sm flex flex-col items-center justify-center text-white p-6 text-center z-30">
                      <div className="w-10 h-10 border-2 border-white/25 border-t-white rounded-full animate-spin mb-4" />
                      <div className="editorial-heading text-2xl mb-1">
                        Staging M&amp;S Products in Room
                      </div>
                      <div className="text-[12.5px] font-mono text-white/80 max-w-md">
                        Placing {selectedProductIds.length} catalog SKUs with photorealistic shadows &amp; detecting shoppable (x, y) hotspot coordinates...
                      </div>
                    </div>
                  )}

                  {/* Interactive Hotspot Pins & Floating M&S Product Popover Cards */}
                  {showHotspots &&
                    !showOriginalRoom &&
                    !isStagingRoom &&
                    roomHotspots.map((spot) => {
                      const prod = productCatalog.find((p) => p.id === spot.productId);
                      if (!prod) return null;
                      const isActive =
                        hoveredHotspotId === spot.productId ||
                        (!hoveredHotspotId && pinnedHotspotId === spot.productId);
                      const openLeft = spot.x > 58;
                      const openUp = spot.y > 68;

                      return (
                        <div
                          key={spot.productId}
                          style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 touch-none ${
                            draggingProductId === spot.productId ? 'cursor-grabbing z-30' : 'cursor-grab'
                          }`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setDraggingProductId(spot.productId);
                            setPinnedHotspotId(spot.productId);
                          }}
                          onMouseEnter={() => setHoveredHotspotId(spot.productId)}
                          onMouseLeave={() => setHoveredHotspotId(null)}
                          onClick={(e) => {
                            if (repositioningProductId || draggingProductId) return;
                            e.stopPropagation();
                            setPinnedHotspotId(
                              pinnedHotspotId === spot.productId ? null : spot.productId
                            );
                          }}
                        >
                          {/* Amazon-inspired clean circular hotspot pin */}
                          <button
                            type="button"
                            aria-label={`Inspect ${prod.name}`}
                            className={`relative w-7 h-7 rounded-full flex items-center justify-center transition-transform duration-200 shadow-lg ${
                              isActive
                                ? 'scale-125 bg-ms-green border-[3px] border-white'
                                : 'bg-ms-black/85 border-[3px] border-white hover:scale-115'
                            }`}
                          >
                            <span className="w-2 h-2 rounded-full bg-white" />
                          </button>

                          {/* Floating Shoppable Product Card */}
                          {isActive && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`absolute z-30 w-80 bg-white border border-ms-border shadow-2xl p-3.5 text-left ${
                                openLeft ? 'right-9' : 'left-9'
                              } ${openUp ? 'bottom-0' : 'top-1/2 -translate-y-1/2'}`}
                            >
                              <div className="flex gap-3">
                                <img
                                  src={prod.image}
                                  alt={prod.name}
                                  className="w-20 h-24 object-cover border border-ms-border shrink-0 bg-ms-stone"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-start justify-between gap-1">
                                    <span className="inline-block px-1.5 py-0.5 bg-ms-green text-white text-[9.5px] font-semibold uppercase tracking-wide">
                                      {prod.dealBadge || prod.subBrand}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPinnedHotspotId(null);
                                        setHoveredHotspotId(null);
                                      }}
                                      className="text-ms-slate hover:text-ms-black text-[12px] leading-none"
                                    >
                                      ×
                                    </button>
                                  </div>
                                  <div className="text-[12.5px] font-semibold text-ms-black leading-snug">
                                    {prod.name}
                                  </div>
                                  <div className="flex items-baseline gap-2">
                                    <span className="text-[15px] font-bold text-ms-black">{prod.price}</span>
                                    {prod.wasPrice && (
                                      <span className="text-[11px] line-through text-ms-slate">
                                        Was {prod.wasPrice}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px]">
                                    <span className="text-ms-gold tracking-tight">★★★★★</span>
                                    <span className="text-ms-slate font-mono text-[10px]">
                                      {prod.rating} ({prod.reviews.toLocaleString()})
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="mt-2.5 pt-2 border-t border-ms-border/70 flex items-center justify-between gap-2">
                                <span className="text-[10px] text-ms-slate truncate">
                                  {spot.placementNote || prod.sku}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBagCount((c) => c + 1);
                                    showToast(`Added "${prod.name}" (${prod.price}) to M&S Bag`);
                                  }}
                                  className="px-3 py-1.5 bg-ms-black hover:bg-ms-green text-white text-[11px] font-medium transition-colors shrink-0"
                                >
                                  Add to M&amp;S Bag
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Post-Generation Anti-Hallucination & Spatial Fidelity Audit Scorecard */}
                  {stagingAudit && (
                    <div className="w-full bg-white border border-ms-border p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-green">
                            Post-Staging Anti-Hallucination QA Audit
                          </span>
                          {stagingAudit.usedVisualGuide && (
                            <span className="px-2 py-0.5 bg-ms-greenSoft text-ms-green text-[10px] font-mono border border-ms-green/25">
                              Visual Guide Grounded ✓
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleStageRoom}
                          disabled={isStagingRoom}
                          className="px-3 py-1 text-[11px] font-medium border border-ms-black hover:bg-ms-stone text-ms-black"
                        >
                          Re-Stage with Visual Lock
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-3 text-center">
                        <div className="p-2.5 bg-ms-stone border border-ms-border">
                          <div className="text-[10px] uppercase tracking-wider text-ms-slate">Room Preservation</div>
                          <div className="editorial-heading text-2xl font-semibold text-ms-black">
                            {stagingAudit.roomPreservationScore}%
                          </div>
                        </div>
                        <div className="p-2.5 bg-ms-stone border border-ms-border">
                          <div className="text-[10px] uppercase tracking-wider text-ms-slate">Product Fidelity</div>
                          <div className="editorial-heading text-2xl font-semibold text-ms-black">
                            {stagingAudit.productFidelityScore}%
                          </div>
                        </div>
                        <div className="p-2.5 bg-ms-stone border border-ms-border">
                          <div className="text-[10px] uppercase tracking-wider text-ms-slate">Spatial Accuracy</div>
                          <div className="editorial-heading text-2xl font-semibold text-ms-green">
                            {stagingAudit.spatialAccuracyScore}%
                          </div>
                        </div>
                      </div>

                      <p className="text-[12px] text-ms-charcoal">{stagingAudit.summary}</p>

                      {stagingAudit.hallucinationFlags?.length > 0 && (
                        <div className="p-2.5 bg-ms-goldSoft border border-ms-gold/30 text-[11.5px] text-ms-charcoal space-y-1">
                          <div className="font-semibold text-ms-gold">QA Advisories / Drift Detected:</div>
                          {stagingAudit.hallucinationFlags.map((flag, i) => (
                            <div key={i}>• {flag}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Side Unified Spatial Telemetry & Shoppable Hotspot Controls */}
                <aside className="xl:col-span-4 bg-white border border-ms-border p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-ms-border pb-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ms-green">
                        Spatial Telemetry &amp; Hotspots
                      </div>
                      <h2 className="text-[14px] font-semibold text-ms-black">
                        Mapped Markers ({roomHotspots.length}/{selectedProductIds.length})
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(roomHotspots.length > 0 || Object.keys(targetPins).length > 0) && (
                        <button
                          type="button"
                          onClick={clearAllPins}
                          className="px-2 py-1 text-[10.5px] font-medium border border-ms-border hover:border-ms-crimson text-ms-crimson"
                        >
                          Clear Pins
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const payload = {
                            imageDimensions: roomImgDims,
                            placementMode,
                            model: stagingModelUsed,
                            markers: selectedProductIds.map((pid) => {
                              const prod = productCatalog.find((p) => p.id === pid);
                              const spot = roomHotspots.find((h) => h.productId === pid);
                              const tPin = targetPins[pid];
                              return {
                                sku: prod?.sku,
                                name: prod?.name,
                                targetPin: tPin || null,
                                detectedHotspot: spot
                                  ? {
                                      xPercent: spot.x,
                                      yPercent: spot.y,
                                      xPx: Math.round((spot.x / 100) * roomImgDims.w),
                                      yPx: Math.round((spot.y / 100) * roomImgDims.h),
                                      box: spot.box || null,
                                    }
                                  : null,
                              };
                            }),
                          };
                          navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
                          showToast('Copied marker coordinates JSON to clipboard');
                        }}
                        className="px-2.5 py-1 text-[10.5px] font-medium border border-ms-border hover:border-ms-black text-ms-charcoal"
                      >
                        Copy JSON
                      </button>
                    </div>
                  </div>

                  {/* Live Canvas & Cursor Specs */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-ms-stone/70 border border-ms-border p-2.5">
                    <div>
                      <span className="text-[9.5px] uppercase text-ms-slate block">Resolution</span>
                      <span className="text-ms-black font-medium">{roomImgDims.w} × {roomImgDims.h}px</span>
                    </div>
                    <div>
                      <span className="text-[9.5px] uppercase text-ms-slate block">Mode</span>
                      <span className="text-ms-green font-medium">
                        {placementMode === 'pinned' ? 'Pin-to-Place' : 'Auto-Stage'}
                      </span>
                    </div>
                    <div className="col-span-2 pt-1.5 border-t border-ms-border/70 flex items-center justify-between">
                      <span className="text-[9.5px] uppercase text-ms-slate">Live Cursor</span>
                      <span className="text-ms-black">
                        {cursorCoords
                          ? `X: ${cursorCoords.x.toFixed(1)}% (${cursorCoords.px}px) • Y: ${cursorCoords.y.toFixed(1)}% (${cursorCoords.py}px)`
                          : 'Hover image to inspect'}
                      </span>
                    </div>
                  </div>

                  {/* Unified Per-Marker Coordinate & Action Cards */}
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
                    {selectedProductIds.map((pid, idx) => {
                      const prod = productCatalog.find((p) => p.id === pid);
                      if (!prod) return null;
                      const spot = roomHotspots.find((h) => h.productId === pid);
                      const tPin = targetPins[pid];
                      const activePin = showOriginalRoom ? (tPin || spot) : (spot || tPin);
                      const isArmed = placingProductId === pid || repositioningProductId === pid;
                      const pxX = activePin ? Math.round((activePin.x / 100) * roomImgDims.w) : null;
                      const pxY = activePin ? Math.round((activePin.y / 100) * roomImgDims.h) : null;
                      const norm1000 = spot?.box
                        ? `[${Math.round(spot.box.top * 10)}, ${Math.round(spot.box.left * 10)}, ${Math.round((spot.box.top + spot.box.height) * 10)}, ${Math.round((spot.box.left + spot.box.width) * 10)}]`
                        : null;
                      const pal = PIN_PALETTE[idx % PIN_PALETTE.length];
                      const feas = stagePreFlight?.pinFeasibility?.find((f) => f.productId === pid);

                      return (
                        <div
                          key={`tech-${pid}`}
                          onClick={() => activePin && setPinnedHotspotId(pid)}
                          className={`p-3 border text-[11px] transition-colors ${
                            isArmed
                              ? 'border-ms-green ring-1 ring-ms-green bg-ms-greenSoft/50'
                              : pinnedHotspotId === pid && activePin
                              ? 'border-ms-green bg-ms-greenSoft/25'
                              : 'border-ms-border bg-white hover:border-ms-black/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                style={{ backgroundColor: activePin ? pal.hex : '#9ca3af' }}
                                className="w-4 h-4 rounded-full text-white text-[9.5px] font-mono flex items-center justify-center shrink-0"
                              >
                                {idx + 1}
                              </span>
                              <span className="font-semibold text-ms-black truncate">{prod.name}</span>
                            </div>
                            {spot?.verificationStatus ? (
                              <span
                                className={`px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase ${
                                  spot.verificationStatus === 'VERIFIED'
                                    ? 'bg-ms-greenSoft text-ms-green'
                                    : 'bg-ms-goldSoft text-ms-gold'
                                }`}
                              >
                                {spot.verificationStatus}
                                {spot.driftPercent !== null && spot.driftPercent !== undefined
                                  ? ` ±${spot.driftPercent}%`
                                  : ''}
                              </span>
                            ) : (
                              <span className="font-mono text-[9.5px] text-ms-slate shrink-0">{prod.sku}</span>
                            )}
                          </div>

                          {feas && (
                            <div
                              className={`mt-1.5 text-[10px] px-2 py-1 border ${
                                feas.feasible
                                  ? 'bg-ms-greenSoft/50 border-ms-green/20 text-ms-green'
                                  : 'bg-ms-goldSoft border-ms-gold/30 text-ms-gold'
                              }`}
                            >
                              {feas.feasible ? '✓' : '⚠'} {feas.surfaceDetected}: {feas.advice}
                            </div>
                          )}

                          <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[10.5px]">
                            <div className="bg-ms-stone px-2 py-1 border border-ms-border/70">
                              <span className="text-[9px] text-ms-slate block">X / Y (%)</span>
                              <span className={activePin ? 'text-ms-black font-medium' : 'text-ms-slate italic'}>
                                {activePin ? `${activePin.x.toFixed(1)}%, ${activePin.y.toFixed(1)}%` : 'No pin placed'}
                              </span>
                            </div>
                            <div className="bg-ms-stone px-2 py-1 border border-ms-border/70">
                              <span className="text-[9px] text-ms-slate block">Pixels (px)</span>
                              <span className="text-ms-black font-medium">
                                {pxX !== null ? `${pxX}, ${pxY}` : '—'}
                              </span>
                            </div>
                          </div>

                          {tPin && spot && (tPin.x !== spot.x || tPin.y !== spot.y) && (
                            <div className="mt-1.5 text-[10px] font-mono text-ms-green">
                              Target: ({tPin.x.toFixed(1)}%, {tPin.y.toFixed(1)}%) → Detected: ({spot.x.toFixed(1)}%, {spot.y.toFixed(1)}%)
                            </div>
                          )}

                          {norm1000 && (
                            <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-ms-slate">
                              <span>box_2d: {norm1000}</span>
                              {spot.confidence && (
                                <span className="text-ms-green">{Math.round(spot.confidence * 100)}%</span>
                              )}
                            </div>
                          )}

                          {/* Built-in Place / Move / Remove Pin Actions */}
                          <div className="mt-2.5 pt-2 border-t border-ms-border/70 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isArmed) {
                                  setPlacingProductId(null);
                                  setRepositioningProductId(null);
                                } else if (placementMode === 'pinned') {
                                  setPlacingProductId(pid);
                                  setRepositioningProductId(null);
                                } else {
                                  setRepositioningProductId(pid);
                                  setPlacingProductId(null);
                                }
                              }}
                              className={`flex-1 py-1 px-2 text-[10.5px] font-medium border transition-colors ${
                                isArmed
                                  ? 'bg-ms-green text-white border-ms-green'
                                  : 'bg-white border-ms-border hover:border-ms-green text-ms-green'
                              }`}
                            >
                              {isArmed
                                ? 'Click on Room Image...'
                                : activePin
                                ? 'Move Pin'
                                : '+ Place Pin'}
                            </button>
                            {activePin && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeMarkerPin(pid);
                                  showToast(`Removed pin for "${prod.name}"`);
                                }}
                                className="py-1 px-2 text-[10.5px] font-medium border border-ms-border hover:border-ms-crimson text-ms-crimson transition-colors"
                              >
                                Remove Pin
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </aside>

                {/* Shoppable Embed JSON Drawer */}
                {showShoppableJson && (
                  <div className="xl:col-span-12 w-full bg-ms-black text-white p-4 border border-ms-charcoal">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                        M&amp;S.com / Adobe AEM Shoppable Hotspot Manifest
                      </span>
                      <span className="text-[10.5px] font-mono text-white/60">
                        SynthID Verified • Ready for PDP / Editorial Publish
                      </span>
                    </div>
                    <pre className="text-[11px] font-mono text-stone-200 overflow-x-auto leading-relaxed">
                      {JSON.stringify(
                        {
                          imageUrl: stagedRoomUrl,
                          model: stagingModelUsed,
                          hotspots: roomHotspots.map((h) => {
                            const p = productCatalog.find((x) => x.id === h.productId);
                            return {
                              sku: p?.sku,
                              name: p?.name,
                              price: p?.price,
                              xPercent: h.x,
                              yPercent: h.y,
                              placementNote: h.placementNote,
                            };
                          }),
                        },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 1B: SPARKS CRM & COHORTS ================= */}
        {activeTab === 'audiences' && (
          <div className="p-8 space-y-8">
            <div className="border-b border-ms-border pb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ms-green mb-1">
                  BigQuery CDP × M&amp;S Sparks Loyalty (18.4M UK Members)
                </div>
                <h1 className="editorial-heading text-4xl font-medium text-ms-black">
                  Sparks CRM Cohorts &amp; Campaign Targeting
                </h1>
                <p className="text-[13.5px] text-ms-slate mt-1 max-w-3xl">
                  Select a live Sparks customer segment to automatically configure Flow Studio’s aspect ratio, sub-brand DNA, Brand Director guardrails, and a tailored multi-scene sequenced campaign reel ready to generate and stitch into a master MP4.
                </p>
              </div>
              <div className="flex items-center gap-6 text-right">
                <div>
                  <div className="text-[10.5px] uppercase tracking-wider text-ms-slate">Active Cohorts</div>
                  <div className="editorial-heading text-3xl font-medium text-ms-black">4</div>
                </div>
                <div className="h-9 w-px bg-ms-border" />
                <div>
                  <div className="text-[10.5px] uppercase tracking-wider text-ms-slate">Addressable Reach</div>
                  <div className="editorial-heading text-3xl font-medium text-ms-green">8.3M</div>
                </div>
                <div className="h-9 w-px bg-ms-border" />
                <div>
                  <div className="text-[10.5px] uppercase tracking-wider text-ms-slate">Data Source</div>
                  <div className="text-[12px] font-mono text-ms-charcoal mt-1">ms-uk-sparks-cdp.bq</div>
                </div>
              </div>
            </div>

            {/* Cohort Cards */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {window.MS_DATA.sparksCohorts.map((cohort) => {
                const isSelected = activeCohort?.id === cohort.id;
                const totalSec = cohort.storyboard.reduce((a, s) => a + s.duration, 0);
                return (
                  <article
                    key={cohort.id}
                    className={`bg-white border flex flex-col justify-between transition-all ${
                      isSelected ? 'border-ms-green ring-1 ring-ms-green' : 'border-ms-border hover:border-ms-black/40'
                    }`}
                  >
                    <div>
                      {/* Card Top Banner */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-ms-border">
                        <div className="relative h-44 sm:h-auto overflow-hidden bg-ms-black">
                          <img src={cohort.heroImage} alt={cohort.name} className="w-full h-full object-cover" />
                          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-ms-black/80 text-white text-[10px] font-mono">
                            {cohort.aspectRatio} • {totalSec}s Reel
                          </span>
                        </div>
                        <div className="sm:col-span-2 p-5 flex flex-col justify-between space-y-3">
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ms-green">
                                {cohort.sparksTier}
                              </span>
                              <span className="px-2 py-0.5 bg-ms-greenSoft text-ms-green text-[10.5px] font-medium">
                                {cohort.conversionLift}
                              </span>
                            </div>
                            <h2 className="editorial-heading text-2xl font-medium text-ms-black mt-1">
                              {cohort.name}
                            </h2>
                            <p className="text-[12.5px] text-ms-slate mt-1 leading-relaxed">{cohort.profile}</p>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-ms-border/70 text-[11px]">
                            <div>
                              <span className="text-ms-slate block">Cohort Size</span>
                              <span className="font-semibold text-ms-black">{cohort.size}</span>
                            </div>
                            <div>
                              <span className="text-ms-slate block">Avg Basket</span>
                              <span className="font-semibold text-ms-black">{cohort.aov}</span>
                            </div>
                            <div>
                              <span className="text-ms-slate block">Peak Window</span>
                              <span className="font-medium text-ms-charcoal">{cohort.peakWindow}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Behavioral Signals & Creative Strategy */}
                      <div className="p-5 space-y-4">
                        <div className="flex flex-wrap gap-1.5">
                          {cohort.signals.map((sig, i) => (
                            <span key={i} className="px-2.5 py-1 bg-ms-stone border border-ms-border text-[11px] text-ms-charcoal">
                              {sig}
                            </span>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                          <div className="p-3 bg-ms-stone/60 border border-ms-border">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-ms-green mb-1">
                              Recommended Flow Creative Angle
                            </div>
                            <p className="text-ms-charcoal leading-relaxed">{cohort.creativeAngle}</p>
                          </div>
                          <div className="p-3 bg-ms-stone/60 border border-ms-border">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-ms-crimson mb-1">
                              Cohort Guardrails &amp; Exclusions
                            </div>
                            <p className="text-ms-charcoal leading-relaxed">{cohort.avoid}</p>
                          </div>
                        </div>

                        {/* Preview of the 3-Scene Sequenced Reel Blueprint */}
                        <div>
                          <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-2">
                            <span>Pre-Built Sequenced Campaign Reel ({cohort.storyboard.length} Scenes → Stitched MP4)</span>
                            <span className="font-mono text-ms-black">{cohort.channels.join(' • ')}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {cohort.storyboard.map((sc, idx) => (
                              <div key={sc.id} className="border border-ms-border bg-white p-2 flex items-center gap-2">
                                <img src={sc.image} alt={sc.title} className="w-10 h-10 object-cover shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-[11px] font-medium text-ms-black truncate">{sc.title}</div>
                                  <div className="text-[10px] font-mono text-ms-slate">{sc.duration}s • {sc.subBrand}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Launch CTA */}
                    <div className="px-5 py-3.5 bg-ms-stone border-t border-ms-border flex items-center justify-between gap-3">
                      <span className="text-[11.5px] text-ms-slate">
                        Auto-loads cohort guardrails, {cohort.aspectRatio} format &amp; {cohort.storyboard.length}-shot reel
                      </span>
                      <button
                        onClick={() => launchCohortInStudio(cohort)}
                        className="px-4 py-2 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium flex items-center gap-2 transition-colors shrink-0"
                      >
                        <Icon name="clapperboard" className="w-3.5 h-3.5" />
                        <span>Launch Cohort Reel in Video Studio</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 2: CAMPAIGN LIBRARY ================= */}
        {activeTab === 'campaigns' && (
          <div className="p-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ms-border pb-5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ms-green mb-1">
                  Enterprise Digital Asset Management
                </div>
                <h1 className="editorial-heading text-4xl font-medium text-ms-black">
                  M&amp;S Campaign &amp; Content Library
                </h1>
                <p className="text-[13.5px] text-ms-slate mt-1">
                  Every Flow-generated still and video is automatically indexed with C2PA Content Credentials, SynthID verification, and sub-brand metadata.
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {['All', 'M&S Food', 'Autograph', 'Per Una', 'Goodmove', 'M&S Home'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setCampaignFilter(f)}
                    className={`px-3 py-1.5 text-[12px] font-medium border transition-colors ${
                      campaignFilter === f
                        ? 'bg-ms-black text-white border-ms-black'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {assets
                .filter((a) => campaignFilter === 'All' || a.subBrand === campaignFilter)
                .map((asset) => (
                  <article key={asset.id} className="bg-white border border-ms-border flex flex-col group">
                    <div className="relative aspect-[16/10] overflow-hidden bg-ms-stone">
                      <img
                        src={asset.image}
                        alt={asset.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 bg-ms-black/80 text-white text-[10px] font-mono uppercase">
                          {asset.type}
                        </span>
                        <span className="px-2 py-0.5 bg-white/95 text-ms-black text-[10.5px] font-medium">
                          {asset.subBrand}
                        </span>
                      </div>
                      <div className="absolute top-3 right-3">
                        <StatusBadge status={asset.status} />
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-ms-slate">
                          <span>{asset.id}</span>
                          <span className="text-ms-green">Brand Score {asset.brandScore}/100</span>
                        </div>
                        <h3 className="editorial-heading text-2xl font-medium text-ms-black mt-1">
                          {asset.title}
                        </h3>
                        <p className="text-[12px] text-ms-slate mt-1.5 line-clamp-2">{asset.prompt}</p>
                        <div className="mt-3 pt-3 border-t border-ms-border/70 grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <span className="text-ms-slate block">Format</span>
                            <span className="font-medium text-ms-black">{asset.format}</span>
                          </div>
                          <div>
                            <span className="text-ms-slate block">Est. Shoot Savings</span>
                            <span className="font-medium text-ms-green">{asset.costSaved}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        <button
                          onClick={() => {
                            setSubBrand(asset.subBrand);
                            setPrompt(asset.prompt);
                            setGenMode('video');
                            setStageMedia({
                              type: 'demo-video',
                              url: asset.image,
                              title: asset.title,
                              model: asset.model,
                              aspectRatio: '16:9',
                              duration: 8,
                              isPlaying: true,
                              c2pa: asset.c2pa,
                              brandScore: asset.brandScore,
                            });
                            setActiveTab('studio');
                            showToast(`Loaded "${asset.title}" into Flow Studio`);
                          }}
                          className="flex-1 py-2 border border-ms-black bg-white hover:bg-ms-black hover:text-white text-[12px] font-medium transition-colors"
                        >
                          Open in Video Studio
                        </button>
                        <button
                          onClick={() => {
                            const asIng = {
                              id: asset.id,
                              name: asset.title.slice(0, 26),
                              subBrand: asset.subBrand,
                              type: 'Campaign Asset',
                              sku: asset.id,
                              image: asset.image,
                            };
                            setSelectedIngredients((prev) => [asIng, ...prev.filter((i) => i.id !== asIng.id)].slice(0, 3));
                            setGenMode('ingredients');
                            setActiveTab('studio');
                            showToast('Loaded as Veo Ingredient Reference');
                          }}
                          className="px-3 py-2 border border-ms-border hover:border-ms-green text-ms-green text-[12px] font-medium transition-colors"
                        >
                          Use as Ingredient
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
            </div>
          </div>
        )}

        {/* ================= TAB 3: APPROVALS & WORKFLOWS ================= */}
        {activeTab === 'workflows' && (
          <div className="p-8 space-y-6">
            <div className="border-b border-ms-border pb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ms-green mb-1">
                  Enterprise Sign-Off Pipeline
                </div>
                <h1 className="editorial-heading text-4xl font-medium text-ms-black">
                  Creative Approvals &amp; DAM Publishing
                </h1>
                <p className="text-[13.5px] text-ms-slate mt-1">
                  Structured human-in-the-loop workflow: Studio Creation → Creative Director Review → UK ASA / Legal Sign-Off → Bynder / Adobe AEM Publish.
                </p>
              </div>
              <div className="flex items-center gap-6 text-right">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-ms-slate">Awaiting Review</div>
                  <div className="editorial-heading text-3xl font-medium text-ms-gold">{pendingCount}</div>
                </div>
                <div className="h-9 w-px bg-ms-border" />
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-ms-slate">Avg. Turnaround</div>
                  <div className="editorial-heading text-3xl font-medium text-ms-green">4.2 hrs</div>
                </div>
                <div className="h-9 w-px bg-ms-border" />
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-ms-slate">Q4 Studio Savings</div>
                  <div className="editorial-heading text-3xl font-medium text-ms-black">£90.5k</div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {assets.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-ms-border p-5 flex flex-col lg:flex-row items-start lg:items-center gap-5"
                >
                  <img src={item.image} alt={item.title} className="w-full lg:w-48 h-32 object-cover border border-ms-border shrink-0" />

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-[11px] text-ms-slate">{item.id}</span>
                      <StatusBadge status={item.status} />
                      <span className="text-[11.5px] font-medium text-ms-green">{item.subBrand}</span>
                      <span className="text-[11px] text-ms-slate">• Created by {item.creator} ({item.department})</span>
                    </div>
                    <h3 className="editorial-heading text-2xl font-medium text-ms-black">{item.title}</h3>
                    <p className="text-[12.5px] text-ms-charcoal">{item.notes}</p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-ms-slate pt-1">
                      <span>Model: {item.model}</span>
                      <span>SynthID: Verified</span>
                      <span>C2PA: {item.c2pa}</span>
                      <span className="text-ms-green font-semibold">Brand Score: {item.brandScore}/100</span>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap lg:flex-col gap-2 w-full lg:w-52 shrink-0">
                    {item.status === 'PENDING_CD' && (
                      <>
                        <button
                          onClick={() => updateAssetStatus(item.id, 'PENDING_LEGAL', 'Creative Director approved. Routed to Legal/ASA.')}
                          className="w-full py-2 px-3 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium transition-colors"
                        >
                          Approve (CD Sign-Off)
                        </button>
                        <button
                          onClick={() => updateAssetStatus(item.id, 'REVISION', 'Creative Director requested lighting & pacing adjustments.')}
                          className="w-full py-2 px-3 border border-ms-border hover:border-ms-crimson text-ms-crimson text-[12px] font-medium transition-colors"
                        >
                          Request Revisions
                        </button>
                      </>
                    )}
                    {item.status === 'PENDING_LEGAL' && (
                      <>
                        <button
                          onClick={() => updateAssetStatus(item.id, 'APPROVED', 'Legal & UK ASA Rule 15 clearance granted.')}
                          className="w-full py-2 px-3 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium transition-colors"
                        >
                          Grant Legal / ASA Sign-Off
                        </button>
                        <button
                          onClick={() => updateAssetStatus(item.id, 'REVISION', 'Legal flagged claim wording for revision.')}
                          className="w-full py-2 px-3 border border-ms-border hover:border-ms-crimson text-ms-crimson text-[12px] font-medium transition-colors"
                        >
                          Return to Studio
                        </button>
                      </>
                    )}
                    {item.status === 'APPROVED' && (
                      <button
                        onClick={() => updateAssetStatus(item.id, 'PUBLISHED', 'Exported to Bynder DAM & M&S.com CDN with C2PA manifest.')}
                        className="w-full py-2 px-3 bg-ms-black hover:bg-ms-charcoal text-white text-[12px] font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <Icon name="cloud-upload" className="w-3.5 h-3.5" />
                        <span>Publish to Bynder DAM</span>
                      </button>
                    )}
                    {item.status === 'PUBLISHED' && (
                      <div className="w-full py-2 px-3 bg-ms-stone border border-ms-border text-ms-charcoal text-[11.5px] text-center font-medium">
                        Live in Bynder &amp; AEM ✓
                      </div>
                    )}
                    {item.status === 'REVISION' && (
                      <button
                        onClick={() => updateAssetStatus(item.id, 'PENDING_CD', 'Re-submitted after creative revisions.')}
                        className="w-full py-2 px-3 border border-ms-black text-ms-black hover:bg-ms-stone text-[12px] font-medium transition-colors"
                      >
                        Re-Submit for Review
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= TAB 4: GOVERNANCE & AUDIT ================= */}
        {activeTab === 'governance' && (
          <div className="p-8 space-y-8">
            <div className="border-b border-ms-border pb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ms-green mb-1">
                  Enterprise Risk, Brand &amp; InfoSec Controls
                </div>
                <h1 className="editorial-heading text-4xl font-medium text-ms-black">
                  Brand Governance &amp; Immutable Audit Trail
                </h1>
                <p className="text-[13.5px] text-ms-slate mt-1 max-w-3xl">
                  Create, edit, and use <strong>Gemini Governance Architect</strong> to flesh out enforceable M&amp;S rules. Active controls immediately govern Flow Studio’s Pre-Flight Linter and Brand Director.
                </p>
              </div>
              <button
                onClick={openNewPolicyModal}
                className="px-4 py-2.5 bg-ms-green hover:bg-ms-greenDark text-white text-[12.5px] font-medium flex items-center gap-2 transition-colors"
              >
                <Icon name="plus" className="w-4 h-4" />
                <span>Create Governance Rule</span>
              </button>
            </div>

            {/* Category Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {['All', 'Regulatory Compliance', 'Brand Standards', 'Sustainability & ESG', 'Legal & Rights', 'Provenance & IP', 'Security & InfoSec'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setPolicyFilter(cat)}
                    className={`px-3 py-1.5 text-[11.5px] font-medium border transition-colors ${
                      policyFilter === cat
                        ? 'bg-ms-black text-white border-ms-black'
                        : 'bg-white text-ms-charcoal border-ms-border hover:border-ms-black'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="text-[12px] text-ms-slate font-mono">
                {policies.filter((p) => p.enabled).length} / {policies.length} Controls Active
              </div>
            </div>

            {/* Governance Policies Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {policies
                .filter((p) => policyFilter === 'All' || p.category === policyFilter)
                .map((pol) => (
                  <div key={pol.id} className="bg-white border border-ms-border p-5 flex flex-col justify-between space-y-4 hover:border-ms-black/40 transition-colors">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-ms-green">
                            {pol.category}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 bg-ms-stone border border-ms-border text-ms-charcoal">
                            {pol.scope || 'All Sub-Brands'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePolicy(pol.id)}
                          data-checked={pol.enabled}
                          className={`ms-toggle ${pol.locked ? 'opacity-70 cursor-not-allowed' : ''}`}
                          title={pol.locked ? 'Mandatory enterprise policy (locked)' : 'Toggle policy'}
                        />
                      </div>

                      <div>
                        <h3 className="text-[15px] font-semibold text-ms-black leading-snug">{pol.name}</h3>
                        {pol.regulatoryRef && (
                          <div className="text-[10.5px] font-mono text-ms-slate mt-0.5">{pol.regulatoryRef}</div>
                        )}
                      </div>

                      <p className="text-[12.5px] text-ms-charcoal leading-relaxed">{pol.description}</p>

                      {pol.ruleDefinition && (
                        <div className="p-2.5 bg-ms-stone/70 border border-ms-border/80 text-[11.5px] text-ms-slate leading-relaxed line-clamp-3">
                          <span className="font-semibold text-ms-black">Rule Definition: </span>
                          {pol.ruleDefinition}
                        </div>
                      )}

                      {Array.isArray(pol.triggerKeywords) && pol.triggerKeywords.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {pol.triggerKeywords.slice(0, 4).map((kw, i) => (
                            <span key={i} className="px-1.5 py-0.5 bg-ms-crimsonSoft text-ms-crimson text-[10px] font-mono border border-ms-crimson/15">
                              {kw}
                            </span>
                          ))}
                          {pol.triggerKeywords.length > 4 && (
                            <span className="text-[10px] font-mono text-ms-slate px-1 py-0.5">
                              +{pol.triggerKeywords.length - 4} triggers
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-ms-border/70 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-ms-charcoal truncate">{pol.enforcement}</span>
                        {pol.locked && (
                          <span className="inline-flex items-center gap-1 text-ms-slate shrink-0">
                            <Icon name="lock" className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => openEditPolicyModal(pol)}
                        className="px-2.5 py-1 border border-ms-border hover:border-ms-black text-ms-black text-[11px] font-medium flex items-center gap-1 transition-colors shrink-0"
                      >
                        <Icon name="sliders-horizontal" className="w-3 h-3" />
                        <span>{pol.locked ? 'Inspect / Refine' : 'Edit Rule'}</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>

            {/* Flow Enterprise Architecture Strip */}
            <div className="bg-ms-stone border border-ms-border p-6">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ms-slate mb-4">
                Google Cloud Vertex AI Reference Architecture (M&amp;S Tenant Isolation)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[
                  {
                    step: '01',
                    title: 'M&S Identity & Cloud IAM',
                    desc: 'Okta SSO federated to GCP IAM roles on project ms-uk-flow-prod-01. Time-boxed external agency seats.',
                  },
                  {
                    step: '02',
                    title: 'Pre-Flight Brand Guardrail',
                    desc: 'Gemini classifier checks prompts against M&S tone, UK ASA/HFSS rules, and talent rights before inference.',
                  },
                  {
                    step: '03',
                    title: 'Vertex AI Veo & Gemini',
                    desc: 'Zero-data-retention inference in europe-west2 billed to M&S GCP commit with mandatory SynthID watermarking.',
                  },
                  {
                    step: '04',
                    title: 'Tenant GCS & Cloud Logging',
                    desc: 'Media stored in isolated M&S GCS bucket with C2PA manifests and full Cloud Logging audit trail.',
                  },
                ].map((box) => (
                  <div key={box.step} className="bg-white border border-ms-border p-4">
                    <div className="font-mono text-[11px] text-ms-green font-semibold mb-1">STAGE {box.step}</div>
                    <div className="text-[13.5px] font-semibold text-ms-black mb-1">{box.title}</div>
                    <div className="text-[12px] text-ms-slate leading-relaxed">{box.desc}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Cloud Logging Audit Trail */}
            <div className="bg-white border border-ms-border">
              <div className="px-5 py-3.5 border-b border-ms-border flex items-center justify-between">
                <div>
                  <h2 className="text-[14px] font-semibold text-ms-black">Live Cloud Logging Audit Trail</h2>
                  <p className="text-[11.5px] text-ms-slate">Every prompt, policy block, approval, and IAM change recorded in real time.</p>
                </div>
                <button
                  onClick={refreshAuditLogs}
                  className="px-3 py-1.5 text-[11.5px] font-medium border border-ms-border hover:border-ms-black flex items-center gap-1.5"
                >
                  <Icon name="refresh-cw" className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-ms-stone text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate border-b border-ms-border">
                      <th className="py-2.5 px-4">Timestamp</th>
                      <th className="py-2.5 px-4">Actor</th>
                      <th className="py-2.5 px-4">Action</th>
                      <th className="py-2.5 px-4">Resource &amp; Governance</th>
                      <th className="py-2.5 px-4">Model / Service</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ms-border text-[12px]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-ms-stone/40">
                        <td className="py-3 px-4 font-mono text-[11px] text-ms-slate whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-ms-black">{log.actor}</div>
                          <div className="text-[10.5px] text-ms-slate">{log.role}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-ms-charcoal">{log.action}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-ms-black">{log.resource}</div>
                          <div className="text-[11px] text-ms-slate">{log.governance}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-ms-slate">{log.model}</td>
                        <td className="py-3 px-4">
                          <StatusBadge status={log.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 5: ACCESS, IAM & SPEND CAPS ================= */}
        {activeTab === 'access' && (
          <div className="p-8 space-y-8">
            <div className="border-b border-ms-border pb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ms-green mb-1">
                  Cloud IAM &amp; FinOps Controls
                </div>
                <h1 className="editorial-heading text-4xl font-medium text-ms-black">
                  Team Access, Agency Seats &amp; Spend Caps
                </h1>
                <p className="text-[13.5px] text-ms-slate mt-1">
                  Provision internal M&amp;S creative teams via Okta SSO and grant time-boxed, budget-capped Flow access to external agencies.
                </p>
              </div>
              <button
                onClick={() => setShowInviteModal(true)}
                className="px-4 py-2.5 bg-ms-green hover:bg-ms-greenDark text-white text-[12.5px] font-medium flex items-center gap-2 transition-colors"
              >
                <Icon name="user-plus" className="w-4 h-4" />
                <span>Grant Access / Add Seat</span>
              </button>
            </div>

            {/* Departmental Spend Caps */}
            <div>
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ms-slate mb-3">
                Monthly Vertex AI Spend Caps by Business Unit (November 2026)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
                {window.MS_DATA.departments.map((d) => {
                  const pct = Math.round((d.spent / d.cap) * 100);
                  return (
                    <div key={d.name} className="bg-white border border-ms-border p-4 space-y-3">
                      <div>
                        <div className="text-[13px] font-semibold text-ms-black">{d.name}</div>
                        <div className="text-[10.5px] font-mono text-ms-slate">{d.project}</div>
                      </div>
                      <div>
                        <div className="flex items-baseline justify-between text-[12px] mb-1">
                          <span className="font-semibold text-ms-black">£{d.spent.toLocaleString()}</span>
                          <span className="text-ms-slate text-[11px]">/ £{d.cap.toLocaleString()} cap</span>
                        </div>
                        <div className="w-full h-1.5 bg-ms-linen overflow-hidden">
                          <div
                            className={`h-full ${pct > 80 ? 'bg-ms-gold' : 'bg-ms-green'}`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-ms-slate pt-1 border-t border-ms-border/60">
                        <span>{d.assets} assets</span>
                        <span>{d.seats} active seats</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* IAM Directory Table */}
            <div className="bg-white border border-ms-border">
              <div className="px-5 py-3.5 border-b border-ms-border flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-ms-black">Authorized Users &amp; External Agency Seats</h2>
                <span className="text-[11.5px] text-ms-slate">{members.length} Active Identities</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-ms-stone text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate border-b border-ms-border">
                      <th className="py-2.5 px-4">User</th>
                      <th className="py-2.5 px-4">Portal Role</th>
                      <th className="py-2.5 px-4">GCP IAM Binding</th>
                      <th className="py-2.5 px-4">Department &amp; Scope</th>
                      <th className="py-2.5 px-4">Access Window</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ms-border text-[12.5px]">
                    {members.map((m) => (
                      <tr key={m.id} className="hover:bg-ms-stone/40">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-ms-black">{m.name}</div>
                          <div className="text-[11px] text-ms-slate">{m.email}</div>
                        </td>
                        <td className="py-3.5 px-4 font-medium text-ms-charcoal">{m.role}</td>
                        <td className="py-3.5 px-4 font-mono text-[11px] text-ms-green">{m.iamRole}</td>
                        <td className="py-3.5 px-4">
                          <div className="text-ms-black">{m.department}</div>
                          <div className="text-[11px] text-ms-slate">{m.scope}</div>
                        </td>
                        <td className="py-3.5 px-4 text-[11.5px] text-ms-charcoal">{m.expiry}</td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => {
                              setMembers((prev) => prev.filter((u) => u.id !== m.id));
                              logAudit({
                                action: 'IAM_ACCESS_REVOKED',
                                resource: `${m.email} (${m.iamRole})`,
                                model: 'Cloud IAM / Flow Enterprise',
                                governance: 'Immediate session & token revocation',
                                status: 'SUCCESS',
                              });
                              showToast(`Revoked Flow access for ${m.name}`);
                            }}
                            className="text-[11.5px] text-ms-crimson hover:underline font-medium"
                          >
                            Revoke
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ================= API KEY & MODEL SETTINGS MODAL ================= */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-ms-border max-w-xl w-full p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-green">
                  Google Cloud Vertex AI / Gemini Connection
                </div>
                <h2 className="editorial-heading text-3xl font-medium text-ms-black mt-0.5">
                  Configure Live Model Endpoints
                </h2>
              </div>
              <button onClick={() => setShowApiModal(false)} className="p-1 text-ms-slate hover:text-ms-black">
                <Icon name="x" className="w-5 h-5" />
              </button>
            </div>

            <p className="text-[12.5px] text-ms-slate leading-relaxed">
              This portal calls the same underlying Google Cloud Vertex AI models that power Google Flow Enterprise (<span className="font-mono text-ms-black">gemini-omni-1.2-flash</span> for video, <span className="font-mono text-ms-black">gemini-nano-banana-3</span> for image editing &amp; staging, and <span className="font-mono text-ms-black">gemini-3.5-flash</span> for governance QA). Connect your Argolis GCP Project or Gemini API key below—credentials stay in browser session memory and proxy through this local Node server.
            </p>

            <div className="space-y-3">
              <div className="p-3.5 bg-ms-stone border border-ms-border space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-green">
                    Option A — Vertex AI / Argolis GCP Project (Recommended for Veo 3.1 GA)
                  </label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={gcpProject}
                    onChange={(e) => {
                      setGcpProject(e.target.value);
                      sessionStorage.setItem('ms_gcp_project', e.target.value);
                      if (e.target.value.trim()) {
                        setSelectedVideoModel('gemini-omni-1.2-flash');
                      }
                    }}
                    placeholder="Argolis GCP Project ID"
                    className="md:col-span-2 bg-white border border-ms-border px-3 py-2 text-[13px] font-mono focus:outline-none focus:border-ms-black"
                  />
                  <select
                    value={gcpRegion}
                    onChange={(e) => {
                      setGcpRegion(e.target.value);
                      sessionStorage.setItem('ms_gcp_region', e.target.value);
                    }}
                    className="bg-white border border-ms-border px-2.5 py-2 text-[12px] font-mono focus:outline-none focus:border-ms-black"
                  >
                    <option value="europe-west2">europe-west2 (London)</option>
                    <option value="europe-west4">europe-west4 (Netherlands)</option>
                    <option value="europe-west1">europe-west1 (Belgium)</option>
                    <option value="us-central1">us-central1 (Iowa)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    OAuth Access Token (output of <span className="font-mono">gcloud auth print-access-token</span>)
                  </label>
                  <input
                    type="password"
                    value={gcpAccessToken}
                    onChange={(e) => {
                      setGcpAccessToken(e.target.value);
                      sessionStorage.setItem('ms_gcp_access_token', e.target.value);
                    }}
                    placeholder="Paste OAuth access token (or leave blank to use local gcloud)"
                    className="w-full bg-white border border-ms-border px-3 py-2 text-[12.5px] font-mono focus:outline-none focus:border-ms-black"
                  />
                </div>
                <div className="text-[11px] text-ms-slate">
                  Calls <span className="font-mono">gemini-omni-1.2-flash</span> (Global Interactions API) &amp; <span className="font-mono">gemini-nano-banana-3</span> (Global) directly on your Argolis project.
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                  Option B — Gemini API Key (Google AI Studio)
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      sessionStorage.setItem('ms_gemini_api_key', e.target.value);
                    }}
                    placeholder="Paste Gemini API key"
                    className="flex-1 border border-ms-border px-3 py-2 text-[13px] font-mono focus:outline-none focus:border-ms-black"
                  />
                  <button
                    onClick={handleDiscoverModels}
                    disabled={!apiKey.trim() || discovering}
                    className="px-4 py-2 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium disabled:opacity-40"
                  >
                    {discovering ? 'Checking...' : 'Verify & Discover'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Video Model (Veo / Omni)
                  </label>
                  <input
                    type="text"
                    value={selectedVideoModel}
                    onChange={(e) => setSelectedVideoModel(e.target.value)}
                    className="w-full border border-ms-border px-3 py-1.5 text-[12px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Image Model (Gemini Image)
                  </label>
                  <input
                    type="text"
                    value={selectedImageModel}
                    onChange={(e) => setSelectedImageModel(e.target.value)}
                    className="w-full border border-ms-border px-3 py-1.5 text-[12px] font-mono"
                  />
                </div>
              </div>

              {discoveredModels && (
                <div className="p-3 bg-ms-greenSoft border border-ms-green/25 text-[11.5px] space-y-1">
                  <div className="font-semibold text-ms-green">
                    API Key Verified — {discoveredModels.total} Models Available
                  </div>
                  <div className="text-ms-charcoal font-mono text-[11px]">
                    Video: {discoveredModels.videoModels?.slice(0, 3).map((m) => m.id).join(', ') || 'Check Vertex AI quota'}
                  </div>
                  <div className="text-ms-charcoal font-mono text-[11px]">
                    Image: {discoveredModels.imageModels?.slice(0, 3).map((m) => m.id).join(', ') || 'gemini-2.5-flash-image'}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-ms-border">
              <button
                onClick={() => {
                  setApiKey('');
                  setGcpProject('');
                  setGcpAccessToken('');
                  sessionStorage.removeItem('ms_gemini_api_key');
                  sessionStorage.removeItem('ms_gcp_project');
                  sessionStorage.removeItem('ms_gcp_access_token');
                  setDiscoveredModels(null);
                  showToast('Switched to Offline Demo Mode');
                }}
                className="text-[12px] text-ms-slate hover:text-ms-black"
              >
                Clear Credentials (Use Demo Mode)
              </button>
              <button
                onClick={() => setShowApiModal(false)}
                className="px-5 py-2 bg-ms-black text-white text-[12px] font-medium hover:bg-ms-charcoal"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= INVITE / GRANT ACCESS MODAL ================= */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleGrantAccess} className="bg-white border border-ms-border max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-green">
                  Cloud IAM Provisioning
                </div>
                <h2 className="editorial-heading text-3xl font-medium text-ms-black">Grant Studio Access</h2>
              </div>
              <button type="button" onClick={() => setShowInviteModal(false)} className="p-1 text-ms-slate hover:text-ms-black">
                <Icon name="x" className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-slate mb-1">Full Name</label>
                <input
                  required
                  type="text"
                  value={inviteForm.name}
                  onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                  placeholder="e.g. Alex Mercer"
                  className="w-full border border-ms-border px-3 py-2 text-[13px] focus:outline-none focus:border-ms-black"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-slate mb-1">Work / Agency Email</label>
                <input
                  required
                  type="email"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                  placeholder="alex@oddlondon.com"
                  className="w-full border border-ms-border px-3 py-2 text-[13px] focus:outline-none focus:border-ms-black"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-slate mb-1">Role &amp; Permissions</label>
                <select
                  value={inviteForm.role}
                  onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                  className="w-full border border-ms-border px-3 py-2 text-[13px] bg-white"
                >
                  <option>External Agency (Scoped)</option>
                  <option>Studio Designer</option>
                  <option>Creative Director</option>
                  <option>Legal &amp; ASA Reviewer</option>
                  <option>VP Brand Governance</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-slate mb-1">Business Unit</label>
                  <select
                    value={inviteForm.department}
                    onChange={(e) => setInviteForm({ ...inviteForm, department: e.target.value })}
                    className="w-full border border-ms-border px-2.5 py-2 text-[12px] bg-white"
                  >
                    {window.MS_DATA.departments.map((d) => (
                      <option key={d.name}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ms-slate mb-1">Access Window</label>
                  <select
                    value={inviteForm.expiry}
                    onChange={(e) => setInviteForm({ ...inviteForm, expiry: e.target.value })}
                    className="w-full border border-ms-border px-2.5 py-2 text-[12px] bg-white"
                  >
                    <option>Expires 30 Days</option>
                    <option>Expires 90 Days</option>
                    <option>Permanent (Okta SSO)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-ms-border">
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="px-4 py-2 border border-ms-border text-[12px] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium"
              >
                Provision IAM Seat
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= GOVERNANCE RULE STUDIO MODAL ================= */}
      {editingPolicy && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePolicy}
            className="bg-white border border-ms-border max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4 border-b border-ms-border pb-4">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ms-green">
                  {editingPolicy._isNew ? 'New Enterprise Control' : 'Edit Governance Policy Definition'}
                </div>
                <h2 className="editorial-heading text-3xl font-medium text-ms-black mt-0.5">
                  {editingPolicy._isNew ? 'Create M&S Governance Rule' : editingPolicy.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingPolicy(null)}
                className="p-1 text-ms-slate hover:text-ms-black"
              >
                <Icon name="x" className="w-5 h-5" />
              </button>
            </div>

            {/* Gemini Governance Architect Assistant Box */}
            <div className="p-4 bg-ms-greenSoft/70 border border-ms-green/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wider text-ms-green">
                  <Icon name="sparkles" className="w-4 h-4" />
                  <span>Gemini Governance Architect</span>
                </div>
                <span className="text-[10.5px] font-mono text-ms-charcoal">
                  {isLiveMode ? `Live (${selectedDirectorModel})` : 'Demo Synthesis'}
                </span>
              </div>
              <p className="text-[12px] text-ms-charcoal">
                Describe a policy goal or risk in plain English (e.g. <em>“Block alcohol or wine scenes before 9pm or featuring anyone who looks under 25”</em>) and Gemini will flesh out the legal reference, rule definition, pre-flight trigger keywords, and negative prompt injection.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={policyDraftIdea}
                  onChange={(e) => setPolicyDraftIdea(e.target.value)}
                  placeholder="Describe the rule or refinement for Gemini to draft..."
                  className="flex-1 bg-white border border-ms-border px-3 py-2 text-[12.5px] focus:outline-none focus:border-ms-green"
                />
                <button
                  type="button"
                  onClick={handleFleshOutPolicy}
                  disabled={isDraftingPolicy}
                  className="px-4 py-2 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Icon name="sparkles" className="w-3.5 h-3.5" />
                  <span>{isDraftingPolicy ? 'Drafting...' : 'Flesh Out with Gemini'}</span>
                </button>
              </div>
              {policyArchitectNote && (
                <div className="text-[11.5px] text-ms-green font-medium pt-1">
                  ✓ {policyArchitectNote}
                </div>
              )}
            </div>

            {/* Structured Policy Fields */}
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Rule Name
                  </label>
                  <input
                    required
                    type="text"
                    value={editingPolicy.name}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, name: e.target.value })}
                    placeholder="e.g. UK BCAP Alcohol & Responsible Drinking"
                    className="w-full border border-ms-border px-3 py-2 text-[13px] focus:outline-none focus:border-ms-black"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Regulatory / Policy Reference
                  </label>
                  <input
                    type="text"
                    value={editingPolicy.regulatoryRef || ''}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, regulatoryRef: e.target.value })}
                    placeholder="e.g. UK ASA CAP Code Section 18"
                    className="w-full border border-ms-border px-3 py-2 text-[12.5px] font-mono focus:outline-none focus:border-ms-black"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Category
                  </label>
                  <select
                    value={editingPolicy.category}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, category: e.target.value })}
                    className="w-full border border-ms-border px-2.5 py-2 text-[12px] bg-white"
                  >
                    <option>Regulatory Compliance</option>
                    <option>Brand Standards</option>
                    <option>Sustainability &amp; ESG</option>
                    <option>Legal &amp; Rights</option>
                    <option>Provenance &amp; IP</option>
                    <option>Security &amp; InfoSec</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Sub-Brand Scope
                  </label>
                  <select
                    value={editingPolicy.scope || 'All Sub-Brands'}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, scope: e.target.value })}
                    className="w-full border border-ms-border px-2.5 py-2 text-[12px] bg-white"
                  >
                    <option>All Sub-Brands</option>
                    <option>M&amp;S Food</option>
                    <option>Autograph</option>
                    <option>Per Una</option>
                    <option>Goodmove</option>
                    <option>M&amp;S Home</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Enforcement Action
                  </label>
                  <select
                    disabled={editingPolicy.locked}
                    value={editingPolicy.enforcement}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, enforcement: e.target.value })}
                    className="w-full border border-ms-border px-2.5 py-2 text-[12px] bg-white disabled:opacity-60"
                  >
                    <option>Pre-Flight Block</option>
                    <option>Advisory Warn</option>
                    <option>Auto-Injected</option>
                    <option>Enforced on Export</option>
                    {editingPolicy.locked && <option>Mandatory (Locked)</option>}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                  Executive Summary
                </label>
                <input
                  required
                  type="text"
                  value={editingPolicy.description}
                  onChange={(e) => setEditingPolicy({ ...editingPolicy, description: e.target.value })}
                  placeholder="Short summary displayed on the governance card..."
                  className="w-full border border-ms-border px-3 py-2 text-[12.5px] focus:outline-none focus:border-ms-black"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                  Detailed Operational Rule Definition (Enforced by M&amp;S Brand Director)
                </label>
                <textarea
                  rows={3}
                  value={editingPolicy.ruleDefinition || ''}
                  onChange={(e) => setEditingPolicy({ ...editingPolicy, ruleDefinition: e.target.value })}
                  placeholder="Exact criteria evaluated by Gemini Brand Director & Legal reviewers..."
                  className="w-full border border-ms-border p-3 text-[12.5px] leading-relaxed focus:outline-none focus:border-ms-black"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Live Pre-Flight Trigger Keywords (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={editingPolicy.triggerKeywordsText || ''}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, triggerKeywordsText: e.target.value })}
                    placeholder="e.g. 100% eco, zero impact, carbon free"
                    className="w-full border border-ms-border px-3 py-2 text-[12px] font-mono focus:outline-none focus:border-ms-black"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-ms-slate mb-1">
                    Auto-Injected Negative Prompt Snippet
                  </label>
                  <input
                    type="text"
                    value={editingPolicy.negativePromptSnippet || ''}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, negativePromptSnippet: e.target.value })}
                    placeholder="e.g. no unapproved eco-stamps, no competitor logos"
                    className="w-full border border-ms-border px-3 py-2 text-[12px] focus:outline-none focus:border-ms-black"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-ms-border">
              <div>
                {!editingPolicy._isNew && !editingPolicy.locked && (
                  <button
                    type="button"
                    onClick={() => handleDeletePolicy(editingPolicy)}
                    className="text-[12px] text-ms-crimson hover:underline font-medium"
                  >
                    Delete Rule
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPolicy(null)}
                  className="px-4 py-2 border border-ms-border text-[12px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-ms-black hover:bg-ms-charcoal text-white text-[12px] font-medium"
                >
                  {editingPolicy._isNew ? 'Save & Activate Rule' : 'Save Policy Changes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ================= PRODUCT ZOOM LIGHTBOX MODAL ================= */}
      {zoomedProduct && (
        <div
          onClick={() => setZoomedProduct(null)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-ms-border max-w-2xl w-full shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2"
          >
            <div className="bg-ms-stone flex items-center justify-center p-4 border-b md:border-b-0 md:border-r border-ms-border">
              <img
                src={zoomedProduct.image}
                alt={zoomedProduct.name}
                className="max-h-[420px] w-full object-contain"
              />
            </div>
            <div className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="px-2 py-0.5 bg-ms-green text-white text-[10px] font-semibold uppercase tracking-wider">
                    {zoomedProduct.dealBadge || zoomedProduct.subBrand}
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomedProduct(null)}
                    className="p-1 text-ms-slate hover:text-ms-black"
                  >
                    <Icon name="x" className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <div className="text-[11px] font-mono text-ms-slate">
                    {zoomedProduct.category} • SKU {zoomedProduct.sku}
                  </div>
                  <h3 className="editorial-heading text-2xl font-medium text-ms-black mt-0.5">
                    {zoomedProduct.name}
                  </h3>
                </div>

                <div className="flex items-baseline gap-2.5">
                  <span className="text-xl font-bold text-ms-black">{zoomedProduct.price}</span>
                  {zoomedProduct.wasPrice && (
                    <span className="text-[13px] line-through text-ms-slate">
                      Was {zoomedProduct.wasPrice}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-[12px]">
                  <span className="text-ms-gold">★★★★★</span>
                  <span className="text-ms-slate font-mono text-[11px]">
                    {zoomedProduct.rating} ({zoomedProduct.reviews?.toLocaleString() || 0} reviews)
                  </span>
                </div>

                <p className="text-[12.5px] text-ms-charcoal leading-relaxed">
                  {zoomedProduct.description}
                </p>

                {zoomedProduct.placementHint && (
                  <div className="p-2.5 bg-ms-stone border border-ms-border text-[11.5px] text-ms-slate">
                    <span className="font-semibold text-ms-black">Suggested Placement: </span>
                    {zoomedProduct.placementHint}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-ms-border">
                <button
                  type="button"
                  onClick={() => {
                    const already = selectedProductIds.includes(zoomedProduct.id);
                    if (!already) {
                      setSelectedProductIds((prev) => [...prev, zoomedProduct.id].slice(0, 6));
                    }
                    if (placementMode === 'pinned') {
                      setPlacingProductId(zoomedProduct.id);
                      setShowOriginalRoom(true);
                    }
                    setZoomedProduct(null);
                    showToast(
                      placementMode === 'pinned'
                        ? `Selected "${zoomedProduct.name}" — click on the room photo to drop its pin`
                        : `Selected "${zoomedProduct.name}" for room staging`
                    );
                  }}
                  className="flex-1 py-2.5 px-4 bg-ms-green hover:bg-ms-greenDark text-white text-[12px] font-medium transition-colors"
                >
                  {selectedProductIds.includes(zoomedProduct.id)
                    ? placementMode === 'pinned'
                      ? 'Place / Move Pin on Room'
                      : 'Selected in Room ✓'
                    : '+ Add Accessory to Room'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 text-[12.5px] font-medium shadow-lg border flex items-center gap-2.5 ${
            toast.tone === 'error'
              ? 'bg-ms-crimson text-white border-ms-crimson'
              : toast.tone === 'warn'
              ? 'bg-ms-gold text-white border-ms-gold'
              : 'bg-ms-black text-white border-ms-black'
          }`}
        >
          <Icon name={toast.tone === 'error' ? 'alert-circle' : 'check-circle'} className="w-4 h-4" />
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
