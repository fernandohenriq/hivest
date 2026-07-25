/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { Register } from './decorators';
import { ProviderCollisionError } from './errors';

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

  describe('Provider Collision Prevention', () => {
    it('should throw ProviderCollisionError when registering duplicate tokens without override flag', async () => {
      const module1 = new AppModule({
        providers: [
          { key: 'Database', provide: 'MongoDB' }
        ]
      });

      const module2 = new AppModule({
        providers: [
          { key: 'Database', provide: 'MySQL' }
        ]
      });

      await module1.bootstrap();

      await expect(module2.bootstrap()).rejects.toThrow(ProviderCollisionError);
    });

    it('should allow overriding a provider when override flag is set to true on the provider object', async () => {
      const module1 = new AppModule({
        providers: [
          { key: 'Database', provide: 'MongoDB' }
        ]
      });

      const module2 = new AppModule({
        providers: [
          { key: 'Database', provide: 'MySQL', override: true }
        ]
      });

      await module1.bootstrap();
      await expect(module2.bootstrap()).resolves.toBeDefined();

      expect(container.resolve('Database')).toBe('MySQL');
    });

    it('should allow overriding a provider when static override = true is defined on the class provider', async () => {
      class OriginalService {}
      class OverriddenService {
        static override = true;
      }

      const module1 = new AppModule({
        providers: [
          { key: 'Service', provide: OriginalService }
        ]
      });

      const module2 = new AppModule({
        providers: [
          { key: 'Service', provide: OverriddenService }
        ]
      });

      await module1.bootstrap();
      await expect(module2.bootstrap()).resolves.toBeDefined();

      expect(container.resolve('Service')).toBeInstanceOf(OverriddenService);
    });

    it('should throw ProviderCollisionError in @Register decorator when token is already registered without override', () => {
      container.registerInstance('TokenDecorator', 'InitialValue');

      expect(() => {
        @Register('TokenDecorator')
        class TestClass {}
      }).toThrow(ProviderCollisionError);
    });

    it('should allow overriding in @Register decorator when static override = true is defined on the class', () => {
      container.registerInstance('TokenDecoratorWithOverride', 'InitialValue');

      expect(() => {
        @Register('TokenDecoratorWithOverride')
        class TestClassWithOverride {
          static override = true;
        }
      }).not.toThrow();

      expect(container.resolve('TokenDecoratorWithOverride')).toBeDefined();
    });
  });
});
