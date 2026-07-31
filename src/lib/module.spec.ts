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
});

describe('Provider Collision and Override Support', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should throw ProviderCollisionError when registering duplicate tokens in AppModule', async () => {
    class FirstService {}
    class SecondService {}

    const appModule = new AppModule({
      providers: [
        { key: 'DuplicateService', provide: FirstService },
        { key: 'DuplicateService', provide: SecondService },
      ],
    });

    await expect(appModule.bootstrap()).rejects.toThrow(ProviderCollisionError);
  });

  it('should allow override when override: true is supplied for value, smart, and class-based providers', async () => {
    class FirstClass {}
    class SecondClass {}

    // 1. Class-based provider (using class name or constructor function name as key)
    // To collision-check function class name, we can have two different classes with the same name, or manually register.
    // However, JS doesn't allow two class declarations of the same name in the same scope, but we can register duplicate.
    // Let's test with a custom key first (smart and value providers)
    const appModuleValue = new AppModule({
      providers: [
        { key: 'ValueService', useValue: 'first-value' },
        { key: 'ValueService', useValue: 'second-value', override: true },
      ],
    });
    await appModuleValue.bootstrap();
    expect(container.resolve('ValueService')).toBe('second-value');

    // 2. Smart provider
    const appModuleSmart = new AppModule({
      providers: [
        { key: 'SmartService', provide: FirstClass },
        { key: 'SmartService', provide: SecondClass, override: true },
      ],
    });
    await appModuleSmart.bootstrap();
    expect(container.resolve('SmartService')).toBeInstanceOf(SecondClass);

    // 3. Class-based provider override where the class constructor itself is used as provider and key is class.name.
    // Wait, let's register two classes with the same name.
    const ClassWithSameName1 = class ConflictClass {};
    const ClassWithSameName2 = class ConflictClass {
      static override = true;
    };

    const appModuleClass = new AppModule({
      providers: [
        ClassWithSameName1,
        ClassWithSameName2,
      ],
    });
    await appModuleClass.bootstrap();
    expect(container.resolve('ConflictClass')).toBeInstanceOf(ClassWithSameName2);
  });

  it('should throw ProviderCollisionError when registering duplicate tokens via @Register', () => {
    @Register('DuplicateToken')
    class One {}

    expect(() => {
      @Register('DuplicateToken')
      class Two {}
    }).toThrow(ProviderCollisionError);
  });

  it('should allow registration via @Register with static override = true', () => {
    @Register('OverrideToken')
    class Original {}

    @Register('OverrideToken')
    class Overrider {
      static override = true;
    }

    expect(container.resolve('OverrideToken')).toBeInstanceOf(Overrider);
  });
});
