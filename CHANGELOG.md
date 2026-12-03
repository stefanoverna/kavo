# kavo

## 0.3.0

### Minor Changes

- e180f80: Post-quantum keys. `keys:generate` now creates hybrid ML-KEM-768 + X25519 keys (`age1pq1...`). The private key file can hold more than one key, thus old and new keys work together during a migration, and `keys:generate` adds the new key to an existing file. kavo prints a warning when it encrypts for a classical X25519 recipient. See "Post-quantum keys" in the README for the migration steps.

## 0.2.20

### Patch Changes

- 27d440a: Update all dependencies (valibot 1.x, cmd-ts 0.15, ignore 7, dotenv 17, open-editor 6) to fix security advisories. Node.js 22.11 or newer is now required.

## 0.2.19

### Patch Changes

- Add support for `file://` URLs in the keyring loader
- Update `age-encryption` to 0.3.0 and require Node.js 20.19 or newer
- Add end-to-end tests and a GitHub Actions CI workflow

## 0.2.18

### Patch Changes

- Bug fix

## 0.2.17

### Patch Changes

- Add the `-e` option to `files:decrypt`

## 0.2.16

### Patch Changes

- Rename the package from `caveau` to `kavo`

## 0.2.13

### Patch Changes

- Print the recipients of each encrypted file

## 0.2.11

### Patch Changes

- Add teams to the keyring

## 0.2.9

### Patch Changes

- Save the private key file with restricted permissions

## 0.2.8

### Patch Changes

- Check that encrypted files are listed in `.gitignore`

## 0.2.7

### Patch Changes

- Improve command output

## 0.2.6

### Patch Changes

- Add the `--stdout` option to `files:decrypt`

## 0.2.1

### Patch Changes

- Add the `keys:generate` command

## 0.2.0

### Minor Changes

- First release
