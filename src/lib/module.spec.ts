/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule, CircularDependencyError } from './module';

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

describe('AppModule Circular Dependency Detection', () => {
  beforeEach(() => {
    container.reset();
  });

  it('should throw CircularDependencyError when direct circular dependency is detected (A -> B -> A)', async () => {
    // We create instance-based modules.
    // Note: To set up actual circular reference at instantiation time for instance variables,
    // we can create modules first and then mutate their imports, or use class-based imports.

    const moduleB = new AppModule({
      name: 'Module B',
      imports: []
    });

    const moduleA = new AppModule({
      name: 'Module A',
      imports: [moduleB]
    });

    // Create the circular link: Module B imports Module A
    moduleB.options.imports!.push(moduleA);

    await expect(moduleA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(moduleA.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A and Module B.'
    );
  });

  it('should throw CircularDependencyError when transient circular dependency is detected (A -> B -> C -> A)', async () => {
    const moduleC = new AppModule({
      name: 'Module C',
      imports: []
    });

    const moduleB = new AppModule({
      name: 'Module B',
      imports: [moduleC]
    });

    const moduleA = new AppModule({
      name: 'Module A',
      imports: [moduleB]
    });

    // Create the transient circular link: Module C imports Module A
    moduleC.options.imports!.push(moduleA);

    await expect(moduleA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(moduleA.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A, Module B and Module C.'
    );
  });

  it('should handle constructor/class-based modules with circular dependencies (A -> B -> A)', async () => {
    // To have a class-based cycle, we can define classes that import each other
    // Since we are defining them in the same file, we can reference them.
    // But since JavaScript evaluation order of classes matters, we can define circular imports using a getter
    // or by mutating the static imports of classes, or by registering imports dynamically.

    class ModuleA extends AppModule {
      constructor() {
        super({
          name: 'Module A',
          imports: [ModuleB]
        });
      }
    }

    class ModuleB extends AppModule {
      constructor() {
        super({
          name: 'Module B',
          imports: [ModuleA]
        });
      }
    }

    const rootModule = new ModuleA();
    await expect(rootModule.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(rootModule.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A and Module B.'
    );
  });

  it('should NOT throw an error when modules are imported multiple times but there is no circular path (DAG structure)', async () => {
    // A DAG structure:
    //      Module A
    //     /        \
    // Module B    Module C
    //     \        /
    //      Module D

    const moduleD = new AppModule({
      name: 'Module D'
    });

    const moduleB = new AppModule({
      name: 'Module B',
      imports: [moduleD]
    });

    const moduleC = new AppModule({
      name: 'Module C',
      imports: [moduleD]
    });

    const moduleA = new AppModule({
      name: 'Module A',
      imports: [moduleB, moduleC]
    });

    // This should bootstrap perfectly without any error because it's a DAG, not a cycle.
    await expect(moduleA.bootstrap()).resolves.toBe(moduleA);
  });
});
