// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/system_program.service.ts.

import {
  Connection,
  Keypair,
  PublicKey,
  sendAndConfirmTransaction,
  SystemProgram,
  Transaction
} from '@solana/web3.js';

export class SystemProgramService {
  static async transfer(
    connection: Connection,
    payerAccount: Keypair,
    recipientAddress: PublicKey,
    amount: number,
  ): Promise<boolean> {
    const transaction = new Transaction();
    transaction.add(SystemProgram.transfer({
      fromPubkey: payerAccount.publicKey,
      toPubkey: recipientAddress,
      lamports: amount,
    }));

    const txSign = await sendAndConfirmTransaction(connection, transaction, [
      payerAccount,
    ]);
    console.log(`Transferred ${amount} lamports from ${payerAccount.publicKey.toBase58()} to ${recipientAddress.toBase58()}`, '---', txSign, '\n');
    return true;
  }
}
