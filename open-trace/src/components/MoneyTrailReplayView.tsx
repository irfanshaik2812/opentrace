import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Download,
  FileText,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
} from 'lucide-react';
import { formatAccountingMinor, parseMajorToMinor } from '../lib/distributionEngine';
import { buildMoneyTrailCsv } from '../lib/intelligenceEngine';
import { shortenAddress } from '../lib/web3';
import { VoiceMicButton } from './VoiceToFormControls';
import type {
  AccountingCurrency,
  FundingInvestigationRecord,
  MoneyTrailEdgeRecord,
  MoneyTrailWalletNode,
  OrganisationRecord,
  ProjectRecord,
  ProvenanceCategory,
  TrailStage,
} from '../types';

interface MoneyTrailReplayViewProps {
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  investigations: FundingInvestigationRecord[];
  onCreateInvestigation: (payload: Record<string, unknown>) => Promise<FundingInvestigationRecord>;
  onAddEdge: (investigationId: string, payload: Record<string, unknown>) => Promise<FundingInvestigationRecord>;
  onDeleteInvestigation: (id: string) => Promise<void>;
}

const PROVENANCE_BADGE: Record<ProvenanceCategory, string> = {
  'ON-CHAIN VERIFIED': 'text-[#1E4610] bg-[#DCFCE7] border-[#1E4610]',
  'SOURCE VERIFIED': 'text-[#10496B] bg-[#E0F2FE] border-[#10496B]',
  INFERRED: 'text-[#78350F] bg-[#FEF3C7] border-[#B45309]',
  UNVERIFIED: 'text-[#991B1B] bg-[#FEE2E2] border-[#991B1B]',
};

export function MoneyTrailReplayView({
  project,
  organisations,
  investigations,
  onCreateInvestigation,
  onAddEdge,
  onDeleteInvestigation,
}: MoneyTrailReplayViewProps) {
  const [selectedId, setSelectedId] = useState<string>(investigations[0]?.id || '');

  // Investigation creation form
  const [projectName, setProjectName] = useState(project?.name || '');
  const [fundingSourceName, setFundingSourceName] = useState(project?.fundingOrganisation || '');
  const [sourceWalletAddress, setSourceWalletAddress] = useState('');
  const [treasuryWalletAddress, setTreasuryWalletAddress] = useState('');
  const [offchainAmountMajor, setOffchainAmountMajor] = useState(
    project ? String(Number(BigInt(project.totalFundingMinor)) / 100) : ''
  );
  const [currency, setCurrency] = useState<AccountingCurrency>(project?.accountingCurrency || 'INR');
  const [fundingDate, setFundingDate] = useState(new Date().toISOString().slice(0, 10));
  const [relatedTxHash, setRelatedTxHash] = useState('');
  const [orgWallets, setOrgWallets] = useState<Record<string, string>>({});

  // Add transfer edge form
  const [edgeStage, setEdgeStage] = useState<TrailStage>('TREASURY_TO_ORG');
  const [edgeSenderLabel, setEdgeSenderLabel] = useState('');
  const [edgeSenderAddress, setEdgeSenderAddress] = useState('');
  const [edgeReceiverLabel, setEdgeReceiverLabel] = useState('');
  const [edgeReceiverAddress, setEdgeReceiverAddress] = useState('');
  const [edgeAmountMajor, setEdgeAmountMajor] = useState('');
  const [edgeDate, setEdgeDate] = useState(new Date().toISOString().slice(0, 10));
  const [edgeTxHash, setEdgeTxHash] = useState('');
  const [edgeProvenance, setEdgeProvenance] = useState<ProvenanceCategory>('SOURCE VERIFIED');
  const [edgeNote, setEdgeNote] = useState('');

  // Replay controls
  const [replayIndex, setReplayIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [selectedNode, setSelectedNode] = useState<MoneyTrailWalletNode | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && investigations.length > 0) {
      setSelectedId(investigations[0].id);
    } else if (selectedId && investigations.length > 0 && !investigations.some((i) => i.id === selectedId)) {
      setSelectedId(investigations[0].id);
    }
  }, [selectedId, investigations]);

  const activeInv = investigations.find((i) => i.id === selectedId) || investigations[0] || null;
  const edges = activeInv?.edges || [];

  useEffect(() => {
    if (!isPlaying || isPaused || edges.length === 0) return;
    const delayMs = Math.round(1600 / playbackSpeed);
    const timer = setInterval(() => {
      setReplayIndex((prev) => {
        if (prev + 1 >= edges.length) {
          setIsPlaying(false);
          return edges.length - 1;
        }
        return prev + 1;
      });
    }, delayMs);
    return () => clearInterval(timer);
  }, [isPlaying, isPaused, playbackSpeed, edges.length]);

  const handleStartReplay = () => {
    if (edges.length === 0) return;
    setReplayIndex(0);
    setIsPlaying(true);
    setIsPaused(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const minor = offchainAmountMajor.trim() ? parseMajorToMinor(offchainAmountMajor, 2).toString() : '0';
      const created = await onCreateInvestigation({
        projectName,
        fundingSourceName,
        sourceWalletAddress,
        treasuryWalletAddress,
        accountingCurrency: currency,
        offchainFundingMinor: minor,
        fundingDate,
        relatedTxHash,
        organisationWallets: organisations.map((o) => ({
          organisationId: o.id,
          organisationName: o.name,
          walletAddress: orgWallets[o.id] || '',
        })),
      });
      setSelectedId(created.id);
      setReplayIndex(-1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create funding investigation.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddEdge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInv) return;
    setError(null);
    setBusy(true);
    try {
      const minor = edgeAmountMajor.trim() ? parseMajorToMinor(edgeAmountMajor, 2).toString() : '0';
      await onAddEdge(activeInv.id, {
        stage: edgeStage,
        senderLabel: edgeSenderLabel,
        senderAddress: edgeSenderAddress,
        receiverLabel: edgeReceiverLabel,
        receiverAddress: edgeReceiverAddress,
        amountMinor: minor,
        currency: activeInv.accountingCurrency,
        txDate: edgeDate,
        txHash: edgeTxHash,
        provenance: edgeProvenance,
        evidenceNote: edgeNote,
      });
      setEdgeSenderLabel('');
      setEdgeReceiverLabel('');
      setEdgeAmountMajor('');
      setEdgeTxHash('');
      setEdgeNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record trail transfer.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!activeInv) return;
    const csv = buildMoneyTrailCsv(activeInv);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `money-trail-${activeInv.projectName.toLowerCase().replace(/[^a-z0-9]/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Layout graph coordinates cleanly by role column
  const positionedNodes = useMemo(() => {
    if (!activeInv) return new Map<string, { x: number; y: number; node: MoneyTrailWalletNode }>();
    const map = new Map<string, { x: number; y: number; node: MoneyTrailWalletNode }>();
    const roles: MoneyTrailWalletNode['role'][] = [
      'FOUNDATION',
      'SOURCE_WALLET',
      'PROJECT_TREASURY',
      'ORGANISATION',
      'DEVELOPER',
    ];
    const xCols = [95, 275, 465, 665, 865];

    roles.forEach((role, colIdx) => {
      const group = activeInv.nodes.filter((n) => n.role === role);
      group.forEach((node, idx) => {
        const spacing = 360 / (group.length + 1);
        map.set(node.id, { x: xCols[colIdx], y: 40 + spacing * (idx + 1), node });
      });
    });
    return map;
  }, [activeInv]);

  const activeReplayEdge: MoneyTrailEdgeRecord | null =
    replayIndex >= 0 && replayIndex < edges.length ? edges[replayIndex] : null;

  return (
    <div className="space-y-6">
      {/* Royal Treasury Header */}
      <div className="coc-parchment rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-20 h-16 rounded-2xl overflow-hidden border-2 border-[#B45309] shrink-0 hidden sm:block">
            <img
              src="/src/assets/images/building_treasury_vault_1796414396326.jpg"
              alt="Royal Treasury Money Trail Vault"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="text-xs font-extrabold text-[#B45309] uppercase tracking-wider">
              Royal Treasury Forensics · Follow Every Rupee
            </div>
            <h1 className="font-display font-extrabold text-2xl text-[#3D2212] mt-0.5">
              MONEY TRAIL REPLAY
            </h1>
            <p className="text-xs sm:text-sm text-[#57341F]">
              Reconstruct funding from Foundation to Treasury, Organisations, and Developer Wallets with strict provenance labels.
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
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-white border-2 border-[#8B542C] text-[#3D2212] px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Print PDF</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-2xl p-4 bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Setup / Investigation Selector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <form onSubmit={handleCreate} className="xl:col-span-5 coc-parchment rounded-3xl p-5 space-y-3 text-xs">
          <div className="font-display font-extrabold text-base text-[#3D2212] flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#B45309]" />
            <span>Create Funding Investigation</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Project Name *</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  required
                  placeholder="e.g. OpenCore Infrastructure"
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-semibold"
                />
                <VoiceMicButton fieldLabel="Project Name" onApplyText={(v) => setProjectName(v)} />
              </div>
            </div>
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Funding Source *</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={fundingSourceName}
                  onChange={(e) => setFundingSourceName(e.target.value)}
                  required
                  placeholder="e.g. Digital Public Goods Fund"
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-semibold"
                />
                <VoiceMicButton fieldLabel="Funding Source" onApplyText={(v) => setFundingSourceName(v)} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Off-Chain Funding Amount</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={offchainAmountMajor}
                  onChange={(e) => setOffchainAmountMajor(e.target.value)}
                  placeholder="10000000"
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
                />
                <VoiceMicButton
                  fieldLabel="Off-Chain Funding Amount"
                  isCurrencyField={currency === 'INR'}
                  isNumericField={currency !== 'INR'}
                  onApplyText={(v) => setOffchainAmountMajor(v)}
                />
              </div>
            </div>
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as AccountingCurrency)}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-bold"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Funding Date</label>
              <input
                type="date"
                value={fundingDate}
                onChange={(e) => setFundingDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Source Wallet (0x optional)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={sourceWalletAddress}
                  onChange={(e) => setSourceWalletAddress(e.target.value)}
                  placeholder="0x..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
                />
                <VoiceMicButton
                  fieldLabel="Source Wallet"
                  isWalletField
                  onApplyText={(v) => setSourceWalletAddress(v)}
                />
              </div>
            </div>
            <div>
              <label className="font-extrabold text-[#57341F] block mb-1">Treasury Wallet (0x optional)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={treasuryWalletAddress}
                  onChange={(e) => setTreasuryWalletAddress(e.target.value)}
                  placeholder="0x..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
                />
                <VoiceMicButton
                  fieldLabel="Treasury Wallet"
                  isWalletField
                  onApplyText={(v) => setTreasuryWalletAddress(v)}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="font-extrabold text-[#57341F] block mb-1">
              Related Sepolia Transaction Hash (optional — verified live on Sepolia RPC)
            </label>
            <input
              type="text"
              value={relatedTxHash}
              onChange={(e) => setRelatedTxHash(e.target.value)}
              placeholder="0x..."
              className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono"
            />
          </div>

          {organisations.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="font-extrabold text-[#57341F]">Known Organisation Wallets (optional)</div>
              {organisations.map((org) => (
                <div key={org.id} className="flex items-center gap-2">
                  <span className="w-32 truncate font-bold text-[#3D2212]">{org.name}</span>
                  <input
                    type="text"
                    value={orgWallets[org.id] || ''}
                    onChange={(e) => setOrgWallets((p) => ({ ...p, [org.id]: e.target.value }))}
                    placeholder="0x..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#C89D66] bg-white font-mono"
                  />
                </div>
              ))}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="coc-btn-green w-full py-2.5 rounded-xl font-extrabold cursor-pointer"
          >
            {busy ? 'Creating & Verifying On-Chain...' : 'Create & Inspect Money Trail'}
          </button>

          {investigations.length > 0 && (
            <div className="pt-2 border-t border-[#C89D66] space-y-1.5">
              <div className="font-extrabold text-[#57341F]">Saved Investigations ({investigations.length})</div>
              {investigations.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#C89D66]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(inv.id);
                      setReplayIndex(-1);
                      setIsPlaying(false);
                    }}
                    className={`text-left truncate flex-1 font-bold cursor-pointer ${
                      activeInv?.id === inv.id ? 'text-[#1E4610]' : 'text-[#3D2212]'
                    }`}
                  >
                    {inv.projectName} · {inv.fundingSourceName}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteInvestigation(inv.id)}
                    aria-label="Delete investigation"
                    className="text-red-700 cursor-pointer p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Interactive Flow Graph & Playback */}
        <div className="xl:col-span-7 space-y-5">
          {!activeInv ? (
            <div className="coc-gold-frame rounded-3xl p-8 text-center space-y-2">
              <h2 className="font-display font-extrabold text-xl text-[#3D2212]">No Active Money Trail</h2>
              <p className="text-xs text-[#57341F]">
                Enter a project funding source, optional wallet addresses, or transaction hash on the left to reconstruct and replay your Money Trail.
              </p>
            </div>
          ) : (
            <>
              {/* Playback Controls */}
              <div className="coc-gold-frame rounded-3xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStartReplay}
                      disabled={edges.length === 0}
                      className="coc-btn-green px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>PLAY MONEY TRAIL</span>
                    </button>

                    {isPlaying && !isPaused && (
                      <button
                        type="button"
                        onClick={() => setIsPaused(true)}
                        className="coc-btn-gold px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    )}

                    {isPlaying && isPaused && (
                      <button
                        type="button"
                        onClick={() => setIsPaused(false)}
                        className="coc-btn-green px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Resume</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setIsPaused(false);
                        setReplayIndex(-1);
                      }}
                      className="bg-white border-2 border-[#78350F] text-[#3D2212] px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Stop</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setReplayIndex((i) => Math.max(0, i - 1))}
                      disabled={edges.length === 0}
                      aria-label="Previous transaction"
                      className="bg-white border-2 border-[#78350F] p-2 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplayIndex((i) => Math.min(edges.length - 1, i + 1))}
                      disabled={edges.length === 0}
                      aria-label="Next transaction"
                      className="bg-white border-2 border-[#78350F] p-2 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#3D2212]">
                    <span>Speed:</span>
                    {[0.5, 1, 2].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`px-2 py-1 rounded-lg cursor-pointer ${
                          playbackSpeed === spd ? 'coc-btn-gold' : 'bg-white border border-[#C89D66]'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* SVG Flow Graph */}
                <div className="rounded-2xl overflow-hidden border-2 border-[#78350F] bg-[#285B35]">
                  <svg viewBox="0 0 960 440" className="w-full h-auto block select-none">
                    {/* Edges */}
                    {edges.map((edge, idx) => {
                      const from = positionedNodes.get(edge.fromNodeId);
                      const to = positionedNodes.get(edge.toNodeId);
                      if (!from || !to) return null;
                      const isCurrent = idx === replayIndex;
                      const isVisited = replayIndex >= 0 && idx <= replayIndex;
                      const strokeColor =
                        isCurrent
                          ? '#FFD65A'
                          : edge.provenance === 'ON-CHAIN VERIFIED'
                          ? '#4ADE80'
                          : edge.provenance === 'SOURCE VERIFIED'
                          ? '#72C9EB'
                          : edge.provenance === 'INFERRED'
                          ? '#F5BD37'
                          : '#FCA5A5';

                      return (
                        <g key={edge.id}>
                          <line
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={strokeColor}
                            strokeWidth={isCurrent ? 6 : isVisited ? 4 : 2.5}
                            strokeDasharray={edge.provenance === 'INFERRED' || edge.provenance === 'UNVERIFIED' ? '6 4' : undefined}
                            opacity={replayIndex >= 0 && !isVisited ? 0.35 : 0.95}
                          />
                          <rect
                            x={(from.x + to.x) / 2 - 44}
                            y={(from.y + to.y) / 2 - 12}
                            width="88"
                            height="22"
                            rx="6"
                            fill="#3D2212"
                            stroke={strokeColor}
                            strokeWidth="1.5"
                          />
                          <text
                            x={(from.x + to.x) / 2}
                            y={(from.y + to.y) / 2 + 2}
                            textAnchor="middle"
                            className="fill-[#FFF3D4] font-mono text-[9px] font-bold"
                          >
                            {formatAccountingMinor(edge.amountMinor, activeInv.accountingCurrency)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Nodes */}
                    {Array.from(positionedNodes.values()).map(({ x, y, node }) => {
                      const isActiveNode =
                        activeReplayEdge &&
                        (activeReplayEdge.fromNodeId === node.id || activeReplayEdge.toNodeId === node.id);
                      return (
                        <g
                          key={node.id}
                          onClick={() => setSelectedNode(node)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={x}
                            cy={y}
                            r={isActiveNode ? 28 : 23}
                            fill={
                              node.role === 'FOUNDATION'
                                ? '#9D65D7'
                                : node.role === 'PROJECT_TREASURY'
                                ? '#F5BD37'
                                : node.role === 'DEVELOPER'
                                ? '#4ADE80'
                                : '#FFF3D4'
                            }
                            stroke={isActiveNode ? '#FFFFFF' : '#3D2212'}
                            strokeWidth={isActiveNode ? 4 : 2.5}
                          />
                          <text x={x} y={y + 38} textAnchor="middle" className="fill-white text-[10px] font-extrabold">
                            {node.label.length > 18 ? `${node.label.slice(0, 16)}…` : node.label}
                          </text>
                          {node.address && (
                            <text x={x} y={y + 50} textAnchor="middle" className="fill-[#FFD65A] font-mono text-[8.5px]">
                              {shortenAddress(node.address)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {activeReplayEdge && (
                  <div className="bg-white rounded-2xl p-3.5 border-2 border-[#B45309] text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-[#3D2212]">
                        Step {replayIndex + 1} of {edges.length}: {activeReplayEdge.senderLabel} → {activeReplayEdge.receiverLabel}
                      </span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${PROVENANCE_BADGE[activeReplayEdge.provenance]}`}>
                        {activeReplayEdge.provenance}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-[#1E4610]">
                      Amount: {formatAccountingMinor(activeReplayEdge.amountMinor, activeInv.accountingCurrency)} · Date: {activeReplayEdge.txDate}
                    </div>
                    <div className="text-[#57341F]">
                      {activeReplayEdge.evidenceNote} {activeReplayEdge.txHash ? `· Tx: ${activeReplayEdge.txHash}` : ''}
                    </div>
                  </div>
                )}

                {selectedNode && (
                  <div className="bg-[#FFFDF5] rounded-2xl p-3 border border-[#8B542C] text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>{selectedNode.label}</strong> ({selectedNode.role}) ·{' '}
                      <span className="font-mono">{selectedNode.address || 'No wallet address'}</span>
                      {selectedNode.verifiedEthBalanceWei && (
                        <span> · Sepolia ETH Balance: {(Number(BigInt(selectedNode.verifiedEthBalanceWei)) / 1e18).toFixed(4)} ETH</span>
                      )}
                    </div>
                    <button type="button" onClick={() => setSelectedNode(null)} className="text-[#78350F] font-bold cursor-pointer">
                      Close
                    </button>
                  </div>
                )}
              </div>

              {/* Reconciliation Summary */}
              <div className="coc-parchment rounded-3xl p-5 space-y-4 print-report">
                <h2 className="font-display font-extrabold text-lg text-[#3D2212]">
                  Funding Reconciliation & Provenance Ledger
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="coc-gold-frame rounded-2xl p-3">
                    <div className="font-bold text-[#78350F]">Total Funding Received</div>
                    <div className="font-mono font-extrabold text-base text-[#1E4610] tabular-nums mt-0.5">
                      {formatAccountingMinor(activeInv.reconciliation.totalFundingReceivedMinor, activeInv.accountingCurrency)}
                    </div>
                  </div>
                  <div className="coc-stone-panel rounded-2xl p-3">
                    <div className="font-bold text-[#10496B]">Transferred Onward</div>
                    <div className="font-mono font-extrabold text-base text-[#3D2212] tabular-nums mt-0.5">
                      {formatAccountingMinor(activeInv.reconciliation.totalTransferredOnwardMinor, activeInv.accountingCurrency)}
                    </div>
                  </div>
                  <div className="coc-elixir-card rounded-2xl p-3">
                    <div className="font-bold text-[#49316C]">Reached Recipients</div>
                    <div className="font-mono font-extrabold text-base text-[#49316C] tabular-nums mt-0.5">
                      {formatAccountingMinor(activeInv.reconciliation.totalReachingRecipientsMinor, activeInv.accountingCurrency)}
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-3 border border-[#C89D66]">
                    <div className="font-bold text-[#57341F]">Tracked Remaining</div>
                    <div className="font-mono font-extrabold text-base text-[#3D2212] tabular-nums mt-0.5">
                      {formatAccountingMinor(activeInv.reconciliation.trackedRemainingBalanceMinor, activeInv.accountingCurrency)}
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-3 border border-[#C89D66]">
                    <div className="font-bold text-[#991B1B]">Unexplained Difference</div>
                    <div className="font-mono font-extrabold text-base text-[#991B1B] tabular-nums mt-0.5">
                      {formatAccountingMinor(activeInv.reconciliation.unexplainedDifferenceMinor, activeInv.accountingCurrency)}
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-3 border border-[#C89D66]">
                    <div className="font-bold text-[#78350F]">Unknown Destination</div>
                    <div className="font-mono font-extrabold text-base text-[#78350F] tabular-nums mt-0.5">
                      {formatAccountingMinor(activeInv.reconciliation.unknownDestinationMinor, activeInv.accountingCurrency)}
                    </div>
                  </div>
                </div>

                {activeInv.reconciliation.incompleteEvidenceNotes.length > 0 && (
                  <div className="rounded-2xl p-3 bg-[#FEF3C7] border border-[#B45309] text-xs text-[#78350F] space-y-1">
                    <div className="font-extrabold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Evidence & Verification Notes</span>
                    </div>
                    {activeInv.reconciliation.incompleteEvidenceNotes.map((n, i) => (
                      <div key={i}>• {n}</div>
                    ))}
                  </div>
                )}

                {/* Add Transfer Edge Form */}
                <form onSubmit={handleAddEdge} className="bg-white rounded-2xl p-4 border-2 border-[#C89D66] space-y-2.5 text-xs no-print">
                  <div className="font-display font-extrabold text-sm text-[#3D2212] flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#1E4610]" />
                    <span>Add Transfer / On-Chain Transaction Step</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={edgeStage}
                      onChange={(e) => setEdgeStage(e.target.value as TrailStage)}
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-bold"
                    >
                      <option value="SOURCE_TO_TREASURY">Source → Treasury</option>
                      <option value="TREASURY_TO_ORG">Treasury → Organisation</option>
                      <option value="ORG_TO_DEVELOPER">Organisation → Developer</option>
                      <option value="OTHER_ONCHAIN">Other Outgoing Transfer</option>
                    </select>
                    <input
                      type="text"
                      value={edgeSenderLabel}
                      onChange={(e) => setEdgeSenderLabel(e.target.value)}
                      required
                      placeholder="Sender label *"
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white"
                    />
                    <input
                      type="text"
                      value={edgeReceiverLabel}
                      onChange={(e) => setEdgeReceiverLabel(e.target.value)}
                      required
                      placeholder="Receiver label *"
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={edgeAmountMajor}
                      onChange={(e) => setEdgeAmountMajor(e.target.value)}
                      required
                      placeholder={`Amount (${activeInv.accountingCurrency})`}
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={edgeSenderAddress}
                      onChange={(e) => setEdgeSenderAddress(e.target.value)}
                      placeholder="Sender 0x (opt)"
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={edgeReceiverAddress}
                      onChange={(e) => setEdgeReceiverAddress(e.target.value)}
                      placeholder="Receiver 0x (opt)"
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-mono"
                    />
                    <input
                      type="date"
                      value={edgeDate}
                      onChange={(e) => setEdgeDate(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={edgeTxHash}
                      onChange={(e) => setEdgeTxHash(e.target.value)}
                      placeholder="Sepolia Tx Hash 0x... (optional)"
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-mono"
                    />
                    <select
                      value={edgeProvenance}
                      onChange={(e) => setEdgeProvenance(e.target.value as ProvenanceCategory)}
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white font-bold"
                    >
                      <option value="SOURCE VERIFIED">SOURCE VERIFIED (Manual Evidence)</option>
                      <option value="INFERRED">INFERRED (Unconfirmed Link)</option>
                      <option value="UNVERIFIED">UNVERIFIED</option>
                    </select>
                    <input
                      type="text"
                      value={edgeNote}
                      onChange={(e) => setEdgeNote(e.target.value)}
                      placeholder="Evidence note"
                      className="px-2.5 py-2 rounded-xl border border-[#C89D66] bg-white"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="coc-btn-green px-4 py-2 rounded-xl font-extrabold cursor-pointer">
                    Record Trail Transaction
                  </button>
                </form>

                {/* Trail Ledger Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b-2 border-[#C89D66] text-[#57341F]">
                        <th className="py-2 pr-3">Route</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 pr-3">Provenance</th>
                        <th className="py-2 pr-3">Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {edges.map((e) => (
                        <tr key={e.id} className="border-b border-[#E5D3B3]">
                          <td className="py-2 pr-3 font-bold text-[#3D2212]">
                            {e.senderLabel} → {e.receiverLabel}
                            <div className="text-[10px] font-normal text-[#57341F]">{e.txDate}</div>
                          </td>
                          <td className="py-2 pr-3 font-mono font-extrabold text-[#1E4610] tabular-nums">
                            {formatAccountingMinor(e.amountMinor, activeInv.accountingCurrency)}
                          </td>
                          <td className="py-2 pr-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-extrabold ${PROVENANCE_BADGE[e.provenance]}`}>
                              {e.provenance === 'ON-CHAIN VERIFIED' && <CheckCircle2 className="w-3 h-3" />}
                              {e.provenance}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-[#4A2E1B]">
                            {e.evidenceNote}
                            {e.txHash && (
                              <div className="font-mono text-[10px] text-[#10496B]">{shortenAddress(e.txHash)}</div>
                            )}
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
