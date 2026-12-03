import { dirname, resolve } from 'node:path';
import { Decrypter, Encrypter } from 'age-encryption';
import { configFile } from './configFile';
import { findRecipients } from './keyringFile';
import { askPrivateKey } from './prompt';
import { readFile, writeFile } from './readWrite';

const header = '-----BEGIN AGE ENCRYPTED FILE-----';
const footer = '-----END AGE ENCRYPTED FILE-----';

let recipientsAlreadyCommunicated = false;

// A recipient is post-quantum when its public key has a hybrid ML-KEM part.
export function isPostQuantumRecipient(publicKey: string): boolean {
  return publicKey.startsWith('age1pq1') || publicKey.startsWith('age1tagpq1');
}

// Reads one or more private keys from a text.
// The text can contain one key on each line, as the private key file does.
// Lines that start with "#" are comments.
export function parseIdentities(raw: string): string[] {
  const identities = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .flatMap((line) => line.split(/[\s,]+/))
    .filter((identity) => identity !== '');

  if (identities.length === 0) {
    throw new Error('No private key found.');
  }

  return identities;
}

export async function encryptMessage(message: string): Promise<string> {
  const encrypter = new Encrypter();
  const recipients = await findRecipients();

  if (!recipientsAlreadyCommunicated) {
    recipientsAlreadyCommunicated = true;
    console.log(
      `Encrypting for the following recipients: ${recipients.map((recipient) => recipient.id).join(', ')}`,
    );

    const classicalIds = recipients
      .filter((recipient) => !isPostQuantumRecipient(recipient.publicKey))
      .map((recipient) => recipient.id);

    // One classical recipient is sufficient to remove the post-quantum
    // protection of the file, because each recipient can open the file key.
    if (classicalIds.length > 0) {
      console.error(
        `WARNING: these recipients have a classical X25519 key: ${classicalIds.join(', ')}. The encrypted files are NOT safe from a future quantum computer until each recipient has a post-quantum key (age1pq1...). Create one with "kavo keys:generate".`,
      );
    }
  }

  for (const recipient of recipients) {
    encrypter.addRecipient(recipient.publicKey);
  }

  const base64 = Buffer.from(await encrypter.encrypt(message)).toString(
    'base64',
  );
  const rows = (base64.match(new RegExp(/.{1,64}/, 'g')) || []).join('\n');

  // if the last line is exactly 64 columns, add an extra newline
  let paddedFooter = footer;
  if (rows.length > 0 && rows[rows.length - 1].length === 64) {
    paddedFooter = `\n${footer}`;
  }
  return `${header}\n${rows}\n${paddedFooter}\n`;
}

export async function encryptFile(path: string): Promise<string> {
  const content = readFile(path);
  return await encryptMessage(content);
}

export async function encryptFileAndWrite(path: string): Promise<void> {
  writeFile(`${path}.enc`, await encryptFile(path));
}

export async function decryptFile(path: string, privateKey = askPrivateKey()) {
  const decrypter = new Decrypter();

  // The decrypter tries each key, thus old and new keys can be used together.
  for (const identity of parseIdentities(privateKey)) {
    decrypter.addIdentity(identity);
  }

  const content = readFile(`${path}.enc`);

  const withoutArmor = Buffer.from(
    content.trim().replace(header, '').replace(footer, ''),
    'base64',
  );
  return decrypter.decrypt(withoutArmor, 'text');
}

export async function decryptFileAndWrite(
  path: string,
  privateKey = askPrivateKey(),
) {
  writeFile(path, await decryptFile(path, privateKey));
}

export async function processAndMaybeReEncryptFile(
  path: string,
  privateKey = askPrivateKey(),
  processContent = async (content: string) => content,
): Promise<boolean> {
  const content = await decryptFile(path, privateKey);
  const processedContent = await processContent(content);

  if (content === processedContent) {
    console.log('Secret file not changed.');
    return false;
  }

  writeFile(`${path}.enc`, await encryptMessage(processedContent));

  return true;
}

export async function reEncryptFile(
  path: string,
  privateKey = askPrivateKey(),
): Promise<void> {
  const content = await decryptFile(path, privateKey);
  writeFile(`${path}.enc`, await encryptMessage(content));
}

export async function reEncryptAllFiles(
  privateKey = askPrivateKey(),
): Promise<void> {
  const [config, _, configFilePath] = await configFile();

  for (const file of config.files.map((path) =>
    resolve(dirname(configFilePath), path),
  )) {
    await reEncryptFile(file, privateKey);
  }
}
