/** Generated stages flown in the real Transit sim. */
import { describe, expect, it } from 'vitest';
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import { ARCHETYPE_IDS } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import { ShipMode, type TransitState } from '@/contracts/transit';
import { DT } from '@/contracts/units';
import { atanh, makeRng } from '@/core';
