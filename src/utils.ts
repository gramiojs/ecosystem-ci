import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
	CommandConfig,
	PackageInfo,
	RunInRepoOptions,
	StepStatus,
	SuiteResult,
} from "./types.ts";

const WORK_DIR = path.resolve(
	process.env.GRAMIO_ECOSYSTEM_WORK_DIR ?? path.join(process.cwd(), ".work"),
);

/**
 * Shallow-clone a GitHub repo. Returns the path to the cloned directory.
 * If the repo was already cloned (e.g., storages monorepo), reuses it.
 */
export async function cloneRepo(repo: string, branch: string): Promise<string> {
	const repoName = repo.split("/")[1];
	const targetDir = path.join(WORK_DIR, repoName);

	if (existsSync(targetDir)) {
		console.log(`  [clone] reusing ${targetDir}`);
		return targetDir;
	}

	await mkdir(WORK_DIR, { recursive: true });

	const url = `https://github.com/${repo}.git`;
	console.log(`  [clone] ${url} → ${targetDir}`);

	const proc = Bun.spawn(
		["git", "clone", "--depth=1", "--branch", branch, url, targetDir],
		{ stdout: "pipe", stderr: "pipe" },
	);
	const exitCode = await proc.exited;
	if (exitCode !== 0) {
		const stderr = await new Response(proc.stderr).text();
		throw new Error(`git clone failed (exit ${exitCode}): ${stderr}`);
	}

	return targetDir;
}

/**
 * Build a package from source. Returns the package directory path.
 */
export async function buildFromSource(
	packageDir: string,
	buildCmd?: CommandConfig,
): Promise<string> {
	console.log(`  [build] ${packageDir}`);

	// Install deps first
	await installDependencies(packageDir);

	// Build
	await runConfiguredCommands(buildCmd ?? "bunx pkgroll", packageDir);

	return packageDir;
}

/**
 * Apply dependency overrides to a package.json.
 * Uses Bun's `overrides` field and also updates direct deps/peerDeps.
 */
export async function applyOverrides(
	packageDir: string,
	overrides: Record<string, string>,
): Promise<void> {
	if (Object.keys(overrides).length === 0) return;

	const pkgJsonPath = path.join(packageDir, "package.json");
	const raw = await readFile(pkgJsonPath, "utf-8");
	const pkg = JSON.parse(raw);

	pkg.overrides = { ...pkg.overrides, ...overrides };

	for (const [name, value] of Object.entries(overrides)) {
		if (pkg.dependencies?.[name]) pkg.dependencies[name] = value;
		if (pkg.peerDependencies?.[name]) pkg.peerDependencies[name] = value;
		if (pkg.devDependencies?.[name]) pkg.devDependencies[name] = value;
	}

	await writeFile(pkgJsonPath, JSON.stringify(pkg, null, "\t"));
	console.log(
		`  [overrides] applied to ${pkgJsonPath}: ${JSON.stringify(overrides)}`,
	);
}

/**
 * Run a shell command and return stdout. Throws on non-zero exit.
 */
async function runCommand(
	bin: string,
	args: string[],
	cwd: string,
): Promise<string> {
	const proc = Bun.spawn([bin, ...args], {
		cwd,
		stdout: "pipe",
		stderr: "pipe",
		env: { ...process.env, FORCE_COLOR: "0" },
	});

	const [exitCode, stdout, stderr] = await Promise.all([
		proc.exited,
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
	]);

	if (exitCode !== 0) {
		const output = [stderr, stdout].filter(Boolean).join("\n");
		throw new Error(
			`Command "${bin} ${args.join(" ")}" failed (exit ${exitCode}):\n${output}`,
		);
	}

	return stdout;
}

async function runConfiguredCommands(
	configured: CommandConfig,
	cwd: string,
): Promise<void> {
	const commands = Array.isArray(configured) ? configured : [configured];
	for (const command of commands) {
		const [bin, ...args] = command.split(" ");
		await runCommand(bin, args, cwd);
	}
}

async function installDependencies(packageDir: string): Promise<void> {
	try {
		await runCommand("bun", ["install"], packageDir);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (!message.includes("failed copying files from cache to destination")) {
			throw error;
		}

		console.log(
			"  [install] retrying after a transient Bun cache copy failure",
		);
		await runCommand("bun", ["install"], packageDir);
	}
}

/**
 * Run a single step, catching errors. Returns status and optional error message.
 */
async function runStep(
	name: string,
	fn: () => Promise<void>,
): Promise<{ status: StepStatus; error?: string }> {
	try {
		await fn();
		console.log(`  [${name}] PASS`);
		return { status: "pass" };
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		const truncated = msg.slice(0, 500);
		console.log(`  [${name}] FAIL: ${truncated}`);
		return { status: "fail", error: truncated };
	}
}

/**
 * Main workhorse: clone a repo, apply overrides, and run install → build → type-check → test.
 * Each step is independently tracked.
 */
export async function runInRepo(
	options: RunInRepoOptions,
	pkgInfo: PackageInfo,
): Promise<SuiteResult> {
	const start = Date.now();
	const result: SuiteResult = {
		suite: pkgInfo.name,
		layer: pkgInfo.layer,
		install: "skip",
		build: "skip",
		typeCheck: "skip",
		test: "skip",
		errors: [],
		duration: 0,
	};

	console.log(`\n== Suite: ${pkgInfo.name} (layer ${pkgInfo.layer}) ==`);

	let repoDir: string;
	try {
		repoDir = await cloneRepo(options.repo, options.branch);
	} catch (e) {
		result.install = "fail";
		result.errors.push(
			`Clone failed: ${e instanceof Error ? e.message.slice(0, 500) : String(e)}`,
		);
		result.duration = Date.now() - start;
		return result;
	}

	const packageDir = options.dir ? path.join(repoDir, options.dir) : repoDir;

	// Apply overrides
	try {
		await applyOverrides(packageDir, options.overrides);
	} catch (e) {
		result.install = "fail";
		result.errors.push(
			`Override failed: ${e instanceof Error ? e.message.slice(0, 500) : String(e)}`,
		);
		result.duration = Date.now() - start;
		return result;
	}

	// Step 1: Install
	const installResult = await runStep("install", async () => {
		await installDependencies(packageDir);
	});
	result.install = installResult.status;
	if (installResult.error) result.errors.push(installResult.error);
	if (installResult.status === "fail") {
		result.duration = Date.now() - start;
		return result;
	}

	// Step 2: Build
	const buildCmd = options.build ?? pkgInfo.build ?? "bunx pkgroll";
	const buildResult = await runStep("build", async () => {
		await runConfiguredCommands(buildCmd, packageDir);
	});
	result.build = buildResult.status;
	if (buildResult.error) result.errors.push(buildResult.error);
	if (buildResult.status === "fail") {
		result.duration = Date.now() - start;
		return result;
	}

	// Step 3: Type-check
	const typeCheckCmd = options.typeCheck ?? pkgInfo.typeCheck;
	if (typeCheckCmd === false) {
		result.typeCheck = "skip";
	} else {
		const cmd = typeCheckCmd ?? "bunx tsc --noEmit";
		const typeCheckResult = await runStep("type-check", async () => {
			await runConfiguredCommands(cmd, packageDir);
		});
		result.typeCheck = typeCheckResult.status;
		if (typeCheckResult.error) result.errors.push(typeCheckResult.error);
	}

	// Step 4: Tests
	const testCmd = options.test ?? pkgInfo.test;
	if (testCmd === false || !pkgInfo.hasTests) {
		result.test = "skip";
	} else {
		const cmd = testCmd ?? "bun test";
		const testResult = await runStep("test", async () => {
			await runConfiguredCommands(cmd, packageDir);
		});
		result.test = testResult.status;
		if (testResult.error) result.errors.push(testResult.error);
	}

	result.duration = Date.now() - start;
	return result;
}
