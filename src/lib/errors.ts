export class ProviderCollisionError extends Error {
  constructor(token: string) {
    super(`Provider collision detected: Token "${token}" is already registered. Use 'override: true' if you want to override it.`);
    this.name = 'ProviderCollisionError';
    Object.setPrototypeOf(this, ProviderCollisionError.prototype);
  }
}
