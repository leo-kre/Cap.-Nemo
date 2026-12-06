// Derived from data-goblin/claude-code-filetree@ed9ef590ccbe types/base64.d.ts (MIT).
interface Uint8Array {
  toBase64(): string
}

interface Uint8ArrayConstructor {
  fromBase64(base64: string): Uint8Array
}
