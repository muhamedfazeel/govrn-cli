import type { Diagnostic, DiagnosticSeverity } from '../types/index.js';

interface SarifResult {
  ruleId: string;
  level: 'error' | 'warning' | 'note';
  message: { text: string };
  locations: Array<{
    physicalLocation: {
      artifactLocation: { uri: string };
      region?: { startLine: number; startColumn?: number };
    };
  }>;
}

function toSarifLevel(severity: DiagnosticSeverity): 'error' | 'warning' | 'note' {
  if (severity === 'error') return 'error';
  if (severity === 'warning') return 'warning';
  return 'note';
}

export function generateSarif(diagnostics: Diagnostic[]): string {
  const results: SarifResult[] = diagnostics.map((diagnostic) => {
    const region: { startLine: number; startColumn?: number } | undefined = diagnostic.line
      ? {
          startLine: diagnostic.line,
          ...(diagnostic.column ? { startColumn: diagnostic.column } : {}),
        }
      : undefined;

    return {
      ruleId: diagnostic.ruleId,
      level: toSarifLevel(diagnostic.severity),
      message: { text: diagnostic.message },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: diagnostic.file },
            ...(region ? { region } : {}),
          },
        },
      ],
    };
  });

  return JSON.stringify(
    {
      $schema:
        'https://docs.oasis-open.org/sarif/sarif/v2.1.0/cs01/schemas/sarif-schema-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'govrn-cli',
              informationUri: 'https://github.com/groot-arena/govrn-cli',
              rules: [],
            },
          },
          results,
        },
      ],
    },
    null,
    2
  );
}
