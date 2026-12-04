import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Printer,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { formatUnits, isAddress } from 'ethers';
import {
  type CalculatedDistributionResult,
  formatAccountingMinor,
  formatTokenMinor,
} from '../lib/distributionEngine';
import { getSepoliaAddressUrl, getSepoliaTxUrl } from '../lib/contractConfig';
import {
  approveErc20ForDistribution,
  getContractHandles,
  getSepoliaBalances,
  shortenAddress,
  type WalletSessionState,
} from '../lib/web3';
import type {
  BlockchainTransactionRecord,
  DistributionVersionRecord,
  OrganisationRecord,
  ProjectRecord,
} from '../types';

interface AllocationAndBlockchainProps {
  mode: 'distribute' | 'history';
  project: ProjectRecord | null;
  organisations: OrganisationRecord[];
  calculation: CalculatedDistributionResult | null;
  distributions: DistributionVersionRecord[];
  transactions: BlockchainTransactionRecord[];
  contractAddress: string;
  defaultTokenAddress: string;
  walletSession: WalletSessionState;
  onConnectMetaMask: () => Promise<void>;
  onDisconnectMetaMask: () => void;
  onSwitchToSepolia: () => Promise<void>;
  onPrepareDistribution: (contractAddr: string, tokenAddr: string) => Promise<DistributionVersionRecord>;
  onRecordTransaction: (payload: {
    distributionVersionId: string;
    txType: BlockchainTransactionRecord['txType'];
    txHash: string;
    fromAddress: string;
    toAddress: string;
    developerIds: string[];
  }) => Promise<void>;
  onVerifyPendingTxs: () => Promise<void>;
  onSaveSettings: (contractAddr: string, tokenAddr: string) => Promise<void>;
  onGoToSetup: () => void;
}

export function AllocationAndBlockchainView({
  mode,
  project,
  organisations,
  calculation,
  distributions,
  transactions,
  contractAddress,
  defaultTokenAddress,
  walletSession,
  onConnectMetaMask,
  onDisconnectMetaMask,
  onSwitchToSepolia,
  onPrepareDistribution,
  onRecordTransaction,
  onVerifyPendingTxs,
  onSaveSettings,
  onGoToSetup,
}: AllocationAndBlockchainProps) {
  const [balances, setBalances] = useState<{ ethWei: bigint; tokenMinor: bigint | null } | null>(null);
  const [txBusy, setTxBusy] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [txNotice, setTxNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [cfgContract, setCfgContract] = useState(contractAddress);
  const [cfgToken, setCfgToken] = useState(defaultTokenAddress || project?.settlementTokenAddress || '');
  const [cfgMsg, setCfgMsg] = useState<string | null>(null);

  useEffect(() => {
    setCfgContract(contractAddress);
  }, [contractAddress]);

  useEffect(() => {
    if (defaultTokenAddress || project?.settlementTokenAddress) {
      setCfgToken(defaultTokenAddress || project?.settlementTokenAddress || '');
    }
  }, [defaultTokenAddress, project?.settlementTokenAddress]);

  useEffect(() => {
    const tokenAddr = project?.settlementTokenAddress || defaultTokenAddress;
    if (walletSession.account && walletSession.isSepolia) {
      getSepoliaBalances(walletSession.account, tokenAddr)
        .then((b) => setBalances({ ethWei: b.ethBalanceWei, tokenMinor: b.tokenBalanceMinor }))
        .catch(() => setBalances(null));
    } else {
      setBalances(null);
    }
  }, [walletSession, project?.settlementTokenAddress, defaultTokenAddress]);

  if (!project || !calculation) {
    return (
      <div className="coc-parchment rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto my-6">
        <h2 className="font-display font-extrabold text-xl text-[#3D2212]">No Project Created Yet</h2>
        <p className="text-sm text-[#57341F]">
          Create your project and add organisations and developers before distributing funds.
        </p>
        <button type="button" onClick={onGoToSetup} className="coc-btn-green px-6 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
          Go to Projects
        </button>
      </div>
    );
  }

  const activeDistribution = distributions[0] || null;
  const effectiveTokenAddress = project.settlementTokenAddress || defaultTokenAddress;
  const contractsConfigured = isAddress(contractAddress) && isAddress(effectiveTokenAddress);

  // ============================================================================
  // FUND DISTRIBUTION (METAMASK + REAL SMART CONTRACT)
  // ============================================================================
  if (mode === 'distribute') {
    const ensurePreparedDistribution = async (): Promise<DistributionVersionRecord> => {
      if (
        activeDistribution &&
        activeDistribution.status !== 'CANCELLED' &&
        activeDistribution.status !== 'COMPLETED'
      ) {
        return activeDistribution;
      }
      return await onPrepareDistribution(contractAddress, effectiveTokenAddress);
    };

    const runContractStep = async (
      stepType: BlockchainTransactionRecord['txType'],
      action: (dist: DistributionVersionRecord) => Promise<{ hash: string; devIds?: string[] }>
    ) => {
      if (!walletSession.account || !walletSession.isSepolia) {
        setTxError('Connect MetaMask on Ethereum Sepolia Testnet (Chain ID 11155111) before submitting.');
        return;
      }
      if (!contractsConfigured) {
        setTxError(
          'Blockchain distribution is not configured. Save your deployed Sepolia Distribution Contract & Test ERC-20 Token addresses below.'
        );
        return;
      }

      setTxBusy(stepType);
      setTxError(null);
      setTxNotice(null);
      try {
        const dist = await ensurePreparedDistribution();
        const res = await action(dist);
        await onRecordTransaction({
          distributionVersionId: dist.id,
          txType: stepType,
          txHash: res.hash,
          fromAddress: walletSession.account,
          toAddress: contractAddress,
          developerIds: res.devIds || [],
        });
        setTxNotice(`Transaction submitted (${shortenAddress(res.hash)}). Receipt status synced with Sepolia.`);
      } catch (err) {
        setTxError(err instanceof Error ? err.message : 'Transaction rejected or failed in MetaMask.');
      } finally {
        setTxBusy(null);
      }
    };

    const payableDevs = (activeDistribution?.developerAllocations || calculation.developerAllocations).filter(
      (d) => BigInt(d.allocationTokenMinor) > 0n && isAddress(d.walletAddress.trim())
    );
    const unpaidPayable = payableDevs.filter((d) => d.paymentStatus !== 'PAID');

    return (
      <div className="space-y-6">
        {/* Prominent MetaMask Connection Banner */}
        <div className="coc-parchment rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-extrabold text-[#793EB9] uppercase tracking-wider">
              Ethereum Sepolia Testnet · Direct Escrow Settlement
            </div>
            <h1 className="font-display font-extrabold text-2xl text-[#3D2212] mt-1">
              Fund Distribution & MetaMask Payouts
            </h1>
            <p className="text-sm text-[#57341F] mt-0.5">
              Review calculated payouts by organisation and developer, connect MetaMask, and execute real smart-contract
              transfers on Sepolia.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {walletSession.account ? (
              <>
                <div className="coc-gold-frame rounded-2xl px-4 py-2 text-xs">
                  <div className="font-mono font-extrabold text-[#3D2212] flex items-center gap-1.5">
                    <span>{shortenAddress(walletSession.account)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(walletSession.account || '');
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                      className="text-[#78350F] hover:text-[#3D2212] cursor-pointer"
                      aria-label="Copy wallet address"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copied && <span className="text-[10px] text-emerald-800 font-bold">Copied</span>}
                  </div>
                  <div className="text-[11px] font-bold text-[#57341F]">
                    {walletSession.isSepolia
                      ? 'Sepolia Testnet (11155111)'
                      : `Wrong Network (${walletSession.chainIdDecimal ?? '?'})`}
                  </div>
                </div>
                {!walletSession.isSepolia && (
                  <button
                    type="button"
                    onClick={onSwitchToSepolia}
                    className="coc-btn-gold px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Switch to Sepolia
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDisconnectMetaMask}
                  className="px-3.5 py-2.5 rounded-xl border-2 border-[#8B542C] bg-white text-xs font-bold text-[#3D2212] cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onConnectMetaMask}
                className="coc-btn-gold px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold cursor-pointer flex items-center gap-2"
              >
                <Wallet className="w-4 h-4" />
                <span>Connect MetaMask</span>
              </button>
            )}
          </div>
        </div>

        {walletSession.error && (
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-500 px-4 py-3 text-xs font-bold text-amber-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{walletSession.error}</span>
          </div>
        )}

        {balances && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="coc-parchment rounded-2xl p-4">
              <div className="font-bold text-[#57341F]">Sepolia ETH Balance</div>
              <div className="font-mono font-extrabold text-lg text-[#3D2212] tabular-nums mt-0.5">
                {Number(formatUnits(balances.ethWei, 18)).toFixed(4)} SEP
              </div>
            </div>
            <div className="coc-elixir-card rounded-2xl p-4">
              <div className="font-bold text-[#49316C]">Settlement Token ({project.settlementTokenSymbol})</div>
              <div className="font-mono font-extrabold text-lg text-[#49316C] tabular-nums mt-0.5">
                {balances.tokenMinor !== null
                  ? formatTokenMinor(balances.tokenMinor, project.settlementTokenDecimals, project.settlementTokenSymbol)
                  : 'Configure Token Address'}
              </div>
            </div>
            <div className="coc-gold-frame rounded-2xl p-4">
              <div className="font-bold text-[#78350F]">Total Treasury Pool</div>
              <div className="font-mono font-extrabold text-lg text-[#1E4610] tabular-nums mt-0.5">
                {formatAccountingMinor(calculation.distributableAccountingMinor, project.accountingCurrency)}
              </div>
            </div>
          </div>
        )}

        {/* Clear Notice When Contract Addresses Not Configured + Direct Config Box */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCfgMsg(null);
            try {
              await onSaveSettings(cfgContract.trim(), cfgToken.trim());
              setCfgMsg('Sepolia contract and ERC-20 token addresses saved.');
            } catch (err) {
              setCfgMsg(err instanceof Error ? err.message : 'Invalid 0x contract address.');
            }
          }}
          className="coc-stone-panel rounded-3xl p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-extrabold text-base text-[#2B1A0E]">
              Smart Contract Configuration (Ethereum Sepolia)
            </h2>
            {!contractsConfigured ? (
              <span className="text-xs font-extrabold text-red-700">
                Blockchain Distribution Not Configured
              </span>
            ) : (
              <span className="text-xs font-extrabold text-emerald-800 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Ready for On-Chain Settlement
              </span>
            )}
          </div>

          {!contractsConfigured && (
            <p className="text-xs text-[#3D2212] bg-amber-50 border border-amber-400 rounded-xl px-3.5 py-2 font-semibold">
              Blockchain distribution is not configured yet. Deploy <code>OpenTraceDistribution.sol</code> and your
              ERC-20 token contract to Sepolia and enter their addresses below. No simulated payments are ever used.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-[#2B1A0E] mb-1">OpenTraceDistribution Contract Address</label>
              <input
                type="text"
                value={cfgContract}
                onChange={(e) => setCfgContract(e.target.value.trim())}
                placeholder="0x..."
                className="w-full px-3 py-2 rounded-xl border-2 border-[#5B6470] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-[#2B1A0E] mb-1">Sepolia ERC-20 Token Address</label>
              <input
                type="text"
                value={cfgToken}
                onChange={(e) => setCfgToken(e.target.value.trim())}
                placeholder="0x..."
                className="w-full px-3 py-2 rounded-xl border-2 border-[#5B6470] bg-white font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {cfgMsg ? <span className="text-xs font-bold text-[#10496B]">{cfgMsg}</span> : <span />}
            <button type="submit" className="coc-btn-sky px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer">
              Save Contract Addresses
            </button>
          </div>
        </form>

        {/* Direct Smart Contract Settlement Controls */}
        <div className="coc-parchment rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-extrabold text-lg text-[#3D2212]">
                Execute Smart Contract Distribution
              </h2>
              <p className="text-xs text-[#57341F]">
                Confirm each step in MetaMask to fund the Sepolia escrow and transfer directly to{' '}
                <strong>{payableDevs.length}</strong> developer wallets.
              </p>
            </div>
            <button
              type="button"
              onClick={onVerifyPendingTxs}
              className="px-3.5 py-2 rounded-xl border-2 border-[#8B542C] bg-white text-xs font-bold text-[#3D2212] cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Sepolia Receipts</span>
            </button>
          </div>

          {txError && (
            <div className="rounded-xl bg-red-50 border-2 border-red-400 px-4 py-2.5 text-xs font-bold text-red-800">
              {txError}
            </div>
          )}
          {txNotice && (
            <div className="rounded-xl bg-emerald-50 border-2 border-emerald-500 px-4 py-2.5 text-xs font-bold text-emerald-900">
              {txNotice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <button
              type="button"
              disabled={Boolean(txBusy) || !contractsConfigured}
              onClick={() =>
                runContractStep('CREATE_DISTRIBUTION', async (dist) => {
                  const { contract } = await getContractHandles(contractAddress);
                  const tx = await contract.createDistribution(
                    dist.onchainDistributionId,
                    dist.manifestHash,
                    effectiveTokenAddress,
                    BigInt(dist.manifest.totalTokenMinor),
                    BigInt(dist.version)
                  );
                  return { hash: tx.hash };
                })
              }
              className="coc-btn-sky py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {txBusy === 'CREATE_DISTRIBUTION' ? 'Confirming...' : '1. Create Escrow'}
            </button>

            <button
              type="button"
              disabled={Boolean(txBusy) || !contractsConfigured}
              onClick={() =>
                runContractStep('ERC20_APPROVE', async (dist) => {
                  const hash = await approveErc20ForDistribution(
                    effectiveTokenAddress,
                    contractAddress,
                    BigInt(dist.manifest.totalTokenMinor)
                  );
                  return { hash };
                })
              }
              className="coc-btn-gold py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {txBusy === 'ERC20_APPROVE' ? 'Approving...' : '2. Approve Token'}
            </button>

            <button
              type="button"
              disabled={Boolean(txBusy) || !contractsConfigured}
              onClick={() =>
                runContractStep('FUND_ESCROW', async (dist) => {
                  const { contract } = await getContractHandles(contractAddress);
                  const tx = await contract.fundDistribution(
                    dist.onchainDistributionId,
                    BigInt(dist.manifest.totalTokenMinor)
                  );
                  return { hash: tx.hash };
                })
              }
              className="coc-btn-sky py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {txBusy === 'FUND_ESCROW' ? 'Funding...' : '3. Deposit Tokens'}
            </button>

            <button
              type="button"
              disabled={Boolean(txBusy) || !contractsConfigured}
              onClick={() =>
                runContractStep('APPROVE_DISTRIBUTION', async (dist) => {
                  const { contract } = await getContractHandles(contractAddress);
                  const tx = await contract.approveDistribution(dist.onchainDistributionId);
                  return { hash: tx.hash };
                })
              }
              className="coc-btn-elixir py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {txBusy === 'APPROVE_DISTRIBUTION' ? 'Authorizing...' : '4. Authorize Batch'}
            </button>

            <button
              type="button"
              disabled={Boolean(txBusy) || !contractsConfigured || unpaidPayable.length === 0}
              onClick={() =>
                runContractStep('EXECUTE_PAYOUT', async (dist) => {
                  const { contract } = await getContractHandles(contractAddress);
                  const targets = dist.developerAllocations.filter(
                    (r) =>
                      r.paymentStatus !== 'PAID' &&
                      BigInt(r.allocationTokenMinor) > 0n &&
                      isAddress(r.walletAddress.trim())
                  );
                  const tx = await contract.executeDistribution(
                    dist.onchainDistributionId,
                    targets.map((r) => r.walletAddress.trim()),
                    targets.map((r) => BigInt(r.allocationTokenMinor))
                  );
                  return { hash: tx.hash, devIds: targets.map((r) => r.developerId) };
                })
              }
              className="coc-btn-green py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {txBusy === 'EXECUTE_PAYOUT' ? 'Sending Payouts...' : '5. Distribute Payouts'}
            </button>
          </div>
        </div>

        {/* Immediate Proportional Payout Breakdown Grouped by Organisation */}
        <div className="space-y-4">
          {organisations.map((org) => {
            const orgAlloc = calculation.organisationAllocations.find((o) => o.organisationId === org.id);
            const orgDevs = (activeDistribution?.developerAllocations || calculation.developerAllocations).filter(
              (d) => d.organisationId === org.id
            );
            return (
              <div key={org.id} className="coc-parchment rounded-3xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#C89D66] pb-3">
                  <div>
                    <h3 className="font-display font-extrabold text-lg text-[#3D2212]">{org.name}</h3>
                    <div className="text-xs font-semibold text-[#57341F]">
                      {orgDevs.length} developers · Combined Score {(orgAlloc?.totalScore ?? 0).toFixed(1)} (
                      {(orgAlloc?.sharePercentage ?? 0).toFixed(1)}%)
                    </div>
                  </div>
                  <div className="coc-gold-frame rounded-xl px-3.5 py-1.5 text-right">
                    <div className="text-[10px] font-bold text-[#78350F] flex items-center gap-1 justify-end">
                      <Coins className="w-3 h-3" /> Organisation Total
                    </div>
                    <div className="font-mono font-extrabold text-base text-[#1E4610] tabular-nums">
                      {formatAccountingMinor(orgAlloc?.allocationAccountingMinor || '0', project.accountingCurrency)}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="text-[#57341F] border-b border-[#C89D66]">
                        <th className="py-2 pr-3 font-extrabold">Developer</th>
                        <th className="py-2 pr-3 font-extrabold">Wallet</th>
                        <th className="py-2 pr-3 font-extrabold text-right">Score</th>
                        <th className="py-2 pr-3 font-extrabold text-right">Amount ({project.accountingCurrency})</th>
                        <th className="py-2 pr-3 font-extrabold text-right">Token ({project.settlementTokenSymbol})</th>
                        <th className="py-2 font-extrabold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C89D66]/40">
                      {orgDevs.map((dev) => (
                        <tr key={dev.developerId}>
                          <td className="py-2.5 pr-3 font-extrabold text-[#3D2212]">{dev.fullName}</td>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">
                            {dev.walletAddress ? shortenAddress(dev.walletAddress) : 'Missing'}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {dev.contributionScore.toFixed(1)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-extrabold text-[#1E4610] tabular-nums">
                            {formatAccountingMinor(dev.allocationAccountingMinor, project.accountingCurrency)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#49316C] tabular-nums">
                            {formatTokenMinor(
                              dev.allocationTokenMinor,
                              project.settlementTokenDecimals,
                              project.settlementTokenSymbol
                            )}
                          </td>
                          <td className="py-2.5 font-extrabold">
                            {dev.paymentStatus === 'PAID' && dev.txHash ? (
                              <a
                                href={getSepoliaTxUrl(dev.txHash)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-800 hover:underline inline-flex items-center gap-1"
                              >
                                <span>PAID</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              dev.paymentStatus
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ============================================================================
  // TRANSACTION HISTORY & EXPORTABLE REPORTS
  // ============================================================================
  const exportCsv = () => {
    const lines = activeDistribution ? activeDistribution.developerAllocations : calculation.developerAllocations;
    const header = [
      'Developer Name',
      'Organisation',
      'Level',
      'Score',
      `Allocation (${project.accountingCurrency} Minor)`,
      `Token (${project.settlementTokenSymbol} Minor)`,
      'Wallet Address',
      'Status',
      'Transaction Hash',
    ].join(',');

    const rows = lines.map((l) =>
      [
        `"${l.fullName.replace(/"/g, '""')}"`,
        `"${l.organisationName.replace(/"/g, '""')}"`,
        l.contributionLevel,
        l.contributionScore,
        l.allocationAccountingMinor,
        l.allocationTokenMinor,
        l.walletAddress,
        l.paymentStatus,
        l.txHash || '',
      ].join(',')
    );

    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `opentrace_${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="coc-parchment rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-[#3D2212]">Transaction History & Reports</h1>
          <p className="text-sm text-[#57341F] mt-0.5">
            Real Sepolia blockchain transaction records, individual allocations, and PDF / CSV export.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={onVerifyPendingTxs}
            className="px-3.5 py-2 rounded-xl border-2 border-[#8B542C] bg-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Receipts</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="coc-btn-sky px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>Print PDF</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="coc-btn-green px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Real Sepolia Transactions */}
      <div className="coc-parchment rounded-3xl p-6 space-y-3 no-print">
        <h2 className="font-display font-extrabold text-lg text-[#3D2212] flex items-center gap-2">
          <FileText className="w-5 h-5 text-[#B45309]" />
          <span>Sepolia Blockchain Transactions ({transactions.length})</span>
        </h2>
        {transactions.length === 0 ? (
          <p className="text-xs text-[#57341F]">
            No real Sepolia transactions submitted yet. Go to <strong>Fund Distribution</strong> to settle payouts via
            MetaMask.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="bg-white/90 border-2 border-[#C89D66] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-display font-extrabold text-[#3D2212]">{tx.txType}</div>
                  <a
                    href={getSepoliaTxUrl(tx.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[11px] text-[#10496B] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{tx.txHash}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="text-right">
                  <div
                    className={`font-extrabold ${
                      tx.status === 'CONFIRMED'
                        ? 'text-emerald-700'
                        : tx.status === 'FAILED'
                        ? 'text-red-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {tx.status}
                  </div>
                  {tx.blockNumber && <div className="font-mono text-[10px] text-[#57341F]">Block #{tx.blockNumber}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Printable Distribution Summary */}
      <div className="coc-parchment print-report rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="border-b-2 border-[#C89D66] pb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-extrabold text-[#793EB9] uppercase">OPEN TRACE · Distribution Report</div>
            <h2 className="font-display font-extrabold text-2xl text-[#3D2212] mt-1">{project.name}</h2>
            <p className="text-xs font-semibold text-[#57341F]">Funding Source: {project.fundingOrganisation}</p>
          </div>
          <div className="text-right font-mono text-xs">
            <div className="font-bold text-[#57341F]">Total Treasury</div>
            <div className="font-extrabold text-lg text-[#1E4610] tabular-nums">
              {formatAccountingMinor(project.totalFundingMinor, project.accountingCurrency)}
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display font-extrabold text-base text-[#3D2212] mb-2">Developer Allocations</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b-2 border-[#C89D66] text-[#57341F]">
                  <th className="py-2 pr-3 font-extrabold">Developer</th>
                  <th className="py-2 pr-3 font-extrabold">Organisation</th>
                  <th className="py-2 pr-3 font-extrabold">Wallet</th>
                  <th className="py-2 pr-3 font-extrabold text-right">Score</th>
                  <th className="py-2 pr-3 font-extrabold text-right">Payout</th>
                  <th className="py-2 font-extrabold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C89D66]/40">
                {(activeDistribution?.developerAllocations || calculation.developerAllocations).map((d) => (
                  <tr key={d.developerId}>
                    <td className="py-2 pr-3 font-bold text-[#3D2212]">{d.fullName}</td>
                    <td className="py-2 pr-3">{d.organisationName}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">
                      {d.walletAddress ? (
                        <a
                          href={getSepoliaAddressUrl(d.walletAddress)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#10496B] hover:underline"
                        >
                          {shortenAddress(d.walletAddress)}
                        </a>
                      ) : (
                        'Missing'
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{d.contributionScore.toFixed(1)}</td>
                    <td className="py-2 pr-3 text-right font-mono font-bold text-[#1E4610] tabular-nums">
                      {formatAccountingMinor(d.allocationAccountingMinor, project.accountingCurrency)}
                    </td>
                    <td className="py-2 font-mono text-[11px] font-bold">{d.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
