# Renovate-owned Medusa compatibility updates

Approved 26 November 2026. The existing `medusa-renovate` writer (user 85)
has project-only Developer access; protected main remains Maintainer-only.
The central `medusa/renovate` runner must activate this repository only after
this policy merges. No merge-broker or deployment permission is granted.

The policy denies all updates except the existing Medusa development and peer
dependencies at reviewed 2.23.1 and UI 4.3.1. Both dependency sections move in
one manual-review group. Public releases require a known timestamp and 25 hours
of release age. No lockfile maintenance, scripts or other package lanes are
introduced. Renovate owns every manifest and lockfile version change.

The bot MR must pass the native plugin build, typecheck, tests and release gates.
Inspect exact peers and package contents, then qualify the installed release in
the consuming Medusa/Admin graph. A green source pipeline alone does not prove
browser or provider acceptance. No real mail, analytics or marketing calls are
authorized by onboarding. Existing consent and provider gates remain required.

`chore(deps)` dependency commits publish a patch through the existing
semantic-release policy after reviewed merge. This onboarding commit uses
`ci(renovate)` and does not cut a package release. Do not hand-edit versions or
release notes; GitHub mirroring and public publication retain their existing
gates. Future target versions require review of this narrow allowlist.
