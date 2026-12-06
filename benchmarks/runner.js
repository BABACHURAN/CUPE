export async function compare({ baseline, candidate, runs = 5, signal = new AbortController().signal }) {
  if (!Number.isSafeInteger(runs) || runs < 1) throw new RangeError("Invalid run count");
  const samples = { baseline: [], candidate: [] };
  const tasks = { baseline, candidate };
  for (let i = 0; i < runs; i++) {
    for (const key of i % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"]) {
      signal.throwIfAborted();
      const start = performance.now();
      await tasks[key]();
      signal.throwIfAborted();
      samples[key].push(performance.now() - start);
    }
  }
  const median = values => {
    const sorted = [...values].sort((a,b) => a-b), i = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
  };
  return { samplesMs: samples, medianMs: { baseline: median(samples.baseline), candidate: median(samples.candidate) } };
}
