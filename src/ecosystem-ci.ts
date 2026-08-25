#!/usr/bin/env bun
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { allPackages, packages, resolveDownstream } from "./packages.ts";
import type { CIMode, RunOptions, SuiteResult } from "./types.ts";
import { buildFromSource, cloneRepo, runInRepo } from "./utils.ts";

function parseArgs(): {
	command: string;
	suite?: string;
	mode: CIMode;
	package?: string;
	ref: string;
} {
	const args = process.argv.slice(2);
	const command = args[0] ?? "help";
	const flags: Record<string, string> = {};

	for (let i = 1; i < args.length; i++) {
		if (args[i].startsWith("--")) {
			const key = args[i].slice(2);
			flags[key] = args[i + 1] ?? "";
			i++;
		}
	}

	return {
		command,
		suite: flags.suite,
		mode: (flags.mode as CIMode) ?? "latest-published",
		package: flags.package,
		ref: flags.ref ?? "main",
	};
}

/**
 * Resolve which suites to run based on mode and optional package filter.
 */
function resolveMatrix(mode: CIMode, pkg?: string): string[] {
	if (mode === "from-source" && pkg) {
		const downstream = resolveDownstream(pkg);
		return downstream.map((p) => p.name);
	}
	// latest-published: test everything
	return allPackages().map((p) => p.name);
}

/**
 * Force only the GramIO dependencies declared by a suite onto their published
 * latest versions. This bypasses stale repository lockfiles without updating
 * unrelated tooling dependencies.
 */
function latestPublishedOverrides(
	pkgInfo: (typeof packages)[string],
): Record<string, string> {
	return Object.fromEntries(
		[...new Set([...pkgInfo.deps, ...pkgInfo.peerDeps])].map((name) => [
			name,
			"latest",
		]),
	);
}

/**
 * Build overrides for from-source mode.
 * Clones and builds the trigger package, returns file:// overrides.
 */
async function buildOverrides(
	pkg: string,
	ref: string,
): Promise<Record<string, string>> {
	const pkgInfo = packages[pkg];
	if (!pkgInfo) {
		throw new Error(`Unknown package: ${pkg}`);
	}

	console.log(`\n== Building ${pkg} from source (ref: ${ref}) ==`);

	const repoDir = await cloneRepo(pkgInfo.repo, ref);
	const packageDir = pkgInfo.dir ? path.join(repoDir, pkgInfo.dir) : repoDir;

	await buildFromSource(packageDir, pkgInfo.build);

	return { [pkg]: `file://${packageDir}` };
}

async function main() {
	const args = parseArgs();

	switch (args.command) {
		case "resolve-matrix": {
			const suites = resolveMatrix(args.mode, args.package);
			// Output for GitHub Actions
			const output = `matrix=${JSON.stringify(suites)}`;
			console.log(output);

			// Also write to GITHUB_OUTPUT if available
			if (process.env.GITHUB_OUTPUT) {
				await writeFile(process.env.GITHUB_OUTPUT, output + "\n", {
					flag: "a",
				});
			}
			break;
		}

		case "run-suite": {
			if (!args.suite) {
				console.error("--suite is required");
				process.exit(1);
			}

			const pkgInfo = packages[args.suite];
			if (!pkgInfo) {
				console.error(`Unknown suite: ${args.suite}`);
				process.exit(1);
			}

			let sourceOverrides: Record<string, string> = {};
			if (args.mode === "from-source" && args.package) {
				sourceOverrides = await buildOverrides(args.package, args.ref);
			}
			const overrides = {
				...latestPublishedOverrides(pkgInfo),
				...sourceOverrides,
			};

			const options: RunOptions = {
				mode: args.mode,
				package: args.package,
				ref: args.ref,
				overrides,
			};

			const result = await runInRepo(
				{
					repo: pkgInfo.repo,
					dir: pkgInfo.dir,
					branch: pkgInfo.branch ?? "main",
					overrides: options.overrides,
					build: pkgInfo.build,
					typeCheck: pkgInfo.typeCheck,
					test: pkgInfo.test,
				},
				pkgInfo,
			);

			// Write result for the report job
			await writeFile("result.json", JSON.stringify(result, null, 2));
			console.log(`\nResult written to result.json`);

			// Exit with failure if any step failed
			const failed =
				result.install === "fail" ||
				result.build === "fail" ||
				result.typeCheck === "fail" ||
				result.test === "fail";

			if (failed) process.exit(1);
			break;
		}

		case "run-all": {
			const suites = resolveMatrix(args.mode, args.package);
			let sourceOverrides: Record<string, string> = {};

			if (args.mode === "from-source" && args.package) {
				sourceOverrides = await buildOverrides(args.package, args.ref);
			}

			const results: SuiteResult[] = [];

			for (const suiteName of suites) {
				const pkgInfo = packages[suiteName];
				if (!pkgInfo) continue;

				const suiteOverrides = {
					...latestPublishedOverrides(pkgInfo),
					...sourceOverrides,
				};

				const result = await runInRepo(
					{
						repo: pkgInfo.repo,
						dir: pkgInfo.dir,
						branch: pkgInfo.branch ?? "main",
						overrides: suiteOverrides,
						build: pkgInfo.build,
						typeCheck: pkgInfo.typeCheck,
						test: pkgInfo.test,
					},
					pkgInfo,
				);
				results.push(result);
			}

			await writeFile("results.json", JSON.stringify(results, null, 2));
			console.log(
				`\n${results.length} suites completed. Results in results.json`,
			);

			const failed = results.some(
				(r) =>
					r.install === "fail" ||
					r.build === "fail" ||
					r.typeCheck === "fail" ||
					r.test === "fail",
			);
			if (failed) process.exit(1);
			break;
		}

		case "help":
		default:
			console.log(`
GramIO Ecosystem CI

Usage:
  bun run src/ecosystem-ci.ts <command> [options]

Commands:
  resolve-matrix   Output JSON array of suites to run (for GitHub Actions matrix)
  run-suite        Run a single package suite
  run-all          Run all resolved suites sequentially (for local testing)
  help             Show this help

Options:
  --mode <mode>       "latest-published" or "from-source" (default: latest-published)
  --package <name>    Package name for from-source mode (e.g. "@gramio/types")
  --ref <ref>         Git ref for from-source package (default: main)
  --suite <name>      Suite to run (for run-suite command)

Examples:
  # List all suites
  bun run src/ecosystem-ci.ts resolve-matrix

  # List downstream of @gramio/types
  bun run src/ecosystem-ci.ts resolve-matrix --mode from-source --package "@gramio/types"

  # Run gramio core suite with latest published deps
  bun run src/ecosystem-ci.ts run-suite --suite gramio

  # Run all suites locally
  bun run src/ecosystem-ci.ts run-all

  # Test what happens if @gramio/types changes
  bun run src/ecosystem-ci.ts run-all --mode from-source --package "@gramio/types"
`);
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
