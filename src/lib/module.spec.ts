/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';
import { ProviderCollisionError } from './errors';
import { Register } from './decorators';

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

  it('should throw ProviderCollisionError when registering duplicate keys without override: true', async () => {
    class ParentValue {}
    class ChildValue {}

    const childModule = new AppModule({
      providers: [
        { key: 'DuplicateService', provide: ChildValue }
      ]
    });

    const parentModule = new AppModule({
      providers: [
        { key: 'DuplicateService', provide: ParentValue }
      ],
      imports: [childModule]
    });

    await expect(parentModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });

  it('should throw ProviderCollisionError when duplicate register using @Register without static override = true', () => {
    // Register once
    @Register('RegisteredToken')
    class TargetClass1 {}

    // Register again with same token
    expect(() => {
      @Register('RegisteredToken')
      class TargetClass2 {}
    }).toThrow(ProviderCollisionError);
  });

  it('should not throw ProviderCollisionError when duplicate register using @Register with static override = true', () => {
    @Register('OverriddenToken')
    class TargetClass1 {}

    @Register('OverriddenToken')
    class TargetClass2 {
      static override = true;
    }

    const resolved = container.resolve('OverriddenToken');
    expect(resolved).toBeInstanceOf(TargetClass2);
  });

  it('should allow overriding when using Class providers with the same name and static override = true', async () => {
    const ClassA = (() => {
      return class ClassConflict {};
    })();

    const ClassB = (() => {
      return class ClassConflict {
        static override = true;
      };
    })();

    const childModule = new AppModule({
      providers: [
        ClassB
      ]
    });

    const parentModule = new AppModule({
      providers: [
        ClassA
      ],
      imports: [childModule]
    });

    await parentModule.bootstrap();

    const resolved = container.resolve('ClassConflict');
    expect(resolved).toBeInstanceOf(ClassB);
  });

  it('should throw ProviderCollisionError when Class providers have the same name and no override', async () => {
    const ClassA = (() => {
      return class ClassConflict {};
    })();

    const ClassB = (() => {
      return class ClassConflict {};
    })();

    const childModule = new AppModule({
      providers: [
        ClassB
      ]
    });

    const parentModule = new AppModule({
      providers: [
        ClassA
      ],
      imports: [childModule]
    });

    await expect(parentModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });
});
