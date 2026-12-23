import { scout, identify, investigate, operate, handover } from './pipeline.mjs';
import { log } from './common.mjs';
import { deepExhaustiveDebate } from './agents/slow_debate.mjs';
import { runExhaustiveStressVerification } from './agents/exhaustive_verifier.mjs';
import fs from 'fs/promises';
import path from 'path';

export class SlowMarathonCrew {
  constructor(ctx) {
    this.ctx = ctx;
    this.messagesLog = path.join(ctx.out, 'messages.jsonl');
  }

  async runMarathon() {
    log('Starting Slow Marathon Omega Crew (Exhaustive Debates & Multi-Stage Stress Testing)...');
    
    // 1. Detective & Scout
    const model = scout(this.ctx);
    const profile = identify(this.ctx, model);

    if (profile.mode === 'report-only') {
      log('Report-only mode active.');
      return handover(this.ctx, model, { items: [], reportOnly: [] }, [], { ledger: null, work: null }, profile);
    }

    const { sk, sl } = investigate(this.ctx, model, profile);

    // 2. Slow Exhaustive Debate for every candidate
    log(`Entering slow marathon mode: running deep multi-turn debates for ${sk.items.length} candidates...`);
    for (const item of sk.items) {
      await deepExhaustiveDebate(item, this.messagesLog);
      await runExhaustiveStressVerification(this.ctx.out, item.target);
    }

    // 3. Surgeon Execution with strict mode enforcement
    if (profile.mode !== 'full') {
      throw new Error(`Security Violation: Surgeon execution blocked because mode is '${profile.mode}' (requires 'full').`);
    }

    const result = operate(this.ctx, sk);

    // 4. Final Handover & Report with Ballad
    return handover(this.ctx, model, sk, sl, result, profile);
  }
}
