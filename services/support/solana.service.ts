// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/core/solana.service.ts and core/src/core/solana_web3.service.ts.
// Modified: kept only the address checks and sendTransaction; the failure
// reason is now read straight from the program logs instead of through the
// library's full log parser.

import {
  ConfirmOptions,
  Connection,
  PublicKey,
  sendAndConfirmTransaction,
  Signer,
  Transaction
} from '@solana/web3.js';

export class SolanaService {
  static async isAddressAvailable(
    connection: Connection,
    address: PublicKey,
  ): Promise<boolean> {
    const accountInfo = await connection.getAccountInfo(address);
    return accountInfo === null;
  }

  static async isAddressInUse(
    connection: Connection,
    address: PublicKey,
  ): Promise<boolean> {
    const accountInfo = await connection.getAccountInfo(address);
    return accountInfo !== null;
  }
}

/**
 * Sends and confirms a transaction. On failure it logs the error and the
 * program's failure reason, then returns null instead of throwing.
 */
export async function sendTransaction(
  connection: Connection,
  transaction: Transaction,
  signers: Signer[],
  options?: ConfirmOptions,
): Promise<string> {
  try {
    return await sendAndConfirmTransaction(
      connection,
      transaction,
      signers,
      options,
    );
  }
  catch (err) {
    console.info(err.toString());
    try {
      const reason = await findFailureReason(connection, err);
      if (reason) {
        console.info(reason);
      }
    }
    catch {}
    return null;
  }
}

const PROGRAM_LOG = 'Program log: ';
const PROGRAM_ERROR = 'Program log: Error: ';
const ANCHOR_PROGRAM_ERROR = 'Program log: AnchorError ';
const PROGRAM_PANIC = 'Program log: panicked at';

async function findFailureReason(
  connection: Connection,
  error: any,
): Promise<string | null> {
  // Simulation failures carry the program logs on the error itself.
  let logs: string[] | null = Array.isArray(error.logs) ? error.logs : null;
  if (logs === null) {
    // Confirmation failures only name the transaction, so fetch its logs.
    const match = error.toString().match(/Error: Transaction (.*) failed/);
    if (match === null) {
      return null;
    }
    const transaction = await connection.getTransaction(match[1]);
    logs = transaction?.meta?.logMessages ?? null;
  }
  if (logs === null) {
    return null;
  }
  // Execution stops at the failing instruction, so the last error line is its reason.
  for (let i = logs.length - 1; i >= 0; i--) {
    const message = logs[i];
    if (message.startsWith(PROGRAM_ERROR)) {
      return `Reason: ${message.slice(PROGRAM_ERROR.length)}`;
    }
    if (message.startsWith(ANCHOR_PROGRAM_ERROR) || message.startsWith(PROGRAM_PANIC)) {
      return `Reason: ${message.slice(PROGRAM_LOG.length)}`;
    }
  }
  return null;
}
