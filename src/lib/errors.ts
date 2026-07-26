export class ProviderCollisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderCollisionError';
    // Restore prototype chain
    Object.setPrototypeOf(this, ProviderCollisionError.prototype);
  }
}
