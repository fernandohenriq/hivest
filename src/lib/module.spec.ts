/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule, ProviderCollisionError } from './module';

describe('AppModule Provider Inheritance and Deduplication', () => {
  beforeEach(() => {
    // Clear all tsyringe registrations to start fresh
    container.reset();
    jest.restoreAllMocks();
  });

  it('should register each provider exactly once when bootstrapping a module hierarchy', async () => {
    // Spy on tsyringe container registration methods
    const registerSingletonSpy = jest.spyOn(container, 'registerSingleton');

    class ParentService {}
    class ChildService {}

    const childModule = new AppModule({
      providers: [
        { key: 'ChildService', provide: ChildService }
      ]
    });

    const parentModule = new AppModule({
      providers: [
        { key: 'ParentService', provide: ParentService }
      ],
      imports: [childModule]
    });

    // Bootstrap the parent module
    await parentModule.bootstrap();

    // Check that 'ParentService' was registered exactly once
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ParentService'
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' was registered exactly once
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ChildService'
    );
    expect(childServiceSingletonRegistrations.length).toBe(1);

    // Verify resolving works
    const parentInstance = container.resolve('ParentService');
    const childInstance = container.resolve('ChildService');
    expect(parentInstance).toBeInstanceOf(ParentService);
    expect(childInstance).toBeInstanceOf(ChildService);
  });

  it('should allow a child module to override a parent provider and use the child version when override: true is provided', async () => {
    class ParentValue {}
    class ChildOverrideValue {}

    const childModule = new AppModule({
      providers: [
        { key: 'ConfigService', provide: ChildOverrideValue, override: true }
      ]
    });

    const parentModule = new AppModule({
      providers: [
        { key: 'ConfigService', provide: ParentValue }
      ],
      imports: [childModule]
    });

    await parentModule.bootstrap();

    // The key 'ConfigService' should resolve to the child's implementation
    const resolvedInstance = container.resolve('ConfigService');
    expect(resolvedInstance).toBeInstanceOf(ChildOverrideValue);
    expect(resolvedInstance).not.toBeInstanceOf(ParentValue);
  });

  it('should correctly build unique providers list in getAllProviders() recursively', () => {
    class ParentService {}
    class ChildService {}

    const childModule = new AppModule({
      providers: [
        { key: 'ChildService', provide: ChildService }
      ]
    });

    const parentModule = new AppModule({
      providers: [
        { key: 'ParentService', provide: ParentService }
      ],
      imports: [childModule]
    });

    // In a real bootstrap, parent-child relationships are set.
    // parentModule.bootstrapImportedModules sets parentModule
    (childModule as any).parentModule = parentModule;

    const childAllProviders = childModule.getAllProviders();

    // Child module should have access to both child's and parent's providers via getAllProviders()
    expect(childAllProviders.length).toBe(2);

    const keys = childAllProviders.map((p: any) => p.key);
    expect(keys).toContain('ChildService');
    expect(keys).toContain('ParentService');
  });

  it('should ensure that getAllProviders() filters out duplicate/overridden providers based on key', () => {
    class ParentService {}
    class ChildOverriddenService {}

    const childModule = new AppModule({
      providers: [
        { key: 'SharedService', provide: ChildOverriddenService }
      ]
    });

    const parentModule = new AppModule({
      providers: [
        { key: 'SharedService', provide: ParentService }
      ],
      imports: [childModule]
    });

    (childModule as any).parentModule = parentModule;

    const childAllProviders = childModule.getAllProviders();

    // Should contain only 1 provider because 'SharedService' is overridden by the child
    expect(childAllProviders.length).toBe(1);

    const provider = childAllProviders[0] as any;
    expect(provider.key).toBe('SharedService');
    expect(provider.provide).toBe(ChildOverriddenService);
  });

  describe('Provider Token Collision Protection', () => {
    it('should throw ProviderCollisionError when two modules register the same provider token without override: true', async () => {
      class DatabaseServiceA {}
      class DatabaseServiceB {}

      const childModule = new AppModule({
        providers: [
          { key: 'Database', provide: DatabaseServiceB }
        ]
      });

      const parentModule = new AppModule({
        providers: [
          { key: 'Database', provide: DatabaseServiceA }
        ],
        imports: [childModule]
      });

      await expect(parentModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
    });

    it('should NOT throw and allow override when object provider specifies override: true', async () => {
      class DatabaseServiceA {}
      class DatabaseServiceB {}

      const childModule = new AppModule({
        providers: [
          { key: 'Database', provide: DatabaseServiceB, override: true }
        ]
      });

      const parentModule = new AppModule({
        providers: [
          { key: 'Database', provide: DatabaseServiceA }
        ],
        imports: [childModule]
      });

      await expect(parentModule.bootstrap()).resolves.toBeDefined();
      const resolved = container.resolve('Database');
      expect(resolved).toBeInstanceOf(DatabaseServiceB);
    });

    it('should NOT throw and allow override when class provider specifies static override = true', async () => {
      class Logger {
        static override = true;
      }

      // First register 'Logger' manually/as other provider
      container.registerInstance('Logger', { name: 'First' });

      const module = new AppModule({
        providers: [
          Logger
        ]
      });

      await expect(module.bootstrap()).resolves.toBeDefined();
      const resolved = container.resolve('Logger');
      expect(resolved).toBeInstanceOf(Logger);
    });

    it('should throw ProviderCollisionError when class provider is registered with duplicate name and no static override', async () => {
      class DuplicateClass {}

      container.registerInstance('DuplicateClass', { name: 'First' });

      const module = new AppModule({
        providers: [
          DuplicateClass
        ]
      });

      await expect(module.bootstrap()).rejects.toThrow(ProviderCollisionError);
    });
  });
});
