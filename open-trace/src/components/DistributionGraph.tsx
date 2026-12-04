import React, { useMemo, useState } from 'react';
import { Castle, Coins, Filter, SortDesc, Users } from 'lucide-react';
import { calculateDistribution, formatAccountingMinor } from '../lib/distributionEngine';
import { shortenAddress } from '../lib/web3';
import type {
  AutoDistributionRecord,
  DeveloperAllocationLine,
  DeveloperRecord,
  DistributionVersionRecord,
  OrganisationRecord,
  ProjectRecord,
} from '../types';

interface DistributionGraphProps {
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  developers: DeveloperRecord[];
  latestDistribution: DistributionVersionRecord | null;
  latestAutoDistribution?: AutoDistributionRecord | null;
  onGoToSetup: () => void;
}

export function DistributionGraph({
  project,
  organisations,
  developers,
  latestDistribution,
  latestAutoDistribution,
  onGoToSetup,
}: DistributionGraphProps) {
  const [expandedOrgs, setExpandedOrgs] = useState<Record<string, boolean>>({});
  const [orgFilter, setOrgFilter] = useState<string>('ALL');
  const [sortByScore, setSortByScore] = useState<boolean>(true);
  const [selectedDev, setSelectedDev] = useState<DeveloperAllocationLine | null>(null);
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);

  const calc = useMemo(() => {
    if (!project) return null;
    return calculateDistribution(project, organisations, developers);
  }, [project, organisations, developers]);

  if (!project || !calc) {
    return (
      <div className="coc-parchment rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto my-6">
        <h2 className="font-display font-extrabold text-xl text-[#3D2212]">Contribution Village Empty</h2>
        <p className="text-sm text-[#57341F]">
          Create your project and add organisations and developers to watch your living contribution village take shape.
        </p>
        <button type="button" onClick={onGoToSetup} className="coc-btn-green px-6 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
          Go to Projects
        </button>
      </div>
    );
  }

  // Merge live calculations with any settled tx hashes from latest distribution
  const settledMap = new Map(
    (latestDistribution?.developerAllocations || []).map((d) => [d.developerId, d])
  );
  const activeDevLines = calc.developerAllocations.map((line) => {
    const settled = settledMap.get(line.developerId);
    if (settled && settled.paymentStatus === 'PAID') {
      return { ...line, paymentStatus: settled.paymentStatus, txHash: settled.txHash };
    }
    return line;
  });

  const visibleOrgs = calc.organisationAllocations.filter((o) => orgFilter === 'ALL' || o.organisationId === orgFilter);
  const maxOrgScore = Math.max(1, ...visibleOrgs.map((o) => o.totalScore));
  const maxDevScore = Math.max(1, ...activeDevLines.map((d) => d.contributionScore));

  const centerX = 480;
  const centerY = 340;
  const orgRingRadius = 158;
  const devRingRadius = 278;

  const toggleOrg = (orgId: string) => {
    setExpandedOrgs((prev) => ({
      ...prev,
      [orgId]: prev[orgId] === undefined ? false : !prev[orgId],
    }));
  };

  return (
    <div className="space-y-5">
      <div className="coc-parchment rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-[#3D2212]">Living Contribution Village Graph</h1>
          <p className="text-xs sm:text-sm text-[#57341F] mt-0.5">
            Central Town Hall represents <strong>{project.name}</strong>. Connected Guild Castles represent
            organisations, and branch thickness scales directly with each developer&apos;s contribution score.
          </p>
          {latestAutoDistribution && (
            <p className="text-xs font-extrabold text-[#49316C] mt-1.5 tabular-nums">
              Latest Auto Distribution Saved: {formatAccountingMinor(latestAutoDistribution.totalAllocatedMinor, project.accountingCurrency)} allocated across {latestAutoDistribution.developerAllocations.length} developers · {latestAutoDistribution.allocationStatus}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#57341F]" />
            <select
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border-2 border-[#C89D66] bg-white font-bold text-[#3D2212]"
              aria-label="Filter village by organisation"
            >
              <option value="ALL">All Guilds ({calc.organisationAllocations.length})</option>
              {calc.organisationAllocations.map((o) => (
                <option key={o.organisationId} value={o.organisationId}>
                  {o.organisationName}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setSortByScore((v) => !v)}
            className={`px-3.5 py-1.5 rounded-xl font-extrabold cursor-pointer flex items-center gap-1 ${
              sortByScore ? 'coc-btn-gold' : 'bg-white border-2 border-[#C89D66] text-[#3D2212]'
            }`}
          >
            <SortDesc className="w-3.5 h-3.5" />
            <span>Sort Branches by Score</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Main Interactive Village Map */}
        <div className="xl:col-span-8 coc-gold-frame rounded-3xl p-3 space-y-2.5">
          <div className="relative rounded-2xl overflow-hidden border-2 border-[#78350F] bg-[#4FA434]">
            {/* Rich Fantasy Terrain Backdrop */}
            <img
              src="/src/assets/images/kingdom_map_terrain_1796414396029.jpg"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
            />

            <svg viewBox="0 0 960 680" className="relative z-10 w-full h-auto block select-none">
              <defs>
                <radialGradient id="villageGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FFF3D4" stopOpacity="0.65" />
                  <stop offset="60%" stopColor="#A3E635" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#285B35" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx={centerX} cy={centerY} r="325" fill="url(#villageGlow)" />
              <circle cx={centerX} cy={centerY} r={orgRingRadius} fill="none" stroke="#FFF3D4" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="6 6" />
              <circle cx={centerX} cy={centerY} r={devRingRadius} fill="none" stroke="#FFD65A" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="4 6" />

              {/* Organisations (Guild Halls) & Developer Branches */}
              {visibleOrgs.map((org, orgIdx) => {
                const orgAngle = (orgIdx / Math.max(1, visibleOrgs.length)) * Math.PI * 2 - Math.PI / 2;
                const orgX = centerX + Math.cos(orgAngle) * orgRingRadius;
                const orgY = centerY + Math.sin(orgAngle) * orgRingRadius;
                const orgRatio = org.totalScore / maxOrgScore;
                const roadWidth = 4 + orgRatio * 8;
                const castleScale = 0.85 + orgRatio * 0.35;
                const isExpanded = expandedOrgs[org.organisationId] !== false;

                let orgDevs = activeDevLines.filter((d) => d.organisationId === org.organisationId);
                if (sortByScore) {
                  orgDevs = [...orgDevs].sort((a, b) => b.contributionScore - a.contributionScore);
                }
                const sectorSpan = Math.min(Math.PI / 2.1, (Math.PI * 1.8) / Math.max(1, visibleOrgs.length));

                return (
                  <g key={org.organisationId}>
                    {/* Cobblestone & Gold Road from Central Town Hall -> Guild Hall */}
                    <line
                      x1={centerX}
                      y1={centerY}
                      x2={orgX}
                      y2={orgY}
                      stroke="#57341F"
                      strokeWidth={roadWidth + 4}
                      strokeLinecap="round"
                    />
                    <line
                      x1={centerX}
                      y1={centerY}
                      x2={orgX}
                      y2={orgY}
                      stroke="#F5BD37"
                      strokeWidth={roadWidth}
                      strokeLinecap="round"
                    />

                    {/* Developer Supply Branches from Guild Hall -> Builder Towers */}
                    {isExpanded &&
                      orgDevs.map((dev, devIdx) => {
                        const offset =
                          orgDevs.length === 1 ? 0 : (devIdx / (orgDevs.length - 1) - 0.5) * sectorSpan;
                        const devAngle = orgAngle + offset;
                        const devX = centerX + Math.cos(devAngle) * devRingRadius;
                        const devY = centerY + Math.sin(devAngle) * devRingRadius;
                        const devRatio = dev.contributionScore / maxDevScore;
                        const branchWidth = 2.5 + devRatio * 8.5; // Larger branch for higher contribution
                        const towerRadius = 15 + devRatio * 12;
                        const isPaid = dev.paymentStatus === 'PAID';
                        const branchColor = isPaid ? '#4ADE80' : devRatio >= 0.75 ? '#FFD65A' : '#B57CEB';
                        const roofColor = isPaid ? '#15803D' : devRatio >= 0.75 ? '#D97706' : '#793EB9';
                        const isSelected = selectedDev?.developerId === dev.developerId;

                        return (
                          <g
                            key={dev.developerId}
                            className="cursor-pointer"
                            onClick={() => setSelectedDev(dev)}
                            onMouseEnter={() =>
                              setHoveredInfo(
                                `${dev.fullName} (${org.organisationName}) · Score: ${dev.contributionScore.toFixed(
                                  1
                                )} · Share: ${dev.sharePercentage.toFixed(1)}% · Payout: ${formatAccountingMinor(
                                  dev.allocationAccountingMinor,
                                  project.accountingCurrency
                                )}`
                              )
                            }
                            onMouseLeave={() => setHoveredInfo(null)}
                          >
                            {/* Branch border & colored energy stream */}
                            <line
                              x1={orgX}
                              y1={orgY}
                              x2={devX}
                              y2={devY}
                              stroke="#3D2212"
                              strokeWidth={branchWidth + 3}
                              strokeLinecap="round"
                            />
                            <line
                              x1={orgX}
                              y1={orgY}
                              x2={devX}
                              y2={devY}
                              stroke={branchColor}
                              strokeWidth={branchWidth}
                              strokeLinecap="round"
                            />

                            {/* Builder Tower / Hut */}
                            <circle
                              cx={devX}
                              cy={devY}
                              r={towerRadius + 3}
                              fill={isSelected ? '#FFFFFF' : '#3D2212'}
                            />
                            <circle cx={devX} cy={devY} r={towerRadius} fill="#FFF3D4" stroke={roofColor} strokeWidth="3.5" />
                            {/* Miniature Clash Roof Cone */}
                            <polygon
                              points={`${devX},${devY - towerRadius * 0.8} ${devX - towerRadius * 0.65},${devY - 1} ${
                                devX + towerRadius * 0.65
                              },${devY - 1}`}
                              fill={roofColor}
                              stroke="#3D2212"
                              strokeWidth="1.5"
                            />
                            <text
                              x={devX}
                              y={devY + towerRadius * 0.45}
                              textAnchor="middle"
                              className="fill-[#3D2212] font-mono text-[10px] font-extrabold"
                            >
                              {dev.contributionScore.toFixed(0)}
                            </text>

                            {/* Developer Banner Tag */}
                            <rect
                              x={devX - 52}
                              y={devY + towerRadius + 5}
                              width="104"
                              height="27"
                              rx="6"
                              fill="#57341F"
                              stroke="#F5BD37"
                              strokeWidth="1.5"
                            />
                            <text
                              x={devX}
                              y={devY + towerRadius + 16}
                              textAnchor="middle"
                              className="fill-[#FFF3D4] text-[9.5px] font-bold"
                            >
                              {dev.fullName.length > 14 ? `${dev.fullName.slice(0, 12)}…` : dev.fullName}
                            </text>
                            <text
                              x={devX}
                              y={devY + towerRadius + 27}
                              textAnchor="middle"
                              className="fill-[#FFD65A] font-mono text-[9px] font-bold"
                            >
                              {formatAccountingMinor(dev.allocationAccountingMinor, project.accountingCurrency)}
                            </text>
                          </g>
                        );
                      })}

                    {/* Guild Hall Castle Node (Organisation) */}
                    <g
                      className="cursor-pointer"
                      transform={`translate(${orgX}, ${orgY}) scale(${castleScale})`}
                      onClick={() => toggleOrg(org.organisationId)}
                      onMouseEnter={() =>
                        setHoveredInfo(
                          `${org.organisationName} · ${org.developerCount} devs · ${org.sharePercentage.toFixed(
                            1
                          )}% · Total: ${formatAccountingMinor(
                            org.allocationAccountingMinor,
                            project.accountingCurrency
                          )}`
                        )
                      }
                      onMouseLeave={() => setHoveredInfo(null)}
                    >
                      <circle cx="0" cy="0" r="36" fill="#57341F" stroke="#F5BD37" strokeWidth="3.5" />
                      {/* Castle Battlements */}
                      <rect x="-18" y="-14" width="36" height="20" rx="3" fill="#8B949C" stroke="#3D2212" strokeWidth="2" />
                      <polygon points="0,-30 -22,-13 22,-13" fill="#B45309" stroke="#3D2212" strokeWidth="2" />
                      <rect x="-6" y="-4" width="12" height="10" rx="1.5" fill="#3D2212" />
                    </g>

                    {/* Guild Label Plaque (kept unscaled for crisp reading) */}
                    <g
                      className="cursor-pointer"
                      onClick={() => toggleOrg(org.organisationId)}
                    >
                      <rect
                        x={orgX - 64}
                        y={orgY + 34}
                        width="128"
                        height="30"
                        rx="8"
                        fill="#3D2212"
                        stroke="#FFD65A"
                        strokeWidth="2"
                      />
                      <text x={orgX} y={orgY + 47} textAnchor="middle" className="fill-white text-[10px] font-extrabold">
                        {org.organisationName.length > 16
                          ? `${org.organisationName.slice(0, 14)}…`
                          : org.organisationName}
                      </text>
                      <text x={orgX} y={orgY + 59} textAnchor="middle" className="fill-[#FFD65A] font-mono text-[9px] font-bold">
                        {org.developerCount} devs · {org.sharePercentage.toFixed(1)}% ·{' '}
                        {formatAccountingMinor(org.allocationAccountingMinor, project.accountingCurrency)}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Central Project Grand Town Hall Building */}
              <g
                onMouseEnter={() =>
                  setHoveredInfo(
                    `${project.name} · Total Funding: ${formatAccountingMinor(
                      calc.distributableAccountingMinor,
                      project.accountingCurrency
                    )} · Total Village Score: ${calc.totalScore.toFixed(1)}`
                  )
                }
                onMouseLeave={() => setHoveredInfo(null)}
              >
                <circle cx={centerX} cy={centerY} r="64" fill="#285B35" stroke="#FFD65A" strokeWidth="4.5" />
                {/* Town Hall Citadel Illustration */}
                <rect x={centerX - 30} y={centerY - 22} width="60" height="32" rx="4" fill="#FFF3D4" stroke="#3D2212" strokeWidth="2.5" />
                <polygon
                  points={`${centerX},${centerY - 46} ${centerX - 36},${centerY - 20} ${centerX + 36},${centerY - 20}`}
                  fill="#DC2626"
                  stroke="#3D2212"
                  strokeWidth="2.5"
                />
                <polygon
                  points={`${centerX},${centerY - 46} ${centerX - 16},${centerY - 28} ${centerX + 16},${centerY - 28}`}
                  fill="#F5BD37"
                  stroke="#3D2212"
                  strokeWidth="1.5"
                />
                <rect x={centerX - 9} y={centerY - 8} width="18" height="18" rx="3" fill="#57341F" />
                <rect
                  x={centerX - 74}
                  y={centerY + 14}
                  width="148"
                  height="38"
                  rx="9"
                  fill="#3D2212"
                  stroke="#F5BD37"
                  strokeWidth="2.5"
                />
                <text x={centerX} y={centerY + 30} textAnchor="middle" className="fill-[#FFD65A] text-[11px] font-extrabold">
                  {project.name.length > 18 ? `${project.name.slice(0, 16)}…` : project.name}
                </text>
                <text x={centerX} y={centerY + 44} textAnchor="middle" className="fill-white font-mono text-[10px] font-bold">
                  {formatAccountingMinor(calc.distributableAccountingMinor, project.accountingCurrency)}
                </text>
              </g>
            </svg>

            {hoveredInfo && (
              <div className="relative z-20 bg-[#3D2212] text-[#FFF3D4] text-xs px-4 py-2 border-t-2 border-[#F5BD37] font-bold">
                {hoveredInfo}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-[#3D2212] px-2 pb-1">
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-[#FFD65A] border-2 border-[#3D2212] inline-block" /> Gold Top Contributor Branch
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-[#B57CEB] border-2 border-[#3D2212] inline-block" /> Elixir Active Contributor
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-[#4ADE80] border-2 border-[#3D2212] inline-block" /> Settled On-Chain
            </span>
          </div>
        </div>

        {/* Right Village Ledger Panel */}
        <div className="xl:col-span-4 coc-parchment rounded-3xl p-5 space-y-4">
          {selectedDev ? (
            <>
              <div className="flex items-start justify-between gap-2 border-b-2 border-[#C89D66] pb-3">
                <div>
                  <div className="text-xs font-extrabold text-[#793EB9] uppercase">{selectedDev.organisationName}</div>
                  <h2 className="font-display font-extrabold text-xl text-[#3D2212]">{selectedDev.fullName}</h2>
                  <div className="text-xs font-bold text-[#57341F]">{selectedDev.contributionLevel}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDev(null)}
                  className="text-xs font-bold text-[#78350F] hover:underline cursor-pointer"
                >
                  All Guilds
                </button>
              </div>

              <p className="text-xs text-[#4A2E1B] bg-white/80 rounded-xl p-3 border border-[#C89D66]">
                {selectedDev.workDescription}
              </p>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="coc-elixir-card rounded-2xl p-3">
                  <div className="text-[#49316C] font-bold">Contribution Score</div>
                  <div className="font-mono font-extrabold text-xl text-[#49316C] tabular-nums">
                    {selectedDev.contributionScore.toFixed(1)}
                  </div>
                </div>
                <div className="coc-gold-frame rounded-2xl p-3">
                  <div className="text-[#78350F] font-bold">Allocation ({selectedDev.sharePercentage.toFixed(1)}%)</div>
                  <div className="font-mono font-extrabold text-lg text-[#1E4610] tabular-nums">
                    {formatAccountingMinor(selectedDev.allocationAccountingMinor, project.accountingCurrency)}
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-[#C89D66]/60">
                  <span className="font-bold text-[#57341F]">Quantity / Quality / Impact</span>
                  <span className="font-mono font-extrabold text-[#3D2212]">
                    {selectedDev.workQuantity} / {selectedDev.quality} / {selectedDev.technicalImpact}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#C89D66]/60">
                  <span className="font-bold text-[#57341F]">MetaMask Wallet</span>
                  <span className="font-mono font-bold text-[#3D2212]">
                    {selectedDev.walletAddress ? shortenAddress(selectedDev.walletAddress) : 'Not set'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-bold text-[#57341F]">Settlement Status</span>
                  <span className="font-extrabold text-[#1E4610]">{selectedDev.paymentStatus}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 font-display font-extrabold text-base text-[#3D2212]">
                <Castle className="w-5 h-5 text-[#B45309]" />
                <span>Guild Contribution Ranking</span>
              </div>
              <p className="text-xs text-[#57341F]">
                Click any Guild Castle to toggle branches, or click a Developer Tower to view full details.
              </p>
              <div className="space-y-2.5 pt-1">
                {[...calc.organisationAllocations]
                  .sort((a, b) => b.totalScore - a.totalScore)
                  .map((org) => (
                    <div key={org.organisationId} className="coc-gold-frame rounded-2xl p-3 text-xs space-y-1">
                      <div className="flex justify-between font-extrabold text-[#3D2212]">
                        <span className="flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#78350F]" />
                          {org.organisationName}
                        </span>
                        <span className="font-mono tabular-nums">{org.sharePercentage.toFixed(1)}%</span>
                      </div>
                      <div className="flex justify-between text-[#57341F] font-mono font-bold tabular-nums">
                        <span>
                          {org.developerCount} devs · Score {org.totalScore.toFixed(1)}
                        </span>
                        <span className="text-[#1E4610] flex items-center gap-1">
                          <Coins className="w-3 h-3" />
                          {formatAccountingMinor(org.allocationAccountingMinor, project.accountingCurrency)}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
