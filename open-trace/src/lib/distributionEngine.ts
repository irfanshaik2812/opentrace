import { isAddress, keccak256, toUtf8Bytes } from 'ethers';
import type {
  AccountingCurrency,
  ContributionLevel,
  DeveloperAllocationLine,
  DeveloperRecord,
  DistributionManifest,
  OrganisationAllocationLine,
  OrganisationRecord,
  ProjectRecord,
  ScoringWeights,
} from '../types.ts';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  workQuantity: 30,
  quality: 30,
  technicalImpact: 40,
  complexity: 0,
  consistency: 0,
};

export function normalizeContributionLevel(raw: unknown): ContributionLevel {
  const s = String(raw || '').toUpperCase();
  if (s.includes('MODERATE')) return 'MODERATE';
  if (s.includes('LIMITED')) return 'LIMITED';
  return 'ACTIVE';
}

export function getCurrencyDecimals(_currency: AccountingCurrency): number {
  return 2; // INR -> paise (100), USD/EUR -> cents (100)
}

export function formatAccountingMinor(minorStr: string | bigint, currency: AccountingCurrency): string {
  const minor = typeof minorStr === 'bigint' ? minorStr : BigInt(minorStr || '0');
  const sign = minor < 0n ? '-' : '';
  const abs = minor < 0n ? -minor : minor;
  const major = abs / 100n;
  const frac = abs % 100n;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : '€';
  const majorStr = Number(major).toLocaleString(locale);
  if (frac === 0n) {
    return `${sign}${symbol}${majorStr}`;
  }
  return `${sign}${symbol}${majorStr}.${frac.toString().padStart(2, '0')}`;
}

export function parseMajorToMinor(majorInput: string | number, decimals = 2): bigint {
  const str = String(majorInput ?? '0').trim().replace(/,/g, '');
  if (!str || !/^\d+(\.\d+)?$/.test(str)) {
    throw new Error('Amount must be a non-negative numeric value.');
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(paddedFrac || '0');
}

export function formatTokenMinor(minorStr: string | bigint, decimals: number, symbol: string): string {
  const minor = typeof minorStr === 'bigint' ? minorStr : BigInt(minorStr || '0');
  const divisor = 10n ** BigInt(decimals);
  const whole = minor / divisor;
  const frac = minor % divisor;
  const fracStr = frac.toString().padStart(decimals, '0').slice(0, 4).replace(/0+$/, '');
  return `${whole.toLocaleString('en-US')}${fracStr ? `.${fracStr}` : ''} ${symbol}`;
}

export function validateScoringWeights(weights: ScoringWeights): { valid: boolean; total: number; error?: string } {
  const values = [
    weights.workQuantity,
    weights.quality,
    weights.technicalImpact,
    weights.complexity || 0,
    weights.consistency || 0,
  ];
  if (values.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
    return { valid: false, total: 0, error: 'All factor weights must be between 0 and 100.' };
  }
  const total = Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
  if (Math.abs(total - 100) > 0.0001) {
    return { valid: false, total, error: `Scoring weights must add up to 100% (currently ${total}%).` };
  }
  return { valid: true, total };
}

export function calculateDeveloperScore(
  factors: {
    workQuantity: number;
    quality: number;
    technicalImpact: number;
    complexity?: number;
    consistency?: number;
  },
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): number {
  const check = validateScoringWeights(weights);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid scoring weights');
  }
  const vals = [
    factors.workQuantity,
    factors.quality,
    factors.technicalImpact,
    factors.complexity ?? 0,
    factors.consistency ?? 0,
  ];
  if (vals.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
    throw new Error('All contribution scores must be between 0 and 100.');
  }
  const raw =
    (factors.workQuantity * weights.workQuantity +
      factors.quality * weights.quality +
      factors.technicalImpact * weights.technicalImpact +
      (factors.complexity ?? 0) * (weights.complexity || 0) +
      (factors.consistency ?? 0) * (weights.consistency || 0)) /
    100;
  return Math.round(raw * 10000) / 10000;
}

export function convertAccountingMinorToTokenMinor(
  accountingMinor: bigint,
  exchangeRate: number,
  accountingDecimals: number,
  tokenDecimals: number
): bigint {
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new Error('Exchange rate must be greater than zero.');
  }
  const rateScaled = BigInt(Math.round(exchangeRate * 1e8));
  const numerator = accountingMinor * rateScaled * 10n ** BigInt(tokenDecimals);
  const denominator = 10n ** BigInt(accountingDecimals) * 100_000_000n;
  return numerator / denominator;
}

/**
 * Deterministic Largest-Remainder (Hamilton) allocation in integer minor units.
 * Guarantees sum(allocations) === totalToAllocateMinor.
 */
export function allocateWithLargestRemainder(
  totalToAllocateMinor: bigint,
  items: Array<{ id: string; weightScaled: bigint }>
): Map<string, bigint> {
  const result = new Map<string, bigint>();
  if (items.length === 0) return result;

  const totalWeight = items.reduce((acc, item) => acc + item.weightScaled, 0n);
  if (totalWeight <= 0n || totalToAllocateMinor <= 0n) {
    for (const item of items) result.set(item.id, 0n);
    return result;
  }

  const intermediate = items.map((item) => {
    const exactNumerator = totalToAllocateMinor * item.weightScaled;
    const base = exactNumerator / totalWeight;
    const remainder = exactNumerator % totalWeight;
    return { id: item.id, base, remainder };
  });

  const baseSum = intermediate.reduce((acc, row) => acc + row.base, 0n);
  let leftover = totalToAllocateMinor - baseSum;

  const sortedForRemainder = [...intermediate].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    return a.id.localeCompare(b.id);
  });

  for (const row of intermediate) {
    result.set(row.id, row.base);
  }

  let idx = 0;
  while (leftover > 0n && idx < sortedForRemainder.length) {
    const target = sortedForRemainder[idx];
    result.set(target.id, (result.get(target.id) || 0n) + 1n);
    leftover -= 1n;
    idx += 1;
  }

  return result;
}

export interface CalculatedDistributionResult {
  totalScore: number;
  distributableAccountingMinor: bigint;
  distributableTokenMinor: bigint;
  organisationAllocations: OrganisationAllocationLine[];
  developerAllocations: DeveloperAllocationLine[];
  payableCount: number;
  invalidWalletCount: number;
  duplicateWalletCount: number;
}

export function calculateDistribution(
  project: ProjectRecord,
  organisations: OrganisationRecord[],
  developers: DeveloperRecord[],
  options?: { overrideTotalFundingMinor?: bigint }
): CalculatedDistributionResult {
  const weights = project.scoringWeights || DEFAULT_SCORING_WEIGHTS;
  const distributableAccountingMinor = options?.overrideTotalFundingMinor ?? BigInt(project.totalFundingMinor || '0');
  const accountingDecimals = getCurrencyDecimals(project.accountingCurrency);

  const distributableTokenMinor =
    project.settlementMode === 'ERC20_SEPOLIA' && project.exchangeRate > 0
      ? convertAccountingMinorToTokenMinor(
          distributableAccountingMinor,
          project.exchangeRate,
          accountingDecimals,
          project.settlementTokenDecimals
        )
      : 0n;

  const orgMap = new Map(organisations.map((o) => [o.id, o]));

  const scoredDevelopers = developers.map((dev) => {
    const score = calculateDeveloperScore(
      {
        workQuantity: dev.workQuantity,
        quality: dev.quality,
        technicalImpact: dev.technicalImpact,
      },
      weights
    );
    return { dev, score };
  });

  const eligibleDevs = scoredDevelopers.filter((d) => d.score > 0);
  const totalScore = scoredDevelopers.reduce((acc, d) => acc + d.score, 0);

  let accountingMap = new Map<string, bigint>();
  let tokenMap = new Map<string, bigint>();

  if (eligibleDevs.length > 0 && distributableAccountingMinor > 0n) {
    const weightedItems = eligibleDevs.map((d) => ({
      id: d.dev.id,
      weightScaled: BigInt(Math.round(d.score * 10000)),
    }));
    accountingMap = allocateWithLargestRemainder(distributableAccountingMinor, weightedItems);

    if (project.settlementMode === 'ERC20_SEPOLIA' && distributableTokenMinor > 0n) {
      const tokenWeightItems = eligibleDevs.map((d) => ({
        id: d.dev.id,
        weightScaled: accountingMap.get(d.dev.id) || 0n,
      }));
      tokenMap = allocateWithLargestRemainder(distributableTokenMinor, tokenWeightItems);
    }
  }

  const developerAllocations: DeveloperAllocationLine[] = scoredDevelopers.map(({ dev, score }) => {
    const org = orgMap.get(dev.organisationId);
    const allocAcc = accountingMap.get(dev.id) || 0n;
    const allocTok = tokenMap.get(dev.id) || 0n;
    const sharePct =
      distributableAccountingMinor > 0n
        ? Number((allocAcc * 10000n) / distributableAccountingMinor) / 100
        : totalScore > 0
        ? Math.round((score / totalScore) * 10000) / 100
        : 0;

    return {
      developerId: dev.id,
      fullName: dev.fullName,
      organisationId: dev.organisationId,
      organisationName: org?.name || 'Unassigned',
      workDescription: dev.workDescription,
      contributionLevel: normalizeContributionLevel(dev.contributionLevel),
      workQuantity: dev.workQuantity,
      quality: dev.quality,
      technicalImpact: dev.technicalImpact,
      walletAddress: dev.walletAddress,
      contributionScore: score,
      sharePercentage: sharePct,
      allocationAccountingMinor: allocAcc.toString(),
      allocationTokenMinor: allocTok.toString(),
      paymentStatus: 'READY',
      txHash: null,
      paidAt: null,
    };
  });

  const organisationAllocations: OrganisationAllocationLine[] = organisations.map((org) => {
    const orgDevs = developers.filter((d) => d.organisationId === org.id);
    const orgLines = developerAllocations.filter((l) => l.organisationId === org.id);
    const orgScore = orgLines.reduce((acc, l) => acc + l.contributionScore, 0);
    const orgAccMinor = orgLines.reduce((acc, l) => acc + BigInt(l.allocationAccountingMinor), 0n);
    const orgTokMinor = orgLines.reduce((acc, l) => acc + BigInt(l.allocationTokenMinor), 0n);
    const sharePct =
      distributableAccountingMinor > 0n && orgAccMinor > 0n
        ? Number((orgAccMinor * 10000n) / distributableAccountingMinor) / 100
        : totalScore > 0
        ? Math.round((orgScore / totalScore) * 10000) / 100
        : 0;

    return {
      organisationId: org.id,
      organisationName: org.name,
      plannedDeveloperCount: org.plannedDeveloperCount,
      developerCount: orgDevs.length,
      totalScore: Math.round(orgScore * 10000) / 10000,
      sharePercentage: sharePct,
      allocationAccountingMinor: orgAccMinor.toString(),
      allocationTokenMinor: orgTokMinor.toString(),
    };
  });

  const invalidWalletCount = developers.filter(
    (d) => !d.walletAddress.trim() || !isAddress(d.walletAddress.trim())
  ).length;

  const seenWallets = new Set<string>();
  let duplicateWalletCount = 0;
  for (const d of developers) {
    const w = d.walletAddress.trim().toLowerCase();
    if (w) {
      if (seenWallets.has(w)) duplicateWalletCount += 1;
      seenWallets.add(w);
    }
  }

  const payableCount = developerAllocations.filter(
    (d) => BigInt(d.allocationAccountingMinor) > 0n && d.walletAddress.trim() && isAddress(d.walletAddress.trim())
  ).length;

  return {
    totalScore: Math.round(totalScore * 10000) / 10000,
    distributableAccountingMinor,
    distributableTokenMinor,
    organisationAllocations,
    developerAllocations,
    payableCount,
    invalidWalletCount,
    duplicateWalletCount,
  };
}

export function buildCanonicalManifest(
  project: ProjectRecord,
  version: number,
  calc: CalculatedDistributionResult,
  createdAt: string
): { manifest: DistributionManifest; manifestHash: string; onchainDistributionId: string } {
  const recipients = [...calc.developerAllocations]
    .filter((d) => BigInt(d.allocationAccountingMinor) > 0n && isAddress(d.walletAddress.trim()))
    .sort((a, b) => a.developerId.localeCompare(b.developerId))
    .map((d) => ({
      developerId: d.developerId,
      organisationId: d.organisationId,
      walletAddress: d.walletAddress.trim(),
      contributionScore: d.contributionScore,
      allocationAccountingMinor: d.allocationAccountingMinor,
      allocationTokenMinor: d.allocationTokenMinor,
    }));

  const manifest: DistributionManifest = {
    projectId: project.id,
    projectName: project.name,
    version,
    accountingCurrency: project.accountingCurrency,
    distributableAccountingMinor: calc.distributableAccountingMinor.toString(),
    tokenSymbol: project.settlementTokenSymbol,
    tokenAddress: project.settlementTokenAddress,
    tokenDecimals: project.settlementTokenDecimals,
    exchangeRate: project.exchangeRate,
    totalTokenMinor: recipients.reduce((a, r) => a + BigInt(r.allocationTokenMinor), 0n).toString(),
    createdAt,
    recipients,
  };

  const canonicalJson = JSON.stringify(manifest);
  const manifestHash = keccak256(toUtf8Bytes(canonicalJson));
  const onchainDistributionId = keccak256(toUtf8Bytes(`${project.id}:v${version}:${createdAt}`));

  return { manifest, manifestHash, onchainDistributionId };
}
