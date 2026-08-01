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

    // Check that ParentService class constructor was registered exactly once as singleton
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that ChildService class constructor was registered exactly once as singleton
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

describe('Native Type-Based Class Injection', () => {
  beforeEach(() => {
    // Clear all tsyringe registrations to start fresh
    container.reset();
    jest.restoreAllMocks();
  });

  it('should register class-based providers using both class constructor and string token', async () => {
    class MyService {}

    const myModule = new AppModule({
      providers: [MyService]
    });

    await myModule.bootstrap();

    // Verify we can resolve MyService using both constructor and string name
    const resolvedByConstructor = container.resolve(MyService);
    const resolvedByString = container.resolve<MyService>('MyService');

    expect(resolvedByConstructor).toBeInstanceOf(MyService);
    expect(resolvedByString).toBeInstanceOf(MyService);
    expect(resolvedByConstructor).toBe(resolvedByString); // Should be the exact same singleton instance
  });

  it('should support smart provider registering class and using both class constructor and string token', async () => {
    class MySmartService {}

    const myModule = new AppModule({
      providers: [
        { key: 'CustomKey', provide: MySmartService }
      ]
    });

    await myModule.bootstrap();

    // Verify we can resolve MySmartService using both constructor and string name
    const resolvedByConstructor = container.resolve(MySmartService);
    const resolvedByString = container.resolve<MySmartService>('CustomKey');

    expect(resolvedByConstructor).toBeInstanceOf(MySmartService);
    expect(resolvedByString).toBeInstanceOf(MySmartService);
    expect(resolvedByConstructor).toBe(resolvedByString); // Should be the exact same singleton instance
  });

  it('should allow simplified injection without @Inject decorator', async () => {
    // We must use `@Injectable()` so TypeScript/tsyringe emits constructor parameter metadata
    const { Injectable } = require('./decorators');

    @Injectable()
    class DependencyService {}

    @Injectable()
    class MyMainService {
      constructor(public readonly dep: DependencyService) {}
    }

    const myModule = new AppModule({
      providers: [DependencyService, MyMainService]
    });

    await myModule.bootstrap();

    const resolvedMain = container.resolve(MyMainService);
    expect(resolvedMain).toBeInstanceOf(MyMainService);
    expect(resolvedMain.dep).toBeInstanceOf(DependencyService);
  });

  it('should work with @Register decorator registering both class and string token', () => {
    const { Register } = require('./decorators');

    @Register('DecoratedService')
    class DecoratedService {}

    const resolvedByConstructor = container.resolve(DecoratedService);
    const resolvedByString = container.resolve<DecoratedService>('DecoratedService');

    expect(resolvedByConstructor).toBeInstanceOf(DecoratedService);
    expect(resolvedByString).toBeInstanceOf(DecoratedService);
    expect(resolvedByConstructor).toBe(resolvedByString);
  });
});
