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

  it('should detect direct mutual imports between two module instances (instance-to-instance)', async () => {
    const moduleA = new AppModule({
      name: 'Module A',
      imports: []
    });

    const moduleB = new AppModule({
      name: 'Module B',
      imports: [moduleA]
    });

    // Create the cycle by setting imports afterward
    (moduleA.options as any).imports = [moduleB];

    await expect(moduleA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(moduleA.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A and Module B'
    );
  });

  it('should detect circular dependency between module classes (class-to-class)', async () => {
    class ClassModuleA extends AppModule {
      constructor() {
        super({
          imports: [ClassModuleB]
        });
      }
    }

    class ClassModuleB extends AppModule {
      constructor() {
        super({
          imports: [ClassModuleA]
        });
      }
    }

    const root = new ClassModuleA();

    await expect(root.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(root.bootstrap()).rejects.toThrow(
      'Circular dependency detected between ClassModuleA and ClassModuleB'
    );
  });

  it('should detect circular dependency in mixed class and instance configurations', async () => {
    const instanceA = new AppModule({
      name: 'Instance A',
      imports: []
    });

    class ClassB extends AppModule {
      constructor() {
        super({
          name: 'Class B',
          imports: [instanceA]
        });
      }
    }

    // Now, let's make instanceA import ClassB
    (instanceA.options as any).imports = [ClassB];

    await expect(instanceA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(instanceA.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Instance A and Class B'
    );
  });

  it('should detect circular dependency in deep cycles (A -> B -> C -> A)', async () => {
    class ModuleA extends AppModule {
      constructor() {
        super({ name: 'Module A', imports: [ModuleB] });
      }
    }
    class ModuleB extends AppModule {
      constructor() {
        super({ name: 'Module B', imports: [ModuleC] });
      }
    }
    class ModuleC extends AppModule {
      constructor() {
        super({ name: 'Module C', imports: [ModuleA] });
      }
    }

    const root = new ModuleA();
    await expect(root.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(root.bootstrap()).rejects.toThrow(
      /Circular dependency detected between/
    );
  });

  it('should successfully bootstrap complex non-cyclic DAG module structures without throwing', async () => {
    // Module hierarchy:
    //        Root
    //       /    \
    //     ModA   ModB
    //       \    /
    //        ModC
    // (Root imports ModA and ModB; ModA and ModB both import ModC)
    // This is a typical diamond dependency structure and has NO cycles.

    class ModC extends AppModule {
      constructor() {
        super({ name: 'ModC' });
      }
    }

    class ModA extends AppModule {
      constructor() {
        super({ name: 'ModA', imports: [ModC] });
      }
    }

    class ModB extends AppModule {
      constructor() {
        super({ name: 'ModB', imports: [ModC] });
      }
    }

    class Root extends AppModule {
      constructor() {
        super({ name: 'Root', imports: [ModA, ModB] });
      }
    }

    const root = new Root();
    const bootstrapped = await root.bootstrap();
    expect(bootstrapped).toBe(root);
  });
});
