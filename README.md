# Deephaven NodeJS Connection Tester

CLI tool for testing Deephaven server connectivity from NodeJS applications. It uses the same methodology as the Deephaven VS Code extension for identifying a running server and downloading the respective JS API.

## Installation

Requires Node.js (see [NodeJS Versions](#nodejs-versions) section). No npm packages or other dependencies required.

## Usage

Run with `--help` to see all available options:

```bash
node dhtest.mjs --help
```

## NodeJS Versions

For troubleshooting VS Code extension issues, it should usually be fine to run Node 22.x.

In rare cases, you may want to explicitly pair the NodeJS version with the version bundled with your VS Code version.

| VS Code Version  | Node.js Version |
| ---------------- | --------------- |
| 1.109 (Jan 2026) | 22.21.1         |
| 1.108 (Dec 2025) | 22.21.1         |
| 1.107 (Nov 2025) | 22.21.1         |
| 1.106 (Oct 2025) | 22.20.0         |
| 1.105 (Sep 2025) | 22.19.0         |

Or you can check your version: **Mac**: Code → About Visual Studio Code | **Windows/Linux**: Help → About

## How It Works

- **Status Check**: OPTIONS request to `<serverUrl>/irisapi/irisapi.nocache.js` (expects 200/204)
- **Download**: GET request to download file with automatic retry on failure
