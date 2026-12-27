# Contributing

Thanks for helping improve HelixHub. Please keep scientific claims reproducible and preserve the distinction between deterministic computation, model predictions and experimental evidence.

## Before opening a pull request

- Open an issue for substantial changes.
- Add tests for behavior changes and security boundaries.
- Run API and SDK tests, plus web lint/build where relevant.
- Include dataset provenance and checksums for benchmark changes.
- Do not commit API keys, datasets with unclear licenses, model weights or user data.
- Update docs and changelog when public behavior changes.

## Local checks

```bash
python -m pip install -e packages/helix-py -e 'apps/api[dev]'
pytest packages/helix-py/tests apps/api/tests
```

For the web app, use the package manager and scripts documented in `apps/web/package.json`.
