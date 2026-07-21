/// <reference types="jest" />
import 'reflect-metadata';
import { container } from 'tsyringe';

import { Controller, HttpGet, Injectable } from './decorators';
import { AppModule } from './module';

describe('Type-based Dependency Injection', () => {
  beforeEach(() => {
    // Clear all tsyringe registrations to start fresh
    container.reset();
  });

  it('should resolve a class provider using both its string name and class constructor as tokens', async () => {
    @Injectable()
    class UserService {
      test() {
        return 'hello';
      }
    }

    const appModule = new AppModule({
      providers: [UserService],
    });

    await appModule.bootstrap();

    // Resolve using string token
    const userServiceStr = container.resolve<UserService>('UserService');
    expect(userServiceStr).toBeInstanceOf(UserService);
    expect(userServiceStr.test()).toBe('hello');

    // Resolve using class constructor
    const userServiceClass = container.resolve(UserService);
    expect(userServiceClass).toBeInstanceOf(UserService);
    expect(userServiceClass.test()).toBe('hello');

    // They should be the exact same singleton instance
    expect(userServiceStr).toBe(userServiceClass);
  });

  it('should support simplified injection without @Inject decorator in controllers', async () => {
    @Injectable()
    class UserService {
      getData() {
        return 'data';
      }
    }

    @Controller({ path: '/test' })
    class TestController {
      constructor(readonly userService: UserService) {}

      @HttpGet('/')
      async get({ res }: any) {
        return res.status(200).json({ data: this.userService.getData() });
      }
    }

    const appModule = new AppModule({
      providers: [UserService],
      controllers: [TestController],
    });

    await appModule.bootstrap();

    const controllerInstance = container.resolve(TestController);
    expect(controllerInstance.userService).toBeInstanceOf(UserService);
    expect(controllerInstance.userService.getData()).toBe('data');
  });

  it('should resolve smart class providers using both string token and constructor', async () => {
    @Injectable()
    class CustomService {
      getVal() {
        return 'val';
      }
    }

    const appModule = new AppModule({
      providers: [{ key: 'MyCustomService', provide: CustomService }],
    });

    await appModule.bootstrap();

    const byKey = container.resolve<CustomService>('MyCustomService');
    const byConstructor = container.resolve(CustomService);

    expect(byKey).toBeInstanceOf(CustomService);
    expect(byConstructor).toBeInstanceOf(CustomService);
    expect(byKey).toBe(byConstructor);
  });
});
