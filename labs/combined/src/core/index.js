// CUPE Core API entry point (experimental, not stable).
// One import surface for the engine primitives. See docs/core-api.md.
export {createBudget, runBounded} from './experimental/bounded-runtime.js';
export {createTempStore, memoryBackend, opfsBackend} from './experimental/temp-store.js';
export {createCandidateVault, deliverOutput, allocateOwned} from './experimental/artifact-stream.js';
export {createWorkerPool} from './experimental/worker-pool.js';
export {createBufferPool} from './experimental/buffer-pool.js';
export {selectExecution} from './experimental/execution-policy.js';
export const CORE_API_VERSION = '0.1.0-experimental';
