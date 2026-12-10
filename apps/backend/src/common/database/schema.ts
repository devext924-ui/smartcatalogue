/**
 * Aggregated Drizzle schema — the single entry point drizzle-kit and the
 * runtime client use. Each module owns its own tables under
 * `modules/<ctx>/infrastructure/*.schema.ts`; this barrel only re-exports them
 * (it is DB composition, analogous to app.module.ts, not a cross-module import).
 */
export * from './enums';
export * from '../../modules/identity/infrastructure/identity.schema';
export * from '../../modules/business/infrastructure/business.schema';
