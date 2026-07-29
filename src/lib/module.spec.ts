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

  it('should throw CircularDependencyError on direct circular dependency between module instances', async () => {
    const moduleA = new AppModule({ name: 'A' });
    const moduleB = new AppModule({ name: 'B' });

    (moduleA.options as any).imports = [moduleB];
    (moduleB.options as any).imports = [moduleA];

    await expect(moduleA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(moduleA.bootstrap()).rejects.toThrow('Circular dependency detected between Module A and Module B.');
  });

  it('should throw CircularDependencyError on direct circular dependency with custom classes', async () => {
    const optionsB = {
      name: 'B',
      get imports() {
        return [ClassA];
      }
    };
    class ClassB extends AppModule {
      constructor() {
        super(optionsB);
      }
    }

    const optionsA = {
      name: 'A',
      get imports() {
        return [ClassB];
      }
    };
    class ClassA extends AppModule {
      constructor() {
        super(optionsA);
      }
    }

    const instanceA = new ClassA();
    await expect(instanceA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(instanceA.bootstrap()).rejects.toThrow('Circular dependency detected between Module A and Module B.');
  });

  it('should throw CircularDependencyError on indirect circular dependency (A -> B -> C -> A)', async () => {
    const optionsC = {
      name: 'C',
      get imports() {
        return [ClassA];
      }
    };
    class ClassC extends AppModule {
      constructor() {
        super(optionsC);
      }
    }

    const optionsB = {
      name: 'B',
      get imports() {
        return [ClassC];
      }
    };
    class ClassB extends AppModule {
      constructor() {
        super(optionsB);
      }
    }

    const optionsA = {
      name: 'A',
      get imports() {
        return [ClassB];
      }
    };
    class ClassA extends AppModule {
      constructor() {
        super(optionsA);
      }
    }

    const instanceA = new ClassA();
    await expect(instanceA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(instanceA.bootstrap()).rejects.toThrow('Circular dependency detected between Module A and Module C.');
  });

  it('should throw CircularDependencyError on self-referencing module (A -> A)', async () => {
    const optionsSelf = {
      name: 'Self',
      get imports() {
        return [ClassSelf];
      }
    };
    class ClassSelf extends AppModule {
      constructor() {
        super(optionsSelf);
      }
    }

    const instanceSelf = new ClassSelf();
    await expect(instanceSelf.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(instanceSelf.bootstrap()).rejects.toThrow('Circular dependency detected between Module Self and Module Self.');
  });

  it('should bootstrap successfully for a complex non-circular hierarchy with shared sub-imports', async () => {
    class ModuleE extends AppModule {
      constructor() {
        super({ name: 'E' });
      }
    }
    class ModuleD extends AppModule {
      constructor() {
        super({ name: 'D' });
      }
    }
    class ModuleC extends AppModule {
      constructor() {
        super({ name: 'C', imports: [ModuleD] });
      }
    }
    class ModuleB extends AppModule {
      constructor() {
        super({ name: 'B', imports: [ModuleD, ModuleE] });
      }
    }
    class ModuleA extends AppModule {
      constructor() {
        super({ name: 'A', imports: [ModuleB, ModuleC] });
      }
    }

    const instanceA = new ModuleA();
    await expect(instanceA.bootstrap()).resolves.toBe(instanceA);
  });
});
