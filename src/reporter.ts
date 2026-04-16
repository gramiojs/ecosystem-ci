#!/usr/bin/env bun
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
	EcosystemCIReport,
	Incompatibility,
	SuiteResult,
} from "./types.ts";

function parseArgs(): { resultsDir: string; package?: string; ref?: string } {
	const args = process.argv.slice(2);
	const flags: Record<string, string> = {};

	for (let i = 0; i < args.length; i++) {
		if (args[i].startsWith("--")) {
			const key = args[i].slice(2);
			flags[key] = args[i + 1] ?? "";
			i++;
		}
	}

	return {
		resultsDir: flags["results-dir"] ?? "results",
		package: flags.package,
		ref: flags.ref,
	};
}

function statusIcon(status: string): string {
	switch (status) {
		case "pass":
			return "\u2705";
		case "fail":
			return "\u274C";
		case "skip":
			return "\u23ED\uFE0F";
		default:
			return "\u2753";
	}
}

function detectIncompatibilities(
	results: SuiteResult[],
	triggerPackage?: string,
): Incompatibility[] {
	const incompatibilities: Incompatibility[] = [];

	for (const result of results) {
		const steps = [
			["install", result.install],
			["build", result.build],
			["typeCheck", result.typeCheck],
			["test", result.test],
		] as const;

		for (const [stepName, status] of steps) {
			if (status === "fail") {
				incompatibilities.push({
					upstream: triggerPackage ?? "latest-published",
					downstream: result.suite,
					failedAt: stepName,
					errorSummary:
						result.errors.find((e) =>
							e.toLowerCase().includes(stepName.toLowerCase()),
						) ?? result.errors[0] ?? "Unknown error",
				});
				break; // Only report the first failure per suite
			}
		}
	}

	return incompatibilities;
}

function generateMarkdown(report: EcosystemCIReport): string {
	const lines: string[] = [];

	lines.push("## GramIO Ecosystem CI Results\n");

	if (report.triggerPackage) {
		lines.push(
			`**Mode**: from-source | **Trigger**: ${report.triggerPackage} (${report.triggerRef ?? "main"})\n`,
		);
	} else {
		lines.push("**Mode**: latest-published (nightly)\n");
	}

	lines.push(
		`**Summary**: ${report.summary.passed} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped out of ${report.summary.total}\n`,
	);

	// Results table
	lines.push(
		"| Package | Layer | Install | Build | Types | Tests | Duration |",
	);
	lines.push(
		"|---------|-------|---------|-------|-------|-------|----------|",
	);

	for (const r of report.results) {
		const duration = `${(r.duration / 1000).toFixed(1)}s`;
		lines.push(
			`| ${r.suite} | ${r.layer} | ${statusIcon(r.install)} | ${statusIcon(r.build)} | ${statusIcon(r.typeCheck)} | ${statusIcon(r.test)} | ${duration} |`,
		);
	}

	// Incompatibilities
	if (report.incompatibilities.length > 0) {
		lines.push("\n### Incompatibilities Found\n");
		for (const inc of report.incompatibilities) {
			lines.push(
				`- **${inc.upstream} \u2192 ${inc.downstream}**: ${inc.failedAt} failed`,
			);
			lines.push("  ```");
			lines.push(`  ${inc.errorSummary}`);
			lines.push("  ```");
		}
	} else {
		lines.push("\n### All packages compatible \u2705\n");
	}

	return lines.join("\n");
}

async function main() {
	const args = parseArgs();
	const results: SuiteResult[] = [];

	// Read result files from artifacts directory
	try {
		const entries = await readdir(args.resultsDir, { withFileTypes: true });

		for (const entry of entries) {
			const resultPath = entry.isDirectory()
				? path.join(args.resultsDir, entry.name, "result.json")
				: entry.name.endsWith(".json")
					? path.join(args.resultsDir, entry.name)
					: null;

			if (!resultPath) continue;

			try {
				const raw = await readFile(resultPath, "utf-8");
				const parsed = JSON.parse(raw);
				// Handle both single result and array
				if (Array.isArray(parsed)) {
					results.push(...parsed);
				} else {
					results.push(parsed);
				}
			} catch {
				// Skip unreadable files
			}
		}
	} catch {
		console.error(`Could not read results directory: ${args.resultsDir}`);
		process.exit(1);
	}

	// Sort by layer
	results.sort((a, b) => a.layer - b.layer);

	// Build report
	const passed = results.filter(
		(r) =>
			r.install !== "fail" &&
			r.build !== "fail" &&
			r.typeCheck !== "fail" &&
			r.test !== "fail",
	).length;
	const failed = results.filter(
		(r) =>
			r.install === "fail" ||
			r.build === "fail" ||
			r.typeCheck === "fail" ||
			r.test === "fail",
	).length;

	const report: EcosystemCIReport = {
		timestamp: new Date().toISOString(),
		mode: args.package ? "from-source" : "latest-published",
		triggerPackage: args.package,
		triggerRef: args.ref,
		results,
		summary: {
			total: results.length,
			passed,
			failed,
			skipped: results.length - passed - failed,
		},
		incompatibilities: detectIncompatibilities(results, args.package),
	};

	const markdown = generateMarkdown(report);

	// Write report
	await writeFile("report.md", markdown);
	console.log(markdown);

	// Write to GITHUB_STEP_SUMMARY if available
	if (process.env.GITHUB_STEP_SUMMARY) {
		await writeFile(process.env.GITHUB_STEP_SUMMARY, markdown, {
			flag: "a",
		});
	}

	// Exit with failure if any suite failed
	if (report.summary.failed > 0) process.exit(1);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
