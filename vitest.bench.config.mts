import { mergeConfig } from 'vitest/config';
import base from './vitest.config.mts';

const config = mergeConfig(base, {});
config.test!.include = ['src/benchmarks/**/*.bench.ts'];
export default config;
