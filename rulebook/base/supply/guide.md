# Supply chain and release

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the supply part. It follows a dependency from the day it is chosen to the day a release that holds it is published. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A program ships other people's code and is itself shipped to other people. The rules of this part cover lockfiles, provenance, secrets, licences, version bumps, releases and CI workflow hygiene.

## 1. Taking a dependency

Each concern must have exactly one owner that may be imported, chosen in a data file. The alternatives must be banned by name, and the failure message must say what to import instead. Each shipped binary must declare the internal packages and external modules it may link. A test must check this per binary with an allow list that only shrinks, and the count of linked modules must only fall.

A new dependency may be asked to carry a justification in its pull request, signed off by someone other than its author; a newer version of one already there does not count. The standard library may be preferred to a new dependency or a home-made helper, and a change may name the maintained tools it surveyed before writing a part that one of them already does well.

## 2. Installing

Direct code dependencies must use exact versions, with ranges allowed only for peers. The rule must be read to cover code dependencies and to leave alone the images a program writes into a stack it deploys. A package must not run an install script unless a reasoned allow list names it.

There must be no phantom imports. The lock must hold exactly the declared direct dependencies, a binary run by name must be a declared dependency, and in a workspace each package declares exactly the siblings its import rules allow, checked both ways, with no imported dependency in the root manifest. The toolchain must be at one version in every project, each dependency at one version across a workspace, and siblings linked as workspace dependencies. Each check tool must have one pinned version, run from the pinned install and pass its exit code through; no tool is run through a package runner that could fetch a stranger of the same name.

## 3. What is fetched and copied

The integrity and provenance signatures of every locked package must be verified, and a version with weaker publishing evidence than an earlier one is refused. A program fetched into an image, a tool cache or a build must be pinned by version and verified before use by a signature or a checksum from its publisher, then asked for its version. A verification that cannot run must stop the step.

A part copied between sites must record its source in a header: repository, version, path and hash. In a repository with generators, regenerating must leave no difference, and with no inputs the check reports that it does not apply, with the count.

## 4. Scans

A security static analyser must run, with every exclusion named and reasoned. All SQL must be parameterised, so no SQL text is built from data and identifiers come from a closed list. A child process must start with an argument list and never a shell string with data in it, with an option terminator before data arguments. Security randomness must come from the cryptographic generator, and a secret is compared in constant time.

A scan for known vulnerabilities in dependencies must run in the full gate, over the source for Go and over the lockfile for web. Its result must be read as text, and any known advisory without a dated ignore and a reason must fail.

## 5. Licences

Every installed package must carry a licence on one shared allow list. Weak copyleft must pass only when the package is used unmodified; strong copyleft, unlicensed and unknown licences must fail. The judgement must be exact satisfaction of the list by the licence expression, and an empty tree, a declared dependency that is not installed, a missing licence or text that is no licence identifier must all fail. An exception must be dated, cover one package and one licence, apply only to a development dependency and fail once expired.

Every shared module a program requires must have a licence file, and the check knows whether it is visible to others. The licence and notice files must sit at the repository root, and every artifact that bundles third-party code ships a generated notices file equal to what it bundles.

## 6. Secrets and names

A secret must not be committed. One pinned scanner must run at commit and in the push gate over the whole history, and a finding must be reported by rule, file and line without the value. Configuration must hold a reference to a secret and never its value, and secrets are read through one required schema.

Forbidden names must come from a list kept outside the repository, with its words stored as hashes. Every tracked file, branch name and pushed commit message must be scanned against it, and the check must fail when the list cannot be read. In a public repository every commit's author and committer address must be a no-reply address.

## 7. Bumps

A dependency bump must be its own change: one direct bump per commit, no source file touched, after its cooldown, with the trial counts in the change. Related shared modules must be tagged together, and a package owned separately must have its own versioning.

Consumers that lag behind a shared module must be reported by release, with no fixed window gating them. Each may move when it is ready, and a breaking change must fix every caller that the same owner keeps, in the same change. A shared release must plan who pays for each bump: consumers pay in lockstep, an upgrade comes with a codemod or a list of what changes, and a new shared rule arrives as a minor version with each repository recording its debt first.

A library may count its release time from the last fix merged to its consumers' main branch, give each consumer's bump an owner and log the hand-off.

## 8. Releases

A release must be built from a clean annotated tag on main by one recipe that runs the full gate first and never pushes. An install must be made only from such a build and read the installed version back, and where something is published only the release workflow on the tag may publish it. An undeclared break of an API must refuse the release before the tag is pushed. Every release must have a changelog entry in plain words that a person writes or rewrites.

After the tag build and before publishing, a release step must unpack the archive, run the version and one start test and compare its digest with the one the tests saw. The release workflow must have no conditional and no continue-on-error. The publish job must need every test and build job and run no project code, apart from a service's deploy job running its infrastructure description from the tag. A release must carry a checksum file of every artifact; an inventory of parts, provenance and a signature must be added the day a repository is public, and a container image must be built from a base pinned by digest and run as a user without root rights.

The program must be compiled and vetted on the one machine the gate runs on: at push over the changed packages and those that import them, where that fits the budget, and else once per landing.

The release tier may run from a fresh clone of the tag, with a dry run among its members. A hosted release workflow may map its jobs to the members file, install once, and build each artifact twice from clean copies to compare byte for byte.

## 9. CI workflows

Workflow files must pass a workflow linter and a security audit, with every action pinned to a commit. A CI token must be read-only and limited to the repositories it needs.

