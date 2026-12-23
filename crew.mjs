import { scout, identify, investigate, operate, handover } from './pipeline.mjs';
import { log } from './common.mjs';
import fs from 'fs/promises';
import path from 'path';

export class NightShiftCrew {
  constructor(ctx) {
    this.ctx = ctx;
    this.messagesLog = path.join(ctx.out, 'messages.jsonl');
  }

  async logMessage(sender, receiver, content) {
    const entry = JSON.stringify({ timestamp: new Date().toISOString(), sender, receiver, content }) + '\n';
    await fs.mkdir(path.dirname(this.messagesLog), { recursive: true });
    await fs.appendFile(this.messagesLog, entry, 'utf8');
  }

  async runCrew() {
    log('Initializing Omega Agent Crew (Detective, Scout, Skeptic, Surgeon, Reporter)...');
    
    // 1. Detective Agent (identify profile & mode)
    const model = scout(this.ctx);
    const profile = identify(this.ctx, model);
    await this.logMessage('Detective', 'Broadcast', { profile });

    if (profile.mode === 'report-only') {
      log('Detective set mode to REPORT-ONLY. Exiting application phase.');
      return handover(this.ctx, model, { items: [], reportOnly: [] }, [], { ledger: null, work: null }, profile);
    }

    // 2. Scout & Skeptic Agents (investigate & evaluate candidates)
    const { sk, sl } = investigate(this.ctx, model, profile);
    await this.logMessage('Scout', 'Skeptic', { candidatesCount: sk.items.length });

    // 3. Surgeon Agent (operate with mode enforcement)
    if (profile.mode !== 'full') {
      throw new Error(`Security Violation: Surgeon execution blocked because mode is '${profile.mode}' (requires 'full').`);
    }

    const result = operate(this.ctx, sk);
    await this.logMessage('Surgeon', 'Reporter', { applied: result.ledger?.done?.length || 0 });

    // 4. Reporter Agent (handover & final report)
    const finalReport = handover(this.ctx, model, sk, sl, result, profile);
    await this.logMessage('Reporter', 'Broadcast', { status: 'complete' });

    return finalReport;
  }
}
