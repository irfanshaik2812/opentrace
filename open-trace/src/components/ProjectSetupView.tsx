import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Coins, Mic, PlusCircle } from 'lucide-react';
import type { ProjectRecord, VoiceExtractResponse, VoiceExtractedOrganisationItem } from '../types';
import { formatAccountingMinor, parseMajorToMinor } from '../lib/distributionEngine';
import { VoiceMicButton, VoiceToFormModal } from './VoiceToFormControls';

interface ProjectSetupViewProps {
  project: ProjectRecord | null;
  stagedVoiceOrgsCount?: number;
  onStageVoiceOrgs?: (orgs: VoiceExtractedOrganisationItem[]) => void;
  onSaveProject: (payload: Record<string, unknown>) => Promise<void>;
  onResetProject: () => Promise<void>;
  onGoToOrgs: () => void;
}

export function ProjectSetupView({
  project,
  stagedVoiceOrgsCount = 0,
  onStageVoiceOrgs,
  onSaveProject,
  onResetProject,
  onGoToOrgs,
}: ProjectSetupViewProps) {
  const toMajorDisplay = (minorStr: string | undefined) => {
    if (!minorStr) return '';
    const m = BigInt(minorStr);
    const whole = m / 100n;
    const frac = m % 100n;
    return frac === 0n ? whole.toString() : `${whole}.${frac.toString().padStart(2, '0')}`;
  };

  const [showForm, setShowForm] = useState<boolean>(Boolean(project));
  const [name, setName] = useState(project?.name || '');
  const [description, setDescription] = useState(project?.description || '');
  const [totalFundingMajor, setTotalFundingMajor] = useState(toMajorDisplay(project?.totalFundingMinor));
  const [fundingOrganisation, setFundingOrganisation] = useState(project?.fundingOrganisation || '');

  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceDraftNotice, setVoiceDraftNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const previewMinor = useMemo(() => {
    try {
      return totalFundingMajor ? parseMajorToMinor(totalFundingMajor, 2) : 0n;
    } catch {
      return 0n;
    }
  }, [totalFundingMajor]);

  const handleApplyVoiceProject = (extracted: VoiceExtractResponse) => {
    setShowForm(true);
    setError(null);
    setSavedNotice(null);

    if (extracted.project?.name) setName(extracted.project.name);
    if (extracted.project?.description) setDescription(extracted.project.description);
    if (extracted.project?.fundingOrganisation) setFundingOrganisation(extracted.project.fundingOrganisation);
    if (extracted.project?.totalFundingMajor) setTotalFundingMajor(extracted.project.totalFundingMajor);

    if (extracted.organisations && extracted.organisations.length > 0 && onStageVoiceOrgs) {
      onStageVoiceOrgs(extracted.organisations);
      setVoiceDraftNotice(
        `Applied spoken project fields and staged ${extracted.organisations.length} organisation(s) for the Organisations form. Review details below and click Save Project.`
      );
    } else {
      setVoiceDraftNotice('Applied spoken project details. Review and edit any field, then click Save Project.');
    }
  };

  if (!project && !showForm) {
    return (
      <>
        <div className="coc-parchment rounded-3xl p-8 sm:p-10 text-center max-w-2xl mx-auto my-6 space-y-5">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-3 border-[#B45309] mx-auto shadow-md">
            <img
              src="/src/assets/images/building_treasury_vault_1796414396326.jpg"
              alt="Project Treasury Vault"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#3D2212]">
              CREATE YOUR OPEN-SOURCE PROJECT
            </h1>
            <p className="text-sm sm:text-base text-[#57341F] max-w-lg mx-auto">
              Begin your contribution village by entering the project name, description, INR funding pool, and funding
              source manually or by speaking naturally.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="coc-btn-green px-7 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer inline-flex items-center gap-2"
            >
              <PlusCircle className="w-4 h-4" />
              <span>START YOUR PROJECT</span>
            </button>
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="coc-btn-elixir px-6 py-3.5 rounded-2xl font-display font-extrabold text-sm cursor-pointer inline-flex items-center gap-2"
            >
              <Mic className="w-4 h-4" />
              <span>FILL FORM USING VOICE</span>
            </button>
          </div>
        </div>

        <VoiceToFormModal
          isOpen={voiceModalOpen}
          onClose={() => setVoiceModalOpen(false)}
          formScope="project"
          title="Fill Project & Guilds Using Voice"
          examplePrompt="Create a project named Open Source Platform. The total funding is one crore rupees. Funding source is Digital Commons Foundation. There are three participating organisations: TechNova with five developers, CodeWorks with eight developers, and DevLabs with four developers."
          onApplyExtracted={handleApplyVoiceProject}
        />
      </>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    try {
      const totalFundingMinor = parseMajorToMinor(totalFundingMajor, 2);
      if (totalFundingMinor <= 0n) {
        setError('Total funding amount must be greater than zero.');
        return;
      }

      setSaving(true);
      await onSaveProject({
        name,
        description,
        fundingOrganisation,
        accountingCurrency: 'INR',
        totalFundingMinor: totalFundingMinor.toString(),
      });
      setVoiceDraftNotice(null);
      setSavedNotice('Project treasury saved! Now add your participating organisations.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="coc-parchment rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#B45309] shrink-0 hidden sm:block">
            <img
              src="/src/assets/images/building_treasury_vault_1796414396326.jpg"
              alt="Treasury Vault"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="font-display font-extrabold text-2xl text-[#3D2212]">Projects & Treasury Setup</h1>
            <p className="text-sm text-[#57341F] mt-0.5">
              Enter your open-source project details and Indian Rupee (₹) grant treasury directly or via Voice-to-Form.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="coc-btn-elixir px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>FILL FORM USING VOICE</span>
          </button>
          {project && (
            <button
              type="button"
              onClick={onGoToOrgs}
              className="coc-btn-gold px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
            >
              <span>Next: Add Organisations</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="coc-parchment rounded-3xl p-6 space-y-5 max-w-4xl">
        {(voiceDraftNotice || stagedVoiceOrgsCount > 0) && (
          <div className="coc-elixir-card rounded-2xl p-3.5 text-xs text-[#49316C] font-bold flex flex-wrap items-center justify-between gap-2">
            <span>
              {voiceDraftNotice ||
                `${stagedVoiceOrgsCount} voice-extracted organisation(s) are staged for the Organisations page.`}
            </span>
            {project && stagedVoiceOrgsCount > 0 && (
              <button
                type="button"
                onClick={onGoToOrgs}
                className="coc-btn-gold px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer"
              >
                Review Staged Organisations
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#3D2212] mb-1">Project Name *</label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., OpenCore Public Protocol"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-medium focus:outline-none focus:border-[#78350F]"
              />
              <VoiceMicButton fieldLabel="Project Name" onApplyText={(v) => setName(v)} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#3D2212] mb-1">Funding Source *</label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                required
                value={fundingOrganisation}
                onChange={(e) => setFundingOrganisation(e.target.value)}
                placeholder="e.g., Digital Commons Foundation"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-medium focus:outline-none focus:border-[#78350F]"
              />
              <VoiceMicButton fieldLabel="Funding Source" onApplyText={(v) => setFundingOrganisation(v)} />
            </div>
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-[#3D2212]">Project Description *</label>
              <VoiceMicButton
                fieldLabel="Project Description"
                compact={false}
                onApplyText={(v) => setDescription(v)}
              />
            </div>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the open-source platform and engineering goals..."
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-medium focus:outline-none focus:border-[#78350F]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#3D2212] mb-1">Total Funding Amount (INR ₹) *</label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                required
                value={totalFundingMajor}
                onChange={(e) => setTotalFundingMajor(e.target.value)}
                placeholder="e.g., 10000000 for ₹1 Crore"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-mono font-bold tabular-nums focus:outline-none focus:border-[#78350F]"
              />
              <VoiceMicButton
                fieldLabel="Funding Amount (INR)"
                isCurrencyField
                onApplyText={(v) => setTotalFundingMajor(v)}
              />
            </div>
          </div>

          <div className="coc-gold-frame rounded-2xl p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#78350F]">
              <Coins className="w-4 h-4 shrink-0" />
              <span>Village Treasury Preview</span>
            </div>
            <div className="font-mono font-extrabold text-lg text-[#3D2212] tabular-nums">
              {formatAccountingMinor(previewMinor, 'INR')}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border-2 border-red-400 px-4 py-2.5 text-xs font-bold text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedNotice && (
          <div className="rounded-xl bg-emerald-50 border-2 border-emerald-500 px-4 py-2.5 text-xs font-bold text-emerald-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
            <button type="button" onClick={onGoToOrgs} className="underline font-extrabold cursor-pointer">
              Go to Organisations
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          {project ? (
            !confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-4 py-2 rounded-xl border-2 border-red-300 text-red-700 text-xs font-bold hover:bg-red-50 cursor-pointer"
              >
                Clear Project & Start Fresh
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onResetProject();
                    setName('');
                    setDescription('');
                    setTotalFundingMajor('');
                    setFundingOrganisation('');
                    setConfirmReset(false);
                    setSavedNotice(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Clear Project
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 rounded-xl border border-[#8B542C] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )
          ) : (
            <div />
          )}

          <button
            type="submit"
            disabled={saving || previewMinor <= 0n}
            className="coc-btn-green px-6 py-3 rounded-xl font-display font-extrabold text-sm cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving Project...' : project ? 'Update Project' : 'Save Project'}
          </button>
        </div>
      </form>

      <VoiceToFormModal
        isOpen={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        formScope="project"
        title="Fill Project & Guilds Using Voice"
        examplePrompt="Create a project named Open Source Platform. The total funding is one crore rupees. Funding source is Digital Commons Foundation. There are three participating organisations: TechNova with five developers, CodeWorks with eight developers, and DevLabs with four developers."
        onApplyExtracted={handleApplyVoiceProject}
      />
    </div>
  );
}
