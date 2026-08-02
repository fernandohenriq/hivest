/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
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

    // Check that ParentService was registered exactly once
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that ChildService was registered exactly once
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

  describe('Native Type-Based Class Injection (Usability/Design)', () => {
    it('should register a class-based provider using both string token and constructor as token, resolving to the same instance', async () => {
      @Injectable()
      class CustomService {
        constructor() {}
      }

      const appModule = new AppModule({
        providers: [CustomService]
      });

      await appModule.bootstrap();

      const instanceFromClass = container.resolve(CustomService);
      const instanceFromString = container.resolve<CustomService>('CustomService');

      expect(instanceFromClass).toBeInstanceOf(CustomService);
      expect(instanceFromString).toBeInstanceOf(CustomService);
      expect(instanceFromClass).toBe(instanceFromString); // Must be the exact same singleton instance
    });

    it('should register class-based smart provider using both string token and constructor, resolving to the same instance', async () => {
      @Injectable()
      class SmartService {}

      const appModule = new AppModule({
        providers: [
          { key: 'CustomSmartKey', provide: SmartService }
        ]
      });

      await appModule.bootstrap();

      const instanceFromClass = container.resolve(SmartService);
      const instanceFromString = container.resolve<SmartService>('CustomSmartKey');

      expect(instanceFromClass).toBeInstanceOf(SmartService);
      expect(instanceFromString).toBeInstanceOf(SmartService);
      expect(instanceFromClass).toBe(instanceFromString); // Must be the exact same singleton instance
    });

    it('should support simplified constructor injection without using @Inject decorator', async () => {
      @Injectable()
      class SimpleDependency {
        public getValue() {
          return 'hello';
        }
      }

      @Injectable()
      class DependentService {
        constructor(readonly simpleDep: SimpleDependency) {}
      }

      const appModule = new AppModule({
        providers: [SimpleDependency, DependentService]
      });

      await appModule.bootstrap();

      const service = container.resolve(DependentService);
      expect(service).toBeInstanceOf(DependentService);
      expect(service.simpleDep).toBeInstanceOf(SimpleDependency);
      expect(service.simpleDep.getValue()).toBe('hello');
    });
  });
});
