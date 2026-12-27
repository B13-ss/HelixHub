# Python SDK PyPI release

The current distribution name is **`helix-py`** (import name: `helix`). The repository change prepares version `0.3.0`; it does not publish the package or guarantee that the name is currently available on PyPI.

## Before publishing

1. Check the `helix-py` project name and ownership on PyPI. Do not rename to `helixhub` without checking name availability and compatibility first.
2. Run the SDK test suite and build the wheel locally:
   ```bash
   python -m pip install --upgrade build twine
   python -m build packages/helix-py
   python -m twine check packages/helix-py/dist/*
   ```
3. Create a PyPI project and configure Trusted Publishing for:
   - Owner: `B13-ss`
   - Repository: `HelixHub`
   - Workflow: `Publish Python SDK`
   - Environment: `pypi`
4. Create the GitHub environment named `pypi` if it does not exist.
5. Review the exact commit and version, then push a tag such as `helix-py-v0.3.0`.
6. Verify the release on PyPI and test a clean installation in a fresh environment.

Never commit a PyPI API token. The workflow uses OpenID Connect Trusted Publishing and requests `id-token: write` only for the publishing job.
