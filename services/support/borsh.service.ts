// Ported from @coin98/solana-support-library 0.6.0 (Apache-2.0), commit 5279e89,
// core/src/core/borsh.service.ts. Modified: kept only serialize/deserialize.

import * as borsh from '@project-serum/borsh';

export class BorshService {
  static deserialize<T>(
    layout: borsh.Layout<T>,
    data: Buffer,
  ): T {
    return layout.decode(data);
  }

  static serialize<T>(
    layout: borsh.Layout<T>,
    data: T,
    maxSpan: number,
  ): Buffer {
    const buffer = Buffer.alloc(maxSpan);
    const span = layout.encode(data, buffer);
    return buffer.slice(0, span);
  }
}
