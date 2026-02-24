#!/usr/bin/env node
/**
 * dhtest - Test Deephaven server connectivity
 *
 * Usage:
 *   node dhtest.mjs <serverUrl>         Check if server is responding
 *   node dhtest.mjs -d <serverUrl>      Download and show preview
 *   node dhtest.mjs -d <serverUrl> -o <file>  Download and save to file
 *
 * Run with --help for full options and documentation.
 */
import http from 'http';
import https from 'https';
import { writeFile } from 'fs/promises';

export const SERVER_STATUS_CHECK_TIMEOUT = 3000;

main();

/**
 * Main CLI entry point
 */
async function main() {
  const args = process.argv.slice(2);

  // Handle --help flag
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  // Check for --download flag
  const downloadMode = args.includes('--download') || args.includes('-d');

  // Get output file path if specified
  const outputIndex = args.findIndex(
    (arg) => arg === '-o' || arg === '--output',
  );
  const outputFile = outputIndex !== -1 ? args[outputIndex + 1] : null;

  // Get URL from args (skip flags and their values)
  const serverUrlArg = args.find(
    (arg) => !arg.startsWith('-') && arg !== outputFile,
  );

  if (!serverUrlArg) {
    console.error('Error: URL is required\n');
    printHelp();
    process.exit(1);
  }

  let url;
  try {
    url = new URL(serverUrlArg);
  } catch (err) {
    console.error(`Error: Invalid URL "${serverUrlArg}"`);
    console.error(err.message);
    process.exit(1);
  }

  try {
    const irisapiUrl = new URL('irisapi/irisapi.nocache.js', url.toString());

    if (downloadMode) {
      // Download mode
      console.log(`Downloading from: ${irisapiUrl.toString()}`);
      const content = await downloadFromURL(irisapiUrl);
      console.log(`✓ Download successful (${content.length} bytes)`);

      if (outputFile) {
        await writeFile(outputFile, content, 'utf8');
        console.log(`✓ Saved to: ${outputFile}`);
      } else {
        console.log('\nContent preview:');
        console.log(
          content.substring(0, 200) + (content.length > 200 ? '...' : ''),
        );
      }
      process.exit(0);
    } else {
      // Status check mode (default)
      const result = await hasStatusCode(irisapiUrl, [200, 204]);

      if (result) {
        console.log(`✓ Server status check OK: ${url.toString()}`);
        process.exit(0);
      } else {
        console.error(`✗ Server status check FAILED: ${url.toString()}`);
        process.exit(1);
      }
    }
  } catch (err) {
    console.error(`Error: ${err.message || err}`);
    process.exit(1);
  }
}

/**
 * Print CLI usage help
 */
function printHelp() {
  console.log(
    `
Usage: node dhtest.mjs [options] <serverUrl>

Check if a Deephaven server is responding correctly or download content from a URL.

Arguments:
  serverUrl    The server URL to check or download from

Options:
  -h, --help       Show this help message
  -d, --download   Download and display content from the URL
  -o, --output     Save downloaded content to file (use with -d)

Examples:
  # Check server status
  node dhtest.mjs https://example.com:8000/
  node dhtest.mjs https://server.example.com:8123/
  
  # Download and show preview
  node dhtest.mjs -d https://example.com:8000/
  
  # Download and save to file
  node dhtest.mjs -d https://example.com:8000/ -o irisapi.js
  node dhtest.mjs --download https://server.example.com:8123/ --output output.js

Exit Codes:
  0    Server is responding correctly
  1    Server check failed or error occurred

VS Code Extension:
  If you are using this script to troubleshoot the Deephaven VS Code extension,
  you will want to use a version of Node.js comparable to the one used by your
  version of VS Code.

  Node.js 22.x should work fine for most cases.

  For exact version matching (if testing edge cases):
    VS Code 1.109 (Jan 2026)  → Electron 39.3.0 → Node.js 22.21.1
    VS Code 1.108 (Dec 2025)  → Electron 39.2.7 → Node.js 22.21.1
    VS Code 1.107 (Nov 2025)  → Electron 39.2.3 → Node.js 22.21.1
    VS Code 1.106 (Oct 2025)  → Electron 37.7.0 → Node.js 22.20.0
    VS Code 1.105 (Sep 2025)  → Electron 37.6.0 → Node.js 22.19.0

  You can also check your VS Code version:
    Mac:            Code → About Visual Studio Code
    Windows/Linux:  Help → About
`.trim(),
  );
}

/**
 * Require a JS module from a URL. Loads the module in memory and returns its exports
 * Copy / modified from https://github.com/deephaven/deephaven.io/blob/main/tools/run-examples/includeAPI.mjs
 *
 * @param {URL} url The URL with protocol to require from. Supports http or https
 * @param {number} [retries=10] The number of retries on failure
 * @param {number} [retryDelay=1000] The delay between retries in milliseconds
 * @param {{ error: (...args: unknown[]) => void }} [logger=console] An optional logger object. Defaults to `console`
 * @returns {Promise<string>} Promise which resolves to the module's exports
 */
export async function downloadFromURL(
  url,
  retries = 10,
  retryDelay = 1000,
  logger = console,
) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);

    /** @type {typeof http | typeof https} */
    let transporter;
    if (urlObj.protocol === 'http:') {
      transporter = http;
    } else if (urlObj.protocol === 'https:') {
      transporter = https;
    } else {
      reject(
        new Error(
          `Only http: and https: protocols are supported. Received ${urlObj.protocol}`,
        ),
      );
      return;
    }

    transporter
      .get(url, { timeout: 5000 }, (res) => {
        let file = '';
        res.on('data', (d) => {
          file += d;
        });

        res.on('end', async () => {
          if (res.statusCode === 404) {
            reject(new HttpError(404, `File not found: "${url}"`));
            return;
          }

          resolve(file);
        });
      })
      .on('timeout', () => {
        logger.error('Failed download of url:', url);
        reject();
      })
      .on('error', (e) => {
        if (retries > 0) {
          logger.error('Retrying url:', url);
          setTimeout(
            () =>
              downloadFromURL(url, retries - 1, retryDelay, logger).then(
                resolve,
                reject,
              ),
            retryDelay,
          );
        } else {
          logger.error(
            `Hit retry limit. Stopping attempted include from ${url} with error`,
          );
          logger.error(e);
          reject(e);
        }
      });
  });
}

/**
 * Check if a given url returns an expected status code.
 * @param {URL} url The URL to check
 * @param {number[]} statusCodes The expected status codes
 * @param {{ error: (...args: unknown[]) => void }} logger An optional logger object. Defaults to `console`
 * @returns {Promise<boolean>} Promise which resolves to true if the status code matches, false otherwise
 */
async function hasStatusCode(url, statusCodes, logger = console) {
  return new Promise((resolve) => {
    const transporter = url.protocol === 'http:' ? http : https;

    const request = transporter
      .request(
        url,
        // Using OPTIONS method to avoid downloading the entire file. Could also
        // use HEAD, but the response seems slightly smaller for OPTIONS.
        { method: 'OPTIONS', timeout: SERVER_STATUS_CHECK_TIMEOUT },
        /** @param {import('http').IncomingMessage} res */
        (res) => {
          const includesStatusCode = statusCodes.includes(res.statusCode);

          if (!includesStatusCode) {
            logger.debug(
              `Received status code ${
                res.statusCode
              } from ${url}, expected one of ${statusCodes.join(', ')}`,
            );
          }

          removeListenersAndResolve(includesStatusCode);
        },
      )
      .on('timeout', () => {
        removeListenersAndResolve(false);
      })
      .on('error', (err) => {
        // Expected errors for non-existing / stopped servers.
        const isServerStoppedError = isAggregateError(err, 'ECONNREFUSED');
        const isServerNotFoundError = hasErrorCode(err, 'ENOTFOUND');

        if (!isServerStoppedError && !isServerNotFoundError) {
          logger.error('Error when checking:', url.toString(), err);
        }

        removeListenersAndResolve(false);
      })
      .end();

    /**
     * Any time we resolve the Promise, remove listeners to avoid handling
     * additional events and destroy the request stream to avoid any additional
     * processing.
     * @param {boolean} value
     * @returns {void}
     */
    function removeListenersAndResolve(value) {
      request.removeAllListeners();
      request.destroy();

      resolve(value);
    }
  });
}

/**
 * Return true if given error has a code:string prop. Optionally check if the
 * code matches a given value.
 * @param {unknown} err Error to check
 * @param {string} [code] Optional code to check
 * @returns {boolean}
 */
function hasErrorCode(err, code) {
  if (
    err != null &&
    typeof err === 'object' &&
    'code' in err &&
    typeof err.code === 'string'
  ) {
    return code == null || err.code === code;
  }

  return false;
}

/**
 * Returns true if the given error is an AggregateError. Optionally checks if
 * a given code matches the error's code.
 * @param {unknown} err Error to check
 * @param {string} [code] Optional code to check
 * @returns {boolean}
 */
function isAggregateError(err, code) {
  return hasErrorCode(err, code) && String(err) === 'AggregateError';
}
