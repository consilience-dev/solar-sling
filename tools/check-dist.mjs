/** Runs after every release build: size budgets, and nothing that would break it on another host. */
import { checkSizes, findProblems, MIB, readBuild, report } from './dist-files.mjs';

const MB = 1e6;
const BUDGET = { files: 256, fileBytes: 32 * MIB, totalBytes: 6 * MB, jsGzipBytes: 1.6 * MB };

const files = readBuild('dist');
const ok = report('dist', checkSizes(files, BUDGET), findProblems(files));
process.exit(ok ? 0 : 1);
