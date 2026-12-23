import { runScanner } from './agents/scanner.mjs';
import { runRefactorer } from './agents/refactorer.mjs';
import { runVerifier } from './agents/verifier.mjs';
import { runDocumenter } from './agents/documenter.mjs';
import fs from 'fs/promises';
import path from 'path';

export async function runOrchestrator() {
  console.log('[Orchestrator Agent] Starting team coordination...');
  const runDir = path.join(process.cwd(), 'runs');
  await fs.mkdir(runDir, { recursive: true });

  const scanResult = await runScanner(process.cwd());
  const refactorResult = await runRefactorer(scanResult.clutterDetected);
  const verifyResult = await runVerifier();
  
  if (verifyResult.qualityGatePassed) {
    await runDocumenter({
      filesScanned: scanResult.filesScanned,
      removed: refactorResult.removed
    });
    console.log('[Orchestrator Agent] All agent tasks completed successfully.');
  } else {
    console.error('[Orchestrator Agent] Quality gate failed.');
    process.exit(1);
  }
}

// Run if called directly
if (process.argv[1] === import.meta.url || process.argv[1].endsWith('orchestrator.mjs')) {
  runOrchestrator();
}
