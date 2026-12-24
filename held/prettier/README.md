# The Prettier preset

`base.json` is Prettier's defaults written out, so a new release that moves a default changes nothing here
unseen. At commit the format check reads and never rewrites:

```sh
prettier --config base.json --no-editorconfig --check .
```

`--config` sets aside a repository's own Prettier file, and `--no-editorconfig` its `.editorconfig`. A file
that differs is listed and the exit is 1. Import order is not Prettier's to hold.

`.prettierignore` and `// prettier-ignore` still decide what is checked: review a change to either as one to code.
