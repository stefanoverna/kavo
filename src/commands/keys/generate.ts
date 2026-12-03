import { existsSync } from 'node:fs';
import { generateHybridIdentity, identityToRecipient } from 'age-encryption';
import { boolean, command, flag } from 'cmd-ts';
import {
  confirm,
  privateKeyFilename,
  privateKeyFilePath,
} from '../../utils/prompt';
import { readFile, writeFile } from '../../utils/readWrite';

export default command({
  name: 'keys:generate',
  description:
    'Generates a new pair of post-quantum private and public keys (hybrid ML-KEM-768 + X25519)',
  args: {
    savePrivateKey: flag({
      type: boolean,
      short: 's',
      long: 'save-private-key',
      description: `Should the private key be saved in ~/${privateKeyFilename}?`,
    }),
  },
  handler: async ({ savePrivateKey }) => {
    const privateKey = await generateHybridIdentity();
    const publicKey = await identityToRecipient(privateKey);

    console.log(
      '=== Public key (to be added to keyring, share it with others) ===',
    );
    console.log(publicKey);
    console.log();
    console.log('=== Private key (NEVER SHARE TO ANYONE, KEEP IT SAFE!) ===');
    console.log(privateKey);

    if (!privateKeyFilePath) {
      return;
    }

    if (existsSync(privateKeyFilePath)) {
      // The old keys stay in the file. They are necessary to decrypt the
      // files until those files are encrypted again for the new key.
      if (
        savePrivateKey ||
        confirm(
          `~/${privateKeyFilename} already exists. Do you wish to add the new private key to it? (the old keys stay, they are necessary to decrypt the current files)`,
        )
      ) {
        const current = readFile(privateKeyFilePath).trimEnd();
        writeFile(privateKeyFilePath, `${current}\n${privateKey}\n`, 0o600);
      }
      return;
    }

    if (
      savePrivateKey ||
      confirm(
        `Recommended choice: do you wish to save your private key in ~/${privateKeyFilename}?`,
      )
    ) {
      writeFile(privateKeyFilePath, `${privateKey}\n`, 0o600);
    }
  },
});
