export interface Poolable {
  active: boolean;
}

export class ObjectPool<T extends Poolable> {
  private readonly items: T[] = [];
  private readonly factory: () => T;

  constructor(factory: () => T, initialSize = 0) {
    this.factory = factory;
    for (let i = 0; i < initialSize; i++) {
      const item = this.factory();
      item.active = false;
      this.items.push(item);
    }
  }

  acquire(): T {
    for (let i = 0; i < this.items.length; i++) {
      if (!this.items[i].active) {
        this.items[i].active = true;
        return this.items[i];
      }
    }
    const created = this.factory();
    created.active = true;
    this.items.push(created);
    return created;
  }

  forEachActive(fn: (item: T, index: number) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) {
        fn(this.items[i], i);
      }
    }
  }

  countActive(): number {
    let count = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) count++;
    }
    return count;
  }

  clearAll(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  all(): readonly T[] {
    return this.items;
  }
}
