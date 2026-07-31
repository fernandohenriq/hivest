/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { Injectable, Controller, Register } from './decorators';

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

    // Check that ParentService class was registered exactly once as singleton
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ParentService' string token redirect was registered exactly once
    const parentServiceRedirectRegistrations = registerSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ParentService' && args[1]?.useToken === ParentService
    );
    expect(parentServiceRedirectRegistrations.length).toBe(1);

    // Check that ChildService class was registered exactly once as singleton
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ChildService
    );
    expect(childServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' string token redirect was registered exactly once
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

describe('Native Class-Based Dependency Injection Support', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should register class providers under both class constructor and string token, returning same singleton', async () => {
    @Injectable()
    class CustomService {}

    const appModule = new AppModule({
      providers: [CustomService],
    });

    await appModule.bootstrap();

    const resolvedByConstructor = container.resolve(CustomService);
    const resolvedByStringToken = container.resolve<CustomService>('CustomService');

    expect(resolvedByConstructor).toBeInstanceOf(CustomService);
    expect(resolvedByStringToken).toBeInstanceOf(CustomService);
    expect(resolvedByConstructor).toBe(resolvedByStringToken);
  });

  it('should register smart class-based providers under both class constructor and key string token, returning same singleton', async () => {
    @Injectable()
    class SmartService {}

    const appModule = new AppModule({
      providers: [
        { key: 'CustomSmartKey', provide: SmartService }
      ],
    });

    await appModule.bootstrap();

    const resolvedByConstructor = container.resolve(SmartService);
    const resolvedByStringToken = container.resolve<SmartService>('CustomSmartKey');

    expect(resolvedByConstructor).toBeInstanceOf(SmartService);
    expect(resolvedByStringToken).toBeInstanceOf(SmartService);
    expect(resolvedByConstructor).toBe(resolvedByStringToken);
  });

  it('should permit simplified constructor injection without @Inject decorator in controllers', async () => {
    @Injectable()
    class UserService {}

    @Controller({ path: '/test' })
    class TestController {
      constructor(readonly userService: UserService) {}
    }

    const appModule = new AppModule({
      providers: [UserService],
      controllers: [TestController],
    });

    await appModule.bootstrap();

    const controllerInstance = container.resolve(TestController);
    expect(controllerInstance.userService).toBeInstanceOf(UserService);
  });

  it('should permit simplified constructor injection for @Register decorated classes as well', async () => {
    @Register('AnotherService')
    class AnotherService {}

    @Controller({ path: '/another' })
    class AnotherController {
      constructor(readonly anotherService: AnotherService) {}
    }

    const appModule = new AppModule({
      controllers: [AnotherController],
    });

    await appModule.bootstrap();

    const controllerInstance = container.resolve(AnotherController);
    expect(controllerInstance.anotherService).toBeInstanceOf(AnotherService);

    const resolvedByString = container.resolve('AnotherService');
    expect(resolvedByString).toBe(controllerInstance.anotherService);
  });
});
