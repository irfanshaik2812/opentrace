export const SEPOLIA_CHAIN_ID_DECIMAL = 11155111;
export const SEPOLIA_CHAIN_ID_HEX = '0xaa36a7';

export const SEPOLIA_NETWORK_CONFIG = {
  chainId: SEPOLIA_CHAIN_ID_HEX,
  chainName: 'Sepolia Testnet',
  nativeCurrency: {
    name: 'Sepolia Ether',
    symbol: 'SEP',
    decimals: 18,
  },
  rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
  blockExplorerUrls: ['https://sepolia.etherscan.io'],
};

export function getSepoliaTxUrl(txHash: string): string {
  return `https://sepolia.etherscan.io/tx/${txHash}`;
}

export function getSepoliaAddressUrl(address: string): string {
  return `https://sepolia.etherscan.io/address/${address}`;
}

export const ERC20_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 value) returns (bool)',
  'function transfer(address to, uint256 value) returns (bool)',
] as const;

export const OPEN_TRACE_DISTRIBUTION_ABI = [
  'function createDistribution(bytes32 distributionId, bytes32 manifestHash, address token, uint256 totalAmount, uint256 version) external',
  'function fundDistribution(bytes32 distributionId, uint256 amount) external',
  'function approveDistribution(bytes32 distributionId) external',
  'function executeDistribution(bytes32 distributionId, address[] recipients, uint256[] amounts) external',
  'function executeBatch(bytes32 distributionId, uint256 batchIndex, address[] recipients, uint256[] amounts) external',
  'function cancelDistribution(bytes32 distributionId) external',
  'function refundUnusedFunds(bytes32 distributionId) external',
  'function getDistributionStatus(bytes32 distributionId) view returns (bytes32 manifestHash, address organiser, address token, uint256 version, uint256 totalAmount, uint256 fundedAmount, uint256 distributedAmount, uint8 state)',
  'function getRecipientStatus(bytes32 distributionId, address recipient) view returns (bool paid, uint256 amountPaid)',
  'event DistributionCreated(bytes32 indexed distributionId, bytes32 indexed manifestHash, address indexed organiser, address token, uint256 totalAmount, uint256 version)',
  'event DistributionFunded(bytes32 indexed distributionId, address indexed funder, uint256 amount)',
  'event DistributionApproved(bytes32 indexed distributionId, bytes32 manifestHash, address indexed approver)',
  'event RecipientPaid(bytes32 indexed distributionId, address indexed recipient, uint256 amount, uint256 batchIndex)',
  'event DistributionCompleted(bytes32 indexed distributionId, uint256 totalDistributed)',
] as const;
