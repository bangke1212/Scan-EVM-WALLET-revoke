/**
 * Konfigurasi chain EVM, token utama, spender berisiko, dan delegasi
 * EIP-7702 yang dikenal publik. Semua alamat di bawah ini adalah alamat
 * kontrak publik yang sudah dikenal luas (bukan data rahasia).
 */

export interface TokenInfo {
  address: string;
  symbol: string;
  decimals: number;
}

export interface ChainInfo {
  id: string;
  chainId: number;
  name: string;
  symbol: string;
  rpcs: string[];
  explorer: string;
  tokens: TokenInfo[];
}

export const CHAINS: ChainInfo[] = [
  {
    id: "ethereum",
    chainId: 1,
    name: "Ethereum",
    symbol: "ETH",
    rpcs: ["https://ethereum.publicnode.com", "https://rpc.flashbots.net"],
    explorer: "https://etherscan.io",
    tokens: [
      { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", symbol: "USDC", decimals: 6 },
      { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", symbol: "USDT", decimals: 6 },
      { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", symbol: "DAI", decimals: 18 },
      { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", symbol: "WETH", decimals: 18 },
    ],
  },
  {
    id: "bsc",
    chainId: 56,
    name: "BNB Chain",
    symbol: "BNB",
    rpcs: ["https://bsc.publicnode.com", "https://bsc-dataseed.binance.org"],
    explorer: "https://bscscan.com",
    tokens: [
      { address: "0x55d398326f99059fF775485246999027B3197955", symbol: "USDT", decimals: 18 },
      { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", symbol: "USDC", decimals: 18 },
      { address: "0xe9e7CEA3DedcA5984780Bafc599bD3cADfD8e26", symbol: "BUSD", decimals: 18 },
      { address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", symbol: "WBNB", decimals: 18 },
      { address: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", symbol: "CAKE", decimals: 18 },
    ],
  },
  {
    id: "base",
    chainId: 8453,
    name: "Base",
    symbol: "ETH",
    rpcs: ["https://base.publicnode.com", "https://mainnet.base.org"],
    explorer: "https://basescan.org",
    tokens: [
      { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 },
      { address: "0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA", symbol: "USDbC", decimals: 6 },
      { address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", symbol: "DAI", decimals: 18 },
      { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18 },
    ],
  },
  {
    id: "arbitrum",
    chainId: 42161,
    name: "Arbitrum",
    symbol: "ETH",
    rpcs: ["https://arbitrum-one.publicnode.com", "https://arb1.arbitrum.io/rpc"],
    explorer: "https://arbiscan.io",
    tokens: [
      { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", symbol: "USDC", decimals: 6 },
      { address: "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8", symbol: "USDC.e", decimals: 6 },
      { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", symbol: "USDT", decimals: 6 },
      { address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c2E32", symbol: "DAI", decimals: 18 },
      { address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab", symbol: "WETH", decimals: 18 },
    ],
  },
  {
    id: "optimism",
    chainId: 10,
    name: "Optimism",
    symbol: "ETH",
    rpcs: ["https://optimism.publicnode.com", "https://mainnet.optimism.io"],
    explorer: "https://optimistic.etherscan.io",
    tokens: [
      { address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", symbol: "USDC", decimals: 6 },
      { address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", symbol: "USDT", decimals: 6 },
      { address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c2E32", symbol: "DAI", decimals: 18 },
      { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18 },
    ],
  },
  {
    id: "polygon",
    chainId: 137,
    name: "Polygon",
    symbol: "MATIC",
    rpcs: ["https://polygon-bor.publicnode.com", "https://polygon-rpc.com"],
    explorer: "https://polygonscan.com",
    tokens: [
      { address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", symbol: "USDC", decimals: 6 },
      { address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", symbol: "USDT", decimals: 6 },
      { address: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A", symbol: "DAI", decimals: 18 },
      { address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", symbol: "WMATIC", decimals: 18 },
    ],
  },
];

/** Spender yang umum dimintai approval — approval tak terbatas ke alamat ini
 *  adalah vektor drain klasik. Hanya alamat yang sudah dikenal luas. */
export interface SpenderInfo {
  address: string;
  name: string;
  kind: "safe" | "risky";
}

/** Spender yang dicek allowance-nya. `kind` membedakan protokol terkenal
 *  (safe) dari lapisan approval bersama (risky) — Permit2 adalah gerbang
 *  masuk sub-allowance banyak aplikasi, jadi approval tak terbatas ke sana
 *  dinilai lebih berat. Hanya alamat yang sudah dikenal luas. */
export interface SpenderInfo {
  address: string;
  name: string;
  kind: "safe" | "risky";
}

export const RISKY_SPENDERS: SpenderInfo[] = [
  { address: "0x000000000022D473030F116dDEE9F6B43aC78BA3", name: "Permit2 (Uniswap)", kind: "risky" },
  { address: "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD", name: "Uniswap Universal Router", kind: "safe" },
  { address: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45", name: "Uniswap SwapRouter02", kind: "safe" },
  { address: "0xE592427A0AEce92De3Edee1F18E0157C05861564", name: "Uniswap V3 SwapRouter", kind: "safe" },
  { address: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D", name: "Uniswap V2 Router", kind: "safe" },
  { address: "0x10ED43C718714eb63d5aA57B78B54704E256024", name: "PancakeSwap V2 Router", kind: "safe" },
  { address: "0x13f4EA83D0bd40E75C8222255bcEa858826FC118", name: "PancakeSwap V3 SwapRouter", kind: "safe" },
  { address: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F", name: "SushiSwap Router", kind: "safe" },
  { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", name: "1inch Router v6", kind: "safe" },
  { address: "0x00000000000000ADc04C56Bf30aC9d3c0aAF14dC", name: "OpenSea Seaport 1.5", kind: "safe" },
  { address: "0x1E0049783F008A998573759EAaB2a4D4B0d86DA6", name: "OpenSea Seaport Conduit", kind: "safe" },
];

/** Alamat kontrak Permit2 (Uniswap) — sama di semua chain EVM. */
export const PERMIT2_ADDRESS =
  "0x000000000022D473030F116dDEE9F6B43aC78BA3";

/** Spender yang bisa menerima sub-allowance lewat Permit2. */
export const PERMIT2_SPENDERS: SpenderInfo[] = [
  { address: "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD", name: "Uniswap Universal Router", kind: "safe" },
  { address: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45", name: "Uniswap SwapRouter02", kind: "safe" },
  { address: "0x1E0049783F008A998573759EAaB2a4D4B0d86DA6", name: "OpenSea Seaport Conduit", kind: "safe" },
];

/**
 * Denylist alamat yang dilaporkan publik sebagai penipu / drainer.
 * Kurasi kecil dan konservatif: hanya alamat lengkap yang kemunculannya
 * terverifikasi dari laporan publik (bukan dari daftar yang tidak jelas
 * sumbernya). Tambah entri baru hanya dengan sumber laporan yang bisa
 * dicek — JANGAN menebak alamat.
 */
export interface DrainerInfo {
  address: string;
  name: string;
  source: string;
}

export const DRAINER_ADDRESSES: DrainerInfo[] = [
  {
    address: "0x880C95246D7525b84902E6c040818a7C72d3Aa77",
    name: "HyperSwap phishing (Fake_Phishing3746335)",
    source:
      "BeInCrypto 6 Jul 2026 — penipu airdrop HyperSwap palsu, $12.300 terkuras dalam 84 detik; explorer memberi tag Phish/Hack (HashDit).",
  },
];

/**
 * Koleksi NFT besar (Ethereum) + operator marketplace yang dicek
 * `setApprovalForAll`-nya. Alamat koleksi diverifikasi on-chain lewat
 * `name()` (BAYC/MutantApeYachtClub/Azuki/Doodles) dan operator
 * diverifikasi punya code (Seaport/Blur) pada 1 Des 2026.
 */
export interface NftCollectionInfo {
  address: string;
  name: string;
}

export const NFT_COLLECTIONS: NftCollectionInfo[] = [
  { address: "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D", name: "BAYC" },
  { address: "0x60e4d786628fea6478f785a6d7e704777c86a7c6", name: "MAYC" },
  { address: "0xED5AF388653567Af2F388E6224dC7C4b3241C544", name: "Azuki" },
  { address: "0x8a90CAb2b38dba80c64b7734e58Ee1dB38B8992e", name: "Doodles" },
];

export const NFT_OPERATORS: SpenderInfo[] = [
  { address: "0x00000000000000ADc04C56Bf30aC9d3c0aAF14dC", name: "OpenSea Seaport 1.5", kind: "safe" },
  { address: "0x000000000000Ad05Ccc4F10045630fb830B95127", name: "Blur Marketplace", kind: "safe" },
];

/** Delegasi EIP-7702 yang dikenal publik sebagai RESMI. Target lain = tidak dikenal. */
export const KNOWN_DELEGATES: Record<string, string> = {
  "0x000000009b1d0af20d8c6d0a44e162d11f9b8f00":
    "Uniswap Calibur v1.0.0 — RESMI, diaudit OpenZeppelin + Cantina",
  "0x000000005c84f8fd50b21cac312528a64437030e":
    "Uniswap Calibur v1.1.0 — RESMI, diaudit OpenZeppelin + Cantina",
  "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d":
    "Ambire Wallet (EIP-7702 delegate) — implementasi dompet publik, terverifikasi Sourcify",
};

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
