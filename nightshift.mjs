#!/usr/bin/env node
// usage: nightshift <repo> [--out dir] [--resume] [--hint images,roommate] [--kill-after N] [--trust-repo-commands]
import { createContext } from '../src/common.mjs';
import { run } from '../src/pipeline.mjs';

run(createContext(process.argv.slice(2)));
