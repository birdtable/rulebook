# unit-files

Reads a project's service-manager files (systemd `.service`, launchd `.plist`) at the place each entry's `files`
names.

- `restart`: a systemd restart after a clean exit, or one with no `RestartSec=`, `StartLimitBurst=` or
  `StartLimitIntervalSec=`.
- `keep-alive`: a launchd `KeepAlive` that restarts after a clean exit: `true`, or a dictionary with
  `SuccessfulExit` true, `Crashed` false, `OtherJobEnabled` or `PathState`.
- `ready`: a systemd service of `Type=simple`, `exec` or `idle`. The rule asks a daemon for `Type=notify`, also where the unit
  starts a program that cannot
  notify.

- `image`: a `FROM` whose base is not pinned by digest, or a last stage with no `USER` other than root, at the
  Dockerfiles `files` names. A base named by an `ARG` is reported; a user that a base image sets is not seen.
- `well-formed`: a unit line systemd would ignore, or a property list that is not one.
- `templated`: a service-manager file outside the place `unit-templates` (a test's `testdata/` is left out).
- `identity`: a service that runs as root.
- `sandbox`: a systemd service with no sandbox key.
- `trust-line`: no heading with the word trust in the place `daemon-notes`, or nothing written under it.
- `socket`: a daemon with no socket and no file of the place `resident-decision` that names it.

A form the reader does not know is not judged.

Not read: drop-ins, a value a template fills, launchd's own limits, and that a test proves the readiness signal
follows the listen. A binary plist and a `.service` file with no section are not judged.

`identity` passes, though they run as root: a launchd daemon with no `UserName`, and a system service with no `User=`
that anything but `multi-user.target` wants.
