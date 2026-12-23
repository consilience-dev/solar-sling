/**
 * Loads every body folder. Each `index.ts` registers its own view, so a new folder needs no edit here.
 * The registry must not import this file: the folders import the registry.
 */
export const bodyModules = import.meta.glob('./*/index.ts', { eager: true });
