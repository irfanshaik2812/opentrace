import React, { useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Castle,
  Coins,
  FlaskConical,
  Menu,
  Radar,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { NavSection, OpenTraceState } from '../types';
import { ArcaneResearchOrb } from './GeminiInvestigatorView';

interface LandingPageProps {
  state: OpenTraceState;
  onEnterVillage: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenChatbot: (starterQuestion?: string) => void;
}

export function OpenTraceLogo({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      <path
        d="M32 4L56 12V30C56 44.5 45.2 55.2 32 60C18.8 55.2 8 44.5 8 30V12L32 4Z"
        fill="#57341F"
        stroke="#F5BD37"
        strokeWidth="4"
      />
      <path d="M32 10L50 16.5V30C50 41.2 41.8 49.6 32 53.5C22.2 49.6 14 41.2 14 30V16.5L32 10Z" fill="#285B35" />
      <rect x="25" y="25" width="14" height="15" rx="2" fill="#FFD65A" stroke="#3D2212" strokeWidth="2" />
      <polygon points="32,16 22,26 42,26" fill="#D97706" stroke="#3D2212" strokeWidth="2" />
      <circle cx="20" cy="40" r="3.5" fill="#9D65D7" stroke="#FFFFFF" strokeWidth="1.5" />
      <circle cx="44" cy="40" r="3.5" fill="#72C9EB" stroke="#FFFFFF" strokeWidth="1.5" />
      <path d="M23 38L26 35M41 38L38 35" stroke="#FFF3D4" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

interface VillageBuildingHotspot {
  id: string;
  title: string;
  subtitle: string;
  targetAnchor: string;
  targetSection: NavSection;
  x: number;
  y: number;
  roofColor: string;
  accentColor: string;
  isCentral?: boolean;
}

const VILLAGE_BUILDINGS: VillageBuildingHotspot[] = [
  {
    id: 'central-castle',
    title: 'Central Keep — OPEN TRACE',
    subtitle: 'Command heart uniting project grants, organisations, and developer merit.',
    targetAnchor: '#about',
    targetSection: 'dashboard',
    x: 420,
    y: 195,
    roofColor: '#DC2626',
    accentColor: '#F5BD37',
    isCentral: true,
  },
  {
    id: 'treasury',
    title: 'Treasury Vault — Money Trail',
    subtitle: 'Follow every rupee from Foundation wallets to recipient builders.',
    targetAnchor: '#money-trail-preview',
    targetSection: 'money-trail',
    x: 185,
    y: 175,
    roofColor: '#D97706',
    accentColor: '#FFD65A',
  },
  {
    id: 'guild-hall',
    title: 'Guild Hall — Organisations',
    subtitle: 'Organisational teams scored by verified technical contribution.',
    targetAnchor: '#features',
    targetSection: 'organisations',
    x: 660,
    y: 165,
    roofColor: '#285B35',
    accentColor: '#86EFAC',
  },
  {
    id: 'library-tower',
    title: 'Library Tower — Dependencies',
    subtitle: 'Explore direct and transitive open-source software foundations.',
    targetAnchor: '#dependency-preview',
    targetSection: 'dependency-radar',
    x: 155,
    y: 335,
    roofColor: '#1B72A3',
    accentColor: '#72C9EB',
  },
  {
    id: 'watchtower',
    title: 'Watchtower — Rescue Radar',
    subtitle: 'Spot underfunded or under-maintained libraries before failure hits.',
    targetAnchor: '#dependency-preview',
    targetSection: 'dependency-radar',
    x: 695,
    y: 325,
    roofColor: '#B45309',
    accentColor: '#FDE68A',
  },
  {
    id: 'research-lab',
    title: 'Research Lab — Gemini AI',
    subtitle: 'Investigate ledgers, dependencies, and funding gaps with Gemini & Voice.',
    targetAnchor: '#intelligence',
    targetSection: 'gemini-investigator',
    x: 315,
    y: 365,
    roofColor: '#7E22CE',
    accentColor: '#D8B4FE',
  },
  {
    id: 'crystal-vault',
    title: 'Crystal Vault — Escrow & Auto Split',
    subtitle: 'Exact paise allocations and transparent Sepolia smart-contract payouts.',
    targetAnchor: '#features',
    targetSection: 'auto-distribute',
    x: 540,
    y: 360,
    roofColor: '#0F766E',
    accentColor: '#5EEAD4',
  },
];

const FEATURE_CARDS: Array<{
  title: string;
  desc: string;
  section: NavSection;
  image?: string;
  icon: React.ReactNode;
}> = [
  {
    title: 'MONEY TRAIL REPLAY',
    desc: 'Follow funding from its source through treasuries to recipients with strict provenance verification.',
    section: 'money-trail',
    image: '/src/assets/images/building_treasury_vault_1796414396326.jpg',
    icon: <Coins className="w-4 h-4 text-[#B45309]" />,
  },
  {
    title: 'DEPENDENCY RESCUE RADAR',
    desc: 'Discover critical open-source dependencies, security advisories, and documented funding gaps.',
    section: 'dependency-radar',
    image: '/src/assets/images/dependency_library_tower_1796418621792.jpg',
    icon: <Radar className="w-4 h-4 text-[#10496B]" />,
  },
  {
    title: 'CONTRIBUTOR PASSPORT',
    desc: 'View developer contribution credentials, quality metrics, and verifiable ledger records.',
    section: 'developers',
    image: '/src/assets/images/building_guild_hall_1796414397149.jpg',
    icon: <Award className="w-4 h-4 text-[#1E4610]" />,
  },
  {
    title: 'GEMINI INVESTIGATOR',
    desc: 'Investigate transactions, projects, and ecosystem relationships with Gemini AI and ElevenLabs voice.',
    section: 'gemini-investigator',
    image: '/src/assets/images/gemini_research_lab_1796418621311.jpg',
    icon: <Sparkles className="w-4 h-4 text-[#793EB9]" />,
  },
  {
    title: 'AUTO FUND DISTRIBUTION',
    desc: 'Calculate contribution-based Indian Rupee allocations automatically with zero remaining balance.',
    section: 'auto-distribute',
    image: '/src/assets/images/building_research_lab_1796414396153.jpg',
    icon: <Castle className="w-4 h-4 text-[#78350F]" />,
  },
  {
    title: 'BLOCKCHAIN TRANSPARENCY',
    desc: 'Verify actual Sepolia transactions, run What If? scenarios, and inspect immutable financial flows.',
    section: 'what-if',
    image: '/src/assets/images/village_hero_landscape_1796414395567.jpg',
    icon: <ShieldCheck className="w-4 h-4 text-[#1E4610]" />,
  },
];

const JOURNEY_STAGES = [
  'PROJECT FUNDING',
  'ORGANISATIONS',
  'DEVELOPER CONTRIBUTIONS',
  'ECONOMIC INTELLIGENCE',
  'FUND ALLOCATION',
  'TRANSPARENT DISTRIBUTION',
];

export function LandingPage({
  state,
  onEnterVillage,
  onNavigate,
  onOpenChatbot,
}: LandingPageProps) {
  const [hoveredBuilding, setHoveredBuilding] = useState<VillageBuildingHotspot>(VILLAGE_BUILDINGS[0]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const scrollToAnchor = (anchor: string) => {
    setMobileMenuOpen(false);
    const id = anchor.replace(/^#/, '');
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col coc-grass-canvas text-[#2B1A0E]">
        {/* 1. Sticky Carved-Wood 3-Zone Navigation Bar */}
        <header className="sticky top-0 z-40 coc-wood-bar text-[#FFF3D4]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <a href="#home" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <OpenTraceLogo className="w-9 h-9 shrink-0" />
              <span className="font-display font-extrabold text-xl tracking-tight text-[#FFD65A] coc-title-emboss">
                OPEN TRACE
              </span>
            </a>

            <nav className="hidden md:flex items-center gap-6 text-sm font-bold text-[#FFF3D4]">
              <a href="#home" className="hover:text-[#FFD65A] transition-colors whitespace-nowrap shrink-0">Home</a>
              <a href="#features" className="hover:text-[#FFD65A] transition-colors whitespace-nowrap shrink-0">Features</a>
              <a href="#how-it-works" className="hover:text-[#FFD65A] transition-colors whitespace-nowrap shrink-0">How It Works</a>
              <a href="#intelligence" className="hover:text-[#FFD65A] transition-colors whitespace-nowrap shrink-0">Intelligence</a>
              <a href="#about" className="hover:text-[#FFD65A] transition-colors whitespace-nowrap shrink-0">About</a>
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onEnterVillage}
                className="coc-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <span>Enter the Village</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle landing navigation menu"
                className="md:hidden p-2 rounded-xl border-2 border-[#3D2212] bg-[#57341F] text-[#FFD65A] cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="md:hidden px-4 pb-3 pt-1 border-t border-[#3D2212] flex flex-wrap gap-3 text-xs font-extrabold">
              <a href="#home" onClick={() => setMobileMenuOpen(false)}>Home</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How It Works</a>
              <a href="#intelligence" onClick={() => setMobileMenuOpen(false)}>Intelligence</a>
              <a href="#about" onClick={() => setMobileMenuOpen(false)}>About</a>
            </div>
          )}
        </header>

        {/* 2. Full-Screen Animated Fantasy Village Hero */}
        <section id="home" className="relative overflow-hidden border-b-4 border-[#3D2212]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 lg:py-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="lg:col-span-5 space-y-5"
              >
                <div className="coc-parchment rounded-3xl p-6 sm:p-7 space-y-4">
                  <div>
                    <div className="text-xs font-extrabold tracking-widest uppercase text-[#793EB9]">
                      CLASH OF COMMITS as CLASH OF CLANS
                    </div>
                    <h1
                      className="font-display font-extrabold text-[#3D2212] leading-[1.06] tracking-tight mt-1"
                      style={{ fontSize: 'clamp(1.85rem, 3.2vw, 2.75rem)', textWrap: 'balance' }}
                    >
                      FOLLOW THE MONEY. DISCOVER THE HIDDEN ECOSYSTEM.
                    </h1>
                  </div>

                  <p className="text-sm sm:text-base text-[#4A2E1B] leading-relaxed font-medium">
                    Discover how funding flows through open-source ecosystems. Trace transactions, uncover hidden
                    dependencies, identify critical contributors and bring transparency to every distribution.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onEnterVillage}
                      className="coc-btn-green px-6 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer inline-flex items-center gap-2"
                    >
                      <span>ENTER THE VILLAGE</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToAnchor('#features')}
                      className="coc-btn-gold px-5 py-3.5 rounded-2xl font-display font-bold text-sm cursor-pointer"
                    >
                      EXPLORE FEATURES
                    </button>
                  </div>
                </div>

                {/* Interactive Hovered Building Card */}
                <div className="coc-gold-frame rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display font-extrabold text-sm text-[#3D2212]">
                      {hoveredBuilding.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => scrollToAnchor(hoveredBuilding.targetAnchor)}
                      className="coc-btn-elixir px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer shrink-0"
                    >
                      Explore
                    </button>
                  </div>
                  <p className="text-xs text-[#4A2E1B] font-medium">{hoveredBuilding.subtitle}</p>
                </div>
              </motion.div>

              {/* 3. Interactive Animated Fantasy Village Canvas */}
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55 }}
                className="lg:col-span-7"
              >
                <div className="coc-gold-frame rounded-3xl p-2.5 sm:p-3">
                  <div className="relative rounded-2xl overflow-hidden border-2 border-[#78350F] bg-gradient-to-b from-[#72C9EB] via-[#A7F3D0] to-[#4FA434]">
                    <svg viewBox="0 0 840 460" className="w-full h-auto block select-none" aria-label="Interactive OPEN TRACE Fantasy Village">
                      <defs>
                        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#62C3EC" />
                          <stop offset="55%" stopColor="#BFEFFF" />
                          <stop offset="56%" stopColor="#65B845" />
                          <stop offset="100%" stopColor="#285B35" />
                        </linearGradient>
                      </defs>

                      <rect width="840" height="460" fill="url(#skyGrad)" />

                      {/* Rolling Meadow Hills */}
                      <path d="M0 245 Q210 190 420 230 T840 220 L840 460 L0 460 Z" fill="#5CB03B" />
                      <path d="M0 305 Q260 270 520 315 T840 295 L840 460 L0 460 Z" fill="#4B9A2E" />

                      {/* Drifting Clouds */}
                      <g className="coc-cloud-drift" opacity="0.9">
                        <ellipse cx="145" cy="58" rx="46" ry="18" fill="#FFFFFF" />
                        <ellipse cx="172" cy="52" rx="34" ry="20" fill="#FFFFFF" />
                        <ellipse cx="645" cy="68" rx="54" ry="19" fill="#FFFFFF" />
                        <ellipse cx="678" cy="60" rx="36" ry="22" fill="#FFFFFF" />
                      </g>

                      {/* Glowing Connection Paths between Central Keep & Village Buildings */}
                      {VILLAGE_BUILDINGS.filter((b) => !b.isCentral).map((b, i) => (
                        <motion.line
                          key={`path-${b.id}`}
                          initial={{ pathLength: 0, opacity: 0 }}
                          animate={{ pathLength: 1, opacity: 0.78 }}
                          transition={{ duration: 0.8, delay: 0.25 + i * 0.08 }}
                          x1={420}
                          y1={205}
                          x2={b.x}
                          y2={b.y}
                          stroke={hoveredBuilding.id === b.id ? '#FFD65A' : '#FFF3D4'}
                          strokeWidth={hoveredBuilding.id === b.id ? 6 : 3.5}
                          strokeDasharray="8 6"
                          strokeLinecap="round"
                        />
                      ))}

                      {/* Interactive Village Buildings */}
                      {VILLAGE_BUILDINGS.map((b, idx) => {
                        const isHovered = hoveredBuilding.id === b.id;
                        const s = b.isCentral ? 1.24 : 0.92;
                        return (
                          <motion.g
                            key={b.id}
                            initial={{ opacity: 0, y: 18 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.45, delay: b.isCentral ? 0.15 : 0.28 + idx * 0.07 }}
                            onMouseEnter={() => setHoveredBuilding(b)}
                            onClick={() => {
                              setHoveredBuilding(b);
                              scrollToAnchor(b.targetAnchor);
                            }}
                            className="cursor-pointer"
                          >
                            <g
                              transform={`translate(${b.x}, ${b.y}) scale(${isHovered ? s * 1.09 : s})`}
                              style={{ transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                            >
                              {/* Building Base */}
                              <ellipse cx="0" cy="24" rx="40" ry="12" fill="#1E4610" fillOpacity="0.45" />
                              <rect x="-26" y="-10" width="52" height="32" rx="5" fill="#FFF3D4" stroke="#3D2212" strokeWidth="2.5" />
                              {/* Roof */}
                              <polygon points="0,-40 -33,-8 33,-8" fill={b.roofColor} stroke="#3D2212" strokeWidth="2.5" />
                              {/* Door */}
                              <rect x="-8" y="4" width="16" height="18" rx="3" fill="#57341F" />
                              {/* Wind-Fluttering Flag */}
                              <line x1="0" y1="-40" x2="0" y2="-56" stroke="#3D2212" strokeWidth="2.5" />
                              <polygon
                                points="0,-56 18,-50 0,-44"
                                fill={b.accentColor}
                                stroke="#3D2212"
                                strokeWidth="1.2"
                                className="coc-flag-wave"
                              />
                              {/* Selection Halo */}
                              {isHovered && (
                                <circle cx="0" cy="-6" r="46" fill="none" stroke="#FFD65A" strokeWidth="3" strokeDasharray="6 4" />
                              )}
                            </g>
                            {/* Crisp Label Plaque */}
                            <rect
                              x={b.x - 58}
                              y={b.y + (b.isCentral ? 36 : 28)}
                              width="116"
                              height="22"
                              rx="7"
                              fill="#3D2212"
                              stroke={isHovered ? '#FFD65A' : '#8B542C'}
                              strokeWidth="1.8"
                            />
                            <text
                              x={b.x}
                              y={b.y + (b.isCentral ? 51 : 43)}
                              textAnchor="middle"
                              className="fill-[#FFF3D4] text-[9px] font-extrabold"
                            >
                              {b.title.split('—')[0].trim()}
                            </text>
                          </motion.g>
                        );
                      })}

                      {/* Subtle Floating Golden Mana Particles */}
                      {[
                        [240, 125],
                        [560, 110],
                        [380, 95],
                        [245, 290],
                        [600, 275],
                      ].map(([px, py], i) => (
                        <circle key={i} cx={px} cy={py} r="4" fill="#FFD65A" opacity="0.85" />
                      ))}
                    </svg>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* 4. OPEN TRACE Introduction */}
        <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-6 w-full">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="coc-parchment rounded-3xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
          >
            <div className="lg:col-span-8 space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#1E4610]">
                Open-Source Economic Intelligence Platform
              </div>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#3D2212]">
                Every Contribution Counts. Every Distribution Is Transparent.
              </h2>
              <p className="text-sm text-[#4A2E1B] leading-relaxed">
                OPEN TRACE combines organiser-entered project grants in Indian Rupees, merit-based developer scoring,
                blockchain provenance forensics, open-source dependency scanning, ecosystem failure modeling, and
                Gemini + ElevenLabs voice investigation into one coherent village console.
              </p>
            </div>
            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
              <button
                type="button"
                onClick={onEnterVillage}
                className="coc-btn-green px-5 py-3 rounded-2xl font-display font-extrabold text-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <span>ENTER THE VILLAGE</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="coc-btn-gold px-5 py-2.5 rounded-2xl font-display font-extrabold text-xs cursor-pointer text-center"
              >
                {state.project ? `Manage Active Project (${state.project.name})` : 'Create Your First Project'}
              </button>
            </div>
          </motion.div>
        </section>

        {/* 5. Feature Showcase Section — EXPLORE THE OPEN TRACE KINGDOM */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-10 w-full space-y-6">
          <div className="coc-wood-panel rounded-3xl p-6 sm:p-8 text-[#FFF3D4] space-y-6">
            <div>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFD65A] coc-title-emboss">
                EXPLORE THE OPEN TRACE KINGDOM
              </h2>
              <p className="text-sm text-[#FFF3D4]/90 mt-1">
                Six specialised village structures working directly on real organiser records and verifiable evidence.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {FEATURE_CARDS.map((card) => (
                <motion.div
                  key={card.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  className="coc-parchment rounded-2xl overflow-hidden text-[#2B1A0E] flex flex-col"
                >
                  <div className="h-40 bg-[#285B35] overflow-hidden border-b-2 border-[#8B542C]">
                    <img
                      src={card.image}
                      alt={card.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 font-display font-extrabold text-sm text-[#3D2212]">
                        {card.icon}
                        <span>{card.title}</span>
                      </div>
                      <p className="text-xs text-[#4A2E1B] leading-relaxed">{card.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(card.section)}
                      className="coc-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer w-fit"
                    >
                      Open Module
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* 6 & 7. Money Trail Replay + Dependency Rescue Radar Demonstrations */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-4 w-full grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div id="money-trail-preview" className="coc-gold-frame rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display font-extrabold text-xl text-[#3D2212] flex items-center gap-2">
                <Coins className="w-5 h-5 text-[#B45309]" />
                <span>Money Trail Replay</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('money-trail')}
                className="coc-btn-green px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Launch Replay
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[#4A2E1B]">
              Trace funding step by step with explicit provenance distinction: On-Chain Verified, Source Verified, Inferred, or Unverified.
            </p>
            <div className="bg-[#285B35] rounded-2xl p-4 border-2 border-[#78350F] text-xs font-extrabold text-[#FFF3D4] flex flex-wrap items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#9D65D7]">Foundation</span>
              <span>→</span>
              <span className="px-2.5 py-1 rounded-lg bg-[#57341F] border border-[#F5BD37]">Source Wallet</span>
              <span>→</span>
              <span className="px-2.5 py-1 rounded-lg bg-[#F5BD37] text-[#3D2212]">Treasury</span>
              <span>→</span>
              <span className="px-2.5 py-1 rounded-lg bg-[#4ADE80] text-[#1E4610]">Developers</span>
            </div>
            <div className="text-xs font-bold text-[#78350F]">
              {state.moneyTrailInvestigations.length > 0
                ? `${state.moneyTrailInvestigations.length} saved funding trail investigation(s) ready.`
                : 'Starts clean — create your funding trail manually or link active project transactions.'}
            </div>
          </div>

          <div id="dependency-preview" className="coc-stone-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display font-extrabold text-xl text-[#10496B] flex items-center gap-2">
                <BookOpen className="w-5 h-5" />
                <span>Dependency Rescue Radar</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('dependency-radar')}
                className="coc-btn-sky px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Open Radar
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[#2B1A0E]">
              Inspect project manifests (`package.json`, `requirements.txt`, `Cargo.toml`, `go.mod`), OSV security advisories, and documented funding gaps.
            </p>
            <div className="bg-white rounded-2xl p-4 border border-[#94A3B8] text-xs space-y-1.5">
              <div className="flex justify-between font-bold">
                <span>Explainable Scoring Weights:</span>
                <span className="font-mono">35 / 25 / 15 / 15 / 10</span>
              </div>
              <div className="text-[#475569]">
                {state.dependencyInvestigations.length > 0
                  ? `${state.dependencyInvestigations.length} manifest scan(s) available for What If? simulation.`
                  : 'No dependencies fabricated — upload a manifest to compute live criticality scores.'}
              </div>
            </div>
          </div>
        </section>

        {/* 8 & 9. Contributor Passport + Gemini AI Assistant Showcase */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6 w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 coc-parchment rounded-3xl p-6 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="font-display font-extrabold text-xl text-[#1E4610] flex items-center gap-2">
                <Users className="w-5 h-5" />
                <span>Contributor Passport</span>
              </div>
              <p className="text-xs sm:text-sm text-[#4A2E1B] leading-relaxed">
                Every entered developer carries a transparent contribution credential combining Work Quantity (30%), Quality (30%), Technical Impact (40%), organisation membership, and verified Sepolia settlement hashes.
              </p>
              <div className="bg-white rounded-2xl p-3.5 border border-[#C89D66] text-xs space-y-1">
                {state.developers.length > 0 ? (
                  <div>
                    <strong>{state.developers.length} active developer credential(s)</strong> recorded across{' '}
                    <strong>{state.organisations.length} guild(s)</strong>.
                  </div>
                ) : (
                  <div>Enter your project and developers to build live Contributor Passports.</div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('developers')}
              className="coc-btn-green px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer w-fit"
            >
              View Contributor Ledger
            </button>
          </div>

          <div id="intelligence" className="lg:col-span-7 coc-elixir-card rounded-3xl p-6 space-y-4 flex flex-col justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <ArcaneResearchOrb state="idle" size="lg" />
                <div>
                  <div className="text-xs font-extrabold text-[#793EB9] uppercase tracking-wider">
                    Gemini AI + ElevenLabs Voice Companion
                  </div>
                  <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#3D2212]">
                    YOUR INTELLIGENT VILLAGE COMPANION
                  </h2>
                </div>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-[#4A2E1B] leading-relaxed">
              Ask questions, investigate funding movements, understand dependencies, navigate OPEN TRACE hands-free with your microphone, and explore the open-source ecosystem using Gemini AI and natural ElevenLabs voice playback.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenChatbot('Explain how OPEN TRACE calculates fair funding and prevents unverified claims.')}
                className="coc-btn-elixir px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ask Floating AI Orb</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('gemini-investigator')}
                className="coc-btn-gold px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Open Full Gemini Investigator
              </button>
            </div>
          </div>
        </section>

        {/* 10. How It Works Animated Journey */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 w-full">
          <div className="coc-parchment rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="text-center space-y-1">
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#3D2212]">
                HOW OPEN TRACE WORKS
              </h2>
              <p className="text-xs sm:text-sm text-[#57341F]">
                From project grant entry to economic intelligence and transparent smart-contract distribution.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {JOURNEY_STAGES.map((stage, idx) => (
                <motion.div
                  key={stage}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: idx * 0.06 }}
                  className="coc-gold-frame rounded-2xl p-3.5 text-center space-y-1.5 flex flex-col justify-between"
                >
                  <div className="text-[11px] font-mono font-extrabold text-[#78350F]">0{idx + 1}</div>
                  <div className="font-display font-extrabold text-xs text-[#3D2212] leading-snug">{stage}</div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* 11. Final ENTER THE VILLAGE CTA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 w-full">
          <div className="coc-wood-panel rounded-3xl p-7 sm:p-10 text-center text-[#FFF3D4] space-y-4">
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFD65A] coc-title-emboss">
              Ready to Inspect & Distribute With Complete Transparency?
            </h2>
            <p className="text-sm text-[#FFF3D4]/90 max-w-2xl mx-auto">
              Enter the village dashboard to configure your project, trace funding provenance, scan dependencies, run What If? failure simulations, or ask Gemini Investigator.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onEnterVillage}
                className="coc-btn-green px-7 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer inline-flex items-center gap-2"
              >
                <span>ENTER THE VILLAGE</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('what-if')}
                className="coc-btn-elixir px-6 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer inline-flex items-center gap-2"
              >
                <FlaskConical className="w-4 h-4" />
                <span>What If? Simulator</span>
              </button>
            </div>
          </div>
        </section>

        {/* 12. Footer */}
        <footer className="coc-wood-bar text-[#FFF3D4] py-5 mt-auto border-t-4 border-[#3D2212] border-b-0">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2.5">
              <OpenTraceLogo className="w-7 h-7" />
              <span className="font-display font-extrabold text-[#FFD65A]">OPEN TRACE</span>
              <span>· Every Contribution Counts. Every Distribution Is Transparent.</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('gemini-investigator')}
                className="font-bold hover:text-[#FFD65A] cursor-pointer"
              >
                Gemini Investigator
              </button>
              <button
                type="button"
                onClick={onEnterVillage}
                className="coc-btn-gold px-4 py-1.5 rounded-lg font-bold text-xs cursor-pointer"
              >
                ENTER THE VILLAGE
              </button>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
