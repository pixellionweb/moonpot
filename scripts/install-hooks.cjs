#!/usr/bin/env node
// Enables the tracked git hooks after cloning or running npm install.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

// Skip silently when the project is used without git (for example, from a zip archive).
if (!fs.existsSync(path.join(root, '.git'))) {
  process.exit(0);
}

try {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('[secret-guard] Git hooks enabled (core.hooksPath=.githooks).');
} catch (error) {
  console.warn('[secret-guard] Could not configure git hooks:', error.message);
}
