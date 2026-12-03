---
"kavo": minor
---

Post-quantum keys. `keys:generate` now creates hybrid ML-KEM-768 + X25519 keys (`age1pq1...`). The private key file can hold more than one key, thus old and new keys work together during a migration, and `keys:generate` adds the new key to an existing file. kavo prints a warning when it encrypts for a classical X25519 recipient. See "Post-quantum keys" in the README for the migration steps.
