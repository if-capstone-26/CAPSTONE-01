import { Prisma } from '../generated/prisma/client.js';

export const FINGERPRINT_JOBS = [
  'clusters',
  'forecasts',
  'recommendations',
] as const;
export type FingerprintJob = (typeof FINGERPRINT_JOBS)[number];
export const INPUT_HASH = /^[0-9a-f]{64}$/;

/** Records the input hash of a complete delivery, or forgets the job's hash when the delivery carries none. */
export async function recordFingerprint(
  tx: Prisma.TransactionClient,
  job: FingerprintJob,
  inputHash: string | undefined,
): Promise<void> {
  if (!inputHash) {
    await clearFingerprint(tx, job);
    return;
  }
  await tx.ingestFingerprint.upsert({
    where: { job },
    update: { inputHash },
    create: { job, inputHash },
  });
}

/** Forgets the job's hash while its stored data is being replaced. */
export async function clearFingerprint(
  tx: Prisma.TransactionClient,
  job: FingerprintJob,
): Promise<void> {
  await tx.ingestFingerprint.deleteMany({ where: { job } });
}
