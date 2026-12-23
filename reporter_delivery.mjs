import fs from 'fs/promises';
import fetch from 'node-fetch';

export async function sendMorningReport(webhookUrl, reportContent) {
  if (!webhookUrl) {
    console.log('No webhook URL provided. Falling back to saving report to disk.');
    await fs.writeFile('morning_report.md', reportContent, 'utf8');
    return;
  }
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: reportContent })
    });
    console.log('Morning report sent successfully via webhook.');
  } catch (err) {
    console.error('Failed to send webhook, falling back to disk:', err.message);
    await fs.writeFile('morning_report.md', reportContent, 'utf8');
  }
}
