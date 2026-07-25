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
    const registerSpy = jest.spyOn(container, 'register');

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

    // Check that ParentService constructor was registered as singleton exactly once
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that ParentService string token redirect was registered exactly once
    const parentServiceRedirectRegistrations = registerSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ParentService'
    );
    expect(parentServiceRedirectRegistrations.length).toBe(1);

    // Check that ChildService constructor was registered as singleton exactly once
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService
    );
    expect(childServiceSingletonRegistrations.length).toBe(1);

    // Check that ChildService string token redirect was registered exactly once
    const childServiceRedirectRegistrations = registerSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ChildService'
    );
    expect(childServiceRedirectRegistrations.length).toBe(1);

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
    it('should support native class-based constructor injection without @Inject for standard class providers', async () => {
      const { Injectable } = require('./decorators');

      @Injectable()
      class DependencyService {}

      @Injectable()
      class MainService {
        constructor(public readonly dep: DependencyService) {}
      }

      const moduleInstance = new AppModule({
        providers: [DependencyService, MainService]
      });

      await moduleInstance.bootstrap();

      const mainInstance = container.resolve(MainService);
      expect(mainInstance).toBeInstanceOf(MainService);
      expect(mainInstance.dep).toBeInstanceOf(DependencyService);

      // Verify both string token and class constructor resolve to the same singleton instance
      const resolvedByString = container.resolve('DependencyService');
      const resolvedByClass = container.resolve(DependencyService);
      expect(resolvedByString).toBe(resolvedByClass);
    });

    it('should support native class-based constructor injection without @Inject for smart providers', async () => {
      const { Injectable } = require('./decorators');

      @Injectable()
      class SmartDependencyService {}

      @Injectable()
      class SmartMainService {
        constructor(public readonly dep: SmartDependencyService) {}
      }

      const moduleInstance = new AppModule({
        providers: [
          { key: 'SmartDependencyService', provide: SmartDependencyService },
          { key: 'SmartMainService', provide: SmartMainService }
        ]
      });

      await moduleInstance.bootstrap();

      const mainInstance = container.resolve(SmartMainService);
      expect(mainInstance).toBeInstanceOf(SmartMainService);
      expect(mainInstance.dep).toBeInstanceOf(SmartDependencyService);

      // Verify both string token and class constructor resolve to the same singleton instance
      const resolvedByString = container.resolve('SmartDependencyService');
      const resolvedByClass = container.resolve(SmartDependencyService);
      expect(resolvedByString).toBe(resolvedByClass);
    });
  });
});
