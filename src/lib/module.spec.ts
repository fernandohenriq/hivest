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

    // Check that ParentService was registered exactly once under its class constructor
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that ChildService was registered exactly once under its class constructor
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

describe('Native Class-Based Dependency Injection', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should register a class provider as both constructor and its string token name', async () => {
    class MyClassService {}

    const appModule = new AppModule({
      providers: [MyClassService]
    });

    await appModule.bootstrap();

    // Verify it can be resolved by constructor
    const instanceByConstructor = container.resolve(MyClassService);
    // Verify it can be resolved by string token name
    const instanceByString = container.resolve<MyClassService>('MyClassService');

    expect(instanceByConstructor).toBeInstanceOf(MyClassService);
    expect(instanceByString).toBeInstanceOf(MyClassService);
    // Verify they are the exact same singleton instance
    expect(instanceByConstructor).toBe(instanceByString);
  });

  it('should register a smart provider of class type as both constructor and custom string token', async () => {
    class MySmartClassService {}

    const appModule = new AppModule({
      providers: [
        { key: 'CustomServiceToken', provide: MySmartClassService }
      ]
    });

    await appModule.bootstrap();

    // Verify it can be resolved by constructor
    const instanceByConstructor = container.resolve(MySmartClassService);
    // Verify it can be resolved by custom string token
    const instanceByString = container.resolve<MySmartClassService>('CustomServiceToken');

    expect(instanceByConstructor).toBeInstanceOf(MySmartClassService);
    expect(instanceByString).toBeInstanceOf(MySmartClassService);
    // Verify they are the exact same singleton instance
    expect(instanceByConstructor).toBe(instanceByString);
  });

  it('should support simplified native constructor injection without @Inject decorator', async () => {
    const { Injectable, Controller } = require('./decorators');

    @Injectable()
    class DependencyService {}

    @Controller({ path: '/test' })
    class TestController {
      constructor(public readonly dep: DependencyService) {}
    }

    const appModule = new AppModule({
      providers: [DependencyService],
      controllers: [TestController]
    });

    await appModule.bootstrap();

    const controllerInstance = container.resolve(TestController);
    expect(controllerInstance).toBeInstanceOf(TestController);
    expect(controllerInstance.dep).toBeInstanceOf(DependencyService);

    const dependencyInstance = container.resolve(DependencyService);
    expect(controllerInstance.dep).toBe(dependencyInstance);
  });
});
