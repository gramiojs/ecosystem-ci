import type { PackageInfo } from "./types.ts";

export const packages: Record<string, PackageInfo> = {
	// ── Layer 0: Foundation (no @gramio/* deps) ──────────────────────
	"@gramio/types": {
		name: "@gramio/types",
		repo: "gramiojs/types",
		layer: 0,
		deps: [],
		peerDeps: [],
		build: "bun run generate",
		typeCheck: false,
		test: false,
		hasTests: false,
	},
	"@gramio/composer": {
		name: "@gramio/composer",
		repo: "gramiojs/composer",
		layer: 0,
		deps: [],
		peerDeps: [],
		hasTests: true,
	},
	"@gramio/callback-data": {
		name: "@gramio/callback-data",
		repo: "gramiojs/callback-data",
		layer: 0,
		deps: [],
		peerDeps: [],
		hasTests: true,
	},
	"@gramio/storage": {
		name: "@gramio/storage",
		repo: "gramiojs/storages",
		dir: "packages/core",
		layer: 0,
		deps: [],
		peerDeps: [],
		hasTests: true,
	},

	// ── Layer 1: Core utilities (depend on @gramio/types) ────────────
	"@gramio/contexts": {
		name: "@gramio/contexts",
		repo: "gramiojs/contexts",
		layer: 1,
		deps: [],
		peerDeps: ["@gramio/types"],
		hasTests: true,
	},
	"@gramio/format": {
		name: "@gramio/format",
		repo: "gramiojs/format",
		layer: 1,
		deps: ["@gramio/types"],
		peerDeps: [],
		hasTests: true,
	},
	"@gramio/keyboards": {
		name: "@gramio/keyboards",
		repo: "gramiojs/keyboards",
		layer: 1,
		deps: ["@gramio/types"],
		peerDeps: [],
		hasTests: true,
	},
	"@gramio/files": {
		name: "@gramio/files",
		repo: "gramiojs/files",
		layer: 1,
		deps: ["@gramio/types"],
		peerDeps: [],
		hasTests: true,
	},

	// ── Layer 2: Main framework ──────────────────────────────────────
	gramio: {
		name: "gramio",
		repo: "gramiojs/gramio",
		layer: 2,
		deps: [
			"@gramio/types",
			"@gramio/contexts",
			"@gramio/composer",
			"@gramio/keyboards",
			"@gramio/callback-data",
			"@gramio/format",
			"@gramio/files",
		],
		peerDeps: [],
		hasTests: true,
	},

	// ── Layer 3: Plugins (peer dep on gramio) ────────────────────────
	"@gramio/test": {
		name: "@gramio/test",
		repo: "gramiojs/test",
		layer: 3,
		deps: [],
		peerDeps: ["gramio", "@gramio/types"],
		hasTests: true,
	},
	"@gramio/scenes": {
		name: "@gramio/scenes",
		repo: "gramiojs/scenes",
		layer: 3,
		deps: ["@gramio/storage"],
		peerDeps: ["gramio"],
		hasTests: true,
	},
	"@gramio/session": {
		name: "@gramio/session",
		repo: "gramiojs/session",
		layer: 3,
		deps: ["@gramio/storage"],
		peerDeps: ["gramio"],
		hasTests: true,
	},
	"@gramio/i18n": {
		name: "@gramio/i18n",
		repo: "gramiojs/i18n",
		layer: 3,
		deps: [],
		peerDeps: ["gramio"],
		hasTests: true,
	},
	"@gramio/auto-answer-callback-query": {
		name: "@gramio/auto-answer-callback-query",
		repo: "gramiojs/auto-answer-callback-query",
		layer: 3,
		deps: [],
		peerDeps: ["gramio"],
		hasTests: true,
	},
	"@gramio/devtools": {
		name: "@gramio/devtools",
		repo: "gramiojs/devtools",
		layer: 3,
		deps: [],
		peerDeps: ["gramio"],
		hasTests: false,
		test: false,
	},
	"@gramio/posthog": {
		name: "@gramio/posthog",
		repo: "gramiojs/posthog",
		layer: 3,
		deps: [],
		peerDeps: ["gramio"],
		hasTests: false,
		test: false,
	},
	"@gramio/jsx": {
		name: "@gramio/jsx",
		repo: "gramiojs/jsx",
		layer: 3,
		deps: ["@gramio/types"],
		peerDeps: ["gramio"],
		hasTests: false,
		test: false,
	},
	"@gramio/views": {
		name: "@gramio/views",
		repo: "gramiojs/views",
		layer: 3,
		deps: [],
		peerDeps: ["gramio"],
		hasTests: true,
	},

	// ── Layer 4: Storage backends ────────────────────────────────────
	"@gramio/storage-redis": {
		name: "@gramio/storage-redis",
		repo: "gramiojs/storages",
		dir: "packages/redis",
		layer: 4,
		deps: ["@gramio/storage"],
		peerDeps: [],
		hasTests: true,
	},
	"@gramio/storage-sqlite": {
		name: "@gramio/storage-sqlite",
		repo: "gramiojs/storages",
		dir: "packages/sqlite",
		layer: 4,
		deps: ["@gramio/storage"],
		peerDeps: [],
		hasTests: true,
	},
	"@gramio/storage-cloudflare": {
		name: "@gramio/storage-cloudflare",
		repo: "gramiojs/storages",
		dir: "packages/cloudflare",
		layer: 4,
		deps: ["@gramio/storage"],
		peerDeps: [],
		hasTests: true,
	},
};

/**
 * Given a package name, returns all packages that directly or transitively
 * depend on it, sorted by layer (bottom-up).
 */
export function resolveDownstream(pkg: string): PackageInfo[] {
	const downstream = new Set<string>();
	const queue = [pkg];

	while (queue.length > 0) {
		const current = queue.shift()!;
		for (const [name, info] of Object.entries(packages)) {
			if (downstream.has(name)) continue;
			if (info.deps.includes(current) || info.peerDeps.includes(current)) {
				downstream.add(name);
				queue.push(name);
			}
		}
	}

	return [...downstream]
		.map((name) => packages[name])
		.sort((a, b) => a.layer - b.layer);
}

/**
 * Group packages by layer number, sorted ascending.
 */
export function groupByLayer(
	pkgs: PackageInfo[],
): Map<number, PackageInfo[]> {
	const grouped = new Map<number, PackageInfo[]>();
	for (const pkg of pkgs) {
		const layer = grouped.get(pkg.layer) ?? [];
		layer.push(pkg);
		grouped.set(pkg.layer, layer);
	}
	return new Map([...grouped.entries()].sort(([a], [b]) => a - b));
}

/**
 * Get all packages as an array, sorted by layer.
 */
export function allPackages(): PackageInfo[] {
	return Object.values(packages).sort((a, b) => a.layer - b.layer);
}
