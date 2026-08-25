export type CommandConfig = string | string[];

export interface PackageInfo {
	/** npm package name */
	name: string;
	/** GitHub repo in "owner/repo" format */
	repo: string;
	/** Repository branch to clone for compatibility suites (default: main). */
	branch?: string;
	/** For monorepos: path within the repo to the package directory */
	dir?: string;
	/** Dependency layer (0-4). Determines test execution order. */
	layer: number;
	/** @gramio/* packages this depends on (from "dependencies") */
	deps: string[];
	/** @gramio/* packages this peer-depends on */
	peerDeps: string[];
	/** Build command (default: "bunx pkgroll") */
	build?: CommandConfig;
	/** Type-check command or false to skip (default: "bunx tsc --noEmit") */
	typeCheck?: CommandConfig | false;
	/** Test command or false to skip (default: "bun test") */
	test?: CommandConfig | false;
	/** Whether this package has meaningful tests */
	hasTests: boolean;
}

export type StepStatus = "pass" | "fail" | "skip";

export interface SuiteResult {
	/** Package name */
	suite: string;
	/** Dependency layer */
	layer: number;
	/** Individual step results */
	install: StepStatus;
	build: StepStatus;
	typeCheck: StepStatus;
	test: StepStatus;
	/** Error messages (first 500 chars per step) */
	errors: string[];
	/** Total duration in ms */
	duration: number;
}

export type CIMode = "latest-published" | "from-source";

export interface RunOptions {
	/** Which mode to run in */
	mode: CIMode;
	/** For from-source: which package was changed */
	package?: string;
	/** For from-source: git ref of the changed package */
	ref?: string;
	/** Dependency overrides to apply (package name → file:// path or "latest") */
	overrides: Record<string, string>;
}

export interface RunInRepoOptions {
	/** GitHub repo "owner/repo" */
	repo: string;
	/** Subdirectory within the repo (for monorepos) */
	dir?: string;
	/** Git branch/ref to clone */
	branch: string;
	/** Dependency overrides */
	overrides: Record<string, string>;
	/** Build command */
	build?: CommandConfig;
	/** Type-check command or false to skip */
	typeCheck?: CommandConfig | false;
	/** Test command or false to skip */
	test?: CommandConfig | false;
}

export interface Incompatibility {
	/** The upstream package that changed */
	upstream: string;
	/** The downstream package that broke */
	downstream: string;
	/** Which step failed */
	failedAt: "install" | "build" | "typeCheck" | "test";
	/** First 500 chars of error output */
	errorSummary: string;
}

export interface EcosystemCIReport {
	timestamp: string;
	mode: CIMode;
	triggerPackage?: string;
	triggerRef?: string;
	results: SuiteResult[];
	summary: {
		total: number;
		passed: number;
		failed: number;
		skipped: number;
	};
	incompatibilities: Incompatibility[];
}
