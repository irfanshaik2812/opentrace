import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Castle,
  CheckCircle2,
  Clock,
  Coins,
  Sparkles,
  Users,
} from 'lucide-react';
import { formatAccountingMinor } from '../lib/distributionEngine';
import type {
  AutoDistributionRecord,
  DeveloperRecord,
  OrganisationRecord,
  ProjectRecord,
} from '../types';

interface AutoDistributionViewProps {
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  developers: DeveloperRecord[];
  autoDistributions: AutoDistributionRecord[];
  onRunAutoDistribute: () => Promise<AutoDistributionRecord>;
  onGoToSetup: () => void;
  onGoToOrgs: () => void;
  onGoToDevelopers: () => void;
  onGoToGraph: () => void;
}

export function AutoDistributionView({
  project,
  organisations,
  developers,
  autoDistributions,
  onRunAutoDistribute,
  onGoToSetup,
  onGoToOrgs,
  onGoToDevelopers,
  onGoToGraph,
}: AutoDistributionViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(autoDistributions[0]?.distributionId || '');

  if (!project) {
    return (
      <div className="coc-parchment rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto my-6">
        <h2 className="font-display font-extrabold text-xl text-[#3D2212]">Create Your Project First</h2>
        <p className="text-sm text-[#57341F]">
          Set up your open-source project and total INR treasury before running Auto Distribute Funds.
        </p>
        <button
          type="button"
          onClick={onGoToSetup}
          className="coc-btn-green px-6 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
        >
          Go to Projects
        </button>
      </div>
    );
  }

  const activeRecord =
    autoDistributions.find((r) => r.distributionId === selectedId) || autoDistributions[0] || null;

  const totalEnteredScore = developers.reduce((sum, d) => sum + d.contributionScore, 0);
  const canRun = organisations.length > 0 && developers.length > 0 && totalEnteredScore > 0;

  const handleAutoDistribute = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await onRunAutoDistribute();
      setSelectedId(created.distributionId);
      setNotice(
        `Auto Distribution #${autoDistributions.length + 1} generated and saved (${formatAccountingMinor(
          created.totalAllocatedMinor,
          created.accountingCurrency
        )} allocated across ${created.developerAllocations.length} developers).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate auto distribution.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Prominent One-Click Action */}
      <div className="coc-parchment rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="text-xs font-extrabold text-[#793EB9] uppercase tracking-wider">
            Instant Contribution-Based Allocation · No MetaMask Required
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#3D2212]">
            Auto Distribution
          </h1>
          <p className="text-sm text-[#57341F]">
            Automatically calculates every developer&apos;s proportional share of{' '}
            <strong className="text-[#1E4610]">
              {formatAccountingMinor(project.totalFundingMinor, project.accountingCurrency)}
            </strong>{' '}
            and rolls up totals per participating organisation—without connecting MetaMask or submitting blockchain
            transactions.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2 shrink-0">
          <button
            type="button"
            disabled={busy || !canRun}
            onClick={handleAutoDistribute}
            className="coc-btn-green px-7 py-4 rounded-2xl font-display font-extrabold text-sm sm:text-base cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <Sparkles className="w-5 h-5" />
            <span>{busy ? 'CALCULATING TREASURY...' : 'AUTO DISTRIBUTE FUNDS'}</span>
          </button>
          <span className="text-[11px] font-bold text-[#57341F]">
            {organisations.length} Orgs · {developers.length} Devs · Score Total {totalEnteredScore.toFixed(1)}
          </span>
        </div>
      </div>

      {/* Helpful Guidance When Orgs/Devs Not Yet Entered */}
      {!canRun && (
        <div className="coc-gold-frame rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-xs text-[#3D2212]">
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div>
              <div className="font-display font-extrabold text-sm">Add Organisations & Scored Developers First</div>
              <p className="text-[#57341F] mt-0.5">
                Auto Distribution uses your already-entered organisations and developer contribution scores. Enter at
                least one organisation and developer with a non-zero score to run one-click allocation.
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button type="button" onClick={onGoToOrgs} className="coc-btn-gold px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer">
              Organisations
            </button>
            <button type="button" onClick={onGoToDevelopers} className="coc-btn-elixir px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer">
              Developers
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-red-50 border-2 border-red-400 px-4 py-3 text-xs font-bold text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-500 px-4 py-3 text-xs font-bold text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={onGoToGraph} className="underline font-extrabold cursor-pointer">
            Inspect Contribution Graph
          </button>
        </div>
      )}

      {/* Formula Info Banner */}
      <div className="coc-elixir-card rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-bold text-[#49316C]">
          <Calculator className="w-4 h-4 shrink-0" />
          <span>
            Formula: Developer Allocation = Total Distributable Fund × (Developer Score ÷ Sum of All Scores) ·
            Organisation Total = Sum of Its Developers
          </span>
        </div>
        <span className="font-mono font-extrabold text-[#49316C]">Exact Paise Precision</span>
      </div>

      {activeRecord ? (
        <>
          {/* Distinction Banner: Allocated Record vs On-Chain Transfer */}
          <div className="coc-stone-panel rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-[#2B1A0E]">
              Record Status: <span className="text-[#793EB9] font-extrabold">{activeRecord.allocationStatus}</span> —
              This saved allocation record determines fair shares off-chain and does not pretend money has been paid on
              blockchain.
            </div>
            <div className="font-mono text-[11px] font-bold text-[#3B424C]">
              ID: {activeRecord.distributionId.slice(0, 8)}… · Saved {new Date(activeRecord.createdAt).toLocaleString()}
            </div>
          </div>

          {/* Summary Financial Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="coc-gold-frame rounded-2xl p-4">
              <div className="text-xs font-extrabold text-[#78350F]">Project Funding Amount</div>
              <div className="font-mono font-extrabold text-xl text-[#3D2212] tabular-nums mt-1">
                {formatAccountingMinor(activeRecord.totalFundingMinor, activeRecord.accountingCurrency)}
              </div>
            </div>
            <div className="coc-parchment rounded-2xl p-4">
              <div className="text-xs font-extrabold text-[#1E4610]">Total Allocated Amount</div>
              <div className="font-mono font-extrabold text-xl text-[#1E4610] tabular-nums mt-1">
                {formatAccountingMinor(activeRecord.totalAllocatedMinor, activeRecord.accountingCurrency)}
              </div>
            </div>
            <div className="coc-stone-panel rounded-2xl p-4">
              <div className="text-xs font-extrabold text-[#10496B]">Remaining Balance</div>
              <div className="font-mono font-extrabold text-xl text-[#10496B] tabular-nums mt-1">
                {formatAccountingMinor(activeRecord.remainingBalanceMinor, activeRecord.accountingCurrency)}
              </div>
            </div>
            <div className="coc-elixir-card rounded-2xl p-4">
              <div className="text-xs font-extrabold text-[#49316C]">Combined Village Score</div>
              <div className="font-mono font-extrabold text-xl text-[#49316C] tabular-nums mt-1">
                {activeRecord.totalContributionScore.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Visual Charts Across Organisations & Developers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="coc-parchment rounded-3xl p-6 space-y-4">
              <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
                <Castle className="w-5 h-5 text-[#B45309]" />
                <span>Organisation Funding Distribution Chart</span>
              </h2>
              <div className="space-y-3">
                {[...activeRecord.organisationAllocations]
                  .sort((a, b) => Number(b.allocationAccountingMinor) - Number(a.allocationAccountingMinor))
                  .map((org) => (
                    <div key={org.organisationId} className="space-y-1 text-xs">
                      <div className="flex justify-between font-bold text-[#3D2212]">
                        <span>
                          {org.organisationName} ({org.developerCount} devs · Score {org.totalScore.toFixed(1)})
                        </span>
                        <span className="font-mono font-extrabold text-[#1E4610] tabular-nums">
                          {formatAccountingMinor(org.allocationAccountingMinor, activeRecord.accountingCurrency)} (
                          {org.sharePercentage.toFixed(2)}%)
                        </span>
                      </div>
                      <div className="h-4 rounded-full bg-[#E5D3B3] border-2 border-[#8B542C] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#F5BD37] to-[#D97706]"
                          style={{ width: `${Math.max(2, Math.min(100, org.sharePercentage))}%` }}
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className="coc-parchment rounded-3xl p-6 space-y-4">
              <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#793EB9]" />
                <span>Developer Funding Share Chart</span>
              </h2>
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {[...activeRecord.developerAllocations]
                  .sort((a, b) => Number(b.allocatedAmountMinor) - Number(a.allocatedAmountMinor))
                  .map((dev) => (
                    <div key={dev.developerId} className="space-y-1 text-xs">
                      <div className="flex justify-between font-bold text-[#3D2212]">
                        <span className="truncate pr-2">
                          {dev.developerName} <span className="text-[#57341F] font-semibold">({dev.organisationName})</span>
                        </span>
                        <span className="font-mono font-extrabold text-[#49316C] tabular-nums shrink-0">
                          {formatAccountingMinor(dev.allocatedAmountMinor, activeRecord.accountingCurrency)} (
                          {dev.sharePercentage.toFixed(2)}%)
                        </span>
                      </div>
                      <div className="h-3.5 rounded-full bg-[#EFE7FA] border border-[#7E22CE] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#9D65D7] to-[#4EA52C]"
                          style={{ width: `${Math.max(2, Math.min(100, dev.sharePercentage))}%` }}
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {/* Complete Developer Breakdown Table */}
          <div className="coc-parchment rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
                <Users className="w-5 h-5 text-[#1E4610]" />
                <span>Developer-Wise Allocation Breakdown</span>
              </h2>
              <span className="text-xs font-extrabold text-[#78350F] flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" /> Allocated Off-Chain Record
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#C89D66] text-[#57341F]">
                    <th className="py-2 pr-3 font-extrabold">Developer</th>
                    <th className="py-2 pr-3 font-extrabold">Organisation</th>
                    <th className="py-2 pr-3 font-extrabold">Level</th>
                    <th className="py-2 pr-3 font-extrabold text-right">Score</th>
                    <th className="py-2 pr-3 font-extrabold text-right">Funding Share (%)</th>
                    <th className="py-2 pr-3 font-extrabold text-right">Allocated Amount</th>
                    <th className="py-2 font-extrabold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C89D66]/40">
                  {activeRecord.developerAllocations.map((dev) => (
                    <tr key={dev.developerId}>
                      <td className="py-2.5 pr-3 font-extrabold text-[#3D2212]">{dev.developerName}</td>
                      <td className="py-2.5 pr-3 font-semibold text-[#57341F]">{dev.organisationName}</td>
                      <td className="py-2.5 pr-3 font-semibold">{dev.contributionLevel}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{dev.contributionScore.toFixed(2)}</td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold text-[#49316C] tabular-nums">
                        {dev.sharePercentage.toFixed(2)}%
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-extrabold text-[#1E4610] tabular-nums">
                        {formatAccountingMinor(dev.allocatedAmountMinor, activeRecord.accountingCurrency)}
                      </td>
                      <td className="py-2.5 font-bold text-[#793EB9]">Allocated</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Saved Auto Distribution Snapshot History */}
          <div className="coc-parchment rounded-3xl p-6 space-y-3">
            <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#8B542C]" />
              <span>Saved Auto Distribution Records ({autoDistributions.length})</span>
            </h2>
            <p className="text-xs text-[#57341F]">
              Every run creates a preserved record so you can compare previous allocations whenever scores or funding
              inputs change. Click any record below to view its full snapshot.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {autoDistributions.map((rec, idx) => {
                const isSelected = rec.distributionId === activeRecord.distributionId;
                return (
                  <button
                    key={rec.distributionId}
                    type="button"
                    onClick={() => setSelectedId(rec.distributionId)}
                    className={`text-left rounded-2xl p-4 cursor-pointer transition-all ${
                      isSelected ? 'coc-gold-frame' : 'bg-white/90 border-2 border-[#C89D66] hover:bg-amber-50'
                    }`}
                  >
                    <div className="flex items-center justify-between font-display font-extrabold text-[#3D2212]">
                      <span>Snapshot #{autoDistributions.length - idx}</span>
                      <span className="font-mono text-[#1E4610] tabular-nums">
                        {formatAccountingMinor(rec.totalAllocatedMinor, rec.accountingCurrency)}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#57341F] mt-1">
                      ID: {rec.distributionId.slice(0, 8)}… · {rec.developerAllocations.length} devs
                    </div>
                    <div className="text-[11px] text-[#57341F] mt-0.5">
                      {new Date(rec.createdAt).toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="coc-parchment rounded-3xl p-8 text-center space-y-3">
          <Coins className="w-10 h-10 text-[#B45309] mx-auto" />
          <h2 className="font-display font-extrabold text-lg text-[#3D2212]">No Auto Distribution Run Yet</h2>
          <p className="text-xs sm:text-sm text-[#57341F] max-w-md mx-auto">
            Click <strong>AUTO DISTRIBUTE FUNDS</strong> above to calculate and save every developer and
            organisation allocation immediately—without needing MetaMask.
          </p>
        </div>
      )}
    </div>
  );
}
