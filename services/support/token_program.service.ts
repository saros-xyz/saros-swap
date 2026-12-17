// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/token_program.service.ts.
// Modified: kept only the operations this project uses.

import {
  Connection,
  Keypair,
  PublicKey,
  sendAndConfirmTransaction,
  SystemProgram,
  Transaction,
  TransactionInstruction
} from '@solana/web3.js';
import BN from 'bn.js';
import { SolanaService } from './solana.service';
import {
  INITIALIZE_MINT_SPAN,
  TokenAccountInfo,
  TokenMintInfo,
  TokenProgramInstructionService,
  TOKEN_PROGRAM_ID
} from './token_program_instruction.service';

export class TokenProgramService {
  /**
   * Returns 0 if the address has no account, 1 if it is a system (wallet)
   * account, 2 if it is a token account, and 255 otherwise.
   */
  static async checkAddressType(
    connection: Connection,
    address: PublicKey,
  ): Promise<number> {
    const accountInfo = await connection.getAccountInfo(address);
    if (!accountInfo) {
      return 0;
    }
    if (accountInfo.owner.toBase58() === SystemProgram.programId.toBase58()) {
      return 1;
    }
    if (accountInfo.owner.toBase58() === TOKEN_PROGRAM_ID.toBase58()) {
      return 2;
    }
    return 255;
  }

  /** Creates the mint unless the address is already in use. */
  static async createTokenMint(
    connection: Connection,
    payerAccount: Keypair,
    tokenMintAccount: Keypair,
    decimals: number,
    mintAuthorityAddress: PublicKey,
    freezeAuthorityAddress: PublicKey | null,
  ): Promise<Keypair> {
    if (await SolanaService.isAddressInUse(connection, tokenMintAccount.publicKey)) {
      console.info(`SKIPPED: Token Mint ${tokenMintAccount.publicKey.toBase58()} is already existed`, '\n');
      return tokenMintAccount;
    }

    const transaction = new Transaction();

    const lamportsToInitializeMint = await connection.getMinimumBalanceForRentExemption(INITIALIZE_MINT_SPAN);
    const createAccountInstruction = SystemProgram.createAccount({
      fromPubkey: payerAccount.publicKey,
      newAccountPubkey: tokenMintAccount.publicKey,
      lamports: lamportsToInitializeMint,
      space: INITIALIZE_MINT_SPAN,
      programId: TOKEN_PROGRAM_ID,
    });
    transaction.add(createAccountInstruction);

    const initializeTokenMintInstruction = TokenProgramInstructionService.initializeMint(
      tokenMintAccount.publicKey,
      decimals,
      mintAuthorityAddress,
      freezeAuthorityAddress,
    );
    transaction.add(initializeTokenMintInstruction);

    const txSign = await sendAndConfirmTransaction(connection, transaction, [
      payerAccount,
      tokenMintAccount,
    ]);
    console.info(`Created Token Mint ${tokenMintAccount.publicKey.toBase58()}`, '---', txSign, '\n');
    return tokenMintAccount;
  }

  /** Creates the associated token account unless it already exists. */
  static async createAssociatedTokenAccount(
    connection: Connection,
    payerAccount: Keypair,
    ownerAddress: PublicKey,
    tokenMintAddress: PublicKey,
  ): Promise<PublicKey> {
    const tokenAccountAddress = this.findAssociatedTokenAddress(
      ownerAddress,
      tokenMintAddress,
    );
    if (await SolanaService.isAddressInUse(connection, tokenAccountAddress)) {
      console.log(`SKIPPED: Associated Token Account ${tokenAccountAddress.toBase58()} of Account ${ownerAddress.toBase58()} is already existed`, '\n');
      return tokenAccountAddress;
    }

    const transaction = new Transaction();

    const createATAInstruction = TokenProgramInstructionService.createAssociatedTokenAccount(
      payerAccount.publicKey,
      ownerAddress,
      tokenMintAddress,
    );
    transaction.add(createATAInstruction);

    const txSign = await sendAndConfirmTransaction(connection, transaction, [
      payerAccount,
    ]);
    console.log(`Created Associated Token Account ${tokenAccountAddress.toBase58()} for Account ${ownerAddress.toBase58()}`, '---', txSign, '\n');
    return tokenAccountAddress;
  }

  static findAssociatedTokenAddress(
    walletAddress: PublicKey,
    tokenMintAddress: PublicKey,
  ): PublicKey {
    return TokenProgramInstructionService.findAssociatedTokenAddress(
      walletAddress,
      tokenMintAddress,
    );
  }

  /**
   * Resolves where tokens for a recipient should go: a wallet (or empty
   * address) maps to its associated token account, plus the instruction to
   * create it when missing; any other address is used as is.
   */
  static async findRecipientTokenAddress(
    connection: Connection,
    payerAddress: PublicKey,
    recipientAddress: PublicKey,
    tokenMintAddress: PublicKey,
  ): Promise<[PublicKey, TransactionInstruction]> {
    let recipientTokenAddress = recipientAddress;
    let createATAInstruction: TransactionInstruction = null;
    const recipientType = await this.checkAddressType(connection, recipientAddress);
    if (recipientType === 0 || recipientType === 1) {
      const associatedTokenAccountAddress = this.findAssociatedTokenAddress(
        recipientAddress,
        tokenMintAddress,
      );
      if (!await SolanaService.isAddressInUse(connection, associatedTokenAccountAddress)) {
        createATAInstruction = TokenProgramInstructionService.createAssociatedTokenAccount(
          payerAddress,
          recipientAddress,
          tokenMintAddress,
        );
      }
      recipientTokenAddress = associatedTokenAccountAddress;
    }
    return [recipientTokenAddress, createATAInstruction];
  }

  static async getTokenAccountInfo(
    connection: Connection,
    address: PublicKey,
  ): Promise<TokenAccountInfo> {
    const accountInfo = await connection.getAccountInfo(address);
    const data = TokenProgramInstructionService.decodeTokenAccountInfo(accountInfo.data);
    data.address = address;
    return data;
  }

  static async getTokenMintInfo(
    connection: Connection,
    address: PublicKey,
  ): Promise<TokenMintInfo> {
    const accountInfo = await connection.getAccountInfo(address);
    const data = TokenProgramInstructionService.decodeTokenMintInfo(accountInfo.data);
    data.address = address;
    return data;
  }

  /**
   * Mints to a token account, or to a wallet's associated token account,
   * creating that account first if needed. The payer must be the mint authority.
   */
  static async mint(
    connection: Connection,
    payerAccount: Keypair,
    tokenMintAddress: PublicKey,
    recipientAddress: PublicKey,
    amount: BN,
  ): Promise<boolean> {
    const transaction = new Transaction();

    const [recipientTokenAddress, createATAInstruction] = await this.findRecipientTokenAddress(
      connection,
      payerAccount.publicKey,
      recipientAddress,
      tokenMintAddress,
    );
    if (createATAInstruction) {
      transaction.add(createATAInstruction);
    }

    const mintInstruction = TokenProgramInstructionService.mint(
      payerAccount.publicKey,
      tokenMintAddress,
      recipientTokenAddress,
      amount,
    );
    transaction.add(mintInstruction);

    const txSign = await sendAndConfirmTransaction(connection, transaction, [
      payerAccount,
    ]);
    console.log(`Minted ${amount} token units to ${recipientTokenAddress.toBase58()}`, '---', txSign, '\n');
    return true;
  }
}
