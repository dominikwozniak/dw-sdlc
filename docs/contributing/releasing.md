# Releasing

The two plugins and the `dw-sdlc` package each carry a version of their own. A release of the package
bumps the `sdlc` plugin, which carries it; no other release bumps another. Where they meet, the doctor
names a drift.

## Releasing the plugin

`plugins/sdlc/.claude-plugin/plugin.json` and its entry in `.claude-plugin/marketplace.json` carry
one version, and `claude plugin update` refreshes an installed copy by that version only. A change
to any part of the plugin ships when both files are bumped in a `chore: release sdlc x.y.z` commit of
the same pull request as the change, so the change and its version merge together. Installs from a clone
see the change in the next session without a bump.

A change to the package needs no such commit. `plugins/sdlc/dw-sdlc` links the package, so a package
release is a plugin change too: the version pull request bumps the plugin with it, as
[From a changeset to npm](#from-a-changeset-to-npm) says.

`sdlc-sessions` releases the same way, on a version of its own, in a `chore: release sdlc-sessions x.y.z`
commit. A pull request that changes both plugins bumps both in one commit, `chore: release sdlc x.y.z and
sdlc-sessions x.y.z`.

| doctor line | names                                                                        |
| ----------- | ---------------------------------------------------------------------------- |
| `package`   | a drift between the `dw-sdlc` the plugin links and the one a repository pins |
| `bin`       | another `dw-sdlc` ahead of the plugin's on `PATH`, such as a global install  |

## Releasing the package

### What ships

The `dw-sdlc` package goes to npm as JavaScript. Its source is TypeScript, and Node refuses to strip
types from a file under `node_modules`, so `pnpm pack` runs the package's `prepack`: `tsc` emits
`dist/` from `packages/dw-sdlc/tsconfig.build.json`.

- The manifest's `bin` and `exports` name the source, so this repository's workspace link runs it as
  written. Their twins under `publishConfig` name `dist/`, and pnpm writes those into the packed manifest.
- `files` ships `dist/`, `config/` with the schemas, and `templates/` with the Router the setup writes.
  pnpm adds the package's `README.md` and its MIT `LICENSE` unasked.
- The package has no runtime dependency.
- `test/pack.test.ts` packs it, installs the tarball into a throwaway repository and runs `dw-sdlc gate`
  from that repository's `node_modules`.

### From a changeset to npm

A change to the package carries a changeset: `pnpm changeset` writes one under `.changeset/`, with
the bump and the line the changelog gets. CI fails a pull request that changes
`packages/dw-sdlc/{src,config,templates}` and adds none. On a push to `main` that touches `.changeset/` or the
package's `package.json`, `.github/workflows/release.yaml` picks one of two modes:

- **version**, while a changeset is pending: it opens or updates the
  `chore(release): version packages` pull request. `pnpm release:version` bumps the version, writes
  and formats `CHANGELOG.md` and deletes the changesets. `plugins/release-version.ts` then bumps the
  `sdlc` plugin, in both files, by the level the package moved: patch, minor or major. GitHub opens it only when Settings → Actions →
  General allows GitHub Actions to create pull requests.
- **publish**, when npm lacks the version on `main`, which is what merging the version pull request
  makes true: one job runs `pnpm check` and packs the tarball with no secret in reach; the next
  publishes it, pushes the `dw-sdlc@x.y.z` tag and creates the GitHub release.

Merging the version pull request is the decision to release. A publish that fails runs again by hand,
`gh workflow run release.yaml`, and only from `main`.

### Trusted publishing

The publish job signs in to npm by trusted publishing alone. No secret and no `.npmrc` exist.

- pnpm exchanges the job's OIDC token, from its `id-token: write`, for a token scoped to the package.
- npm accepts the exchange because the package's settings on npmjs.com hold a saved trusted publisher:
  `dominikwozniak/dw-sdlc`, the workflow `release.yaml`, no environment, and `npm publish` allowed
  beside `npm stage publish`. `pnpm publish`, which `changeset publish` runs, names `npm publish` in its
  request.
- The version goes live about a minute later, with no approval, and its `_npmUser` names GitHub Actions
  as the trusted publisher.
- With no trusted publisher saved, a publish fails with `E404: 404 Not Found` and no reason in the log:
  pnpm warns why it skipped OIDC, and changesets drops that warning.

What the releases showed is in the [research notes](../research/gate/toolchain.md#npm-publishing).

### Provenance and trust

npm attests provenance only for a build from a public repository. The workflow leaves pnpm's
`provenance` setting unset and trusted publishing decides, so a version published from here carries
provenance; the versions up to 0.17.0 carry none, as they were built from a private repository.

Trust evidence only grows from one version to the next: a consumer on `trustPolicy: no-downgrade`
refuses a version that carries less than an earlier one, so no version after 0.1.0 goes out on an
access token. What a consumer does about the release age is in the
[package README](../../packages/dw-sdlc/README.md#install), and why the Gate runs from a pinned package
is [ADR 0008](../adr/0008-gate-runs-from-a-pinned-package-plugin-adapts.md).
