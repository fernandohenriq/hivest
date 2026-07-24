/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { Register } from './decorators';
import { ProviderCollisionError } from './types';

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

    // Check that 'ParentService' was registered exactly once
    const parentServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ParentService'
    );
    expect(parentServiceSingletonRegistrations.length).toBe(1);

    // Check that 'ChildService' was registered exactly once
    const childServiceSingletonRegistrations = registerSingletonSpy.mock.calls.filter(
      (args: any[]) => args[0] === 'ChildService'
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
        { key: 'ConfigService', provide: ChildOverrideValue, override: true }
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

describe('Provider Collision Prevention', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should throw ProviderCollisionError if two object providers use the same token without override: true', async () => {
    const parentModule = new AppModule({
      providers: [
        { key: 'Database', provide: 'FirstDatabase' }
      ]
    });

    const childModule = new AppModule({
      providers: [
        { key: 'Database', provide: 'SecondDatabase' }
      ]
    });

    const mainModule = new AppModule({
      imports: [parentModule, childModule]
    });

    await expect(mainModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });

  it('should allow override when override: true is specified on the provider object', async () => {
    const parentModule = new AppModule({
      providers: [
        { key: 'Database', provide: 'FirstDatabase' }
      ]
    });

    const childModule = new AppModule({
      providers: [
        { key: 'Database', provide: 'SecondDatabase', override: true }
      ]
    });

    const mainModule = new AppModule({
      imports: [parentModule, childModule]
    });

    await mainModule.bootstrap();
    expect(container.resolve('Database')).toBe('SecondDatabase');
  });

  it('should throw ProviderCollisionError when registering duplicate class providers without override', async () => {
    class SomeService {}

    const module1 = new AppModule({
      providers: [SomeService]
    });

    const module2 = new AppModule({
      providers: [SomeService]
    });

    const mainModule = new AppModule({
      imports: [module1, module2]
    });

    await expect(mainModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });

  it('should allow class provider override if static override = true is defined', async () => {
    class SomeService {}
    class CustomService {
      static override = true;
    }

    const module1 = new AppModule({
      providers: [
        { key: 'SomeService', provide: SomeService }
      ]
    });

    const module2 = new AppModule({
      providers: [
        { key: 'SomeService', provide: CustomService }
      ]
    });

    const mainModule = new AppModule({
      imports: [module1, module2]
    });

    await mainModule.bootstrap();
    expect(container.resolve('SomeService')).toBeInstanceOf(CustomService);
  });

  it('should throw ProviderCollisionError on decorator Register if token already registered and override is not true', () => {
    container.registerInstance('DuplicateToken', 'FirstValue');

    expect(() => {
      @Register('DuplicateToken')
      class MyClass {}
    }).toThrow(ProviderCollisionError);
  });

  it('should allow Register decorator override if static override = true on target class', () => {
    container.registerInstance('DuplicateToken', 'FirstValue');

    @Register('DuplicateToken')
    class MyClass {
      static override = true;
    }

    expect(container.resolve('DuplicateToken')).toBeInstanceOf(MyClass);
  });
});
