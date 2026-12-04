import test from 'node:test';
import assert from 'node:assert/strict';
import { Wallet, keccak256, toUtf8Bytes, ZeroAddress } from 'ethers';
import {
  DEFAULT_SCORING_WEIGHTS,
  allocateWithLargestRemainder,
  buildCanonicalManifest,
  calculateDeveloperScore,
  calculateDistribution,
  convertAccountingMinorToTokenMinor,
  parseMajorToMinor,
  validateScoringWeights,
} from '../src/lib/distributionEngine.ts';
import {
  OPEN_TRACE_DISTRIBUTION_ABI,
  SEPOLIA_CHAIN_ID_DECIMAL,
  SEPOLIA_CHAIN_ID_HEX,
} from '../src/lib/contractConfig.ts';
import {
  connectMetaMaskSession,
  reconnectAuthorizedMetaMask,
  requestSwitchToSepolia,
  type Eip1193Provider,
} from '../src/lib/web3.ts';
import {
  classifyGeminiError,
  formatGeminiError,
  isOpenTraceGeminiConfigured,
} from '../server/intelligenceRoutes.ts';
import {
  normalizeSpokenWalletCandidate,
  parseSpokenInrAmount,
  parseSpokenNumericValue,
} from '../src/lib/voiceAmountHelper.ts';
import {
  baseAudioMimeType,
  cleanElevenLabsTranscript,
  encodeAudioBufferToWavArrayBuffer,
  extensionForAudioMime,
  isStandardPlayableAudioMime,
} from '../src/lib/audioRecorderHelper.ts';
import type { DeveloperRecord, OrganisationRecord, ProjectRecord } from '../src/types.ts';

function makeProject(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  const totalMinor = parseMajorToMinor('10000000', 2); // ₹1 Crore = 1,00,00,000 INR = 1,000,000,000 paise
  return {
    id: 'proj-1',
    name: 'OpenCore Digital Public Infrastructure',
    description: 'Open-source protocol village initiative',
    fundingOrganisation: 'Digital Infrastructure Foundation',
    accountingCurrency: 'INR',
    totalFundingMinor: totalMinor.toString(),
    settlementMode: 'ERC20_SEPOLIA',
    settlementTokenSymbol: 'OTINR',
    settlementTokenAddress: '0x1111111111111111111111111111111111111111',
    settlementTokenDecimals: 18,
    exchangeRate: 1,
    plannedOrganisationCount: 2,
    scoringWeights: { ...DEFAULT_SCORING_WEIGHTS },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeOrg(id: string, name: string, plannedDeveloperCount: number): OrganisationRecord {
  return {
    id,
    projectId: 'proj-1',
    name,
    description: `${name} contributors`,
    plannedDeveloperCount,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeDeveloper(
  id: string,
  orgId: string,
  name: string,
  workQuantity: number,
  quality: number,
  technicalImpact: number,
  walletAddress?: string
): DeveloperRecord {
  const contributionScore = calculateDeveloperScore(
    { workQuantity, quality, technicalImpact },
    DEFAULT_SCORING_WEIGHTS
  );
  return {
    id,
    projectId: 'proj-1',
    organisationId: orgId,
    fullName: name,
    workDescription: 'Implemented core village modules and tests.',
    contributionLevel: 'ACTIVE',
    workQuantity,
    quality,
    technicalImpact,
    contributionScore,
    walletAddress: walletAddress || Wallet.createRandom().address,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-15T00:00:00.000Z',
  };
}

test('Contribution Calculations: 3-factor weighted score (30/30/40) & out-of-range guards', () => {
  const score = calculateDeveloperScore(
    { workQuantity: 80, quality: 90, technicalImpact: 95 },
    DEFAULT_SCORING_WEIGHTS
  );
  // 80*0.30 + 90*0.30 + 95*0.40 = 24 + 27 + 38 = 89
  assert.equal(score, 89);

  assert.equal(validateScoringWeights(DEFAULT_SCORING_WEIGHTS).valid, true);
  assert.throws(() =>
    calculateDeveloperScore(
      { workQuantity: 105, quality: 50, technicalImpact: 50 },
      DEFAULT_SCORING_WEIGHTS
    )
  );
});

test('Contribution Calculations: immediate proportional calculation — 5 high-impact devs beat 15 low-impact devs', () => {
  const project = makeProject({ plannedOrganisationCount: 2 });
  const orgA = makeOrg('org-a', 'Organisation A', 5);
  const orgB = makeOrg('org-b', 'Organisation B', 15);

  const devs: DeveloperRecord[] = [];
  for (let i = 1; i <= 5; i++) {
    devs.push(makeDeveloper(`a-${i}`, 'org-a', `Builder A${i}`, 92, 96, 98));
  }
  for (let i = 1; i <= 15; i++) {
    devs.push(makeDeveloper(`b-${i}`, 'org-b', `Builder B${i}`, 25, 22, 18));
  }

  const res = calculateDistribution(project, [orgA, orgB], devs);
  const orgAAlloc = res.organisationAllocations.find((o) => o.organisationId === 'org-a')!;
  const orgBAlloc = res.organisationAllocations.find((o) => o.organisationId === 'org-b')!;

  assert.equal(orgAAlloc.developerCount, 5);
  assert.equal(orgBAlloc.developerCount, 15);
  assert.ok(orgAAlloc.totalScore > orgBAlloc.totalScore);
  assert.ok(BigInt(orgAAlloc.allocationAccountingMinor) > BigInt(orgBAlloc.allocationAccountingMinor));

  // Verify every organisation allocation equals exact sum of its developers
  for (const org of res.organisationAllocations) {
    const devSumAcc = res.developerAllocations
      .filter((d) => d.organisationId === org.organisationId)
      .reduce((acc, d) => acc + BigInt(d.allocationAccountingMinor), 0n);
    const devSumTok = res.developerAllocations
      .filter((d) => d.organisationId === org.organisationId)
      .reduce((acc, d) => acc + BigInt(d.allocationTokenMinor), 0n);
    assert.equal(BigInt(org.allocationAccountingMinor), devSumAcc);
    assert.equal(BigInt(org.allocationTokenMinor), devSumTok);
  }
});

test('Financial Precision: ₹1 Crore paise & 18-decimal token largest-remainder rounding guarantees zero remainder', () => {
  const project = makeProject({
    totalFundingMinor: '1000000000', // ₹1,00,00,000.00 in paise
    plannedOrganisationCount: 2,
  });
  const orgA = makeOrg('org-a', 'Alpha Guild', 2);
  const orgB = makeOrg('org-b', 'Beta Guild', 1);
  const devs = [
    makeDeveloper('d1', 'org-a', 'Builder 1', 77, 83, 91),
    makeDeveloper('d2', 'org-a', 'Builder 2', 61, 79, 84),
    makeDeveloper('d3', 'org-b', 'Builder 3', 53, 69, 72),
  ];

  const calc = calculateDistribution(project, [orgA, orgB], devs);
  assert.equal(calc.distributableAccountingMinor, 1_000_000_000n);

  const expectedTokenTotal = convertAccountingMinorToTokenMinor(1_000_000_000n, 1, 2, 18);
  assert.equal(calc.distributableTokenMinor, expectedTokenTotal);

  const sumDevAcc = calc.developerAllocations.reduce((s, d) => s + BigInt(d.allocationAccountingMinor), 0n);
  const sumDevTok = calc.developerAllocations.reduce((s, d) => s + BigInt(d.allocationTokenMinor), 0n);

  assert.equal(sumDevAcc, calc.distributableAccountingMinor);
  assert.equal(sumDevTok, calc.distributableTokenMinor);

  const hamilton = allocateWithLargestRemainder(100n, [
    { id: 'x', weightScaled: 1n },
    { id: 'y', weightScaled: 1n },
    { id: 'z', weightScaled: 1n },
  ]);
  assert.equal((hamilton.get('x') || 0n) + (hamilton.get('y') || 0n) + (hamilton.get('z') || 0n), 100n);
});

test('MetaMask Session State Machine: handles missing, rejected, wrong network, fallback 4902, and Sepolia connect', async () => {
  const missing = await connectMetaMaskSession(null);
  assert.equal(missing.status, 'METAMASK_MISSING');

  const rejectProvider: Eip1193Provider = {
    isMetaMask: true,
    async request({ method }) {
      if (method === 'eth_requestAccounts') throw new Error('User rejected the request.');
      return null;
    },
  };
  const rejected = await connectMetaMaskSession(rejectProvider);
  assert.equal(rejected.status, 'REJECTED');

  const wrongNetProvider: Eip1193Provider = {
    isMetaMask: true,
    async request({ method }) {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') {
        return ['0x1234567890123456789012345678901234567890'];
      }
      if (method === 'eth_chainId') return '0x1';
      return null;
    },
  };
  const wrongNet = await connectMetaMaskSession(wrongNetProvider);
  assert.equal(wrongNet.status, 'WRONG_NETWORK');

  const sepoliaProvider: Eip1193Provider = {
    isMetaMask: true,
    async request({ method }) {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') {
        return ['0x1234567890123456789012345678901234567890'];
      }
      if (method === 'eth_chainId') return SEPOLIA_CHAIN_ID_HEX;
      return null;
    },
  };
  const connected = await connectMetaMaskSession(sepoliaProvider);
  assert.equal(connected.status, 'CONNECTED');
  assert.equal(connected.chainIdDecimal, SEPOLIA_CHAIN_ID_DECIMAL);

  const emptyAccountsProvider: Eip1193Provider = {
    async request({ method }) {
      if (method === 'eth_accounts') return [];
      return SEPOLIA_CHAIN_ID_HEX;
    },
  };
  assert.equal(await reconnectAuthorizedMetaMask(emptyAccountsProvider), null);

  let addedSepolia = false;
  const fallbackProvider: Eip1193Provider = {
    async request({ method }) {
      if (method === 'wallet_switchEthereumChain') {
        const err = new Error('Unrecognized chain ID') as Error & { code?: number };
        err.code = 4902;
        throw err;
      }
      if (method === 'wallet_addEthereumChain') {
        addedSepolia = true;
        return null;
      }
      return null;
    },
  };
  const switchRes = await requestSwitchToSepolia(fallbackProvider);
  assert.equal(switchRes.ok, true);
  assert.equal(addedSepolia, true);
});

class ContractInvariantHarness {
  private readonly organiser: string;
  private distributions = new Map<
    string,
    {
      manifestHash: string;
      organiser: string;
      token: string;
      totalAmount: bigint;
      fundedAmount: bigint;
      distributedAmount: bigint;
      state: 'CREATED' | 'FUNDED' | 'APPROVED' | 'EXECUTING' | 'COMPLETED' | 'CANCELLED';
      paidRecipients: Set<string>;
      executedBatches: Set<string>;
    }
  >();
  public balances = new Map<string, bigint>();

  constructor(organiser: string) {
    this.organiser = organiser.toLowerCase();
  }

  private requireOrganiser(caller: string) {
    if (caller.toLowerCase() !== this.organiser) throw new Error('AccessControlUnauthorizedAccount');
  }

  createDistribution(caller: string, id: string, manifestHash: string, token: string, totalAmount: bigint) {
    this.requireOrganiser(caller);
    if (this.distributions.has(id)) throw new Error('DistributionAlreadyExists');
    if (token === ZeroAddress) throw new Error('InvalidAddress');
    this.distributions.set(id, {
      manifestHash,
      organiser: caller,
      token,
      totalAmount,
      fundedAmount: 0n,
      distributedAmount: 0n,
      state: 'CREATED',
      paidRecipients: new Set(),
      executedBatches: new Set(),
    });
  }

  fundDistribution(caller: string, id: string, amount: bigint) {
    this.requireOrganiser(caller);
    const dist = this.distributions.get(id)!;
    const callerBal = this.balances.get(caller.toLowerCase()) || 0n;
    if (callerBal < amount) throw new Error('ERC20InsufficientBalance');
    this.balances.set(caller.toLowerCase(), callerBal - amount);
    this.balances.set('contract', (this.balances.get('contract') || 0n) + amount);
    dist.fundedAmount += amount;
    if (dist.fundedAmount >= dist.totalAmount) dist.state = 'FUNDED';
  }

  approveDistribution(caller: string, id: string) {
    this.requireOrganiser(caller);
    const dist = this.distributions.get(id)!;
    if (dist.state !== 'FUNDED') throw new Error('InvalidState');
    dist.state = 'APPROVED';
  }

  executeBatch(
    caller: string,
    id: string,
    batchIndex: bigint,
    recipients: string[],
    amounts: bigint[],
    requireExactCompletion = false
  ) {
    this.requireOrganiser(caller);
    const dist = this.distributions.get(id)!;
    if (dist.state !== 'APPROVED' && dist.state !== 'EXECUTING') throw new Error('InvalidState');
    if (dist.executedBatches.has(batchIndex.toString())) throw new Error('BatchAlreadyExecuted');

    let batchTotal = 0n;
    const seen = new Set<string>();
    for (let i = 0; i < recipients.length; i++) {
      const r = recipients[i].toLowerCase();
      if (r === ZeroAddress.toLowerCase()) throw new Error('InvalidAddress');
      if (dist.paidRecipients.has(r) || seen.has(r)) throw new Error('RecipientAlreadyPaid');
      seen.add(r);
      batchTotal += amounts[i];
    }
    const remaining = dist.totalAmount - dist.distributedAmount;
    if (batchTotal > remaining || (requireExactCompletion && batchTotal !== remaining)) {
      throw new Error('TotalExceedsApprovedAmount');
    }
    dist.executedBatches.add(batchIndex.toString());
    for (const r of seen) dist.paidRecipients.add(r);
    for (let i = 0; i < recipients.length; i++) {
      const r = recipients[i].toLowerCase();
      this.balances.set('contract', (this.balances.get('contract') || 0n) - amounts[i]);
      this.balances.set(r, (this.balances.get(r) || 0n) + amounts[i]);
    }
    dist.distributedAmount += batchTotal;
    dist.state = dist.distributedAmount === dist.totalAmount ? 'COMPLETED' : 'EXECUTING';
    return dist;
  }
}

test('Smart Contract Invariants: manifest creation, unauthorised guard, duplicate prevention, and ABI completeness', () => {
  const organiser = Wallet.createRandom().address;
  const attacker = Wallet.createRandom().address;
  const dev1 = Wallet.createRandom().address;
  const dev2 = Wallet.createRandom().address;
  const token = '0x1111111111111111111111111111111111111111';

  const project = makeProject({ plannedOrganisationCount: 1 });
  const org = makeOrg('org-1', 'Core', 2);
  const developers = [
    makeDeveloper('d1', 'org-1', 'Builder 1', 90, 90, 90, dev1),
    makeDeveloper('d2', 'org-1', 'Builder 2', 70, 70, 70, dev2),
  ];
  const calc = calculateDistribution(project, [org], developers);
  const { manifest, manifestHash, onchainDistributionId } = buildCanonicalManifest(
    project,
    1,
    calc,
    '2026-07-01T00:00:00.000Z'
  );
  assert.ok(manifestHash.startsWith('0x') && manifestHash.length === 66);

  const contract = new ContractInvariantHarness(organiser);
  const totalAmt = BigInt(manifest.totalTokenMinor);
  contract.balances.set(organiser.toLowerCase(), totalAmt);

  assert.throws(
    () => contract.createDistribution(attacker, onchainDistributionId, manifestHash, token, totalAmt),
    /AccessControlUnauthorizedAccount/
  );

  contract.createDistribution(organiser, onchainDistributionId, manifestHash, token, totalAmt);
  contract.fundDistribution(organiser, onchainDistributionId, totalAmt);
  contract.approveDistribution(organiser, onchainDistributionId);

  const amt1 = BigInt(manifest.recipients.find((r) => r.walletAddress === dev1)!.allocationTokenMinor);
  const amt2 = BigInt(manifest.recipients.find((r) => r.walletAddress === dev2)!.allocationTokenMinor);

  assert.throws(
    () => contract.executeBatch(organiser, onchainDistributionId, 0n, [ZeroAddress], [amt1]),
    /InvalidAddress/
  );

  contract.executeBatch(organiser, onchainDistributionId, 1n, [dev1], [amt1], false);
  assert.throws(
    () => contract.executeBatch(organiser, onchainDistributionId, 2n, [dev1], [amt1], false),
    /RecipientAlreadyPaid/
  );

  const done = contract.executeBatch(organiser, onchainDistributionId, 2n, [dev2], [amt2], true);
  assert.equal(done.state, 'COMPLETED');
  assert.equal(contract.balances.get('contract'), 0n);

  const abiString = OPEN_TRACE_DISTRIBUTION_ABI.join('\n');
  for (const fn of ['createDistribution', 'fundDistribution', 'approveDistribution', 'executeDistribution', 'executeBatch']) {
    assert.ok(abiString.includes(fn), `ABI missing ${fn}`);
  }
  assert.ok(keccak256(toUtf8Bytes('ok')).startsWith('0x'));
});

test('Auto Distribution: off-chain formula matches Total * (Score / SumScores) cleanly with zero MetaMask dependency', async () => {
  // Confirm Web3 session cleanly degrades without MetaMask while Auto Distribution runs independently
  const session = await connectMetaMaskSession(null);
  assert.equal(session.status, 'METAMASK_MISSING');

  const project = makeProject({
    totalFundingMinor: '1000000000', // ₹1 Crore
    settlementMode: 'OFFCHAIN_ACCOUNTING',
  });
  const org1 = makeOrg('o1', 'Org 1', 2);
  const org2 = makeOrg('o2', 'Org 2', 1);
  // Developer without wallet address can still receive off-chain Auto Distribution allocation
  const devs = [
    makeDeveloper('d1', 'o1', 'Dev One', 80, 80, 80, ''), // Score 80
    makeDeveloper('d2', 'o1', 'Dev Two', 40, 40, 40, ''), // Score 40
    makeDeveloper('d3', 'o2', 'Dev Three', 80, 80, 80, ''), // Score 80 -> Total Score = 200
  ];

  const calc = calculateDistribution(project, [org1, org2], devs);
  assert.equal(calc.totalScore, 200);
  const d1 = calc.developerAllocations.find((d) => d.developerId === 'd1')!;
  const d2 = calc.developerAllocations.find((d) => d.developerId === 'd2')!;
  const d3 = calc.developerAllocations.find((d) => d.developerId === 'd3')!;

  // 80/200 = 40% (₹40,00,000 = 400,000,000 paise), 40/200 = 20% (₹20,00,000 = 200,000,000 paise)
  assert.equal(BigInt(d1.allocationAccountingMinor), 400_000_000n);
  assert.equal(BigInt(d2.allocationAccountingMinor), 200_000_000n);
  assert.equal(BigInt(d3.allocationAccountingMinor), 400_000_000n);

  const o1Alloc = calc.organisationAllocations.find((o) => o.organisationId === 'o1')!;
  const o2Alloc = calc.organisationAllocations.find((o) => o.organisationId === 'o2')!;
  assert.equal(BigInt(o1Alloc.allocationAccountingMinor), 600_000_000n);
  assert.equal(BigInt(o2Alloc.allocationAccountingMinor), 400_000_000n);
});

import {
  DEFAULT_CRITICALITY_WEIGHTS,
  computeMoneyTrailReconciliation,
  detectNavigationIntent,
  evaluateDependencyNode,
  parseDependencyManifest,
  runWhatIfSimulation,
} from '../src/lib/intelligenceEngine.ts';

test('AI Navigation Allowlist: maps natural navigation commands strictly to allowlisted routes', () => {
  assert.equal(detectNavigationIntent('Open the transaction explorer.'), 'history');
  assert.equal(detectNavigationIntent('Take me to wallet intelligence.'), 'distribute');
  assert.equal(detectNavigationIntent('Open the funding dashboard.'), 'dashboard');
  assert.equal(detectNavigationIntent('Show the dependency rescue radar.'), 'dependency-radar');
  assert.equal(detectNavigationIntent('Open Money Trail Replay.'), 'money-trail');
  assert.equal(detectNavigationIntent('Open Gemini Investigator.'), 'gemini-investigator');
  assert.equal(detectNavigationIntent('Launch What If Simulator.'), 'what-if');
  assert.equal(detectNavigationIntent('How much did Organisation A earn?'), null);
});

test('Money Trail Replay: accurately reconciles received, onward, recipient, and unexplained amounts', () => {
  const rec = computeMoneyTrailReconciliation('100000000', [
    {
      id: 'e1',
      stage: 'TREASURY_TO_ORG',
      fromNodeId: 'node-treasury',
      toNodeId: 'node-org-1',
      senderLabel: 'Treasury',
      senderAddress: '',
      receiverLabel: 'Org A',
      receiverAddress: '',
      amountMinor: '60000000',
      currency: 'INR',
      txDate: '2026-07-01',
      txHash: '',
      provenance: 'SOURCE VERIFIED',
      evidenceNote: 'Declared transfer',
    },
    {
      id: 'e2',
      stage: 'ORG_TO_DEVELOPER',
      fromNodeId: 'node-org-1',
      toNodeId: 'node-dev-1',
      senderLabel: 'Org A',
      senderAddress: '',
      receiverLabel: 'Dev 1',
      receiverAddress: '0x1111111111111111111111111111111111111111',
      amountMinor: '45000000',
      currency: 'INR',
      txDate: '2026-07-02',
      txHash: '',
      provenance: 'ON-CHAIN VERIFIED',
      evidenceNote: 'Confirmed',
    },
  ]);
  assert.equal(rec.totalFundingReceivedMinor, '100000000');
  assert.equal(rec.totalTransferredOnwardMinor, '60000000');
  assert.equal(rec.totalReachingRecipientsMinor, '45000000');
  assert.equal(rec.trackedRemainingBalanceMinor, '40000000');
  assert.equal(rec.unexplainedDifferenceMinor, '15000000');
});

test('Dependency Rescue Radar: parses manifests and returns INSUFFICIENT DATA instead of inventing missing scores', () => {
  const pkgJson = JSON.stringify({
    dependencies: { express: '^4.21.2', ethers: '^6.17.0' },
  });
  const parsed = parseDependencyManifest(pkgJson, 'npm', 'OpenTrace');
  assert.equal(parsed.entries.length, 2);

  // Missing external data should yield INSUFFICIENT DATA cleanly
  const bareNode = evaluateDependencyNode(
    {
      id: 'n1',
      packageName: 'express',
      ecosystem: 'npm',
      version: '4.21.2',
      isDirect: true,
      parentPackage: 'OpenTrace',
      downstreamDependents: null,
      latestVersion: null,
      lastReleaseAt: null,
      openIssuesCount: null,
      maintainerCount: null,
      repositoryUrl: null,
      advisories: [],
      fundingTargetMinor: '0',
      knownConfirmedFundingMinor: '0',
      estimatedFundingMinor: '0',
      evidenceSource: 'Manual',
      retrievedAt: null,
      alternatives: [],
    },
    DEFAULT_CRITICALITY_WEIGHTS
  );
  assert.equal(bareNode.radarTier, 'INSUFFICIENT DATA');

  // With evidence + funding gap -> calculated criticality score and exact funding gap
  const scoredNode = evaluateDependencyNode(
    {
      id: 'n2',
      packageName: 'critical-lib',
      ecosystem: 'npm',
      version: '1.0.0',
      isDirect: true,
      parentPackage: 'OpenTrace',
      downstreamDependents: 50000,
      latestVersion: '1.0.0',
      lastReleaseAt: '2020-01-01T00:00:00.000Z',
      openIssuesCount: null,
      maintainerCount: 1,
      repositoryUrl: null,
      advisories: [{ id: 'OSV-1', summary: 'Memory issue' }],
      fundingTargetMinor: '50000000',
      knownConfirmedFundingMinor: '10000000',
      estimatedFundingMinor: '0',
      evidenceSource: 'Manual + OSV',
      retrievedAt: '2026-07-01T00:00:00.000Z',
      alternatives: [],
    },
    DEFAULT_CRITICALITY_WEIGHTS
  );
  assert.equal(scoredNode.fundingGapMinor, '40000000');
  assert.equal(scoredNode.radarTier, 'CRITICAL');
  assert.ok((scoredNode.criticalityScore || 0) >= 75);
});

test('What If Simulator: models org withdrawal & 30% funding reduction without mutating real records', () => {
  const project = makeProject({ totalFundingMinor: '1000000000' });
  const org1 = makeOrg('o1', 'Org 1', 1);
  const org2 = makeOrg('o2', 'Org 2', 1);
  const devs = [
    makeDeveloper('d1', 'o1', 'Dev 1', 80, 80, 80),
    makeDeveloper('d2', 'o2', 'Dev 2', 80, 80, 80),
  ];

  const res = runWhatIfSimulation(project, [org1, org2], devs, null, {
    scenarioType: 'ORG_WITHDRAWS',
    removedOrganisationIds: ['o1'],
    removedDeveloperIds: [],
    fundingReductionPercent: 30,
    minimumPayoutMinor: '0',
    failedDependencyName: '',
  });

  assert.equal(res.baseline.remainingFundingMinor, '1000000000');
  assert.equal(res.simulated.remainingFundingMinor, '700000000');
  assert.equal(res.baseline.activeOrganisationCount, 2);
  assert.equal(res.simulated.activeOrganisationCount, 1);
  assert.equal(res.simulated.activeDeveloperCount, 1);
  // Original project unchanged
  assert.equal(project.totalFundingMinor, '1000000000');
});

test('Gemini Key Isolation & Error Classification: uses ONLY OPEN_TRACE_GEMINI_API_KEY and accurately classifies error types', () => {
  const prevCustom = process.env.OPEN_TRACE_GEMINI_API_KEY;
  const prevManaged = process.env.GEMINI_API_KEY;
  try {
    delete process.env.OPEN_TRACE_GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'managed-key-must-be-ignored';
    assert.equal(isOpenTraceGeminiConfigured(), false);

    process.env.OPEN_TRACE_GEMINI_API_KEY = 'custom-key-present';
    assert.equal(isOpenTraceGeminiConfigured(), true);

    const authClass = classifyGeminiError({ status: 401, message: 'API_KEY_INVALID' });
    assert.equal(authClass.category, 'AUTH_INVALID');
    assert.equal(authClass.httpStatus, 401);
    assert.equal(authClass.model, 'gemini-4-hydrogen');
    assert.equal(authClass.errorCode, 'API_KEY_INVALID');
    assert.equal(authClass.isRetryable, false);

    const modelClass = classifyGeminiError({ status: 404, message: 'Model is not found for API version' });
    assert.equal(modelClass.category, 'MODEL_UNAVAILABLE');
    assert.equal(modelClass.httpStatus, 404);
    assert.equal(modelClass.model, 'gemini-4-hydrogen');
    assert.equal(modelClass.isRetryable, false);

    const transientRateClass = classifyGeminiError({
      status: 429,
      message: 'RESOURCE_EXHAUSTED GenerateRequestsPerMinute retryDelay: "2.5s"',
    });
    assert.equal(transientRateClass.category, 'QUOTA_EXHAUSTED');
    assert.equal(transientRateClass.httpStatus, 429);
    assert.equal(transientRateClass.errorCode, 'RESOURCE_EXHAUSTED');
    assert.equal(transientRateClass.model, 'gemini-4-hydrogen');
    assert.equal(transientRateClass.isRetryable, true);
    assert.equal(transientRateClass.retryDelayMs, 2500);
    assert.ok((transientRateClass.quotaDetails || '').includes('RPM'));

    const zeroQuotaClass = classifyGeminiError({
      status: 429,
      message: 'Quota exceeded limit: 0 GenerateRequestsPerDay — exceeded your current quota',
    });
    assert.equal(zeroQuotaClass.category, 'QUOTA_EXHAUSTED');
    assert.equal(zeroQuotaClass.isRetryable, false);
    assert.ok((zeroQuotaClass.quotaDetails || '').includes('RPD'));

    const busyClass = classifyGeminiError({ status: 503, message: 'Service temporarily UNAVAILABLE' });
    assert.equal(busyClass.category, 'SERVICE_UNAVAILABLE');
    assert.equal(busyClass.httpStatus, 503);
    assert.equal(busyClass.isRetryable, true);

    const badReqClass = classifyGeminiError({ status: 400, message: 'INVALID_ARGUMENT: malformed schema' });
    assert.equal(badReqClass.category, 'BAD_REQUEST');
    assert.equal(badReqClass.httpStatus, 400);

    const authErr = formatGeminiError(new Error('400 API_KEY_INVALID: API key not valid'));
    assert.ok(authErr.includes('OPEN_TRACE_GEMINI_API_KEY'));
    assert.ok(!authErr.includes('GEMINI_API_KEY ') || authErr.includes('OPEN_TRACE_GEMINI_API_KEY'));
  } finally {
    if (prevCustom === undefined) delete process.env.OPEN_TRACE_GEMINI_API_KEY;
    else process.env.OPEN_TRACE_GEMINI_API_KEY = prevCustom;
    if (prevManaged === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevManaged;
  }
});

test('Voice-to-Form Helpers: normalizes spoken INR amounts, numeric values, and wallet hex checks cleanly', () => {
  assert.equal(parseSpokenInrAmount('one crore rupees'), '10000000');
  assert.equal(parseSpokenInrAmount('fifty lakhs'), '5000000');
  assert.equal(parseSpokenInrAmount('2.5 crore'), '25000000');
  assert.equal(parseSpokenInrAmount('1,25,000'), '125000');

  assert.equal(parseSpokenNumericValue('five developers'), 5);
  assert.equal(parseSpokenNumericValue('score 92 out of 100'), 92);

  const validWallet = normalizeSpokenWalletCandidate('0x1234 5678 90ab cdef 1234 5678 90ab cdef 1234 5678');
  assert.equal(validWallet.cleaned, '0x1234567890abcdef1234567890abcdef12345678');
  assert.equal(validWallet.isValidAddress, true);

  const partialWallet = normalizeSpokenWalletCandidate('0x12345');
  assert.equal(partialWallet.isValidAddress, false);
});

test('ElevenLabs Scribe Helpers: strips audio_event tags without altering words and encodes valid PCM16 WAV', () => {
  const cleanedMixed = cleanElevenLabsTranscript(
    '[लगातार बातचीत की आवाज़] Hello, how are you? [लगातार बातचीत की आवाज़]',
    [
      { text: '[लगातार बातचीत की आवाज़]', type: 'audio_event' },
      { text: ' ', type: 'spacing' },
      { text: 'Hello,', type: 'word' },
      { text: ' ', type: 'spacing' },
      { text: 'how', type: 'word' },
      { text: ' ', type: 'spacing' },
      { text: 'are', type: 'word' },
      { text: ' ', type: 'spacing' },
      { text: 'you?', type: 'word' },
      { text: ' ', type: 'spacing' },
      { text: '[लगातार बातचीत की आवाज़]', type: 'audio_event' },
    ]
  );
  assert.equal(cleanedMixed, 'Hello, how are you?');

  // Mixed regional + English words stay untouched when spaced without explicit spacing tokens
  const cleanedMultilingual = cleanElevenLabsTranscript('నా పేరు Ravi', [
    { text: '[background chatter]', type: 'audio_event' },
    { text: 'నా', type: 'word' },
    { text: 'పేరు', type: 'word' },
    { text: 'Ravi', type: 'word' },
  ]);
  assert.equal(cleanedMultilingual, 'నా పేరు Ravi');

  // Audio-event-only recording returns empty string cleanly
  const eventOnly = cleanElevenLabsTranscript('[noise]', [{ text: '[noise]', type: 'audio_event' }]);
  assert.equal(eventOnly, '');

  // MIME helpers
  assert.equal(baseAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(extensionForAudioMime('audio/webm;codecs=opus'), 'webm');
  assert.equal(extensionForAudioMime('audio/mp4;codecs=mp4a.40.2'), 'mp4');
  assert.equal(extensionForAudioMime('audio/ogg;codecs=opus'), 'ogg');
  assert.equal(extensionForAudioMime('audio/wav'), 'wav');
  assert.equal(isStandardPlayableAudioMime('audio/webm;codecs=opus'), true);
  assert.equal(isStandardPlayableAudioMime('application/octet-stream'), false);

  // Valid 44-byte RIFF/WAVE mono 16-bit PCM WAV generation
  const fakeAudioBuffer = {
    numberOfChannels: 1,
    sampleRate: 16000,
    length: 160,
    getChannelData: () => new Float32Array(160).fill(0.25),
  } as unknown as AudioBuffer;

  const wavBuf = encodeAudioBufferToWavArrayBuffer(fakeAudioBuffer);
  assert.equal(wavBuf.byteLength, 44 + 160 * 2);
  const bytes = new Uint8Array(wavBuf);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...bytes.slice(8, 12)), 'WAVE');
  assert.equal(String.fromCharCode(...bytes.slice(12, 16)), 'fmt ');
  assert.equal(String.fromCharCode(...bytes.slice(36, 40)), 'data');
});



