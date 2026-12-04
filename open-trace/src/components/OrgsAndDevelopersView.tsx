import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Coins,
  Edit3,
  Mic,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  calculateDeveloperScore,
  type CalculatedDistributionResult,
  formatAccountingMinor,
} from '../lib/distributionEngine';
import { shortenAddress } from '../lib/web3';
import { VoiceMicButton, VoiceToFormModal } from './VoiceToFormControls';
import type {
  ContributionLevel,
  DeveloperRecord,
  OrganisationRecord,
  ProjectRecord,
  VoiceExtractResponse,
  VoiceExtractedDeveloperData,
  VoiceExtractedOrganisationItem,
} from '../types';

interface OrgsAndDevelopersViewProps {
  mode: 'organisations' | 'developers';
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  developers: DeveloperRecord[];
  calculation: CalculatedDistributionResult | null;
  stagedVoiceOrgs?: VoiceExtractedOrganisationItem[];
  onClearStagedVoiceOrgs?: () => void;
  onSaveOrganisationsBatch: (plannedCount: number, orgs: Array<Partial<OrganisationRecord>>) => Promise<void>;
  onSaveOrganisation: (org: Partial<OrganisationRecord>) => Promise<void>;
  onDeleteOrganisation: (id: string) => Promise<void>;
  onSaveDeveloper: (payload: Record<string, unknown>) => Promise<void>;
  onDeleteDeveloper: (id: string) => Promise<void>;
  onGoToSetup: () => void;
  onGoToDevelopers: () => void;
  onGoToGraph: () => void;
}

interface DraftOrg {
  id?: string;
  name: string;
  description: string;
  plannedDeveloperCount: number;
}

export function OrgsAndDevelopersView({
  mode,
  project,
  organisations,
  developers,
  calculation,
  stagedVoiceOrgs = [],
  onClearStagedVoiceOrgs,
  onSaveOrganisationsBatch,
  onSaveOrganisation,
  onDeleteOrganisation,
  onSaveDeveloper,
  onDeleteDeveloper,
  onGoToSetup,
  onGoToDevelopers,
  onGoToGraph,
}: OrgsAndDevelopersViewProps) {
  const [orgCountInput, setOrgCountInput] = useState<string>(
    organisations.length > 0 ? String(organisations.length) : ''
  );
  const [draftOrgs, setDraftOrgs] = useState<DraftOrg[]>(
    organisations.map((o) => ({
      id: o.id,
      name: o.name,
      description: o.description,
      plannedDeveloperCount: o.plannedDeveloperCount,
    }))
  );
  const [editingSingleOrg, setEditingSingleOrg] = useState<Partial<OrganisationRecord> | null>(null);
  const [orgBusy, setOrgBusy] = useState(false);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [orgSuccess, setOrgSuccess] = useState<string | null>(null);
  const [orgVoiceModalOpen, setOrgVoiceModalOpen] = useState(false);

  // Developer form state
  const [filterOrgId, setFilterOrgId] = useState<string>('ALL');
  const [editingDev, setEditingDev] = useState<Partial<DeveloperRecord> | null>(null);
  const [devBusy, setDevBusy] = useState(false);
  const [devError, setDevError] = useState<string | null>(null);
  const [devVoiceModalOpen, setDevVoiceModalOpen] = useState(false);
  const [queuedVoiceDevs, setQueuedVoiceDevs] = useState<VoiceExtractedDeveloperData[]>([]);

  useEffect(() => {
    setDraftOrgs(
      organisations.map((o) => ({
        id: o.id,
        name: o.name,
        description: o.description,
        plannedDeveloperCount: o.plannedDeveloperCount,
      }))
    );
    if (organisations.length > 0 && !orgCountInput) {
      setOrgCountInput(String(organisations.length));
    }
  }, [organisations, orgCountInput]);

  useEffect(() => {
    if (mode === 'organisations' && stagedVoiceOrgs.length > 0 && organisations.length === 0) {
      setDraftOrgs(
        stagedVoiceOrgs.map((o) => ({
          name: o.name || '',
          description: o.description || '',
          plannedDeveloperCount:
            typeof o.plannedDeveloperCount === 'number' && Number.isFinite(o.plannedDeveloperCount)
              ? Math.max(0, Math.round(o.plannedDeveloperCount))
              : 1,
        }))
      );
      setOrgCountInput(String(stagedVoiceOrgs.length));
      setOrgSuccess(
        `Loaded ${stagedVoiceOrgs.length} voice-extracted organisation(s) into the draft slots below. Review and click Save Participating Organisations.`
      );
    }
  }, [mode, stagedVoiceOrgs, organisations.length]);

  if (!project) {
    return (
      <div className="coc-parchment rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto my-6">
        <h2 className="font-display font-extrabold text-xl text-[#3D2212]">Create Your Project First</h2>
        <p className="text-sm text-[#57341F]">
          Enter your project name, funding source, and INR treasury amount before adding{' '}
          {mode === 'organisations' ? 'organisations' : 'developers'}.
        </p>
        <button type="button" onClick={onGoToSetup} className="coc-btn-green px-6 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
          Go to Projects
        </button>
      </div>
    );
  }

  // ============================================================================
  // ORGANISATIONS VIEW
  // ============================================================================
  if (mode === 'organisations') {
    const handleGenerateOrgRows = (e: React.FormEvent) => {
      e.preventDefault();
      const n = Number(orgCountInput);
      if (!Number.isInteger(n) || n < 1 || n > 50) {
        setOrgError('Enter a valid number of organisations (1 to 50).');
        return;
      }
      setOrgError(null);
      setDraftOrgs((prev) => {
        const next = [...prev];
        while (next.length < n) {
          next.push({ name: '', description: '', plannedDeveloperCount: 1 });
        }
        return next.slice(0, n);
      });
    };

    const handleSaveBatch = async (e: React.FormEvent) => {
      e.preventDefault();
      setOrgError(null);
      setOrgSuccess(null);
      setOrgBusy(true);
      try {
        await onSaveOrganisationsBatch(draftOrgs.length, draftOrgs);
        setOrgSuccess(`Saved ${draftOrgs.length} participating organisations!`);
      } catch (err) {
        setOrgError(err instanceof Error ? err.message : 'Unable to save organisations.');
      } finally {
        setOrgBusy(false);
      }
    };

    const handleApplyVoiceOrganisations = (extracted: VoiceExtractResponse) => {
      setOrgError(null);
      setOrgSuccess(null);
      const list = extracted.organisations || [];
      if (list.length === 0) {
        setOrgError('No organisations were recognized in the spoken transcript. Try speaking each organisation name and developer count clearly.');
        return;
      }
      setDraftOrgs(
        list.map((o) => ({
          name: o.name || '',
          description: o.description || '',
          plannedDeveloperCount:
            typeof o.plannedDeveloperCount === 'number' && Number.isFinite(o.plannedDeveloperCount)
              ? Math.max(0, Math.round(o.plannedDeveloperCount))
              : 1,
        }))
      );
      setOrgCountInput(String(list.length));
      if (onClearStagedVoiceOrgs) onClearStagedVoiceOrgs();
      setOrgSuccess(
        `Applied ${list.length} spoken organisation(s) to the draft form. Review details below and click Save Participating Organisations.`
      );
    };

    const handleLoadStagedOrgs = () => {
      if (stagedVoiceOrgs.length === 0) return;
      setDraftOrgs(
        stagedVoiceOrgs.map((o) => ({
          name: o.name || '',
          description: o.description || '',
          plannedDeveloperCount:
            typeof o.plannedDeveloperCount === 'number' && Number.isFinite(o.plannedDeveloperCount)
              ? Math.max(0, Math.round(o.plannedDeveloperCount))
              : 1,
        }))
      );
      setOrgCountInput(String(stagedVoiceOrgs.length));
      if (onClearStagedVoiceOrgs) onClearStagedVoiceOrgs();
      setOrgSuccess('Loaded staged voice organisations into draft slots. Review and click Save Participating Organisations.');
    };

    return (
      <div className="space-y-6">
        <div className="coc-parchment rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#8B542C] shrink-0 hidden sm:block">
              <img
                src="/src/assets/images/building_guild_hall_1796414397149.jpg"
                alt="Guild Hall"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="font-display font-extrabold text-2xl text-[#3D2212]">Participating Organisations (Guilds)</h1>
              <p className="text-sm text-[#57341F] mt-0.5">
                Enter how many organisations joined {project.name} manually or via Voice-to-Form, edit each guild&apos;s
                name and developer count, or delete guilds anytime.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOrgVoiceModalOpen(true)}
              className="coc-btn-elixir px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>FILL FORM USING VOICE</span>
            </button>
            {organisations.length > 0 && (
              <button
                type="button"
                onClick={onGoToDevelopers}
                className="coc-btn-gold px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
              >
                <span>Next: Add Developers</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {stagedVoiceOrgs.length > 0 && (
          <div className="coc-elixir-card rounded-2xl p-4 text-xs text-[#49316C] font-bold flex flex-wrap items-center justify-between gap-2">
            <span>
              {stagedVoiceOrgs.length} voice-extracted organisation(s) were staged from Project Setup.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadStagedOrgs}
                className="coc-btn-gold px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Load into Draft Slots
              </button>
              {onClearStagedVoiceOrgs && (
                <button
                  type="button"
                  onClick={onClearStagedVoiceOrgs}
                  className="px-3 py-1.5 rounded-xl border border-[#7E22CE] bg-white text-xs font-bold cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {/* Enter number of organisations */}
        <div className="coc-parchment rounded-3xl p-6 space-y-5">
          <form onSubmit={handleGenerateOrgRows} className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 max-w-sm">
              <label className="block text-xs font-extrabold text-[#3D2212] mb-1">
                Number of Participating Organisations
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={50}
                  required
                  value={orgCountInput}
                  onChange={(e) => setOrgCountInput(e.target.value)}
                  placeholder="e.g., 5"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-mono font-bold"
                />
                <VoiceMicButton
                  fieldLabel="Number of Organisations"
                  isNumericField
                  onApplyText={(v) => setOrgCountInput(v)}
                />
              </div>
            </div>
            <button type="submit" className="coc-btn-sky px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
              Set Organisation Slots
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftOrgs((p) => [...p, { name: '', description: '', plannedDeveloperCount: 1 }]);
                setOrgCountInput(String(draftOrgs.length + 1));
              }}
              className="coc-btn-gold px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Row</span>
            </button>
          </form>

          {draftOrgs.length > 0 && (
            <form onSubmit={handleSaveBatch} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {draftOrgs.map((org, idx) => (
                  <div
                    key={org.id || `draft-${idx}`}
                    className="rounded-2xl border-2 border-[#C89D66] bg-white/90 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-extrabold text-sm text-[#3D2212] flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-[#8B542C]" />
                        <span>Organisation #{idx + 1}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftOrgs((prev) => prev.filter((_, i) => i !== idx));
                          setOrgCountInput(String(Math.max(0, draftOrgs.length - 1)));
                        }}
                        className="text-xs font-bold text-red-700 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-[#3D2212] mb-1">Organisation Name *</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            required
                            value={org.name}
                            onChange={(e) =>
                              setDraftOrgs((p) => p.map((o, i) => (i === idx ? { ...o, name: e.target.value } : o)))
                            }
                            placeholder="e.g., Guild Alpha"
                            className="w-full px-3 py-2 rounded-lg border border-[#C89D66] bg-white"
                          />
                          <VoiceMicButton
                            fieldLabel={`Organisation #${idx + 1} Name`}
                            onApplyText={(v) =>
                              setDraftOrgs((p) => p.map((o, i) => (i === idx ? { ...o, name: v } : o)))
                            }
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-bold text-[#3D2212] mb-1">Developers *</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            required
                            value={org.plannedDeveloperCount}
                            onChange={(e) =>
                              setDraftOrgs((p) =>
                                p.map((o, i) =>
                                  i === idx ? { ...o, plannedDeveloperCount: Number(e.target.value) } : o
                                )
                              )
                            }
                            className="w-full px-3 py-2 rounded-lg border border-[#C89D66] bg-white font-mono font-bold"
                          />
                          <VoiceMicButton
                            fieldLabel={`Organisation #${idx + 1} Developers`}
                            isNumericField
                            onApplyText={(v) => {
                              const n = Math.max(0, Math.round(Number(v) || 0));
                              setDraftOrgs((p) =>
                                p.map((o, i) => (i === idx ? { ...o, plannedDeveloperCount: n } : o))
                              );
                            }}
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block font-bold text-[#3D2212] mb-1">Notes / Scope (Optional)</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={org.description}
                            onChange={(e) =>
                              setDraftOrgs((p) => p.map((o, i) => (i === idx ? { ...o, description: e.target.value } : o)))
                            }
                            placeholder="Core modules or team focus"
                            className="w-full px-3 py-2 rounded-lg border border-[#C89D66] bg-white"
                          />
                          <VoiceMicButton
                            fieldLabel={`Organisation #${idx + 1} Notes`}
                            onApplyText={(v) =>
                              setDraftOrgs((p) => p.map((o, i) => (i === idx ? { ...o, description: v } : o)))
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {orgError && (
                <div className="rounded-xl bg-red-50 border-2 border-red-400 px-4 py-2.5 text-xs font-bold text-red-800">
                  {orgError}
                </div>
              )}
              {orgSuccess && (
                <div className="rounded-xl bg-emerald-50 border-2 border-emerald-500 px-4 py-2.5 text-xs font-bold text-emerald-900">
                  {orgSuccess}
                </div>
              )}

              <div className="flex justify-end">
                <button type="submit" disabled={orgBusy} className="coc-btn-green px-6 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
                  {orgBusy ? 'Saving Guilds...' : 'Save Participating Organisations'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Saved Guilds Roster with Immediate Edit/Delete & Live Totals */}
        {organisations.length > 0 && (
          <div className="coc-parchment rounded-3xl p-6 space-y-4">
            <h2 className="font-display font-extrabold text-lg text-[#3D2212]">
              Saved Guilds & Calculated Allocations
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {organisations.map((org) => {
                const orgAlloc = calculation?.organisationAllocations.find((o) => o.organisationId === org.id);
                const enteredDevs = developers.filter((d) => d.organisationId === org.id).length;
                return (
                  <div key={org.id} className="coc-gold-frame rounded-2xl p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display font-extrabold text-base text-[#3D2212]">{org.name}</div>
                        <div className="text-[#57341F] font-semibold mt-0.5">
                          {enteredDevs} entered / {org.plannedDeveloperCount} planned devs
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingSingleOrg(org)}
                          className="p-1.5 rounded-lg bg-white border border-[#B45309] text-[#78350F] hover:bg-amber-50 cursor-pointer"
                          aria-label={`Edit ${org.name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOrganisation(org.id)}
                          className="p-1.5 rounded-lg bg-white border border-red-400 text-red-700 hover:bg-red-50 cursor-pointer"
                          aria-label={`Delete ${org.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="bg-white/80 rounded-xl p-2.5 border border-[#D97706]/40 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] text-[#57341F]">Score Share</div>
                        <div className="font-mono font-extrabold text-sm text-[#49316C] tabular-nums">
                          {(orgAlloc?.totalScore ?? 0).toFixed(1)} ({(orgAlloc?.sharePercentage ?? 0).toFixed(1)}%)
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#57341F]">Guild Total</div>
                        <div className="font-mono font-extrabold text-sm text-[#1E4610] tabular-nums">
                          {formatAccountingMinor(orgAlloc?.allocationAccountingMinor || '0', project.accountingCurrency)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Edit Single Organisation Modal */}
        {editingSingleOrg && (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onSaveOrganisation(editingSingleOrg);
                setEditingSingleOrg(null);
              }}
              className="coc-parchment rounded-3xl max-w-md w-full p-6 space-y-4 text-xs"
            >
              <h3 className="font-display font-extrabold text-lg text-[#3D2212]">Edit Organisation</h3>
              <div>
                <label className="block font-bold text-[#3D2212] mb-1">Organisation Name *</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    required
                    value={editingSingleOrg.name || ''}
                    onChange={(e) => setEditingSingleOrg((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm"
                  />
                  <VoiceMicButton
                    fieldLabel="Organisation Name"
                    onApplyText={(v) => setEditingSingleOrg((p) => ({ ...p, name: v }))}
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#3D2212] mb-1">Number of Developers *</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingSingleOrg.plannedDeveloperCount ?? 0}
                    onChange={(e) =>
                      setEditingSingleOrg((p) => ({ ...p, plannedDeveloperCount: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono text-sm"
                  />
                  <VoiceMicButton
                    fieldLabel="Number of Developers"
                    isNumericField
                    onApplyText={(v) =>
                      setEditingSingleOrg((p) => ({
                        ...p,
                        plannedDeveloperCount: Math.max(0, Math.round(Number(v) || 0)),
                      }))
                    }
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#3D2212] mb-1">Notes</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={editingSingleOrg.description || ''}
                    onChange={(e) => setEditingSingleOrg((p) => ({ ...p, description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm"
                  />
                  <VoiceMicButton
                    fieldLabel="Organisation Notes"
                    onApplyText={(v) => setEditingSingleOrg((p) => ({ ...p, description: v }))}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSingleOrg(null)}
                  className="px-4 py-2 rounded-xl border-2 border-[#8B542C] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button type="submit" className="coc-btn-green px-5 py-2 rounded-xl font-extrabold cursor-pointer">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        )}

        <VoiceToFormModal
          isOpen={orgVoiceModalOpen}
          onClose={() => setOrgVoiceModalOpen(false)}
          formScope="organisations"
          title="Fill Participating Organisations Using Voice"
          examplePrompt="There are three participating organisations: TechNova with five developers working on backend infrastructure, CodeWorks with eight developers handling frontend and design, and DevLabs with four developers doing QA and smart contracts."
          onApplyExtracted={handleApplyVoiceOrganisations}
        />
      </div>
    );
  }

  // ============================================================================
  // DEVELOPERS VIEW
  // ============================================================================
  if (organisations.length === 0) {
    return (
      <div className="coc-parchment rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto my-6">
        <h2 className="font-display font-extrabold text-xl text-[#3D2212]">Add Participating Organisations First</h2>
        <p className="text-sm text-[#57341F]">
          Create at least one participating organisation before adding individual developers.
        </p>
        <button type="button" onClick={onGoToSetup} className="coc-btn-gold px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
          View Project
        </button>
      </div>
    );
  }

  const resolveOrgIdByName = (orgName?: string | null) => {
    const fallback = filterOrgId !== 'ALL' ? filterOrgId : organisations[0].id;
    if (!orgName || !orgName.trim()) return fallback;
    const needle = orgName.trim().toLowerCase();
    const exact = organisations.find((o) => o.name.toLowerCase() === needle);
    if (exact) return exact.id;
    const partial = organisations.find(
      (o) => o.name.toLowerCase().includes(needle) || needle.includes(o.name.toLowerCase())
    );
    return partial ? partial.id : fallback;
  };

  const buildDevDraftFromVoice = (item: VoiceExtractedDeveloperData): Partial<DeveloperRecord> => {
    const clamp100 = (val: unknown, fallback = 80) => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
      return Math.max(0, Math.min(100, Math.round(val)));
    };
    return {
      organisationId: resolveOrgIdByName(item.organisationName),
      fullName: item.fullName || '',
      role: item.role || '',
      workDescription: item.workDescription || '',
      contributionLevel: item.contributionLevel || 'ACTIVE',
      workHours: typeof item.workHours === 'number' && Number.isFinite(item.workHours) ? item.workHours : null,
      workQuantity: clamp100(item.workQuantity, 80),
      quality: clamp100(item.quality, 80),
      technicalImpact: clamp100(item.technicalImpact, 80),
      walletAddress: item.walletAddress || '',
      reviewerNotes: item.reviewerNotes || '',
    };
  };

  const openNewDev = (defaultOrgId?: string) => {
    setDevError(null);
    setQueuedVoiceDevs([]);
    setEditingDev({
      organisationId: defaultOrgId || (filterOrgId !== 'ALL' ? filterOrgId : organisations[0].id),
      fullName: '',
      role: '',
      workDescription: '',
      contributionLevel: 'ACTIVE',
      workHours: null,
      workQuantity: 80,
      quality: 80,
      technicalImpact: 80,
      walletAddress: '',
      reviewerNotes: '',
    });
  };

  const handleApplyVoiceDeveloper = (extracted: VoiceExtractResponse) => {
    setDevError(null);
    const items: VoiceExtractedDeveloperData[] = [];
    if (extracted.developers && extracted.developers.length > 0) {
      items.push(...extracted.developers);
    } else if (extracted.developer) {
      items.push(extracted.developer);
    }

    if (items.length === 0) {
      setDevError('No developer details were recognized in the spoken transcript.');
      return;
    }

    const [first, ...rest] = items;
    setQueuedVoiceDevs(rest);
    setEditingDev(buildDevDraftFromVoice(first));
  };

  const handleSaveDev = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDev) return;
    setDevBusy(true);
    setDevError(null);
    try {
      await onSaveDeveloper(editingDev);
      if (queuedVoiceDevs.length > 0) {
        const [nextItem, ...remaining] = queuedVoiceDevs;
        setQueuedVoiceDevs(remaining);
        setEditingDev(buildDevDraftFromVoice(nextItem));
      } else {
        setEditingDev(null);
      }
    } catch (err) {
      setDevError(err instanceof Error ? err.message : 'Unable to save developer.');
    } finally {
      setDevBusy(false);
    }
  };

  const visibleDevelopers =
    filterOrgId === 'ALL' ? developers : developers.filter((d) => d.organisationId === filterOrgId);

  const liveModalScore = editingDev
    ? calculateDeveloperScore(
        {
          workQuantity: Number(editingDev.workQuantity ?? 0),
          quality: Number(editingDev.quality ?? 0),
          technicalImpact: Number(editingDev.technicalImpact ?? 0),
        },
        project.scoringWeights
      )
    : 0;

  return (
    <div className="space-y-6">
      <div className="coc-parchment rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#7E22CE] shrink-0 hidden sm:block">
            <img
              src="/src/assets/images/building_research_lab_1796414396153.jpg"
              alt="Builder Lab"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="font-display font-extrabold text-2xl text-[#3D2212]">Developers & Contribution Scores</h1>
            <p className="text-sm text-[#57341F] mt-0.5">
              Enter each builder&apos;s work manually or via Voice-to-Form: level, Quantity, Quality, Impact scores, and
              MetaMask wallet. INR allocations recalculate immediately.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDevVoiceModalOpen(true)}
            className="coc-btn-elixir px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <Mic className="w-4 h-4" />
            <span>FILL FORM USING VOICE</span>
          </button>
          <button
            type="button"
            onClick={() => openNewDev()}
            className="coc-btn-green px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Developer</span>
          </button>
          {developers.length > 0 && (
            <button
              type="button"
              onClick={onGoToGraph}
              className="coc-btn-gold px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
            >
              <span>View Village Graph</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilterOrgId('ALL')}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap ${
            filterOrgId === 'ALL' ? 'coc-btn-gold' : 'coc-parchment text-[#3D2212]'
          }`}
        >
          All Builders ({developers.length})
        </button>
        {organisations.map((org) => {
          const count = developers.filter((d) => d.organisationId === org.id).length;
          return (
            <button
              key={org.id}
              type="button"
              onClick={() => setFilterOrgId(org.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                filterOrgId === org.id ? 'coc-btn-gold' : 'coc-parchment text-[#3D2212]'
              }`}
            >
              {org.name} ({count})
            </button>
          );
        })}
      </div>

      {/* Developer Cards Grid */}
      {visibleDevelopers.length === 0 ? (
        <div className="coc-parchment rounded-3xl p-8 text-center space-y-4">
          <Users className="w-10 h-10 text-[#8B542C] mx-auto" />
          <div className="font-display font-extrabold text-lg text-[#3D2212]">No Developers Added Yet</div>
          <p className="text-xs sm:text-sm text-[#57341F]">
            Click <strong>Add Developer</strong> or <strong>FILL FORM USING VOICE</strong> to record a contributor&apos;s
            work, scores, and MetaMask wallet.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => openNewDev()}
              className="coc-btn-green px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Developer</span>
            </button>
            <button
              type="button"
              onClick={() => setDevVoiceModalOpen(true)}
              className="coc-btn-elixir px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
            >
              <Mic className="w-4 h-4" />
              <span>FILL FORM USING VOICE</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleDevelopers.map((dev) => {
            const allocLine = calculation?.developerAllocations.find((d) => d.developerId === dev.id);
            const orgName = organisations.find((o) => o.id === dev.organisationId)?.name || 'Unassigned';
            return (
              <div key={dev.id} className="coc-parchment rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-[#793EB9]">
                      {orgName} · {dev.contributionLevel}
                      {dev.role ? ` · ${dev.role}` : ''}
                      {typeof dev.workHours === 'number' && dev.workHours > 0 ? ` · ${dev.workHours}h` : ''}
                    </div>
                    <h3 className="font-display font-extrabold text-lg text-[#3D2212]">{dev.fullName}</h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDevError(null);
                        setQueuedVoiceDevs([]);
                        setEditingDev(dev);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#8B542C] text-xs font-bold text-[#3D2212] hover:bg-amber-50 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDeveloper(dev.id)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-red-400 text-xs font-bold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <p className="text-xs text-[#4A2E1B] line-clamp-2">{dev.workDescription}</p>
                {dev.reviewerNotes && (
                  <p className="text-[11px] font-semibold text-[#57341F] bg-white/70 rounded-lg px-2.5 py-1 border border-[#E5D3B3]">
                    Notes: {dev.reviewerNotes}
                  </p>
                )}

                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="bg-white/90 border border-[#C89D66] rounded-xl py-2 px-1">
                    <div className="text-[10px] text-[#57341F]">Qty</div>
                    <div className="font-mono font-extrabold text-[#3D2212]">{dev.workQuantity}</div>
                  </div>
                  <div className="bg-white/90 border border-[#C89D66] rounded-xl py-2 px-1">
                    <div className="text-[10px] text-[#57341F]">Quality</div>
                    <div className="font-mono font-extrabold text-[#3D2212]">{dev.quality}</div>
                  </div>
                  <div className="bg-white/90 border border-[#C89D66] rounded-xl py-2 px-1">
                    <div className="text-[10px] text-[#57341F]">Impact</div>
                    <div className="font-mono font-extrabold text-[#3D2212]">{dev.technicalImpact}</div>
                  </div>
                  <div className="coc-elixir-card rounded-xl py-2 px-1">
                    <div className="text-[10px] text-[#49316C] font-bold">Score</div>
                    <div className="font-mono font-extrabold text-[#49316C] tabular-nums">
                      {(allocLine?.contributionScore ?? dev.contributionScore).toFixed(1)}
                    </div>
                  </div>
                </div>

                <div className="coc-gold-frame rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="text-[10px] font-bold text-[#78350F]">MetaMask Wallet</div>
                    <div className="font-mono font-semibold text-[#3D2212]">
                      {dev.walletAddress ? shortenAddress(dev.walletAddress) : 'Not entered yet'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-bold text-[#78350F] flex items-center justify-end gap-1">
                      <Coins className="w-3 h-3" />
                      <span>Share ({(allocLine?.sharePercentage ?? 0).toFixed(1)}%)</span>
                    </div>
                    <div className="font-mono font-extrabold text-sm text-[#1E4610] tabular-nums">
                      {formatAccountingMinor(allocLine?.allocationAccountingMinor || '0', project.accountingCurrency)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Developer Modal */}
      {editingDev && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="coc-parchment rounded-3xl max-w-xl w-full p-6 my-8 space-y-4">
            <div className="flex items-center justify-between border-b-2 border-[#C89D66] pb-3">
              <div>
                <h3 className="font-display font-extrabold text-xl text-[#3D2212]">
                  {editingDev.id ? 'Edit Developer' : 'Add Developer'}
                </h3>
                {queuedVoiceDevs.length > 0 && (
                  <div className="text-[11px] font-bold text-[#793EB9] mt-0.5">
                    {queuedVoiceDevs.length} more voice-extracted developer(s) queued after saving this entry
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingDev(null);
                  setQueuedVoiceDevs([]);
                }}
                className="text-xs font-extrabold text-[#57341F] hover:text-[#2B1A0E] cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveDev} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#3D2212] mb-1">Developer Name *</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      required
                      value={editingDev.fullName || ''}
                      onChange={(e) => setEditingDev((p) => ({ ...p, fullName: e.target.value }))}
                      placeholder="Full name"
                      className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm"
                    />
                    <VoiceMicButton
                      fieldLabel="Developer Name"
                      onApplyText={(v) => setEditingDev((p) => ({ ...p, fullName: v }))}
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[#3D2212] mb-1">Organisation *</label>
                  <select
                    value={editingDev.organisationId || ''}
                    onChange={(e) => setEditingDev((p) => ({ ...p, organisationId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-semibold"
                  >
                    {organisations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#3D2212] mb-1">Developer Role (Optional)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingDev.role || ''}
                      onChange={(e) => setEditingDev((p) => ({ ...p, role: e.target.value }))}
                      placeholder="e.g., Backend Engineer"
                      className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm"
                    />
                    <VoiceMicButton
                      fieldLabel="Developer Role"
                      onApplyText={(v) => setEditingDev((p) => ({ ...p, role: v }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#3D2212] mb-1">Work Hours (Optional)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={editingDev.workHours ?? ''}
                      onChange={(e) =>
                        setEditingDev((p) => ({
                          ...p,
                          workHours: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                        }))
                      }
                      placeholder="e.g., 160"
                      className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono text-sm"
                    />
                    <VoiceMicButton
                      fieldLabel="Work Hours"
                      isNumericField
                      onApplyText={(v) =>
                        setEditingDev((p) => ({ ...p, workHours: Math.max(0, Number(v) || 0) }))
                      }
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-[#3D2212]">Work Description *</label>
                    <VoiceMicButton
                      fieldLabel="Work Description"
                      compact={false}
                      onApplyText={(v) => setEditingDev((p) => ({ ...p, workDescription: v }))}
                    />
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={editingDev.workDescription || ''}
                    onChange={(e) => setEditingDev((p) => ({ ...p, workDescription: e.target.value }))}
                    placeholder="Modules built, bugs resolved, or core architecture delivered..."
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#3D2212] mb-1">Contribution Level *</label>
                  <select
                    value={editingDev.contributionLevel || 'ACTIVE'}
                    onChange={(e) =>
                      setEditingDev((p) => ({ ...p, contributionLevel: e.target.value as ContributionLevel }))
                    }
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-semibold"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="MODERATE">Moderate</option>
                    <option value="LIMITED">Limited</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#3D2212] mb-1">MetaMask Wallet Address</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingDev.walletAddress || ''}
                      onChange={(e) => setEditingDev((p) => ({ ...p, walletAddress: e.target.value.trim() }))}
                      placeholder="0x..."
                      className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white font-mono text-xs"
                    />
                    <VoiceMicButton
                      fieldLabel="MetaMask Wallet Address"
                      isWalletField
                      onApplyText={(v) => setEditingDev((p) => ({ ...p, walletAddress: v }))}
                    />
                  </div>
                </div>
              </div>

              {/* Quantity / Quality / Impact Score Inputs */}
              <div className="coc-elixir-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display font-extrabold text-sm text-[#49316C]">
                    Contribution Scores (0–100)
                  </span>
                  <span className="font-mono font-extrabold text-sm text-[#49316C] tabular-nums">
                    Weighted Score: {liveModalScore.toFixed(1)} / 100
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-[#49316C] mb-1">Quantity (30%)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={editingDev.workQuantity ?? 0}
                        onChange={(e) =>
                          setEditingDev((p) => ({
                            ...p,
                            workQuantity: Math.max(0, Math.min(100, Number(e.target.value))),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border-2 border-[#9D65D7] bg-white font-mono font-extrabold text-sm"
                      />
                      <VoiceMicButton
                        fieldLabel="Quantity Score"
                        isNumericField
                        onApplyText={(v) =>
                          setEditingDev((p) => ({
                            ...p,
                            workQuantity: Math.max(0, Math.min(100, Math.round(Number(v) || 0))),
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-[#49316C] mb-1">Quality (30%)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={editingDev.quality ?? 0}
                        onChange={(e) =>
                          setEditingDev((p) => ({ ...p, quality: Math.max(0, Math.min(100, Number(e.target.value))) }))
                        }
                        className="w-full px-3 py-2 rounded-xl border-2 border-[#9D65D7] bg-white font-mono font-extrabold text-sm"
                      />
                      <VoiceMicButton
                        fieldLabel="Quality Score"
                        isNumericField
                        onApplyText={(v) =>
                          setEditingDev((p) => ({
                            ...p,
                            quality: Math.max(0, Math.min(100, Math.round(Number(v) || 0))),
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-[#49316C] mb-1">Impact (40%)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={editingDev.technicalImpact ?? 0}
                        onChange={(e) =>
                          setEditingDev((p) => ({
                            ...p,
                            technicalImpact: Math.max(0, Math.min(100, Number(e.target.value))),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border-2 border-[#9D65D7] bg-white font-mono font-extrabold text-sm"
                      />
                      <VoiceMicButton
                        fieldLabel="Impact Score"
                        isNumericField
                        onApplyText={(v) =>
                          setEditingDev((p) => ({
                            ...p,
                            technicalImpact: Math.max(0, Math.min(100, Math.round(Number(v) || 0))),
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-[#3D2212]">Reviewer Notes (Optional)</label>
                  <VoiceMicButton
                    fieldLabel="Reviewer Notes"
                    compact={false}
                    onApplyText={(v) => setEditingDev((p) => ({ ...p, reviewerNotes: v }))}
                  />
                </div>
                <textarea
                  rows={2}
                  value={editingDev.reviewerNotes || ''}
                  onChange={(e) => setEditingDev((p) => ({ ...p, reviewerNotes: e.target.value }))}
                  placeholder="Optional justification, milestones, or audit notes..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm"
                />
              </div>

              {devError && (
                <div className="rounded-xl bg-red-50 border-2 border-red-400 px-3 py-2 text-red-800 font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{devError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                {queuedVoiceDevs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const [nextItem, ...remaining] = queuedVoiceDevs;
                      setQueuedVoiceDevs(remaining);
                      setEditingDev(buildDevDraftFromVoice(nextItem));
                    }}
                    className="px-4 py-2 rounded-xl border-2 border-[#7E22CE] text-[#49316C] font-bold cursor-pointer"
                  >
                    Skip to Next Draft
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingDev(null);
                    setQueuedVoiceDevs([]);
                  }}
                  className="px-4 py-2 rounded-xl border-2 border-[#8B542C] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button type="submit" disabled={devBusy} className="coc-btn-green px-5 py-2 rounded-xl font-extrabold cursor-pointer">
                  {devBusy ? 'Saving...' : queuedVoiceDevs.length > 0 ? 'Save & Next Draft' : 'Save Developer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <VoiceToFormModal
        isOpen={devVoiceModalOpen}
        onClose={() => setDevVoiceModalOpen(false)}
        formScope="developers"
        title="Add Developer Contribution Using Voice"
        examplePrompt="Add developer Rahul Sharma under TechNova as a Backend Engineer. He worked 160 hours and built the authentication API and database sync module. Contribution level is Active. Quality score 92, technical impact score 95, quantity score 88."
        onApplyExtracted={handleApplyVoiceDeveloper}
      />
    </div>
  );
}
