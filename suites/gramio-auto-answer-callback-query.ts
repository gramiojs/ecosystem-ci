import { packages } from "../src/packages.ts";
import type { RunOptions, SuiteResult } from "../src/types.ts";
import { runInRepo } from "../src/utils.ts";

const pkg = packages["@gramio/auto-answer-callback-query"];

export async function run(options: RunOptions): Promise<SuiteResult> {
	return runInRepo(
		{
			repo: pkg.repo,
			branch: "main",
			overrides: options.overrides,
		},
		pkg,
	);
}
