import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { isAddress } from 'ethers';
import {
  buildCanonicalManifest,
  calculateDeveloperScore,
  calculateDistribution,
  DEFAULT_SCORING_WEIGHTS,
  normalizeContributionLevel,
} from './src/lib/distributionEngine.ts';
import { isOpenTraceGeminiConfigured, registerIntelligenceRoutes } from './server/intelligenceRoutes.ts';
import type {
  AutoDistributionRecord,
  BlockchainTransactionRecord,
  DeveloperRecord,
  DistributionVersionRecord,
  OpenTraceState,
  OrganisationRecord,
  ProjectRecord,
} from './src/types.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.resolve(DATA_DIR, 'opentrace-db.json');
const SEPOLIA_RPC_URL = 'https://ethereum-sepolia-rpc.publicnode.com';

function createEmptyState(): OpenTraceState {
  return {
    project: null,
    organisations: [],
    developers: [],
    distributions: [],
    autoDistributions: [],
    transactions: [],
    conversations: [],
    moneyTrailInvestigations: [],
    dependencyInvestigations: [],
    whatIfScenarios: [],
    settings: {
      distributionContractAddress: process.env.SEPOLIA_DISTRIBUTION_CONTRACT || '',
      defaultTokenAddress: process.env.SEPOLIA_TEST_TOKEN_CONTRACT || '',
    },
  };
}

function loadState(): OpenTraceState {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return createEmptyState();
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<OpenTraceState>;
    const empty = createEmptyState();
    return {
      ...empty,
      ...parsed,
      organisations: Array.isArray(parsed.organisations) ? parsed.organisations : [],
      developers: Array.isArray(parsed.developers) ? parsed.developers : [],
      distributions: Array.isArray(parsed.distributions) ? parsed.distributions : [],
      autoDistributions: Array.isArray(parsed.autoDistributions) ? parsed.autoDistributions : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      moneyTrailInvestigations: Array.isArray(parsed.moneyTrailInvestigations) ? parsed.moneyTrailInvestigations : [],
      dependencyInvestigations: Array.isArray(parsed.dependencyInvestigations) ? parsed.dependencyInvestigations : [],
      whatIfScenarios: Array.isArray(parsed.whatIfScenarios) ? parsed.whatIfScenarios : [],
      settings: {
        ...empty.settings,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return createEmptyState();
  }
}

function saveState(state: OpenTraceState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const safePath = path.resolve(DB_FILE);
  if (!safePath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  fs.writeFileSync(safePath, JSON.stringify(state, null, 2), 'utf8');
}

function buildStateResponse(state: OpenTraceState) {
  const calculation = state.project
    ? calculateDistribution(state.project, state.organisations, state.developers)
    : null;
  return {
    state,
    calculation: calculation
      ? {
          ...calculation,
          distributableAccountingMinor: calculation.distributableAccountingMinor.toString(),
          distributableTokenMinor: calculation.distributableTokenMinor.toString(),
        }
      : null,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    geminiConfigured: isOpenTraceGeminiConfigured(),
    geminiKeySource: 'OPEN_TRACE_GEMINI_API_KEY',
    elevenLabsConfigured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    network: 'sepolia',
    chainId: 11155111,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/state', (_req, res) => {
  const state = loadState();
  res.json(buildStateResponse(state));
});

registerIntelligenceRoutes(app, { loadState, saveState, buildStateResponse });

// Create or update project cleanly (only name, description, totalFundingMinor, fundingOrganisation required)
app.post('/api/project', (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  const description = String(body.description || '').trim();
  const fundingOrganisation = String(body.fundingOrganisation || '').trim();
  const accountingCurrency = String(body.accountingCurrency || 'INR').toUpperCase();

  if (!name || !description || !fundingOrganisation) {
    res.status(400).json({ error: 'Project name, description, and funding source are required.' });
    return;
  }
  if (!['INR', 'USD', 'EUR'].includes(accountingCurrency)) {
    res.status(400).json({ error: 'Unsupported accounting currency.' });
    return;
  }

  let totalMinor: bigint;
  try {
    totalMinor = BigInt(String(body.totalFundingMinor || '0'));
  } catch {
    res.status(400).json({ error: 'Invalid numeric funding amount.' });
    return;
  }
  if (totalMinor <= 0n) {
    res.status(400).json({ error: 'Total funding amount must be greater than zero.' });
    return;
  }

  const state = loadState();
  const existing = state.project;
  const settlementMode = body.settlementMode === 'OFFCHAIN_ACCOUNTING' ? 'OFFCHAIN_ACCOUNTING' : 'ERC20_SEPOLIA';
  const settlementTokenSymbol = String(body.settlementTokenSymbol || existing?.settlementTokenSymbol || 'OTINR')
    .trim()
    .toUpperCase();
  const settlementTokenAddress = String(
    body.settlementTokenAddress ?? existing?.settlementTokenAddress ?? state.settings.defaultTokenAddress ?? ''
  ).trim();
  const settlementTokenDecimals = Number(body.settlementTokenDecimals ?? existing?.settlementTokenDecimals ?? 18);
  const exchangeRate = Number(body.exchangeRate ?? existing?.exchangeRate ?? 1);

  if (settlementTokenAddress && !isAddress(settlementTokenAddress)) {
    res.status(400).json({ error: 'Settlement token contract address is not a valid 0x address.' });
    return;
  }
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    res.status(400).json({ error: 'Exchange rate must be greater than zero.' });
    return;
  }

  const now = new Date().toISOString();
  const project: ProjectRecord = {
    id: existing?.id || crypto.randomUUID(),
    name,
    description,
    fundingOrganisation,
    accountingCurrency: accountingCurrency as ProjectRecord['accountingCurrency'],
    totalFundingMinor: totalMinor.toString(),
    settlementMode,
    settlementTokenSymbol,
    settlementTokenAddress,
    settlementTokenDecimals: Number.isInteger(settlementTokenDecimals) ? settlementTokenDecimals : 18,
    exchangeRate,
    plannedOrganisationCount: Math.max(0, Number(body.plannedOrganisationCount ?? existing?.plannedOrganisationCount ?? 0)),
    scoringWeights: existing?.scoringWeights || { ...DEFAULT_SCORING_WEIGHTS },
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  state.project = project;
  saveState(state);
  res.json(buildStateResponse(state));
});

app.post('/api/project/reset', (_req, res) => {
  const fresh = createEmptyState();
  saveState(fresh);
  res.json(buildStateResponse(fresh));
});

// Add or edit a single organisation
app.post('/api/organisations', (req, res) => {
  const state = loadState();
  if (!state.project) {
    res.status(404).json({ error: 'Create a project before adding organisations.' });
    return;
  }

  const body = req.body || {};
  const name = String(body.name || '').trim();
  const description = String(body.description || '').trim();
  const plannedDeveloperCount = Math.max(0, Math.floor(Number(body.plannedDeveloperCount ?? 0)));

  if (!name) {
    res.status(400).json({ error: 'Organisation name is required.' });
    return;
  }

  const dup = state.organisations.find(
    (o) => o.name.toLowerCase() === name.toLowerCase() && o.id !== body.id
  );
  if (dup) {
    res.status(400).json({ error: `Organisation "${name}" already exists.` });
    return;
  }

  const now = new Date().toISOString();
  const existing = state.organisations.find((o) => o.id === body.id);
  const org: OrganisationRecord = {
    id: existing?.id || crypto.randomUUID(),
    projectId: state.project.id,
    name,
    description,
    plannedDeveloperCount,
    createdAt: existing?.createdAt || now,
  };

  if (existing) {
    state.organisations = state.organisations.map((o) => (o.id === org.id ? org : o));
  } else {
    state.organisations.push(org);
  }
  state.project.plannedOrganisationCount = Math.max(state.project.plannedOrganisationCount, state.organisations.length);
  state.project.updatedAt = now;

  saveState(state);
  res.json(buildStateResponse(state));
});

// Batch save organisations (used when setting number of participating organisations)
app.post('/api/organisations/batch', (req, res) => {
  const state = loadState();
  if (!state.project) {
    res.status(404).json({ error: 'Create a project before adding organisations.' });
    return;
  }

  const { plannedOrganisationCount, organisations } = req.body || {};
  if (!Array.isArray(organisations) || organisations.length === 0) {
    res.status(400).json({ error: 'Add at least one participating organisation.' });
    return;
  }

  const normalizedOrgs: OrganisationRecord[] = [];
  const seenNames = new Set<string>();
  const now = new Date().toISOString();

  for (const rawOrg of organisations) {
    const name = String(rawOrg.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Every organisation must have a name.' });
      return;
    }
    if (seenNames.has(name.toLowerCase())) {
      res.status(400).json({ error: `Duplicate organisation name: ${name}` });
      return;
    }
    seenNames.add(name.toLowerCase());

    const devCount = Math.max(0, Math.floor(Number(rawOrg.plannedDeveloperCount ?? 0)));
    const existing = state.organisations.find((o) => o.id === rawOrg.id);
    normalizedOrgs.push({
      id: existing?.id || String(rawOrg.id || crypto.randomUUID()),
      projectId: state.project.id,
      name,
      description: String(rawOrg.description || '').trim(),
      plannedDeveloperCount: devCount,
      createdAt: existing?.createdAt || now,
    });
  }

  const validIds = new Set(normalizedOrgs.map((o) => o.id));
  state.organisations = normalizedOrgs;
  state.developers = state.developers.filter((d) => validIds.has(d.organisationId));
  state.project.plannedOrganisationCount = Math.max(normalizedOrgs.length, Number(plannedOrganisationCount ?? normalizedOrgs.length));
  state.project.updatedAt = now;

  saveState(state);
  res.json(buildStateResponse(state));
});

app.delete('/api/organisations/:id', (req, res) => {
  const state = loadState();
  const orgId = req.params.id;
  if (!state.organisations.some((o) => o.id === orgId)) {
    res.status(404).json({ error: 'Organisation not found.' });
    return;
  }
  state.organisations = state.organisations.filter((o) => o.id !== orgId);
  state.developers = state.developers.filter((d) => d.organisationId !== orgId);
  if (state.project) {
    state.project.plannedOrganisationCount = state.organisations.length;
    state.project.updatedAt = new Date().toISOString();
  }
  saveState(state);
  res.json(buildStateResponse(state));
});

// Add or edit developer with contribution scores directly
app.post('/api/developers', (req, res) => {
  const state = loadState();
  if (!state.project) {
    res.status(404).json({ error: 'Create a project first.' });
    return;
  }
  const body = req.body || {};
  const organisationId = String(body.organisationId || '');
  if (!state.organisations.some((o) => o.id === organisationId)) {
    res.status(400).json({ error: 'Select a valid participating organisation.' });
    return;
  }

  const fullName = String(body.fullName || '').trim();
  const workDescription = String(body.workDescription || '').trim();
  const walletAddress = String(body.walletAddress || '').trim();
  const workQuantity = Number(body.workQuantity ?? 0);
  const quality = Number(body.quality ?? 0);
  const technicalImpact = Number(body.technicalImpact ?? 0);

  if (!fullName || !workDescription) {
    res.status(400).json({ error: 'Developer name and work description are required.' });
    return;
  }
  if (walletAddress && !isAddress(walletAddress)) {
    res.status(400).json({ error: 'Wallet address must be a valid EVM 0x address.' });
    return;
  }

  let contributionScore: number;
  try {
    contributionScore = calculateDeveloperScore(
      { workQuantity, quality, technicalImpact },
      state.project.scoringWeights
    );
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Scores must be between 0 and 100.' });
    return;
  }

  const role = body.role !== undefined ? String(body.role || '').trim() : undefined;
  const reviewerNotes = body.reviewerNotes !== undefined ? String(body.reviewerNotes || '').trim() : undefined;
  const rawHours = body.workHours;
  const parsedHours =
    rawHours !== undefined && rawHours !== null && rawHours !== ''
      ? Math.max(0, Number(rawHours))
      : undefined;

  const now = new Date().toISOString();
  const existing = state.developers.find((d) => d.id === body.id);
  const dev: DeveloperRecord = {
    id: existing?.id || crypto.randomUUID(),
    projectId: state.project.id,
    organisationId,
    fullName,
    workDescription,
    contributionLevel: normalizeContributionLevel(body.contributionLevel),
    workQuantity,
    quality,
    technicalImpact,
    contributionScore,
    walletAddress,
    role: role !== undefined ? role : existing?.role,
    workHours: parsedHours !== undefined && Number.isFinite(parsedHours) ? parsedHours : existing?.workHours ?? null,
    reviewerNotes: reviewerNotes !== undefined ? reviewerNotes : existing?.reviewerNotes,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  if (existing) {
    state.developers = state.developers.map((d) => (d.id === dev.id ? dev : d));
  } else {
    state.developers.push(dev);
  }

  saveState(state);
  res.json(buildStateResponse(state));
});

app.delete('/api/developers/:id', (req, res) => {
  const state = loadState();
  const devId = req.params.id;
  if (!state.developers.some((d) => d.id === devId)) {
    res.status(404).json({ error: 'Developer not found.' });
    return;
  }
  state.developers = state.developers.filter((d) => d.id !== devId);
  saveState(state);
  res.json(buildStateResponse(state));
});

// Auto Distribute Funds (Completely independent of MetaMask/blockchain, preserves history)
app.post('/api/auto-distributions', (_req, res) => {
  const state = loadState();
  if (!state.project) {
    res.status(404).json({ error: 'Create a project first before running Auto Distribute Funds.' });
    return;
  }
  if (state.organisations.length === 0 || state.developers.length === 0) {
    res.status(400).json({ error: 'Add at least one participating organisation and developer with contribution scores.' });
    return;
  }

  const calc = calculateDistribution(state.project, state.organisations, state.developers);
  if (calc.totalScore <= 0) {
    res.status(400).json({ error: 'Total developer contribution score must be greater than zero.' });
    return;
  }

  const totalFundingMinor = BigInt(state.project.totalFundingMinor || '0');
  const totalAllocatedMinor = calc.developerAllocations.reduce(
    (sum, d) => sum + BigInt(d.allocationAccountingMinor),
    0n
  );
  const remainingBalanceMinor =
    totalFundingMinor > totalAllocatedMinor ? totalFundingMinor - totalAllocatedMinor : 0n;

  const record: AutoDistributionRecord = {
    distributionId: crypto.randomUUID(),
    projectId: state.project.id,
    projectName: state.project.name,
    accountingCurrency: state.project.accountingCurrency,
    totalFundingMinor: totalFundingMinor.toString(),
    totalAllocatedMinor: totalAllocatedMinor.toString(),
    remainingBalanceMinor: remainingBalanceMinor.toString(),
    totalContributionScore: calc.totalScore,
    allocationStatus: 'ALLOCATED (NOT YET PAID ON-CHAIN)',
    organisationAllocations: calc.organisationAllocations,
    developerAllocations: calc.developerAllocations.map((d) => ({
      developerId: d.developerId,
      developerName: d.fullName,
      organisationId: d.organisationId,
      organisationName: d.organisationName,
      contributionLevel: d.contributionLevel,
      contributionScore: d.contributionScore,
      sharePercentage: d.sharePercentage,
      allocatedAmountMinor: d.allocationAccountingMinor,
    })),
    createdAt: new Date().toISOString(),
  };

  state.autoDistributions.unshift(record);
  saveState(state);
  res.json({ autoDistribution: record, ...buildStateResponse(state) });
});

// Prepare on-chain distribution batch automatically directly before MetaMask settlement
app.post('/api/distributions/prepare', (req, res) => {
  const state = loadState();
  if (!state.project) {
    res.status(404).json({ error: 'Create a project first.' });
    return;
  }
  const calc = calculateDistribution(state.project, state.organisations, state.developers);
  if (calc.payableCount === 0) {
    res.status(400).json({ error: 'Add at least one scored developer with a valid 0x MetaMask wallet address.' });
    return;
  }

  const contractAddress = String(req.body?.contractAddress || state.settings.distributionContractAddress || '').trim();
  const tokenAddress = String(req.body?.tokenAddress || state.project.settlementTokenAddress || state.settings.defaultTokenAddress || '').trim();

  if (!isAddress(contractAddress) || !isAddress(tokenAddress)) {
    res.status(400).json({
      error: 'Blockchain distribution is not configured. Enter valid Sepolia Distribution Contract and ERC-20 Token addresses first.',
    });
    return;
  }

  state.project.settlementTokenAddress = tokenAddress;
  const nextVersion = state.distributions.length + 1;
  const createdAt = new Date().toISOString();
  const { manifest, manifestHash, onchainDistributionId } = buildCanonicalManifest(
    state.project,
    nextVersion,
    calc,
    createdAt
  );

  const versionRecord: DistributionVersionRecord = {
    id: crypto.randomUUID(),
    projectId: state.project.id,
    version: nextVersion,
    onchainDistributionId,
    manifest,
    manifestHash,
    status: 'PREPARED',
    contractAddress,
    createdAt,
    organisationAllocations: calc.organisationAllocations,
    developerAllocations: calc.developerAllocations,
    fundedTokenMinor: '0',
  };

  state.distributions.unshift(versionRecord);
  saveState(state);
  res.json({ distribution: versionRecord, ...buildStateResponse(state) });
});

async function fetchSepoliaReceipt(txHash: string): Promise<{
  found: boolean;
  confirmed: boolean;
  failed: boolean;
  blockNumber: number | null;
}> {
  try {
    const rpcRes = await fetch(SEPOLIA_RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getTransactionReceipt',
        params: [txHash],
      }),
    });
    const json = await rpcRes.json();
    const receipt = json?.result;
    if (!receipt) {
      return { found: false, confirmed: false, failed: false, blockNumber: null };
    }
    const blockNumber = receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : null;
    if (receipt.status === '0x1') {
      return { found: true, confirmed: true, failed: false, blockNumber };
    }
    return { found: true, confirmed: false, failed: true, blockNumber };
  } catch {
    return { found: false, confirmed: false, failed: false, blockNumber: null };
  }
}

app.post('/api/transactions/record', async (req, res) => {
  const state = loadState();
  const { distributionVersionId, txType, txHash, fromAddress, toAddress, developerIds } = req.body || {};

  if (!distributionVersionId || !txType || !txHash) {
    res.status(400).json({ error: 'distributionVersionId, txType, and txHash are required.' });
    return;
  }
  if (!/^0x[a-fA-F0-9]{64}$/.test(String(txHash))) {
    res.status(400).json({ error: 'Invalid transaction hash format.' });
    return;
  }

  const dist = state.distributions.find((d) => d.id === distributionVersionId);
  if (!dist) {
    res.status(404).json({ error: 'Distribution record not found.' });
    return;
  }

  const receipt = await fetchSepoliaReceipt(String(txHash));
  const now = new Date().toISOString();
  const status: BlockchainTransactionRecord['status'] = receipt.confirmed
    ? 'CONFIRMED'
    : receipt.failed
    ? 'FAILED'
    : 'PENDING';

  const txRecord: BlockchainTransactionRecord = {
    id: crypto.randomUUID(),
    distributionVersionId,
    txType,
    txHash: String(txHash),
    network: 'sepolia',
    chainId: 11155111,
    fromAddress: String(fromAddress || ''),
    toAddress: String(toAddress || dist.contractAddress || ''),
    developerIds: Array.isArray(developerIds) ? developerIds : [],
    status,
    blockNumber: receipt.blockNumber,
    errorMessage: receipt.failed ? 'Transaction reverted on Sepolia.' : null,
    createdAt: now,
    confirmedAt: receipt.confirmed ? now : null,
  };

  state.transactions.unshift(txRecord);
  applyTransactionConfirmationToDistribution(dist, txRecord);
  saveState(state);
  res.json(buildStateResponse(state));
});

app.post('/api/transactions/verify-pending', async (_req, res) => {
  const state = loadState();
  let updatedCount = 0;

  for (const tx of state.transactions) {
    if (tx.status === 'PENDING') {
      const receipt = await fetchSepoliaReceipt(tx.txHash);
      if (receipt.confirmed || receipt.failed) {
        tx.status = receipt.confirmed ? 'CONFIRMED' : 'FAILED';
        tx.blockNumber = receipt.blockNumber;
        tx.confirmedAt = receipt.confirmed ? new Date().toISOString() : null;
        tx.errorMessage = receipt.failed ? 'Transaction reverted on Sepolia.' : null;
        const dist = state.distributions.find((d) => d.id === tx.distributionVersionId);
        if (dist) {
          applyTransactionConfirmationToDistribution(dist, tx);
        }
        updatedCount += 1;
      }
    }
  }

  if (updatedCount > 0) {
    saveState(state);
  }
  res.json({ updatedCount, ...buildStateResponse(state) });
});

function applyTransactionConfirmationToDistribution(
  dist: DistributionVersionRecord,
  tx: BlockchainTransactionRecord
) {
  if (tx.txType === 'CREATE_DISTRIBUTION' && tx.status === 'CONFIRMED') {
    dist.status = 'CREATED_ONCHAIN';
  } else if (tx.txType === 'FUND_ESCROW' && tx.status === 'CONFIRMED') {
    dist.status = 'FUNDED';
    dist.fundedTokenMinor = dist.manifest.totalTokenMinor;
  } else if (tx.txType === 'APPROVE_DISTRIBUTION' && tx.status === 'CONFIRMED') {
    dist.status = 'APPROVED_ONCHAIN';
  } else if (tx.txType === 'REFUND' && tx.status === 'CONFIRMED') {
    dist.status = 'CANCELLED';
  } else if (tx.txType === 'EXECUTE_PAYOUT') {
    const idSet = new Set(tx.developerIds);
    for (const line of dist.developerAllocations) {
      if (idSet.size === 0 || idSet.has(line.developerId)) {
        if (line.paymentStatus === 'PAID') continue;
        if (tx.status === 'CONFIRMED') {
          line.paymentStatus = 'PAID';
          line.txHash = tx.txHash;
          line.paidAt = tx.confirmedAt;
        } else if (tx.status === 'FAILED') {
          line.paymentStatus = 'FAILED';
          line.txHash = tx.txHash;
        } else {
          line.paymentStatus = 'PENDING';
          line.txHash = tx.txHash;
        }
      }
    }
    const payableLines = dist.developerAllocations.filter((l) => BigInt(l.allocationTokenMinor) > 0n);
    const allPaid = payableLines.length > 0 && payableLines.every((l) => l.paymentStatus === 'PAID');
    dist.status = allPaid ? 'COMPLETED' : 'EXECUTING';
  }
}

app.post('/api/settings', (req, res) => {
  const state = loadState();
  const { distributionContractAddress, defaultTokenAddress } = req.body || {};
  if (distributionContractAddress && !isAddress(distributionContractAddress)) {
    res.status(400).json({ error: 'Invalid distribution contract address.' });
    return;
  }
  if (defaultTokenAddress && !isAddress(defaultTokenAddress)) {
    res.status(400).json({ error: 'Invalid ERC-20 token address.' });
    return;
  }

  state.settings = {
    distributionContractAddress: String(distributionContractAddress || '').trim(),
    defaultTokenAddress: String(defaultTokenAddress || '').trim(),
  };

  if (state.project && defaultTokenAddress) {
    state.project.settlementTokenAddress = String(defaultTokenAddress).trim();
  }

  saveState(state);
  res.json(buildStateResponse(state));
});

// Guarantee unknown /api/* routes and API errors always return structured JSON (never index.html)
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message = err instanceof Error ? err.message : 'Unexpected API error.';
  if (!res.headersSent) {
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OPEN TRACE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
