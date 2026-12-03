import assert from 'node:assert';
import { execSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const CLI_PATH = resolve(ROOT_DIR, 'bin/kavo.mjs');

/**
 * Execute kavo CLI command
 */
function kavo(args = '', options = {}) {
  try {
    return execSync(`node ${CLI_PATH} ${args}`, {
      encoding: 'utf-8',
      stdio: 'pipe',
      cwd: options.cwd || ROOT_DIR,
      ...options,
    });
  } catch (error) {
    // For commands that exit with non-zero (like --help), capture output
    return error.stdout || error.stderr;
  }
}

describe('Kavo E2E Tests', () => {
  let testDir;

  beforeEach(() => {
    // Create a temporary directory for each test
    testDir = join(tmpdir(), `kavo-test-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    // Clean up test directory
    if (testDir) {
      rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('CLI Help Commands', () => {
    it('should show main help', () => {
      const output = kavo('--help');
      assert.match(output, /kavo <subcommand>/);
      assert.match(output, /keys:generate/);
      assert.match(output, /files:add/);
    });

    it('should show keys:generate help', () => {
      const output = kavo('keys:generate --help');
      assert.match(output, /Generates a new pair/);
      assert.match(output, /--save-private-key/);
    });
  });

  describe('Key Generation', () => {
    it('should generate valid age key pair', () => {
      const output = kavo('keys:generate');

      // Check for a post-quantum public key
      assert.match(output, /age1pq1[a-z0-9]+/);
      assert.match(output, /Public key/);

      // Check for private key
      assert.match(output, /AGE-SECRET-KEY-PQ-1[A-Z0-9]+/);
      assert.match(output, /Private key/);
      assert.match(output, /NEVER SHARE/);
    });

    it('should generate different keys each time', () => {
      const output1 = kavo('keys:generate');
      const output2 = kavo('keys:generate');

      const key1 = output1.match(/AGE-SECRET-KEY-PQ-1[A-Z0-9]+/)[0];
      const key2 = output2.match(/AGE-SECRET-KEY-PQ-1[A-Z0-9]+/)[0];

      assert.notEqual(key1, key2, 'Generated keys should be unique');
    });
  });

  describe('Encryption/Decryption', () => {
    it('should encrypt and decrypt a file', () => {
      const output = kavo('keys:generate');
      const privateKey = output.match(/AGE-SECRET-KEY-PQ-1[A-Z0-9]+/)[0];
      const publicKey = output.match(/age1pq1[a-z0-9]+/)[0];

      // Create test files
      const configPath = join(testDir, '.kavo.json');
      const keyringPath = join(testDir, '.kavo-keyring.json');
      const secretPath = join(testDir, 'secret.txt');
      const secretContent = 'Hello, this is a secret message!';

      // Write secret file
      writeFileSync(secretPath, secretContent);

      // Create config
      writeFileSync(
        configPath,
        JSON.stringify({
          keyring: pathToFileURL(keyringPath).href,
          recipients: { type: 'all' },
          files: ['secret.txt'],
        }),
      );

      // Create keyring
      writeFileSync(
        keyringPath,
        JSON.stringify({
          publicKeys: { test: publicKey },
        }),
      );

      // Encrypt the file
      kavo('files:add secret.txt', {
        cwd: testDir,
        env: { ...process.env, PRIVATE_KEY: privateKey },
      });

      // Check encrypted file exists
      const encryptedPath = join(testDir, 'secret.txt.enc');
      assert.ok(
        readFileSync(encryptedPath, 'utf-8').includes('AGE ENCRYPTED FILE'),
      );

      // Delete original file
      rmSync(secretPath);

      // Decrypt the file
      kavo('files:decrypt secret.txt', {
        cwd: testDir,
        env: { ...process.env, PRIVATE_KEY: privateKey },
      });

      // Verify decrypted content matches original
      const decryptedContent = readFileSync(secretPath, 'utf-8');
      assert.strictEqual(decryptedContent, secretContent);
    });
  });

  describe('Post-quantum migration', () => {
    // A classical X25519 key pair, as kavo generated before version 0.3.
    const classicalPrivateKey =
      'AGE-SECRET-KEY-1GFPYYSJZGFPYYSJZGFPYYSJZGFPYYSJZGFPYYSJZGFPYYSJZGFPQ4EGAEX';

    function setup(publicKeys) {
      writeFileSync(
        join(testDir, '.kavo.json'),
        JSON.stringify({
          keyring: pathToFileURL(join(testDir, 'keyring.json')).href,
          recipients: { type: 'all' },
          files: ['secret.txt'],
        }),
      );
      writeFileSync(
        join(testDir, 'keyring.json'),
        JSON.stringify({ publicKeys }),
      );
    }

    function run(args, env = {}) {
      return spawnSync('node', [CLI_PATH, ...args], {
        encoding: 'utf-8',
        cwd: testDir,
        env: { ...process.env, HOME: testDir, USERPROFILE: testDir, ...env },
      });
    }

    it('should move a file from a classical key to a post-quantum key', async () => {
      const { identityToRecipient } = await import('age-encryption');
      const classicalPublicKey = await identityToRecipient(classicalPrivateKey);
      const secretPath = join(testDir, 'secret.txt');
      const encryptedPath = join(testDir, 'secret.txt.enc');
      const keyFilePath = join(testDir, '.kavo-privatekey');

      // The file is first encrypted for the classical key only
      writeFileSync(secretPath, 'old secret');
      setup({ test: classicalPublicKey });
      const added = run(['files:add', 'secret.txt']);
      assert.match(added.stderr, /WARNING: these recipients have a classical/);
      assert.match(added.stderr, /test/);
      const classicalSize = readFileSync(encryptedPath).length;

      // The key file holds the old key, then keys:generate adds the new one
      writeFileSync(keyFilePath, classicalPrivateKey);
      const generated = run(['keys:generate', '--save-private-key']);
      const newPrivateKey = generated.stdout.match(
        /AGE-SECRET-KEY-PQ-1[A-Z0-9]+/,
      )[0];
      const newPublicKey = generated.stdout.match(/age1pq1[a-z0-9]+/)[0];
      assert.strictEqual(
        readFileSync(keyFilePath, 'utf-8'),
        `${classicalPrivateKey}\n${newPrivateKey}\n`,
      );

      // The keyring changes to the new key, and the file is encrypted again
      setup({ test: newPublicKey });
      const reencrypted = run(['files:reencrypt']);
      assert.strictEqual(reencrypted.status, 0, reencrypted.stderr);
      assert.doesNotMatch(reencrypted.stderr, /WARNING/);
      assert.ok(readFileSync(encryptedPath).length > classicalSize + 1000);

      // The old key cannot open the file, the new key can
      rmSync(keyFilePath);
      rmSync(secretPath);
      const withOldKey = run(['files:decrypt'], {
        PRIVATE_KEY: classicalPrivateKey,
      });
      assert.notStrictEqual(withOldKey.status, 0);
      const withNewKey = run(['files:decrypt'], { PRIVATE_KEY: newPrivateKey });
      assert.strictEqual(withNewKey.status, 0, withNewKey.stderr);
      assert.strictEqual(readFileSync(secretPath, 'utf-8'), 'old secret');
    });

    it('should warn when classical and post-quantum recipients are mixed', async () => {
      const { identityToRecipient, generateHybridIdentity } = await import(
        'age-encryption'
      );
      writeFileSync(join(testDir, 'secret.txt'), 'secret');
      setup({
        old: await identityToRecipient(classicalPrivateKey),
        new: await identityToRecipient(await generateHybridIdentity()),
      });

      const added = run(['files:add', 'secret.txt']);
      assert.match(
        added.stderr,
        /WARNING: these recipients have a classical X25519 key: old\./,
      );
    });
  });

  describe('Config Initialization', () => {
    it('should initialize a config file', () => {
      const output = kavo('init', {
        cwd: testDir,
      });

      assert.match(output, /Written \.kavo\.json/);

      // Check config file was created
      const configPath = join(testDir, '.kavo.json');
      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      assert.strictEqual(typeof config.keyring, 'string');
      assert.ok(Array.isArray(config.files));
    });
  });
});
