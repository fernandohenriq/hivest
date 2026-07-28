export class ProviderCollisionError extends Error {
  constructor(token: string) {
    super(
      `Provider collision detected for token: "${token}". If you want to intentionally override this provider, set the "override" flag to true.`,
    );
    this.name = 'ProviderCollisionError';
    Object.setPrototypeOf(this, ProviderCollisionError.prototype);
  }
}
