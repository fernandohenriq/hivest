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

    // Check that 'ParentService' was registered exactly once as singleton under its constructor
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === ParentService
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' was registered exactly once as singleton under its constructor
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

describe('AppModule Native Class-Based Injection and Unified Resolution', () => {
  beforeEach(() => {
    // Clear all tsyringe registrations to start fresh
    container.reset();
    jest.restoreAllMocks();
  });

  it('should register class providers under both their constructor and string token, ensuring unified singleton resolution', async () => {
    class MyService {}

    const myModule = new AppModule({
      providers: [
        MyService
      ]
    });

    await myModule.bootstrap();

    // Verify it can be resolved using the string token
    const instanceFromString = container.resolve<MyService>('MyService');
    // Verify it can be resolved using the constructor token
    const instanceFromConstructor = container.resolve(MyService);

    expect(instanceFromString).toBeInstanceOf(MyService);
    expect(instanceFromConstructor).toBeInstanceOf(MyService);
    // Crucial: They must be the exact same singleton instance
    expect(instanceFromString).toBe(instanceFromConstructor);
  });

  it('should register class-based smart providers under both constructor and string token, ensuring unified singleton resolution', async () => {
    class MySmartService {}

    const myModule = new AppModule({
      providers: [
        { key: 'CustomServiceToken', provide: MySmartService }
      ]
    });

    await myModule.bootstrap();

    // Verify it can be resolved using the custom string token
    const instanceFromString = container.resolve<MySmartService>('CustomServiceToken');
    // Verify it can be resolved using the constructor token
    const instanceFromConstructor = container.resolve(MySmartService);

    expect(instanceFromString).toBeInstanceOf(MySmartService);
    expect(instanceFromConstructor).toBeInstanceOf(MySmartService);
    expect(instanceFromString).toBe(instanceFromConstructor);
  });

  it('should support native class-based constructor injection without @Inject decorator', async () => {
    const { Injectable } = require('./decorators');

    @Injectable()
    class DependencyService {}

    @Injectable()
    class ConsumerService {
      constructor(public readonly dependency: DependencyService) {}
    }

    const myModule = new AppModule({
      providers: [
        DependencyService,
        ConsumerService
      ]
    });

    await myModule.bootstrap();

    // Verify that ConsumerService can be resolved and correctly has DependencyService injected
    const consumer = container.resolve(ConsumerService);
    expect(consumer).toBeInstanceOf(ConsumerService);
    expect(consumer.dependency).toBeInstanceOf(DependencyService);

    // Verify resolving ConsumerService by its string token also works
    const consumerFromString = container.resolve<ConsumerService>('ConsumerService');
    expect(consumerFromString).toBeInstanceOf(ConsumerService);
    expect(consumerFromString.dependency).toBeInstanceOf(DependencyService);
    expect(consumerFromString).toBe(consumer);
  });
});
