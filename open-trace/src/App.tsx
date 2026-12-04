import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Building2,
  Castle,
  Coins,
  FileText,
  FlaskConical,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Network,
  Radar,
  Route,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  type CalculatedDistributionResult,
  formatAccountingMinor,
} from './lib/distributionEngine';
import {
  connectMetaMaskSession,
  getInjectedProvider,
  parseChainIdDecimal,
  reconnectAuthorizedMetaMask,
  requestSwitchToSepolia,
  shortenAddress,
  type WalletSessionState,
} from './lib/web3';
import { SEPOLIA_CHAIN_ID_DECIMAL } from './lib/contractConfig';
import { apiFetchJson } from './lib/apiClient';
import { useAiAssistant } from './hooks/useAiAssistant';
import type {
  NavSection,
  OpenTraceState,
  OrganisationRecord,
  VoiceExtractedOrganisationItem,
} from './types';
import { LandingPage, OpenTraceLogo } from './components/LandingPage';
import { ProjectSetupView } from './components/ProjectSetupView';
import { OrgsAndDevelopersView } from './components/OrgsAndDevelopersView';
import { DistributionGraph } from './components/DistributionGraph';
import { AutoDistributionView } from './components/AutoDistributionView';
import { AllocationAndBlockchainView } from './components/AllocationAndBlockchainView';
import { GeminiInvestigatorView } from './components/GeminiInvestigatorView';
import { FloatingAIChatbot } from './components/FloatingAIChatbot';
import { MoneyTrailReplayView } from './components/MoneyTrailReplayView';
import { DependencyRescueRadarView } from './components/DependencyRescueRadarView';
import { WhatIfSimulatorView } from './components/WhatIfSimulatorView';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'projects', label: 'Projects', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'organisations', label: 'Organisations', icon: <Building2 className="w-4 h-4" /> },
  { id: 'developers', label: 'Developers', icon: <Users className="w-4 h-4" /> },
  { id: 'graph', label: 'Distribution Graph', icon: <Network className="w-4 h-4" /> },
  { id: 'auto-distribute', label: 'Auto Distribution', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'distribute', label: 'Fund Distribution', icon: <Coins className="w-4 h-4" /> },
  { id: 'history', label: 'Transaction History', icon: <FileText className="w-4 h-4" /> },
  { id: 'money-trail', label: 'Money Trail Replay', icon: <Route className="w-4 h-4" /> },
  { id: 'dependency-radar', label: 'Dependency Rescue Radar', icon: <Radar className="w-4 h-4" /> },
  { id: 'what-if', label: 'What If? Simulator', icon: <FlaskConical className="w-4 h-4" /> },
  { id: 'gemini-investigator', label: 'Gemini Investigator', icon: <Bot className="w-4 h-4" /> },
];

const VALID_SECTIONS = new Set<NavSection>([
  'landing',
  'dashboard',
  'projects',
  'organisations',
  'developers',
  'graph',
  'auto-distribute',
  'distribute',
  'history',
  'money-trail',
  'dependency-radar',
  'what-if',
  'gemini-investigator',
]);

function readSectionFromHash(): NavSection {
  const h = window.location.hash.replace(/^#\/?/, '').trim() as NavSection;
  return VALID_SECTIONS.has(h) ? h : 'landing';
}

interface RawServerCalc {
  totalScore: number;
  distributableAccountingMinor: string;
  distributableTokenMinor: string;
  organisationAllocations: CalculatedDistributionResult['organisationAllocations'];
  developerAllocations: CalculatedDistributionResult['developerAllocations'];
  payableCount: number;
  invalidWalletCount: number;
  duplicateWalletCount: number;
}

function hydrateCalc(raw: RawServerCalc | null): CalculatedDistributionResult | null {
  if (!raw) return null;
  return {
    ...raw,
    distributableAccountingMinor: BigInt(raw.distributableAccountingMinor || '0'),
    distributableTokenMinor: BigInt(raw.distributableTokenMinor || '0'),
  };
}

export default function App() {
  const [section, setSection] = useState<NavSection>(() => readSectionFromHash());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [chatbotOpen, setChatbotOpen] = useState(false);

  const [state, setState] = useState<OpenTraceState>({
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
    settings: { distributionContractAddress: '', defaultTokenAddress: '' },
  });
  const [calculation, setCalculation] = useState<CalculatedDistributionResult | null>(null);
  const [loadingState, setLoadingState] = useState(true);
  const [stagedVoiceOrgs, setStagedVoiceOrgs] = useState<VoiceExtractedOrganisationItem[]>([]);

  const [walletSession, setWalletSession] = useState<WalletSessionState>({
    status: 'DISCONNECTED',
    account: null,
    chainIdHex: null,
    chainIdDecimal: null,
    isSepolia: false,
    isMetaMask: false,
    error: null,
  });

  const navigate = useCallback((next: NavSection) => {
    if (!VALID_SECTIONS.has(next)) return;
    setSection(next);
    setSidebarOpen(false);
    window.location.hash = next === 'landing' ? '' : `#/${next}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const applyServerPayload = useCallback(
    (data: { state: OpenTraceState; calculation?: unknown }) => {
      setState((prev) => ({
        ...prev,
        ...data.state,
        conversations: Array.isArray(data.state.conversations) ? data.state.conversations : prev.conversations,
        moneyTrailInvestigations: Array.isArray(data.state.moneyTrailInvestigations)
          ? data.state.moneyTrailInvestigations
          : prev.moneyTrailInvestigations,
        dependencyInvestigations: Array.isArray(data.state.dependencyInvestigations)
          ? data.state.dependencyInvestigations
          : prev.dependencyInvestigations,
        whatIfScenarios: Array.isArray(data.state.whatIfScenarios) ? data.state.whatIfScenarios : prev.whatIfScenarios,
      }));
      if (data.calculation !== undefined) {
        setCalculation(hydrateCalc(data.calculation as RawServerCalc | null));
      }
    },
    []
  );

  const ai = useAiAssistant({
    conversations: state.conversations,
    currentSection: section,
    onApplyServerState: applyServerPayload,
    onNavigate: navigate,
  });

  const refreshState = useCallback(async () => {
    try {
      const data = await apiFetchJson<{ state: OpenTraceState; calculation?: unknown }>('/api/state');
      applyServerPayload(data);
    } catch {
      // Keep clean initial empty state if initial fetch fails
    } finally {
      setLoadingState(false);
    }
  }, [applyServerPayload]);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  useEffect(() => {
    const onHash = () => setSection(readSectionFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Reconnect authorized MetaMask & subscribe to EIP-1193 events
  useEffect(() => {
    reconnectAuthorizedMetaMask().then((session) => {
      if (session) setWalletSession(session);
    });

    const provider = getInjectedProvider();
    if (!provider?.on) return;

    const handleAccountsChanged = (accounts: unknown) => {
      const arr = Array.isArray(accounts) ? (accounts as string[]) : [];
      if (arr.length === 0) {
        setWalletSession((prev) => ({ ...prev, status: 'DISCONNECTED', account: null }));
      } else {
        setWalletSession((prev) => ({
          ...prev,
          status: prev.isSepolia ? 'CONNECTED' : 'WRONG_NETWORK',
          account: arr[0],
        }));
      }
    };

    const handleChainChanged = (chainHex: unknown) => {
      const hex = String(chainHex || '');
      const dec = parseChainIdDecimal(hex);
      const isSep = dec === SEPOLIA_CHAIN_ID_DECIMAL;
      setWalletSession((prev) => ({
        ...prev,
        chainIdHex: hex,
        chainIdDecimal: dec,
        isSepolia: isSep,
        status: prev.account ? (isSep ? 'CONNECTED' : 'WRONG_NETWORK') : 'DISCONNECTED',
        error: isSep ? null : 'Network changed away from Ethereum Sepolia Testnet (11155111).',
      }));
    };

    const handleDisconnect = () => {
      setWalletSession({
        status: 'DISCONNECTED',
        account: null,
        chainIdHex: null,
        chainIdDecimal: null,
        isSepolia: false,
        isMetaMask: Boolean(provider.isMetaMask),
        error: null,
      });
    };

    provider.on('accountsChanged', handleAccountsChanged);
    provider.on('chainChanged', handleChainChanged);
    provider.on('disconnect', handleDisconnect);

    return () => {
      provider.removeListener?.('accountsChanged', handleAccountsChanged);
      provider.removeListener?.('chainChanged', handleChainChanged);
      provider.removeListener?.('disconnect', handleDisconnect);
    };
  }, []);

  const handleConnectMetaMask = async () => {
    const res = await connectMetaMaskSession();
    setWalletSession(res);
  };

  const handleDisconnectMetaMask = () => {
    setWalletSession({
      status: 'DISCONNECTED',
      account: null,
      chainIdHex: null,
      chainIdDecimal: null,
      isSepolia: false,
      isMetaMask: Boolean(getInjectedProvider()?.isMetaMask),
      error: null,
    });
  };

  const handleSwitchSepolia = async () => {
    const res = await requestSwitchToSepolia();
    if (!res.ok) {
      setWalletSession((prev) => ({ ...prev, error: res.error || 'Unable to switch to Sepolia.' }));
      return;
    }
    const updated = await connectMetaMaskSession();
    setWalletSession(updated);
  };

  async function postJson<T = { state: OpenTraceState; calculation?: unknown } & Record<string, any>>(
    url: string,
    body: unknown
  ): Promise<T> {
    return await apiFetchJson<T>(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const latestDist = state.distributions[0] || null;
  const latestAutoDist = state.autoDistributions[0] || null;
  const totalPaidMinor = latestDist
    ? latestDist.developerAllocations
        .filter((d) => d.paymentStatus === 'PAID')
        .reduce((acc, d) => acc + BigInt(d.allocationAccountingMinor), 0n)
    : 0n;

  if (section === 'landing') {
    return (
      <>
        <LandingPage
          state={state}
          onEnterVillage={() => navigate('dashboard')}
          onNavigate={navigate}
          onOpenChatbot={(starterQuestion) => {
            setChatbotOpen(true);
            if (starterQuestion) {
              void ai.sendMessage(starterQuestion);
            }
          }}
        />
        <FloatingAIChatbot
          currentSection="landing"
          ai={ai}
          isOpen={chatbotOpen}
          setIsOpen={setChatbotOpen}
          onExpandFull={() => {
            setChatbotOpen(false);
            navigate('gemini-investigator');
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col coc-grass-canvas text-[#2B1A0E]">
      {/* Carved Wood Top Application Bar */}
      <header className="sticky top-0 z-40 coc-wood-bar text-[#FFF3D4] no-print">
        <div className="px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-xl border-2 border-[#3D2212] bg-[#57341F] text-[#FFD65A] cursor-pointer"
            >
              {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('landing')}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <OpenTraceLogo className="w-8 h-8" />
              <span className="font-display font-extrabold text-lg tracking-tight text-[#FFD65A] coc-title-emboss">
                OPEN TRACE
              </span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FFF3D4]">
              <span
                className={`w-2.5 h-2.5 rounded-full border border-[#3D2212] ${
                  walletSession.account && walletSession.isSepolia ? 'bg-[#4ADE80]' : 'bg-[#F5BD37]'
                }`}
              />
              {walletSession.isSepolia ? 'Sepolia Connected' : walletSession.account ? 'Switch to Sepolia' : 'Wallet Disconnected'}
            </span>
            <button
              type="button"
              onClick={handleConnectMetaMask}
              className="coc-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{walletSession.account ? shortenAddress(walletSession.account) : 'Connect MetaMask'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Carved Wood Village Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } fixed lg:sticky top-16 left-0 z-30 w-64 h-[calc(100vh-4rem)] coc-wood-panel rounded-none border-t-0 border-l-0 border-b-0 p-3.5 overflow-y-auto transition-transform shrink-0 no-print`}
        >
          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-left ${
                    active
                      ? 'coc-btn-gold'
                      : 'text-[#FFF3D4] hover:bg-[#3D2212]/60 border-2 border-transparent'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-black/50 z-20 lg:hidden"
            aria-hidden="true"
          />
        )}

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-24">
          {loadingState ? (
            <div className="coc-parchment rounded-3xl p-8 text-center text-sm font-bold text-[#57341F]">
              Loading contribution village...
            </div>
          ) : section === 'dashboard' ? (
            !state.project ? (
              <div className="coc-parchment rounded-3xl p-8 sm:p-10 text-center max-w-2xl mx-auto my-6 space-y-5">
                <div className="w-24 h-24 rounded-2xl overflow-hidden border-3 border-[#B45309] mx-auto shadow-md">
                  <img
                    src="/src/assets/images/village_hero_landscape_1796414395567.jpg"
                    alt="Contribution Village"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#3D2212]">
                  START YOUR CONTRIBUTION VILLAGE
                </h1>
                <p className="text-sm sm:text-base text-[#57341F] max-w-lg mx-auto">
                  Your village begins clean and empty. Create your project and manually add participating organisations
                  and developers to distribute grants transparently.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('projects')}
                    className="coc-btn-green px-7 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer"
                  >
                    START YOUR PROJECT
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('money-trail')}
                    className="coc-btn-gold px-5 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer"
                  >
                    Money Trail Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('dependency-radar')}
                    className="coc-btn-elixir px-5 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer"
                  >
                    Dependency Rescue Radar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Village Kingdom Hero Header */}
                <div className="coc-parchment rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-[#B45309] shrink-0 hidden sm:block">
                      <img
                        src="/src/assets/images/village_hero_landscape_1796414395567.jpg"
                        alt="Project Village"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold text-[#793EB9] uppercase tracking-wider">
                        Town Hall · Active Project
                      </div>
                      <h1 className="font-display font-extrabold text-2xl text-[#3D2212] mt-0.5">
                        {state.project.name}
                      </h1>
                      <p className="text-sm font-medium text-[#57341F] mt-0.5">
                        Funding Source: {state.project.fundingOrganisation}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('organisations')}
                      className="coc-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                    >
                      Manage Guilds
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('graph')}
                      className="coc-btn-green px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                    >
                      Village Graph
                    </button>
                  </div>
                </div>

                {/* Treasure & Resource Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="coc-gold-frame rounded-2xl p-4">
                    <div className="text-xs font-extrabold text-[#78350F]">Total Treasury</div>
                    <div className="font-mono font-extrabold text-xl text-[#1E4610] tabular-nums mt-1">
                      {formatAccountingMinor(state.project.totalFundingMinor, state.project.accountingCurrency)}
                    </div>
                  </div>
                  <div className="coc-parchment rounded-2xl p-4">
                    <div className="text-xs font-extrabold text-[#57341F]">Guilds & Builders</div>
                    <div className="font-mono font-extrabold text-xl text-[#3D2212] tabular-nums mt-1">
                      {state.organisations.length} Orgs · {state.developers.length} Devs
                    </div>
                  </div>
                  <div className="coc-elixir-card rounded-2xl p-4">
                    <div className="text-xs font-extrabold text-[#49316C]">Combined Score</div>
                    <div className="font-mono font-extrabold text-xl text-[#49316C] tabular-nums mt-1">
                      {(calculation?.totalScore ?? 0).toFixed(1)}
                    </div>
                  </div>
                  <div className="coc-stone-panel rounded-2xl p-4">
                    <div className="text-xs font-extrabold text-[#10496B]">Settled On-Chain (Paid)</div>
                    <div className="font-mono font-extrabold text-xl text-[#1E4610] tabular-nums mt-1">
                      {formatAccountingMinor(totalPaidMinor, state.project.accountingCurrency)}
                    </div>
                    <div className="text-[11px] font-semibold text-[#57341F] mt-0.5 tabular-nums">
                      {latestAutoDist
                        ? `Auto Allocated: ${formatAccountingMinor(latestAutoDist.totalAllocatedMinor, state.project.accountingCurrency)} (${state.autoDistributions.length} saved)`
                        : 'No Auto Distribution run yet'}
                    </div>
                  </div>
                </div>

                {/* Organisation Treasury Shares */}
                <div className="coc-parchment rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
                      <Castle className="w-5 h-5 text-[#B45309]" />
                      <span>Organisation Contribution & Allocation Overview</span>
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => navigate('auto-distribute')}
                        className="coc-btn-elixir px-4 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                      >
                        Auto Distribution
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('money-trail')}
                        className="coc-btn-gold px-4 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                      >
                        Money Trail
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('what-if')}
                        className="coc-btn-sky px-4 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                      >
                        What If?
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('distribute')}
                        className="coc-btn-green px-4 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                      >
                        Distribute via MetaMask
                      </button>
                    </div>
                  </div>

                  {state.organisations.length === 0 ? (
                    <p className="text-xs font-semibold text-[#57341F]">
                      No organisations added yet. Open <strong>Organisations</strong> to add guilds.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {calculation?.organisationAllocations.map((org) => (
                        <div key={org.organisationId} className="space-y-1 text-xs">
                          <div className="flex justify-between font-bold text-[#3D2212]">
                            <span>
                              {org.organisationName} ({org.developerCount} devs · Score {org.totalScore.toFixed(1)})
                            </span>
                            <span className="font-mono font-extrabold text-[#1E4610] tabular-nums">
                              {formatAccountingMinor(org.allocationAccountingMinor, state.project!.accountingCurrency)} (
                              {org.sharePercentage.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-3 rounded-full bg-[#E5D3B3] border border-[#8B542C] overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#9D65D7] to-[#F5BD37]"
                              style={{ width: `${Math.min(100, org.sharePercentage)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          ) : section === 'projects' ? (
            <ProjectSetupView
              project={state.project}
              stagedVoiceOrgsCount={stagedVoiceOrgs.length}
              onStageVoiceOrgs={(orgs) => setStagedVoiceOrgs(orgs)}
              onSaveProject={async (payload) => {
                const res = await postJson('/api/project', payload);
                applyServerPayload(res);
              }}
              onResetProject={async () => {
                const res = await postJson('/api/project/reset', {});
                setStagedVoiceOrgs([]);
                applyServerPayload(res);
              }}
              onGoToOrgs={() => navigate('organisations')}
            />
          ) : section === 'organisations' || section === 'developers' ? (
            <OrgsAndDevelopersView
              mode={section}
              project={state.project}
              organisations={state.organisations}
              developers={state.developers}
              calculation={calculation}
              stagedVoiceOrgs={stagedVoiceOrgs}
              onClearStagedVoiceOrgs={() => setStagedVoiceOrgs([])}
              onSaveOrganisationsBatch={async (plannedOrganisationCount, organisations: Array<Partial<OrganisationRecord>>) => {
                const res = await postJson('/api/organisations/batch', {
                  plannedOrganisationCount,
                  organisations,
                });
                setStagedVoiceOrgs([]);
                applyServerPayload(res);
              }}
              onSaveOrganisation={async (org) => {
                const res = await postJson('/api/organisations', org);
                applyServerPayload(res);
              }}
              onDeleteOrganisation={async (id) => {
                const data = await apiFetchJson<{ state: OpenTraceState; calculation?: unknown }>(
                  `/api/organisations/${id}`,
                  { method: 'DELETE' }
                );
                applyServerPayload(data);
              }}
              onSaveDeveloper={async (payload) => {
                const res = await postJson('/api/developers', payload);
                applyServerPayload(res);
              }}
              onDeleteDeveloper={async (id) => {
                const data = await apiFetchJson<{ state: OpenTraceState; calculation?: unknown }>(
                  `/api/developers/${id}`,
                  { method: 'DELETE' }
                );
                applyServerPayload(data);
              }}
              onGoToSetup={() => navigate('projects')}
              onGoToDevelopers={() => navigate('developers')}
              onGoToGraph={() => navigate('graph')}
            />
          ) : section === 'graph' ? (
            <DistributionGraph
              project={state.project}
              organisations={state.organisations}
              developers={state.developers}
              latestDistribution={latestDist}
              latestAutoDistribution={latestAutoDist}
              onGoToSetup={() => navigate('projects')}
            />
          ) : section === 'auto-distribute' ? (
            <AutoDistributionView
              project={state.project}
              organisations={state.organisations}
              developers={state.developers}
              autoDistributions={state.autoDistributions}
              onRunAutoDistribute={async () => {
                const res = await postJson('/api/auto-distributions', {});
                applyServerPayload(res);
                return res.autoDistribution;
              }}
              onGoToSetup={() => navigate('projects')}
              onGoToOrgs={() => navigate('organisations')}
              onGoToDevelopers={() => navigate('developers')}
              onGoToGraph={() => navigate('graph')}
            />
          ) : section === 'money-trail' ? (
            <MoneyTrailReplayView
              project={state.project}
              organisations={state.organisations}
              investigations={state.moneyTrailInvestigations}
              onCreateInvestigation={async (payload) => {
                const res = await postJson('/api/money-trail/investigations', payload);
                applyServerPayload(res);
                return res.investigation;
              }}
              onAddEdge={async (investigationId, payload) => {
                const res = await postJson(`/api/money-trail/investigations/${investigationId}/edges`, payload);
                applyServerPayload(res);
                return res.investigation;
              }}
              onDeleteInvestigation={async (id) => {
                const data = await apiFetchJson<{ state: OpenTraceState; calculation?: unknown }>(
                  `/api/money-trail/investigations/${id}`,
                  { method: 'DELETE' }
                );
                applyServerPayload(data);
              }}
            />
          ) : section === 'dependency-radar' ? (
            <DependencyRescueRadarView
              project={state.project}
              investigations={state.dependencyInvestigations}
              onCreateInvestigation={async (payload) => {
                const res = await postJson('/api/dependency-radar/investigations', payload);
                applyServerPayload(res);
                return res.investigation;
              }}
              onUpdateInvestigation={async (id, payload) => {
                const res = await postJson(`/api/dependency-radar/investigations/${id}/update`, payload);
                applyServerPayload(res);
                return res.investigation;
              }}
              onDeleteInvestigation={async (id) => {
                const data = await apiFetchJson<{ state: OpenTraceState; calculation?: unknown }>(
                  `/api/dependency-radar/investigations/${id}`,
                  { method: 'DELETE' }
                );
                applyServerPayload(data);
              }}
            />
          ) : section === 'what-if' ? (
            <WhatIfSimulatorView
              project={state.project}
              organisations={state.organisations}
              developers={state.developers}
              latestDepInvestigation={state.dependencyInvestigations[0] || null}
              savedScenarios={state.whatIfScenarios}
              onSaveScenario={async (payload) => {
                const res = await postJson('/api/what-if/scenarios', payload);
                applyServerPayload(res);
                return res.scenario;
              }}
              onDeleteScenario={async (id) => {
                const data = await apiFetchJson<{ state: OpenTraceState; calculation?: unknown }>(
                  `/api/what-if/scenarios/${id}`,
                  { method: 'DELETE' }
                );
                applyServerPayload(data);
              }}
              onExplainScenario={async (payload) => {
                const res = await postJson('/api/ai/explain-scenario', payload);
                if (res.state) applyServerPayload(res);
                return res.explanation;
              }}
              onGoToSetup={() => navigate('projects')}
            />
          ) : section === 'gemini-investigator' ? (
            <GeminiInvestigatorView
              project={state.project}
              conversations={state.conversations}
              ai={ai}
              onNavigate={navigate}
            />
          ) : (
            <AllocationAndBlockchainView
              mode={section === 'history' ? 'history' : 'distribute'}
              project={state.project}
              organisations={state.organisations}
              calculation={calculation}
              distributions={state.distributions}
              transactions={state.transactions}
              contractAddress={state.settings.distributionContractAddress}
              defaultTokenAddress={state.settings.defaultTokenAddress}
              walletSession={walletSession}
              onConnectMetaMask={handleConnectMetaMask}
              onDisconnectMetaMask={handleDisconnectMetaMask}
              onSwitchToSepolia={handleSwitchSepolia}
              onPrepareDistribution={async (contractAddress, tokenAddress) => {
                const res = await postJson('/api/distributions/prepare', { contractAddress, tokenAddress });
                applyServerPayload(res);
                return res.distribution;
              }}
              onRecordTransaction={async (payload) => {
                const res = await postJson('/api/transactions/record', payload);
                applyServerPayload(res);
              }}
              onVerifyPendingTxs={async () => {
                const res = await postJson('/api/transactions/verify-pending', {});
                applyServerPayload(res);
              }}
              onSaveSettings={async (distributionContractAddress, defaultTokenAddress) => {
                const res = await postJson('/api/settings', {
                  distributionContractAddress,
                  defaultTokenAddress,
                });
                applyServerPayload(res);
              }}
              onGoToSetup={() => navigate('projects')}
            />
          )}
        </main>
      </div>

      {/* Global Floating OPEN TRACE AI Chatbot (accessible on every major view) */}
      {section !== 'gemini-investigator' && (
        <FloatingAIChatbot
          currentSection={section}
          ai={ai}
          isOpen={chatbotOpen}
          setIsOpen={setChatbotOpen}
          onExpandFull={() => {
            setChatbotOpen(false);
            navigate('gemini-investigator');
          }}
        />
      )}
    </div>
  );
}
