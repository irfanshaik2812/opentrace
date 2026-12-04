export type NavSection =
  | 'landing'
  | 'dashboard'
  | 'projects'
  | 'organisations'
  | 'developers'
  | 'graph'
  | 'auto-distribute'
  | 'distribute'
  | 'history'
  | 'gemini-investigator'
  | 'money-trail'
  | 'dependency-radar'
  | 'what-if';

export type AccountingCurrency = 'INR' | 'USD' | 'EUR';

export type SettlementMode = 'ERC20_SEPOLIA' | 'OFFCHAIN_ACCOUNTING';

export type ContributionLevel = 'ACTIVE' | 'MODERATE' | 'LIMITED';

export type DeveloperPaymentStatus = 'READY' | 'PENDING' | 'PAID' | 'FAILED';

export interface ScoringWeights {
  workQuantity: number;
  quality: number;
  technicalImpact: number;
  complexity: number;
  consistency: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  fundingOrganisation: string;
  accountingCurrency: AccountingCurrency;
  totalFundingMinor: string; // integer minor units (paise for INR)
  settlementMode: SettlementMode;
  settlementTokenSymbol: string;
  settlementTokenAddress: string;
  settlementTokenDecimals: number;
  exchangeRate: number;
  plannedOrganisationCount: number;
  scoringWeights: ScoringWeights;
  createdAt: string;
  updatedAt: string;
}

export interface OrganisationRecord {
  id: string;
  projectId: string;
  name: string;
  description: string;
  plannedDeveloperCount: number;
  createdAt: string;
}

export interface DeveloperRecord {
  id: string;
  projectId: string;
  organisationId: string;
  fullName: string;
  workDescription: string;
  contributionLevel: ContributionLevel;
  workQuantity: number; // 0-100
  quality: number; // 0-100
  technicalImpact: number; // 0-100
  contributionScore: number; // calculated weighted score 0-100
  walletAddress: string;
  role?: string;
  workHours?: number | null;
  reviewerNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeveloperAllocationLine {
  developerId: string;
  fullName: string;
  organisationId: string;
  organisationName: string;
  workDescription: string;
  contributionLevel: ContributionLevel;
  workQuantity: number;
  quality: number;
  technicalImpact: number;
  walletAddress: string;
  contributionScore: number;
  sharePercentage: number;
  allocationAccountingMinor: string;
  allocationTokenMinor: string;
  paymentStatus: DeveloperPaymentStatus;
  txHash: string | null;
  paidAt: string | null;
}

export interface OrganisationAllocationLine {
  organisationId: string;
  organisationName: string;
  plannedDeveloperCount: number;
  developerCount: number;
  totalScore: number;
  sharePercentage: number;
  allocationAccountingMinor: string;
  allocationTokenMinor: string;
}

export interface DistributionManifest {
  projectId: string;
  projectName: string;
  version: number;
  accountingCurrency: AccountingCurrency;
  distributableAccountingMinor: string;
  tokenSymbol: string;
  tokenAddress: string;
  tokenDecimals: number;
  exchangeRate: number;
  totalTokenMinor: string;
  createdAt: string;
  recipients: Array<{
    developerId: string;
    organisationId: string;
    walletAddress: string;
    contributionScore: number;
    allocationAccountingMinor: string;
    allocationTokenMinor: string;
  }>;
}

export interface DistributionVersionRecord {
  id: string;
  projectId: string;
  version: number;
  onchainDistributionId: string;
  manifest: DistributionManifest;
  manifestHash: string;
  status: 'PREPARED' | 'CREATED_ONCHAIN' | 'FUNDED' | 'APPROVED_ONCHAIN' | 'EXECUTING' | 'COMPLETED' | 'CANCELLED';
  contractAddress: string;
  createdAt: string;
  organisationAllocations: OrganisationAllocationLine[];
  developerAllocations: DeveloperAllocationLine[];
  fundedTokenMinor: string;
}

export interface BlockchainTransactionRecord {
  id: string;
  distributionVersionId: string;
  txType: 'CREATE_DISTRIBUTION' | 'ERC20_APPROVE' | 'FUND_ESCROW' | 'APPROVE_DISTRIBUTION' | 'EXECUTE_PAYOUT' | 'REFUND';
  txHash: string;
  network: 'sepolia';
  chainId: number;
  fromAddress: string;
  toAddress: string;
  developerIds: string[];
  status: 'PENDING' | 'CONFIRMED' | 'FAILED';
  blockNumber: number | null;
  errorMessage: string | null;
  createdAt: string;
  confirmedAt: string | null;
}

export interface AutoDistributionDeveloperItem {
  developerId: string;
  developerName: string;
  organisationId: string;
  organisationName: string;
  contributionLevel: ContributionLevel;
  contributionScore: number;
  sharePercentage: number;
  allocatedAmountMinor: string;
}

export interface AutoDistributionRecord {
  distributionId: string;
  projectId: string;
  projectName: string;
  accountingCurrency: AccountingCurrency;
  totalFundingMinor: string;
  totalAllocatedMinor: string;
  remainingBalanceMinor: string;
  totalContributionScore: number;
  allocationStatus: 'ALLOCATED (NOT YET PAID ON-CHAIN)';
  organisationAllocations: OrganisationAllocationLine[];
  developerAllocations: AutoDistributionDeveloperItem[];
  createdAt: string;
}

/* ---------------- AI Assistant & Voice Types ---------------- */
export interface AIMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  pageContext?: NavSection;
  navigationTarget?: NavSection | null;
  errorText?: string | null;
  createdAt: string;
}

export interface AIConversationRecord {
  id: string;
  title: string;
  projectId: string | null;
  ownerScope: string;
  messages: AIMessageRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface VoiceOption {
  voiceId: string;
  name: string;
  category?: string;
}

export interface VoiceConfigStatus {
  configured: boolean;
  defaultVoiceId: string;
  voices: VoiceOption[];
  missingSecrets: string[];
}

export type VoiceLanguageCode = 'auto' | 'en' | 'te' | 'hi' | 'ta';

export type VoiceFormScope = 'project' | 'organisations' | 'developers' | 'field';

export type VoiceCaptureState = 'READY' | 'LISTENING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

export interface VoiceExtractedProjectData {
  name?: string | null;
  description?: string | null;
  totalFundingMajor?: string | null;
  accountingCurrency?: AccountingCurrency | null;
  fundingOrganisation?: string | null;
  plannedOrganisationCount?: number | null;
}

export interface VoiceExtractedOrganisationItem {
  name: string;
  plannedDeveloperCount?: number | null;
  description?: string | null;
}

export interface VoiceExtractedDeveloperData {
  fullName?: string | null;
  organisationName?: string | null;
  role?: string | null;
  workDescription?: string | null;
  contributionLevel?: ContributionLevel | null;
  workHours?: number | null;
  workQuantity?: number | null;
  quality?: number | null;
  technicalImpact?: number | null;
  walletAddress?: string | null;
  reviewerNotes?: string | null;
}

export interface VoiceExtractResponse {
  originalTranscript: string;
  detectedLanguage?: string;
  formScope: VoiceFormScope;
  fieldValue?: string | null;
  project?: VoiceExtractedProjectData | null;
  organisations?: VoiceExtractedOrganisationItem[];
  developer?: VoiceExtractedDeveloperData | null;
  developers?: VoiceExtractedDeveloperData[];
  clarificationQuestions: string[];
  needsWalletConfirmation?: boolean;
  warnings: string[];
}

/* ---------------- Feature 1: Money Trail Replay ---------------- */
export type ProvenanceCategory =
  | 'ON-CHAIN VERIFIED'
  | 'SOURCE VERIFIED'
  | 'INFERRED'
  | 'UNVERIFIED';

export type TrailStage =
  | 'FOUNDATION_TO_SOURCE'
  | 'SOURCE_TO_TREASURY'
  | 'TREASURY_TO_ORG'
  | 'ORG_TO_DEVELOPER'
  | 'OTHER_ONCHAIN';

export interface MoneyTrailWalletNode {
  id: string;
  role: 'FOUNDATION' | 'SOURCE_WALLET' | 'PROJECT_TREASURY' | 'ORGANISATION' | 'DEVELOPER';
  label: string;
  address: string;
  verifiedEthBalanceWei?: string | null;
}

export interface MoneyTrailEdgeRecord {
  id: string;
  stage: TrailStage;
  fromNodeId: string;
  toNodeId: string;
  senderLabel: string;
  senderAddress: string;
  receiverLabel: string;
  receiverAddress: string;
  amountMinor: string; // integer minor units (2 decimals in accounting currency, or raw token display)
  currency: AccountingCurrency | string;
  tokenSymbol?: string;
  txDate: string;
  txHash: string;
  provenance: ProvenanceCategory;
  evidenceNote: string;
  onchainStatus?: 'CONFIRMED' | 'FAILED' | 'NOT_FOUND' | 'NOT_CHECKED';
  blockNumber?: number | null;
  evidenceSource?: string;
  retrievedAt?: string | null;
}

export interface FundingReconciliationSummary {
  totalFundingReceivedMinor: string;
  totalTransferredOnwardMinor: string;
  totalReachingRecipientsMinor: string;
  trackedRemainingBalanceMinor: string;
  unexplainedDifferenceMinor: string;
  unknownDestinationMinor: string;
  verifiedTreasuryEthBalanceWei: string | null;
  treasuryBalanceCheckedAt: string | null;
  incompleteEvidenceNotes: string[];
}

export interface FundingInvestigationRecord {
  id: string;
  projectId: string | null;
  projectName: string;
  fundingSourceName: string;
  sourceWalletAddress: string;
  treasuryWalletAddress: string;
  accountingCurrency: AccountingCurrency;
  offchainFundingMinor: string;
  fundingDate: string;
  organisationWallets: Array<{
    organisationId: string;
    organisationName: string;
    walletAddress: string;
  }>;
  nodes: MoneyTrailWalletNode[];
  edges: MoneyTrailEdgeRecord[];
  reconciliation: FundingReconciliationSummary;
  createdAt: string;
  updatedAt: string;
}

/* ---------------- Feature 2: Dependency Rescue Radar ---------------- */
export type PackageEcosystem = 'npm' | 'PyPI' | 'Cargo' | 'Go' | 'Maven';

export type RescueRadarTier = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT DATA';

export interface CriticalityWeights {
  downstreamImpact: number; // default 35
  maintenanceHealth: number; // default 25
  maintainerConcentration: number; // default 15
  securityReliability: number; // default 15
  fundingAvailability: number; // default 10
}

export interface DependencyAdvisory {
  id: string;
  summary: string;
  severity?: string;
}

export interface DependencyNodeRecord {
  id: string;
  packageName: string;
  ecosystem: PackageEcosystem;
  version: string;
  isDirect: boolean;
  parentPackage: string;
  downstreamDependents: number | null;
  latestVersion: string | null;
  lastReleaseAt: string | null;
  openIssuesCount: number | null;
  maintainerCount: number | null;
  repositoryUrl: string | null;
  advisories: DependencyAdvisory[];
  fundingTargetMinor: string;
  knownConfirmedFundingMinor: string;
  estimatedFundingMinor: string;
  fundingGapMinor: string;
  criticalityScore: number | null;
  radarTier: RescueRadarTier;
  factorBreakdown: {
    downstreamImpact: number | null;
    maintenanceHealth: number | null;
    maintainerConcentration: number | null;
    securityReliability: number | null;
    fundingAvailability: number | null;
  };
  reasons: string[];
  missingFields: string[];
  evidenceSource: string;
  retrievedAt: string | null;
  alternatives: string[];
}

export interface DependencyEdgeRecord {
  source: string;
  target: string;
}

export interface DependencyInvestigationRecord {
  id: string;
  projectId: string | null;
  projectName: string;
  repositoryUrl: string;
  ecosystem: PackageEcosystem;
  manifestName: string;
  weights: CriticalityWeights;
  nodes: DependencyNodeRecord[];
  edges: DependencyEdgeRecord[];
  parseNotes: string[];
  createdAt: string;
  updatedAt: string;
}

/* ---------------- Feature 3: What If? Ecosystem Simulator ---------------- */
export type WhatIfScenarioType =
  | 'ORG_WITHDRAWS'
  | 'KEY_DEV_LEAVES'
  | 'FUNDING_REDUCTION'
  | 'DEPENDENCY_UNMAINTAINED'
  | 'MULTI_ORG_WITHDRAW';

export interface WhatIfAssumptions {
  scenarioType: WhatIfScenarioType;
  removedOrganisationIds: string[];
  removedDeveloperIds: string[];
  fundingReductionPercent: number;
  minimumPayoutMinor: string;
  failedDependencyName: string;
  failedDependencyEcosystem?: PackageEcosystem;
}

export interface WhatIfMetricsSnapshot {
  totalFundingMinor: string;
  remainingFundingMinor: string;
  organisationCount: number;
  activeOrganisationCount: number;
  developerCount: number;
  activeDeveloperCount: number;
  totalContributionScore: number;
  remainingContributionScore: number;
  dependencyCount: number;
  affectedDependencyCount: number;
  belowMinimumPayoutCount: number;
  riskIndicators: string[];
  organisationImpacts: Array<{
    organisationId: string;
    organisationName: string;
    baselineScore: number;
    simulatedScore: number;
    baselineAllocationMinor: string;
    simulatedAllocationMinor: string;
    status: 'ACTIVE' | 'UNAVAILABLE' | 'DIRECTLY_AFFECTED';
  }>;
  developerWorkloadChanges: Array<{
    developerId: string;
    developerName: string;
    organisationName: string;
    baselineSharePercent: number;
    simulatedSharePercent: number;
    baselinePayoutMinor: string;
    simulatedPayoutMinor: string;
    status: 'ACTIVE' | 'UNAVAILABLE' | 'DIRECTLY_AFFECTED' | 'BELOW_MINIMUM';
  }>;
}

export interface WhatIfScenarioRecord {
  id: string;
  projectId: string;
  scenarioName: string;
  assumptions: WhatIfAssumptions;
  baselineMetrics: WhatIfMetricsSnapshot;
  simulatedMetrics: WhatIfMetricsSnapshot;
  aiExplanation?: string | null;
  createdAt: string;
}

export interface OpenTraceState {
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  developers: DeveloperRecord[];
  distributions: DistributionVersionRecord[];
  autoDistributions: AutoDistributionRecord[];
  transactions: BlockchainTransactionRecord[];
  conversations: AIConversationRecord[];
  moneyTrailInvestigations: FundingInvestigationRecord[];
  dependencyInvestigations: DependencyInvestigationRecord[];
  whatIfScenarios: WhatIfScenarioRecord[];
  settings: {
    distributionContractAddress: string;
    defaultTokenAddress: string;
  };
}
