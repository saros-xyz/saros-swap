// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/token_program_instruction.service.ts.
// Modified: kept only the instructions and decoders this project uses.

import * as borsh from '@project-serum/borsh';
import {
  AccountMeta,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  TransactionInstruction
} from '@solana/web3.js';
import BN from 'bn.js';
import { BorshService } from './borsh.service';

export const ASSOCIATED_TOKEN_ACCOUNT_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');

export const INITIALIZE_MINT_SPAN = 82;

interface InitializeMintRequest {
  instruction: number
  decimals: number
  mintAuthority: PublicKey
  freezeAuthority?: PublicKey
}

const INITIALIZE_MINT_LAYOUT: borsh.Layout<InitializeMintRequest> = borsh.struct([
  borsh.u8('instruction'),
  borsh.u8('decimals'),
  borsh.publicKey('mintAuthority'),
  borsh.option(borsh.publicKey(), 'freezeAuthority'),
]);

interface AmountRequest {
  instruction: number
  amount: BN
}

const AMOUNT_LAYOUT: borsh.Layout<AmountRequest> = borsh.struct([
  borsh.u8('instruction'),
  borsh.u64('amount'),
]);

interface TokenAccountData {
  mint: PublicKey
  owner: PublicKey
  amount: BN
  delegateOption: number
  delegate: PublicKey
  state: number
  isNativeOption: number
  isNative: BN
  delegatedAmount: BN
  closeAuthorityOption: number
  closeAuthority: PublicKey
}

export interface TokenAccountInfo {
  address: PublicKey
  mint: PublicKey
  owner: PublicKey
  amount: BN
  delegate: null | PublicKey
  delegatedAmount: BN
  isInitialized: boolean
  isFrozen: boolean
  isNative: boolean
  rentExemptReserve: null | BN
  closeAuthority: null | PublicKey
}

const TOKEN_ACCOUNT_LAYOUT: borsh.Layout<TokenAccountData> = borsh.struct([
  borsh.publicKey('mint'),
  borsh.publicKey('owner'),
  borsh.u64('amount'),
  borsh.u32('delegateOption'),
  borsh.publicKey('delegate'),
  borsh.u8('state'),
  borsh.u32('isNativeOption'),
  borsh.u64('isNative'),
  borsh.u64('delegatedAmount'),
  borsh.u32('closeAuthorityOption'),
  borsh.publicKey('closeAuthority'),
]);

interface TokenMintData {
  mintAuthorityOption: number
  mintAuthority: PublicKey
  supply: BN
  decimals: number
  isInitialized: number
  freezeAuthorityOption: number
  freezeAuthority: PublicKey
}

export interface TokenMintInfo {
  address: PublicKey
  supply: BN
  decimals: number
  isInitialized: boolean
  mintAuthority: null | PublicKey
  freezeAuthority: null | PublicKey
}

const TOKEN_MINT_LAYOUT: borsh.Layout<TokenMintData> = borsh.struct([
  borsh.u32('mintAuthorityOption'),
  borsh.publicKey('mintAuthority'),
  borsh.u64('supply'),
  borsh.u8('decimals'),
  borsh.u8('isInitialized'),
  borsh.u32('freezeAuthorityOption'),
  borsh.publicKey('freezeAuthority'),
]);

export class TokenProgramInstructionService {
  static createAssociatedTokenAccount(
    payerAddress: PublicKey,
    ownerAddress: PublicKey,
    tokenMintAddress: PublicKey,
  ): TransactionInstruction {
    const tokenAccountAddress = this.findAssociatedTokenAddress(
      ownerAddress,
      tokenMintAddress,
    );
    const keys: AccountMeta[] = [
      <AccountMeta>{ pubkey: payerAddress, isSigner: true, isWritable: true },
      <AccountMeta>{ pubkey: tokenAccountAddress, isSigner: false, isWritable: true },
      <AccountMeta>{ pubkey: ownerAddress, isSigner: false, isWritable: false },
      <AccountMeta>{ pubkey: tokenMintAddress, isSigner: false, isWritable: false },
      <AccountMeta>{ pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      <AccountMeta>{ pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      <AccountMeta>{ pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ];

    return new TransactionInstruction({
      keys,
      data: Buffer.alloc(0),
      programId: ASSOCIATED_TOKEN_ACCOUNT_PROGRAM_ID,
    });
  }

  static initializeMint(
    tokenMintAddress: PublicKey,
    decimals: number,
    mintAuthorityAddress: PublicKey,
    freezeAuthorityAddress: PublicKey | null,
  ): TransactionInstruction {
    const request = <InitializeMintRequest>{
      instruction: 0,
      decimals,
      mintAuthority: mintAuthorityAddress,
      freezeAuthority: freezeAuthorityAddress,
    };
    const keys: AccountMeta[] = [
      <AccountMeta>{ pubkey: tokenMintAddress, isSigner: false, isWritable: true },
      <AccountMeta>{ pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ];
    const data = BorshService.serialize(INITIALIZE_MINT_LAYOUT, request, 67);

    return new TransactionInstruction({
      keys,
      data,
      programId: TOKEN_PROGRAM_ID,
    });
  }

  static mint(
    authorityAddress: PublicKey,
    tokenMintAddress: PublicKey,
    targetTokenAddress: PublicKey,
    amount: BN,
  ): TransactionInstruction {
    const request = <AmountRequest>{
      instruction: 7,
      amount,
    };
    const keys: AccountMeta[] = [
      <AccountMeta>{ pubkey: tokenMintAddress, isSigner: false, isWritable: true },
      <AccountMeta>{ pubkey: targetTokenAddress, isSigner: false, isWritable: true },
      <AccountMeta>{ pubkey: authorityAddress, isSigner: true, isWritable: false },
    ];
    const data = BorshService.serialize(AMOUNT_LAYOUT, request, 10);

    return new TransactionInstruction({
      keys,
      data,
      programId: TOKEN_PROGRAM_ID,
    });
  }

  static transfer(
    ownerAddress: PublicKey,
    sourceTokenAddress: PublicKey,
    targetTokenAddress: PublicKey,
    amount: BN,
  ): TransactionInstruction {
    const request = <AmountRequest>{
      instruction: 3,
      amount,
    };
    const keys: AccountMeta[] = [
      <AccountMeta>{ pubkey: sourceTokenAddress, isSigner: false, isWritable: true },
      <AccountMeta>{ pubkey: targetTokenAddress, isSigner: false, isWritable: true },
      <AccountMeta>{ pubkey: ownerAddress, isSigner: true, isWritable: false },
    ];
    const data = BorshService.serialize(AMOUNT_LAYOUT, request, 10);

    return new TransactionInstruction({
      keys,
      data,
      programId: TOKEN_PROGRAM_ID,
    });
  }

  static decodeTokenAccountInfo(
    data: Buffer,
  ): TokenAccountInfo {
    const decodedData = BorshService.deserialize(TOKEN_ACCOUNT_LAYOUT, data);
    return <TokenAccountInfo>{
      mint: decodedData.mint,
      owner: decodedData.owner,
      amount: decodedData.amount,
      delegate: decodedData.delegateOption === 0 ? null : decodedData.delegate,
      delegatedAmount: decodedData.delegateOption === 0 ? new BN(0) : decodedData.delegatedAmount,
      isInitialized: decodedData.state !== 0,
      isFrozen: decodedData.state === 2,
      isNative: decodedData.isNativeOption === 1,
      rentExemptReserve: decodedData.isNativeOption === 1 ? decodedData.isNative : null,
      closeAuthority: decodedData.closeAuthorityOption === 0 ? null : decodedData.closeAuthority,
    };
  }

  static decodeTokenMintInfo(
    data: Buffer,
  ): TokenMintInfo {
    const decodedData = BorshService.deserialize(TOKEN_MINT_LAYOUT, data);
    return <TokenMintInfo>{
      supply: decodedData.supply,
      decimals: decodedData.decimals,
      isInitialized: decodedData.isInitialized !== 0,
      mintAuthority: decodedData.mintAuthorityOption === 0 ? null : decodedData.mintAuthority,
      freezeAuthority: decodedData.freezeAuthorityOption === 0 ? null : decodedData.freezeAuthority,
    };
  }

  static findAssociatedTokenAddress(
    walletAddress: PublicKey,
    tokenMintAddress: PublicKey,
  ): PublicKey {
    const [address] = PublicKey.findProgramAddressSync(
      [
        walletAddress.toBuffer(),
        TOKEN_PROGRAM_ID.toBuffer(),
        tokenMintAddress.toBuffer(),
      ],
      ASSOCIATED_TOKEN_ACCOUNT_PROGRAM_ID,
    );
    return address;
  }
}
