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

    // Check that 'ParentService' was registered exactly once (either by class constructor or string token)
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService || args[0] === 'ParentService'
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' was registered exactly once (either by class constructor or string token)
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService || args[0] === 'ChildService'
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

  describe('Native Class-Based Dependency Injection Support', () => {
    it('should register a class-based provider under both its class constructor and its string name', async () => {
      class SimpleService {}

      const appModule = new AppModule({
        providers: [SimpleService]
      });

      await appModule.bootstrap();

      // Should be able to resolve using the constructor
      const resolvedWithClass = container.resolve(SimpleService);
      expect(resolvedWithClass).toBeInstanceOf(SimpleService);

      // Should be able to resolve using the string token (SimpleService.name which is 'SimpleService')
      const resolvedWithString = container.resolve('SimpleService');
      expect(resolvedWithString).toBeInstanceOf(SimpleService);

      // They must be the exact same singleton instance
      expect(resolvedWithClass).toBe(resolvedWithString);
    });

    it('should register a smart provider with class under both class constructor and string key', async () => {
      class SmartService {}

      const appModule = new AppModule({
        providers: [
          { key: 'CustomServiceToken', provide: SmartService }
        ]
      });

      await appModule.bootstrap();

      // Resolve with class constructor
      const resolvedWithClass = container.resolve(SmartService);
      expect(resolvedWithClass).toBeInstanceOf(SmartService);

      // Resolve with custom string token key
      const resolvedWithString = container.resolve('CustomServiceToken');
      expect(resolvedWithString).toBeInstanceOf(SmartService);

      // They must be the exact same singleton instance
      expect(resolvedWithClass).toBe(resolvedWithString);
    });

    it('should allow simplified injection using native class constructor type without @Inject decorator', async () => {
      class MyDependency {}

      // In real ts-jest, decorator metadata needs to be emitted.
      // Let's create an @Injectable decorated Service that injects MyDependency in its constructor.
      const { Injectable } = require('./decorators');

      @Injectable()
      class MyDependencyService {}

      @Injectable()
      class MainService {
        constructor(public readonly dependency: MyDependencyService) {}
      }

      const appModule = new AppModule({
        providers: [MyDependencyService, MainService]
      });

      await appModule.bootstrap();

      const mainService = container.resolve(MainService);
      expect(mainService).toBeInstanceOf(MainService);
      expect(mainService.dependency).toBeInstanceOf(MyDependencyService);

      const dependencyService = container.resolve(MyDependencyService);
      expect(mainService.dependency).toBe(dependencyService);
    });
  });
});
