/**
 * Ukládá vždy jen jednu hodnotu najednou. Co přibyde během ukládání, sloučí do posledního
 * zápisu, takže rychlá klepnutí se neztratí ani nepředběhnou.
 * @template T
 * @param {(value: T) => Promise<void>} save
 * @param {{ onSettled: (result: { saved?: T; error?: unknown }) => void }} handlers
 */
export function createLatestSaver(save, { onSettled }) {
  let running = false;
  /** @type {{ value: T } | null} */
  let next = null;

  async function drain() {
    running = true;
    /** @type {{ saved?: T; error?: unknown }} */
    const result = {};
    while (next) {
      const { value } = next;
      next = null;
      try {
        await save(value);
        result.saved = value;
        delete result.error;
      } catch (error) {
        result.error = error;
      }
    }
    running = false;
    onSettled(result);
  }

  return {
    isBusy: () => running,
    /** @param {T} value */
    push(value) {
      next = { value };
      if (!running) void drain();
    },
  };
}
