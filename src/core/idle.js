/** fails a live stream that stops sending without closing */
export function idleReader(reader, ms) {
  if (!(ms > 0)) return reader;
  return {
    async read() {
      let timer;
      const stalled = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no data for ${Math.round(ms / 1000)}s`)), ms);
      });
      try {
        return await Promise.race([reader.read(), stalled]);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel: () => reader.cancel(),
  };
}
