import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_CONFIG,
  loadConfig,
  normalizeAgentsPath,
} from '../src/config/index.js';
import { discoverRules } from '../src/parser/discovery.js';

describe('configuration', () => {
  it('normalizes agents paths', () => {
    expect(normalizeAgentsPath('./.ai\\')).toBe('.ai/');
    expect(normalizeAgentsPath('.ai')).toBe('.ai/');
  });

  it('loads defaults and applies overrides', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'govrn-config-'));
    try {
      const config = loadConfig(tempDir);
      expect(config.agentsPath).toBe('.ai/');

      fs.writeFileSync(path.join(tempDir, '.govrnrc.json'), JSON.stringify({
        agentsPath: 'docs/agents',
        maxTokens: 512,
      }), 'utf8');

      const loaded = loadConfig(tempDir, {
        maxTokens: 1024,
        topology: 'standalone',
      });
      expect(loaded.agentsPath).toBe('docs/agents/');
      expect(loaded.maxTokens).toBe(1024);
      expect(loaded.topology).toBe('standalone');
      expect(loaded.orchestratorFile).toBe('docs/agents/agents/orchestrator.md');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('rejects malformed JSON and invalid configuration', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'govrn-config-error-'));
    try {
      fs.writeFileSync(path.join(tempDir, '.govrnrc.json'), '{broken', 'utf8');
      expect(() => loadConfig(tempDir)).toThrow('Failed to parse .govrnrc.json');

      fs.writeFileSync(path.join(tempDir, '.govrnrc.json'), JSON.stringify({ maxTokens: -1 }), 'utf8');
      expect(() => loadConfig(tempDir)).toThrow('Invalid .govrnrc.json configuration');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('rule discovery', () => {
  it('discovers, parses, and indexes native and SSOT rule files', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'govrn-discovery-'));
    try {
      fs.mkdirSync(path.join(tempDir, '.cursor/rules'), { recursive: true });
      fs.mkdirSync(path.join(tempDir, '.ai/rules'), { recursive: true });
      fs.writeFileSync(
        path.join(tempDir, '.cursor/rules/api.mdc'),
        '---\ndescription: API\nglobs: "src/**/*.ts, src/**/*.tsx"\n---\nSee @.ai/rules/api.md.',
        'utf8'
      );
      fs.writeFileSync(path.join(tempDir, '.ai/rules/api.md'), '# API rules', 'utf8');
      fs.writeFileSync(path.join(tempDir, '.cursorrules'), '# Legacy rules', 'utf8');
      fs.writeFileSync(path.join(tempDir, 'CLAUDE.md'), '# Claude rules', 'utf8');

      const result = await discoverRules(tempDir, {
        ...DEFAULT_CONFIG,
        customTools: [{ name: 'aider', globs: ['.aider/**/*.md'] }],
      });

      expect(result.adapters.map((adapter) => adapter.name)).toContain('ssot');
      expect(result.repoFiles).toContain('.cursor/rules/api.mdc');
      expect(result.rules.map((rule) => rule.path)).toContain('.cursor/rules/api.mdc');

      const cursorRule = result.rules.find((rule) => rule.path === '.cursor/rules/api.mdc');
      expect(cursorRule?.globs).toEqual(['src/**/*.ts', 'src/**/*.tsx']);
      expect(cursorRule?.pointers.length).toBeGreaterThan(0);
      expect(result.diagnostics).toEqual([]);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('supports tool filtering and reports malformed frontmatter', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'govrn-discovery-error-'));
    try {
      fs.mkdirSync(path.join(tempDir, '.cursor/rules'), { recursive: true });
      fs.writeFileSync(
        path.join(tempDir, '.cursor/rules/broken.mdc'),
        '---\ndescription: [broken\n---\nBody',
        'utf8'
      );

      const result = await discoverRules(tempDir, {
        ...DEFAULT_CONFIG,
        tools: ['cursor'],
      });

      expect(result.adapters.map((adapter) => adapter.name)).not.toContain('claude');
      expect(result.rules).toHaveLength(1);
      expect(result.diagnostics[0]?.ruleId).toBe('syntax/invalid-frontmatter');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
