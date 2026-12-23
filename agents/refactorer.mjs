import fs from 'fs/promises';
import path from 'path';

export async function runRefactorer(clutterFiles) {
  console.log(`[Refactorer Agent] Cleaning up ${clutterFiles.length} clutter files...`);
  const removed = [];
  for (const file of clutterFiles) {
    const filePath = path.join(process.cwd(), file);
    try {
      await fs.unlink(filePath);
      removed.push(file);
    } catch (err) {
      console.error(`Failed to remove ${file}:`, err.message);
    }
  }
  return { removed };
}
