import { SHIPPED_CONTENT_BUNDLE } from '../src/content/bundle';
import { formatLintIssue, lintContentBundle } from '../src/registry/linter';

const report = lintContentBundle(SHIPPED_CONTENT_BUNDLE);

if (!report.ok) {
  console.error(`Runewild Content Linter FAILED with ${report.issues.length} issue(s):`);
  for (const issue of report.issues) {
    console.error(`  ${formatLintIssue(issue)}`);
  }
  process.exit(1);
}

console.log(
  `Runewild Content Linter PASSED — ` +
    `${report.stats.skills} skills, ${report.stats.actions} actions, ` +
    `${report.stats.materials} materials, ${report.stats.items} items, ` +
    `${report.stats.recipes} recipes (DAG: ${report.stats.dagNodes} nodes / ${report.stats.dagEdges} edges, 0 cycles), ` +
    `${report.stats.stations} stations, ${report.stats.regions} regions, ${report.stats.factions} factions.`
);
