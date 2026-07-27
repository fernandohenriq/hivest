export class ProviderCollisionError extends Error {
  constructor(token: string) {
    super(`Provider collision detected for token: "${token}". If you want to intentionally overwrite this provider, set "override: true".`);
    this.name = 'ProviderCollisionError';
    Object.setPrototypeOf(this, ProviderCollisionError.prototype);
  }
}
