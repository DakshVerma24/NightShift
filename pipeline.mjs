// The phases as separate functions (so each can become an agent tool), plus run() for the plain CLI.
import { log } from './common.mjs';
import { analyze } from './scout.mjs';
import { detective } from './detective.mjs';
import { skeptic, slices } from './skeptic.mjs';
import { surgeon } from './surgeon.mjs';
import { report, writeProfileOnly } from './reporter.mjs';

export const scout = (ctx) => analyze(ctx.repo, ctx);
export const identify = (ctx, model) => detective(ctx, model);

/** Evidence + tiers. Anything but FULL mode loses the right to auto-apply: held back, never silently dropped. */
export function investigate(ctx, model, profile) {
  const sk = skeptic(model);
  if (profile.mode !== 'full') for (const it of sk.items) if (it.tier === 'auto') { it.tier = 'needs-you'; it.evidence.push(`held back: ${profile.reasons.join('; ')}`); }
  return { sk, sl: slices(model, sk.items, ctx.hints) };
}
export const operate = (ctx, sk) => surgeon(ctx, sk.items);
export const handover = (ctx, model, sk, sl, result, profile) => report(ctx, model, sk, sl, result.ledger, result.work, profile);

export function run(ctx) {
  const model = scout(ctx), profile = identify(ctx, model);
  log(`detective: ${profile.ecosystems.join(' + ') || 'unknown'} | analyzer: ${profile.adapter ?? 'none'} | mode: ${profile.mode.toUpperCase()}`);
  for (const r of profile.reasons) log(`  - ${r}`);
  if (profile.mode === 'report-only') { writeProfileOnly(ctx, profile); return { profile }; }
  const { sk, sl } = investigate(ctx, model, profile);
  log(`scout: ${model.files.length} files, ${model.live.size} reachable | skeptic: ${sk.items.length} candidate(s), ${sk.reportOnly.length} report-only`);
  const result = operate(ctx, sk);
  handover(ctx, model, sk, sl, result, profile);
  return { profile, sk, result };
}
