#!/usr/bin/env node
/**
 * Top up the learning archive (services/learning/media.js) by hand. The server does this every
 * night at 04:40.
 *
 *   node scripts/archive_learning_clips.js [--dry-run]
 */

import '../config/site.js';


const { archiveLearningClips } = await import('../services/learning/media.js');
const result = archiveLearningClips({ dryRun: process.argv.includes('--dry-run') });
process.exit(result.error ? 1 : 0);
