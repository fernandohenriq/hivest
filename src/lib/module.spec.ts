/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { Injectable, Register } from './decorators';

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

    // Check that class constructors were registered exactly once as singletons
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService
    );
    expect(childServiceSingletonRegistrations.length).toBe(1);

    // Check that string tokens were registered as redirects exactly once
    const parentServiceRedirectRegistrations = registerSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ParentService' && args[1]?.useToken === ParentService
    );
    expect(parentServiceRedirectRegistrations.length).toBe(1);

    const childServiceRedirectRegistrations = registerSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ChildService' && args[1]?.useToken === ChildService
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
});

describe('Native Type-Based Dependency Injection', () => {
  beforeEach(() => {
    // Clear all tsyringe registrations to start fresh
    container.reset();
    jest.restoreAllMocks();
  });

  it('should resolve dependencies natively using class constructors as tokens without @Inject', async () => {
    @Injectable()
    class LoggingService {
      log(msg: string) { return `Log: ${msg}`; }
    }

    @Injectable()
    class TaskService {
      constructor(readonly logger: LoggingService) {}
    }

    // Create and bootstrap the module with the class providers
    const myModule = new AppModule({
      providers: [
        LoggingService,
        TaskService,
      ],
    });

    await myModule.bootstrap();

    // Resolve the TaskService
    const taskService = container.resolve(TaskService);
    expect(taskService).toBeInstanceOf(TaskService);
    expect(taskService.logger).toBeInstanceOf(LoggingService);
    expect(taskService.logger.log('hello')).toBe('Log: hello');
  });

  it('should resolve the same singleton instance when using constructor token and string token', async () => {
    @Injectable()
    class DatabaseService {}

    const myModule = new AppModule({
      providers: [
        DatabaseService,
      ],
    });

    await myModule.bootstrap();

    // Resolve via class constructor
    const instanceByConstructor = container.resolve(DatabaseService);

    // Resolve via string token (provider.name)
    const instanceByString = container.resolve<DatabaseService>('DatabaseService');

    expect(instanceByConstructor).toBeInstanceOf(DatabaseService);
    expect(instanceByString).toBeInstanceOf(DatabaseService);
    expect(instanceByConstructor).toBe(instanceByString); // Identical singleton reference
  });

  it('should support smart providers registering class constructors as both constructor and string token', async () => {
    @Injectable()
    class CustomService {}

    const myModule = new AppModule({
      providers: [
        { key: 'CustomServiceAlias', provide: CustomService },
      ],
    });

    await myModule.bootstrap();

    const instanceByConstructor = container.resolve(CustomService);
    const instanceByString = container.resolve<CustomService>('CustomServiceAlias');

    expect(instanceByConstructor).toBeInstanceOf(CustomService);
    expect(instanceByString).toBeInstanceOf(CustomService);
    expect(instanceByConstructor).toBe(instanceByString);
  });

  it('should support @Register decorator registering class constructor and string token', () => {
    @Register('RegisteredServiceAlias')
    class RegisteredService {}

    const instanceByConstructor = container.resolve(RegisteredService);
    const instanceByString = container.resolve<RegisteredService>('RegisteredServiceAlias');

    expect(instanceByConstructor).toBeInstanceOf(RegisteredService);
    expect(instanceByString).toBeInstanceOf(RegisteredService);
    expect(instanceByConstructor).toBe(instanceByString);
  });
});
