/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';
import { AppModule } from './module';

describe('AppModule Provider Isolation and Inheritance', () => {
  beforeEach(() => {
    // Clear all tsyringe registrations to start fresh
    container.reset();
    jest.restoreAllMocks();
  });

  it('should register each provider exactly once when bootstrapping a module hierarchy', async () => {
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

    // Spy on registration methods of the container prototype to capture all child container registrations
    const containerProto = Object.getPrototypeOf(parentModule.container);
    const registerSingletonSpy = jest.spyOn(containerProto, 'registerSingleton');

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
    const parentInstance = parentModule.container.resolve('ParentService');
    const childInstance = childModule.container.resolve('ChildService');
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

    // The key 'ConfigService' should resolve to the child's implementation in the child module's container
    const childResolvedInstance = childModule.container.resolve('ConfigService');
    expect(childResolvedInstance).toBeInstanceOf(ChildOverrideValue);
    expect(childResolvedInstance).not.toBeInstanceOf(ParentValue);

    // The parent module's container should still resolve to its own ParentValue (scope isolation)
    const parentResolvedInstance = parentModule.container.resolve('ConfigService');
    expect(parentResolvedInstance).toBeInstanceOf(ParentValue);
    expect(parentResolvedInstance).not.toBeInstanceOf(ChildOverrideValue);
  });

  it('should allow child modules to inherit and resolve parent module providers', async () => {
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

    await parentModule.bootstrap();

    // Child module should be able to resolve parent service (inheritance)
    const childResolvedParent = childModule.container.resolve('ParentService');
    expect(childResolvedParent).toBeInstanceOf(ParentService);
  });

  it('should prevent parent modules from resolving child module providers (isolation)', async () => {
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

    await parentModule.bootstrap();

    // Parent module should NOT be able to resolve child service
    expect(() => {
      parentModule.container.resolve('ChildService');
    }).toThrow();
  });

  it('should prevent sibling modules from accessing each other\'s private providers (encapsulation)', async () => {
    class Sibling1Service {}
    class Sibling2Service {}

    const sibling1 = new AppModule({
      providers: [
        { key: 'Sibling1Service', provide: Sibling1Service }
      ]
    });

    const sibling2 = new AppModule({
      providers: [
        { key: 'Sibling2Service', provide: Sibling2Service }
      ]
    });

    const parentModule = new AppModule({
      providers: [],
      imports: [sibling1, sibling2]
    });

    await parentModule.bootstrap();

    // Sibling 1 should resolve its own service
    expect(sibling1.container.resolve('Sibling1Service')).toBeInstanceOf(Sibling1Service);

    // Sibling 2 should resolve its own service
    expect(sibling2.container.resolve('Sibling2Service')).toBeInstanceOf(Sibling2Service);

    // Sibling 1 should NOT be able to resolve Sibling 2's service
    expect(() => {
      sibling1.container.resolve('Sibling2Service');
    }).toThrow();

    // Sibling 2 should NOT be able to resolve Sibling 1's service
    expect(() => {
      sibling2.container.resolve('Sibling1Service');
    }).toThrow();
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
