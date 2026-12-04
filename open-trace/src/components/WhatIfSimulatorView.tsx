import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  GitCompare,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatAccountingMinor, parseMajorToMinor } from '../lib/distributionEngine';
import { runWhatIfSimulation } from '../lib/intelligenceEngine';
import type {
  DependencyInvestigationRecord,
  DeveloperRecord,
  OrganisationRecord,
  ProjectRecord,
  WhatIfAssumptions,
  WhatIfScenarioRecord,
  WhatIfScenarioType,
} from '../types';

interface WhatIfSimulatorViewProps {
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  developers: DeveloperRecord[];
  latestDepInvestigation: DependencyInvestigationRecord | null;
  savedScenarios: WhatIfScenarioRecord[];
  onSaveScenario: (payload: {
    scenarioName: string;
    assumptions: WhatIfAssumptions;
    aiExplanation?: string | null;
  }) => Promise<WhatIfScenarioRecord>;
  onDeleteScenario: (id: string) => Promise<void>;
  onExplainScenario: (payload: {
    scenarioId?: string;
    assumptions: WhatIfAssumptions;
    baseline: WhatIfScenarioRecord['baselineMetrics'];
    simulated: WhatIfScenarioRecord['simulatedMetrics'];
  }) => Promise<string>;
  onGoToSetup: () => void;
}

const SCENARIO_PRESETS: Array<{ type: WhatIfScenarioType; label: string; desc: string }> = [
  { type: 'ORG_WITHDRAWS', label: 'A. Organisation Withdraws', desc: 'Remove one participating organisation' },
  { type: 'KEY_DEV_LEAVES', label: 'B. Key Developer Leaves', desc: 'Simulate unavailability of key contributors' },
  { type: 'FUNDING_REDUCTION', label: 'C. Funding Reduction', desc: 'Reduce treasury by 10–100%' },
  { type: 'DEPENDENCY_UNMAINTAINED', label: 'D. Critical Dependency Stops', desc: 'Model unmaintained library exposure' },
  { type: 'MULTI_ORG_WITHDRAW', label: 'E. Multiple Organisations Exit', desc: 'Select multiple guilds leaving together' },
];

export function WhatIfSimulatorView({
  project,
  organisations,
  developers,
  latestDepInvestigation,
  savedScenarios,
  onSaveScenario,
  onDeleteScenario,
  onExplainScenario,
  onGoToSetup,
}: WhatIfSimulatorViewProps) {
  const [scenarioType, setScenarioType] = useState<WhatIfScenarioType>('FUNDING_REDUCTION');
  const [removedOrgIds, setRemovedOrgIds] = useState<string[]>([]);
  const [removedDevIds, setRemovedDevIds] = useState<string[]>([]);
  const [fundingReductionPercent, setFundingReductionPercent] = useState<number>(30);
  const [minPayoutMajor, setMinPayoutMajor] = useState<string>('');
  const [failedDependencyName, setFailedDependencyName] = useState<string>(
    latestDepInvestigation?.nodes[0]?.packageName || ''
  );

  const [scenarioName, setScenarioName] = useState<string>('Scenario Draft');
  const [compareIdA, setCompareIdA] = useState<string>(savedScenarios[0]?.id || '');
  const [compareIdB, setCompareIdB] = useState<string>(savedScenarios[1]?.id || '');

  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assumptions: WhatIfAssumptions = useMemo(() => {
    let minMinor = '0';
    try {
      minMinor = minPayoutMajor.trim() ? parseMajorToMinor(minPayoutMajor, 2).toString() : '0';
    } catch {
      minMinor = '0';
    }
    return {
      scenarioType,
      removedOrganisationIds: removedOrgIds,
      removedDeveloperIds: removedDevIds,
      fundingReductionPercent,
      minimumPayoutMinor: minMinor,
      failedDependencyName,
    };
  }, [scenarioType, removedOrgIds, removedDevIds, fundingReductionPercent, minPayoutMajor, failedDependencyName]);

  const simResult = useMemo(() => {
    if (!project) return null;
    return runWhatIfSimulation(project, organisations, developers, latestDepInvestigation, assumptions);
  }, [project, organisations, developers, latestDepInvestigation, assumptions]);

  if (!project || !simResult) {
    return (
      <div className="coc-parchment rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto my-6">
        <FlaskConical className="w-8 h-8 text-[#793EB9] mx-auto" />
        <h2 className="font-display font-extrabold text-xl text-[#3D2212]">Strategy Laboratory Ready</h2>
        <p className="text-sm text-[#57341F]">
          Create your project and enter participating organisations and developers to run non-destructive What If? ecosystem failure scenarios.
        </p>
        <button type="button" onClick={onGoToSetup} className="coc-btn-green px-6 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
          Go to Projects
        </button>
      </div>
    );
  }

  const { baseline, simulated } = simResult;
  const baseFundNum = Number(BigInt(baseline.remainingFundingMinor)) / 100;
  const simFundNum = Number(BigInt(simulated.remainingFundingMinor)) / 100;
  const fundDiffPct = baseFundNum > 0 ? ((simFundNum - baseFundNum) / baseFundNum) * 100 : 0;
  const scoreDiffPct =
    baseline.totalContributionScore > 0
      ? ((simulated.remainingContributionScore - baseline.totalContributionScore) / baseline.totalContributionScore) * 100
      : 0;

  const toggleOrg = (id: string) => {
    if (scenarioType === 'ORG_WITHDRAWS') {
      setRemovedOrgIds((prev) => (prev.includes(id) ? [] : [id]));
    } else {
      setRemovedOrgIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }
  };

  const toggleDev = (id: string) => {
    setRemovedDevIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async () => {
    if (!scenarioName.trim()) return;
    setError(null);
    setSaving(true);
    try {
      const saved = await onSaveScenario({
        scenarioName: scenarioName.trim(),
        assumptions,
        aiExplanation,
      });
      setCompareIdA(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save scenario.');
    } finally {
      setSaving(false);
    }
  };

  const handleAskGemini = async () => {
    setError(null);
    setExplaining(true);
    try {
      const text = await onExplainScenario({
        assumptions,
        baseline,
        simulated,
      });
      setAiExplanation(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to get Gemini explanation.');
    } finally {
      setExplaining(false);
    }
  };

  const compareA = savedScenarios.find((s) => s.id === compareIdA) || null;
  const compareB = savedScenarios.find((s) => s.id === compareIdB) || null;

  return (
    <div className="space-y-6">
      {/* Magical Strategy Lab Header */}
      <div className="coc-elixir-card rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-extrabold text-[#49316C] uppercase tracking-wider">
            SIMULATION MODE — REAL PROJECT DATA & TREASURY RECORDS UNCHANGED
          </div>
          <h1 className="font-display font-extrabold text-2xl text-[#3D2212] mt-0.5">
            WHAT IF? — ECOSYSTEM FAILURE SIMULATOR
          </h1>
          <p className="text-xs sm:text-sm text-[#4A2E1B]">
            Stress-test guild withdrawals, key contributor absences, funding cuts, and critical dependency interruptions against your live baseline.
          </p>
        </div>

        <button
          type="button"
          onClick={handleAskGemini}
          disabled={explaining}
          className="coc-btn-elixir px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>{explaining ? 'Analyzing Simulation...' : 'ASK GEMINI TO EXPLAIN'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl p-4 bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Scenario Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {SCENARIO_PRESETS.map((p) => {
          const active = scenarioType === p.type;
          return (
            <button
              key={p.type}
              type="button"
              onClick={() => {
                setScenarioType(p.type);
                setScenarioName(p.label.replace(/^[A-E]\.\s*/, ''));
              }}
              className={`text-left p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                active
                  ? 'coc-btn-gold'
                  : 'bg-[#FFFDF5] border-[#C89D66] text-[#3D2212] hover:border-[#7E22CE]'
              }`}
            >
              <div className="text-xs font-extrabold">{p.label}</div>
              <div className="text-[11px] opacity-85 mt-0.5">{p.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Interactive Controls */}
        <div className="xl:col-span-4 coc-parchment rounded-3xl p-5 space-y-4 text-xs">
          <div className="font-display font-extrabold text-base text-[#3D2212]">
            Scenario Controls & Assumptions
          </div>

          <div className="space-y-2">
            <div className="flex justify-between font-extrabold text-[#57341F]">
              <span>Funding Decrease (%)</span>
              <span className="font-mono text-[#991B1B]">-{fundingReductionPercent}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={fundingReductionPercent}
              onChange={(e) => setFundingReductionPercent(Number(e.target.value))}
              className="w-full accent-[#7E22CE]"
            />
            <div className="flex flex-wrap gap-1.5">
              {[0, 10, 20, 30, 50].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setFundingReductionPercent(pct)}
                  className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                    fundingReductionPercent === pct ? 'coc-btn-elixir' : 'bg-white border border-[#C89D66]'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="font-extrabold text-[#57341F] block mb-1">
              Minimum Payout Floor ({project.accountingCurrency} optional)
            </label>
            <input
              type="text"
              value={minPayoutMajor}
              onChange={(e) => setMinPayoutMajor(e.target.value)}
              placeholder="e.g. 100000"
              className="w-full px-3 py-1.5 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <div className="font-extrabold text-[#57341F]">Hypothetically Unavailable Organisations</div>
            {organisations.length === 0 ? (
              <div className="text-[#57341F]">No organisations configured.</div>
            ) : (
              organisations.map((org) => (
                <label
                  key={org.id}
                  className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-[#C89D66] cursor-pointer"
                >
                  <span className="font-bold text-[#3D2212] truncate">{org.name}</span>
                  <input
                    type="checkbox"
                    checked={removedOrgIds.includes(org.id)}
                    onChange={() => toggleOrg(org.id)}
                    className="accent-[#991B1B]"
                  />
                </label>
              ))
            )}
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            <div className="font-extrabold text-[#57341F]">Hypothetically Unavailable Developers</div>
            {developers.length === 0 ? (
              <div className="text-[#57341F]">No developers configured.</div>
            ) : (
              developers.map((dev) => (
                <label
                  key={dev.id}
                  className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#C89D66] cursor-pointer"
                >
                  <span className="font-bold text-[#3D2212] truncate">
                    {dev.fullName} ({dev.contributionScore.toFixed(0)})
                  </span>
                  <input
                    type="checkbox"
                    checked={removedDevIds.includes(dev.id)}
                    onChange={() => toggleDev(dev.id)}
                    className="accent-[#991B1B]"
                  />
                </label>
              ))
            )}
          </div>

          <div className="space-y-1.5">
            <div className="font-extrabold text-[#57341F]">Simulated Unmaintained Dependency</div>
            <select
              value={failedDependencyName}
              onChange={(e) => setFailedDependencyName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-bold"
            >
              <option value="">None selected</option>
              {(latestDepInvestigation?.nodes || []).map((n) => (
                <option key={n.id} value={n.packageName}>
                  {n.packageName} ({n.radarTier})
                </option>
              ))}
            </select>
            {!latestDepInvestigation && (
              <div className="text-[11px] text-[#78350F]">
                Run a scan in Dependency Rescue Radar to simulate specific library failures.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#C89D66] space-y-2">
            <input
              type="text"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder="Scenario name to save"
              className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-bold"
            />
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !scenarioName.trim()}
              className="coc-btn-green w-full py-2.5 rounded-xl font-extrabold cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving Scenario...' : 'Save Hypothetical Scenario'}</span>
            </button>
          </div>
        </div>

        {/* Right: Cascading Graph + Baseline vs Simulated + AI Explanation */}
        <div className="xl:col-span-8 space-y-5">
          {/* Cascading Impact Visualisation Graph */}
          <div className="coc-gold-frame rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-[#3D2212]">
              <span>Cascading Impact Ecosystem Map (Click a Guild Node to Toggle Withdrawal)</span>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="text-[#1E4610]">● Active</span>
                <span className="text-[#991B1B]">◌ Hypothetically Unavailable</span>
                <span className="text-[#B45309]">◐ Directly Affected</span>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden border-2 border-[#78350F] bg-[#285B35]">
              <svg viewBox="0 0 820 280" className="w-full h-auto block select-none">
                <circle cx="410" cy="48" r="28" fill="#F5BD37" stroke="#3D2212" strokeWidth="3" />
                <text x="410" y="52" textAnchor="middle" className="fill-[#3D2212] text-[10px] font-extrabold">
                  {project.name.slice(0, 12)}
                </text>

                {simulated.organisationImpacts.map((org, idx) => {
                  const total = Math.max(1, simulated.organisationImpacts.length);
                  const ox = total === 1 ? 410 : 100 + (idx / (total - 1)) * 620;
                  const oy = 175;
                  const isOut = org.status === 'UNAVAILABLE';
                  const isAffected = org.status === 'DIRECTLY_AFFECTED';
                  const fill = isOut ? '#FEE2E2' : isAffected ? '#FEF3C7' : '#86EFAC';
                  const stroke = isOut ? '#991B1B' : isAffected ? '#B45309' : '#1E4610';

                  return (
                    <g key={org.organisationId} onClick={() => toggleOrg(org.organisationId)} className="cursor-pointer">
                      <line
                        x1="410"
                        y1="76"
                        x2={ox}
                        y2={oy - 22}
                        stroke={isOut ? '#FCA5A5' : '#FFD65A'}
                        strokeWidth={isOut ? 2 : 4}
                        strokeDasharray={isOut ? '6 6' : undefined}
                        strokeOpacity={isOut ? 0.4 : 0.9}
                      />
                      <circle
                        cx={ox}
                        cy={oy}
                        r="24"
                        fill={fill}
                        stroke={stroke}
                        strokeWidth="3"
                        opacity={isOut ? 0.55 : 1}
                      />
                      <text x={ox} y={oy + 38} textAnchor="middle" className="fill-white text-[10px] font-bold">
                        {org.organisationName.slice(0, 14)}
                      </text>
                      <text x={ox} y={oy + 52} textAnchor="middle" className="fill-[#FFD65A] font-mono text-[9px]">
                        {isOut ? 'UNAVAILABLE' : formatAccountingMinor(org.simulatedAllocationMinor, project.accountingCurrency)}
                      </text>
                    </g>
                  );
                })}

                {failedDependencyName && (
                  <g>
                    <rect x="300" y="232" width="220" height="30" rx="8" fill="#991B1B" stroke="#FCA5A5" strokeWidth="2" />
                    <text x="410" y="251" textAnchor="middle" className="fill-white text-[10px] font-extrabold">
                      Simulated Failure: {failedDependencyName}
                    </text>
                  </g>
                )}
              </svg>
            </div>
          </div>

          {/* Side-by-Side BASELINE vs SIMULATED Comparison */}
          <div className="coc-parchment rounded-3xl p-5 space-y-4">
            <h2 className="font-display font-extrabold text-lg text-[#3D2212]">
              Baseline vs Simulated Impact
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-white rounded-2xl p-4 border-2 border-[#C89D66] space-y-2">
                <div className="font-display font-extrabold text-sm text-[#1E4610]">BASELINE (Current Reality)</div>
                <div className="flex justify-between"><span>Available Treasury:</span><strong className="font-mono tabular-nums">{formatAccountingMinor(baseline.remainingFundingMinor, project.accountingCurrency)}</strong></div>
                <div className="flex justify-between"><span>Active Guilds / Devs:</span><strong className="font-mono tabular-nums">{baseline.activeOrganisationCount} / {baseline.activeDeveloperCount}</strong></div>
                <div className="flex justify-between"><span>Total Score Capacity:</span><strong className="font-mono tabular-nums">{baseline.totalContributionScore.toFixed(1)}</strong></div>
                <div className="flex justify-between"><span>Dependencies Tracked:</span><strong className="font-mono tabular-nums">{baseline.dependencyCount}</strong></div>
              </div>

              <div className="bg-[#FAF5FF] rounded-2xl p-4 border-2 border-[#7E22CE] space-y-2">
                <div className="font-display font-extrabold text-sm text-[#49316C]">SIMULATED (What-If Scenario)</div>
                <div className="flex justify-between">
                  <span>Simulated Treasury:</span>
                  <strong className="font-mono tabular-nums text-[#991B1B]">
                    {formatAccountingMinor(simulated.remainingFundingMinor, project.accountingCurrency)} ({fundDiffPct.toFixed(1)}%)
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Active Guilds / Devs:</span>
                  <strong className="font-mono tabular-nums">
                    {simulated.activeOrganisationCount} / {simulated.activeDeveloperCount}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Remaining Capacity:</span>
                  <strong className="font-mono tabular-nums">
                    {simulated.remainingContributionScore.toFixed(1)} ({scoreDiffPct.toFixed(1)}%)
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Exposed Dependencies:</span>
                  <strong className="font-mono tabular-nums">{simulated.affectedDependencyCount}</strong>
                </div>
              </div>
            </div>

            {simulated.riskIndicators.length > 0 && (
              <div className="rounded-2xl p-3.5 bg-[#FEF3C7] border border-[#B45309] text-xs text-[#78350F] space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Modeled Risk & Assumption Indicators</span>
                </div>
                {simulated.riskIndicators.map((r, i) => (
                  <div key={i}>• {r}</div>
                ))}
              </div>
            )}

            {/* Gemini AI Explanation Panel */}
            {aiExplanation && (
              <div className="coc-elixir-card rounded-2xl p-4 space-y-2 text-xs">
                <div className="font-display font-extrabold text-sm text-[#49316C] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>Gemini Investigator Explanation (Distinguishing Calculations vs Assumptions)</span>
                </div>
                <div className="whitespace-pre-wrap leading-relaxed text-[#2B1A0E] font-medium">
                  {aiExplanation}
                </div>
              </div>
            )}
          </div>

          {/* Saved Scenarios & Side-by-Side Comparison */}
          {savedScenarios.length > 0 && (
            <div className="coc-parchment rounded-3xl p-5 space-y-4 text-xs">
              <div className="font-display font-extrabold text-base text-[#3D2212] flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-[#793EB9]" />
                <span>Saved Scenarios & Side-by-Side Comparison ({savedScenarios.length})</span>
              </div>

              <div className="space-y-1.5">
                {savedScenarios.map((sc) => (
                  <div key={sc.id} className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-[#C89D66]">
                    <div>
                      <span className="font-extrabold text-[#3D2212]">{sc.scenarioName}</span>
                      <span className="text-[#57341F] ml-2">
                        (-{sc.assumptions.fundingReductionPercent}% funding · {sc.simulatedMetrics.activeOrganisationCount} guilds · {sc.simulatedMetrics.activeDeveloperCount} devs)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteScenario(sc.id)}
                      aria-label={`Delete scenario ${sc.scenarioName}`}
                      className="text-red-700 cursor-pointer p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {savedScenarios.length >= 2 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#C89D66]">
                  <div>
                    <label className="font-bold text-[#57341F] block mb-1">Compare Scenario A</label>
                    <select
                      value={compareIdA}
                      onChange={(e) => setCompareIdA(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#C89D66] bg-white font-bold"
                    >
                      {savedScenarios.map((s) => (
                        <option key={s.id} value={s.id}>{s.scenarioName}</option>
                      ))}
                    </select>
                    {compareA && (
                      <div className="mt-2 p-3 rounded-xl bg-white border border-[#C89D66] space-y-1">
                        <div>Funding: <strong className="font-mono">{formatAccountingMinor(compareA.simulatedMetrics.remainingFundingMinor, project.accountingCurrency)}</strong></div>
                        <div>Score: <strong className="font-mono">{compareA.simulatedMetrics.remainingContributionScore.toFixed(1)}</strong></div>
                        <div>Active Devs: <strong className="font-mono">{compareA.simulatedMetrics.activeDeveloperCount}</strong></div>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="font-bold text-[#57341F] block mb-1">Compare Scenario B</label>
                    <select
                      value={compareIdB}
                      onChange={(e) => setCompareIdB(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#C89D66] bg-white font-bold"
                    >
                      {savedScenarios.map((s) => (
                        <option key={s.id} value={s.id}>{s.scenarioName}</option>
                      ))}
                    </select>
                    {compareB && (
                      <div className="mt-2 p-3 rounded-xl bg-white border border-[#C89D66] space-y-1">
                        <div>Funding: <strong className="font-mono">{formatAccountingMinor(compareB.simulatedMetrics.remainingFundingMinor, project.accountingCurrency)}</strong></div>
                        <div>Score: <strong className="font-mono">{compareB.simulatedMetrics.remainingContributionScore.toFixed(1)}</strong></div>
                        <div>Active Devs: <strong className="font-mono">{compareB.simulatedMetrics.activeDeveloperCount}</strong></div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
