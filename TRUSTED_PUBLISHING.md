# npm trusted publishing rollout

GramIO packages publish to npm from GitHub Actions with short-lived OIDC
credentials. Release workflows must not use `NPM_TOKEN`, `NODE_AUTH_TOKEN`,
`NPM_CONFIG_TOKEN`, or `bun publish`.

The workflow contract follows the
[npm trusted publishers documentation](https://docs.npmjs.com/trusted-publishers):

- GitHub-hosted `ubuntu-latest` runner;
- `permissions.id-token: write`;
- `actions/setup-node@v6` with Node 24, the npm registry URL, and release-build
  package-manager caching disabled;
- `npm publish`, which automatically exchanges the GitHub OIDC identity and
  generates provenance for public packages in public repositories;
- a `repository.url` in the published `package.json` that exactly matches the
  GitHub repository.

## npmjs.com configuration

Create one trusted publisher per package under **Package settings → Trusted
Publisher → GitHub Actions**. Use these common values:

- Organization or user: `gramiojs`
- Workflow filename: `publish.yml`
- Environment name: leave empty
- Allowed actions: `npm publish`

Only the repository field changes:

| Package | Repository | State |
| --- | --- | --- |
| `@gramio/types` | `types` | Ready |
| `@gramio/composer` | `composer` | Ready |
| `@gramio/callback-data` | `callback-data` | Ready |
| `@gramio/contexts` | `contexts` | Ready |
| `@gramio/format` | `format` | Ready |
| `@gramio/keyboards` | `keyboards` | Ready |
| `@gramio/files` | `files` | Ready |
| `wrappergram` | `wrappergram` | Ready |
| `@gramio/tdlight` | `tdlight` | Ready |
| `gramio` | `gramio` | Ready |
| `@gramio/test` | `test` | Ready |
| `@gramio/scenes` | `scenes` | Ready |
| `@gramio/session` | `session` | Ready |
| `@gramio/i18n` | `i18n` | Ready |
| `@gramio/auto-answer-callback-query` | `auto-answer-callback-query` | Ready |
| `@gramio/onboarding` | `onboarding` | Ready |
| `@gramio/rate-limit` | `rate-limiter` | Ready |
| `@gramio/posthog` | `posthog` | Ready |
| `@gramio/jsx` | `jsx` | Ready |
| `@gramio/views` | `views` | Ready |
| `@gramio/dialogs` | `dialogs` | Ready |
| `@gramio/schema-parser` | `schema-parser` | Ready |
| `create-gramio` | `create-gramio` | Ready |
| `@gramio/fleet` | `fleet` | Blocked: the npm package and GitHub repository do not exist yet |

`@gramio/types` has one npm publisher identity: `publish.yml`. The scheduled
`update-types.yml` workflow generates and commits new declarations, then
dispatches `publish.yml`. This is required because npm permits only one trusted
publisher configuration per package.

## Cutover procedure

1. Merge the workflow and `repository.url` changes before configuring npm.
2. Configure the trusted publisher for `@gramio/types` and run `publish.yml` for
   `10.3.1`.
3. Verify the same version and declaration set on npm and JSR, and verify the
   npm package displays provenance.
4. Configure and release the remaining packages layer by layer.
5. After every package has completed one OIDC publish, set **Publishing
   access** to **Require two-factor authentication and disallow tokens**.
6. Revoke the old npm automation token and remove `NPM_TOKEN` from GitHub
   organization and repository secrets.

Do not remove token access before the first successful OIDC publish. npm does
not validate trusted publisher settings when they are saved, so repository and
workflow names are only proven correct by a real release.

`@gramio/fleet` needs a one-time bootstrap: create `gramiojs/fleet`, publish the
initial package with an authorized maintainer session, then configure its
trusted publisher and switch publishing access to disallow tokens.

## Failure behavior

Registry and GitHub release steps are fail-fast. In particular,
`@gramio/types` must publish successfully to JSR and npm before its GitHub
release is created. Do not add `continue-on-error` to a registry publication
step: that previously allowed a green workflow and GitHub release while npm was
still on an older version.
