import { packages } from "../src/packages.ts";
import type { RunOptions, SuiteResult } from "../src/types.ts";
import { runInRepo } from "../src/utils.ts";

const pkg = packages["@gramio/storage-cloudflare"];

export async function run(options: RunOptions): Promise<SuiteResult> {
	return runInRepo(
		{
			repo: pkg.repo,
			dir: pkg.dir,
			branch: "main",
			overrides: options.overrides,
		},
		pkg,
	);
}
