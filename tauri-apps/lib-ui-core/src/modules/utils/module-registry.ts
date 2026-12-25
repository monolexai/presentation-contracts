export interface ModuleOptions {
  dependencies?: string[];
  singleton?: boolean;
}

interface ModuleEntry {
  class: unknown;
  options: ModuleOptions;
  dependencies: string[];
  singleton: boolean;
  loaded: boolean;
}

export class ModuleRegistry {
  private modules: Map<string, ModuleEntry> = new Map();
  private instances: Map<string, unknown> = new Map();
  private loadOrder: string[] = [];

  register(
    name: string,
    moduleClass: unknown,
    options: ModuleOptions = {}
  ): void {
    if (this.modules.has(name)) {
      return;
    }

    this.modules.set(name, {
      class: moduleClass,
      options,
      dependencies: options.dependencies || [],
      singleton: options.singleton !== false,
      loaded: false,
    });
  }

  get<T = unknown>(name: string, config: Record<string, unknown> = {}): T {
    const module = this.modules.get(name);
    if (!module) {
      throw new Error(`Module ${name} is not registered`);
    }

    if (module.singleton && this.instances.has(name)) {
      return this.instances.get(name) as T;
    }

    for (const dep of module.dependencies) {
      if (!this.modules.has(dep)) {
        throw new Error(
          `Module ${name} depends on ${dep}, which is not registered`
        );
      }
      this.get(dep);
    }

    const ModuleClass = module.class as new (config: unknown) => T;
    const instance =
      typeof ModuleClass === "function"
        ? new ModuleClass(config)
        : (module.class as T);

    if (module.singleton) {
      this.instances.set(name, instance);
    }

    module.loaded = true;
    this.loadOrder.push(name);

    return instance;
  }

  has(name: string): boolean {
    return this.modules.has(name);
  }

  getRegisteredModules(): string[] {
    return Array.from(this.modules.keys());
  }

  getLoadOrder(): string[] {
    return [...this.loadOrder];
  }

  reset(): void {
    this.modules.clear();
    this.instances.clear();
    this.loadOrder = [];
  }
}

export const moduleRegistry = new ModuleRegistry();

if (typeof window !== "undefined") {
  window.moduleRegistry = moduleRegistry;
}

export default moduleRegistry;
