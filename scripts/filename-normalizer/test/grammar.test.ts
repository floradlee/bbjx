import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCanonicalBasename,
  buildTargetPath,
  EXPECTED_YEAR,
  parseFilename,
  stripExtension,
} from '../src/grammar.ts';
