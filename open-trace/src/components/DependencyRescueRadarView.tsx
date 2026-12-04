import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  FileText,
  Radar,
  Search,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatAccountingMinor, parseMajorToMinor } from '../lib/distributionEngine';
import { DEFAULT_CRITICALITY_WEIGHTS, buildDependencyRescueCsv } from '../lib/intelligenceEngine';
import type {
  CriticalityWeights,
  DependencyInvestigationRecord,
  DependencyNodeRecord,
  PackageEcosystem,
  ProjectRecord,
  RescueRadarTier,
} from '../types';

interface DependencyRescueRadarViewProps {
  project: ProjectRecord | null;
  investigations: DependencyInvestigationRecord[];
  onCreateInvestigation: (payload: Record<string, unknown>) => Promise<DependencyInvestigationRecord>;
  onUpdateInvestigation: (id: string, payload: Record<string, unknown>) => Promise<DependencyInvestigationRecord>;
  onDeleteInvestigation: (id: string) => Promise<void>;
}

const TIER_STYLES: Record<RescueRadarTier, string> = {
  CRITICAL: 'bg-[#FEE2E2] text-[#991B1B] border-[#991B1B]',
  HIGH: 'bg-[#FEF3C7] text-[#92400E] border-[#B45309]',
  MODERATE: 'bg-[#E0F2FE] text-[#10496B] border-[#10496B]',
  LOW: 'bg-[#DCFCE7] text-[#1E4610] border-[#1E4610]',
  'INSUFFICIENT DATA': 'bg-[#F3F4F6] text-[#374151] border-[#6B7280]',
};

export function DependencyRescueRadarView({
  project,
  investigations,
  onCreateInvestigation,
  onUpdateInvestigation,
  onDeleteInvestigation,
}: DependencyRescueRadarViewProps) {
  const [selectedId, setSelectedId] = useState<string>(investigations[0]?.id || '');
  const [projectName, setProjectName] = useState(project?.name || '');
  const [repositoryUrl, setRepositoryUrl] = useState('');
  const [ecosystem, setEcosystem] = useState<PackageEcosystem>('npm');
  const [manifestName, setManifestName] = useState('package.json');
  const [manifestContent, setManifestContent] = useState('');

  const [weights, setWeights] = useState<CriticalityWeights>({ ...DEFAULT_CRITICALITY_WEIGHTS });
  const [searchQuery, setSearchQuery] = useState('');
  const [ecoFilter, setEcoFilter] = useState<string>('ALL');
  const [showTransitive, setShowTransitive] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [selectedNode, setSelectedNode] = useState<DependencyNodeRecord | null>(null);

  // Manual enrichment / funding gap fields for selected node
  const [targetMajor, setTargetMajor] = useState('');
  const [confirmedMajor, setConfirmedMajor] = useState('');
  const [manualDependents, setManualDependents] = useState('');
  const [manualMaintainers, setManualMaintainers] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeInv = investigations.find((i) => i.id === selectedId) || investigations[0] || null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setManifestName(file.name);
    if (file.name.endsWith('.txt')) setEcosystem('PyPI');
    else if (file.name === 'Cargo.toml') setEcosystem('Cargo');
    else if (file.name === 'go.mod') setEcosystem('Go');
    else setEcosystem('npm');

    const reader = new FileReader();
    reader.onload = () => {
      setManifestContent(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await onCreateInvestigation({
        projectName,
        repositoryUrl,
        ecosystem,
        manifestName,
        manifestContent,
        weights,
      });
      setSelectedId(created.id);
      setSelectedNode(created.nodes[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyse dependencies.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectNode = (node: DependencyNodeRecord) => {
    setSelectedNode(node);
    setTargetMajor(node.fundingTargetMinor !== '0' ? String(Number(BigInt(node.fundingTargetMinor)) / 100) : '');
    setConfirmedMajor(
      node.knownConfirmedFundingMinor !== '0'
        ? String(Number(BigInt(node.knownConfirmedFundingMinor)) / 100)
        : ''
    );
    setManualDependents(node.downstreamDependents !== null ? String(node.downstreamDependents) : '');
    setManualMaintainers(node.maintainerCount !== null ? String(node.maintainerCount) : '');
  };

  const handleSaveNodeFunding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInv || !selectedNode) return;
    setError(null);
    setBusy(true);
    try {
      const updated = await onUpdateInvestigation(activeInv.id, {
        weights,
        nodeId: selectedNode.id,
        fundingTargetMinor: targetMajor.trim() ? parseMajorToMinor(targetMajor, 2).toString() : '0',
        knownConfirmedFundingMinor: confirmedMajor.trim() ? parseMajorToMinor(confirmedMajor, 2).toString() : '0',
        downstreamDependents: manualDependents.trim() ? Number(manualDependents) : undefined,
        maintainerCount: manualMaintainers.trim() ? Number(manualMaintainers) : undefined,
      });
      const refreshedNode = updated.nodes.find((n) => n.id === selectedNode.id) || null;
      setSelectedNode(refreshedNode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update dependency assessment.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyWeights = async () => {
    if (!activeInv) return;
    setBusy(true);
    try {
      await onUpdateInvestigation(activeInv.id, { weights });
    } finally {
      setBusy(false);
    }
  };

  const filteredNodes = useMemo(() => {
    if (!activeInv) return [];
    return activeInv.nodes.filter((n) => {
      if (!showTransitive && !n.isDirect) return false;
      if (ecoFilter !== 'ALL' && n.ecosystem !== ecoFilter) return false;
      if (searchQuery.trim() && !n.packageName.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      return true;
    });
  }, [activeInv, showTransitive, ecoFilter, searchQuery]);

  const rankedRadar = useMemo(() => {
    return [...filteredNodes].sort((a, b) => (b.criticalityScore ?? -1) - (a.criticalityScore ?? -1));
  }, [filteredNodes]);

  const handleExportCsv = () => {
    if (!activeInv) return;
    const csv = buildDependencyRescueCsv(activeInv);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dependency-rescue-radar-${activeInv.projectName.toLowerCase().replace(/[^a-z0-9]/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currency = project?.accountingCurrency || 'INR';

  return (
    <div className="space-y-6">
      {/* Library Tower Header */}
      <div className="coc-parchment rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-20 h-16 rounded-2xl overflow-hidden border-2 border-[#78350F] shrink-0 hidden sm:block">
            <img
              src="/src/assets/images/dependency_library_tower_1796418621792.jpg"
              alt="Grand Dependency Library Watchtower"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="text-xs font-extrabold text-[#10496B] uppercase tracking-wider">
              Library Watchtower · Open-Source Infrastructure Radar
            </div>
            <h1 className="font-display font-extrabold text-2xl text-[#3D2212] mt-0.5">
              DEPENDENCY RESCUE RADAR
            </h1>
            <p className="text-xs sm:text-sm text-[#57341F]">
              Inspect manifest dependencies, check OSV advisories and deps.dev evidence, configure criticality weights, and quantify funding gaps.
            </p>
          </div>
        </div>

        {activeInv && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="coc-btn-gold px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Rescue CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-white border-2 border-[#8B542C] text-[#3D2212] px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-2xl p-4 bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Manifest Intake & Weight Configuration */}
        <div className="xl:col-span-4 space-y-5">
          <form onSubmit={handleCreate} className="coc-parchment rounded-3xl p-5 space-y-3 text-xs">
            <div className="font-display font-extrabold text-base text-[#3D2212] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#10496B]" />
              <span>Load Project Dependencies</span>
            </div>

            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Project Name *</label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                required
                placeholder="e.g. OPEN TRACE"
                className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-extrabold text-[#57341F] block mb-1">Ecosystem</label>
                <select
                  value={ecosystem}
                  onChange={(e) => setEcosystem(e.target.value as PackageEcosystem)}
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-bold"
                >
                  <option value="npm">npm (Node.js)</option>
                  <option value="PyPI">PyPI (Python)</option>
                  <option value="Cargo">Cargo (Rust)</option>
                  <option value="Go">Go Modules</option>
                  <option value="Maven">Maven (Java)</option>
                </select>
              </div>
              <div>
                <label className="font-extrabold text-[#57341F] block mb-1">Upload Lockfile</label>
                <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border-2 border-dashed border-[#8B542C] bg-white font-bold cursor-pointer hover:bg-[#FFFDF5]">
                  <Upload className="w-3.5 h-3.5 text-[#78350F]" />
                  <span className="truncate">{manifestContent ? 'Loaded' : 'Choose File'}</span>
                  <input
                    type="file"
                    accept=".json,.txt,.toml,.mod,.xml"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Repository URL (GitHub optional)</label>
              <input
                type="url"
                value={repositoryUrl}
                onChange={(e) => setRepositoryUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
              />
            </div>

            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">
                Paste Manifest (`package.json`, `requirements.txt`, or package list)
              </label>
              <textarea
                rows={5}
                value={manifestContent}
                onChange={(e) => setManifestContent(e.target.value)}
                placeholder={'{\n  "dependencies": {\n    "express": "^4.21.2",\n    "ethers": "^6.17.0"\n  }\n}'}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono text-[11px]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="coc-btn-green w-full py-2.5 rounded-xl font-extrabold cursor-pointer"
            >
              {busy ? 'Inspecting OSV & deps.dev...' : 'Scan & Build Rescue Radar'}
            </button>

            {investigations.length > 0 && (
              <div className="pt-2 border-t border-[#C89D66] space-y-1.5">
                <div className="font-extrabold text-[#57341F]">Saved Scans ({investigations.length})</div>
                {investigations.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#C89D66]">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(inv.id);
                        setSelectedNode(inv.nodes[0] || null);
                      }}
                      className={`text-left truncate flex-1 font-bold cursor-pointer ${
                        activeInv?.id === inv.id ? 'text-[#1E4610]' : 'text-[#3D2212]'
                      }`}
                    >
                      {inv.projectName} ({inv.nodes.length} pkgs)
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteInvestigation(inv.id)}
                      aria-label="Delete scan"
                      className="text-red-700 cursor-pointer p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>

          {/* Configurable Criticality Weights */}
          <div className="coc-stone-panel rounded-3xl p-4 space-y-2.5 text-xs">
            <div className="font-display font-extrabold text-sm text-[#10496B]">
              Explainable Criticality Weights (%)
            </div>
            {(
              [
                ['downstreamImpact', 'Downstream Dependency Impact'],
                ['maintenanceHealth', 'Maintenance Health'],
                ['maintainerConcentration', 'Maintainer Concentration'],
                ['securityReliability', 'Security Advisories'],
                ['fundingAvailability', 'Funding Gap Signal'],
              ] as Array<[keyof CriticalityWeights, string]>
            ).map(([key, label]) => (
              <div key={key} className="space-y-0.5">
                <div className="flex justify-between font-bold text-[#3D2212]">
                  <span>{label}</span>
                  <span className="font-mono">{weights[key]}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={weights[key]}
                  onChange={(e) => setWeights((w) => ({ ...w, [key]: Number(e.target.value) }))}
                  className="w-full accent-[#10496B]"
                />
              </div>
            ))}
            {activeInv && (
              <button
                type="button"
                onClick={handleApplyWeights}
                disabled={busy}
                className="coc-btn-sky w-full py-2 rounded-xl font-extrabold cursor-pointer"
              >
                Recalculate Scores With Weights
              </button>
            )}
          </div>
        </div>

        {/* Right Graph + Rescue Radar */}
        <div className="xl:col-span-8 space-y-5">
          {!activeInv ? (
            <div className="coc-gold-frame rounded-3xl p-8 text-center space-y-2">
              <Radar className="w-8 h-8 text-[#78350F] mx-auto" />
              <h2 className="font-display font-extrabold text-xl text-[#3D2212]">
                Upload a Manifest or Enter Packages to Begin
              </h2>
              <p className="text-xs text-[#57341F] max-w-md mx-auto">
                No fabricated dependencies or synthetic risk scores are ever loaded. Paste `package.json`, upload a lockfile, or link a public repository.
              </p>
            </div>
          ) : (
            <>
              {/* Dependency Tree Graph */}
              <div className="coc-parchment rounded-3xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#57341F] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter dependency..."
                        className="pl-8 pr-3 py-1.5 rounded-xl border border-[#C89D66] bg-white font-semibold"
                      />
                    </div>
                    <select
                      value={ecoFilter}
                      onChange={(e) => setEcoFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl border border-[#C89D66] bg-white font-bold"
                    >
                      <option value="ALL">All Ecosystems</option>
                      <option value="npm">npm</option>
                      <option value="PyPI">PyPI</option>
                      <option value="Cargo">Cargo</option>
                      <option value="Go">Go</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowTransitive((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                        showTransitive ? 'coc-btn-gold' : 'bg-white border border-[#C89D66]'
                      }`}
                    >
                      {showTransitive ? 'Direct + Transitive' : 'Direct Only'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))}
                      aria-label="Zoom out graph"
                      className="bg-white border border-[#8B542C] p-1.5 rounded-lg cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(1.6, z + 0.15))}
                      aria-label="Zoom in graph"
                      className="bg-white border border-[#8B542C] p-1.5 rounded-lg cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl overflow-auto border-2 border-[#78350F] bg-[#285B35] max-h-[340px]">
                  <svg
                    viewBox="0 0 880 340"
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
                    className="w-full h-auto block select-none"
                  >
                    {/* Root Project Node */}
                    <circle cx="440" cy="48" r="28" fill="#F5BD37" stroke="#3D2212" strokeWidth="3" />
                    <text x="440" y="52" textAnchor="middle" className="fill-[#3D2212] text-[10px] font-extrabold">
                      {activeInv.projectName.slice(0, 12)}
                    </text>

                    {filteredNodes.slice(0, 18).map((node, idx) => {
                      const totalShown = Math.min(18, filteredNodes.length);
                      const colX = 48 + (idx / Math.max(1, totalShown - 1)) * 784;
                      const colY = node.isDirect ? 165 : 275;
                      const tierColor =
                        node.radarTier === 'CRITICAL'
                          ? '#EF4444'
                          : node.radarTier === 'HIGH'
                          ? '#F5BD37'
                          : node.radarTier === 'MODERATE'
                          ? '#72C9EB'
                          : node.radarTier === 'LOW'
                          ? '#4ADE80'
                          : '#CBD5E1';
                      const isSel = selectedNode?.id === node.id;

                      return (
                        <g key={node.id} onClick={() => handleSelectNode(node)} className="cursor-pointer">
                          <line
                            x1="440"
                            y1="76"
                            x2={colX}
                            y2={colY - 18}
                            stroke={tierColor}
                            strokeWidth="2"
                            strokeOpacity="0.65"
                          />
                          <circle
                            cx={colX}
                            cy={colY}
                            r={isSel ? 21 : 17}
                            fill={tierColor}
                            stroke={isSel ? '#FFFFFF' : '#3D2212'}
                            strokeWidth={isSel ? 3.5 : 2}
                          />
                          <text x={colX} y={colY + 4} textAnchor="middle" className="fill-[#1F2937] font-mono text-[8.5px] font-extrabold">
                            {node.criticalityScore !== null ? node.criticalityScore.toFixed(0) : 'N/A'}
                          </text>
                          <text x={colX} y={colY + 32} textAnchor="middle" className="fill-white text-[8.5px] font-bold">
                            {node.packageName.length > 10 ? `${node.packageName.slice(0, 9)}…` : node.packageName}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {activeInv.parseNotes.length > 0 && (
                  <div className="text-[11px] font-semibold text-[#57341F]">
                    {activeInv.parseNotes.join(' · ')}
                  </div>
                )}
              </div>

              {/* Selected Package Inspector + Manual Funding Gap */}
              {selectedNode && (
                <div className="coc-gold-frame rounded-3xl p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#B45309]/40 pb-3">
                    <div>
                      <div className="font-display font-extrabold text-lg text-[#3D2212]">
                        {selectedNode.packageName} <span className="font-mono text-sm text-[#78350F]">@{selectedNode.version}</span>
                      </div>
                      <div className="text-[#57341F] font-semibold mt-0.5">
                        {selectedNode.ecosystem} · Source: {selectedNode.evidenceSource}{' '}
                        {selectedNode.retrievedAt ? `(${new Date(selectedNode.retrievedAt).toLocaleDateString()})` : ''}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-lg border font-extrabold ${TIER_STYLES[selectedNode.radarTier]}`}>
                      {selectedNode.radarTier}
                      {selectedNode.criticalityScore !== null ? ` (${selectedNode.criticalityScore.toFixed(1)}/100)` : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white rounded-2xl p-3.5 border border-[#C89D66] space-y-2">
                      <div className="font-extrabold text-[#3D2212]">Evidence & Advisories</div>
                      <div>Latest Version: <strong>{selectedNode.latestVersion || 'INSUFFICIENT DATA'}</strong></div>
                      <div>Last Release: <strong>{selectedNode.lastReleaseAt ? selectedNode.lastReleaseAt.slice(0, 10) : 'INSUFFICIENT DATA'}</strong></div>
                      <div>Downstream Dependents: <strong>{selectedNode.downstreamDependents ?? 'INSUFFICIENT DATA'}</strong></div>
                      <div>OSV Advisories: <strong>{selectedNode.advisories.length}</strong></div>
                      {selectedNode.advisories.map((adv) => (
                        <div key={adv.id} className="text-[11px] text-[#991B1B] bg-red-50 px-2 py-1 rounded">
                          {adv.id}: {adv.summary}
                        </div>
                      ))}
                      {selectedNode.reasons.length > 0 && (
                        <div className="pt-1 text-[11px] text-[#57341F]">
                          <strong>Score Factors:</strong> {selectedNode.reasons.join(' ')}
                        </div>
                      )}
                    </div>

                    {/* Funding Gap Calculator */}
                    <form onSubmit={handleSaveNodeFunding} className="bg-white rounded-2xl p-3.5 border border-[#C89D66] space-y-2 no-print">
                      <div className="font-extrabold text-[#3D2212]">Manual Funding Gap & Evidence Enrichment</div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="font-bold text-[#57341F] block mb-0.5">Funding Target ({currency})</label>
                          <input
                            type="text"
                            value={targetMajor}
                            onChange={(e) => setTargetMajor(e.target.value)}
                            placeholder="500000"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#C89D66] font-mono"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-[#57341F] block mb-0.5">Confirmed Funding ({currency})</label>
                          <input
                            type="text"
                            value={confirmedMajor}
                            onChange={(e) => setConfirmedMajor(e.target.value)}
                            placeholder="100000"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#C89D66] font-mono"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="font-bold text-[#57341F] block mb-0.5">Downstream Dependents</label>
                          <input
                            type="number"
                            min={0}
                            value={manualDependents}
                            onChange={(e) => setManualDependents(e.target.value)}
                            placeholder="Optional"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#C89D66] font-mono"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-[#57341F] block mb-0.5">Active Maintainers</label>
                          <input
                            type="number"
                            min={0}
                            value={manualMaintainers}
                            onChange={(e) => setManualMaintainers(e.target.value)}
                            placeholder="Optional"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#C89D66] font-mono"
                          />
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#FFF7DB] font-bold text-[#78350F] flex justify-between">
                        <span>Calculated Funding Gap:</span>
                        <span className="font-mono tabular-nums">
                          {formatAccountingMinor(selectedNode.fundingGapMinor, currency)}
                        </span>
                      </div>
                      <button type="submit" disabled={busy} className="coc-btn-green w-full py-1.5 rounded-xl font-extrabold cursor-pointer">
                        Save Target & Recalculate
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* Rescue Radar Ranked List */}
              <div className="coc-parchment rounded-3xl p-5 space-y-3 print-report">
                <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-[#B45309]" />
                  <span>Rescue Radar — Priority Packages ({rankedRadar.length})</span>
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b-2 border-[#C89D66] text-[#57341F]">
                        <th className="py-2 pr-3">Package</th>
                        <th className="py-2 pr-3">Tier</th>
                        <th className="py-2 pr-3">Score</th>
                        <th className="py-2 pr-3">Funding Gap</th>
                        <th className="py-2 pr-3">Why Flagged / Evidence Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankedRadar.map((node) => (
                        <tr
                          key={node.id}
                          onClick={() => handleSelectNode(node)}
                          className="border-b border-[#E5D3B3] hover:bg-white/70 cursor-pointer"
                        >
                          <td className="py-2 pr-3 font-bold text-[#3D2212]">
                            {node.packageName}
                            <div className="text-[10px] font-mono text-[#57341F]">@{node.version}</div>
                          </td>
                          <td className="py-2 pr-3">
                            <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${TIER_STYLES[node.radarTier]}`}>
                              {node.radarTier}
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-mono font-extrabold tabular-nums">
                            {node.criticalityScore !== null ? `${node.criticalityScore.toFixed(1)}` : 'INSUFFICIENT DATA'}
                          </td>
                          <td className="py-2 pr-3 font-mono font-bold text-[#991B1B] tabular-nums">
                            {node.fundingTargetMinor !== '0'
                              ? formatAccountingMinor(node.fundingGapMinor, currency)
                              : 'Not set'}
                          </td>
                          <td className="py-2 pr-3 text-[#4A2E1B]">
                            {node.reasons[0] || `Missing: ${node.missingFields.slice(0, 2).join(', ')}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
