// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/config/test_account.service.ts.
// Modified: kept only the fixed keypairs these tests use; the fallback that
// generated keypairs into a shared_accounts/ folder is dropped.

import { Keypair } from '@solana/web3.js';

// Fixed so every run reuses the same accounts. Account 0 is the pool owner
// that the program expects when built with the `localhost` feature.
const TEST_ACCOUNT_SECRET_KEYS: number[][] = [
  [46,65,79,135,17,235,62,170,138,250,37,6,218,61,184,106,19,149,245,54,234,41,37,118,76,181,234,82,237,244,93,201,110,134,224,91,83,45,112,151,22,166,164,229,140,3,5,26,206,25,240,219,57,78,235,214,112,45,54,90,237,167,118,113],
  [104,50,235,9,64,139,20,154,193,211,121,6,193,239,93,24,236,68,114,116,108,19,138,180,151,2,35,84,239,114,13,171,142,216,25,84,78,168,1,193,90,234,206,34,168,124,173,173,211,60,79,50,122,238,134,15,141,232,255,102,82,192,19,131],
  [147,120,138,101,242,3,149,231,219,245,246,41,218,3,246,98,40,79,93,135,248,139,185,27,133,88,114,237,45,228,163,241,142,216,28,20,227,148,3,28,70,79,202,35,227,196,69,40,247,179,228,61,160,237,132,84,26,86,119,248,108,230,12,242],
];

export enum TokenName {
  USDC = 'USDC',
  USDT = 'USDT',
}

const TOKEN_MINT_SECRET_KEYS: Record<TokenName, number[]> = {
  [TokenName.USDC]: [60,231,165,208,225,90,117,100,22,235,253,243,161,9,223,54,139,142,78,108,18,22,88,83,16,154,198,212,38,116,83,178,7,7,47,239,146,149,227,157,134,184,142,41,0,116,30,156,5,137,155,122,200,7,156,95,250,65,130,110,210,224,109,43],
  [TokenName.USDT]: [236,151,173,254,101,155,109,246,177,10,166,118,56,248,241,61,84,92,28,161,223,117,27,144,129,53,9,117,125,57,62,44,7,7,49,61,169,163,25,74,204,125,53,179,167,62,142,96,45,254,128,12,28,221,99,113,229,80,145,215,86,94,211,20],
};

export class TestAccountService {
  static async getAccount(
    num: number,
  ): Promise<Keypair> {
    const secretKey = TEST_ACCOUNT_SECRET_KEYS[num];
    if (!secretKey) {
      throw new Error(`No test account ${num}: only accounts 0-${TEST_ACCOUNT_SECRET_KEYS.length - 1} are defined`);
    }
    return Keypair.fromSecretKey(Uint8Array.from(secretKey));
  }

  /** Keypair of the token mint with this name. */
  static getNamedTokenAccount(
    tokenName: TokenName,
  ): Keypair {
    return Keypair.fromSecretKey(Uint8Array.from(TOKEN_MINT_SECRET_KEYS[tokenName]));
  }
}
