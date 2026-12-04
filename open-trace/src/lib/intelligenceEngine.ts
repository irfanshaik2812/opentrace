import { calculateDistribution } from './distributionEngine.ts';
import type {
  CriticalityWeights,
  DependencyEdgeRecord,
  DependencyInvestigationRecord,
  DependencyNodeRecord,
  DeveloperRecord,
  FundingInvestigationRecord,
  FundingReconciliationSummary,
  MoneyTrailEdgeRecord,
  NavSection,
  OrganisationRecord,
  PackageEcosystem,
  ProjectRecord,
  RescueRadarTier,
  WhatIfAssumptions,
  WhatIfMetricsSnapshot,
} from '../types.ts';

export const ALLOWLISTED_NAV_SECTIONS: ReadonlySet<NavSection> = new Set<NavSection>([
  'landing',
  'dashboard',
  'projects',
  'organisations',
  'developers',
  'graph',
  'auto-distribute',
  'distribute',
  'history',
  'gemini-investigator',
  'money-trail',
  'dependency-radar',
  'what-if',
]);

/**
 * Deterministic, allowlisted AI navigation intent detector.
 * Maps explicit navigation phrasing cleanly to an allowlisted NavSection.
 */
export function detectNavigationIntent(userText: string): NavSection | null {
  const q = userText.toLowerCase().trim();
  const hasVerb =
    /\b(open|go to|take me|show|navigate|switch|visit|launch|view)\b/.test(q) ||
    q.startsWith('/');
  if (!hasVerb) return null;

  if (/(gemini|investigator|ai assistant|research lab)/.test(q)) return 'gemini-investigator';
  if (/(money trail|replay|follow.*money|follow.*rupee|trail)/.test(q)) return 'money-trail';
  if (/(dependency|rescue radar|package|dependencies)/.test(q)) return 'dependency-radar';
  if (/(what if|simulator|failure simulation|scenario)/.test(q)) return 'what-if';
  if (/(auto distribut|auto-distribut)/.test(q)) return 'auto-distribute';
  if (/(transaction|explorer|history|ledger)/.test(q)) return 'history';
  if (/(wallet|metamask|fund distribut|payout|smart contract|escrow)/.test(q)) return 'distribute';
  if (/(distribution graph|village graph|contribution graph)/.test(q)) return 'graph';
  if (/(organisation|organization|guild)/.test(q)) return 'organisations';
  if (/(developer|builder|contributor)/.test(q)) return 'developers';
  if (/(create project|project setup|projects)/.test(q)) return 'projects';
  if (/(dashboard|funding dashboard)/.test(q)) return 'dashboard';
  if (/(landing|home page|front page)/.test(q)) return 'landing';

  return null;
}

/* ============================================================================
 * Feature 1: Money Trail Replay — Funding Reconciliation
 * ============================================================================ */
export function computeMoneyTrailReconciliation(
  offchainFundingMinorStr: string,
  edges: MoneyTrailEdgeRecord[],
  verifiedTreasuryEthBalanceWei: string | null = null,
  treasuryBalanceCheckedAt: string | null = null
): FundingReconciliationSummary {
  const offchainGrant = BigInt(offchainFundingMinorStr || '0');

  // Incoming funding into Treasury or Foundation->Source->Treasury
  const incomingToTreasury = edges
    .filter((e) => e.stage === 'SOURCE_TO_TREASURY' || e.stage === 'FOUNDATION_TO_SOURCE')
    .reduce((sum, e) => sum + BigInt(e.amountMinor || '0'), 0n);

  const totalFundingReceived = offchainGrant > 0n ? offchainGrant : incomingToTreasury;

  const onwardTransfers = edges.filter(
    (e) => e.stage === 'TREASURY_TO_ORG' || e.stage === 'ORG_TO_DEVELOPER' || e.stage === 'OTHER_ONCHAIN'
  );

  // Avoid double-counting Treasury->Org and Org->Dev when calculating top-level outflow vs recipient delivery
  const treasuryOutflow = edges
    .filter((e) => e.stage === 'TREASURY_TO_ORG' || e.stage === 'OTHER_ONCHAIN')
    .reduce((sum, e) => sum + BigInt(e.amountMinor || '0'), 0n);

  const recipientDirect = edges
    .filter((e) => e.stage === 'ORG_TO_DEVELOPER')
    .reduce((sum, e) => sum + BigInt(e.amountMinor || '0'), 0n);

  const totalTransferredOnward = treasuryOutflow > 0n ? treasuryOutflow : recipientDirect;
  const totalReachingRecipients = recipientDirect;

  const trackedRemaining =
    totalFundingReceived > totalTransferredOnward
      ? totalFundingReceived - totalTransferredOnward
      : 0n;

  const unknownDestination = edges
    .filter(
      (e) =>
        (e.provenance === 'UNVERIFIED' || e.provenance === 'INFERRED') &&
        (e.stage === 'OTHER_ONCHAIN' || !e.receiverAddress)
    )
    .reduce((sum, e) => sum + BigInt(e.amountMinor || '0'), 0n);

  const unexplainedDifference =
    totalTransferredOnward > totalReachingRecipients
      ? totalTransferredOnward - totalReachingRecipients
      : totalFundingReceived > totalReachingRecipients
      ? totalFundingReceived - totalReachingRecipients
      : 0n;

  const notes: string[] = [];
  if (edges.length === 0) {
    notes.push('INSUFFICIENT DATA: No funding transfers recorded yet.');
  }
  const unverifiedCount = edges.filter((e) => e.provenance === 'UNVERIFIED').length;
  if (unverifiedCount > 0) {
    notes.push(`${unverifiedCount} edge(s) marked UNVERIFIED due to incomplete tx/evidence data.`);
  }
  const inferredCount = edges.filter((e) => e.provenance === 'INFERRED').length;
  if (inferredCount > 0) {
    notes.push(`${inferredCount} edge(s) marked INFERRED — verify independently before audit sign-off.`);
  }
  if (!verifiedTreasuryEthBalanceWei) {
    notes.push('On-chain treasury balance not yet queried or address not provided.');
  }
  if (onwardTransfers.length > 0 && totalReachingRecipients === 0n) {
    notes.push('Funds left treasury/intermediary without developer recipient confirmation.');
  }

  return {
    totalFundingReceivedMinor: totalFundingReceived.toString(),
    totalTransferredOnwardMinor: totalTransferredOnward.toString(),
    totalReachingRecipientsMinor: totalReachingRecipients.toString(),
    trackedRemainingBalanceMinor: trackedRemaining.toString(),
    unexplainedDifferenceMinor: unexplainedDifference.toString(),
    unknownDestinationMinor: unknownDestination.toString(),
    verifiedTreasuryEthBalanceWei,
    treasuryBalanceCheckedAt,
    incompleteEvidenceNotes: notes,
  };
}

export function buildMoneyTrailCsv(inv: FundingInvestigationRecord): string {
  const headers = [
    'Stage',
    'Sender',
    'Sender Address',
    'Receiver',
    'Receiver Address',
    'Amount (Major)',
    'Currency',
    'Date',
    'Tx Hash',
    'Provenance',
    'Evidence Source',
    'Notes',
  ];
  const rows = inv.edges.map((e) => {
    const major = (Number(BigInt(e.amountMinor || '0')) / 100).toFixed(2);
    return [
      e.stage,
      e.senderLabel,
      e.senderAddress,
      e.receiverLabel,
      e.receiverAddress,
      major,
      e.currency,
      e.txDate,
      e.txHash,
      e.provenance,
      e.evidenceSource || 'Manual entry',
      e.evidenceNote,
    ]
      .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
      .join(',');
  });
  return [headers.join(','), ...rows].join('\n');
}

/* ============================================================================
 * Feature 2: Dependency Rescue Radar — Parser & Explainable Criticality Scorer
 * ============================================================================ */
export const DEFAULT_CRITICALITY_WEIGHTS: CriticalityWeights = {
  downstreamImpact: 35,
  maintenanceHealth: 25,
  maintainerConcentration: 15,
  securityReliability: 15,
  fundingAvailability: 10,
};

export interface ParsedDependencyEntry {
  packageName: string;
  version: string;
  ecosystem: PackageEcosystem;
  isDirect: boolean;
  parentPackage: string;
}

export function parseDependencyManifest(
  rawContent: string,
  ecosystem: PackageEcosystem,
  rootProjectName: string
): { entries: ParsedDependencyEntry[]; edges: DependencyEdgeRecord[]; notes: string[] } {
  const entries: ParsedDependencyEntry[] = [];
  const edges: DependencyEdgeRecord[] = [];
  const notes: string[] = [];
  const seenKey = new Set<string>();

  const addEntry = (
    pkg: string,
    version: string,
    isDirect: boolean,
    parent: string,
    eco: PackageEcosystem = ecosystem
  ) => {
    const name = pkg.trim();
    if (!name || name === rootProjectName) return;
    const key = `${eco}:${name}`;
    edges.push({ source: parent, target: name });
    if (!seenKey.has(key)) {
      seenKey.add(key);
      entries.push({
        packageName: name,
        version: version.trim() || 'unspecified',
        ecosystem: eco,
        isDirect,
        parentPackage: parent,
      });
    }
  };

  const trimmed = rawContent.trim();
  if (!trimmed) {
    return { entries, edges, notes: ['Empty manifest input.'] };
  }

  // Attempt JSON parsing (package.json or package-lock.json)
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed) as Record<string, unknown>;
      const directDeps = {
        ...((json.dependencies as Record<string, unknown>) || {}),
        ...((json.devDependencies as Record<string, unknown>) || {}),
      };

      // package-lock.json v2/v3 ("packages")
      if (json.packages && typeof json.packages === 'object') {
        const packagesObj = json.packages as Record<string, Record<string, unknown>>;
        const rootPkg = packagesObj[''] || {};
        const rootDirect = {
          ...((rootPkg.dependencies as Record<string, string>) || {}),
          ...((rootPkg.devDependencies as Record<string, string>) || {}),
        };
        for (const [depName, ver] of Object.entries(rootDirect)) {
          addEntry(depName, String(ver), true, rootProjectName, 'npm');
        }
        for (const [pkgPath, meta] of Object.entries(packagesObj)) {
          if (!pkgPath) continue;
          const cleanName = pkgPath.replace(/^.*node_modules\//, '');
          const isDirect = Boolean(rootDirect[cleanName]) && !pkgPath.includes('node_modules/', pkgPath.indexOf('node_modules/') + 1);
          addEntry(cleanName, String(meta.version || ''), isDirect, isDirect ? rootProjectName : cleanName, 'npm');
          const subDeps = (meta.dependencies as Record<string, string>) || {};
          for (const subName of Object.keys(subDeps)) {
            edges.push({ source: cleanName, target: subName });
          }
        }
        notes.push(`Parsed npm lockfile v2/v3 (${entries.length} packages).`);
      } else {
        for (const [depName, ver] of Object.entries(directDeps)) {
          if (typeof ver === 'string') {
            addEntry(depName, ver, true, rootProjectName, 'npm');
          } else if (ver && typeof ver === 'object') {
            const meta = ver as Record<string, unknown>;
            addEntry(depName, String(meta.version || ''), true, rootProjectName, 'npm');
          }
        }
        notes.push(`Parsed JSON manifest (${entries.length} direct dependencies).`);
      }
      return { entries: entries.slice(0, 80), edges: edges.slice(0, 200), notes };
    } catch {
      notes.push('JSON parse failed; falling back to line-by-line parser.');
    }
  }

  // Line-based manifest formats (requirements.txt, Cargo.toml, go.mod, manual lines)
  const lines = trimmed.split(/\r?\n/);
  let inCargoDeps = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    if (line.startsWith('[')) {
      inCargoDeps = /\[(.*dependencies.*)\]/i.test(line);
      continue;
    }

    if (ecosystem === 'Cargo' && inCargoDeps && line.includes('=')) {
      const [k, v] = line.split('=', 2);
      const cleanVer = v.replace(/["'{}]/g, '').trim();
      addEntry(k.trim(), cleanVer, true, rootProjectName, 'Cargo');
      continue;
    }

    if (ecosystem === 'Go') {
      const cleaned = line.replace(/^require\s+/, '').replace(/[()]/g, '').trim();
      if (!cleaned || cleaned.startsWith('module ') || cleaned.startsWith('go ')) continue;
      const parts = cleaned.split(/\s+/);
      if (parts.length >= 1 && parts[0].includes('/')) {
        addEntry(parts[0], parts[1] || 'unspecified', !line.includes('// indirect'), rootProjectName, 'Go');
      }
      continue;
    }

    // PyPI requirements.txt or manual lines ("lodash@4.17.21", "requests==2.31.0", "express")
    const cleaned = line.split(';')[0].trim();
    const match = cleaned.match(/^([a-zA-Z0-9._/@-]+?)(?:==|>=|<=|~=|\^|@|:|\s+)?([0-9][^\s,]*)?$/);
    if (match && match[1]) {
      addEntry(match[1].replace(/@$/, ''), match[2] || 'unspecified', true, rootProjectName, ecosystem);
    }
  }

  notes.push(`Parsed ${entries.length} package(s) from ${ecosystem} text input.`);
  return { entries: entries.slice(0, 80), edges: edges.slice(0, 200), notes };
}

/**
 * Computes explainable Criticality Score strictly from available evidence fields.
 * Unavailable funding info does NOT count as proof of underfunding.
 */
export function evaluateDependencyNode(
  input: Omit<
    DependencyNodeRecord,
    'criticalityScore' | 'radarTier' | 'factorBreakdown' | 'reasons' | 'missingFields' | 'fundingGapMinor'
  >,
  weights: CriticalityWeights = DEFAULT_CRITICALITY_WEIGHTS
): DependencyNodeRecord {
  const missingFields: string[] = [];
  const reasons: string[] = [];

  // 1. Downstream Impact (35%)
  let downstreamScore: number | null = null;
  if (input.downstreamDependents !== null && input.downstreamDependents !== undefined) {
    const deps = Math.max(0, input.downstreamDependents);
    downstreamScore = Math.min(100, Math.round(Math.log10(deps + 1) * 28));
    if (deps >= 1000) {
      reasons.push(`High ecosystem reach (${deps.toLocaleString()} known downstream dependents).`);
    }
  } else {
    missingFields.push('Downstream dependents count');
  }

  // 2. Maintenance Health (25%) — higher score indicates higher maintenance risk/urgency
  let maintenanceRiskScore: number | null = null;
  if (input.lastReleaseAt) {
    const ageDays = Math.max(0, (Date.now() - Date.parse(input.lastReleaseAt)) / (1000 * 60 * 60 * 24));
    if (ageDays > 730) {
      maintenanceRiskScore = 88;
      reasons.push(`Last recorded release was over ${Math.floor(ageDays / 365)} year(s) ago.`);
    } else if (ageDays > 365) {
      maintenanceRiskScore = 62;
      reasons.push('No release recorded in the past 12 months.');
    } else {
      maintenanceRiskScore = 24;
    }
  } else {
    missingFields.push('Last release date');
  }

  // 3. Maintainer Concentration (15%)
  let concentrationScore: number | null = null;
  if (input.maintainerCount !== null && input.maintainerCount !== undefined) {
    if (input.maintainerCount <= 1) {
      concentrationScore = 90;
      reasons.push('Single verified maintainer concentration (bus factor risk).');
    } else if (input.maintainerCount <= 3) {
      concentrationScore = 60;
      reasons.push(`Small maintainer team (${input.maintainerCount} verified).`);
    } else {
      concentrationScore = 20;
    }
  } else {
    missingFields.push('Maintainer concentration');
  }

  // 4. Security & Reliability (15%)
  let securityRiskScore: number | null = null;
  if (input.advisories) {
    if (input.advisories.length >= 3) {
      securityRiskScore = 95;
      reasons.push(`${input.advisories.length} known OSV security advisories recorded.`);
    } else if (input.advisories.length >= 1) {
      securityRiskScore = 70;
      reasons.push(`${input.advisories.length} known OSV security advisory recorded.`);
    } else {
      securityRiskScore = 15;
    }
  } else {
    missingFields.push('Security advisory check');
  }

  // 5. Funding Availability / Verified Gap (10%)
  const target = BigInt(input.fundingTargetMinor || '0');
  const confirmed = BigInt(input.knownConfirmedFundingMinor || '0');
  const fundingGap = target > confirmed ? target - confirmed : 0n;

  let fundingNeedScore: number | null = null;
  if (target > 0n) {
    const gapRatio = Number(fundingGap) / Number(target);
    fundingNeedScore = Math.round(gapRatio * 100);
    if (fundingGap > 0n) {
      reasons.push('Documented manual funding gap relative to target.');
    }
  } else {
    missingFields.push('Confirmed funding & target ledger (unavailable — not treated as underfunded)');
  }

  // Weighted aggregation strictly over AVAILABLE evidence factors
  const components: Array<{ score: number | null; weight: number }> = [
    { score: downstreamScore, weight: weights.downstreamImpact },
    { score: maintenanceRiskScore, weight: weights.maintenanceHealth },
    { score: concentrationScore, weight: weights.maintainerConcentration },
    { score: securityRiskScore, weight: weights.securityReliability },
    { score: fundingNeedScore, weight: weights.fundingAvailability },
  ];

  const available = components.filter((c) => c.score !== null) as Array<{ score: number; weight: number }>;
  const availableWeight = available.reduce((s, c) => s + c.weight, 0);

  let criticalityScore: number | null = null;
  let radarTier: RescueRadarTier = 'INSUFFICIENT DATA';

  if (available.length >= 2 && availableWeight > 0) {
    const weightedSum = available.reduce((s, c) => s + c.score * c.weight, 0);
    criticalityScore = Math.round((weightedSum / availableWeight) * 10) / 10;

    if (criticalityScore >= 75) radarTier = 'CRITICAL';
    else if (criticalityScore >= 55) radarTier = 'HIGH';
    else if (criticalityScore >= 35) radarTier = 'MODERATE';
    else radarTier = 'LOW';
  } else if (available.length === 1 && available[0].score >= 70 && input.advisories.length > 0) {
    criticalityScore = available[0].score;
    radarTier = 'HIGH';
  } else {
    reasons.push('Insufficient external or manual evidence to assign a composite criticality score.');
  }

  return {
    ...input,
    fundingGapMinor: fundingGap.toString(),
    criticalityScore,
    radarTier,
    factorBreakdown: {
      downstreamImpact: downstreamScore,
      maintenanceHealth: maintenanceRiskScore,
      maintainerConcentration: concentrationScore,
      securityReliability: securityRiskScore,
      fundingAvailability: fundingNeedScore,
    },
    reasons,
    missingFields,
  };
}

export function buildDependencyRescueCsv(inv: DependencyInvestigationRecord): string {
  const headers = [
    'Package',
    'Ecosystem',
    'Version',
    'Direct',
    'Radar Tier',
    'Criticality Score',
    'Downstream Dependents',
    'Known Advisories',
    'Funding Target (Major)',
    'Confirmed Funding (Major)',
    'Funding Gap (Major)',
    'Evidence Source',
    'Retrieved At',
    'Reasons',
  ];
  const rows = inv.nodes.map((n) =>
    [
      n.packageName,
      n.ecosystem,
      n.version,
      n.isDirect ? 'Direct' : 'Transitive',
      n.radarTier,
      n.criticalityScore !== null ? n.criticalityScore.toFixed(1) : 'INSUFFICIENT DATA',
      n.downstreamDependents !== null ? String(n.downstreamDependents) : 'Unavailable',
      String(n.advisories.length),
      (Number(BigInt(n.fundingTargetMinor || '0')) / 100).toFixed(2),
      (Number(BigInt(n.knownConfirmedFundingMinor || '0')) / 100).toFixed(2),
      (Number(BigInt(n.fundingGapMinor || '0')) / 100).toFixed(2),
      n.evidenceSource,
      n.retrievedAt || 'Manual',
      n.reasons.join(' | '),
    ]
      .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

/* ============================================================================
 * Feature 3: What If? Ecosystem Failure Simulator (Pure Read-Only Modeling)
 * ============================================================================ */
export function runWhatIfSimulation(
  project: ProjectRecord,
  organisations: OrganisationRecord[],
  developers: DeveloperRecord[],
  latestDepInv: DependencyInvestigationRecord | null,
  assumptions: WhatIfAssumptions
): { baseline: WhatIfMetricsSnapshot; simulated: WhatIfMetricsSnapshot } {
  const baseFunding = BigInt(project.totalFundingMinor || '0');
  const reductionPct = Math.max(0, Math.min(100, Number(assumptions.fundingReductionPercent || 0)));
  const remainingFunding = (baseFunding * BigInt(Math.round((100 - reductionPct) * 100))) / 10_000n;
  const minPayout = BigInt(assumptions.minimumPayoutMinor || '0');

  const baselineCalc = calculateDistribution(project, organisations, developers);

  const removedOrgSet = new Set(assumptions.removedOrganisationIds);
  const removedDevSet = new Set(assumptions.removedDeveloperIds);

  const activeOrgs = organisations.filter((o) => !removedOrgSet.has(o.id));
  const activeDevs = developers.filter(
    (d) => !removedOrgSet.has(d.organisationId) && !removedDevSet.has(d.id)
  );

  const simulatedCalc = calculateDistribution(project, activeOrgs, activeDevs, {
    overrideTotalFundingMinor: remainingFunding,
  });

  const deps = latestDepInv?.nodes || [];
  const edges = latestDepInv?.edges || [];
  const failedDep = assumptions.failedDependencyName?.trim() || '';

  // BFS transitive impact if a dependency is flagged unmaintained
  const affectedDeps = new Set<string>();
  if (failedDep) {
    affectedDeps.add(failedDep);
    let added = true;
    while (added) {
      added = false;
      for (const edge of edges) {
        if (affectedDeps.has(edge.target) && !affectedDeps.has(edge.source)) {
          affectedDeps.add(edge.source);
          added = true;
        }
      }
    }
  }

  const baseRisks: string[] = [];
  if (developers.length === 0) baseRisks.push('No contributors recorded in baseline.');
  const criticalDeps = deps.filter((d) => d.radarTier === 'CRITICAL');
  if (criticalDeps.length > 0) {
    baseRisks.push(`${criticalDeps.length} critical dependency node(s) flagged on Rescue Radar.`);
  }

  const simRisks: string[] = [];
  if (reductionPct > 0) {
    simRisks.push(`Simulated ${reductionPct}% budget contraction reduces distributable treasury.`);
  }
  if (removedOrgSet.size > 0) {
    simRisks.push(`${removedOrgSet.size} organisation(s) hypothetically withdrawn from project.`);
  }
  if (removedDevSet.size > 0) {
    simRisks.push(`${removedDevSet.size} key developer(s) hypothetically unavailable.`);
  }
  if (failedDep) {
    simRisks.push(`Modeled maintenance interruption on "${failedDep}" exposes ${affectedDeps.size} connected node(s).`);
  }

  const simOrgAllocMap = new Map(
    simulatedCalc.organisationAllocations.map((o) => [o.organisationId, o])
  );
  const simDevAllocMap = new Map(
    simulatedCalc.developerAllocations.map((d) => [d.developerId, d])
  );

  let belowMinCount = 0;
  const simDevImpacts = baselineCalc.developerAllocations.map((baseDev) => {
    const isRemoved =
      removedOrgSet.has(baseDev.organisationId) || removedDevSet.has(baseDev.developerId);
    const simLine = simDevAllocMap.get(baseDev.developerId);
    const simPayout = isRemoved ? '0' : simLine?.allocationAccountingMinor || '0';
    const belowMin = !isRemoved && minPayout > 0n && BigInt(simPayout) < minPayout;
    if (belowMin) belowMinCount += 1;
    return {
      developerId: baseDev.developerId,
      developerName: baseDev.fullName,
      organisationName: baseDev.organisationName,
      baselineSharePercent: baseDev.sharePercentage,
      simulatedSharePercent: isRemoved ? 0 : simLine?.sharePercentage || 0,
      baselinePayoutMinor: baseDev.allocationAccountingMinor,
      simulatedPayoutMinor: simPayout,
      status: isRemoved
        ? ('UNAVAILABLE' as const)
        : belowMin
        ? ('BELOW_MINIMUM' as const)
        : ('ACTIVE' as const),
    };
  });

  if (belowMinCount > 0) {
    simRisks.push(`${belowMinCount} active developer(s) drop below configured minimum payout threshold.`);
  }

  const orgImpacts = baselineCalc.organisationAllocations.map((baseOrg) => {
    const isRemoved = removedOrgSet.has(baseOrg.organisationId);
    const simLine = simOrgAllocMap.get(baseOrg.organisationId);
    const hasRemovedDev = developers.some(
      (d) => d.organisationId === baseOrg.organisationId && removedDevSet.has(d.id)
    );
    return {
      organisationId: baseOrg.organisationId,
      organisationName: baseOrg.organisationName,
      baselineScore: baseOrg.totalScore,
      simulatedScore: isRemoved ? 0 : simLine?.totalScore || 0,
      baselineAllocationMinor: baseOrg.allocationAccountingMinor,
      simulatedAllocationMinor: isRemoved ? '0' : simLine?.allocationAccountingMinor || '0',
      status: isRemoved
        ? ('UNAVAILABLE' as const)
        : hasRemovedDev || failedDep
        ? ('DIRECTLY_AFFECTED' as const)
        : ('ACTIVE' as const),
    };
  });

  const baseline: WhatIfMetricsSnapshot = {
    totalFundingMinor: baseFunding.toString(),
    remainingFundingMinor: baseFunding.toString(),
    organisationCount: organisations.length,
    activeOrganisationCount: organisations.length,
    developerCount: developers.length,
    activeDeveloperCount: developers.length,
    totalContributionScore: baselineCalc.totalScore,
    remainingContributionScore: baselineCalc.totalScore,
    dependencyCount: deps.length,
    affectedDependencyCount: 0,
    belowMinimumPayoutCount: 0,
    riskIndicators: baseRisks,
    organisationImpacts: orgImpacts.map((o) => ({
      ...o,
      simulatedScore: o.baselineScore,
      simulatedAllocationMinor: o.baselineAllocationMinor,
      status: 'ACTIVE',
    })),
    developerWorkloadChanges: simDevImpacts.map((d) => ({
      ...d,
      simulatedSharePercent: d.baselineSharePercent,
      simulatedPayoutMinor: d.baselinePayoutMinor,
      status: 'ACTIVE',
    })),
  };

  const simulated: WhatIfMetricsSnapshot = {
    totalFundingMinor: baseFunding.toString(),
    remainingFundingMinor: remainingFunding.toString(),
    organisationCount: organisations.length,
    activeOrganisationCount: activeOrgs.length,
    developerCount: developers.length,
    activeDeveloperCount: activeDevs.length,
    totalContributionScore: baselineCalc.totalScore,
    remainingContributionScore: simulatedCalc.totalScore,
    dependencyCount: deps.length,
    affectedDependencyCount: affectedDeps.size,
    belowMinimumPayoutCount: belowMinCount,
    riskIndicators: simRisks,
    organisationImpacts: orgImpacts,
    developerWorkloadChanges: simDevImpacts,
  };

  return { baseline, simulated };
}
