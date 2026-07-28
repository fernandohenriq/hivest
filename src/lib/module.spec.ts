/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { Injectable, Register } from './decorators';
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

    // Check that 'ParentService' was registered exactly once under its constructor
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' was registered exactly once under its constructor
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService
    );
    expect(childServiceSingletonRegistrations.length).toBe(1);

    // Verify resolving works for both string tokens and constructors
    const parentInstance = container.resolve<ParentService>('ParentService');
    const childInstance = container.resolve<ChildService>('ChildService');
    expect(parentInstance).toBeInstanceOf(ParentService);
    expect(childInstance).toBeInstanceOf(ChildService);

    // Verify that resolving by constructor also yields the exact same instance
    expect(container.resolve(ParentService)).toBe(parentInstance);
    expect(container.resolve(ChildService)).toBe(childInstance);
  });

  it('should allow a child module to override a parent provider and use the child version', async () => {
    class ParentValue {}
    class ChildOverrideValue {}

    const childModule = new AppModule({
      providers: [
        { key: 'ConfigService', provide: ChildOverrideValue }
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

  it('should support simplified native constructor type injection without @Inject decorator', async () => {
    @Injectable()
    class DependencyService {}

    @Injectable()
    class DependentService {
      constructor(readonly dep: DependencyService) {}
    }

    const appModule = new AppModule({
      providers: [
        DependencyService,
        DependentService,
      ],
    });

    await appModule.bootstrap();

    const resolvedDependent = container.resolve(DependentService);
    expect(resolvedDependent).toBeInstanceOf(DependentService);
    expect(resolvedDependent.dep).toBeInstanceOf(DependencyService);

    // Also verify that both the string token and constructor resolve to the exact same singleton instance
    const resolvedDepByClass = container.resolve(DependencyService);
    const resolvedDepByString = container.resolve('DependencyService');
    expect(resolvedDepByClass).toBe(resolvedDepByString);
  });

  it('should support @Register decorator registering under both constructor and string token', () => {
    const token = 'CustomServiceToken';

    @Register(token)
    class DecoratedService {}

    const instanceByClass = container.resolve(DecoratedService);
    const instanceByString = container.resolve(token);

    expect(instanceByClass).toBeInstanceOf(DecoratedService);
    expect(instanceByString).toBe(instanceByClass);
  });
});
