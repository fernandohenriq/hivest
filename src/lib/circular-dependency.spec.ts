/// <reference types="jest" />
import 'reflect-metadata';
import { AppModule } from './module';
import { CircularDependencyError } from './errors';

describe('Circular Dependency Detection', () => {
  it('should detect direct circular dependencies between modules (A -> B -> A)', async () => {
    class ModuleA extends AppModule {
      constructor() {
        super({
          name: 'Module A',
          imports: [ModuleB],
        });
      }
    }

    class ModuleB extends AppModule {
      constructor() {
        super({
          name: 'Module B',
          imports: [ModuleA],
        });
      }
    }

    const app = new ModuleA();
    await expect(app.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(app.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A and Module B.',
    );
  });

  it('should detect transitive circular dependencies (A -> B -> C -> A)', async () => {
    class ModuleA extends AppModule {
      constructor() {
        super({
          name: 'Module A',
          imports: [ModuleB],
        });
      }
    }

    class ModuleB extends AppModule {
      constructor() {
        super({
          name: 'Module B',
          imports: [ModuleC],
        });
      }
    }

    class ModuleC extends AppModule {
      constructor() {
        super({
          name: 'Module C',
          imports: [ModuleA],
        });
      }
    }

    const app = new ModuleA();
    await expect(app.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(app.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A and Module C.',
    );
  });

  it('should support checking with module instances directly (instance-based circular imports)', async () => {
    const moduleA = new AppModule({ name: 'Module A' });
    const moduleB = new AppModule({ name: 'Module B', imports: [moduleA] });

    // Inject B as import to A to create cycle: A -> B -> A
    moduleA.options.imports = [moduleB];

    await expect(moduleA.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(moduleA.bootstrap()).rejects.toThrow(
      'Circular dependency detected between Module A and Module B.',
    );
  });

  it('should use constructor name when the name option is not supplied', async () => {
    class CustomModuleA extends AppModule {
      constructor() {
        super({
          imports: [CustomModuleB],
        });
      }
    }

    class CustomModuleB extends AppModule {
      constructor() {
        super({
          imports: [CustomModuleA],
        });
      }
    }

    const app = new CustomModuleA();
    await expect(app.bootstrap()).rejects.toThrow(CircularDependencyError);
    await expect(app.bootstrap()).rejects.toThrow(
      'Circular dependency detected between CustomModuleA and CustomModuleB.',
    );
  });
});
