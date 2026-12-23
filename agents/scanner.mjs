import fs from 'fs/promises';
import path from 'path';

export async function runScanner(targetDir) {
  console.log(`[Scanner Agent] Inspecting ${targetDir} for AI clutter...`);
  const entries = await fs.readdir(targetDir, { withFileTypes: true });
  const files = entries.filter(e => e.isFile()).map(e => e.name);
  
  // Detect AI clutter patterns (e.g., tmp_, temp_, backup_, generated_)
  const clutter = files.filter(f => /^(tmp_|temp_|backup_|gen_)/i.test(f));
  return { filesScanned: files.length, clutterDetected: clutter };
}
