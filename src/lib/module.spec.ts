/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { ProviderCollisionError } from './errors';
import { Register } from './decorators';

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
});

describe('Provider Collision Prevention', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should throw ProviderCollisionError when a provider is registered with an existing token/key', async () => {
    class ServiceA {}
    class ServiceB {}

    const module = new AppModule({
      providers: [
        { key: 'DuplicateToken', provide: ServiceA },
        { key: 'DuplicateToken', provide: ServiceB }
      ]
    });

    await expect(module.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });

  it('should allow override when override: true is explicitly specified on object-based provider', async () => {
    class ServiceA {}
    class ServiceB {}

    const module = new AppModule({
      providers: [
        { key: 'DuplicateToken', provide: ServiceA },
        { key: 'DuplicateToken', provide: ServiceB, override: true }
      ]
    });

    await expect(module.bootstrap()).resolves.toBe(module);
    const resolved = container.resolve('DuplicateToken');
    expect(resolved).toBeInstanceOf(ServiceB);
  });

  it('should throw ProviderCollisionError when a class provider name collides without override', async () => {
    class DuplicateClass {}
    // Register the class name first
    container.registerSingleton('DuplicateClass', class Dummy {});

    const module = new AppModule({
      providers: [DuplicateClass]
    });

    await expect(module.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });

  it('should allow override when static override = true is specified on class-based provider', async () => {
    class DuplicateClass {
      static override = true;
    }
    // Register the class name first
    container.registerSingleton('DuplicateClass', class Dummy {});

    const module = new AppModule({
      providers: [DuplicateClass]
    });

    await expect(module.bootstrap()).resolves.toBe(module);
    const resolved = container.resolve('DuplicateClass');
    expect(resolved).toBeInstanceOf(DuplicateClass);
  });

  it('should throw ProviderCollisionError when @Register decorator is used on an already registered token', () => {
    container.registerSingleton('DecoratedToken', class Dummy {});

    expect(() => {
      @Register('DecoratedToken')
      class MyClass {}
    }).toThrow(ProviderCollisionError);
  });

  it('should allow @Register on already registered token if class has static override = true', () => {
    container.registerSingleton('DecoratedToken', class Dummy {});

    @Register('DecoratedToken')
    class MyClass {
      static override = true;
    }

    const resolved = container.resolve('DecoratedToken');
    expect(resolved).toBeInstanceOf(MyClass);
  });
});
