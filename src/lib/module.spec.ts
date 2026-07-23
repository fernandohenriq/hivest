/// <reference types="jest" />
import 'reflect-metadata';
import { container, injectable } from 'tsyringe';
import { AppModule } from './module';
import { Injectable } from './decorators';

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

    // Check that ParentService constructor was registered exactly once as singleton
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that ChildService constructor was registered exactly once as singleton
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService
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
});

describe('AppModule Native Type-Based Injection', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should register class providers with both constructor token and string token pointing to same singleton', async () => {
    @Injectable()
    class DummyService {}

    const module = new AppModule({
      providers: [
        DummyService
      ]
    });

    await module.bootstrap();

    // Verify it is registered under both tokens
    const instanceFromClass = container.resolve(DummyService);
    const instanceFromString = container.resolve<DummyService>('DummyService');

    expect(instanceFromClass).toBeInstanceOf(DummyService);
    expect(instanceFromString).toBeInstanceOf(DummyService);
    expect(instanceFromClass).toBe(instanceFromString);
  });

  it('should register smart class providers with both constructor token and string token pointing to same singleton', async () => {
    @Injectable()
    class DummyService {}

    const module = new AppModule({
      providers: [
        { key: 'CustomStringToken', provide: DummyService }
      ]
    });

    await module.bootstrap();

    const instanceFromClass = container.resolve(DummyService);
    const instanceFromString = container.resolve<DummyService>('CustomStringToken');

    expect(instanceFromClass).toBeInstanceOf(DummyService);
    expect(instanceFromString).toBeInstanceOf(DummyService);
    expect(instanceFromClass).toBe(instanceFromString);
  });

  it('should support native type-based constructor injection without @Inject decorator', async () => {
    @Injectable()
    class MyDependency {}

    @Injectable()
    class DependentService {
      constructor(readonly dependency: MyDependency) {}
    }

    const module = new AppModule({
      providers: [
        MyDependency,
        DependentService
      ]
    });

    await module.bootstrap();

    // Resolve the DependentService
    const serviceInstance = container.resolve(DependentService);

    expect(serviceInstance).toBeInstanceOf(DependentService);
    expect(serviceInstance.dependency).toBeInstanceOf(MyDependency);

    // Resolve MyDependency separately and verify it is the exact same singleton instance
    const dependencyInstance = container.resolve(MyDependency);
    expect(serviceInstance.dependency).toBe(dependencyInstance);
  });
});
