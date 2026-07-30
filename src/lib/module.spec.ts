/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';

import { Register } from './decorators';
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
      providers: [{ key: 'ChildService', provide: ChildService }],
    });

    const parentModule = new AppModule({
      providers: [{ key: 'ParentService', provide: ParentService }],
      imports: [childModule],
    });

    // Bootstrap the parent module
    await parentModule.bootstrap();

    // Check that 'ParentService' was registered exactly once
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ParentService',
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' was registered exactly once
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ChildService',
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
      providers: [{ key: 'ConfigService', provide: ChildOverrideValue, override: true }],
    });

    const parentModule = new AppModule({
      providers: [{ key: 'ConfigService', provide: ParentValue }],
      imports: [childModule],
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
      providers: [{ key: 'ChildService', provide: ChildService }],
    });

    const parentModule = new AppModule({
      providers: [{ key: 'ParentService', provide: ParentService }],
      imports: [childModule],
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
      providers: [{ key: 'SharedService', provide: ChildOverriddenService }],
    });

    const parentModule = new AppModule({
      providers: [{ key: 'SharedService', provide: ParentService }],
      imports: [childModule],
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
    it('should throw ProviderCollisionError if registering the same class provider twice without override', async () => {
      class TestService {}

      const appModule = new AppModule({
        providers: [TestService, TestService],
      });

      await expect(appModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
    });

    it('should not throw if registering the same class provider twice with static override property on second', async () => {
      class OriginalService {}
      class OverridingService {
        static override = true;
      }
      class CollisionService {}
      class OverrideService {}
      Object.defineProperty(OverrideService, 'name', { value: 'CollisionService' });
      (OverrideService as any).override = true;

      const appModule = new AppModule({
        providers: [CollisionService, OverrideService],
      });

      await expect(appModule.bootstrap()).resolves.toBeDefined();
    });

    it('should throw ProviderCollisionError if registering same value provider key twice without override', async () => {
      const appModule = new AppModule({
        providers: [
          { key: 'MyValue', useValue: 'first' },
          { key: 'MyValue', useValue: 'second' },
        ],
      });

      await expect(appModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
    });

    it('should not throw if registering same value provider key twice with override: true', async () => {
      const appModule = new AppModule({
        providers: [
          { key: 'MyValue', useValue: 'first' },
          { key: 'MyValue', useValue: 'second', override: true },
        ],
      });

      await expect(appModule.bootstrap()).resolves.toBeDefined();
      expect(container.resolve('MyValue')).toBe('second');
    });

    it('should throw ProviderCollisionError if registering same smart provider key twice without override', async () => {
      class SomeClass {}
      const appModule = new AppModule({
        providers: [
          { key: 'SmartKey', provide: SomeClass },
          { key: 'SmartKey', provide: 'someValue' },
        ],
      });

      await expect(appModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
    });

    it('should not throw if registering same smart provider key twice with override: true on object', async () => {
      class SomeClass {}
      const appModule = new AppModule({
        providers: [
          { key: 'SmartKey', provide: SomeClass },
          { key: 'SmartKey', provide: 'someValue', override: true },
        ],
      });

      await expect(appModule.bootstrap()).resolves.toBeDefined();
      expect(container.resolve('SmartKey')).toBe('someValue');
    });

    it('should not throw if registering same smart provider key twice with static override: true on provide class', async () => {
      class FirstClass {}
      class SecondClass {
        static override = true;
      }
      const appModule = new AppModule({
        providers: [
          { key: 'SmartKey', provide: FirstClass },
          { key: 'SmartKey', provide: SecondClass },
        ],
      });

      await expect(appModule.bootstrap()).resolves.toBeDefined();
      expect(container.resolve('SmartKey')).toBeInstanceOf(SecondClass);
    });

    it('should throw ProviderCollisionError on @Register decorator collision without override', () => {
      @Register('DecoratedService')
      class FirstService {}

      expect(() => {
        @Register('DecoratedService')
        class SecondService {}
      }).toThrow(ProviderCollisionError);
    });

    it('should not throw on @Register decorator collision with static override = true', () => {
      @Register('DecoratedServiceOverride')
      class FirstService {}

      expect(() => {
        @Register('DecoratedServiceOverride')
        class SecondService {
          static override = true;
        }
      }).not.toThrow();

      expect(container.resolve('DecoratedServiceOverride')).toBeInstanceOf(Object);
    });
  });
});
