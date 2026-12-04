import { BrowserProvider, Contract, isAddress } from 'ethers';
import {
  ERC20_ABI,
  OPEN_TRACE_DISTRIBUTION_ABI,
  SEPOLIA_CHAIN_ID_DECIMAL,
  SEPOLIA_CHAIN_ID_HEX,
  SEPOLIA_NETWORK_CONFIG,
} from './contractConfig.ts';

export interface Eip1193Provider {
  isMetaMask?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
}

export type MetaMaskConnectionStatus =
  | 'DISCONNECTED'
  | 'METAMASK_MISSING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'WRONG_NETWORK'
  | 'REJECTED';

export interface WalletSessionState {
  status: MetaMaskConnectionStatus;
  account: string | null;
  chainIdHex: string | null;
  chainIdDecimal: number | null;
  isSepolia: boolean;
  isMetaMask: boolean;
  error: string | null;
}

export function getInjectedProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { ethereum?: Eip1193Provider };
  return win.ethereum || null;
}

export function parseChainIdDecimal(chainIdHex: string | null): number | null {
  if (!chainIdHex) return null;
  return parseInt(chainIdHex, 16);
}

export function shortenAddress(addr: string | null): string {
  if (!addr) return '';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export async function connectMetaMaskSession(providerArg?: Eip1193Provider | null): Promise<WalletSessionState> {
  const provider = providerArg === undefined ? getInjectedProvider() : providerArg;
  if (!provider) {
    return {
      status: 'METAMASK_MISSING',
      account: null,
      chainIdHex: null,
      chainIdDecimal: null,
      isSepolia: false,
      isMetaMask: false,
      error: 'MetaMask browser extension not detected. Install MetaMask to connect a wallet and execute Sepolia transactions.',
    };
  }

  try {
    const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
    const chainIdHex = (await provider.request({ method: 'eth_chainId' })) as string;
    const chainIdDecimal = parseChainIdDecimal(chainIdHex);
    const isSepolia = chainIdDecimal === SEPOLIA_CHAIN_ID_DECIMAL;
    const account = accounts?.[0] || null;

    if (!account) {
      return {
        status: 'REJECTED',
        account: null,
        chainIdHex,
        chainIdDecimal,
        isSepolia,
        isMetaMask: Boolean(provider.isMetaMask),
        error: 'No wallet account authorized.',
      };
    }

    return {
      status: isSepolia ? 'CONNECTED' : 'WRONG_NETWORK',
      account,
      chainIdHex,
      chainIdDecimal,
      isSepolia,
      isMetaMask: Boolean(provider.isMetaMask),
      error: isSepolia ? null : 'Unsupported network detected. Please switch to Ethereum Sepolia Testnet (Chain ID 11155111).',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Wallet connection rejected by user.';
    return {
      status: 'REJECTED',
      account: null,
      chainIdHex: null,
      chainIdDecimal: null,
      isSepolia: false,
      isMetaMask: Boolean(provider.isMetaMask),
      error: msg,
    };
  }
}

export async function reconnectAuthorizedMetaMask(providerArg?: Eip1193Provider | null): Promise<WalletSessionState | null> {
  const provider = providerArg === undefined ? getInjectedProvider() : providerArg;
  if (!provider) return null;
  try {
    const accounts = (await provider.request({ method: 'eth_accounts' })) as string[];
    if (!accounts || accounts.length === 0) return null;
    const chainIdHex = (await provider.request({ method: 'eth_chainId' })) as string;
    const chainIdDecimal = parseChainIdDecimal(chainIdHex);
    const isSepolia = chainIdDecimal === SEPOLIA_CHAIN_ID_DECIMAL;
    return {
      status: isSepolia ? 'CONNECTED' : 'WRONG_NETWORK',
      account: accounts[0],
      chainIdHex,
      chainIdDecimal,
      isSepolia,
      isMetaMask: Boolean(provider.isMetaMask),
      error: isSepolia ? null : 'Switch network to Ethereum Sepolia Testnet.',
    };
  } catch {
    return null;
  }
}

export async function requestSwitchToSepolia(providerArg?: Eip1193Provider | null): Promise<{ ok: boolean; error?: string }> {
  const provider = providerArg === undefined ? getInjectedProvider() : providerArg;
  if (!provider) {
    return { ok: false, error: 'MetaMask is not installed.' };
  }
  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
    });
    return { ok: true };
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      try {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [SEPOLIA_NETWORK_CONFIG],
        });
        return { ok: true };
      } catch (addErr) {
        return {
          ok: false,
          error: addErr instanceof Error ? addErr.message : 'User declined adding Sepolia Testnet.',
        };
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network switch declined in MetaMask.',
    };
  }
}

export async function signVerificationChallenge(message: string): Promise<{ signature: string; address: string }> {
  const provider = getInjectedProvider();
  if (!provider) {
    throw new Error('MetaMask is required to sign the verification message.');
  }
  const browserProvider = new BrowserProvider(provider);
  const signer = await browserProvider.getSigner();
  const address = await signer.getAddress();
  const signature = await signer.signMessage(message);
  return { signature, address };
}

export async function getSepoliaBalances(account: string, tokenAddress?: string): Promise<{
  ethBalanceWei: bigint;
  tokenBalanceMinor: bigint | null;
}> {
  const provider = getInjectedProvider();
  if (!provider) {
    throw new Error('MetaMask is not available.');
  }
  const browserProvider = new BrowserProvider(provider);
  const ethBalanceWei = await browserProvider.getBalance(account);
  let tokenBalanceMinor: bigint | null = null;
  if (tokenAddress && isAddress(tokenAddress)) {
    try {
      const token = new Contract(tokenAddress, ERC20_ABI, browserProvider);
      tokenBalanceMinor = await token.balanceOf(account);
    } catch {
      tokenBalanceMinor = null;
    }
  }
  return { ethBalanceWei, tokenBalanceMinor };
}

export async function approveErc20ForDistribution(
  tokenAddress: string,
  spenderAddress: string,
  amountMinor: bigint
): Promise<string> {
  const provider = getInjectedProvider();
  if (!provider) throw new Error('MetaMask is not installed.');
  const browserProvider = new BrowserProvider(provider);
  const signer = await browserProvider.getSigner();
  const token = new Contract(tokenAddress, ERC20_ABI, signer);
  const tx = await token.approve(spenderAddress, amountMinor);
  return tx.hash;
}

export async function getContractHandles(contractAddress: string) {
  const provider = getInjectedProvider();
  if (!provider) throw new Error('MetaMask is not installed.');
  if (!isAddress(contractAddress)) throw new Error('Invalid smart contract address.');
  const browserProvider = new BrowserProvider(provider);
  const signer = await browserProvider.getSigner();
  return {
    browserProvider,
    signer,
    contract: new Contract(contractAddress, OPEN_TRACE_DISTRIBUTION_ABI, signer),
  };
}
