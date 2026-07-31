export class ProviderCollisionError extends Error {
  constructor(token: string) {
    super(`Provider collision detected for token: "${token}". If you want to intentionally overwrite this dependency, set "override: true".`);
    this.name = 'ProviderCollisionError';
    Object.setPrototypeOf(this, ProviderCollisionError.prototype);
  }
}
