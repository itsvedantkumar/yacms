# 0015. The same files are checked once

Date: 2027-01-01. Status: accepted. Narrows what [0001](0001-stack-and-design.md) says about the deploy gate.

## Context

A release took about nine minutes on Vercel, and seven of them were tests. Every release repeated the checks that the pull request's own build had just passed, mostly on exactly the same files. On Vercel's two cores the tests also ran one file at a time.

## Decision

- **A release skips the checks only when they have passed on the same files.** `scripts/verify.ts` takes the pull request's number from the commit title, compares Git's fingerprint of all files, and asks GitHub whether Vercel finished that pull request's last build.
- **Every doubt runs the checks:** files that differ or are in no commit, no number, another answer, no answer.
- **Two test files at once.** Within one file, the key of the same password is made once, by the real scrypt at its real cost.
- **`tsc` and `next build` share one type cache**, which Vercel keeps between builds.

## Rejected

- **A store on Vercel with the fingerprints of files that passed:** it would also work for private copies, but adds a package and a store for every clinic.
- **Vercel's Remote Cache:** a release never reads what a branch has stored.
- **Vercel's own checks:** the free minutes of a month last for few runs.
- **GitHub Actions:** switched off in the template's repository for now.
- **Cheaper password hashing in tests:** they would no longer test what runs for real.

## Consequences

- The first release built this way took 54 seconds instead of about 540, and its pull request's build 204 instead of 474.
- A private copy runs every check on every release, because GitHub does not show it without a login.
- GitHub answers only a limited number of questions per hour without a login. When it refuses, the release runs every check and takes as long as a pull request's build.
- A pull request that is behind `main` when it is merged gets the full checks at its release.
- To go back, let `vercel-build` start with `npm run check` again.
