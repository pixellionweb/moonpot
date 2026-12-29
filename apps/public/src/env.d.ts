/// <reference types="vite/client" />
interface ImportMetaEnv { readonly VITE_BSC_NETWORK?: 'mainnet' | 'testnet'; readonly VITE_MOONPOT_CORE_ADDRESS?: `0x${string}`; readonly VITE_BSC_RPC_URL?: string; readonly VITE_WALLETCONNECT_PROJECT_ID?: string; }
interface ImportMeta { readonly env: ImportMetaEnv }
