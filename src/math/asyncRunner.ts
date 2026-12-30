import { buildExactInstanceKey } from './similarity';
import {
  BatchAuditReport,
  BatchConfig,
  MultiSeedBatchRow,
  MultiSeedStabilityReport,
} from './types';
import {
  buildDeterministicReportFingerprint,
  createControlledBatchStepper,
} from './validator';

export class BatchCancelledError extends Error {
  constructor(message = 'Execução cancelada pelo usuário.') {
    super(message);
    this.name = 'BatchCancelledError';
  }
}

export interface BatchProgressEvent {
  phase: 'batch' | 'multi_seed' | 'multi_seed_determinism';
  completed: number;
  total: number;
  attempts: number;
  maxAttempts: number;
  approvedCount: number;
  rejectedCount: number;
  detail: string;
  seedIndex?: number;
  totalSeeds?: number;
  currentSeed?: number;
}

export interface AsyncRunOptions {
  onProgress?: (event: BatchProgressEvent) => void;
  signal?: AbortSignal;
  chunkSize?: number;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function roundPct(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((num / den) * 1000) / 10;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new BatchCancelledError();
  }
}

/**
 * Non-blocking asynchronous batch runner built directly on createControlledBatchStepper.
 * Yields cooperatively to the event loop between small chunks so UI stays responsive,
 * exposes real progress, supports safe AbortSignal cancellation, and guarantees bit-for-bit
 * deterministic parity with runControlledBatch().
 */
export async function runControlledBatchAsync(
  partialConfig: Partial<BatchConfig> = {},
  options: AsyncRunOptions = {}
): Promise<BatchAuditReport> {
  const { onProgress, signal, chunkSize = 2 } = options;
  const safeChunkSize = Math.max(1, Math.floor(chunkSize));

  throwIfAborted(signal);

  const stepper = createControlledBatchStepper(partialConfig);
  const targetDisplay = Math.max(1, partialConfig.targetCount ?? 10);

  onProgress?.({
    phase: 'batch',
    completed: 0,
    total: targetDisplay,
    attempts: 0,
    maxAttempts: stepper.totalStepsUpperBound,
    approvedCount: 0,
    rejectedCount: 0,
    detail: `Iniciando lote (seed ${partialConfig.seed ?? 202601})...`,
    currentSeed: partialConfig.seed ?? 202601,
  });

  while (!stepper.isDone()) {
    throwIfAborted(signal);

    let lastSnap = stepper.step();
    for (let i = 1; i < safeChunkSize && !stepper.isDone(); i++) {
      throwIfAborted(signal);
      lastSnap = stepper.step();
    }

    onProgress?.({
      phase: 'batch',
      completed: lastSnap.approvedCount,
      total: Math.max(1, lastSnap.targetCount),
      attempts: lastSnap.attempts,
      maxAttempts: lastSnap.maxAttempts,
      approvedCount: lastSnap.approvedCount,
      rejectedCount: lastSnap.rejectedCount,
      detail: `Tentativa ${lastSnap.attempts}/${lastSnap.maxAttempts} · ${lastSnap.approvedCount}/${lastSnap.targetCount} aprovadas (${lastSnap.rejectedCount} reprovadas)`,
      currentSeed: partialConfig.seed ?? 202601,
    });

    if (!stepper.isDone()) {
      await yieldToEventLoop();
    }
  }

  throwIfAborted(signal);
  return stepper.finalize();
}

/**
 * Asynchronous 50-question Arithmetic stress batch with real progress and cancellation.
 */
export async function runStress50BatchAsync(
  seed = 202650,
  options: AsyncRunOptions = {}
): Promise<BatchAuditReport> {
  return runControlledBatchAsync(
    {
      targetCount: 50,
      seed,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxAttempts: 400,
      maxStructuralPerTemplate: 3,
      injectFaultsCount: 0,
      allowDifficultyFlexibility: true,
    },
    { chunkSize: 3, ...options }
  );
}

/**
 * Asynchronous multi-seed stability suite (e.g. 10 seeds × 10 questions + determinism replay).
 * Never blocks the main thread and aborts cleanly between attempts/seeds.
 */
export async function runMultiSeedStabilityAsync(
  seeds: number[] = [202601, 202602, 202603, 202604, 202605, 202606, 202607, 202608, 202609, 202610],
  options: AsyncRunOptions = {}
): Promise<MultiSeedStabilityReport> {
  const { onProgress, signal } = options;
  const start = nowMs();

  throwIfAborted(signal);

  const rows: MultiSeedBatchRow[] = [];
  const seenExactKeysGlobal = new Map<string, number>();
  const distinctConcepts = new Set<string>();
  const distinctTraps = new Set<string>();

  let totalQuestionsApproved = 0;
  let totalQuestionsRequested = 0;
  let totalUnfilledSlots = 0;
  let totalAttempts = 0;
  let totalRejected = 0;
  let totalRejectedSlots = 0;
  let totalReplaced = 0;
  let crossSeedExactDuplicates = 0;
  let firstBatchFingerprint = '';

  const totalSteps = seeds.length + (seeds.length > 0 ? 1 : 0);

  for (let idx = 0; idx < seeds.length; idx++) {
    throwIfAborted(signal);
    const s = seeds[idx];

    const batch = await runControlledBatchAsync(
      {
        targetCount: 10,
        seed: s,
        requestedMathDifficulty: 3,
        requestedTrapDifficulty: 4,
        maxStructuralPerTemplate: 1,
        injectFaultsCount: 0,
      },
      {
        signal,
        chunkSize: 3,
        onProgress: (ev) => {
          onProgress?.({
            phase: 'multi_seed',
            completed: idx,
            total: totalSteps,
            attempts: totalAttempts + ev.attempts,
            maxAttempts: ev.maxAttempts,
            approvedCount: totalQuestionsApproved + ev.approvedCount,
            rejectedCount: totalRejected + ev.rejectedCount,
            seedIndex: idx + 1,
            totalSeeds: seeds.length,
            currentSeed: s,
            detail: `Seed ${idx + 1}/${seeds.length} (${s}): ${ev.approvedCount}/10 aprovadas · tentativa ${ev.attempts}`,
          });
        },
      }
    );

    if (idx === 0) {
      firstBatchFingerprint = buildDeterministicReportFingerprint(batch);
    }

    totalQuestionsApproved += batch.summary.approvedCount;
    totalQuestionsRequested += batch.summary.requestedCount;
    totalUnfilledSlots += batch.summary.unfilledSlotsCount;
    totalAttempts += batch.summary.totalAttempts;
    totalRejected += batch.summary.rejectedCount;
    totalRejectedSlots += batch.summary.rejectedSlotsCount;
    totalReplaced += batch.summary.replacedCount;

    for (const item of batch.items) {
      distinctConcepts.add(item.question.conceptId);
      distinctTraps.add(item.question.trapId);
      const exactKey = buildExactInstanceKey(item.question);
      if (seenExactKeysGlobal.has(exactKey)) {
        crossSeedExactDuplicates++;
      } else {
        seenExactKeysGlobal.set(exactKey, s);
      }
    }

    const activeRejCats = Object.entries(batch.failureCountsByCategory)
      .filter(([, count]) => count > 0)
      .map(([cat, count]) => `${cat}: ${count}`);

    rows.push({
      seed: s,
      requestedCount: batch.summary.requestedCount,
      approvedCount: batch.summary.approvedCount,
      unfilledSlotsCount: batch.summary.unfilledSlotsCount,
      rejectedCount: batch.summary.rejectedCount,
      rejectedSlotsCount: batch.summary.rejectedSlotsCount,
      replacedCount: batch.summary.replacedCount,
      attempts: batch.summary.totalAttempts,
      attemptApprovalRatePct: batch.summary.attemptApprovalRatePct,
      batchFillRatePct: batch.summary.batchFillRatePct,
      approvalRatePct: batch.summary.attemptApprovalRatePct,
      subtopicsCovered: batch.subtopicDistribution.length,
      batchApproved: batch.summary.batchApproved,
      rejectionSummary: activeRejCats.length > 0 ? activeRejCats.join(', ') : 'Nenhuma rejeição',
    });

    await yieldToEventLoop();
  }

  let replayFingerprint = '';
  if (seeds.length > 0) {
    throwIfAborted(signal);
    onProgress?.({
      phase: 'multi_seed_determinism',
      completed: seeds.length,
      total: totalSteps,
      attempts: totalAttempts,
      maxAttempts: totalAttempts,
      approvedCount: totalQuestionsApproved,
      rejectedCount: totalRejected,
      seedIndex: seeds.length,
      totalSeeds: seeds.length,
      currentSeed: seeds[0],
      detail: `Verificando reprodutibilidade determinística na seed ${seeds[0]}...`,
    });

    const replay = await runControlledBatchAsync(
      {
        targetCount: 10,
        seed: seeds[0],
        requestedMathDifficulty: 3,
        requestedTrapDifficulty: 4,
        maxStructuralPerTemplate: 1,
        injectFaultsCount: 0,
      },
      { signal, chunkSize: 3 }
    );
    replayFingerprint = buildDeterministicReportFingerprint(replay);
  }

  onProgress?.({
    phase: 'multi_seed_determinism',
    completed: totalSteps,
    total: totalSteps,
    attempts: totalAttempts,
    maxAttempts: totalAttempts,
    approvedCount: totalQuestionsApproved,
    rejectedCount: totalRejected,
    seedIndex: seeds.length,
    totalSeeds: seeds.length,
    detail: `Concluído: ${totalQuestionsApproved}/${totalQuestionsRequested} aprovadas em ${seeds.length} seeds.`,
  });

  return {
    seedsTested: seeds,
    batchSize: 10,
    totalQuestionsApproved,
    totalQuestionsRequested,
    totalUnfilledSlots,
    totalAttempts,
    totalRejected,
    totalRejectedSlots,
    totalReplaced,
    aggregateAttemptApprovalRatePct: roundPct(totalQuestionsApproved, totalAttempts),
    aggregateBatchFillRatePct: roundPct(totalQuestionsApproved, totalQuestionsRequested),
    crossSeedExactDuplicates,
    crossSeedDistinctConcepts: distinctConcepts.size,
    crossSeedDistinctTraps: distinctTraps.size,
    deterministicReproducibilityPassed:
      seeds.length === 0 || firstBatchFingerprint === replayFingerprint,
    durationMs: Number((nowMs() - start).toFixed(2)),
    rows,
  };
}
