/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';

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

  it('should allow a child module to override a parent provider and use the child version', async () => {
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

  describe('Provider Collision Validation', () => {
    it('should throw ProviderCollisionError if two providers with the same token are registered without override flag', async () => {
      class DatabaseService {}
      class DuplicateDatabaseService {}

      const parentModule = new AppModule({
        providers: [
          { key: 'Database', provide: DatabaseService },
          { key: 'Database', provide: DuplicateDatabaseService }
        ]
      });

      await expect(parentModule.bootstrap()).rejects.toThrow(
        /Provider collision detected: Token 'Database' is already registered/
      );
    });

    it('should allow overriding when the object-based provider has override: true', async () => {
      class DatabaseService {}
      class DuplicateDatabaseService {}

      const parentModule = new AppModule({
        providers: [
          { key: 'Database', provide: DatabaseService },
          { key: 'Database', provide: DuplicateDatabaseService, override: true }
        ]
      });

      await parentModule.bootstrap();

      const resolved = container.resolve('Database');
      expect(resolved).toBeInstanceOf(DuplicateDatabaseService);
    });

    it('should allow overriding when the class-based provider has static property override = true', async () => {
      class DatabaseService {}
      class DuplicateDatabaseService {
        static override = true;
      }

      const parentModule = new AppModule({
        providers: [
          { key: 'DuplicateDatabaseService', provide: DatabaseService },
          DuplicateDatabaseService
        ]
      });

      await parentModule.bootstrap();

      const resolved = container.resolve('DuplicateDatabaseService');
      expect(resolved).toBeInstanceOf(DuplicateDatabaseService);
    });

    it('should throw collision error when a class-based provider name collides without static override: true', async () => {
      class DuplicateDatabaseService {}

      const parentModule = new AppModule({
        providers: [
          { key: 'DuplicateDatabaseService', provide: class {} },
          DuplicateDatabaseService
        ]
      });

      await expect(parentModule.bootstrap()).rejects.toThrow(
        /Provider collision detected: Token 'DuplicateDatabaseService' is already registered/
      );
    });
  });
});
