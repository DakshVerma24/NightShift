# NightShift - Hackathon Submission & Architecture Summary

## Hackathon Context
- **Hackathon**: WeMakeDevs NightShift (https://www.wemakedevs.org/hackathons/nightshift)
- **Goal**: Autonomous overnight multi-agent crew that cleans up AI-generated code clutter, dead files, and broken wiring safely.
- **Packages Used**: `@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory` (strictly `@future-agi` scope).

## Architecture & Agents
1. **Detective**: Analyzes project ecosystems, detects build/test tools, and sets safety modes (`full`, `conservative`, `report-only`).
2. **Scout**: Discovers reachable code graphs and identifies redundant/clutter files.
3. **Skeptic**: Evaluates candidate removals, ensures safety invariants, and logs inter-agent messages.
4. **Surgeon**: Applies verified changes one by one on a copy, re-runs safety checks, and checkpoints progress to `ledger.json`. Mode is strictly enforced in code (`profile.mode === 'full'`).
5. **Reporter**: Generates comprehensive PR reports, patches, and handles morning webhook delivery.

## Running the Crew
\`\`\`bash
npm start
\`\`\`
