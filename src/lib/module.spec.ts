/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { Injectable, Controller } from './decorators';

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

    // Check that ParentService constructor was registered exactly once
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that ChildService constructor was registered exactly once
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService
    );
    expect(childServiceSingletonRegistrations.length).toBe(1);

    // Check that redirects were registered correctly
    expect(registerSpy).toHaveBeenCalledWith('ParentService', { useToken: ParentService });
    expect(registerSpy).toHaveBeenCalledWith('ChildService', { useToken: ChildService });

    // Verify resolving works for both constructor token and string token
    const parentInstanceByConstructor = container.resolve(ParentService);
    const parentInstanceByString = container.resolve('ParentService');
    expect(parentInstanceByConstructor).toBeInstanceOf(ParentService);
    expect(parentInstanceByString).toBe(parentInstanceByConstructor);

    const childInstanceByConstructor = container.resolve(ChildService);
    const childInstanceByString = container.resolve('ChildService');
    expect(childInstanceByConstructor).toBeInstanceOf(ChildService);
    expect(childInstanceByString).toBe(childInstanceByConstructor);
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

  describe('Native Class-Based Dependency Injection', () => {
    it('should register a Class provider under both its class constructor and string token', async () => {
      @Injectable()
      class SimpleService {}

      const appModule = new AppModule({
        providers: [SimpleService],
      });

      await appModule.bootstrap();

      const instanceFromClass = container.resolve(SimpleService);
      const instanceFromString = container.resolve('SimpleService');

      expect(instanceFromClass).toBeInstanceOf(SimpleService);
      expect(instanceFromString).toBe(instanceFromClass);
    });

    it('should support native type-based constructor injection without @Inject decorator', async () => {
      @Injectable()
      class DependencyService {
        getValue() {
          return 'hello';
        }
      }

      @Controller({ path: '/test' })
      class MyTestController {
        constructor(readonly dep: DependencyService) {}
      }

      const appModule = new AppModule({
        providers: [DependencyService],
        controllers: [MyTestController],
      });

      await appModule.bootstrap();

      const controllerInstance = container.resolve(MyTestController);
      expect(controllerInstance).toBeInstanceOf(MyTestController);
      expect(controllerInstance.dep).toBeInstanceOf(DependencyService);
      expect(controllerInstance.dep.getValue()).toBe('hello');
    });
  });
});
