/** Seeded demo accounts (prisma/seed.ts), shared by every e2e spec. */
export const SEED_USERS = {
  regional: 'regional.sumut@example.com', // REGION-1
  areaMedan1: 'area.medan1@example.com',
  areaMedan2: 'area.medan2@example.com',
  budi: 'ops.medan1.unit@example.com', // UKO 1005, MEDAN-1
  sari: 'ops.medan1.kk@example.com', // UKO 1007, MEDAN-1
  hendra: 'ops.medan2.kcp@example.com', // UKO 1027, MEDAN-2
  maya: 'ops.palembang1.kcp@example.com', // UKO 1074, PALEMBANG-1, REGION-2
  andi: 'ops.medan1.kc@example.com', // UKO 1001, MEDAN-1
} as const;

export type SeedUser = keyof typeof SEED_USERS;

/** Login password of every seeded account. */
export const SEED_PASSWORD = process.env.SEED_PASSWORD || 'Demo1234!';
