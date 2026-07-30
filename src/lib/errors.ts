export class ProviderCollisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderCollisionError';
    Object.setPrototypeOf(this, ProviderCollisionError.prototype);
  }
}
