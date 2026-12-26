/** Big-endian bytes, written front to back. Grows by doubling. */
export class Bytes {
  private buf = new Uint8Array(256);
  private view = new DataView(this.buf.buffer);
  length = 0;

  private room(n: number): number {
    const at = this.length;
    if (at + n > this.buf.length) {
      const next = new Uint8Array(Math.max(this.buf.length * 2, at + n));
      next.set(this.buf);
      this.buf = next;
      this.view = new DataView(next.buffer);
    }
    this.length = at + n;
    return at;
  }

  u8(...v: number[]): this {
    for (const x of v) {
      const at = this.room(1); // first: making room may replace the view
      this.view.setUint8(at, x);
    }
    return this;
  }

  /** Signed or unsigned 16-bit values: both are written by their low 16 bits. */
  u16(...v: number[]): this {
    let at = this.room(v.length * 2);
    for (const x of v) {
      this.view.setUint16(at, x & 0xffff);
      at += 2;
    }
    return this;
  }

  u32(...v: number[]): this {
    for (const x of v) {
      const at = this.room(4);
      this.view.setUint32(at, x >>> 0);
    }
    return this;
  }

  tag(t: string): this {
    return this.u8(...[...t.padEnd(4)].map((c) => c.charCodeAt(0)));
  }

  bytes(b: Uint8Array): this {
    const at = this.room(b.length);
    this.buf.set(b, at);
    return this;
  }

  /** Zeroes up to the next multiple of `n`. */
  pad(n = 4): this {
    while (this.length % n) this.u8(0);
    return this;
  }

  done(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}
