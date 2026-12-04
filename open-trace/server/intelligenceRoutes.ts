import type { Express, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { isAddress } from 'ethers';
import {
  baseAudioMimeType,
  cleanElevenLabsTranscript,
  extensionForAudioMime,
  type ScribeWordToken,
} from '../src/lib/audioRecorderHelper.ts';
import { formatAccountingMinor } from '../src/lib/distributionEngine.ts';
import { normalizeSpokenWalletCandidate, parseSpokenInrAmount } from '../src/lib/voiceAmountHelper.ts';
import {
  DEFAULT_CRITICALITY_WEIGHTS,
  computeMoneyTrailReconciliation,
  detectNavigationIntent,
  evaluateDependencyNode,
  parseDependencyManifest,
  runWhatIfSimulation,
} from '../src/lib/intelligenceEngine.ts';
import type {
  AIConversationRecord,
  AIMessageRecord,
  CriticalityWeights,
  DependencyEdgeRecord,
  DependencyInvestigationRecord,
  DependencyNodeRecord,
  FundingInvestigationRecord,
  MoneyTrailEdgeRecord,
  MoneyTrailWalletNode,
  NavSection,
  OpenTraceState,
  PackageEcosystem,
  ProvenanceCategory,
  TrailStage,
  VoiceExtractResponse,
  VoiceFormScope,
  VoiceLanguageCode,
  VoiceOption,
  WhatIfAssumptions,
  WhatIfScenarioRecord,
} from '../src/types.ts';

const SEPOLIA_RPC_URL = 'https://ethereum-sepolia-rpc.publicnode.com';
const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';
const DEPS_DEV_BASE = 'https://api.deps.dev/v3alpha';
const OSV_API_URL = 'https://api.osv.dev/v1/querybatch';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const FREE_TIER_RPM_LIMIT = 5;
const RPM_WINDOW_MS = 60_000;
const MIN_REQUEST_GAP_MS = 1_200;

export function isOpenTraceGeminiConfigured(): boolean {
  return Boolean(process.env.OPEN_TRACE_GEMINI_API_KEY?.trim());
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.OPEN_TRACE_GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export type GeminiErrorCategory =
  | 'AUTH_INVALID'
  | 'MODEL_UNAVAILABLE'
  | 'QUOTA_EXHAUSTED'
  | 'SERVICE_UNAVAILABLE'
  | 'BAD_REQUEST'
  | 'UNKNOWN';

export interface ClassifiedGeminiError {
  category: GeminiErrorCategory;
  httpStatus: number;
  errorCode: string | null;
  model: string;
  message: string;
  isRetryable: boolean;
  retryDelayMs: number | null;
  quotaDetails: string | null;
}

function extractRetryDelayMs(rawMsg: string): number | null {
  const secMatch =
    rawMsg.match(/retryDelay["']?\s*[:=]\s*["']?([0-9]+(?:\.[0-9]+)?)s/i) ||
    rawMsg.match(/retry\s+in\s+([0-9]+(?:\.[0-9]+)?)\s*s/i);
  if (secMatch) {
    const secs = Number(secMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.round(secs * 1000);
    }
  }
  return null;
}

function extractErrorCode(errObj: Record<string, unknown>, rawMsg: string): string | null {
  if (typeof errObj.errorCode === 'string' && errObj.errorCode) return errObj.errorCode;
  const codeMatch = rawMsg.match(
    /\b(RESOURCE_EXHAUSTED|API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED|NOT_FOUND|INVALID_ARGUMENT|UNAVAILABLE|DEADLINE_EXCEEDED)\b/
  );
  if (codeMatch) return codeMatch[1];
  if (typeof errObj.status === 'string' && errObj.status) return errObj.status;
  return null;
}

function extractQuotaDetails(rawMsg: string): string | null {
  const hints: string[] = [];
  if (/GenerateRequestsPerDay|PerDay/i.test(rawMsg)) hints.push('Daily quota limit (RPD)');
  if (/GenerateRequestsPerMinute|PerMinute/i.test(rawMsg)) hints.push('Per-minute rate limit (RPM)');
  if (/TokensPerMinute|InputTokens/i.test(rawMsg)) hints.push('Token rate limit (TPM)');
  if (/limit\s*[:=]\s*0\b/i.test(rawMsg)) hints.push('Project limit=0');
  const retryDelay = extractRetryDelayMs(rawMsg);
  if (retryDelay !== null) hints.push(`retryDelay=${Math.ceil(retryDelay / 1000)}s`);
  return hints.length > 0 ? hints.join(' · ') : null;
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const errObj: Record<string, unknown> =
    typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const numericStatus =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof errObj.code === 'number'
      ? errObj.code
      : typeof errObj.statusCode === 'number'
      ? errObj.statusCode
      : null;
  const rawMsg = err instanceof Error ? err.message : String(errObj.message || err || 'Gemini request failed.');
  const upper = rawMsg.toUpperCase();
  const errorCode = extractErrorCode(errObj, rawMsg);
  const quotaDetails = extractQuotaDetails(rawMsg);

  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED')
  ) {
    return {
      category: 'AUTH_INVALID',
      httpStatus: 401,
      errorCode: errorCode || 'PERMISSION_DENIED',
      model: GEMINI_MODEL,
      message: `Gemini authentication failed (${numericStatus || 401} ${errorCode || 'AUTH_INVALID'}). Verify OPEN_TRACE_GEMINI_API_KEY in Settings > Secrets matches your active Google AI Studio project.`,
      isRetryable: false,
      retryDelayMs: null,
      quotaDetails,
    };
  }

  if (
    numericStatus === 404 ||
    upper.includes('NOT_FOUND') ||
    upper.includes('IS NOT FOUND FOR API VERSION') ||
    upper.includes('MODEL NOT FOUND')
  ) {
    return {
      category: 'MODEL_UNAVAILABLE',
      httpStatus: 404,
      errorCode: errorCode || 'NOT_FOUND',
      model: GEMINI_MODEL,
      message: `Gemini model "${GEMINI_MODEL}" was not found or is unsupported for OPEN_TRACE_GEMINI_API_KEY (404 ${errorCode || 'NOT_FOUND'}).`,
      isRetryable: false,
      retryDelayMs: null,
      quotaDetails,
    };
  }

  if (numericStatus === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('RATE LIMIT EXCEEDED') || upper.includes('QUOTA')) {
    const retryDelayMs = extractRetryDelayMs(rawMsg);
    const isZeroOrDailyQuota =
      /limit\s*[:=]\s*0\b/i.test(rawMsg) ||
      upper.includes('EXCEEDED YOUR CURRENT QUOTA') ||
      /PerDay/i.test(rawMsg) ||
      (retryDelayMs !== null && retryDelayMs > 120_000);
    const retryHint = retryDelayMs ? ` Google retryDelay: ~${Math.ceil(retryDelayMs / 1000)}s.` : '';
    const detailSuffix = quotaDetails ? ` [${quotaDetails}]` : '';
    return {
      category: 'QUOTA_EXHAUSTED',
      httpStatus: 429,
      errorCode: errorCode || 'RESOURCE_EXHAUSTED',
      model: GEMINI_MODEL,
      message: isZeroOrDailyQuota
        ? `Gemini API quota exhausted for ${GEMINI_MODEL} on OPEN_TRACE_GEMINI_API_KEY (HTTP 429).${retryHint}${detailSuffix} Verify your key belongs to the Free-tier project in Google AI Studio or wait for quota reset. Manual entry and ElevenLabs remain active.`
        : `Gemini API rate limit reached for ${GEMINI_MODEL} (HTTP 429).${retryHint || ' Wait briefly before retrying.'}${detailSuffix}`,
      isRetryable: !isZeroOrDailyQuota && (retryDelayMs === null || retryDelayMs <= 12_000),
      retryDelayMs,
      quotaDetails,
    };
  }

  if (
    numericStatus === 503 ||
    numericStatus === 500 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('ECONNRESET')
  ) {
    return {
      category: 'SERVICE_UNAVAILABLE',
      httpStatus: 503,
      errorCode: errorCode || 'UNAVAILABLE',
      model: GEMINI_MODEL,
      message: `Gemini (${GEMINI_MODEL}) is temporarily busy (HTTP ${numericStatus || 503}). Retry shortly.`,
      isRetryable: true,
      retryDelayMs: 1500,
      quotaDetails,
    };
  }

  if (numericStatus === 400 || upper.includes('INVALID_ARGUMENT')) {
    return {
      category: 'BAD_REQUEST',
      httpStatus: 400,
      errorCode: errorCode || 'INVALID_ARGUMENT',
      model: GEMINI_MODEL,
      message: `Gemini (${GEMINI_MODEL}) rejected the request (HTTP 400): ${rawMsg.slice(0, 220)}`,
      isRetryable: false,
      retryDelayMs: null,
      quotaDetails,
    };
  }

  return {
    category: 'UNKNOWN',
    httpStatus: numericStatus && numericStatus >= 400 && numericStatus < 600 ? numericStatus : 502,
    errorCode,
    model: GEMINI_MODEL,
    message: rawMsg.slice(0, 260),
    isRetryable: false,
    retryDelayMs: null,
    quotaDetails,
  };
}

export function formatGeminiError(err: unknown): string {
  return classifyGeminiError(err).message;
}

// Server-side Free-Tier Throttler (5 RPM max) & Quota Telemetry
const recentGeminiTimestamps: number[] = [];
let geminiQueueChain: Promise<void> = Promise.resolve();
let lastObservedQuotaError: {
  at: string;
  httpStatus: number;
  errorCode: string | null;
  model: string;
  retryDelayMs: number | null;
  quotaDetails: string | null;
  message: string;
  isDailyExhausted: boolean;
} | null = null;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireGeminiRateSlot(isAborted?: () => boolean): Promise<void> {
  const waitTurn = geminiQueueChain.then(async () => {
    if (isAborted?.()) throw new Error('Request cancelled.');
    const now = Date.now();
    // Prune timestamps older than 60s window
    while (recentGeminiTimestamps.length > 0 && now - recentGeminiTimestamps[0] >= RPM_WINDOW_MS) {
      recentGeminiTimestamps.shift();
    }
    if (recentGeminiTimestamps.length >= FREE_TIER_RPM_LIMIT) {
      const waitMs = RPM_WINDOW_MS - (now - recentGeminiTimestamps[0]) + 150;
      if (waitMs > 15_000) {
        const secs = Math.ceil(waitMs / 1000);
        const throttleErr = new Error(
          `Free-tier rate throttle active (5 RPM limit for ${GEMINI_MODEL}). retryDelay: "${secs}s"`
        ) as Error & { status?: number };
        throttleErr.status = 429;
        throw throttleErr;
      }
      await sleep(waitMs);
    } else if (recentGeminiTimestamps.length > 0) {
      const sinceLast = now - recentGeminiTimestamps[recentGeminiTimestamps.length - 1];
      if (sinceLast < MIN_REQUEST_GAP_MS) {
        await sleep(MIN_REQUEST_GAP_MS - sinceLast);
      }
    }
    if (isAborted?.()) throw new Error('Request cancelled.');
    recentGeminiTimestamps.push(Date.now());
  });
  geminiQueueChain = waitTurn.catch(() => undefined);
  return waitTurn;
}

async function callGeminiWithRetry<T>(
  operation: () => Promise<T>,
  options: { maxRetries?: number; isAborted?: () => boolean } = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  let attempt = 0;

  while (true) {
    if (options.isAborted?.()) {
      throw new Error('Request cancelled.');
    }
    await acquireGeminiRateSlot(options.isAborted);
    try {
      const result = await operation();
      lastObservedQuotaError = null;
      return result;
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (classified.category === 'QUOTA_EXHAUSTED') {
        lastObservedQuotaError = {
          at: new Date().toISOString(),
          httpStatus: classified.httpStatus,
          errorCode: classified.errorCode,
          model: classified.model,
          retryDelayMs: classified.retryDelayMs,
          quotaDetails: classified.quotaDetails,
          message: classified.message,
          isDailyExhausted: !classified.isRetryable,
        };
      }
      if (!classified.isRetryable || attempt >= maxRetries || options.isAborted?.()) {
        throw err;
      }
      const exponential = 1500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      const waitMs = Math.min(12_000, Math.max(exponential, classified.retryDelayMs ?? 0));
      attempt += 1;
      await sleep(waitMs);
    }
  }
}

interface InteractionContentPart {
  type?: string;
  text?: string;
}

interface InteractionStepLike {
  type?: string;
  content?: InteractionContentPart[];
}

interface InteractionResponseLike {
  output_text?: string | null;
  steps?: InteractionStepLike[];
}

function extractInteractionText(interaction: unknown): string {
  const res = interaction as InteractionResponseLike | null | undefined;
  if (!res) return '';
  if (typeof res.output_text === 'string' && res.output_text.trim()) {
    return res.output_text.trim();
  }
  if (Array.isArray(res.steps)) {
    let combined = '';
    for (const step of res.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string') {
            combined += part.text;
          }
        }
      }
    }
    return combined.trim();
  }
  return '';
}

function validateAudioMagicBytes(buffer: Buffer, baseMime: string): boolean {
  if (!buffer || buffer.length < 32) return false;
  const asciiStart = buffer.slice(0, 16).toString('ascii');
  // Reject obvious JSON or HTML payloads disguised as audio
  if (asciiStart.trim().startsWith('{') || asciiStart.trim().startsWith('<')) return false;
  if (baseMime.includes('wav')) {
    return buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WAVE';
  }
  if (baseMime.includes('webm')) {
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (baseMime.includes('ogg')) {
    return buffer.slice(0, 4).toString('ascii') === 'OggS';
  }
  if (baseMime.includes('flac')) {
    return buffer.slice(0, 4).toString('ascii') === 'fLaC';
  }
  if (baseMime.includes('mp4') || baseMime.includes('m4a')) {
    return buffer.slice(4, 8).toString('ascii') === 'ftyp';
  }
  return true;
}

function buildScopedContext(
  state: OpenTraceState,
  buildStateResponse: (s: OpenTraceState) => { calculation: unknown },
  pageContext: NavSection
): string {
  const { calculation } = buildStateResponse(state);
  const project = state.project;

  const projectSummary = project
    ? {
        recordOrigin: 'Saved OPEN TRACE Backend Project Record',
        id: project.id,
        name: project.name,
        description: project.description.slice(0, 240),
        fundingOrganisation: project.fundingOrganisation,
        currency: project.accountingCurrency,
        totalFundingFormatted: formatAccountingMinor(project.totalFundingMinor, project.accountingCurrency),
        totalFundingMinor: project.totalFundingMinor,
        settlementMode: project.settlementMode,
        tokenSymbol: project.settlementTokenSymbol,
        plannedOrganisationCount: project.plannedOrganisationCount,
      }
    : null;

  const orgSummary = state.organisations.slice(0, 25).map((o) => ({
    id: o.id,
    name: o.name,
    plannedDeveloperCount: o.plannedDeveloperCount,
  }));

  const devSummary = state.developers.slice(0, 25).map((d) => ({
    id: d.id,
    name: d.fullName,
    organisationId: d.organisationId,
    role: d.role || undefined,
    level: d.contributionLevel,
    workHours: d.workHours ?? undefined,
    workQuantity: d.workQuantity,
    quality: d.quality,
    technicalImpact: d.technicalImpact,
    contributionScore: d.contributionScore,
    walletAddress: d.walletAddress || null,
  }));

  const payload: Record<string, unknown> = {
    currentPage: pageContext,
    dataProvenancePolicy: {
      savedRecordsAvailable: Boolean(projectSummary),
      totalOrganisationsSaved: state.organisations.length,
      totalDevelopersSaved: state.developers.length,
    },
    savedProjectRecord: projectSummary,
  };

  if (
    pageContext === 'gemini-investigator' ||
    pageContext === 'dashboard' ||
    pageContext === 'organisations' ||
    pageContext === 'developers' ||
    pageContext === 'graph' ||
    pageContext === 'auto-distribute' ||
    pageContext === 'projects' ||
    pageContext === 'landing'
  ) {
    payload.savedOrganisations = orgSummary;
    payload.savedDevelopers = devSummary;
    payload.calculatedAllocations = calculation;
    payload.latestAutoDistribution = state.autoDistributions[0]
      ? {
          distributionId: state.autoDistributions[0].distributionId,
          totalAllocatedMinor: state.autoDistributions[0].totalAllocatedMinor,
          allocationStatus: state.autoDistributions[0].allocationStatus,
          createdAt: state.autoDistributions[0].createdAt,
        }
      : null;
  }

  if (pageContext === 'gemini-investigator' || pageContext === 'history' || pageContext === 'distribute') {
    payload.savedDistributions = state.distributions.slice(0, 2).map((d) => ({
      version: d.version,
      status: d.status,
      contractAddress: d.contractAddress,
      createdAt: d.createdAt,
      developers: d.developerAllocations.slice(0, 15).map((dl) => ({
        name: dl.fullName,
        org: dl.organisationName,
        wallet: dl.walletAddress,
        amount: dl.allocationAccountingMinor,
        paymentStatus: dl.paymentStatus,
        txHash: dl.txHash,
      })),
    }));
    payload.blockchainTransactions = state.transactions.slice(0, 12);
  }

  if (pageContext === 'gemini-investigator' || pageContext === 'money-trail') {
    payload.moneyTrailInvestigations = state.moneyTrailInvestigations.slice(0, 2).map((inv) => ({
      id: inv.id,
      projectName: inv.projectName,
      fundingSourceName: inv.fundingSourceName,
      currency: inv.accountingCurrency,
      offchainFundingMinor: inv.offchainFundingMinor,
      reconciliation: inv.reconciliation,
      edges: inv.edges.slice(0, 8).map((e) => ({
        stage: e.stage,
        sender: e.senderLabel,
        receiver: e.receiverLabel,
        amountMinor: e.amountMinor,
        provenance: e.provenance,
        txHash: e.txHash || null,
      })),
    }));
  }

  if (pageContext === 'gemini-investigator' || pageContext === 'dependency-radar') {
    payload.dependencyInvestigations = state.dependencyInvestigations.slice(0, 1).map((inv) => ({
      id: inv.id,
      projectName: inv.projectName,
      ecosystem: inv.ecosystem,
      repositoryUrl: inv.repositoryUrl,
      totalNodes: inv.nodes.length,
      topRiskNodes: inv.nodes.slice(0, 15).map((n) => ({
        packageName: n.packageName,
        version: n.version,
        radarTier: n.radarTier,
        criticalityScore: n.criticalityScore,
        fundingGapMinor: n.fundingGapMinor,
        advisoriesCount: n.advisories.length,
      })),
    }));
  }

  if (pageContext === 'gemini-investigator' || pageContext === 'what-if') {
    payload.whatIfScenarios = state.whatIfScenarios.slice(0, 3).map((s) => ({
      id: s.id,
      scenarioName: s.scenarioName,
      assumptions: s.assumptions,
      baselineFunding: s.baselineMetrics.remainingFundingMinor,
      simulatedFunding: s.simulatedMetrics.remainingFundingMinor,
      activeGuilds: s.simulatedMetrics.activeOrganisationCount,
      activeDevs: s.simulatedMetrics.activeDeveloperCount,
      riskIndicators: s.simulatedMetrics.riskIndicators,
    }));
  }

  const serialized = JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
  return serialized.length > 6000 ? `${serialized.slice(0, 5980)}\n... [truncated]` : serialized;
}

const SYSTEM_INSTRUCTION = `You are OPEN TRACE AI (Gemini Investigator), the open-source economic intelligence and blockchain forensics assistant inside OPEN TRACE.
CRITICAL GROUNDING & PROVENANCE RULES:
1. Inspect ONLY the JSON context provided in the prompt. NEVER invent transactions, wallet balances, developer names, scores, dependencies, or funding amounts.
2. NEVER place model-generated assumptions, estimates, or unentered items under [Verified Fact] or [Saved Project Record].
3. Strictly classify every claim using these exact labels:
   - [Saved Project Record]: ONLY data explicitly present in savedProjectRecord, savedOrganisations, savedDevelopers, savedDistributions, or latestAutoDistribution. If savedProjectRecord is null, state explicitly that no project has been saved yet.
   - [Externally Verified]: ONLY records marked ON-CHAIN VERIFIED, Ethereum Sepolia RPC receipts, or deps.dev/OSV dependency evidence.
   - [Inferred Conclusion]: Analytical synthesis or mathematical interpretation derived from saved/verified facts.
   - [Unavailable / Missing Data]: Whenever requested fields (wallets, transactions, dependency funding gaps, or project data) are empty, null, or not yet entered.
4. OPEN TRACE currency is Indian Rupees (INR) unless savedProjectRecord.currency specifies otherwise. Format INR cleanly (e.g. ₹1,00,00,000 for ₹1 Crore).
5. If the user asks to navigate to a page, confirm briefly in 1 short sentence — the UI handles allowlisted navigation automatically.
6. Never claim to execute payments, smart-contract transfers, or database mutations.`;

async function fetchJsonWithTimeout(url: string, init?: RequestInit, timeoutMs = 6000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sepoliaRpcCall(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetchJsonWithTimeout(
    SEPOLIA_RPC_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    },
    6000
  );
  const json = (await res.json()) as { result?: unknown };
  return json?.result ?? null;
}

function buildMoneyTrailNodes(inv: {
  projectName: string;
  fundingSourceName: string;
  sourceWalletAddress: string;
  treasuryWalletAddress: string;
  organisationWallets: Array<{ organisationId: string; organisationName: string; walletAddress: string }>;
  edges: MoneyTrailEdgeRecord[];
  verifiedTreasuryEthBalanceWei?: string | null;
  verifiedSourceEthBalanceWei?: string | null;
}): MoneyTrailWalletNode[] {
  const nodes: MoneyTrailWalletNode[] = [
    {
      id: 'node-foundation',
      role: 'FOUNDATION',
      label: inv.fundingSourceName,
      address: '',
    },
    {
      id: 'node-source',
      role: 'SOURCE_WALLET',
      label: inv.sourceWalletAddress ? `Source Wallet` : 'Source Account',
      address: inv.sourceWalletAddress,
      verifiedEthBalanceWei: inv.verifiedSourceEthBalanceWei ?? null,
    },
    {
      id: 'node-treasury',
      role: 'PROJECT_TREASURY',
      label: `${inv.projectName} Treasury`,
      address: inv.treasuryWalletAddress,
      verifiedEthBalanceWei: inv.verifiedTreasuryEthBalanceWei ?? null,
    },
  ];

  const seenNodeIds = new Set(nodes.map((n) => n.id));
  for (const orgW of inv.organisationWallets) {
    const id = `node-org-${orgW.organisationId}`;
    if (!seenNodeIds.has(id)) {
      seenNodeIds.add(id);
      nodes.push({
        id,
        role: 'ORGANISATION',
        label: orgW.organisationName,
        address: orgW.walletAddress,
      });
    }
  }

  for (const edge of inv.edges) {
    if (!seenNodeIds.has(edge.fromNodeId)) {
      seenNodeIds.add(edge.fromNodeId);
      nodes.push({
        id: edge.fromNodeId,
        role: edge.stage === 'ORG_TO_DEVELOPER' ? 'ORGANISATION' : 'SOURCE_WALLET',
        label: edge.senderLabel,
        address: edge.senderAddress,
      });
    }
    if (!seenNodeIds.has(edge.toNodeId)) {
      seenNodeIds.add(edge.toNodeId);
      nodes.push({
        id: edge.toNodeId,
        role: edge.stage === 'ORG_TO_DEVELOPER' ? 'DEVELOPER' : 'ORGANISATION',
        label: edge.receiverLabel,
        address: edge.receiverAddress,
      });
    }
  }
  return nodes;
}

function mapEcosystemToDepsDev(eco: PackageEcosystem): string {
  switch (eco) {
    case 'npm':
      return 'NPM';
    case 'PyPI':
      return 'PYPI';
    case 'Cargo':
      return 'CARGO';
    case 'Go':
      return 'GO';
    case 'Maven':
      return 'MAVEN';
  }
}

export function registerIntelligenceRoutes(
  app: Express,
  deps: {
    loadState: () => OpenTraceState;
    saveState: (s: OpenTraceState) => void;
    buildStateResponse: (s: OpenTraceState) => { state: OpenTraceState; calculation: unknown };
  }
) {
  const { loadState, saveState, buildStateResponse } = deps;

  /* --------------------------------------------------------------------------
   * 1. AI Assistant (Gemini Investigator + Floating Chatbot)
   * -------------------------------------------------------------------------- */
  app.get('/api/ai/status', (_req, res) => {
    res.json({
      geminiConfigured: isOpenTraceGeminiConfigured(),
      keySource: 'OPEN_TRACE_GEMINI_API_KEY',
      model: GEMINI_MODEL,
      apiInterface: 'interactions',
      freeTierLimits: {
        rpm: FREE_TIER_RPM_LIMIT,
        tpm: 250_000,
        rpd: 20,
      },
      quotaStatus: lastObservedQuotaError,
    });
  });

  app.post('/api/ai/conversations', (req, res) => {
    const state = loadState();
    const title = String(req.body?.title || 'New Investigation').trim().slice(0, 80) || 'New Investigation';
    const now = new Date().toISOString();
    const conv: AIConversationRecord = {
      id: crypto.randomUUID(),
      title,
      projectId: state.project?.id || null,
      ownerScope: 'local-organiser',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    state.conversations.unshift(conv);
    saveState(state);
    res.json({ conversation: conv, ...buildStateResponse(state) });
  });

  app.post('/api/ai/conversations/:id/clear', (req, res) => {
    const state = loadState();
    const conv = state.conversations.find((c) => c.id === req.params.id);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    conv.messages = [];
    conv.updatedAt = new Date().toISOString();
    saveState(state);
    res.json({ conversation: conv, ...buildStateResponse(state) });
  });

  app.delete('/api/ai/conversations/:id', (req, res) => {
    const state = loadState();
    const id = req.params.id;
    if (!state.conversations.some((c) => c.id === id)) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    state.conversations = state.conversations.filter((c) => c.id !== id);
    saveState(state);
    res.json(buildStateResponse(state));
  });

  app.post('/api/ai/chat/stream', async (req: ExpressRequest, res: ExpressResponse) => {
    const body = req.body || {};
    const message = String(body.message || '').trim();
    const conversationId = body.conversationId ? String(body.conversationId) : '';
    const pageContext = String(body.pageContext || 'gemini-investigator') as NavSection;
    const regenerate = Boolean(body.regenerate);

    if (!message && !regenerate) {
      res.status(400).json({ error: 'Please enter a message before asking OPEN TRACE AI.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'OPEN_TRACE_GEMINI_API_KEY is not configured on the server. Add OPEN_TRACE_GEMINI_API_KEY in Settings > Secrets to enable Gemini Investigator.',
      });
      return;
    }

    const state = loadState();
    let conv = state.conversations.find((c) => c.id === conversationId);
    const now = new Date().toISOString();

    if (!conv) {
      conv = {
        id: crypto.randomUUID(),
        title: message.slice(0, 48) + (message.length > 48 ? '...' : ''),
        projectId: state.project?.id || null,
        ownerScope: 'local-organiser',
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      state.conversations.unshift(conv);
    }

    let promptMessage = message;
    if (regenerate) {
      if (conv.messages.length > 0 && conv.messages[conv.messages.length - 1].role === 'assistant') {
        conv.messages.pop();
      }
      const lastUser = [...conv.messages].reverse().find((m) => m.role === 'user');
      if (!lastUser) {
        res.status(400).json({ error: 'No prior user prompt available to regenerate.' });
        return;
      }
      promptMessage = lastUser.content;
    } else {
      const userMsg: AIMessageRecord = {
        id: crypto.randomUUID(),
        role: 'user',
        content: message,
        pageContext,
        createdAt: now,
      };
      conv.messages.push(userMsg);
      if (conv.messages.length === 1 || conv.title === 'New Investigation') {
        conv.title = message.slice(0, 48) + (message.length > 48 ? '...' : '');
      }
      conv.updatedAt = now;
      saveState(state);
    }

    const navigationTarget = detectNavigationIntent(promptMessage);
    const scopedJson = buildScopedContext(state, buildStateResponse, pageContext);
    // Keep conversation context concise (last 4 turns, max 450 chars each) to stay well within Free-tier TPM limits
    const historyTranscript = conv.messages
      .slice(-4)
      .map((m) => {
        const text = m.content.length > 450 ? `${m.content.slice(0, 450)}...` : m.content;
        return `${m.role === 'user' ? 'User' : 'OPEN TRACE AI'}: ${text}`;
      })
      .join('\n\n');

    const fullPrompt = [
      `SCOPED APPLICATION CONTEXT (${pageContext}):`,
      scopedJson,
      '',
      'RECENT CONVERSATION HISTORY:',
      historyTranscript,
      '',
      navigationTarget
        ? `NAVIGATION NOTE: User requested opening "${navigationTarget}". Confirm briefly while staying factual.`
        : '',
      'Respond directly to the latest user question using ONLY the saved/verified facts above:',
    ]
      .filter(Boolean)
      .join('\n');

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
      }
    });

    const writeEvent = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
      }
    };

    try {
      const stream = await callGeminiWithRetry(
        () =>
          ai.interactions.create({
            model: GEMINI_MODEL,
            input: fullPrompt,
            system_instruction: SYSTEM_INSTRUCTION,
            generation_config: { thinking_level: 'low' },
            stream: true,
            store: false,
          }),
        { maxRetries: 2, isAborted: () => aborted }
      );

      let fullText = '';
      for await (const event of stream) {
        if (aborted) break;
        const ev = event as {
          event_type?: string;
          delta?: { type?: string; text?: string };
          interaction?: InteractionResponseLike;
        };
        if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && ev.delta.text) {
          fullText += ev.delta.text;
          writeEvent({ type: 'delta', text: ev.delta.text });
        } else if (ev.event_type === 'interaction.completed' && !fullText && ev.interaction) {
          const fallbackText = extractInteractionText(ev.interaction);
          if (fallbackText) {
            fullText = fallbackText;
            writeEvent({ type: 'delta', text: fallbackText });
          }
        }
      }

      if (!aborted) {
        const latestState = loadState();
        const targetConv = latestState.conversations.find((c) => c.id === conv!.id) || conv;
        const assistantMsg: AIMessageRecord = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: fullText.trim() || 'I could not generate an analysis from the current context.',
          pageContext,
          navigationTarget,
          createdAt: new Date().toISOString(),
        };
        targetConv.messages.push(assistantMsg);
        targetConv.updatedAt = new Date().toISOString();
        if (!latestState.conversations.some((c) => c.id === targetConv.id)) {
          latestState.conversations.unshift(targetConv);
        }
        saveState(latestState);

        writeEvent({
          type: 'done',
          conversation: targetConv,
          navigationTarget,
          ...buildStateResponse(latestState),
        });
      }
      if (!res.writableEnded) res.end();
    } catch (err) {
      const classified = classifyGeminiError(err);
      writeEvent({
        type: 'error',
        error: classified.message,
        category: classified.category,
        httpStatus: classified.httpStatus,
        errorCode: classified.errorCode,
        model: classified.model,
        retryDelayMs: classified.retryDelayMs,
        quotaDetails: classified.quotaDetails,
      });
      if (!res.writableEnded) res.end();
    }
  });

  app.post('/api/ai/explain-scenario', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'OPEN_TRACE_GEMINI_API_KEY is not configured. Add OPEN_TRACE_GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { scenarioId, assumptions, baseline, simulated } = req.body || {};
    if (!assumptions || !baseline || !simulated) {
      res.status(400).json({ error: 'Simulation baseline and results are required.' });
      return;
    }

    const state = loadState();
    try {
      const interaction = await callGeminiWithRetry(
        () =>
          ai.interactions.create({
            model: GEMINI_MODEL,
            input: [
              'Explain this hypothetical OPEN TRACE What-If Simulation clearly.',
              'Explicitly distinguish [Saved Project Record], [Inferred Conclusion] (modeled simulation outcomes), and [Unavailable / Missing Data].',
              'Cover: (1) why this scenario has this financial/capacity impact, (2) most exposed organisations or dependencies, (3) funding attention areas.',
              `PROJECT CURRENCY: ${state.project?.accountingCurrency || 'INR'}`,
              `ASSUMPTIONS: ${JSON.stringify(assumptions).slice(0, 1500)}`,
              `BASELINE METRICS: ${JSON.stringify(baseline).slice(0, 1800)}`,
              `SIMULATED METRICS: ${JSON.stringify(simulated).slice(0, 1800)}`,
            ].join('\n\n'),
            system_instruction: SYSTEM_INSTRUCTION,
            generation_config: { thinking_level: 'low' },
            store: false,
          }),
        { maxRetries: 2 }
      );

      const explanation = extractInteractionText(interaction);
      if (scenarioId) {
        const saved = state.whatIfScenarios.find((s) => s.id === scenarioId);
        if (saved) {
          saved.aiExplanation = explanation;
          saveState(state);
        }
      }
      res.json({ explanation, ...buildStateResponse(state) });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.httpStatus).json({
        error: classified.message,
        category: classified.category,
        errorCode: classified.errorCode,
        model: classified.model,
        retryDelayMs: classified.retryDelayMs,
        quotaDetails: classified.quotaDetails,
      });
    }
  });

  /* --------------------------------------------------------------------------
   * 1B. Voice-to-Form: ElevenLabs Scribe STT + Gemini 4 Hydrogen Extraction
   * -------------------------------------------------------------------------- */
  app.post('/api/voice/transcribe', async (req, res) => {
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        code: 'ELEVENLABS_NOT_CONFIGURED',
        error: 'ELEVENLABS_API_KEY is not configured. Use Browser Speech Fallback or edit the transcript manually.',
      });
      return;
    }

    const sttModel = process.env.ELEVENLABS_STT_MODEL?.trim() || 'scribe_v1';
    const body = req.body || {};
    const audioBase64 = String(body.audioBase64 || '').trim();
    const rawMime = String(body.mimeType || 'audio/webm').trim();
    const cleanMime = baseAudioMimeType(rawMime);
    const language = String(body.language || 'auto') as VoiceLanguageCode;

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio recording data is required for transcription.', engine: 'elevenlabs-scribe' });
      return;
    }

    try {
      const audioBuffer = Buffer.from(audioBase64, 'base64');
      if (audioBuffer.length < 128) {
        res.status(400).json({
          error: 'Recorded audio was empty or too short (< 128 bytes). Record at least 100 ms of speech and retry.',
          engine: 'elevenlabs-scribe',
        });
        return;
      }

      if (!validateAudioMagicBytes(audioBuffer, cleanMime)) {
        res.status(400).json({
          error: `invalid_audio: Recorded ${cleanMime} audio buffer appears malformed or incomplete. Retrying with WAV fallback is recommended.`,
          engine: 'elevenlabs-scribe',
        });
        return;
      }

      const ext = extensionForAudioMime(cleanMime);
      const filename =
        typeof body.filename === 'string' && body.filename.trim()
          ? body.filename.trim()
          : `voice-input.${ext}`;

      const formData = new FormData();
      formData.append('model_id', sttModel);
      // Do not mix non-speech audio-event tags (e.g. [laughter], [लगातार बातचीत की आवाज़]), timestamps, or diarization into plain text
      formData.append('tag_audio_events', 'false');
      formData.append('timestamps_granularity', 'none');
      formData.append('diarize', 'false');
      formData.append('file', new Blob([audioBuffer], { type: cleanMime }), filename);
      if (language !== 'auto' && ['en', 'te', 'hi', 'ta'].includes(language)) {
        formData.append('language_code', language);
      }

      const sttRes = await fetchJsonWithTimeout(
        `${ELEVENLABS_BASE}/speech-to-text`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
          },
          body: formData,
        },
        25000
      );

      const rawText = await sttRes.text();
      if (!sttRes.ok) {
        let formattedDetail = rawText.slice(0, 220);
        try {
          const errJson = JSON.parse(rawText) as {
            detail?: { status?: string; message?: string } | string;
            message?: string;
          };
          if (typeof errJson.detail === 'object' && errJson.detail !== null) {
            formattedDetail = [errJson.detail.status, errJson.detail.message].filter(Boolean).join(': ') || formattedDetail;
          } else if (typeof errJson.detail === 'string') {
            formattedDetail = errJson.detail;
          } else if (errJson.message) {
            formattedDetail = errJson.message;
          }
        } catch {
          // Non-JSON ElevenLabs response; keep sliced raw text
        }
        res.status(sttRes.status >= 400 && sttRes.status < 500 ? sttRes.status : 502).json({
          error: `ElevenLabs Scribe transcription failed (${sttRes.status}): ${formattedDetail}`,
          engine: 'elevenlabs-scribe',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        text?: string;
        words?: ScribeWordToken[];
        language_code?: string;
      };
      const cleanTranscript = cleanElevenLabsTranscript(String(parsed.text || ''), parsed.words);
      res.json({
        text: cleanTranscript,
        languageCode: parsed.language_code || language,
        engine: 'elevenlabs-scribe',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'ElevenLabs Scribe transcription request failed.',
        engine: 'elevenlabs-scribe',
      });
    }
  });

  app.post('/api/ai/voice-extract', async (req, res) => {
    const body = req.body || {};
    const transcript = String(body.transcript || '').trim();
    const formScope = String(body.formScope || 'project') as VoiceFormScope;
    const fieldHint = String(body.fieldHint || '').trim();
    const language = String(body.language || 'auto') as VoiceLanguageCode;

    if (!transcript) {
      res.status(400).json({ error: 'Spoken transcript is required before extracting form fields.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'OPEN_TRACE_GEMINI_API_KEY is not configured. Edit the transcript manually or configure your key in Settings > Secrets.',
      });
      return;
    }

    const state = loadState();
    const existingOrgNames = state.organisations.map((o) => o.name);

    try {
      const interaction = await callGeminiWithRetry(
        () =>
          ai.interactions.create({
            model: GEMINI_MODEL,
            input: [
              `FORM SCOPE: ${formScope}${fieldHint ? ` (Target Field: ${fieldHint})` : ''}`,
              `LANGUAGE SELECTION: ${language}`,
              `EXISTING SAVED ORGANISATIONS: ${JSON.stringify(existingOrgNames)}`,
              `ORIGINAL SPOKEN TRANSCRIPT:\n${transcript}`,
              '',
              'INSTRUCTIONS:',
              '1. Extract ONLY fields explicitly stated in the spoken transcript. NEVER invent missing information.',
              '2. Convert Indian Rupee amounts accurately: "one crore rupees" -> "10000000" (INR), "fifty lakhs" -> "5000000" (INR). Do not drop zeros.',
              '3. Map contribution level strictly to ACTIVE, MODERATE, or LIMITED if mentioned; otherwise null.',
              '4. For spoken 0x wallet addresses, preserve exact characters without guessing missing hex digits; if partial or uncertain, leave walletAddress null or add a clarification question.',
              '5. For mixed-language or non-English speech (Telugu, Hindi, Tamil), translate/normalize extracted field labels cleanly while preserving proper nouns.',
            ].join('\n'),
            system_instruction:
              'You are a precise structured Voice-to-Form extractor for OPEN TRACE. Return valid JSON matching the schema. Never hallucinate fields.',
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: Type.OBJECT,
              properties: {
                detectedLanguage: { type: Type.STRING },
                fieldValue: { type: Type.STRING },
                project: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    description: { type: Type.STRING },
                    totalFundingMajor: { type: Type.STRING },
                    accountingCurrency: { type: Type.STRING },
                    fundingOrganisation: { type: Type.STRING },
                    plannedOrganisationCount: { type: Type.INTEGER },
                  },
                },
                organisations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      plannedDeveloperCount: { type: Type.INTEGER },
                      description: { type: Type.STRING },
                    },
                  },
                },
                developer: {
                  type: Type.OBJECT,
                  properties: {
                    fullName: { type: Type.STRING },
                    organisationName: { type: Type.STRING },
                    role: { type: Type.STRING },
                    workDescription: { type: Type.STRING },
                    contributionLevel: { type: Type.STRING },
                    workHours: { type: Type.NUMBER },
                    workQuantity: { type: Type.NUMBER },
                    quality: { type: Type.NUMBER },
                    technicalImpact: { type: Type.NUMBER },
                    walletAddress: { type: Type.STRING },
                    reviewerNotes: { type: Type.STRING },
                  },
                },
                developers: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      fullName: { type: Type.STRING },
                      organisationName: { type: Type.STRING },
                      role: { type: Type.STRING },
                      workDescription: { type: Type.STRING },
                      contributionLevel: { type: Type.STRING },
                      workHours: { type: Type.NUMBER },
                      workQuantity: { type: Type.NUMBER },
                      quality: { type: Type.NUMBER },
                      technicalImpact: { type: Type.NUMBER },
                      walletAddress: { type: Type.STRING },
                      reviewerNotes: { type: Type.STRING },
                    },
                  },
                },
                clarificationQuestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                warnings: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
          }),
        { maxRetries: 2 }
      );

      const rawOutput = extractInteractionText(interaction);
      const jsonMatch =
        rawOutput.match(/```json\s*([\s\S]*?)\s*```/i) || rawOutput.match(/(\{[\s\S]*\})/);
      const jsonPayload = jsonMatch ? jsonMatch[1] : rawOutput || '{}';
      const parsed = JSON.parse(jsonPayload) as Partial<VoiceExtractResponse>;
      const warnings: string[] = Array.isArray(parsed.warnings) ? [...parsed.warnings] : [];
      const clarificationQuestions: string[] = Array.isArray(parsed.clarificationQuestions)
        ? [...parsed.clarificationQuestions]
        : [];

      // Deterministic backup normalization for INR Lakhs/Crores if spoken explicitly
      if (parsed.project && !parsed.project.totalFundingMajor) {
        const deterministicInr = parseSpokenInrAmount(transcript);
        if (deterministicInr) parsed.project.totalFundingMajor = deterministicInr;
      }

      // Wallet character verification flag
      let needsWalletConfirmation = false;
      const devWallet = parsed.developer?.walletAddress;
      if (devWallet) {
        const check = normalizeSpokenWalletCandidate(devWallet);
        parsed.developer!.walletAddress = check.cleaned;
        needsWalletConfirmation = true;
        if (!check.isValidAddress) {
          warnings.push('Spoken wallet address is not a full 42-character 0x EVM address — verify characters manually.');
        }
      }

      const result: VoiceExtractResponse = {
        originalTranscript: transcript,
        detectedLanguage: parsed.detectedLanguage || language,
        formScope,
        fieldValue: parsed.fieldValue ?? null,
        project: parsed.project ?? null,
        organisations: Array.isArray(parsed.organisations) ? parsed.organisations.filter((o) => o?.name?.trim()) : [],
        developer: parsed.developer ?? null,
        developers: Array.isArray(parsed.developers) ? parsed.developers.filter((d) => d?.fullName?.trim()) : [],
        clarificationQuestions,
        needsWalletConfirmation,
        warnings,
      };

      res.json(result);
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.httpStatus).json({
        error: classified.message,
        category: classified.category,
        errorCode: classified.errorCode,
        model: classified.model,
        retryDelayMs: classified.retryDelayMs,
        quotaDetails: classified.quotaDetails,
      });
    }
  });

  /* --------------------------------------------------------------------------
   * 2. ElevenLabs Realistic Voice Assistant Routes
   * -------------------------------------------------------------------------- */
  app.get('/api/voice/config', async (_req, res) => {
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    const defaultVoiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || 'EXAVITQu4vr4xnSDxMaL';

    if (!apiKey) {
      res.json({
        configured: false,
        defaultVoiceId: '',
        voices: [],
        missingSecrets: ['ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID'],
      });
      return;
    }

    let voices: VoiceOption[] = [];
    try {
      const r = await fetchJsonWithTimeout(
        `${ELEVENLABS_BASE}/voices`,
        { headers: { 'xi-api-key': apiKey } },
        5000
      );
      if (r.ok) {
        const data = (await r.json()) as { voices?: Array<{ voice_id: string; name: string; category?: string }> };
        voices = (data.voices || []).slice(0, 20).map((v) => ({
          voiceId: v.voice_id,
          name: v.name,
          category: v.category,
        }));
      }
    } catch {
      voices = [];
    }

    if (voices.length === 0) {
      voices = [{ voiceId: defaultVoiceId, name: 'Default Configured Voice' }];
    }

    res.json({
      configured: true,
      defaultVoiceId: voices.some((v) => v.voiceId === defaultVoiceId) ? defaultVoiceId : voices[0].voiceId,
      voices,
      missingSecrets: [],
    });
  });

  app.post('/api/voice/speak', async (req, res) => {
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'ElevenLabs voice requires ELEVENLABS_API_KEY (and optional ELEVENLABS_VOICE_ID) configured in Settings > Secrets.',
      });
      return;
    }

    const rawText = String(req.body?.text || '')
      .replace(/[#*`]/g, '')
      .trim()
      .slice(0, 2400);

    if (!rawText) {
      res.status(400).json({ error: 'Text is required for voice synthesis.' });
      return;
    }

    const requestedVoice = String(req.body?.voiceId || process.env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL').trim();
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(requestedVoice)) {
      res.status(400).json({ error: 'Invalid voice ID format.' });
      return;
    }

    try {
      const ttsRes = await fetchJsonWithTimeout(
        `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(requestedVoice)}`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: rawText,
            model_id: 'eleven_multilingual_v2',
            voice_settings: { stability: 0.5, similarity_boost: 0.75 },
          }),
        },
        15000
      );

      if (!ttsRes.ok) {
        const errBody = await ttsRes.text();
        res.status(ttsRes.status >= 400 && ttsRes.status < 500 ? ttsRes.status : 502).json({
          error: `ElevenLabs synthesis failed (${ttsRes.status}): ${errBody.slice(0, 180)}`,
        });
        return;
      }

      const audioBuffer = Buffer.from(await ttsRes.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(audioBuffer);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Network error calling ElevenLabs.',
      });
    }
  });

  /* --------------------------------------------------------------------------
   * 3. Feature 1 — Money Trail Replay Routes
   * -------------------------------------------------------------------------- */
  app.post('/api/money-trail/investigations', async (req, res) => {
    const state = loadState();
    const body = req.body || {};
    const projectName = String(body.projectName || state.project?.name || '').trim();
    const fundingSourceName = String(body.fundingSourceName || state.project?.fundingOrganisation || '').trim();
    const sourceWalletAddress = String(body.sourceWalletAddress || '').trim();
    const treasuryWalletAddress = String(body.treasuryWalletAddress || '').trim();
    const accountingCurrency = String(body.accountingCurrency || state.project?.accountingCurrency || 'INR').toUpperCase();
    const fundingDate = String(body.fundingDate || new Date().toISOString().slice(0, 10)).trim();
    const relatedTxHash = String(body.relatedTxHash || '').trim();

    if (!projectName || !fundingSourceName) {
      res.status(400).json({ error: 'Project name and funding source name are required.' });
      return;
    }
    if (sourceWalletAddress && !isAddress(sourceWalletAddress)) {
      res.status(400).json({ error: 'Source wallet address is not a valid 0x address.' });
      return;
    }
    if (treasuryWalletAddress && !isAddress(treasuryWalletAddress)) {
      res.status(400).json({ error: 'Treasury wallet address is not a valid 0x address.' });
      return;
    }
    if (relatedTxHash && !/^0x[a-fA-F0-9]{64}$/.test(relatedTxHash)) {
      res.status(400).json({ error: 'Related transaction hash must be a valid 66-character 0x hash.' });
      return;
    }

    let offchainFundingMinor = '0';
    try {
      offchainFundingMinor = BigInt(String(body.offchainFundingMinor || state.project?.totalFundingMinor || '0')).toString();
    } catch {
      res.status(400).json({ error: 'Invalid numeric funding amount.' });
      return;
    }

    const organisationWalletsInput = Array.isArray(body.organisationWallets) ? body.organisationWallets : [];
    const organisationWallets: FundingInvestigationRecord['organisationWallets'] = [];
    for (const ow of organisationWalletsInput) {
      const addr = String(ow.walletAddress || '').trim();
      if (addr && !isAddress(addr)) {
        res.status(400).json({ error: `Invalid wallet address for ${ow.organisationName || 'organisation'}.` });
        return;
      }
      organisationWallets.push({
        organisationId: String(ow.organisationId || crypto.randomUUID()),
        organisationName: String(ow.organisationName || 'Organisation').trim(),
        walletAddress: addr,
      });
    }

    // Check Sepolia RPC for live wallet balance + relatedTxHash if supplied
    let verifiedTreasuryEthBalanceWei: string | null = null;
    let verifiedSourceEthBalanceWei: string | null = null;
    let treasuryCheckedAt: string | null = null;

    if (treasuryWalletAddress) {
      try {
        const balHex = (await sepoliaRpcCall('eth_getBalance', [treasuryWalletAddress, 'latest'])) as string | null;
        if (balHex) {
          verifiedTreasuryEthBalanceWei = BigInt(balHex).toString();
          treasuryCheckedAt = new Date().toISOString();
        }
      } catch {
        verifiedTreasuryEthBalanceWei = null;
      }
    }
    if (sourceWalletAddress) {
      try {
        const balHex = (await sepoliaRpcCall('eth_getBalance', [sourceWalletAddress, 'latest'])) as string | null;
        if (balHex) verifiedSourceEthBalanceWei = BigInt(balHex).toString();
      } catch {
        verifiedSourceEthBalanceWei = null;
      }
    }

    const now = new Date().toISOString();
    const edges: MoneyTrailEdgeRecord[] = [];

    // Seed initial Foundation -> Source -> Treasury link based on user's manual grant entry (SOURCE VERIFIED)
    if (BigInt(offchainFundingMinor) > 0n) {
      edges.push({
        id: crypto.randomUUID(),
        stage: 'FOUNDATION_TO_SOURCE',
        fromNodeId: 'node-foundation',
        toNodeId: 'node-source',
        senderLabel: fundingSourceName,
        senderAddress: '',
        receiverLabel: sourceWalletAddress ? 'Source Wallet' : 'Grant Source Ledger',
        receiverAddress: sourceWalletAddress,
        amountMinor: offchainFundingMinor,
        currency: accountingCurrency,
        txDate: fundingDate,
        txHash: '',
        provenance: 'SOURCE VERIFIED',
        evidenceNote: 'Organiser-declared foundation funding grant allocation.',
        evidenceSource: 'Manual Grant Declaration',
        retrievedAt: now,
      });
    }

    if (relatedTxHash) {
      let provenance: ProvenanceCategory = 'UNVERIFIED';
      let onchainStatus: MoneyTrailEdgeRecord['onchainStatus'] = 'NOT_FOUND';
      let blockNumber: number | null = null;
      let senderAddr = sourceWalletAddress;
      let receiverAddr = treasuryWalletAddress;
      let note = 'Transaction hash provided manually; not confirmed on Sepolia RPC.';

      try {
        const [txObj, receipt] = await Promise.all([
          sepoliaRpcCall('eth_getTransactionByHash', [relatedTxHash]) as Promise<{
            from?: string;
            to?: string;
          } | null>,
          sepoliaRpcCall('eth_getTransactionReceipt', [relatedTxHash]) as Promise<{
            status?: string;
            blockNumber?: string;
          } | null>,
        ]);
        if (txObj && receipt && receipt.status === '0x1') {
          provenance = 'ON-CHAIN VERIFIED';
          onchainStatus = 'CONFIRMED';
          blockNumber = receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : null;
          senderAddr = txObj.from || senderAddr;
          receiverAddr = txObj.to || receiverAddr;
          note = `Confirmed on Ethereum Sepolia block #${blockNumber ?? 'latest'}.`;
        } else if (receipt && receipt.status === '0x0') {
          onchainStatus = 'FAILED';
          note = 'Transaction reverted on Ethereum Sepolia.';
        }
      } catch {
        onchainStatus = 'NOT_CHECKED';
      }

      edges.push({
        id: crypto.randomUUID(),
        stage: 'SOURCE_TO_TREASURY',
        fromNodeId: 'node-source',
        toNodeId: 'node-treasury',
        senderLabel: sourceWalletAddress ? 'Source Wallet' : fundingSourceName,
        senderAddress: senderAddr,
        receiverLabel: `${projectName} Treasury`,
        receiverAddress: receiverAddr,
        amountMinor: offchainFundingMinor,
        currency: accountingCurrency,
        txDate: fundingDate,
        txHash: relatedTxHash,
        provenance,
        evidenceNote: note,
        onchainStatus,
        blockNumber,
        evidenceSource: provenance === 'ON-CHAIN VERIFIED' ? 'Ethereum Sepolia RPC' : 'Manual Tx Input',
        retrievedAt: now,
      });
    } else if (BigInt(offchainFundingMinor) > 0n) {
      edges.push({
        id: crypto.randomUUID(),
        stage: 'SOURCE_TO_TREASURY',
        fromNodeId: 'node-source',
        toNodeId: 'node-treasury',
        senderLabel: sourceWalletAddress ? 'Source Wallet' : fundingSourceName,
        senderAddress: sourceWalletAddress,
        receiverLabel: `${projectName} Treasury`,
        receiverAddress: treasuryWalletAddress,
        amountMinor: offchainFundingMinor,
        currency: accountingCurrency,
        txDate: fundingDate,
        txHash: '',
        provenance: sourceWalletAddress && treasuryWalletAddress ? 'INFERRED' : 'SOURCE VERIFIED',
        evidenceNote:
          sourceWalletAddress && treasuryWalletAddress
            ? 'Wallet addresses entered without tx hash; relationship inferred pending on-chain hash.'
            : 'Declared project grant balance entered manually.',
        evidenceSource: 'Manual Investigation Record',
        retrievedAt: now,
      });
    }

    // Automatically attach CONFIRMED blockchain transactions from existing OPEN TRACE settlement records if project matches
    if (state.project && state.project.name.toLowerCase() === projectName.toLowerCase() && state.distributions.length > 0) {
      const dist = state.distributions[0];
      for (const devLine of dist.developerAllocations) {
        if (devLine.paymentStatus === 'PAID' && devLine.txHash) {
          const matchingOrg = organisationWallets.find((o) => o.organisationId === devLine.organisationId);
          edges.push({
            id: crypto.randomUUID(),
            stage: 'ORG_TO_DEVELOPER',
            fromNodeId: `node-org-${devLine.organisationId}`,
            toNodeId: `node-dev-${devLine.developerId}`,
            senderLabel: devLine.organisationName,
            senderAddress: matchingOrg?.walletAddress || dist.contractAddress,
            receiverLabel: devLine.fullName,
            receiverAddress: devLine.walletAddress,
            amountMinor: devLine.allocationAccountingMinor,
            currency: accountingCurrency,
            tokenSymbol: dist.manifest.tokenSymbol,
            txDate: devLine.paidAt || dist.createdAt,
            txHash: devLine.txHash,
            provenance: 'ON-CHAIN VERIFIED',
            evidenceNote: `Verified Sepolia settlement via ${dist.manifest.tokenSymbol} smart contract.`,
            onchainStatus: 'CONFIRMED',
            evidenceSource: 'OPEN TRACE On-Chain Settlement Ledger',
            retrievedAt: now,
          });
        }
      }
    }

    const inv: FundingInvestigationRecord = {
      id: body.id ? String(body.id) : crypto.randomUUID(),
      projectId: state.project?.id || null,
      projectName,
      fundingSourceName,
      sourceWalletAddress,
      treasuryWalletAddress,
      accountingCurrency: accountingCurrency as FundingInvestigationRecord['accountingCurrency'],
      offchainFundingMinor,
      fundingDate,
      organisationWallets,
      nodes: buildMoneyTrailNodes({
        projectName,
        fundingSourceName,
        sourceWalletAddress,
        treasuryWalletAddress,
        organisationWallets,
        edges,
        verifiedTreasuryEthBalanceWei,
        verifiedSourceEthBalanceWei,
      }),
      edges,
      reconciliation: computeMoneyTrailReconciliation(
        offchainFundingMinor,
        edges,
        verifiedTreasuryEthBalanceWei,
        treasuryCheckedAt
      ),
      createdAt: now,
      updatedAt: now,
    };

    const existingIdx = state.moneyTrailInvestigations.findIndex((x) => x.id === inv.id);
    if (existingIdx >= 0) {
      state.moneyTrailInvestigations[existingIdx] = inv;
    } else {
      state.moneyTrailInvestigations.unshift(inv);
    }
    saveState(state);
    res.json({ investigation: inv, ...buildStateResponse(state) });
  });

  app.post('/api/money-trail/investigations/:id/edges', async (req, res) => {
    const state = loadState();
    const inv = state.moneyTrailInvestigations.find((x) => x.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Funding investigation not found.' });
      return;
    }

    const body = req.body || {};
    const stage = String(body.stage || 'TREASURY_TO_ORG') as TrailStage;
    const senderLabel = String(body.senderLabel || '').trim();
    const senderAddress = String(body.senderAddress || '').trim();
    const receiverLabel = String(body.receiverLabel || '').trim();
    const receiverAddress = String(body.receiverAddress || '').trim();
    const txHash = String(body.txHash || '').trim();
    const txDate = String(body.txDate || new Date().toISOString().slice(0, 10)).trim();
    const requestedProvenance = String(body.provenance || 'SOURCE VERIFIED') as ProvenanceCategory;

    if (!senderLabel || !receiverLabel) {
      res.status(400).json({ error: 'Sender and receiver labels are required.' });
      return;
    }
    if (senderAddress && !isAddress(senderAddress)) {
      res.status(400).json({ error: 'Invalid sender 0x wallet address.' });
      return;
    }
    if (receiverAddress && !isAddress(receiverAddress)) {
      res.status(400).json({ error: 'Invalid receiver 0x wallet address.' });
      return;
    }
    if (txHash && !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
      res.status(400).json({ error: 'Invalid transaction hash.' });
      return;
    }

    let amountMinor = '0';
    try {
      amountMinor = BigInt(String(body.amountMinor || '0')).toString();
    } catch {
      res.status(400).json({ error: 'Invalid numeric amount.' });
      return;
    }

    // Strict verification: never allow ON-CHAIN VERIFIED unless Sepolia RPC confirms tx receipt!
    let finalProvenance: ProvenanceCategory =
      requestedProvenance === 'ON-CHAIN VERIFIED' ? 'UNVERIFIED' : requestedProvenance;
    let onchainStatus: MoneyTrailEdgeRecord['onchainStatus'] = 'NOT_CHECKED';
    let blockNumber: number | null = null;
    let evidenceNote = String(body.evidenceNote || '').trim();
    let evidenceSource = 'Manual Transfer Entry';

    if (txHash) {
      try {
        const receipt = (await sepoliaRpcCall('eth_getTransactionReceipt', [txHash])) as {
          status?: string;
          blockNumber?: string;
        } | null;
        if (receipt && receipt.status === '0x1') {
          finalProvenance = 'ON-CHAIN VERIFIED';
          onchainStatus = 'CONFIRMED';
          blockNumber = receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : null;
          evidenceSource = 'Ethereum Sepolia RPC';
          if (!evidenceNote) {
            evidenceNote = `Confirmed Sepolia transaction in block #${blockNumber ?? 'latest'}.`;
          }
        } else if (receipt && receipt.status === '0x0') {
          finalProvenance = 'UNVERIFIED';
          onchainStatus = 'FAILED';
          evidenceNote = 'Transaction reverted on Sepolia RPC.';
        } else {
          finalProvenance = 'UNVERIFIED';
          onchainStatus = 'NOT_FOUND';
          if (!evidenceNote) evidenceNote = 'Transaction hash not found on Sepolia RPC.';
        }
      } catch {
        finalProvenance = 'UNVERIFIED';
        onchainStatus = 'NOT_CHECKED';
      }
    }

    const edge: MoneyTrailEdgeRecord = {
      id: crypto.randomUUID(),
      stage,
      fromNodeId:
        stage === 'TREASURY_TO_ORG'
          ? 'node-treasury'
          : `node-from-${senderLabel.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      toNodeId: `node-to-${receiverLabel.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      senderLabel,
      senderAddress,
      receiverLabel,
      receiverAddress,
      amountMinor,
      currency: String(body.currency || inv.accountingCurrency),
      txDate,
      txHash,
      provenance: finalProvenance,
      evidenceNote: evidenceNote || `${finalProvenance} transfer entry.`,
      onchainStatus,
      blockNumber,
      evidenceSource,
      retrievedAt: new Date().toISOString(),
    };

    inv.edges.push(edge);
    inv.nodes = buildMoneyTrailNodes({
      projectName: inv.projectName,
      fundingSourceName: inv.fundingSourceName,
      sourceWalletAddress: inv.sourceWalletAddress,
      treasuryWalletAddress: inv.treasuryWalletAddress,
      organisationWallets: inv.organisationWallets,
      edges: inv.edges,
      verifiedTreasuryEthBalanceWei: inv.reconciliation.verifiedTreasuryEthBalanceWei,
    });
    inv.reconciliation = computeMoneyTrailReconciliation(
      inv.offchainFundingMinor,
      inv.edges,
      inv.reconciliation.verifiedTreasuryEthBalanceWei,
      inv.reconciliation.treasuryBalanceCheckedAt
    );
    inv.updatedAt = new Date().toISOString();

    saveState(state);
    res.json({ investigation: inv, ...buildStateResponse(state) });
  });

  app.delete('/api/money-trail/investigations/:id', (req, res) => {
    const state = loadState();
    state.moneyTrailInvestigations = state.moneyTrailInvestigations.filter((x) => x.id !== req.params.id);
    saveState(state);
    res.json(buildStateResponse(state));
  });

  /* --------------------------------------------------------------------------
   * 4. Feature 2 — Dependency Rescue Radar Routes
   * -------------------------------------------------------------------------- */
  app.post('/api/dependency-radar/investigations', async (req, res) => {
    const state = loadState();
    const body = req.body || {};
    const projectName = String(body.projectName || state.project?.name || '').trim();
    const repositoryUrl = String(body.repositoryUrl || '').trim();
    const ecosystem = String(body.ecosystem || 'npm') as PackageEcosystem;
    let manifestContent = String(body.manifestContent || '').trim();
    let manifestName = String(body.manifestName || 'manual-manifest').trim();
    const weights: CriticalityWeights = {
      ...DEFAULT_CRITICALITY_WEIGHTS,
      ...(body.weights || {}),
    };

    if (!projectName) {
      res.status(400).json({ error: 'Project name is required.' });
      return;
    }

    const parseNotes: string[] = [];

    // Optional strict-allowlisted GitHub repo manifest fetch if manifestContent empty and URL is github.com
    if (!manifestContent && repositoryUrl) {
      try {
        const parsed = new URL(repositoryUrl);
        if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') {
          const parts = parsed.pathname.split('/').filter(Boolean);
          if (parts.length >= 2) {
            const owner = parts[0];
            const repo = parts[1].replace(/\.git$/, '');
            const candidateFiles: Record<PackageEcosystem, string> = {
              npm: 'package.json',
              PyPI: 'requirements.txt',
              Cargo: 'Cargo.toml',
              Go: 'go.mod',
              Maven: 'pom.xml',
            };
            const targetFile = candidateFiles[ecosystem] || 'package.json';
            const ghRes = await fetchJsonWithTimeout(
              `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${targetFile}`,
              { headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'OPEN-TRACE-Radar' } },
              5000
            );
            if (ghRes.ok) {
              manifestContent = await ghRes.text();
              manifestName = `${owner}/${repo}:${targetFile}`;
              parseNotes.push(`Fetched ${targetFile} from GitHub API.`);
            } else {
              parseNotes.push(`GitHub lookup returned HTTP ${ghRes.status}; upload or paste manifest manually.`);
            }
          }
        }
      } catch {
        parseNotes.push('Unable to query GitHub repository; paste or upload dependency manifest manually.');
      }
    }

    if (!manifestContent) {
      res.status(400).json({
        error: 'Provide a dependency manifest (package.json, requirements.txt, Cargo.toml, go.mod, or package list).',
      });
      return;
    }

    const parsed = parseDependencyManifest(manifestContent, ecosystem, projectName);
    parseNotes.push(...parsed.notes);

    if (parsed.entries.length === 0) {
      res.status(400).json({ error: 'No dependency packages could be parsed from the provided manifest.' });
      return;
    }

    const now = new Date().toISOString();
    const systemName = mapEcosystemToDepsDev(ecosystem);

    // Enrich top 20 entries via OSV batch + deps.dev API (bounded, real evidence only, fail-graceful)
    const enrichmentTargets = parsed.entries.slice(0, 20);
    const osvQueries = enrichmentTargets.map((e) => ({
      package: { name: e.packageName, ecosystem: ecosystem === 'PyPI' ? 'PyPI' : ecosystem === 'Cargo' ? 'crates.io' : ecosystem === 'Go' ? 'Go' : 'npm' },
      version: /^[0-9]+\.[0-9]+\.[0-9]+/.test(e.version) ? e.version : undefined,
    }));

    let osvResults: Array<{ vulns?: Array<{ id: string; summary?: string }> }> = [];
    try {
      const osvRes = await fetchJsonWithTimeout(
        OSV_API_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ queries: osvQueries }),
        },
        5500
      );
      if (osvRes.ok) {
        const osvJson = (await osvRes.json()) as { results?: typeof osvResults };
        osvResults = osvJson.results || [];
      }
    } catch {
      parseNotes.push('OSV security advisory lookup unavailable — missing security fields marked INSUFFICIENT DATA.');
    }

    const depsDevInfoMap = new Map<
      string,
      { latestVersion: string | null; publishedAt: string | null; dependents: number | null; repo: string | null }
    >();

    await Promise.all(
      enrichmentTargets.slice(0, 12).map(async (entry) => {
        try {
          const pkgUrl = `${DEPS_DEV_BASE}/systems/${systemName}/packages/${encodeURIComponent(entry.packageName)}`;
          const r = await fetchJsonWithTimeout(pkgUrl, {}, 4000);
          if (!r.ok) return;
          const pkgData = (await r.json()) as {
            versions?: Array<{ versionKey?: { version?: string }; isDefault?: boolean; publishedAt?: string }>;
          };
          const defVer = pkgData.versions?.find((v) => v.isDefault) || pkgData.versions?.[pkgData.versions.length - 1];
          const verStr = defVer?.versionKey?.version || null;
          let dependents: number | null = null;
          let repo: string | null = null;
          if (verStr) {
            const depVerRes = await fetchJsonWithTimeout(
              `${DEPS_DEV_BASE}/systems/${systemName}/packages/${encodeURIComponent(entry.packageName)}/versions/${encodeURIComponent(verStr)}`,
              {},
              3500
            );
            if (depVerRes.ok) {
              const verJson = (await depVerRes.json()) as {
                links?: Array<{ label?: string; url?: string }>;
              };
              const srcLink = verJson.links?.find((l) => l.label === 'SOURCE_REPO' || l.label === 'HOMEPAGE');
              repo = srcLink?.url || null;
            }
          }
          depsDevInfoMap.set(entry.packageName, {
            latestVersion: verStr,
            publishedAt: defVer?.publishedAt || null,
            dependents,
            repo,
          });
        } catch {
          // Graceful degradation
        }
      })
    );

    const nodes: DependencyNodeRecord[] = parsed.entries.map((entry, idx) => {
      const osvVulns = idx < osvResults.length ? osvResults[idx]?.vulns || [] : [];
      const dd = depsDevInfoMap.get(entry.packageName);
      const hasExternal = Boolean(dd || idx < osvResults.length);

      return evaluateDependencyNode(
        {
          id: crypto.randomUUID(),
          packageName: entry.packageName,
          ecosystem: entry.ecosystem,
          version: entry.version,
          isDirect: entry.isDirect,
          parentPackage: entry.parentPackage,
          downstreamDependents: dd?.dependents ?? null,
          latestVersion: dd?.latestVersion ?? null,
          lastReleaseAt: dd?.publishedAt ?? null,
          openIssuesCount: null,
          maintainerCount: null,
          repositoryUrl: dd?.repo ?? null,
          advisories: osvVulns.slice(0, 5).map((v) => ({
            id: v.id,
            summary: v.summary || 'Recorded OSV advisory',
          })),
          fundingTargetMinor: '0',
          knownConfirmedFundingMinor: '0',
          estimatedFundingMinor: '0',
          evidenceSource: hasExternal ? 'Manifest + deps.dev / OSV' : 'Uploaded Manifest Only',
          retrievedAt: hasExternal ? now : null,
          alternatives: [],
        },
        weights
      );
    });

    const inv: DependencyInvestigationRecord = {
      id: crypto.randomUUID(),
      projectId: state.project?.id || null,
      projectName,
      repositoryUrl,
      ecosystem,
      manifestName,
      weights,
      nodes,
      edges: parsed.edges as DependencyEdgeRecord[],
      parseNotes,
      createdAt: now,
      updatedAt: now,
    };

    state.dependencyInvestigations.unshift(inv);
    saveState(state);
    res.json({ investigation: inv, ...buildStateResponse(state) });
  });

  app.post('/api/dependency-radar/investigations/:id/update', (req, res) => {
    const state = loadState();
    const inv = state.dependencyInvestigations.find((x) => x.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Dependency investigation not found.' });
      return;
    }

    const body = req.body || {};
    if (body.weights) {
      inv.weights = { ...inv.weights, ...body.weights };
    }
    if (body.nodeId) {
      const node = inv.nodes.find((n) => n.id === body.nodeId);
      if (node) {
        if (body.fundingTargetMinor !== undefined) {
          node.fundingTargetMinor = BigInt(String(body.fundingTargetMinor || '0')).toString();
        }
        if (body.knownConfirmedFundingMinor !== undefined) {
          node.knownConfirmedFundingMinor = BigInt(String(body.knownConfirmedFundingMinor || '0')).toString();
        }
        if (body.estimatedFundingMinor !== undefined) {
          node.estimatedFundingMinor = BigInt(String(body.estimatedFundingMinor || '0')).toString();
        }
        if (body.downstreamDependents !== undefined && body.downstreamDependents !== null && body.downstreamDependents !== '') {
          node.downstreamDependents = Math.max(0, Number(body.downstreamDependents));
        }
        if (body.maintainerCount !== undefined && body.maintainerCount !== null && body.maintainerCount !== '') {
          node.maintainerCount = Math.max(0, Number(body.maintainerCount));
        }
      }
    }

    inv.nodes = inv.nodes.map((node) => evaluateDependencyNode(node, inv.weights));
    inv.updatedAt = new Date().toISOString();
    saveState(state);
    res.json({ investigation: inv, ...buildStateResponse(state) });
  });

  app.delete('/api/dependency-radar/investigations/:id', (req, res) => {
    const state = loadState();
    state.dependencyInvestigations = state.dependencyInvestigations.filter((x) => x.id !== req.params.id);
    saveState(state);
    res.json(buildStateResponse(state));
  });

  /* --------------------------------------------------------------------------
   * 5. Feature 3 — What If? Ecosystem Failure Simulator Routes
   * -------------------------------------------------------------------------- */
  app.post('/api/what-if/scenarios', (req, res) => {
    try {
      const state = loadState();
      if (!state.project) {
        res.status(404).json({ error: 'Create a project first to save What If scenarios.' });
        return;
      }

      const body = req.body || {};
      const scenarioName = String(body.scenarioName || '').trim();
      const assumptions = body.assumptions as WhatIfAssumptions | undefined;
      if (!scenarioName || !assumptions) {
        res.status(400).json({ error: 'Scenario name and assumptions are required.' });
        return;
      }

      const latestDepInv = state.dependencyInvestigations[0] || null;
      const { baseline, simulated } = runWhatIfSimulation(
        state.project,
        state.organisations,
        state.developers,
        latestDepInv,
        assumptions
      );

      const record: WhatIfScenarioRecord = {
        id: crypto.randomUUID(),
        projectId: state.project.id,
        scenarioName,
        assumptions,
        baselineMetrics: baseline,
        simulatedMetrics: simulated,
        aiExplanation: body.aiExplanation ? String(body.aiExplanation) : null,
        createdAt: new Date().toISOString(),
      };

      state.whatIfScenarios.unshift(record);
      saveState(state);
      res.json({ scenario: record, ...buildStateResponse(state) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save What If scenario.' });
    }
  });

  app.delete('/api/what-if/scenarios/:id', (req, res) => {
    try {
      const state = loadState();
      const id = req.params.id;
      if (!state.whatIfScenarios.some((x) => x.id === id)) {
        res.status(404).json({ error: 'Saved What If scenario not found.' });
        return;
      }
      state.whatIfScenarios = state.whatIfScenarios.filter((x) => x.id !== id);
      saveState(state);
      res.json(buildStateResponse(state));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to delete What If scenario.' });
    }
  });
}
