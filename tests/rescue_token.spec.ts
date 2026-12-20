import { SystemProgramService } from '../services/libraries/system_program.service';
import { TokenProgramService } from '../services/libraries/token_program.service';
import { SolanaConfigService } from '../services/libraries/solana_config.service';
import { TestAccountService } from '../services/libraries/test_account.service';
import {
  Connection,
  Keypair,
  PublicKey,
  sendAndConfirmTransaction,
  Transaction,
} from '@solana/web3.js';
import BN from 'bn.js';
import { expect } from 'chai';
import { SarosSwapInstructionService } from '../services/saros_swap.instruction';
import { SarosSwapService } from '../services/saros_swap.service';

// SwapError codes, see program/src/error.rs
const UNAUTHORIZED = 0x1d;
const CANNOT_RESCUE_RESERVE = 0x1e;

describe('rescue_token_tests', function() {

  const PROGRAM_ID = new PublicKey('StaGHXrozaggJ7a9Y8U5ak5NxxZgYVdrBG9kQwbHAes');
  const STRAY_AMOUNT = new BN('7777');

  const connection = new Connection('http://localhost:8899', 'confirmed');
  let poolAccount: Keypair;
  let defaultAccount: Keypair;
  let rescueAccount: Keypair;
  let testAccount1: Keypair;
  let testAccount2: Keypair;
  let strayMintAccount: Keypair;
  let strayTokenAddress: PublicKey;
  let testAccount1StrayAddress: PublicKey;
  let testAccount1TokenAAddress: PublicKey;
  let poolTokenAAddress: PublicKey;
  let poolTokenBAddress: PublicKey;
  let reserveABefore: string;
  let reserveBBefore: string;

  async function balanceOf(address: PublicKey): Promise<string> {
    const info = await TokenProgramService.getTokenAccountInfo(connection, address);
    return info.amount.toString();
  }

  // SarosSwapService.rescueToken logs failures instead of throwing, so send
  // the instruction directly to see the program's error.
  async function expectRescueRejected(
    rescueAuthority: Keypair,
    sourceTokenAddress: PublicKey,
    destinationTokenAddress: PublicKey,
    errorCode: number,
  ) {
    const transaction = new Transaction().add(
      SarosSwapInstructionService.rescueToken(
        poolAccount.publicKey,
        rescueAuthority.publicKey,
        sourceTokenAddress,
        destinationTokenAddress,
        new BN(1),
        PROGRAM_ID,
      ),
    );
    let error: Error = null;
    try {
      await sendAndConfirmTransaction(connection, transaction, [defaultAccount, rescueAuthority]);
    }
    catch (err) {
      error = err;
    }
    expect(error, 'rescue should be rejected').to.not.equal(null);
    expect(error.toString()).to.contain(`custom program error: 0x${errorCode.toString(16)}`);
  }

  before(async function() {
    poolAccount = Keypair.generate();
    defaultAccount = await SolanaConfigService.getDefaultAccount();
    // Test account 0 is RESCUE_KEY (and OWNER_KEY) in non-mainnet builds.
    rescueAccount = await TestAccountService.getAccount(0);
    testAccount1 = await TestAccountService.getAccount(1);
    testAccount2 = await TestAccountService.getAccount(2);
    const tokenAMintAccount = Keypair.generate();
    const tokenBMintAccount = Keypair.generate();
    strayMintAccount = Keypair.generate();

    await SystemProgramService.transfer(
      connection,
      defaultAccount,
      testAccount1.publicKey,
      1000000,
    );

    for (const mintAccount of [tokenAMintAccount, tokenBMintAccount, strayMintAccount]) {
      await TokenProgramService.createTokenMint(
        connection,
        defaultAccount,
        mintAccount,
        6,
        defaultAccount.publicKey,
        null,
      );
    }

    testAccount1TokenAAddress = await TokenProgramService.createAssociatedTokenAccount(
      connection,
      defaultAccount,
      testAccount1.publicKey,
      tokenAMintAccount.publicKey,
    );
    await TokenProgramService.mint(
      connection,
      defaultAccount,
      defaultAccount,
      tokenAMintAccount.publicKey,
      testAccount1TokenAAddress,
      new BN('1000000000'),
    );
    const testAccount1TokenBAddress = await TokenProgramService.createAssociatedTokenAccount(
      connection,
      defaultAccount,
      testAccount1.publicKey,
      tokenBMintAccount.publicKey,
    );
    await TokenProgramService.mint(
      connection,
      defaultAccount,
      defaultAccount,
      tokenBMintAccount.publicKey,
      testAccount1TokenBAddress,
      new BN('1000000000'),
    );

    await SarosSwapService.createPool(
      connection,
      defaultAccount,
      poolAccount,
      rescueAccount.publicKey,
      tokenAMintAccount.publicKey,
      tokenBMintAccount.publicKey,
      testAccount1,
      testAccount1.publicKey,
      testAccount1TokenAAddress,
      testAccount1TokenBAddress,
      new BN('1000000000'),
      new BN('1000000000'),
      0,
      new BN(0),
      PROGRAM_ID,
    );
    const poolInfo = await SarosSwapService.getPoolInfo(
      connection,
      poolAccount.publicKey,
      false,
    );
    poolTokenAAddress = poolInfo.token0Account;
    poolTokenBAddress = poolInfo.token1Account;
    reserveABefore = await balanceOf(poolTokenAAddress);
    reserveBBefore = await balanceOf(poolTokenBAddress);

    // Someone sends a token unrelated to the pool to the pool authority.
    const [poolAuthorityAddress] = SarosSwapService.findPoolAuthorityAddress(
      poolAccount.publicKey,
      PROGRAM_ID,
    );
    strayTokenAddress = await TokenProgramService.createAssociatedTokenAccount(
      connection,
      defaultAccount,
      poolAuthorityAddress,
      strayMintAccount.publicKey,
    );
    await TokenProgramService.mint(
      connection,
      defaultAccount,
      defaultAccount,
      strayMintAccount.publicKey,
      strayTokenAddress,
      STRAY_AMOUNT,
    );
    testAccount1StrayAddress = await TokenProgramService.createAssociatedTokenAccount(
      connection,
      defaultAccount,
      testAccount1.publicKey,
      strayMintAccount.publicKey,
    );
  });

  it('rejects a signer that is not the rescue key', async function() {
    await expectRescueRejected(
      testAccount1,
      strayTokenAddress,
      testAccount1StrayAddress,
      UNAUTHORIZED,
    );
    expect(await balanceOf(strayTokenAddress)).to.equal(STRAY_AMOUNT.toString());
  });

  it('never rescues from the pool reserves', async function() {
    await expectRescueRejected(
      rescueAccount,
      poolTokenAAddress,
      testAccount1TokenAAddress,
      CANNOT_RESCUE_RESERVE,
    );
  });

  it('rescues stray tokens to the recipient', async function() {
    await SarosSwapService.rescueToken(
      connection,
      defaultAccount,
      poolAccount.publicKey,
      rescueAccount,
      strayTokenAddress,
      testAccount2.publicKey,
      null,
      PROGRAM_ID,
    );

    const testAccount2StrayAddress = TokenProgramService.findAssociatedTokenAddress(
      testAccount2.publicKey,
      strayMintAccount.publicKey,
    );
    expect(await balanceOf(strayTokenAddress)).to.equal('0');
    expect(await balanceOf(testAccount2StrayAddress)).to.equal(STRAY_AMOUNT.toString());
  });

  it('leaves the pool reserves untouched', async function() {
    expect(await balanceOf(poolTokenAAddress)).to.equal(reserveABefore);
    expect(await balanceOf(poolTokenBAddress)).to.equal(reserveBBefore);
  });
});
