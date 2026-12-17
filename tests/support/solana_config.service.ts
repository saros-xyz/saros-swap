// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/config/solana_config.service.ts.
// Modified: kept only getDefaultAccount; the CLI config is read with a small
// line parser instead of the `yaml` package.

import { Keypair } from '@solana/web3.js';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

const CONFIG_FILE_PATH = path.resolve(os.homedir(), '.config', 'solana', 'cli', 'config.yml');

export class SolanaConfigService {
  /**
   * Returns the keypair named by the Solana CLI config (`keypair_path`).
   * Falls back to a new random keypair if the config cannot be read; throws
   * if the config names a keypair file that cannot be read.
   */
  static async getDefaultAccount(): Promise<Keypair> {
    let keypairPath: string;
    try {
      keypairPath = await readKeypairPath();
    }
    catch (err) {
      console.warn(
        'Failed to read keypair from CLI config file, falling back to new random keypair',
      );
      return new Keypair();
    }
    return SolanaConfigService.readAccountFromFile(keypairPath);
  }

  static async readAccountFromFile(filePath: string): Promise<Keypair> {
    const keypairString = await fs.readFile(filePath, { encoding: 'utf8' });
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(keypairString)));
  }
}

async function readKeypairPath(): Promise<string> {
  const config = await fs.readFile(CONFIG_FILE_PATH, { encoding: 'utf8' });
  const match = config.match(/^keypair_path:[ \t]*(.*?)[ \t]*$/m);
  const keypairPath = match ? match[1].replace(/^(['"])(.*)\1$/, '$2') : '';
  if (!keypairPath) {
    throw new Error('Missing keypair path');
  }
  return keypairPath;
}
